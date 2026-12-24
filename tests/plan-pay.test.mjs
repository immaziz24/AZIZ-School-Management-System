// Features 071/097 part 1: schools pay AZIZ online. Pure checks plus the whole flow against a simulated Firestore and Razorpay.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const pp = require('../functions/plan-pay.js');
const ap = require('../functions/autopay.js');

const SECRET = 'test_secret_123';
const sign = (o, p) => crypto.createHmac('sha256', SECRET).update(o + '|' + p).digest('hex');
const addMonths = (t, n) => { const [y, m, d] = t.split('-').map(Number); const x = new Date(Date.UTC(y, m - 1 + n, d)); return x.toISOString().slice(0, 10); };

test('checkout signature: only the right secret, order and payment pass', () => {
  const s = sign('order_ABC123', 'pay_XYZ789');
  assert.equal(pp.checkoutSignatureOk('order_ABC123', 'pay_XYZ789', s, SECRET), true);
  assert.equal(pp.checkoutSignatureOk('order_ABC123', 'pay_OTHER1', s, SECRET), false);
  assert.equal(pp.checkoutSignatureOk('order_ABC123', 'pay_XYZ789', s, 'wrong'), false);
  assert.equal(pp.checkoutSignatureOk('order_ABC123', 'pay_XYZ789', 'nothex', SECRET), false);
  assert.equal(pp.checkoutSignatureOk('bad', 'pay_XYZ789', s, SECRET), false);
  assert.equal(pp.checkoutSignatureOk('order_ABC123', 'pay_XYZ789', s, ''), false);
});

test('start invoice: setup fee + first cycle, plan fields, only before a plan starts (trial or pending)', () => {
  const billing = { status: 'trial', plan: 'trial' };
  const price = { planId: 'elite', cycleMonths: 3, amount: 2700, monthlyPrice: 900, quote: { setupMinor: 500000 } };
  const plan = { active: true, name: 'Elite', studentLimit: 500, staffLimit: 60, storageMb: 5000 };
  const s = pp.startPlan({ billing, price, plan, today: '2026-12-23', addMonths });
  assert.equal(s.invoice.amount, 7700);
  assert.equal(s.invoice.dueOn, '2026-12-23');
  assert.match(s.invoice.note, /first quarter Rs 2700 \+ setup fee Rs 5000/);
  assert.deepEqual([s.fields.plan, s.fields.status, s.fields.renewsOn, s.fields.cycleMonths, s.fields.autoBilling, s.fields.studentLimit], ['elite', 'active', '2027-03-23', 3, true, 500]);
  assert.match(pp.startPlan({ billing: { status: 'active' }, price, plan, today: '2026-12-23', addMonths }).error, /not started a plan yet/);
  assert.equal(pp.startPlan({ billing: { status: 'pending', plan: 'none' }, price, plan, today: '2026-12-23', addMonths }).error, undefined, 'Batch 2: a school registered by the Super Admin starts its plan the same way');
  assert.match(pp.startPlan({ billing, price: null, plan, today: '2026-12-23', addMonths }).error, /Choose a plan/);
  assert.match(pp.startPlan({ billing, price, plan: { ...plan, active: false }, today: '2026-12-23', addMonths }).error, /no longer available/);
  assert.match(pp.startPlan({ billing, price: { ...price, amount: 0 }, plan, today: '2026-12-23', addMonths }).error, /no price/);
  assert.equal(pp.startPlan({ billing, price: { ...price, quote: {} }, plan, today: '2026-12-23', addMonths }).invoice.amount, 2700, 'no setup fee');
});

test('owing, order body and webhook parsing', () => {
  assert.equal(pp.owingOf({ status: 'due', amount: 1000, amountPaid: 300 }), 700);
  assert.equal(pp.owingOf({ status: 'paid', amount: 1000 }), 0);
  assert.deepEqual(pp.orderBody('abcd-school', 'INV-1', 700), { amount: 70000, currency: 'INR', receipt: 'abcd-school|INV-1', payment_capture: 1, notes: { kind: 'aziz-invoice', schoolId: 'abcd-school', invoiceId: 'INV-1' } });
  const ev = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_AAA111', order_id: 'order_BBB222', status: 'captured', amount: 70000, currency: 'INR', notes: { kind: 'aziz-invoice' } } } } };
  assert.deepEqual(pp.webhookPayment(ev), { orderId: 'order_BBB222', paymentId: 'pay_AAA111', amountInr: 700 });
  assert.equal(pp.webhookPayment({ ...ev, event: 'subscription.charged' }), null, 'renewal events stay with autopay');
  assert.equal(pp.webhookPayment({ event: 'payment.captured', payload: { payment: { entity: { ...ev.payload.payment.entity, notes: {} } } } }), null, 'other payments ignored');
  assert.equal(pp.webhookPayment({ event: 'payment.captured', payload: { payment: { entity: { ...ev.payload.payment.entity, status: 'failed' } } } }), null);
  assert.equal(pp.paymentMatches({ status: 'captured', order_id: 'order_X', amount: 70000, currency: 'INR' }, { orderId: 'order_X', amountInr: 700 }), true);
  assert.equal(pp.paymentMatches({ status: 'captured', order_id: 'order_X', amount: 100, currency: 'INR' }, { orderId: 'order_X', amountInr: 700 }), false, 'wrong amount');
  assert.equal(pp.paymentMatches({ status: 'captured', order_id: 'order_Y', amount: 70000 }, { orderId: 'order_X', amountInr: 700 }), false, 'wrong order');
});

// ---- Simulated Firestore (enough for transactions, queries and nested collections) ----
function fakeDb(seed) {
  const store = new Map(Object.entries(seed));
  const snap = (path) => ({ exists: store.has(path), id: path.split('/').pop(), data: () => store.get(path), ref: ref(path) });
  function ref(path) {
    return { path, id: path.split('/').pop(), get: async () => snap(path), set: async (v) => { store.set(path, { ...v }); },
      update: async (v) => { if (!store.has(path)) throw new Error('missing ' + path); store.set(path, { ...store.get(path), ...v }); },
      collection: (c) => coll(path + '/' + c) };
  }
  function coll(path) {
    const q = (filters) => ({
      where: (f, op, v) => q([...filters, [f, op, v]]), limit: () => q(filters),
      get: async () => { const docs = [...store.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map(snap)
        .filter((d) => filters.every(([f, op, v]) => (op === 'in' ? v.includes(d.data()[f]) : d.data()[f] === v))); return { docs, size: docs.length, empty: !docs.length }; },
    });
    return { doc: (id) => ref(path + '/' + id), ...q([]) };
  }
  const db = {
    store, doc: (p) => ref(p), collection: (p) => coll(p),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, v) => { store.set(r.path, { ...v }); }, update: (r, v) => { store.set(r.path, { ...store.get(r.path), ...v }); },
      create: (r, v) => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, { ...v }); } }),
  };
  return db;
}
class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
function setup(seed, { started = [], rzpPayments = {}, key = 'rzp_test_key' } = {}) {
  const db = fakeDb(seed); const emails = []; let n = 0;
  const rzp = async (method, path, body) => {
    if (method === 'POST' && path === '/orders') { n += 1; return { id: 'order_TEST0000' + n, amount: body.amount }; }
    const m = path.match(/^\/payments\/(pay_[A-Za-z0-9]+)$/); if (m) return rzpPayments[m[1]];
    const o = path.match(/^\/orders\/(order_[A-Za-z0-9]+)\/payments$/); if (o) return { items: Object.values(rzpPayments).filter((p) => p.order_id === o[1]) };
    throw new Error('unexpected ' + method + ' ' + path);
  };
  const api = pp.makePlanPayApi({ db, FieldValue: { serverTimestamp: () => 'now' }, Timestamp: { now: () => ({ toMillis: () => Date.now() }) }, HttpsError, logger: { warn() {}, error() {}, info() {} },
    rzp, keyId: () => key, keySecret: () => SECRET, today: () => '2026-12-23', addMonths, settle: ap.settle, entryId: ap.paymentEntryId,
    sendEmail: async (m) => { emails.push(m); return { ok: true }; },
    afterStart: async (sid) => { started.push(sid); const pend = db.store.get('schools/' + sid + '/billing/pendingUpgrade'); db.store.set('schools/' + sid + '/billing/main', { ...db.store.get('schools/' + sid + '/billing/main'), ...pend.fields }); db.store.set('schools/' + sid + '/billing/pendingUpgrade', { ...pend, status: 'applied' }); },
    invoicePdf: async () => ({ ok: true }) });
  return { db, api, emails, started, rzpPayments };
}
const owner = (data) => ({ auth: { uid: 'o1', token: { email: 'owner@abcd.test' } }, data: { schoolId: 'abcd-school', ...data } });
const base = {
  'schools/abcd-school': { name: 'ABCD School', contactEmail: 'office@abcd.test' },
  'schools/abcd-school/members/o1': { role: 'owner', active: true },
  'schools/abcd-school/members/t1': { role: 'teacher', active: true },
};

test('trial school: choose plan, pay setup + first cycle, plan starts, receipt emailed; repeat payment counts once', async () => {
  const started = [];
  const { db, api, emails, rzpPayments } = setup({ ...base,
    'schools/abcd-school/billing/main': { plan: 'trial', status: 'trial' },
    'schools/abcd-school/billing/price': { planId: 'elite', cycleMonths: 1, amount: 900, monthlyPrice: 900, quote: { setupMinor: 200000 } },
    'plans/elite': { active: true, name: 'Elite', studentLimit: 500, staffLimit: 60, storageMb: 5000 } }, { started });
  const info = await api.info(owner());
  assert.deepEqual(info.start, { planName: 'Elite', cycleMonths: 1, recurring: 900, setup: 2000, total: 2900 });
  await assert.rejects(api.begin({ ...owner({ start: true }), auth: { uid: 't1', token: {} } }), /Only the school owner/);
  const r = await api.begin(owner({ start: true }));
  assert.equal(r.amountInr, 2900); assert.equal(r.keyId, 'rzp_test_key');
  const again = await api.begin(owner({ start: true }));
  assert.equal(again.invoiceId, r.invoiceId, 'pressing twice reuses one start invoice');
  assert.equal(db.store.get('schools/abcd-school/invoices/' + r.invoiceId).amount, 2900);
  // A forged page message is refused before anything is recorded.
  await assert.rejects(api.confirm(owner({ orderId: r.orderId, paymentId: 'pay_FAKE01', signature: '0'.repeat(64) })), /could not be confirmed/);
  // Razorpay says the payment is only for a smaller amount: refused.
  rzpPayments.pay_SMALL1 = { id: 'pay_SMALL1', order_id: r.orderId, status: 'captured', amount: 100, currency: 'INR' };
  await assert.rejects(api.confirm(owner({ orderId: r.orderId, paymentId: 'pay_SMALL1', signature: sign(r.orderId, 'pay_SMALL1') })), /not confirmed/);
  rzpPayments.pay_GOOD01 = { id: 'pay_GOOD01', order_id: r.orderId, status: 'captured', amount: 290000, currency: 'INR' };
  const c = await api.confirm(owner({ orderId: r.orderId, paymentId: 'pay_GOOD01', signature: sign(r.orderId, 'pay_GOOD01') }));
  assert.equal(c.ok, true);
  const inv = db.store.get('schools/abcd-school/invoices/' + r.invoiceId);
  assert.deepEqual([inv.status, inv.amountPaid, inv.paidOn], ['paid', 2900, '2026-12-23']);
  const entry = db.store.get('schools/abcd-school/invoices/' + r.invoiceId + '/payments/PAY-pay-GOOD01');
  assert.deepEqual([entry.method, entry.status, entry.reference, entry.amount], ['gateway', 'verified', 'pay_GOOD01', 2900]);
  assert.deepEqual(started, ['abcd-school']);
  const bill = db.store.get('schools/abcd-school/billing/main');
  assert.deepEqual([bill.status, bill.plan, bill.renewsOn, bill.autoBilling], ['active', 'elite', '2027-01-23', true]);
  assert.equal(emails.length, 1); assert.equal(emails[0].to, 'office@abcd.test'); assert.match(emails[0].subject, /Rs 2,900/);
  // The webhook and the sweep later see the same payment: nothing changes.
  const ev = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_GOOD01', order_id: r.orderId, status: 'captured', amount: 290000, currency: 'INR', notes: { kind: 'aziz-invoice' } } } } };
  assert.equal(await api.webhook(ev), true);
  await api.sweep(Date.now());
  assert.equal(db.store.get('schools/abcd-school/invoices/' + r.invoiceId).amountPaid, 2900);
  assert.equal(emails.length, 1, 'one receipt only');
  await assert.rejects(api.begin(owner({ invoiceId: r.invoiceId })), /already paid/);
});

test('overdue renewal on a suspended school: paid by webhook while the page was closed, school reactivated', async () => {
  const { db, api, emails } = setup({ ...base,
    'schools/abcd-school/billing/main': { plan: 'elite', status: 'suspended', note: 'Suspended automatically: invoice unpaid since 2026-11-01' },
    'schools/abcd-school/invoices/INV-AUTO-2026-11': { period: '2026-11', amount: 900, dueOn: '2026-11-01', status: 'overdue' } });
  const r = await api.begin(owner({ invoiceId: 'INV-AUTO-2026-11' }));
  assert.equal(r.amountInr, 900, 'a suspended school can still pay');
  const ev = (amt) => ({ event: 'order.paid', payload: { payment: { entity: { id: 'pay_WEB001', order_id: r.orderId, status: 'captured', amount: amt, currency: 'INR', notes: { kind: 'aziz-invoice' } } } } });
  await api.webhook(ev(100));
  assert.equal(db.store.get('schools/abcd-school/invoices/INV-AUTO-2026-11').status, 'overdue', 'wrong amount ignored');
  await api.webhook(ev(90000));
  assert.equal(db.store.get('schools/abcd-school/invoices/INV-AUTO-2026-11').status, 'paid');
  assert.equal(db.store.get('schools/abcd-school/billing/main').status, 'active');
  assert.equal(emails.length, 1);
});

test('sweep: records a paid order Razorpay knows about, leaves unpaid ones, expires old ones; manual suspensions stay', async () => {
  const old = { toMillis: () => Date.now() - 4 * 86400000 };
  const { db, api, rzpPayments } = setup({ ...base,
    'schools/abcd-school/billing/main': { plan: 'elite', status: 'suspended', note: 'Suspended by support' },
    'schools/abcd-school/invoices/INV-A': { period: '2026-12', amount: 500, dueOn: '2026-12-30', status: 'due' },
    'schools/abcd-school/invoices/INV-B': { period: '2026-12', amount: 300, dueOn: '2026-12-30', status: 'due' },
    'platformPayOrders/order_SWEEP1': { orderId: 'order_SWEEP1', schoolId: 'abcd-school', invoiceId: 'INV-A', amountInr: 500, status: 'created', createdAt: { toMillis: () => Date.now() } },
    'platformPayOrders/order_SWEEP2': { orderId: 'order_SWEEP2', schoolId: 'abcd-school', invoiceId: 'INV-B', amountInr: 300, status: 'created', createdAt: { toMillis: () => Date.now() } },
    'platformPayOrders/order_OLD001': { orderId: 'order_OLD001', schoolId: 'abcd-school', invoiceId: 'INV-B', amountInr: 300, status: 'created', createdAt: old } });
  rzpPayments.pay_AUTH01 = { id: 'pay_AUTH01', order_id: 'order_SWEEP1', status: 'captured', amount: 50000, currency: 'INR' };
  const r = await api.sweep(Date.now());
  assert.deepEqual(r, { checked: 3, paid: 1, expired: 1 });
  assert.equal(db.store.get('schools/abcd-school/invoices/INV-A').status, 'paid');
  assert.equal(db.store.get('schools/abcd-school/invoices/INV-B').status, 'due');
  assert.equal(db.store.get('platformPayOrders/order_OLD001').status, 'expired');
  assert.equal(db.store.get('schools/abcd-school/billing/main').status, 'suspended', 'a suspension made by support is not lifted');
});

test('no key configured: online payment is off and says so', async () => {
  const { api } = setup({ ...base, 'schools/abcd-school/billing/main': { plan: 'elite', status: 'active' },
    'schools/abcd-school/invoices/INV-C': { period: '2026-12', amount: 500, dueOn: '2026-12-30', status: 'due' } }, { key: '' });
  assert.equal((await api.info(owner())).online, false);
  await assert.rejects(api.begin(owner({ invoiceId: 'INV-C' })), /not switched on/);
});
