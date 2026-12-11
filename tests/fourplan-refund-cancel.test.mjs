import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../functions/refunds.js');
const X = require('../functions/cancellations.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

function fake(store) {
  const merge = (path, v, o) => { store[path] = o && o.merge ? { ...(store[path] || {}), ...structuredClone(v) } : structuredClone(v); };
  const doc = (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }), set: async (v, o) => merge(path, v, o) });
  const query = (name, filters = []) => ({ where: (f, op, val) => query(name, [...filters, [f, val]]), limit: () => query(name, filters),
    get: async () => ({ docs: Object.keys(store).filter((p) => p.startsWith(name + '/') && !p.slice(name.length + 1).includes('/')).filter((p) => filters.every(([f, v]) => store[p][f] === v)).map((p) => ({ id: p.slice(name.length + 1), data: () => structuredClone(store[p]) })) }) });
  return { doc, collection: (n) => query(n), runTransaction: async (fn) => { const w = []; const out = await fn({ get: (r) => { assert.equal(w.length, 0, 'read after write'); return r.get(); }, set: (r, v, o) => w.push([r.path, v, o]) }); for (const [p, v, o] of w) merge(p, v, o); return out; } };
}
let n = 0; const newId = (p) => p + '-T' + String((n += 1)).padStart(5, '0');
const base = (store, extra = {}) => { const audit = []; const state = { day: '2026-12-11', admins: ['a1', 'a2'], who: 'a1' }; const rz = { calls: [] };
  const common = { db: fake(store), Timestamp: { now: () => 'now' }, HttpsError, today: () => state.day, newId, accessAudit: (tx, uid, email, action, schoolId, reason, detail) => audit.push({ uid, action, schoolId, detail }),
    requirePlatformAdmin: async () => ({ uid: state.who, email: state.who + '@x' }) };
  return { audit, state, rz, refunds: R.makeRefundApi({ ...common, rzpRefund: async (pay, p, id) => { rz.calls.push([pay, p, id]); if (extra.rzFail) throw new HttpsError('failed-precondition', 'The card service refused this: test'); return { id: 'rfnd_TEST1' }; } }), cancels: X.makeCancelApi(common) }; };
const seed = () => ({ 'schools/abc/invoices/INV-1': { amount: 2360, amountPaid: 2360, status: 'paid', paidOn: '2026-12-01', gst: { tax: 360, total: 2360 } }, 'schools/abc/invoices/INV-2': { amount: 1000, status: 'due' }, 'schools/abc/billing/main': { plan: 'starter', status: 'active', cycleMonths: 1, renewsOn: '2027-01-01', autoBilling: true } });

test('refund defaults: manual on, card-service refunds off, second approval off, automatic off', async () => {
  const { refunds } = base({}); const s = await refunds.settings({});
  assert.deepEqual([s.enabled, s.manual, s.apiRefund, s.dualApproval, s.auto], [true, true, false, false, false]);
});
test('refund: request holds the money, approve, complete with a bank reference; invoice shows the refund once, with a credit note and the tax part', async () => {
  const store = seed(); const { refunds, audit } = base(store);
  const r = await refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 500, reason: 'asked' } });
  assert.deepEqual([r.status, r.amount, r.tax], ['requested', 500, 76.27]); assert.equal(store['schools/abc/invoices/INV-1'].refundHold, 500); assert.equal(store['schools/abc/invoices/INV-1'].refunded, undefined);
  await assert.rejects(refunds.complete({ data: { id: r.id, reference: 'UTR12345' } }), /approved manual/);
  assert.equal((await refunds.approve({ data: { id: r.id } })).status, 'approved');
  await assert.rejects(refunds.complete({ data: { id: r.id, reference: 'x' } }), /reference/);
  const done = await refunds.complete({ data: { id: r.id, reference: 'UTR12345' } });
  assert.deepEqual([done.status, done.creditNote.startsWith('CN-')], ['completed', true]);
  assert.deepEqual([store['schools/abc/invoices/INV-1'].refunded, store['schools/abc/invoices/INV-1'].refundHold], [500, 0]);
  await assert.rejects(refunds.complete({ data: { id: r.id, reference: 'UTR12345' } }), /approved manual/); // not twice
  assert.ok(['refund-requested', 'refund-approved', 'refund-completed'].every((a) => audit.some((x) => x.action === a)) && audit.every((x) => x.detail.correlationId));
});
test('refund: never more than was received, counting refunds done and waiting; unpaid invoices refuse', async () => {
  const store = seed(); const { refunds } = base(store);
  await refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 2000 } });
  await assert.rejects(refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 400 } }), /most you can refund on this invoice is Rs 360/);
  const full = await refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'full' } }); assert.equal(full.amount, 360);
  await assert.rejects(refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'full' } }), /Nothing is left/);
  await assert.rejects(refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-2', type: 'partial', amount: 10 } }), /Nothing is left/);
  await assert.rejects(refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'bogus', amount: 1 } }), /refund type/);
});
test('refund: rejecting or cancelling gives the held money back; sending the same request twice makes one refund', async () => {
  const store = seed(); const { refunds } = base(store);
  const a = await refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 700, key: 'same-key-1' } });
  const b = await refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 700, key: 'same-key-1' } });
  assert.equal(a.id, b.id); assert.equal(store['schools/abc/invoices/INV-1'].refundHold, 700);
  await refunds.reject({ data: { id: a.id } }); assert.equal(store['schools/abc/invoices/INV-1'].refundHold, 0);
  await assert.rejects(refunds.approve({ data: { id: a.id } }), /Only a requested/);
});
test('refund: with second approval on, the person who asked cannot approve their own refund', async () => {
  const store = seed(); const t = base(store); t.state.who = 'a1'; await t.refunds.saveSettings({ data: { dualApproval: true } });
  const r = await t.refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 100 } });
  await assert.rejects(t.refunds.approve({ data: { id: r.id } }), /second administrator/);
  t.state.who = 'a2'; assert.equal((await t.refunds.approve({ data: { id: r.id } })).status, 'approved');
});
test('refund: the card-service path is refused while the setting is off, and with it on it still needs approval and a button press', async () => {
  const store = seed(); const t = base(store);
  await assert.rejects(t.refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 100, mode: 'api', paymentRef: 'pay_ABC' } }), /switched off/);
  await t.refunds.saveSettings({ data: { apiRefund: true } });
  const r = await t.refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 100, mode: 'api', paymentRef: 'pay_ABC' } });
  await assert.rejects(t.refunds.process({ data: { id: r.id } }), /approved card-service/); assert.equal(t.rz.calls.length, 0);
  await t.refunds.approve({ data: { id: r.id } }); const done = await t.refunds.process({ data: { id: r.id } });
  assert.deepEqual(t.rz.calls, [['pay_ABC', 10000, r.id]]); assert.equal(done.reference, 'rfnd_TEST1'); assert.equal(store['schools/abc/invoices/INV-1'].refunded, 100);
  await t.refunds.saveSettings({ data: { apiRefund: false } }); await assert.rejects(t.refunds.process({ data: { id: r.id } }), /switched off/); assert.equal(t.rz.calls.length, 1);
});
test('refund: if the card service refuses, the refund is marked failed, the invoice shows no refund, and the held money can be released', async () => {
  const store = seed(); const t = base(store, { rzFail: true }); await t.refunds.saveSettings({ data: { apiRefund: true } });
  const r = await t.refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 100, mode: 'api', paymentRef: 'pay_ABC' } }); await t.refunds.approve({ data: { id: r.id } });
  await assert.rejects(t.refunds.process({ data: { id: r.id } }), /refused/);
  assert.equal(store['platformRefunds/' + r.id].status, 'failed'); assert.equal(store['schools/abc/invoices/INV-1'].refunded, undefined);
  await t.refunds.cancel({ data: { id: r.id } }); assert.equal(store['schools/abc/invoices/INV-1'].refundHold, 0); // cancelling a failed refund releases the held money
});
test('refund: list gives totals by status, type and month and a CSV that cannot run formulas', async () => {
  const store = seed(); const t = base(store); const r = await t.refunds.create({ data: { schoolId: 'abc', invoiceId: 'INV-1', type: 'partial', amount: 100, reason: '=HYPERLINK("x")' } });
  await t.refunds.approve({ data: { id: r.id } }); await t.refunds.complete({ data: { id: r.id, reference: '=cmd|x' } });
  const l = await t.refunds.list({}); assert.deepEqual([l.summary.completedTotal, l.summary.by.status.completed, l.summary.by.month['2026-12']], [100, 1, 100]);
  assert.ok(l.csv.includes("'=cmd|x") && !/,=cmd/.test(l.csv));
});

test('cancel: immediate cancel stops billing, keeps everything, records the date, and starts no refund', async () => {
  const store = seed(); const t = base(store);
  const r = await t.cancels.cancel({ data: { schoolId: 'abc', type: 'immediate', reason: 'Too expensive', note: 'x' } });
  const b = store['schools/abc/billing/main']; assert.deepEqual([r.status, b.status, b.autoBilling, b.cancelledOn, b.cancelReason], ['effective', 'cancelled', false, '2026-12-11', 'Too expensive']);
  assert.ok(Object.keys(store).some((k) => k.startsWith('schools/abc/invoices/'))); assert.equal(Object.keys(store).filter((k) => k.startsWith('platformRefunds/')).length, 0);
  assert.match(r.note, /autopay/); await assert.rejects(t.cancels.cancel({ data: { schoolId: 'abc', type: 'immediate' } }), /already cancelled/);
});
test('cancel: end of period waits for the renewal date, a later job applies it once, and withdrawing restores billing', async () => {
  const store = seed(); const t = base(store);
  const r = await t.cancels.cancel({ data: { schoolId: 'abc', type: 'end_of_period', reason: 'Not using it' } });
  assert.deepEqual([r.status, r.effectiveOn, store['schools/abc/billing/main'].status, store['schools/abc/billing/main'].cancelOn], ['scheduled', '2027-01-01', 'active', '2027-01-01']);
  assert.equal(await t.cancels.applyDue(), 0); t.state.day = '2027-01-01'; assert.equal(await t.cancels.applyDue(), 1); assert.equal(store['schools/abc/billing/main'].status, 'cancelled'); assert.equal(await t.cancels.applyDue(), 0);
  const s2 = seed(); const t2 = base(s2); await t2.cancels.cancel({ data: { schoolId: 'abc', type: 'scheduled', date: '2026-12-20' } });
  await assert.rejects(t2.cancels.cancel({ data: { schoolId: 'abc', type: 'immediate' } }), /already scheduled/);
  await t2.cancels.withdraw({ data: { schoolId: 'abc' } }); assert.deepEqual([s2['schools/abc/billing/main'].autoBilling, s2['schools/abc/billing/main'].cancelOn], [true, '']);
  t2.state.day = '2026-12-25'; assert.equal(await t2.cancels.applyDue(), 0); assert.equal(s2['schools/abc/billing/main'].status, 'active');
});
test('cancel: bad dates and types are refused', async () => {
  const store = seed(); const t = base(store);
  await assert.rejects(t.cancels.cancel({ data: { schoolId: 'abc', type: 'scheduled', date: '2026-01-01' } }), /today or later/);
  await assert.rejects(t.cancels.cancel({ data: { schoolId: 'abc', type: 'whenever' } }), /Choose when/);
  store['schools/abc/billing/main'].renewsOn = '2026-12-01'; await assert.rejects(t.cancels.cancel({ data: { schoolId: 'abc', type: 'end_of_period' } }), /no future renewal/);
  await assert.rejects(t.cancels.cancel({ data: { schoolId: 'Bad Id', type: 'immediate' } }), /Unknown school/);
});
test('reactivate: a cancelled school opens again with its records; automatic billing stays off for the owner to decide', async () => {
  const store = seed(); const t = base(store); await t.cancels.cancel({ data: { schoolId: 'abc', type: 'immediate' } });
  const r = await t.cancels.reactivate({ data: { schoolId: 'abc' } }); const b = store['schools/abc/billing/main'];
  assert.deepEqual([b.status, b.autoBilling, b.cancelledOn, b.reactivatedOn], ['active', false, '', '2026-12-11']); assert.match(r.note, /create its invoice/);
  assert.ok(store['schools/abc/invoices/INV-1']); await assert.rejects(t.cancels.reactivate({ data: { schoolId: 'abc' } }), /Only a cancelled/);
});
test('cancel: old cancelled schools can be given a real date; only cancelled ones, never the future', async () => {
  const store = seed(); store['schools/abc/billing/main'].status = 'cancelled'; const t = base(store);
  await assert.rejects(t.cancels.setDate({ data: { schoolId: 'abc', date: '2027-05-01' } }), /not in the future/);
  assert.equal((await t.cancels.setDate({ data: { schoolId: 'abc', date: '2026-06-30' } })).cancelledOn, '2026-06-30');
  const s2 = seed(); await assert.rejects(base(s2).cancels.setDate({ data: { schoolId: 'abc', date: '2026-06-30' } }), /Only a cancelled/);
});
test('cancel: reasons are configurable, an unknown reason becomes Other, and the list shows counts by reason and month', async () => {
  const store = seed(); const t = base(store); await t.cancels.saveSettings({ data: { reasons: ['Too slow', 'Too slow', 'Closed'] } });
  assert.deepEqual((await t.cancels.settings({})).reasons, ['Too slow', 'Closed']);
  await t.cancels.cancel({ data: { schoolId: 'abc', type: 'immediate', reason: 'Closed' } });
  const l = await t.cancels.list({}); assert.deepEqual([l.summary.reason.Closed, l.summary.month['2026-12'], l.summary.type.immediate], [1, 1, 1]);
});
