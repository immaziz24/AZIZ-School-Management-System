// Tests for the Tuition & Coaching shared engine (Phase 2): money, due dates, payments, validation, and the structure of the server functions and screens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const block = src.match(/\/\/ --- tuition rules begin[\s\S]*?\/\/ --- tuition rules end ---/);
assert.ok(block, 'tuition rules block is missing');
const lib = new Function(block[0] + '\n; return { nextCycle, planFor, updatePlan, subjectList, rupeesToPaise, validDate, validTime, todayIST, cycleOf, daysInMonth, dueDateFor, chargeIdFor, chargeStatus, allocatePayment, receiptNoFor, checkStudent, checkBatch, checkPayment, checkAttendanceEntries, checkTuitionPayment, payDetailLine, RECEIPT_NO, RECEIPT_SIZES, receiptNoWith, checkReceiptSettings, tuitionSetupSteps, SETUP_STEPS, amountInWords };')();

const student = { name: 'Anika Sen', className: 'Class 9', guardianName: 'Ravi Sen', guardianMobile: '+91 98300 12345', joiningDate: '2026-11-03', monthlyFee: '500', dueDay: 5 };
const charge = (id, due, amount, paid = 0) => ({ id, dueDate: due, amountPaise: amount, paidPaise: paid });

test('rupees convert to whole paise and bad amounts are refused', () => {
  assert.equal(lib.rupeesToPaise('500'), 50000); assert.equal(lib.rupeesToPaise('500.5'), 50050); assert.equal(lib.rupeesToPaise('1,250.25'), 125025); assert.equal(lib.rupeesToPaise(0), 0);
  for (const bad of ['-5', 'abc', '1.234', '', '1e3', '99999999999']) assert.equal(lib.rupeesToPaise(bad), null, bad);
});

test('dates, cycles and month-end due dates', () => {
  assert.equal(lib.validDate('2026-02-29'), false); assert.equal(lib.validDate('2028-02-29'), true); assert.equal(lib.validDate('2026-13-01'), false);
  assert.equal(lib.cycleOf('2026-11-03'), '2026-11');
  assert.equal(lib.dueDateFor('2026-02', 31), '2026-02-28'); assert.equal(lib.dueDateFor('2028-02', 31), '2028-02-29'); assert.equal(lib.dueDateFor('2026-04', 31), '2026-04-30'); assert.equal(lib.dueDateFor('2026-11', 5), '2026-11-05');
  assert.equal(lib.todayIST(Date.UTC(2026, 10, 30, 19, 0)), '2026-12-01');
  assert.equal(lib.chargeIdFor('ST-ABC123', '2026-11'), 'ST-ABC123_2026-11');
});

test('charge status: paid, unpaid and overdue', () => {
  assert.equal(lib.chargeStatus(charge('a', '2026-11-05', 50000, 50000), '2026-12-01'), 'paid');
  assert.equal(lib.chargeStatus(charge('a', '2026-11-05', 50000, 10000), '2026-11-05'), 'unpaid');
  assert.equal(lib.chargeStatus(charge('a', '2026-11-05', 50000, 10000), '2026-11-06'), 'overdue');
});

test('payments are allocated to the oldest due first, partly or fully, and never over the balance', () => {
  const cs = [charge('B', '2026-11-05', 50000), charge('A', '2026-10-05', 50000, 20000)];
  assert.deepEqual(lib.allocatePayment(cs, 40000).allocations, [{ chargeId: 'A', amountPaise: 30000 }, { chargeId: 'B', amountPaise: 10000 }]);
  assert.deepEqual(lib.allocatePayment(cs, 50000, 'B').allocations, [{ chargeId: 'B', amountPaise: 50000 }]);
  assert.ok(lib.allocatePayment(cs, 80001).error); assert.ok(lib.allocatePayment(cs, 50001, 'B').error); assert.ok(lib.allocatePayment(cs, 0).error); assert.ok(lib.allocatePayment(cs, 100, 'Z').error);
  assert.equal(lib.allocatePayment(cs, 80000).allocations.reduce((t, a) => t + a.amountPaise, 0), 80000);
  assert.equal(lib.receiptNoFor(7), 'R-000007');
});

test('student form: valid, and each invalid field is named', () => {
  const ok = lib.checkStudent(student, '2026-11-26'); assert.equal(ok.ok, true); assert.equal(ok.clean.monthlyFeePaise, 50000); assert.equal(ok.clean.dueDay, 5); assert.equal(ok.clean.status, 'active');
  const bad = lib.checkStudent({ name: 'A', className: '', guardianName: '', guardianMobile: '12', joiningDate: '2026-02-30', monthlyFee: 'x', dueDay: 40, admissionFee: '-1' }, '2026-11-26');
  assert.equal(bad.ok, false);
  for (const k of ['name', 'className', 'guardianName', 'guardianMobile', 'joiningDate', 'monthlyFee', 'dueDay', 'admissionFee']) assert.ok(bad.errors[k], k);
});

test('batch form needs days, times and an end after the start', () => {
  const v = { name: 'Class 9 Maths', className: 'Class 9', subject: 'Maths', days: ['Mon', 'Wed', 'Mon', 'Xyz'], startTime: '16:00', endTime: '17:30' };
  const ok = lib.checkBatch(v); assert.equal(ok.ok, true); assert.deepEqual(ok.clean.days, ['Mon', 'Wed']);
  assert.ok(lib.checkBatch({ ...v, days: [] }).errors.days); assert.ok(lib.checkBatch({ ...v, endTime: '15:00' }).errors.endTime); assert.ok(lib.checkBatch({ ...v, startTime: '' }).errors.startTime);
});

test('payment form: amount, method, date and a request key are all required', () => {
  const v = { amount: '250', method: 'upi', paidOn: '2026-11-20', idempotencyKey: 'abcd1234-efgh' };
  assert.equal(lib.checkPayment(v, '2026-11-26').ok, true);
  assert.ok(lib.checkPayment({ ...v, amount: '0' }, '2026-11-26').errors.amount); assert.ok(lib.checkPayment({ ...v, method: 'card' }, '2026-11-26').errors.method);
  assert.ok(lib.checkPayment({ ...v, paidOn: '2026-11-27' }, '2026-11-26').errors.paidOn); assert.ok(lib.checkPayment({ ...v, idempotencyKey: '' }, '2026-11-26').errors.idempotencyKey);
});

test('attendance entries: no future date, no duplicates, only known statuses and ids', () => {
  const e = [{ studentId: 'ST-ABC123', status: 'present' }, { studentId: 'ST-ABC124', status: 'late' }];
  assert.equal(lib.checkAttendanceEntries(e, '2026-11-20', '2026-11-26').entries.length, 2);
  assert.ok(lib.checkAttendanceEntries(e, '2026-11-27', '2026-11-26').error); assert.ok(lib.checkAttendanceEntries([e[0], e[0]], '2026-11-20', '2026-11-26').error);
  assert.ok(lib.checkAttendanceEntries([{ studentId: 'ST-ABC123', status: 'maybe' }], '2026-11-20', '2026-11-26').error); assert.ok(lib.checkAttendanceEntries([{ studentId: 'bad', status: 'present' }], '2026-11-20', '2026-11-26').error);
  assert.ok(lib.checkAttendanceEntries([], '2026-11-20', '2026-11-26').error);
});

const CALLABLES = ['tuitionStudentSave', 'tuitionStudentStatus', 'tuitionStudentList', 'tuitionBatchSave', 'tuitionBatchArchive', 'tuitionBatchList', 'tuitionFees', 'tuitionChargeAdjust', 'tuitionPaymentRecord', 'tuitionPaymentUpdate', 'tuitionPaymentReverse', 'tuitionPayments', 'tuitionReceipt', 'tuitionReceiptsBulk', 'tuitionReceiptSettingsGet', 'tuitionReceiptSettingsSave', 'tuitionSetupStatus',
  'tuitionAttendanceGet', 'tuitionAttendanceMark', 'tuitionAttendanceHistory', 'tuitionDashboard', 'tuitionReport', 'institutionProfileSave'];
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };

const TEACHER_OK = ['tuitionBatchList', 'tuitionAttendanceGet', 'tuitionAttendanceMark', 'tuitionAttendanceHistory'];
test('every Phase 2 function is tenant-checked; only the four attendance and batch-view functions admit a teacher', () => {
  for (const n of CALLABLES.filter((x) => !TEACHER_OK.includes(x))) assert.match(bodyOf(n), /require(Institution|Member)\(request, (data|request\.data)(, \['owner'\], '[a-z]+')?\)/, n);
  for (const n of TEACHER_OK) { assert.match(bodyOf(n), /requireMember\(request, [a-z.]+, \['owner', 'teacher'\], 'attendance'\)|requireMember\(request, [a-z.]+, \['owner', 'teacher'\]\)/, n); assert.match(bodyOf(n), /canReachBatch/, n); }
  const g = src.slice(src.indexOf('async function requireMember'), src.indexOf('const requireInstitution'));
  assert.match(g, /unauthenticated/); assert.match(g, /memberships\/' \+ uid \+ '_' \+ tenantId/); assert.match(g, /roles\.includes\(m\.data\(\)\.role\)/); assert.match(g, /status !== 'active'/); assert.match(g, /TENANT_ID\.test/);
  assert.match(src, /const requireInstitution = \(request, data\) => requireMember\(request, data, \['owner'\]\)/);
  assert.match(g, /role === 'teacher' && i\.data\(\)\.type !== 'coaching'/);
});

test('quotas, receipts and payments are written in transactions with safe keys', () => {
  assert.match(bodyOf('tuitionStudentSave'), /runTransaction/); assert.match(bodyOf('tuitionStudentSave'), /resource-exhausted/);
  assert.match(bodyOf('tuitionBatchSave'), /resource-exhausted/); assert.match(bodyOf('tuitionStudentStatus'), /resource-exhausted/);
  const p = bodyOf('tuitionPaymentRecord'); assert.match(p, /runTransaction/); assert.match(p, /idempotencyKey/); assert.match(p, /duplicate: true/); assert.match(p, /postTuitionPayment/); assert.match(p, /allocatePayment/); assert.match(bodyOf('tuitionPaymentUpdate'), /postTuitionPayment/); assert.match(src, /'counters\.receipt': n/);
  const r = bodyOf('tuitionPaymentReverse'); assert.match(r, /already reversed/); assert.match(r, /audit\//);
  assert.match(bodyOf('tuitionChargeAdjust'), /audit\//); assert.match(bodyOf('tuitionAttendanceMark'), /attendance-corrected/);
  assert.match(src, /chargeIdFor\(d\.id, cycle\)/); assert.match(src, /generateInstitutionCharges/);
});

test('the client never sends plan, role, status or limits; no secret or rules change', () => {
  for (const n of CALLABLES) assert.doesNotMatch(bodyOf(n), /data\.(plan|role|limits|limit|usage)\b/, n);
  const ui = read('public/tuition-ui.mjs'); assert.doesNotMatch(ui, /innerHTML/); assert.doesNotMatch(ui, /apiKey|secret/i);
});

test('screens, routing and cache are wired', () => {
  const ui = read('public/tuition-ui.mjs') + read('public/academic-ui.mjs') + read('public/receipt.mjs') + read('public/setup-checklist.mjs'); for (const n of CALLABLES.filter((x) => x !== 'tuitionBatchList' || true)) assert.ok(ui.includes("'" + n + "'") || n === 'tuitionStudentList' || ui.includes(n), n);
  const inst = read('public/institution.mjs'); assert.match(inst, /mountTuition/); assert.match(inst, /tuition-ui\.mjs/);
  assert.match(read('.htaccess'), /tuition-ui\\\.mjs/); assert.match(read('public/institution.html'), /institution\.mjs\?v=tc-\d+/); assert.match(read('public/institution.html'), /@media print/);
});

const otpBlock = src.match(/\/\/ --- email code rules begin ---[\s\S]*?\/\/ --- email code rules end ---/);
test('email codes: six digits, hashed, limited resends, constant-time compare', async () => {
  assert.ok(otpBlock);
  const nodeCrypto = (await import('node:crypto')).default;
  const o = new Function('nodeCrypto', otpBlock[0] + '\n; return { newOtpCode, hashOtp, sameHash, otpSendDecision };')(nodeCrypto);
  for (let i = 0; i < 50; i++) assert.match(o.newOtpCode(), /^[0-9]{6}$/);
  const h = o.hashOtp('uid1', '123456'); assert.notEqual(h, o.hashOtp('uid2', '123456')); assert.equal(o.sameHash(h, o.hashOtp('uid1', '123456')), true); assert.equal(o.sameHash(h, o.hashOtp('uid1', '123457')), false); assert.equal(o.sameHash('', ''), false);
  const t = 1e12; assert.equal(o.otpSendDecision([], t).ok, true);
  assert.equal(o.otpSendDecision([t - 30000], t).status, 'wait');
  assert.equal(o.otpSendDecision([t - 70000], t).ok, true);
  assert.equal(o.otpSendDecision([t - 3000000, t - 2500000, t - 2000000, t - 1500000, t - 1000000], t).status, 'limit');
  assert.equal(o.otpSendDecision([t - 4000000], t).ok, true);
});

test('registration confirms the email with a code, not a link, and verifies on the server', () => {
  const reg = read('public/register.mjs'); assert.doesNotMatch(reg, /sendEmailVerification/); assert.match(reg, /verifyInstitutionOtp/); assert.match(reg, /6-digit/);
  const v = bodyOf('verifyInstitutionOtp'); assert.match(v, /runTransaction/); assert.match(v, /resource-exhausted/); assert.match(v, /emailVerified: true/); assert.match(v, /expired/);
  assert.doesNotMatch(bodyOf('sendInstitutionVerification'), /generateEmailVerificationLink/);
});

test('students and batches choose class and subject from the teacher\'s own lists, set in Settings from the full lists', () => {
  const ui = read('public/tuition-ui.mjs');
  assert.doesNotMatch(ui, /list: 'classes'|list: 'subjects'/); assert.match(ui, /choiceSelect\('className'/); assert.match(ui, /subjectPicker\(/); assert.match(ui, /Science group/); assert.match(ui, /Arts group/); assert.match(ui, /Commerce group/); assert.match(ui, /All subjects/);
  const ac = read('public/academic-ui.mjs'); assert.match(ac, /export const ALL_CLASSES/); assert.match(ac, /export const ALL_SUBJECTS/); assert.match(ac, /Classes offered/); assert.match(ac, /Subject library/);
});

test('a student or batch can have many subjects; a batch needs at least one', () => {
  const l = lib.subjectList({ subjects: ['Maths', ' English ', 'Maths', '', 'Art'] }); assert.deepEqual(l, ['Maths', 'English', 'Art']);
  assert.deepEqual(lib.subjectList({ subject: 'Maths, Art' }), ['Maths', 'Art']);
  assert.equal(lib.subjectList({ subjects: Array.from({ length: 40 }, (_, i) => 'S' + i) }).length, 25);
  const st = lib.checkStudent({ ...student, subjects: ['Mathematics', 'Science', 'Art'] }, '2026-11-26'); assert.equal(st.ok, true); assert.deepEqual(st.clean.subjects, ['Mathematics', 'Science', 'Art']); assert.equal(st.clean.subject, 'Mathematics, Science, Art');
  assert.equal(lib.checkStudent(student, '2026-11-26').ok, true);
  const b = { name: 'Class 5 All', className: 'Class 5', days: ['Mon'], startTime: '16:00', endTime: '17:00' };
  assert.ok(lib.checkBatch(b).errors.subjects); assert.equal(lib.checkBatch({ ...b, subjects: ['Maths', 'English'] }).ok, true);
});

test('a tuition or coaching owner who opens the school sign-in is sent to their own dashboard; the portal has Home links', () => {
  const si = read('public/sign-in.mjs'); assert.match(si, /resolveMyInstitutions/); assert.match(si, /location\.replace\('\/' \+ mine\[0\]\.type\)/); assert.match(si, /sign in at \/tuition or \/coaching/);
  const portal = read('public/institution.mjs'); assert.ok((portal.match(/Back to home/g) || []).length >= 2); assert.match(portal, /'Home'/);
});

test('the one sign-in page says this page is for tuition and coaching, and schools use their own website', () => {
  const idx = read('public/index.html'); assert.match(idx, /Tuition teachers and coaching centres sign in here\. Schools sign in on their own school website/); assert.match(idx, /href="\/register"/);
});

test('fee plan: a change starts from a chosen month and older months keep the old fee', () => {
  assert.equal(lib.nextCycle('2026-11'), '2026-12'); assert.equal(lib.nextCycle('2026-12'), '2027-01');
  const old = [{ from: '2026-09', monthlyFeePaise: 50000, dueDay: 5 }];
  const plan = lib.updatePlan(old, { from: '2027-01', monthlyFeePaise: 60000, dueDay: 10 });
  assert.equal(lib.planFor(plan, '2026-12', {}).monthlyFeePaise, 50000); assert.equal(lib.planFor(plan, '2027-01', {}).monthlyFeePaise, 60000); assert.equal(lib.planFor(plan, '2027-03', {}).dueDay, 10);
  assert.equal(lib.planFor([], '2026-11', { monthlyFeePaise: 30000, dueDay: 3 }).monthlyFeePaise, 30000);
  assert.equal(lib.planFor(plan, '2026-08', { monthlyFeePaise: 1, dueDay: 1 }).monthlyFeePaise, 1);
  const again = lib.updatePlan(plan, { from: '2026-12', monthlyFeePaise: 55000, dueDay: 5 }); assert.deepEqual(again.map((x) => x.from), ['2026-09', '2026-12']);
});

test('student money history, attendance by student, fee start month and calendar pickers are in place', () => {
  const ui = read('public/tuition-ui.mjs');
  assert.match(ui, /const ledger = async/); assert.match(ui, /'History'/); assert.match(ui, /feeEffectiveFrom/); assert.match(ui, /'studentId', roster/); assert.match(ui, /showPicker/);
  assert.match(read('public/institution.html'), /color-scheme:dark/);
  const f = bodyOf('tuitionFees'); assert.match(f, /studentId/); assert.match(bodyOf('tuitionStudentSave'), /fee-plan-changed/); assert.match(src, /planFor\(d\.data\(\)\.feePlan, cycle, d\.data\(\)\)/);
});

test('fee start month: defaults to joining month, later allowed, earlier or bad rejected', () => {
  assert.equal(lib.checkStudent(student, '2026-11-26').clean.feeStartCycle, '2026-11');
  const later = lib.checkStudent({ ...student, joiningDate: '2026-11-20', feeStartMonth: '2026-12' }, '2026-11-26'); assert.equal(later.ok, true); assert.equal(later.clean.feeStartCycle, '2026-12');
  assert.equal(lib.checkStudent({ ...student, feeStartMonth: '2026-10' }, '2026-11-26').errors.feeStartMonth, 'The fee cannot start before the joining month.');
  assert.ok(lib.checkStudent({ ...student, feeStartMonth: '2026-13' }, '2026-11-26').errors.feeStartMonth);
  assert.ok(lib.checkStudent({ ...student, feeStartMonth: '2029-01' }, '2026-11-26').errors.feeStartMonth);
});

// ---- Batch P1: seven payment methods, each with its own details ----
const pv = (method, details = { _: '' }, extra = {}) => ({ amount: '1000', method, paidOn: '2026-11-26', idempotencyKey: 'abcdef123456', details, ...extra });
const tp = (v) => lib.checkTuitionPayment(v, '2026-11-26');
test('P1: cash needs only the amount and date and is confirmed at once', () => {
  const r = tp(pv('cash')); assert.equal(r.ok, true); assert.equal(r.clean.pending, ''); assert.equal(r.clean.refKey, '');
  assert.ok(tp(pv('card')).errors.method); assert.ok(tp(pv('cash', {}, { amount: '0' })).errors.amount);
});
test('P1: UPI is confirmed only with a UTR; without it, it is pending verification and never counted', () => {
  assert.ok(tp(pv('upi', { app: 'gpay' })).errors.utr);
  const pend = tp(pv('upi', { app: 'gpay', status: 'pending' })); assert.equal(pend.ok, true); assert.equal(pend.clean.pending, 'verification');
  const ok = tp(pv('upi', { app: 'phonepe', utr: '4123 4567 8901', payerUpi: 'Ravi@okaxis' })); assert.equal(ok.ok, true); assert.equal(ok.clean.pending, '');
  assert.equal(ok.clean.details.utr, '412345678901'); assert.equal(ok.clean.refKey, 'utr:412345678901'); assert.equal(ok.clean.details.payerUpi, 'ravi@okaxis');
  assert.ok(tp(pv('upi', { utr: '12-34' })).errors.utr); assert.ok(tp(pv('upi', { utr: '412345678901', payerUpi: 'not an id' })).errors.payerUpi);
  assert.equal(lib.payDetailLine('upi', ok.clean.details), 'UPI · PhonePe · UTR 412345678901');
});
test('P1: bank transfer keeps NEFT/IMPS/RTGS, UTR and sender', () => {
  const r = tp(pv('bank', { mode: 'imps', utr: 'SBIN1234567890', senderName: 'Ravi Sen', senderBank: 'SBI' })); assert.equal(r.ok, true); assert.equal(r.clean.details.mode, 'imps');
  assert.equal(lib.payDetailLine('bank', r.clean.details), 'IMPS · SBI · UTR SBIN1234567890'); assert.ok(tp(pv('bank', { mode: 'neft' })).errors.utr);
});
test('P1: a cheque is always pending clearance, needs number, date and bank, and stale cheques are refused', () => {
  const r = tp(pv('cheque', { chequeNo: '123456', chequeDate: '2026-11-20', bankName: 'State Bank of India' })); assert.equal(r.ok, true);
  assert.equal(r.clean.pending, 'clearance'); assert.equal(r.clean.details.chequeStatus, 'received'); assert.equal(r.clean.refKey, 'chq:123456:statebankofindia');
  assert.ok(tp(pv('cheque', { chequeNo: '12345', chequeDate: '2026-11-20', bankName: 'SBI' })).errors.chequeNo);
  assert.ok(tp(pv('cheque', { chequeNo: '123456', chequeDate: '2026-07-01', bankName: 'SBI' })).errors.chequeDate);
  assert.ok(tp(pv('cheque', { chequeNo: '123456', chequeDate: '2026-11-20' })).errors.bankName);
  assert.equal(tp(pv('cheque', { chequeNo: '123456', chequeDate: '2026-12-20', bankName: 'SBI' })).ok, true, 'post-dated cheque is allowed');
});
test('P1: cards keep only network, last 4 and slip reference; a full card number, CVV, PIN or OTP is refused', () => {
  const r = tp(pv('debit_card', { network: 'rupay', last4: '4321', posRef: '123456789012' })); assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(lib.payDetailLine('debit_card', r.clean.details), 'RuPay debit card ****4321 · Ref 123456789012');
  assert.ok(tp(pv('credit_card', {})).errors.network);
  assert.ok(tp(pv('credit_card', { network: 'visa', last4: '4111111111111111' })).errors.cardLast4);
  assert.ok(tp(pv('credit_card', { network: 'visa', posRef: '4111 1111 1111 1111' })).errors.cardLast4);
  assert.ok(tp(pv('credit_card', { network: 'visa' }, { note: 'card 4111-1111-1111-1111' })).errors.cardLast4);
  assert.ok(tp(pv('debit_card', { network: 'visa' }, { note: 'cvv 123' })).errors.cardLast4);
  const keys = Object.keys(tp(pv('debit_card', { network: 'visa', cvv: '123', pin: '1234', cardNumber: '4111111111111111' })).clean.details);
  for (const bad of ['cvv', 'pin', 'otp', 'cardNumber']) assert.ok(!keys.includes(bad), bad + ' must never be kept');
});
test('P1: other needs a description', () => {
  assert.ok(tp(pv('other', {})).errors.description); assert.equal(tp(pv('other', { description: 'Demand draft', reference: 'DD 778' })).ok, true);
});
test('P1: pending payments are never counted, duplicates are blocked, and every status move is audited', () => {
  const rec = bodyOf('tuitionPaymentRecord'); assert.match(rec, /status: 'pending'/); assert.match(rec, /refClash/); assert.match(rec, /allocations: \[\]/);
  const up = bodyOf('tuitionPaymentUpdate'); for (const w of ["'verify'", "'clear'", "'bounce'", 'audit(', 'refClash', "status !== 'pending'"]) assert.ok(up.includes(w) || src.includes(w), w);
  assert.match(src, /const PAY_DEAD = \['reversed', 'failed', 'bounced', 'cancelled'\]/);
  // Every money total still counts only confirmed ('posted') payments.
  assert.doesNotMatch(src, /status === 'pending' \? x\.amountPaise/);
});
test('P1: the record payment screen has seven methods and never asks for a full card number', () => {
  const ui = read('public/tuition-ui.mjs');
  for (const m of ['cash', 'upi', 'bank', 'cheque', 'debit_card', 'credit_card', 'other']) assert.ok(ui.includes("'" + m + "'"), m);
  assert.match(ui, /tuitionPaymentUpdate/); assert.match(ui, /last4/); assert.doesNotMatch(ui, /name: ?'(cvv|pin|otp|cardNumber)'/i);
});
test('P1: older screens that send no details keep working exactly as before', () => {
  const r = lib.checkTuitionPayment({ amount: '500', method: 'upi', paidOn: '2026-11-26', idempotencyKey: 'abcdef123456', reference: 'UTR1' }, '2026-11-26');
  assert.equal(r.ok, true); assert.equal(r.clean.pending, ''); assert.equal(r.clean.reference, 'UTR1');
  assert.equal(lib.checkTuitionPayment({ amount: '500', method: 'cheque', paidOn: '2026-11-26', idempotencyKey: 'abcdef123456' }, '2026-11-26').clean.pending, '');
  assert.ok(lib.checkTuitionPayment({ amount: '500', method: 'debit_card', paidOn: '2026-11-26', idempotencyKey: 'abcdef123456' }, '2026-11-26').errors.method);
});

test('R1: amount in words uses the Indian system and paise', () => {
  assert.equal(lib.amountInWords(300000), 'Three Thousand Rupees Only');
  assert.equal(lib.amountInWords(125050), 'One Thousand Two Hundred Fifty Rupees and Fifty Paise Only');
  assert.equal(lib.amountInWords(100), 'One Rupee Only');
  assert.equal(lib.amountInWords(1250000000), 'One Crore Twenty Five Lakh Rupees Only');
});
test('R1: receipt numbers: prefix-year-sequence or the old R- form, and nothing else', () => {
  assert.equal(lib.receiptNoWith('AZT', 1, '2026-12-01'), 'AZT-2026-000001');
  assert.equal(lib.receiptNoWith('', 7, '2026-12-01'), 'R-000007');
  for (const ok of ['R-000001', 'AZT-2026-000001', 'A1-2027-1234567']) assert.match(ok, lib.RECEIPT_NO, ok);
  for (const bad of ['ACK-000001', 'azt-2026-000001', 'AZT-26-000001', '../x', 'TOOLONG1-2026-000001', '']) assert.doesNotMatch(bad, lib.RECEIPT_NO, bad);
  assert.deepEqual(lib.RECEIPT_SIZES, ['a4', 'a5', 'a6', 't80', 't58', 'digital']);
});
test('R1: receipt settings are checked; reserved prefixes and bad contacts are refused', () => {
  const ok = lib.checkReceiptSettings({ prefix: 'azt', email: 'a@b.in', website: 'www.x.in', phone: '+91 98300 12345', defaultSize: 'bogus', guardianMobile: 'x' });
  assert.ok(ok.ok); assert.equal(ok.clean.prefix, 'AZT'); assert.equal(ok.clean.defaultSize, 'a5'); assert.equal(ok.clean.guardianMobile, 'mask'); assert.equal(ok.clean.verify, true);
  for (const p of ['R', 'ACK', 'sr', 'A-B', 'A B']) assert.ok(lib.checkReceiptSettings({ prefix: p }).errors.prefix, p);
  const bad = lib.checkReceiptSettings({ email: 'nope', website: 'bad site', phone: 'abc' }); assert.ok(bad.errors.email && bad.errors.website && bad.errors.phone);
});
test('R1: receipt numbers come from one counter in the payment transaction; verification is public but shows only minimal facts', () => {
  const post = src.slice(src.indexOf('function postTuitionPayment('), src.indexOf('function postTuitionPayment(') + 6000);
  assert.match(post, /counters/); assert.match(post, /receiptVerify\//); assert.match(post, /randomBytes\(18\)/);
  const v = bodyOf('tuitionReceiptVerify'); assert.doesNotMatch(v, /studentName|guardian|mobile|details|lines/);
  assert.match(v, /verifyToken !== token/);
  assert.match(bodyOf('tuitionReceipt'), /recordedBy|receiptOut/);
  assert.doesNotMatch(src.slice(src.indexOf('function receiptOut'), src.indexOf('function receiptOut') + 800), /recordedBy:\s*x\.recordedBy/);
});
test('R1: the receipt module draws on canvas with no innerHTML, keeps no card numbers, and the verify page is routed', () => {
  const r = read('public/receipt.mjs'); assert.doesNotMatch(r, /innerHTML|apiKey|secret/); assert.match(r, /export async function renderReceipt/); assert.match(r, /Royal Executive/);
  for (const k of ['a4', 'a5', 'a6', 't80', 't58', 'digital']) assert.match(r, new RegExp('\\b' + k + ':'));
  assert.doesNotMatch(read('public/verify.mjs'), /innerHTML/);
  const ht = read('.htaccess'); assert.match(ht, /verify/); assert.match(ht, /receipt\\\.mjs/);
  assert.match(read('public/tuition-ui.mjs'), /receipt\.mjs\?v=rx-/); assert.match(read('public/academic-ui.mjs'), /mountReceiptSettings/);
});

test('R2: no duplicate label on any receipt; reprints never make a new receipt', () => {
  const r = read('public/receipt.mjs'); assert.doesNotMatch(r, /DUPLICATE COPY|'ORIGINAL'/);
  assert.doesNotMatch(bodyOf('tuitionReceipt'), /tx\.create\(ctx\.doc\('receipts\/|counters\.receipt/);
});
test('R2: "Verified" only after the Verify step; an entered UTR says it was recorded by the centre; account numbers are masked', () => {
  const r = read('public/receipt.mjs'); assert.match(r, /d\.verifiedOn \? 'Verified on '/); assert.match(r, /Reference recorded by centre/); assert.doesNotMatch(r, /confirmed \? 'Verified'/);
  assert.match(r, /maskAcct/); assert.match(bodyOf('tuitionPaymentUpdate'), /d\.verifiedOn = on/);
});
test('R2: the header comes from the saved Centre Profile, never hardcoded', () => {
  assert.match(src, /function liveBrand\(instData, set, studioData\)/); assert.match(bodyOf('tuitionReceipt'), /liveBrand\(ctx\.inst/);
  const post = src.slice(src.indexOf('function postTuitionPayment('), src.indexOf('function postTuitionPayment(') + 4000); assert.match(post, /liveBrand\(inst\.data\(\), set, studio/);
  assert.doesNotMatch(read('public/receipt.mjs'), /Aziz Science|Mothabari|Munna/);
});
test('R2: A5 is 148 x 210 mm at 300 dpi and the summary shows payable, discount, paid before, received and remaining', () => {
  const r = read('public/receipt.mjs'); assert.match(r, /a5: \{ label: 'A5 · 148 × 210 mm', w: 148, h: 210, pxmm: 11\.811/);
  for (const t of ['Total payable', 'Discount / concession', 'Previously paid', 'Remaining balance', 'AMOUNT RECEIVED']) assert.ok(r.includes(t), t);
});

test('setup checklist: worked out from saved data, skipping never counts as done, tuition owners only', () => {
  const fresh = lib.tuitionSetupSteps({ profile: { fullName: 'Rina Das', tuitionName: 'Rina Das', classes: [], subjects: [] }, students: 0, onboarding: { skipped: ['fees', 'nope'] } });
  assert.deepEqual(fresh.steps.map((s) => s.id), ['profile', 'classes', 'subjects', 'mapping', 'fees', 'branding', 'student']);
  assert.equal(fresh.complete, false); assert.equal(fresh.percent, 4);
  assert.equal(fresh.steps.find((s) => s.id === 'fees').skipped, true); assert.equal(fresh.steps.find((s) => s.id === 'fees').done, false);
  const full = lib.tuitionSetupSteps({ profile: { fullName: 'A B', tuitionName: 'X', locality: 'Malda', teachingMode: 'offline', classes: ['Class 8'], subjects: ['Maths'], classSubjects: { 'Class 8': ['Maths'] }, classFees: { 'Class 8': 50000 } },
    studio: { pro: { qualification: 'M.Sc', experienceYears: 0 }, design: { theme: 'royal' } }, hasPhoto: true, hasLogo: true, receiptSaved: true, students: 1, onboarding: { skipped: ['profile'] } });
  assert.equal(full.percent, 100); assert.equal(full.complete, true); assert.equal(full.steps[0].skipped, false, 'a finished step is never shown as skipped');
  const half = lib.tuitionSetupSteps({ profile: { classes: ['Class 8', 'Class 9'], classFees: { 'Class 8': 50000 }, classSubjects: { 'Class 8': ['Maths'] } } });
  assert.equal(half.steps.find((s) => s.id === 'fees').detail, '1/2'); assert.equal(half.steps.find((s) => s.id === 'mapping').done, false);
  const body = bodyOf('tuitionSetupStatus');
  assert.match(body, /ctx\.inst\.type !== 'tuition'/); assert.match(body, /config\/onboarding/); assert.doesNotMatch(body, /ctx\.ref\.(update|set)/, 'the checklist never changes the account itself');
  const ui = read('public/setup-checklist.mjs'); assert.match(ui, /sec: 'academic', sub: 'classes'/); assert.match(ui, /sec: 'fees', fsub: 'class'/);
  assert.match(read('public/tuition-ui.mjs'), /if \(inst\.type === 'tuition'\) mountSetupChecklist/);
  assert.match(read('.htaccess'), /setup-checklist\\\.mjs/);
});
