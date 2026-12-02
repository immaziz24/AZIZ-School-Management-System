// Mark 1, batch B3: adminDashboardSummary against the Firestore emulator with the REAL function code. Synthetic records only.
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
const run = (uid) => fn.adminDashboardSummary.run(req(uid));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const istMonthStart = () => istToday().slice(0, 8) + '01';
const inst = (type, name, over = {}) => ({ type, name, status: 'active', ownerUid: 'o', ownerEmail: 'o@example.com', planId: type + '_free', createdAt: Timestamp.now(), limits: { activeStudents: 100 }, usage: { activeStudents: 10, extraTeachers: 1 }, ...over });

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await db.doc('schools/sch-a').set({ name: 'School A' }); await db.doc('schools/sch-b').set({ name: 'School B' }); await db.doc('schools/sch-c').set({ name: 'School C', archived: true });
  await db.doc('schools/sch-a/billing/main').set({ status: 'active', plan: 'basic', monthlyPrice: 1000 });
  await db.doc('schools/sch-b/billing/main').set({ status: 'trial', plan: 'trial', trialEnds: Timestamp.fromMillis(Date.now() + 2 * 86400000) });
  await db.doc('schools/sch-a/usage/main').set({ students: 100, staff: 8 }); await db.doc('schools/sch-b/usage/main').set({ students: 20, staff: 2 });
  await db.doc('schools/sch-a/invoices/i1').set({ amount: 1000, status: 'overdue', dueOn: '2026-11-05' });
  await db.doc('schools/sch-a/invoices/i2').set({ amount: 1000, status: 'paid', amountPaid: 1000, paidOn: istToday() });
  await db.doc('schools/sch-a/invoices/i3').set({ amount: 1000, status: 'paid', amountPaid: 1000, paidOn: '2020-01-05' });
  await db.doc('schools/sch-b/invoices/j1').set({ amount: 300, status: 'due', dueOn: '2999-01-01' });
  await db.doc('institutions/ins-t1').set(inst('tuition', 'Tuition One')); await db.doc('institutions/ins-t2').set(inst('tuition', 'Tuition Two', { status: 'suspended' }));
  await db.doc('institutions/ins-c1').set(inst('coaching', 'Coaching One', { usage: { activeStudents: 95, extraTeachers: 3 } }));
});

test('only a platform administrator can read the dashboard numbers', async () => {
  assert.equal(await code(run(undefined)), 'unauthenticated'); assert.equal(await code(run('stranger')), 'permission-denied');
  await db.doc('institutions/ins-t1/members/owner1').set({ role: 'owner' });
  assert.equal(await code(run('owner1')), 'permission-denied'); assert.equal(await code(run('admin1')), 'ok');
});
test('school, tuition and coaching totals are right and kept apart', async () => {
  const r = await run('admin1');
  assert.equal(r.schools.total, 3); assert.equal(r.schools.active, 1); assert.equal(r.schools.trial, 1); assert.equal(r.schools.archived, 1);
  assert.equal(r.institutions.tuition.total, 2); assert.equal(r.institutions.tuition.suspended, 1); assert.equal(r.institutions.coaching.total, 1);
  assert.equal(r.totals.tenants, 6); assert.equal(r.totals.students, 100 + 20 + 10 + 10 + 95);
  assert.equal(r.schools.staff, 10); assert.equal(r.institutions.coaching.teachers, 3);
});
test('money: monthly revenue, outstanding, overdue and this month\'s payments', async () => {
  const r = await run('admin1');
  assert.equal(r.money.mrr, 1000); assert.equal(r.money.outstanding, 1300); assert.equal(r.money.overdueCount, 1);
  assert.equal(r.money.collectedThisMonth, 1000, 'the 2020 payment is not this month'); assert.equal(r.monthStart, istMonthStart());
});
test('alerts cover schools and institutions, and nothing is incomplete or cut', async () => {
  const r = await run('admin1');
  const texts = r.alerts.map((a) => a.family + ':' + a.id + ':' + a.text);
  assert.ok(texts.some((t) => t.startsWith('school:sch-a:1 overdue')), texts.join('|'));
  assert.ok(texts.includes('school:sch-b:Trial ends in 2 day(s)'), texts.join('|'));
  assert.ok(texts.includes('tuition:ins-t2:Account is suspended')); assert.ok(texts.includes('coaching:ins-c1:Students are at 95% of the plan limit'));
  assert.equal(r.truncated, false); assert.equal(r.incompleteSchools, 0);
});
test('the answer carries totals and names only: no private fields', async () => {
  const text = JSON.stringify(await run('admin1'));
  for (const bad of ['ownerEmail', 'ownerUid', 'o@example.com', 'planId']) assert.ok(!text.includes(bad), bad);
});
