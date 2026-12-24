// Financial Intelligence Centre, Batch 2: transactions, cheques, reversals, refunds, receipts, QR check, Razorpay sync / health / settlements.
// Real server code on the Firestore emulator (FIRESTORE_EMULATOR_HOST must be set) with a simulated Razorpay.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');
const sf = require('../functions/school-finance.js');
const fg = require('../functions/fee-gateway.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

const run = process.env.FIRESTORE_EMULATOR_HOST ? test : test.skip;
const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
const db = admin.firestore(app); const { Timestamp } = admin.firestore;
const SID = 'fin2-' + Date.now().toString(36); const KEY = 'S_' + SID;
const calls = []; let razor = {};
const gateway = {
  forSchool: async () => ({ key: KEY, keyId: 'rzp_test_X', mode: 'test', enabled: true, call: async (method, path, body) => { calls.push([method, path, body]); const h = Object.entries(razor).find(([k]) => (method + ' ' + path).startsWith(k)); if (!h) throw new Error('no fake for ' + path); return typeof h[1] === 'function' ? h[1](body) : h[1]; } }),
  applyFromSync: async (orderId, paymentId) => { await db.doc('schools/' + SID + '/payments/ON-' + paymentId.replace(/^pay_/, '')).set({ studentId: 's2', yearId: 'y26', amount: 500, date: '2026-12-24', method: 'online', receiptNo: 'ON-' + paymentId.replace(/^pay_/, ''), receivedBy: 'online', gatewayPaymentId: paymentId, gatewayOrderId: orderId }); return { receiptNo: 'x' }; },
  orders: () => db.collection('feeOrders'),
};
const fin = sf.makeSchoolFinance({ db, HttpsError, Timestamp, todayIST: () => '2026-12-24', logger: { warn() {}, error() {}, info() {} }, schoolIdPattern: /^[A-Za-z0-9_-]{1,60}$/, gateway, phoneOf: fg.phoneOf });
const call = (uid, action, data = {}) => fin.handle({ auth: { uid, token: { email: uid + '@x.in' } }, data: { schoolId: SID, action, ...data } });
const P = (path) => db.doc('schools/' + SID + '/' + path);
const led = async (st) => (await P('finStudents/y26_' + st).get()).data();

run('Batch 2: record, duplicates, cheques, reversal, refunds, receipts, verify, sync, health, settlements', async () => {
  const w = db.batch();
  w.set(db.doc('schools/' + SID), { name: 'Test School', address: 'Main Road', phone: '9000000000' });
  w.set(P('members/owner1'), { role: 'owner', active: true }); w.set(P('members/acc1'), { role: 'accountant', active: true }); w.set(P('members/pri1'), { role: 'principal', active: true });
  w.set(P('academicYears/y26'), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' }); w.set(P('classes/c1'), { name: 'Class 1' });
  w.set(P('feeStructures/y26_c1_tuition'), { yearId: 'y26', classId: 'c1', head: 'tuition', name: 'Tuition Fee', amount: 10000, dueOn: '2026-04-10' });
  for (const s of ['s1', 's2', 's3']) { w.set(P('students/' + s), { name: 'Kid ' + s + ' Roy', admissionNo: s.toUpperCase(), status: 'active', guardianPhone: '+91 98300 1234' + s.slice(1) }); w.set(P('enrollments/y26_' + s), { studentId: s, yearId: 'y26', classId: 'c1' }); }
  w.set(db.doc('payGateways/' + KEY), { keyId: 'rzp_test_X', enabled: true, secret: {} });
  await w.commit();
  await call('owner1', 'enable');
  await assert.rejects(call('pri1', 'recordPayment', { studentId: 's1', amount: 100, method: 'cash' }), /owner or the fee office/);

  // Cash (G002) with automatic numbered receipt (I001, I002) and fee lines.
  const a = await call('acc1', 'recordPayment', { studentId: 's1', amount: 3000, method: 'cash', date: '2026-12-20' });
  assert.equal(a.receiptNo, 'R2627-000001'); assert.equal(a.receipt.amountPaise, 300000); assert.equal(a.receipt.lines[0].category, 'Tuition Fee'); assert.equal(a.receipt.balanceAfterPaise, 700000);
  assert.equal(a.receipt.brand.name, 'Test School'); assert.match(a.receipt.verifyUrl, /verify#sc\./); assert.equal(a.receipt.guardianMobile, '9830012341');
  // Duplicate (G010): same student/amount/method/date refused, allowed when confirmed.
  await assert.rejects(call('acc1', 'recordPayment', { studentId: 's1', amount: 3000, method: 'cash', date: '2026-12-20' }), /already recorded/);
  const a2 = await call('acc1', 'recordPayment', { studentId: 's1', amount: 3000, method: 'cash', date: '2026-12-20', confirmDuplicate: true }); assert.equal(a2.receiptNo, 'R2627-000002');
  // UPI (G003) and bank (G005) need a reference; the same UTR again is a duplicate even for another student.
  await assert.rejects(call('acc1', 'recordPayment', { studentId: 's2', amount: 1000, method: 'upi' }), /UTR/);
  await call('acc1', 'recordPayment', { studentId: 's2', amount: 1000, method: 'upi', details: { utr: '412345678901', app: 'phonepe' } });
  await assert.rejects(call('acc1', 'recordPayment', { studentId: 's3', amount: 700, method: 'upi', details: { utr: '412345678901' } }), /already recorded/);
  await call('acc1', 'recordPayment', { studentId: 's3', amount: 700, method: 'bank', details: { utr: 'HDFC0001234', mode: 'neft' } });
  // Card (G004) keeps only the last 4 digits.
  await assert.rejects(call('acc1', 'recordPayment', { studentId: 's3', amount: 100, method: 'card', details: { last4: '4111111111111111' } }), /last 4/);
  const card = await call('acc1', 'recordPayment', { studentId: 's3', amount: 100, method: 'card', details: { last4: '4242', cardType: 'credit', network: 'visa' } }); assert.equal(card.receipt.method, 'credit_card');
  // Cheque (G006): pending until cleared, acknowledgement first; bounced never counts.
  const ch = await call('acc1', 'recordPayment', { studentId: 's2', amount: 2000, method: 'cheque', details: { chequeNo: '123456', chequeDate: '2026-12-22', bankName: 'SBI' } });
  assert.equal(ch.pending, true); assert.equal(ch.receipt.kind, 'ack'); assert.equal((await led('s2')).paidPaise, 100000);
  const cl = await call('acc1', 'chequeStatus', { paymentId: ch.receiptNo, status: 'cleared', date: '2026-12-24' }); assert.equal(cl.receiptNo, ch.receiptNo); assert.equal((await led('s2')).paidPaise, 300000);
  await assert.rejects(call('acc1', 'chequeStatus', { paymentId: ch.receiptNo, status: 'bounced' }), /already/);
  const ch2 = await call('acc1', 'recordPayment', { studentId: 's3', amount: 500, method: 'cheque', details: { chequeNo: '654321', chequeDate: '2026-12-22', bankName: 'PNB' } });
  await call('acc1', 'chequeStatus', { paymentId: ch2.receiptNo, status: 'bounced', reason: 'Insufficient funds' }); assert.equal((await led('s3')).paidPaise, 80000);
  // Reversal (G008): owner only, with a reason; the receipt is marked reversed.
  await assert.rejects(call('acc1', 'reversePayment', { paymentId: a2.receiptNo, reason: 'Entered twice' }), /Only the school owner/);
  await assert.rejects(call('owner1', 'reversePayment', { paymentId: a2.receiptNo, reason: '' }), /why/);
  await call('owner1', 'reversePayment', { paymentId: a2.receiptNo, reason: 'Entered twice' }); assert.equal((await led('s1')).paidPaise, 300000);
  assert.equal((await P('finReceipts/' + a2.receiptNo).get()).data().status, 'reversed');
  // Refund of a cash payment (G008, H009, I008): request by the fee office, approve by the owner, credit note, ledger and A015.
  const rq = await call('acc1', 'refundRequest', { paymentId: a.receiptNo, amount: 300, reason: 'Excess paid' }); assert.equal(rq.status, 'requested');
  await assert.rejects(call('acc1', 'refundDecide', { refundId: rq.refundId, approve: true }), /Only the school owner/);
  await assert.rejects(call('acc1', 'refundRequest', { paymentId: a.receiptNo, amount: 2800, reason: 'Too much' }), /more than what is left/);
  const dn = await call('owner1', 'refundDecide', { refundId: rq.refundId, approve: true, paidBy: 'cash' }); assert.equal(dn.creditNote, 'CN2627-000001');
  assert.equal((await led('s1')).paidPaise, 270000); assert.equal((await led('s1')).refundedPaise, 30000);
  // Online payment arriving from Razorpay gets its receipt automatically.
  await P('payments/ON-abc123').set({ studentId: 's1', yearId: 'y26', amount: 1000, date: '2026-12-24', method: 'online', receiptNo: 'ON-abc123', receivedBy: 'online', gatewayPaymentId: 'pay_abc123', gatewayOrderId: 'order_1', gatewayFeePaise: 2000, gatewayTaxPaise: 360 });
  await fin.onSourceChange(SID, 's1', 'y26', { newPayment: { id: 'ON-abc123', data: (await P('payments/ON-abc123').get()).data() } });
  const onNo = (await P('payments/ON-abc123').get()).data().finReceiptNo; assert.match(onNo, /^R2627-0000\d\d$/);
  await assert.rejects(call('owner1', 'reversePayment', { paymentId: 'ON-abc123', reason: 'x test' }), /refund it instead/);
  // Online refund goes through Razorpay with the school's keys.
  razor = { 'POST /payments/pay_abc123/refund': (b) => ({ id: 'rfnd_1', status: 'processed', amount: b.amount }) };
  const or = await call('owner1', 'refundRequest', { paymentId: 'ON-abc123', amount: 400, reason: 'Fee waived', approveNow: true }); assert.equal(or.status, 'done');
  assert.equal(calls.at(-1)[2].amount, 40000); const rdoc = (await db.collection('schools/' + SID + '/finRefunds').where('gatewayRefundId', '==', 'rfnd_1').get()).docs[0].data(); assert.equal(rdoc.route, 'razorpay');
  // Receipts: original / duplicate copies counted (I007), family can open only their own.
  const r1 = await call('acc1', 'receipt', { receiptNo: a.receiptNo }); const r2 = await call('acc1', 'receipt', { receiptNo: a.receiptNo }); assert.equal(r2.copies, r1.copies + 1);
  const familyOf = async (request) => ({ schoolId: SID, studentId: request.auth.uid === 'p1' ? 's1' : 's2' });
  const fr = await fin.mine({ auth: { uid: 'p1' }, data: { schoolId: SID, studentId: 's1', receiptNo: a.receiptNo } }, familyOf); assert.equal(fr.receipt.receiptNo, a.receiptNo);
  await assert.rejects(fin.mine({ auth: { uid: 'p2' }, data: { schoolId: SID, studentId: 's2', receiptNo: a.receiptNo } }, familyOf), /not ready/);
  // QR check (I006): valid, then shows reversed.
  const tok = r1.verifyToken; const v1 = await fin.verifyReceipt({ data: { token: tok } }); assert.equal(v1.valid, true); assert.equal(v1.student, 'Kid s.'); assert.equal(v1.schoolName, 'Test School');
  const tokRev = (await P('finReceipts/' + a2.receiptNo).get()).data().verifyToken; const v2 = await fin.verifyReceipt({ data: { token: tokRev } }); assert.equal(v2.valid, false); assert.equal(v2.status, 'Reversed');
  await assert.rejects(fin.verifyReceipt({ data: { token: 'x'.repeat(24) } }), /could not find/);
  // Transactions (G001, G007, G009) with online attempts.
  await db.doc('feeOrders/order_open').set({ tenant: KEY, kind: 'school', schoolId: SID, studentId: 's3', yearId: 'y26', amountPaise: 99900, status: 'created', createdAt: Timestamp.fromDate(new Date('2026-12-23T10:00:00+05:30')) });
  await db.doc('feeOrders/order_gone').set({ tenant: KEY, kind: 'school', schoolId: SID, studentId: 's3', yearId: 'y26', amountPaise: 88800, status: 'expired', createdAt: Timestamp.fromDate(new Date('2026-12-15T10:00:00+05:30')) });
  const tx = await call('pri1', 'transactions', { from: '2026-12-01', to: '2026-12-24' });
  const kinds = new Set(tx.rows.map((r) => r.status)); for (const k of ['posted', 'reversed', 'bounced', 'refund-done', 'pending-online', 'abandoned']) assert.ok(kinds.has(k), 'has ' + k);
  assert.equal(tx.totals.gatewayFeePaise, 2000); assert.ok(tx.totals.refundedPaise === 70000);
  const onlyUpi = await call('acc1', 'transactions', { from: '2026-12-01', method: 'upi' }); assert.ok(onlyUpi.rows.every((r) => r.method === 'upi'));
  const search = await call('acc1', 'transactions', { from: '2026-12-01', q: '412345678901' }); assert.equal(search.rows.length, 1);
  // Sync (H006): recovers an unconfirmed captured payment, fills fees, books a dashboard refund, notes a failure.
  await P('payments/ON-nofee1').set({ studentId: 's3', yearId: 'y26', amount: 300, date: '2026-12-23', method: 'online', receiptNo: 'ON-nofee1', receivedBy: 'online', gatewayPaymentId: 'pay_nofee1', gatewayOrderId: 'order_x' });
  razor = { 'GET /payments?count=100': { items: [
    { id: 'pay_lost1', status: 'captured', order_id: 'order_lost', amount: 50000, notes: { kind: 'aziz-fee', tenant: KEY, studentId: 's2' } },
    { id: 'pay_nofee1', status: 'captured', order_id: 'order_x', amount: 30000, fee: 600, tax: 108, method: 'upi', amount_refunded: 10000, notes: { kind: 'aziz-fee', tenant: KEY } },
    { id: 'pay_fail1', status: 'failed', order_id: 'order_open', amount: 99900, error_description: 'Payment was cancelled by the user', notes: { kind: 'aziz-fee', tenant: KEY } },
    { id: 'pay_other', status: 'captured', amount: 1, notes: { kind: 'something-else' } }] } };
  const sy = await call('acc1', 'gatewaySync'); assert.deepEqual([sy.checked, sy.recovered, sy.feesFilled, sy.failures, sy.dashboardRefunds], [3, 1, 1, 1, 1]);
  assert.equal((await P('payments/ON-nofee1').get()).data().gatewayFeePaise, 600); assert.equal((await db.doc('feeOrders/order_open').get()).data().lastFailReason, 'Payment was cancelled by the user');
  const sy2 = await call('acc1', 'gatewaySync'); assert.equal(sy2.dashboardRefunds, 0, 'dashboard refund booked once'); assert.equal(sy2.feesFilled, 0);
  // Health (H010) with live key check.
  razor = { 'GET /payments?count=1': { items: [] } };
  const hl = await call('acc1', 'gatewayHealth', { check: true }); assert.equal(hl.connected, true); assert.equal(hl.lastSyncOk, true); assert.equal(hl.keyCheck.ok, true); assert.equal(hl.week.started, 1);
  // Settlements (H007) and charges (H008).
  razor = { 'GET /settlements?count=100': { items: [{ id: 'setl_1', utr: 'UTR999', status: 'processed', created_at: 1798000000, amount: 99400, fees: 600, tax: 108 }] },
    'GET /settlements/recon/combined': { items: [{ type: 'payment', entity_id: 'pay_nofee1', settlement_id: 'setl_1', amount: 30000, settled: true }] } };
  const se = await call('owner1', 'settlements', { from: '2026-12-01', to: '2026-12-24' }); assert.equal(se.settlements[0].ourPayments, 1); assert.equal(se.settlements[0].utr, 'UTR999');
  assert.ok(se.totals.feesPaise >= 2600); assert.ok(se.unsettled.some((u) => u.paymentId === 'pay_abc123'));
  // Overview A015 shows the refunds; credit note numbering continued.
  const ov = await call('owner1', 'overview', { yearId: 'y26' }); assert.equal(ov.kpi.A015, 30000 + 40000 + 10000);
  const refs = await call('owner1', 'refunds'); assert.equal(refs.rows.filter((r) => r.creditNoteNo).length, 3);
  // Batch 3: analytics (E), targets, forecast (L), reports (M) on the same school.
  await assert.rejects(call('acc1', 'targetsSave', { targets: { '2026-12': 5000 } }), /Only the school owner/);
  await call('owner1', 'targetsSave', { targets: { '2026-12': 20000, '2027-01': '' } });
  const an = await call('pri1', 'analytics', { yearId: 'y26', from: '2026-12-01', to: '2026-12-24' });
  assert.equal(an.granularity, 'day'); assert.ok(an.now.grossPaise > 0); assert.ok(an.categories.length >= 1); assert.equal(an.months.find((m) => m.month === '2026-12').targetPaise, 2000000);
  const anUpi = await call('pri1', 'analytics', { yearId: 'y26', from: '2026-12-01', to: '2026-12-24', method: 'upi' }); assert.equal(anUpi.now.grossPaise, 100000);
  const fc = await call('pri1', 'forecast', { yearId: 'y26', sim: { increasePct: 8 } }); assert.equal(fc.assumptions.enough, false); assert.ok(fc.months.length >= 3); assert.equal(fc.nextYear.increasePct, 8); assert.ok(fc.risks.length >= 4);
  const day = await call('acc1', 'report', { kind: 'daily', date: '2026-12-24' }); assert.ok(day.rows.length >= 3); assert.equal(day.brand.name, 'Test School');
  assert.ok(day.byPerson.some((x) => x.key === 'acc1@x.in'));
  const mon = await call('acc1', 'report', { kind: 'monthly', month: '2026-12' }); assert.ok(mon.totals.grossPaise >= day.totals.grossPaise); assert.ok(mon.byCategory.length >= 1);
  const ann = await call('acc1', 'report', { kind: 'annual', yearId: 'y26' }); assert.equal(ann.byMonth.length, 12); assert.equal(ann.year.students, 3);
  const meth = await call('acc1', 'report', { kind: 'methods', from: '2026-12-01', to: '2026-12-24' }); assert.ok(meth.byMethod.length >= 4); assert.equal(meth.totals.gatewayFeePaise, 2600);
});
