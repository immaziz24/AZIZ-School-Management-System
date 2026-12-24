// Financial Intelligence Centre, Batch 5: income vs expenses, non-teaching payroll, approval separation, the server-only audit trail,
// reconciliation, school isolation, and that no browser can read or write the finance records (rules on the emulator).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');
const sf = require('../functions/school-finance.js'); const fg = require('../functions/fee-gateway.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
const db = admin.firestore(app); const { Timestamp } = admin.firestore;
const fin = sf.makeSchoolFinance({ db, HttpsError, Timestamp, todayIST: () => '2026-12-24', logger: { warn() {}, error() {}, info() {} }, schoolIdPattern: /^[A-Za-z0-9_-]{1,60}$/, gateway: null, phoneOf: fg.phoneOf });
const SID = 'fin5-' + Date.now().toString(36); const OTHER = SID + '-b';
const call = (uid, action, data = {}, schoolId = SID) => fin.handle({ auth: { uid, token: { email: uid + '@x.in' } }, data: { schoolId, action, ...data } });
const P = (path, s = SID) => db.doc('schools/' + s + '/' + path);
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const token = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/demo-aziz', aud: 'demo-aziz', sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@x.in', email_verified: true, firebase: { sign_in_provider: 'password' } }) + '.'; };
const rest = async (method, uid, path, body) => (await fetch('http://' + host + '/v1/projects/demo-aziz/databases/(default)/documents/' + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token(uid) }, ...(body ? { body: JSON.stringify({ fields: body }) } : {}) })).status;

run('Batch 5: income vs expenses, payroll, approvals, audit, reconciliation, isolation, rules', async () => {
  const w = db.batch(); w.set(db.doc('schools/' + SID), { name: 'Five School' }); w.set(db.doc('schools/' + OTHER), { name: 'Other School' });
  for (const [u, r] of [['owner1', 'owner'], ['acc1', 'accountant'], ['pri1', 'principal'], ['t1', 'teacher'], ['clerk1', 'office']]) w.set(P('members/' + u), { role: r, active: true, name: u });
  w.set(P('members/ownerB', OTHER), { role: 'owner', active: true }); w.set(P('academicYears/y26', OTHER), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' });
  w.set(P('academicYears/y26'), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' }); w.set(P('classes/c1'), { name: 'Class 1' });
  w.set(P('feeStructures/y26_c1_tuition'), { yearId: 'y26', classId: 'c1', head: 'tuition', name: 'Tuition Fee', amount: 10000, dueOn: '2026-04-10' });
  for (const s of ['s1', 's2']) { w.set(P('students/' + s), { name: 'Kid ' + s, status: 'active' }); w.set(P('enrollments/y26_' + s), { studentId: s, yearId: 'y26', classId: 'c1' }); }
  w.set(P('payments/R-1'), { studentId: 's1', yearId: 'y26', amount: 6000, date: '2026-11-05', method: 'cash', receiptNo: 'R-1', receivedBy: 'x' });
  w.set(P('expenses/EX1'), { date: '2026-11-08', category: 'Electricity', amount: 1500 }); w.set(P('expenses/EX2'), { date: '2026-11-09', category: 'Teacher salary', amount: 5000 });
  w.set(P('payroll/t1_2026-11'), { staffUid: 't1', month: '2026-11', basic: 4000, allowances: 0, deductions: 0 }); w.set(P('budgets/B1'), { month: '2026-11', category: 'electricity', amount: 2000 });
  w.set(P('staffDirectory/SD1'), { name: 'Ramu', role: 'Peon' });
  await w.commit(); await call('owner1', 'enable');
  // N: income vs expenses with teaching / non-teaching payroll and budget
  await assert.rejects(call('acc1', 'payrollSave', { staffId: 'SD1', month: '2026-11', basic: 1000 }), /Only the school owner/);
  await assert.rejects(call('owner1', 'payrollSave', { staffId: 'SD1', month: '2026-11', basic: 1000, deductions: 2000 }), /Deductions/);
  await call('owner1', 'payrollSave', { staffId: 'SD1', month: '2026-11', basic: 1200, allowances: 100, deductions: 0, paidOn: '2026-11-30' });
  await call('owner1', 'payrollSave', { staffId: 'clerk1', month: '2026-11', basic: 2000 });
  const sl = await call('acc1', 'staffList'); assert.ok(sl.staff.some((x) => x.id === 'SD1' && !x.teaching) && sl.staff.some((x) => x.id === 't1' && x.teaching));
  const pr = await call('pri1', 'profit', { yearId: 'y26', from: '2026-11-01', to: '2026-11-30' }); const t = pr.totals;
  assert.equal(t.feesReceivedPaise, 600000); assert.equal(t.teachingSalaryPaise, 400000); assert.equal(t.otherSalaryPaise, 330000); assert.equal(t.expensesPaise, 150000); assert.equal(t.excludedSalaryLikePaise, 500000);
  assert.equal(t.surplusPaise, 600000 - 400000 - 330000 - 150000); assert.equal(pr.budget[0].actualPaise, 150000); assert.equal(pr.budget[0].variancePaise, 50000);
  // O004: the fee office asks for a bill change; the owner approves. The requested change does not count until then.
  const req = await call('acc1', 'adjust', { studentId: 's2', billId: 'y26_s2_tuition_once', amount: -1000, reason: 'Late joiner' }); assert.equal(req.requested, true);
  assert.equal((await P('finStudents/y26_s2').get()).data().netPaise, 1000000);
  const ex = await call('pri1', 'adjust', { studentId: 's2', yearId: 'y26', amount: 300, name: 'ID card', reason: 'Lost ID card' }); assert.equal(ex.requested, true);
  const pend = await call('owner1', 'pendingApprovals'); assert.equal(pend.rows.length, 2);
  await assert.rejects(call('acc1', 'adjustDecide', { id: req.id, approve: true }), /Only the school owner/);
  await call('owner1', 'adjustDecide', { id: req.id, approve: true }); await call('owner1', 'adjustDecide', { id: ex.id, approve: true });
  assert.equal((await P('finStudents/y26_s2').get()).data().netPaise, 1000000 - 100000 + 30000);
  // Two-person approval: the owner's own request goes to the principal; nobody approves their own.
  await call('owner1', 'approvalsSave', { twoPerson: true });
  const own = await call('owner1', 'adjust', { studentId: 's1', billId: 'y26_s1_tuition_once', amount: -500, reason: 'Goodwill' }); assert.equal(own.requested, true);
  await assert.rejects(call('owner1', 'adjustDecide', { id: own.id, approve: true }), /someone else must approve/);
  await assert.rejects(call('acc1', 'adjustDecide', { id: own.id, approve: true }), /principal approves/);
  await call('pri1', 'adjustDecide', { id: own.id, approve: true });
  const rq = await call('owner1', 'refundRequest', { paymentId: 'R-1', amount: 100, reason: 'Excess paid', approveNow: true }); assert.equal(rq.status, 'requested', 'no self-approval shortcut with two-person approval');
  await assert.rejects(call('owner1', 'refundDecide', { refundId: rq.refundId, approve: true, paidBy: 'cash' }), /someone else must approve/);
  await call('pri1', 'refundDecide', { refundId: rq.refundId, approve: true, paidBy: 'cash' });
  const dq = await call('acc1', 'discountSave', { studentId: 's1', kind: 'percent', value: 5, type: 'merit', reason: 'Topper' });
  await assert.rejects(call('pri1', 'discountDecide', { id: dq.id, approve: true }), /Only the school owner/); await call('owner1', 'discountDecide', { id: dq.id, approve: true });
  await call('owner1', 'approvalsSave', { twoPerson: false });
  // O003 / O007: server-only audit trail with who and role
  const au = await call('acc1', 'audit', { from: '2026-01-01', to: '2099-01-01' }); assert.ok(au.rows.length >= 10);
  assert.ok(au.rows.some((x) => x.what === 'fee-adjust-request' && x.role === 'accountant')); assert.ok(au.rows.some((x) => x.what === 'payroll-save' && x.role === 'owner'));
  const auq = await call('acc1', 'audit', { from: '2026-01-01', to: '2099-01-01', q: 'goodwill' }); assert.ok(auq.rows.length >= 1);
  // O006 reconciliation: all fine, then a stored total is corrupted and found, then rebuilt
  const rc = await call('owner1', 'reconcile', { yearId: 'y26' }); assert.equal(rc.ok, true, JSON.stringify(rc.checks.filter((c) => !c.ok)));
  await P('finStudents/y26_s1').update({ balancePaise: 1 }); await P('finBills/y26_s1_tuition_once').update({ paidPaise: 1 });
  const bad = await call('owner1', 'reconcile', { yearId: 'y26' }); assert.equal(bad.ok, false); assert.deepEqual(bad.checks.filter((c) => !c.ok).map((c) => c.key).sort(), ['bills', 'students']);
  await call('owner1', 'rebuild'); assert.equal((await call('owner1', 'reconcile', { yearId: 'y26' })).ok, true);
  // O001 permissions; O002 isolation: an owner of another school is refused everywhere here, and ours there
  const pm = await call('pri1', 'permissions'); assert.ok(pm.matrix.length >= 6); assert.equal(pm.people.length, 3);
  for (const a of ['status', 'overview', 'students', 'transactions', 'audit', 'reconcile']) await assert.rejects(call('ownerB', a, { yearId: 'y26' }), /owner, principal or fee office/);
  await assert.rejects(call('owner1', 'overview', {}, OTHER), /owner, principal or fee office/);
  await assert.rejects(call('t1', 'student', { studentId: 's1' }), /owner, principal or fee office/);
  // O002 / O007 rules: no browser (not even the owner) can read, change or delete any finance record
  for (const path of ['finBills/y26_s1_tuition_once', 'finStudents/y26_s1', 'finSettings/main', 'finAudit/x', 'finAdjust/x', 'finRefunds/x', 'finReceipts/x', 'finDiscounts/x', 'finWriteoffs/x', 'finCounters/receipt-y26', 'finOptOut/s1', 'finReminderLog/x', 'finPromises/x']) {
    assert.equal(await rest('GET', 'owner1', 'schools/' + SID + '/' + path), 403, 'read ' + path);
    assert.equal(await rest('PATCH', 'owner1', 'schools/' + SID + '/' + path, { x: { stringValue: 'y' } }), 403, 'write ' + path);
    assert.equal(await rest('DELETE', 'owner1', 'schools/' + SID + '/' + path), 403, 'delete ' + path);
  }
  for (const path of ['payGateways/S_' + SID, 'feeOrders/x', 'finSchools/' + SID, 'finReceiptTokens/x', 'payLinks/x']) assert.equal(await rest('GET', 'owner1', path), 403, 'read ' + path);
  const audSnap = await db.collection('schools/' + SID + '/finAudit').limit(1).get(); assert.equal(await rest('DELETE', 'owner1', 'schools/' + SID + '/finAudit/' + audSnap.docs[0].id), 403, 'audit entry cannot be deleted');
});
