// Feature 097 part 2: student fees paid online into the school's / centre's own Razorpay account. Pure checks plus full flows
// against a simulated Firestore and a simulated Razorpay.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
const fg = createRequire(import.meta.url)('../functions/fee-gateway.js');

const MASTER = crypto.randomBytes(32).toString('hex');
const SECRET = 'SchoolSecret1234567890';
const sign = (o, p, s = SECRET) => crypto.createHmac('sha256', s).update(o + '|' + p).digest('hex');

test('secret encryption: round trip, wrong key fails, nothing readable stored', () => {
  const box = fg.encrypt(MASTER, SECRET);
  assert.equal(fg.decrypt(MASTER, box), SECRET);
  assert.ok(!JSON.stringify(box).includes(SECRET));
  assert.throws(() => fg.decrypt(crypto.randomBytes(32).toString('hex'), box));
  assert.throws(() => fg.encrypt('short', SECRET));
});

test('school balance matches the parent portal: latest year gets transport and concession; voided payments ignored', () => {
  const rows = fg.schoolBalances({
    placements: [{ yearId: '2025-26', classId: 'c5' }, { yearId: '2026-27', classId: 'c6' }],
    structures: [{ yearId: '2026-27', classId: 'c6', amount: 10000 }, { yearId: '2026-27', classId: 'c6', amount: 2000 }, { yearId: '2025-26', classId: 'c5', amount: 9000 }, { yearId: '2026-27', classId: 'c5', amount: 777 }],
    payments: [{ yearId: '2026-27', amount: 3000 }, { yearId: '2026-27', amount: 500, voided: true }, { yearId: '2025-26', amount: 9000 }],
    concessions: [{ amount: 1000 }], transportFee: 1500 });
  assert.deepEqual(rows, [{ yearId: '2026-27', due: 12500, paid: 3000, balance: 9500 }, { yearId: '2025-26', due: 9000, paid: 9000, balance: 0 }]);
  assert.deepEqual(fg.amountToPay(9500, undefined, false), { amount: 9500 });
  assert.deepEqual(fg.amountToPay(9500, 2000, false), { amount: 9500 }, 'part payment off: always the full balance');
  assert.deepEqual(fg.amountToPay(9500, 2000, true), { amount: 2000 });
  assert.deepEqual(fg.amountToPay(9500, 99999, true), { amount: 9500 }, 'never more than owed');
  assert.match(fg.amountToPay(9500, 0, true).error, /at least/);
  assert.match(fg.amountToPay(0, 10, true).error, /Nothing/);
  assert.equal(fg.receiptFor('pay_UFXGdhsfVQ9kwA'), 'ON-UFXGdhsfVQ9kwA');
  assert.ok(fg.KEY_ID.test('rzp_test_U9QoebR8qUOyub') && fg.KEY_ID.test('rzp_live_ABCDEFGH12') && !fg.KEY_ID.test('firebase functions:secrets:set'));
});

// ---- Simulated Firestore ----
function fakeDb(seed) {
  const store = new Map(Object.entries(seed)); let n = 0;
  const snap = (path) => ({ exists: store.has(path), id: path.split('/').pop(), data: () => store.get(path), ref: ref(path) });
  function ref(path) {
    return { path, id: path.split('/').pop(), get: async () => snap(path), set: async (v) => { store.set(path, { ...v }); }, delete: async () => { store.delete(path); },
      update: async (v) => { if (!store.has(path)) throw new Error('missing ' + path); store.set(path, { ...store.get(path), ...v }); } };
  }
  function coll(path) {
    const q = (filters) => ({ where: (f, op, v) => q([...filters, [f, op, v]]), limit: () => q(filters),
      get: async () => { const docs = [...store.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map(snap)
        .filter((d) => filters.every(([f, op, v]) => (op === '==' ? d.data()[f] === v : op === '>' ? d.data()[f] > v : true))); return { docs, size: docs.length, empty: !docs.length }; } });
    return { doc: (id) => ref(path + '/' + id), add: async (v) => { n += 1; store.set(path + '/A' + n, { ...v }); }, ...q([]) };
  }
  return { store, doc: (p) => ref(p), collection: (p) => coll(p),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), update: (r, v) => { store.set(r.path, { ...store.get(r.path), ...v }); }, create: (r, v) => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, { ...v }); } }) };
}
class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

// ---- Simulated Razorpay: keyed by account; checks Basic auth like the real one ----
function fakeRazorpay(accounts) {
  const payments = {}; let n = 0; const calls = [];
  const fetchFn = async (url, opt) => {
    const [kid, sec] = Buffer.from(String(opt.headers.Authorization).slice(6), 'base64').toString().split(':');
    const path = url.replace('https://api.razorpay.com/v1', ''); calls.push(opt.method + ' ' + path);
    const res = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
    if (accounts[kid] !== sec) return res(401, { error: { description: 'Authentication failed' } });
    if (opt.method === 'POST' && path === '/orders') { n += 1; return res(200, { id: 'order_FAKE0000' + n, ...JSON.parse(opt.body) }); }
    if (path.startsWith('/payments?')) return res(200, { items: Object.values(payments).filter((p) => p.account === kid) });
    let m = path.match(/^\/payments\/(pay_\w+)$/); if (m) return payments[m[1]] ? res(200, payments[m[1]]) : res(400, { error: { description: 'not found' } });
    m = path.match(/^\/orders\/(order_\w+)\/payments$/); if (m) return res(200, { items: Object.values(payments).filter((p) => p.order_id === m[1]) });
    m = path.match(/^\/payments\/(pay_\w+)\/capture$/); if (m) { payments[m[1]].status = 'captured'; return res(200, payments[m[1]]); }
    return res(404, {});
  };
  return { fetchFn, payments, calls };
}
const owner = (data, uid = 'o1') => ({ auth: { uid, token: { email: 'owner@abcd.test' } }, data });
function setup(seed, accounts) {
  const db = fakeDb(seed); const rp = fakeRazorpay(accounts); const posted = [];
  const api = fg.makeFeeGateway({ db, Timestamp: { now: () => ({ toMillis: () => Date.now() }) }, HttpsError, logger: { warn() {}, error() {}, info() {} }, masterKey: () => MASTER, fetchFn: rp.fetchFn,
    today: () => '2026-12-23', newId: () => 'X',
    requireSchoolOwner: async (r) => { if (r.auth.uid !== 'o1') throw new HttpsError('permission-denied', 'Only the school owner can do this.'); return r.data.schoolId; },
    requireInstOwner: async (r, d) => ({ tenantId: d.tenantId, doc: (p) => db.doc('institutions/' + d.tenantId + '/' + p) }),
    postInstitutionPayment: async (x) => { if (posted.some((p) => p.razorpayPaymentId === x.razorpayPaymentId)) return { receiptNo: 'R-000001', verifyToken: 'VT' }; posted.push(x); return { receiptNo: 'R-00000' + posted.length, verifyToken: 'VT' }; } });
  return { db, api, rp, posted };
}
const school = {
  'schools/abcd': { name: 'ABCD School' },
  'schools/abcd/familyAccess/p1': { active: true, studentId: 'stu-1', relation: 'parent' },
  'schools/abcd/familyAccess/p2': { active: true, studentId: 'stu-2', relation: 'parent' },
  'schools/abcd/enrollments/E1': { studentId: 'stu-1', yearId: '2026-27', classId: 'c6' },
  'schools/abcd/feeStructures/F1': { yearId: '2026-27', classId: 'c6', amount: 12000 },
  'schools/abcd/payments/R-1': { studentId: 'stu-1', yearId: '2026-27', amount: 2000, method: 'cash' },
};

test('school owner connects Razorpay: wrong keys refused, secret stored encrypted and never returned, switch off and disconnect', async () => {
  const { db, api } = setup(school, { rzp_test_SCHOOL0001: SECRET });
  await assert.rejects(api.save(owner({ schoolId: 'abcd', keyId: 'firebase functions:secrets:set', keySecret: SECRET })), /starts with rzp_test_/);
  await assert.rejects(api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: 'WrongSecret123' })), /refused the keys/);
  await assert.rejects(api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET }, 'p1')), /owner/);
  const v = await api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET, allowPartial: true }));
  assert.deepEqual([v.connected, v.mode, v.enabled, v.allowPartial], [true, 'test', true, true]);
  const stored = db.store.get('payGateways/S_abcd');
  assert.ok(!JSON.stringify(stored).includes(SECRET), 'secret is not stored readable');
  assert.ok(!JSON.stringify(await api.get(owner({ schoolId: 'abcd' }))).includes(SECRET), 'secret never sent back');
  await api.save(owner({ schoolId: 'abcd', enabled: false, allowPartial: true }));
  assert.equal(db.store.get('payGateways/S_abcd').enabled, false, 'toggle without re-entering the secret');
  assert.equal(fg.decrypt(MASTER, db.store.get('payGateways/S_abcd').secret), SECRET, 'secret kept');
  assert.ok([...db.store.keys()].some((k) => k.startsWith('schools/abcd/auditLog/')), 'audited');
  await api.remove(owner({ schoolId: 'abcd' }));
  assert.equal((await api.get(owner({ schoolId: 'abcd' }))).connected, false);
});

test('school parent pays online: only own child, amount from server, forged or short payments refused, counted once, sweep and report agree', async () => {
  const { db, api, rp } = setup(school, { rzp_test_SCHOOL0001: SECRET });
  const parent = (data, uid = 'p1') => ({ auth: { uid, token: { email: 'parent@x.test' } }, data: { schoolId: 'abcd', studentId: 'stu-1', ...data } });
  assert.equal((await api.schoolInfo(parent({}))).online, false, 'off until the owner connects');
  await api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET }));
  const info = await api.schoolInfo(parent({}));
  assert.deepEqual(info.years, [{ yearId: '2026-27', due: 12000, paid: 2000, balance: 10000 }]);
  await assert.rejects(api.schoolInfo(parent({}, 'p2')), /not linked/, 'another parent cannot see this child');
  const b = await api.schoolBegin(parent({ yearId: '2026-27', amount: 5 }));
  assert.equal(b.amountInr, 10000, 'part payment off: the full balance, whatever the page asks');
  assert.equal(b.keyId, 'rzp_test_SCHOOL0001', 'the school\'s own key');
  await assert.rejects(api.schoolConfirm(parent({ orderId: b.orderId, paymentId: 'pay_FORGED01', signature: '0'.repeat(64) })), /could not be confirmed/);
  rp.payments.pay_SHORT001 = { id: 'pay_SHORT001', order_id: b.orderId, status: 'captured', amount: 100, currency: 'INR', account: 'rzp_test_SCHOOL0001' };
  await assert.rejects(api.schoolConfirm(parent({ orderId: b.orderId, paymentId: 'pay_SHORT001', signature: sign(b.orderId, 'pay_SHORT001') })), /not confirmed/);
  rp.payments.pay_GOOD0001 = { id: 'pay_GOOD0001', order_id: b.orderId, status: 'authorized', amount: 1000000, currency: 'INR', account: 'rzp_test_SCHOOL0001', notes: { kind: 'aziz-fee', tenant: 'S_abcd', studentId: 'stu-1' } };
  const c = await api.schoolConfirm(parent({ orderId: b.orderId, paymentId: 'pay_GOOD0001', signature: sign(b.orderId, 'pay_GOOD0001') }));
  assert.equal(c.receiptNo, 'ON-GOOD0001');
  assert.ok(rp.calls.includes('POST /payments/pay_GOOD0001/capture'), 'an authorised payment is captured');
  const p = db.store.get('schools/abcd/payments/ON-GOOD0001');
  assert.deepEqual([p.studentId, p.yearId, p.amount, p.method, p.date, p.gatewayPaymentId], ['stu-1', '2026-27', 10000, 'online', '2026-12-23', 'pay_GOOD0001']);
  assert.deepEqual((await api.schoolInfo(parent({}))).years[0].balance, 0);
  const again = await api.schoolConfirm(parent({ orderId: b.orderId, paymentId: 'pay_GOOD0001', signature: sign(b.orderId, 'pay_GOOD0001') }));
  assert.equal(again.receiptNo, 'ON-GOOD0001');
  assert.equal([...db.store.keys()].filter((k) => k.startsWith('schools/abcd/payments/ON-')).length, 1, 'counted once');
  assert.deepEqual(await api.sweep(Date.now()), { checked: 0, paid: 0, expired: 0 });
  const rep = await api.report(owner({ schoolId: 'abcd' }));
  assert.equal(rep.total, 10000); assert.equal(rep.problems, 0); assert.equal(rep.rows[0].receiptNo, 'ON-GOOD0001');
  await assert.rejects(api.schoolBegin(parent({ yearId: '2026-27' })), /Nothing is due/);
});

test('page closed after paying: the sweep records it; an unpaid order expires after 3 days', async () => {
  const seed = { ...school, 'schools/abcd/payments/R-1': { studentId: 'stu-1', yearId: '2026-27', amount: 2000, method: 'cash' } };
  const { db, api, rp } = setup(seed, { rzp_test_SCHOOL0001: SECRET });
  await api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET, allowPartial: true }));
  const parent = { auth: { uid: 'p1', token: {} }, data: { schoolId: 'abcd', studentId: 'stu-1', yearId: '2026-27', amount: 4000 } };
  const b = await api.schoolBegin(parent);
  assert.equal(b.amountInr, 4000, 'part payment allowed');
  rp.payments.pay_LATE0001 = { id: 'pay_LATE0001', order_id: b.orderId, status: 'captured', amount: 400000, currency: 'INR', account: 'rzp_test_SCHOOL0001' };
  const old = await api.schoolBegin(parent);
  db.store.set('feeOrders/' + old.orderId, { ...db.store.get('feeOrders/' + old.orderId), createdAt: { toMillis: () => Date.now() - 4 * 86400000 } });
  assert.deepEqual(await api.sweep(Date.now()), { checked: 2, paid: 1, expired: 1 });
  assert.equal(db.store.get('schools/abcd/payments/ON-LATE0001').amount, 4000);
  assert.equal(db.store.get('feeOrders/' + old.orderId).status, 'expired');
});

test('coaching payment link: owner makes it, parent pays without signing in, posted once with a receipt; bad, expired or switched-off links refused', async () => {
  const seed = {
    'institutions/COA1': { name: 'Bright Coaching', status: 'active' },
    'institutions/COA1/students/ST-ABC123': { name: 'Riya Sharma Das', guardianMobile: '9876500000' },
    'institutions/COA1/feeCharges/ST-ABC123_2026-12': { studentId: 'ST-ABC123', balancePaise: 150000 },
    'institutions/COA1/feeCharges/ST-ABC123_2026-11': { studentId: 'ST-ABC123', balancePaise: 50050 },
    'institutions/COA1/feeCharges/ST-OTHER1_2026-12': { studentId: 'ST-OTHER1', balancePaise: 999900 },
  };
  const { db, api, rp, posted } = setup(seed, { rzp_live_COACHING01: 'CoachSecret12345' });
  const inst = (data) => owner({ tenantId: 'COA1', ...data });
  await assert.rejects(api.linkCreate(inst({ studentId: 'ST-ABC123' })), /Connect your Razorpay/);
  const v = await api.save(inst({ keyId: 'rzp_live_COACHING01', keySecret: 'CoachSecret12345' }));
  assert.equal(v.mode, 'live');
  const k = await api.linkCreate(inst({ studentId: 'ST-ABC123' }));
  assert.equal(k.dueInr, 2000.5); assert.ok(/^[A-Za-z0-9_-]{32}$/.test(k.token));
  const pub = (data) => ({ auth: null, data: { token: k.token, ...data } });
  const info = await api.linkInfo(pub({}));
  assert.deepEqual([info.centre, info.student, info.dueInr, info.online], ['Bright Coaching', 'Riya S.', 2000.5, true], 'only first name and initial on a forwardable link');
  const b = await api.linkBegin(pub({ amount: 1 }));
  assert.equal(b.amountInr, 2000.5, 'full balance when part payment is off');
  const s2 = (o, p) => crypto.createHmac('sha256', 'CoachSecret12345').update(o + '|' + p).digest('hex');
  await assert.rejects(api.linkConfirm(pub({ orderId: b.orderId, paymentId: 'pay_X0000001', signature: sign(b.orderId, 'pay_X0000001') })), /could not be confirmed/, 'signed with another secret');
  rp.payments.pay_COACH001 = { id: 'pay_COACH001', order_id: b.orderId, status: 'captured', amount: 200050, currency: 'INR', account: 'rzp_live_COACHING01' };
  const c = await api.linkConfirm(pub({ orderId: b.orderId, paymentId: 'pay_COACH001', signature: s2(b.orderId, 'pay_COACH001') }));
  assert.deepEqual([c.receiptNo, c.verifyToken], ['R-000001', 'VT']);
  assert.deepEqual(posted, [{ tenantId: 'COA1', studentId: 'ST-ABC123', amountPaise: 200050, razorpayPaymentId: 'pay_COACH001', orderId: b.orderId }]);
  await api.linkConfirm(pub({ orderId: b.orderId, paymentId: 'pay_COACH001', signature: s2(b.orderId, 'pay_COACH001') }));
  assert.equal(posted.length, 1, 'posted once');
  // Another student's order cannot be confirmed through this link.
  const other = { ...db.store.get('feeOrders/' + b.orderId), orderId: 'order_OTHER00001', studentId: 'ST-OTHER1', status: 'created' };
  db.store.set('feeOrders/order_OTHER00001', other);
  await assert.rejects(api.linkConfirm(pub({ orderId: 'order_OTHER00001', paymentId: 'pay_COACH002', signature: s2('order_OTHER00001', 'pay_COACH002') })), /Unknown payment/);
  await assert.rejects(api.linkInfo({ data: { token: 'short' } }), /not valid/);
  db.store.set('payLinks/' + k.token, { ...db.store.get('payLinks/' + k.token), expiresMs: Date.now() - 1 });
  await assert.rejects(api.linkInfo(pub({})), /expired/);
  db.store.set('payLinks/' + k.token, { ...db.store.get('payLinks/' + k.token), expiresMs: Date.now() + 1000 });
  await api.save(inst({ enabled: false }));
  assert.equal((await api.linkInfo(pub({}))).online, false);
  await assert.rejects(api.linkBegin(pub({})), /switched off/);
});
