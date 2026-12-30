// Legal & Compliance Mark 05 Phase 13 (LC-045, LC-046): the test-mode payment matrix and recovery, on the Firestore emulator with the real
// webhook endpoint, a test webhook secret and a simulated Razorpay. Synthetic records only; no real money and no real Razorpay call.
// success · replay · same payment sent again · failed · wrong amount · wrong merchant · authorized then captured (sweep after a missed webhook)
// · webhook after the sweep (out of order) · partial refund pending then processed · full refund · Razorpay cap · retry reuses the refund.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc13p'; process.env.GCLOUD_PROJECT = project; process.env.RAZORPAY_WEBHOOK_SECRET = 'whtest_only_for_the_emulator';
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let T; let FV; let pp; let ap; let rf;
const SECRET = 'whtest_only_for_the_emulator';
const hook = async (event, eventId) => { const raw = Buffer.from(JSON.stringify(event)); const sig = crypto.createHmac('sha256', SECRET).update(raw).digest('hex'); const out = { code: 0, body: '' };
  const res = { status(c) { out.code = c; return this; }, send(b) { out.body = b; return this; }, set() { return this; }, json(b) { out.body = b; return this; } };
  await fn.razorpayWebhook({ method: 'POST', rawBody: raw, body: event, headers: { 'x-razorpay-signature': sig, 'x-razorpay-event-id': eventId }, get: (h) => ({ 'x-razorpay-signature': sig, 'x-razorpay-event-id': eventId })[h.toLowerCase()] }, res); return out; };
const captured = (orderId, payId, amountPaise, kind = 'aziz-invoice', status = 'captured') => ({ event: status === 'failed' ? 'payment.failed' : 'payment.captured', created_at: 1, payload: { payment: { entity: { id: payId, order_id: orderId, status, amount: amountPaise, currency: 'INR', notes: { kind } } } } });
const inv = async (id) => (await db.doc('schools/abcd-school/invoices/' + id).get()).data();
const entries = async (id) => (await db.collection('schools/abcd-school/invoices/' + id + '/payments').get()).size;

before(async () => {
  if (!host) return; fn = require('./index.js'); ({ Timestamp: T, FieldValue: FV } = require('firebase-admin/firestore')); db = require('firebase-admin/firestore').getFirestore();
  pp = require('./plan-pay.js'); ap = require('./autopay.js'); rf = require('./refunds.js');
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('schools/abcd-school').set({ name: 'ABCD School' });
  for (const [id, amt] of [['INV-A', 1000], ['INV-B', 2000], ['INV-C', 3000], ['INV-D', 4000]]) await db.doc('schools/abcd-school/invoices/' + id).set({ period: '2026-12', amount: amt, dueOn: '2026-12-01', status: 'due', kind: 'subscription' });
  for (const [o, i, a] of [['order_TESTA00001', 'INV-A', 1000], ['order_TESTB00001', 'INV-B', 2000], ['order_TESTC00001', 'INV-C', 3000], ['order_TESTD00001', 'INV-D', 4000]]) await db.doc('platformPayOrders/' + o).set({ orderId: o, schoolId: 'abcd-school', invoiceId: i, amountInr: a, amountPaise: a * 100, status: 'created', createdAt: T.now(), merchantScope: 'aziz', mode: 'test' });
});

test('LC-045 success, replay, same payment again, failed, wrong amount, wrong merchant, bad signature', { skip }, async () => {
  const r1 = await hook(captured('order_TESTA00001', 'pay_TESTA00001', 100000), 'evt_TEST0000001'); assert.equal(r1.code, 200);
  assert.equal((await inv('INV-A')).status, 'paid'); assert.equal(await entries('INV-A'), 1);
  const r2 = await hook(captured('order_TESTA00001', 'pay_TESTA00001', 100000), 'evt_TEST0000001'); assert.match(r2.body, /already done/, 'a replayed event is not run again');
  await hook(captured('order_TESTA00001', 'pay_TESTA00001', 100000), 'evt_TEST0000002'); assert.equal(await entries('INV-A'), 1, 'the same payment under a new event id still counts once');
  assert.equal((await db.doc('platformWebhookEvents/evt_TEST0000001').get()).data().processingStatus, 'done');
  await hook(captured('order_TESTB00001', 'pay_TESTB00001', 200000, 'aziz-invoice', 'failed'), 'evt_TEST0000003'); assert.equal((await inv('INV-B')).status, 'due', 'a failed payment records nothing');
  await hook(captured('order_TESTB00001', 'pay_TESTB00002', 100, 'aziz-invoice'), 'evt_TEST0000004'); assert.equal((await inv('INV-B')).status, 'due', 'a wrong amount records nothing'); assert.equal(await entries('INV-B'), 0);
  await hook(captured('order_TESTB00001', 'pay_TESTB00003', 200000, 'aziz-fee'), 'evt_TEST0000005'); assert.equal((await inv('INV-B')).status, 'due', 'an institution fee payment never counts as an AZIZ payment');
  const raw = Buffer.from(JSON.stringify(captured('order_TESTB00001', 'pay_TESTB00004', 200000))); const out = { code: 0 };
  await fn.razorpayWebhook({ method: 'POST', rawBody: raw, get: (h) => (h === 'x-razorpay-signature' ? '0'.repeat(64) : '') }, { status(c) { out.code = c; return this; }, send() { return this; } });
  assert.equal(out.code, 400); assert.equal((await inv('INV-B')).status, 'due', 'a forged call is refused before anything is read or written');
  const redacted = (await db.doc('platformWebhookEvents/evt_TEST0000001').get()).data(); assert.equal(redacted.payment.id, 'pay_TESTA00001'); assert.equal(redacted.payment.notes, undefined);
});

test('LC-045/046 authorized then captured by the sweep after a missed webhook; the webhook arriving afterwards (out of order) changes nothing', { skip }, async () => {
  const calls = []; const pays = { pay_TESTC00001: { id: 'pay_TESTC00001', order_id: 'order_TESTC00001', status: 'authorized', amount: 300000, currency: 'INR' } };
  const rzp = async (method, path) => { calls.push(method + ' ' + path); const m = path.match(/^\/payments\/(pay_[A-Za-z0-9]+)(\/capture)?$/); if (m) { if (m[2]) { pays[m[1]].status = 'captured'; } return pays[m[1]]; }
    const o = path.match(/^\/orders\/(order_[A-Za-z0-9]+)\/payments$/); if (o) return { items: Object.values(pays).filter((p) => p.order_id === o[1]) }; throw new Error('unexpected ' + path); };
  const addMonths = (t) => t; const api = pp.makePlanPayApi({ db, FieldValue: FV, Timestamp: T, HttpsError: Error, logger: { warn() {}, error() {}, info() {} }, rzp, keyId: () => 'rzp_test_x', keySecret: () => 's', today: () => '2026-12-30', addMonths,
    settle: ap.settle, entryId: ap.paymentEntryId, sendEmail: async () => ({ ok: true }), afterStart: async () => {}, invoicePdf: async () => ({}) });
  const s = await api.sweep(Date.now()); assert.ok(s.paid >= 1); assert.ok(calls.includes('POST /payments/pay_TESTC00001/capture'), 'an authorized payment is captured first');
  assert.equal((await inv('INV-C')).status, 'paid'); await hook(captured('order_TESTC00001', 'pay_TESTC00001', 300000), 'evt_TEST0000006'); assert.equal(await entries('INV-C'), 1);
  const again = await api.sweep(Date.now()); assert.equal(again.paid, 0, 'running the sweep again records nothing new');
});

test('LC-045 refunds: partial pending then processed; full refund of the rest; Razorpay\'s cap; a retry reuses the refund Razorpay already made', { skip }, async () => {
  await db.doc('schools/abcd-school/invoices/INV-D').set({ period: '2026-12', amount: 4000, amountPaid: 4000, dueOn: '2026-12-01', status: 'paid', kind: 'subscription' });
  await db.doc('platformConfig/refundSettings').set({ enabled: true, manual: true, apiRefund: true, dualApproval: false });
  const pay = { status: 'captured', amount: 400000, amount_refunded: 0 }; const made = []; let next = 'pending';
  const api = rf.makeRefundApi({ db, Timestamp: T, requirePlatformAdmin: async () => ({ uid: 'admin1', email: 'admin1@example.com' }), accessAudit: () => {}, today: () => '2026-12-30', newId: (p) => p + '-' + Math.random().toString(36).slice(2, 8).toUpperCase(), HttpsError: class extends Error { constructor(c, m) { super(m); this.code = c; } },
    rzpRefund: async (paymentId, paise, refundId) => { const r = { id: 'rfnd_TEST' + (made.length + 1) + 'AAAA', status: next, amount: paise, notes: { refundId } }; made.push(r); pay.amount_refunded += paise; return r; },
    rzpPayment: async () => pay, rzpRefundsOf: async () => ({ items: made }), rzpRefundGet: async (id) => made.find((x) => x.id === id) });
  const r = (data) => ({ data, auth: { uid: 'admin1' } });
  const a = await api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-D', type: 'partial', amount: 1500, mode: 'api', paymentRef: 'pay_TESTD00001', key: 'PART000001' })); await api.approve(r({ id: a.id }));
  const p1 = await api.process(r({ id: a.id })); assert.equal(p1.status, 'pending', 'Razorpay has not sent it yet'); assert.equal((await inv('INV-D')).refundHold, 1500);
  await hook({ event: 'refund.processed', created_at: 2, payload: { refund: { entity: { ...made[0], status: 'processed' } } } }, 'evt_TEST0000007');
  assert.equal((await db.doc('platformRefunds/' + a.id).get()).data().status, 'completed'); assert.equal((await inv('INV-D')).refunded, 1500); assert.equal((await inv('INV-D')).refundHold, 0);
  next = 'processed'; const b = await api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-D', type: 'full', mode: 'api', paymentRef: 'pay_TESTD00001', key: 'FULL000001' })); assert.equal(b.amount, 2500, 'full = what is left');
  await api.approve(r({ id: b.id })); const p2 = await api.process(r({ id: b.id })); assert.equal(p2.status, 'completed'); assert.equal((await inv('INV-D')).refunded, 4000);
  await assert.rejects(api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-D', type: 'partial', amount: 1, mode: 'api', paymentRef: 'pay_TESTD00001', key: 'OVER000001' })), /Nothing is left to refund/);
  // Razorpay's own figures are lower than the books (refunded elsewhere): refused, and the refund stays approved for a person to look at.
  await db.doc('schools/abcd-school/invoices/INV-D').update({ refunded: 0 }); pay.amount_refunded = 390000;
  const c = await api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-D', type: 'partial', amount: 500, mode: 'api', paymentRef: 'pay_TESTD00001', key: 'CAP0000001' })); await api.approve(r({ id: c.id }));
  await assert.rejects(api.process(r({ id: c.id })), /only Rs 100 left/); assert.equal((await db.doc('platformRefunds/' + c.id).get()).data().status, 'approved');
  // A retry after a time-out: Razorpay already made a refund for this request, so it is reused, not sent again.
  pay.amount_refunded = 0; made.push({ id: 'rfnd_TESTRETRY01', status: 'processed', amount: 50000, notes: { refundId: c.id } }); const before = made.length;
  const p3 = await api.process(r({ id: c.id })); assert.equal(p3.status, 'completed'); assert.equal(made.length, before, 'no second refund sent');
});

test('Batch 118c: a card refund with no payment id takes the bill\'s own Razorpay payment; a bill without one is refused at the start', { skip }, async () => {
  await db.doc('schools/abcd-school/invoices/INV-E').set({ period: '2026-12', amount: 2000, amountPaid: 2000, dueOn: '2026-12-01', status: 'paid', kind: 'subscription' });
  await db.doc('schools/abcd-school/invoices/INV-E/payments/PAY-pay-TESTE00001').set({ kind: 'payment', amount: 2000, method: 'gateway', status: 'verified', reference: 'pay_TESTE00001', by: 'razorpay', at: T.now(), auditId: 'online' });
  await db.doc('schools/abcd-school/invoices/INV-F').set({ period: '2026-12', amount: 1000, amountPaid: 1000, dueOn: '2026-12-01', status: 'paid', kind: 'subscription' });
  await db.doc('platformConfig/refundSettings').set({ enabled: true, manual: true, apiRefund: true, dualApproval: false });
  const pay = { status: 'captured', amount: 200000, amount_refunded: 0 }; const asked = [];
  const api = rf.makeRefundApi({ db, Timestamp: T, requirePlatformAdmin: async () => ({ uid: 'admin1', email: 'admin1@example.com' }), accessAudit: () => {}, today: () => '2026-12-30', newId: (p) => p + '-' + Math.random().toString(36).slice(2, 8).toUpperCase(), HttpsError: class extends Error { constructor(c, m) { super(m); this.code = c; } },
    rzpRefund: async (paymentId, paise, refundId) => { asked.push(paymentId); pay.amount_refunded += paise; return { id: 'rfnd_TESTE0000001', status: 'processed', amount: paise, notes: { refundId } }; },
    rzpPayment: async () => pay, rzpRefundsOf: async () => ({ items: [] }) });
  const r = (data) => ({ data, auth: { uid: 'admin1' } });
  const a = await api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-E', type: 'partial', amount: 500, mode: 'api', key: 'NOPAYID001' }));
  assert.equal((await db.doc('platformRefunds/' + a.id).get()).data().paymentRef, 'pay_TESTE00001');
  await api.approve(r({ id: a.id })); assert.equal((await api.process(r({ id: a.id }))).status, 'completed'); assert.deepEqual(asked, ['pay_TESTE00001']);
  await assert.rejects(api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-F', type: 'full', mode: 'api', key: 'NOPAYID002' })), /no online \(Razorpay\) payment/);
  // a refund saved earlier with an empty payment id is filled in when it is processed
  await db.doc('platformRefunds/RF-OLDEMPTY01').set({ schoolId: 'abcd-school', invoiceId: 'INV-E', type: 'partial', status: 'approved', mode: 'api', amountPaise: 10000, paymentRef: '', history: [] });
  await api.process(r({ id: 'RF-OLDEMPTY01' })); assert.equal((await db.doc('platformRefunds/RF-OLDEMPTY01').get()).data().paymentRef, 'pay_TESTE00001');
});


test('Batch 118e: a bare Razorpay refusal (balance too low) keeps the refund approved with a plain explanation, and it can be pressed again', { skip }, async () => {
  await db.doc('schools/abcd-school/invoices/INV-G').set({ period: '2026-12', amount: 3000, amountPaid: 3000, dueOn: '2026-12-01', status: 'paid', kind: 'subscription' });
  await db.doc('schools/abcd-school/invoices/INV-G/payments/PAY-pay-TESTG00001').set({ kind: 'payment', amount: 3000, method: 'gateway', status: 'verified', reference: 'pay_TESTG00001', by: 'razorpay', at: T.now(), auditId: 'online' });
  let balanceLow = true; const pay = { status: 'captured', amount: 300000, amount_refunded: 0 };
  const api = rf.makeRefundApi({ db, Timestamp: T, requirePlatformAdmin: async () => ({ uid: 'admin1', email: 'admin1@example.com' }), accessAudit: () => {}, today: () => '2026-12-30', newId: (p) => p + '-' + Math.random().toString(36).slice(2, 8).toUpperCase(), HttpsError: class extends Error { constructor(c, m) { super(m); this.code = c; } },
    rzpRefund: async (paymentId, paise, refundId) => { if (balanceLow) throw new Error('The card service refused this: invalid request sent'); return { id: 'rfnd_TESTG0000001', status: 'processed', amount: paise, notes: { refundId } }; },
    rzpPayment: async () => pay, rzpRefundsOf: async () => ({ items: [] }) });
  const r = (data) => ({ data, auth: { uid: 'admin1' } });
  const a = await api.create(r({ schoolId: 'abcd-school', invoiceId: 'INV-G', type: 'full', mode: 'api', key: 'BALANCE001' })); await api.approve(r({ id: a.id }));
  await assert.rejects(api.process(r({ id: a.id })), /Razorpay balance is lower than the refund/);
  assert.equal((await db.doc('platformRefunds/' + a.id).get()).data().status, 'approved', 'stays approved, nothing was sent');
  balanceLow = false; assert.equal((await api.process(r({ id: a.id }))).status, 'completed');
});
