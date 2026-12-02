// Mark 2, batch B1: adminRevenueAnalytics against the Firestore emulator with the REAL function code. Synthetic records only.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp;
before(async () => { const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); Timestamp = fs.Timestamp; });
async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
const req = (uid) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true } } : undefined, data: {} });
const run = (uid) => fn.adminRevenueAnalytics.run(req(uid));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await db.doc('schools/sch-a').set({ name: 'School A' }); await db.doc('schools/sch-b').set({ name: 'School B' }); await db.doc('schools/sch-c').set({ name: 'School C', archived: true });
  await db.doc('schools/sch-a/billing/main').set({ status: 'active', plan: 'basic', monthlyPrice: 1000, startedOn: istToday() });
  await db.doc('schools/sch-b/billing/main').set({ status: 'trial', plan: 'trial' });
  await db.doc('schools/sch-c/billing/main').set({ status: 'active', plan: 'basic', monthlyPrice: 500 });
  await db.doc('schools/sch-a/invoices/i1').set({ amount: 1000, status: 'paid', amountPaid: 1000, refunded: 100, paidOn: istToday(), dueOn: istToday() });
  await db.doc('schools/sch-a/invoices/i2').set({ amount: 1000, status: 'overdue', dueOn: '2020-01-01' });
  await db.doc('schools/sch-b/invoices/j1').set({ amount: 300, status: 'due', dueOn: '2999-01-01' });
  await db.doc('schools/sch-c/invoices/k1').set({ amount: 500, status: 'paid', amountPaid: 500, paidOn: istToday() });
  await db.doc('institutions/ins-t1').set({ type: 'tuition', status: 'active' }); await db.doc('institutions/ins-c1').set({ type: 'coaching', status: 'suspended' });
});

test('only a platform administrator can read the revenue numbers', async () => {
  assert.equal(await code(run(undefined)), 'unauthenticated'); assert.equal(await code(run('stranger')), 'permission-denied');
  await db.doc('institutions/ins-t1/members/owner1').set({ role: 'owner' });
  assert.equal(await code(run('owner1')), 'permission-denied'); assert.equal(await code(run('admin1')), 'ok');
});
test('revenue, MRR, collections and receivables come out right from the real database', async () => {
  const r = await run('admin1');
  assert.equal(r.mrr, 1000); assert.equal(r.arr, 12000); assert.equal(r.payingSchools, 1);
  assert.equal(r.totalRevenue, 900 + 500, 'received minus refunds, the archived school included');
  assert.equal(r.collectedThisMonth, 1400); assert.equal(r.months.length, 6); assert.equal(r.months[5].collected, 1400);
  assert.equal(r.months[5].newSubscriptions, 1);
  assert.deepEqual(r.byPlan.map((p) => [p.plan, p.schools, p.mrr]), [['basic', 1, 1000], ['trial', 1, 0]]);
  assert.equal(r.ageing.find((b) => b.key === 'd90').amount, 1000, 'the 2020 invoice is over 90 days late'); assert.equal(r.ageing.find((b) => b.key === 'notDue').amount, 300);
  assert.equal(r.receivable, 1300); assert.deepEqual(r.freeAccounts, { tuition: 1, coaching: 0 }, 'a suspended account is not counted');
  assert.equal(r.truncated, false); assert.equal(r.incompleteSchools, 0);
});
test('a school with no billing record is skipped, and an empty platform gives zeros', async () => {
  await db.doc('schools/sch-d').set({ name: 'School D' });
  assert.equal((await run('admin1')).mrr, 1000);
  await wipe(); await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  const r = await run('admin1'); assert.equal(r.mrr, 0); assert.equal(r.totalRevenue, 0); assert.equal(r.receivable, 0); assert.equal(r.trial.ratePct, 0);
});
