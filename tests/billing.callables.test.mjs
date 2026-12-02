// Mark 2, batch B2: the billing functions against the Firestore emulator with the REAL function code. Synthetic records only.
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
const run = (name, data, uid = 'admin1') => fn[name].run({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true } } : undefined, data: data || {} });
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await db.doc('schools/abcd').set({ name: 'ABCD School' }); await db.doc('schools/abcd/billing/main').set({ status: 'active', plan: 'basic', monthlyPrice: 4999 });
  await db.doc('schools/abcd/invoices/inv-2026-09').set({ period: '2026-09', amount: 4999, dueOn: '2026-09-05', paidOn: '2026-09-04', status: 'paid' });
  await db.doc('schools/abcd/invoices/inv-2026-10').set({ period: '2026-10', amount: 4999, dueOn: '2026-10-05', status: 'overdue' });
  await db.doc('schools/abcd/invoices/inv-2026-11').set({ period: '2026-11', amount: 4999, dueOn: '2026-11-05', status: 'due' });
});

test('only a platform administrator can use the billing functions', async () => {
  for (const [n, d] of [['adminAccountStatement', { schoolId: 'abcd' }], ['adminBillingNoteList', {}], ['adminCouponList', {}], ['adminTaxGet', {}], ['adminPeriodList', {}]]) {
    assert.equal(await code(run(n, d, null)), 'unauthenticated', n); assert.equal(await code(run(n, d, 'stranger')), 'permission-denied', n); assert.equal(await code(run(n, d)), 'ok', n);
  }
});
test('the statement counts the old paid invoice that has no amountPaid, and revenue agrees', async () => {
  const s = await run('adminAccountStatement', { schoolId: 'abcd' });
  assert.equal(s.debits, 3 * 4999); assert.equal(s.credits, 4999); assert.equal(s.closing, 2 * 4999);
  const r = await run('adminRevenueAnalytics'); assert.equal(r.totalRevenue, 4999); assert.equal(r.mrr, 4999); assert.equal(r.receivable, 2 * 4999);
});
test('notes: a credit is limited by what is owed less earlier credit, is audited, and leaves the invoice alone', async () => {
  const base = { schoolId: 'abcd', invoiceId: 'inv-2026-11', kind: 'credit', amount: 4000, reason: 'Goodwill credit for downtime' };
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, amount: 5000 })), 'failed-precondition');
  assert.equal(await code(run('adminBillingNoteCreate', base)), 'ok');
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, amount: 1000 })), 'failed-precondition', 'only 999 left');
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, amount: 999 })), 'ok');
  assert.equal((await db.doc('schools/abcd/invoices/inv-2026-11').get()).data().status, 'due');
  const audits = (await db.collection('platformAudit').where('action', '==', 'billing-credit-note').get()).size; assert.equal(audits, 2);
  assert.equal((await run('adminBillingNoteList', {})).items.length, 2); assert.equal((await run('adminBillingNoteList', { schoolId: 'abcd' })).items.length, 2);
  assert.equal((await run('adminAccountStatement', { schoolId: 'abcd' })).closing, 4999);
  assert.equal((await run('adminRevenueAnalytics')).notes.credits, 4999);
});
test('coupons: applied once per invoice as a credit note, counted, and never more than is owed', async () => {
  await run('adminCouponSave', { reason: 'Launch offer for new schools', code: 'WELCOME', kind: 'percent', value: 10, maxUses: 5 });
  const apply = (o) => run('adminCouponApply', { schoolId: 'abcd', invoiceId: 'inv-2026-11', code: 'WELCOME', reason: 'Welcome coupon applied', ...o });
  assert.equal((await apply({})).amount, 499); assert.equal(await code(apply({})), 'already-exists');
  assert.equal((await db.doc('platformCoupons/WELCOME').get()).data().uses, 1);
  assert.equal(await code(apply({ invoiceId: 'inv-2026-09' })), 'failed-precondition', 'already paid');
  assert.equal((await run('adminCouponList')).items[0].uses, 1);
});
test('periods: closing saves a snapshot and blocks notes in that month; reopening allows them', async () => {
  const closed = await run('adminPeriodSet', { month: '2026-09', closed: true, reason: 'Month end close for September' });
  assert.equal(closed.snapshot.collected, 4999);
  assert.equal(await code(run('adminBillingNoteCreate', { schoolId: 'abcd', kind: 'debit', amount: 10, date: '2026-09-20', reason: 'Late adjustment in closed month' })), 'failed-precondition');
  assert.equal(await code(run('adminPeriodSet', { month: '2999-01', closed: true, reason: 'Month end close in the future' })), 'invalid-argument');
  await run('adminPeriodSet', { month: '2026-09', closed: false, reason: 'Reopen to fix a mistake' });
  assert.equal(await code(run('adminBillingNoteCreate', { schoolId: 'abcd', kind: 'debit', amount: 10, date: '2026-09-20', reason: 'Adjustment after reopening' })), 'ok');
  assert.equal((await run('adminPeriodList')).items[0].closed, false);
});
test('tax settings are saved and shown as a GST line on the statement', async () => {
  assert.equal(await code(run('adminTaxSet', { reason: 'Set our GST details', gstin: 'BAD', stateCode: '19', ratePct: 18 })), 'invalid-argument');
  await run('adminTaxSet', { reason: 'Set our GST details', gstin: '19ABCDE1234F1Z5', stateCode: '19', ratePct: 18 });
  assert.equal((await run('adminTaxGet')).tax.ratePct, 18);
  assert.equal((await run('adminAccountStatement', { schoolId: 'abcd' })).gst.tax, Math.round(3 * 4999 * 0.18));
  const q = await run('adminPlanChangeQuote', { schoolId: 'abcd', newMonthly: 9998, changeOn: '2026-12-16' }); assert.equal(q.credit, Math.round(4999 * 16 / 31));
});
