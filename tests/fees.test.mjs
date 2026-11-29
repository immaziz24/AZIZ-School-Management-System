// Tests for Fees & Finance Phase 1: advance credit, discounts, waivers, extra fees, ageing, grace days, class-wise totals and the screens.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const rules = src.match(/\/\/ --- tuition rules begin[\s\S]*?\/\/ --- tuition rules end ---/); assert.ok(rules, 'tuition rules block is missing');
const lib = new Function(rules[0] + '\n; return { allocatePayment, chargeStatus, checkPayment, checkStudent, applyRelief, monthlyChargeAmounts, ageingBucket, checkCharge, classSummary, addDays, PAY_METHODS, METHOD_LABEL };')();
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };
const ch = (id, amount, paid = 0, extra = {}) => ({ id, studentId: 'ST-AAAAAA', cycle: '2026-11', kind: 'monthly', dueDate: '2026-11-10', amountPaise: amount, paidPaise: paid, balancePaise: amount - paid, ...extra });

test('payment methods: cash, UPI, bank, cheque and other are accepted; anything else is refused', () => {
  const base = { amount: '500', paidOn: '2026-11-05', idempotencyKey: 'abcdefgh1234' };
  for (const m of ['cash', 'upi', 'bank', 'cheque', 'other']) assert.equal(lib.checkPayment({ ...base, method: m }, '2026-11-29').ok, true, m);
  assert.equal(lib.checkPayment({ ...base, method: 'card' }, '2026-11-29').ok, false);
  assert.equal(lib.checkPayment({ ...base, method: 'cheque', reference: '  CHQ 123456  ' }, '2026-11-29').clean.reference, 'CHQ 123456');
});

test('advance: extra money beyond the dues becomes credit instead of an error; without permission it is still refused', () => {
  const list = [ch('a', 50000, 0, { dueDate: '2026-10-10' }), ch('b', 50000)];
  assert.ok(lib.allocatePayment(list, 130000, '', false).error, 'still refused by default');
  const r = lib.allocatePayment(list, 130000, '', true);
  assert.deepEqual(r.allocations, [{ chargeId: 'a', amountPaise: 50000 }, { chargeId: 'b', amountPaise: 50000 }]); assert.equal(r.advancePaise, 30000);
  assert.equal(lib.allocatePayment([], 20000, '', true).advancePaise, 20000, 'no dues at all: everything is advance');
  assert.equal(lib.allocatePayment(list, 50000, '', true).advancePaise, 0);
  assert.equal(lib.allocatePayment(list, 70000, 'b', true).advancePaise, 20000, 'one chosen item: extra over that item is advance');
});

test('discount and waiver: lower the payable amount, keep the original, and never go past the balance', () => {
  const c = ch('a', 80000, 20000);
  const d = lib.applyRelief(c, 'discount', 10000);
  assert.equal(d.amountPaise, 70000); assert.equal(d.balancePaise, 50000); assert.equal(d.originalAmountPaise, 80000); assert.equal(d.discountPaise, 10000);
  const w = lib.applyRelief({ ...c, ...d }, 'waiver', null);
  assert.equal(w.balancePaise, 0); assert.equal(w.waivedPaise, 50000); assert.equal(w.amountPaise, 20000, 'what was already paid stays payable'); assert.equal(w.originalAmountPaise, 80000);
  assert.ok(lib.applyRelief(c, 'discount', 70000).error, 'more than the balance (60000)'); assert.ok(lib.applyRelief(c, 'discount', 0).error);
  assert.ok(lib.applyRelief(ch('p', 1000, 1000), 'waiver', null).error, 'nothing due'); assert.ok(lib.applyRelief(c, 'gift', 100).error);
  assert.equal(lib.applyRelief(c, 'waiver', 60000).balancePaise, 0);
});

test('status: waived when everything is forgiven and nothing was paid; grace days delay overdue', () => {
  assert.equal(lib.chargeStatus(ch('a', 0, 0, { waivedPaise: 50000 }), '2026-11-20'), 'waived');
  assert.equal(lib.chargeStatus(ch('a', 40000, 40000, { waivedPaise: 10000 }), '2026-11-20'), 'paid');
  assert.equal(lib.chargeStatus(ch('a', 50000), '2026-11-11'), 'overdue'); assert.equal(lib.chargeStatus(ch('a', 50000), '2026-11-10'), 'unpaid');
  assert.equal(lib.chargeStatus(ch('a', 50000), '2026-11-15', 5), 'unpaid', 'inside 5 grace days'); assert.equal(lib.chargeStatus(ch('a', 50000), '2026-11-16', 5), 'overdue');
});

test('student monthly discount: comes off the charge, is capped by the fee, and is checked on the form', () => {
  assert.deepEqual(lib.monthlyChargeAmounts(100000, 15000), { amountPaise: 85000, originalAmountPaise: 100000, discountPaise: 15000 });
  assert.equal(lib.monthlyChargeAmounts(100000, 999999).amountPaise, 0); assert.equal(lib.monthlyChargeAmounts(100000, -5).discountPaise, 0); assert.equal(lib.monthlyChargeAmounts(100000, undefined).amountPaise, 100000);
  const v = { name: 'Asha Roy', className: '8', guardianName: 'Ravi Roy', guardianMobile: '9830012345', joiningDate: '2026-11-02', monthlyFee: '1000', monthlyDiscount: '150', dueDay: '10', subjects: ['Maths'] };
  assert.equal(lib.checkStudent(v, '2026-11-29').clean.monthlyDiscountPaise, 15000);
  assert.ok(lib.checkStudent({ ...v, monthlyDiscount: '2000' }, '2026-11-29').errors.monthlyDiscount); assert.ok(lib.checkStudent({ ...v, monthlyDiscount: 'abc' }, '2026-11-29').errors.monthlyDiscount);
});

test('ageing buckets: not due, 1-30, 31-60, 61-90 and over 90 days', () => {
  const b = (d) => lib.ageingBucket(d, '2026-11-29');
  assert.equal(b('2026-11-29'), 'current'); assert.equal(b('2026-12-05'), 'current'); assert.equal(b('2026-11-28'), 'd30'); assert.equal(b('2026-10-30'), 'd30'); assert.equal(b('2026-10-29'), 'd60');
  assert.equal(b('2026-09-30'), 'd60'); assert.equal(b('2026-09-29'), 'd90'); assert.equal(b('2026-08-31'), 'd90'); assert.equal(b('2026-08-30'), 'd90p');
});

test('exam or other fee: a type, a title, an amount, a date, a request key and a student or a class', () => {
  const ok = { kind: 'exam', title: ' Half yearly  exam ', amount: '250', dueDate: '2026-12-01', className: '8', idempotencyKey: 'key-12345678' };
  assert.equal(lib.checkCharge(ok).ok, true); assert.equal(lib.checkCharge(ok).clean.title, 'Half yearly exam'); assert.equal(lib.checkCharge(ok).clean.amountPaise, 25000);
  assert.ok(lib.checkCharge({ ...ok, kind: 'tuition' }).errors.kind); assert.ok(lib.checkCharge({ ...ok, amount: '0' }).errors.amount); assert.ok(lib.checkCharge({ ...ok, dueDate: '2026-02-30' }).errors.dueDate);
  assert.ok(lib.checkCharge({ ...ok, className: '' }).errors.studentId, 'needs a student or a class'); assert.equal(lib.checkCharge({ ...ok, className: '', studentId: 'ST-ABC123' }).ok, true);
  assert.ok(lib.checkCharge({ ...ok, idempotencyKey: 'x' }).errors.idempotencyKey);
});

test('class-wise summary: billed, collected, pending, earlier dues, status counts and percentages are right', () => {
  const students = [{ id: 'ST-A', name: 'A', className: '5', monthlyFeePaise: 50000, advancePaise: 10000 }, { id: 'ST-B', name: 'B', className: '5', monthlyFeePaise: 50000 }, { id: 'ST-C', name: 'C', className: '6', monthlyFeePaise: 60000 }, { id: 'ST-D', name: 'D', className: '6', monthlyFeePaise: 60000 }];
  const c = (id, st, cycle, amount, paid, due, extra = {}) => ({ id, studentId: st, cycle, kind: 'monthly', dueDate: due, amountPaise: amount, paidPaise: paid, balancePaise: amount - paid, ...extra });
  const charges = [c('a1', 'ST-A', '2026-11', 50000, 50000, '2026-11-10'), c('b1', 'ST-B', '2026-11', 50000, 20000, '2026-11-10'), c('b0', 'ST-B', '2026-10', 50000, 0, '2026-10-10'),
    c('c1', 'ST-C', '2026-11', 60000, 0, '2026-11-10'), c('d1', 'ST-D', '2026-11', 0, 0, '2026-11-10', { waivedPaise: 60000 })];
  const r = lib.classSummary({ students, charges: [...charges, charges[0]], cycle: '2026-11', today: '2026-11-20', grace: 0, classFees: { 5: 50000, 7: 70000 } });
  const five = r.classes.find((x) => x.className === '5'); const six = r.classes.find((x) => x.className === '6');
  assert.deepEqual([five.students, five.billedPaise, five.collectedPaise, five.pendingPaise, five.prevDuePaise], [2, 100000, 70000, 30000, 50000]);
  assert.deepEqual([five.paid, five.partial, five.unpaid, five.overdue, five.percent, five.classFeePaise], [1, 1, 0, 1, 70, 50000]);
  assert.deepEqual([six.billedPaise, six.collectedPaise, six.pendingPaise, six.paid, six.unpaid, six.overdue, six.percent], [60000, 0, 60000, 1, 1, 1, 0]);
  assert.ok(r.classes.find((x) => x.className === '7' && x.students === 0), 'a class with a set fee but no students still shows');
  assert.deepEqual([r.totals.billedPaise, r.totals.collectedPaise, r.totals.pendingPaise, r.totals.prevDuePaise, r.totals.advancePaise, r.totals.percent], [160000, 70000, 90000, 50000, 10000, 44]);
  assert.equal(r.rows.find((x) => x.studentId === 'ST-D').status, 'waived'); assert.equal(r.rows.find((x) => x.studentId === 'ST-B').status, 'partial'); assert.equal(r.rows.find((x) => x.studentId === 'ST-B').nextDue, '2026-10-10');
  assert.equal(r.ageing.d30, 90000); assert.equal(r.ageing.d60, 50000);
  assert.equal(r.ageing.d30 + r.ageing.d60 + r.ageing.d90 + r.ageing.d90p + r.ageing.current, 140000, 'every open balance is in one bucket');
  const none = lib.classSummary({ students: [students[0]], charges: [], cycle: '2026-11', today: '2026-11-20' }); assert.equal(none.rows[0].status, 'none'); assert.equal(none.totals.percent, 0);
});

test('server: new functions exist, are owner-only coaching, use transactions and write the audit trail', () => {
  for (const n of ['coachingChargeRelief', 'coachingChargeAdd', 'coachingFeesByClass', 'coachingStudentLedger']) assert.match(bodyOf(n), /requireCoaching\(request, data, \['owner'\]\)/, n);
  assert.match(bodyOf('coachingChargeRelief'), /runTransaction/); assert.match(bodyOf('coachingChargeRelief'), /audit\//); assert.match(bodyOf('coachingChargeAdd'), /idempotencyKey/);
  assert.match(bodyOf('tuitionPaymentRecord'), /allocatePayment\(charges, p\.amountPaise, target, true\)/); assert.match(bodyOf('tuitionPaymentRecord'), /advancePaise/);
  assert.match(bodyOf('tuitionPaymentReverse'), /advance-use/); assert.match(bodyOf('tuitionPaymentReverse'), /already been used|since been used/);
  assert.match(src, /async function useAdvance/); assert.match(src, /if \(\(s\.advancePaise \|\| 0\) > 0\) await useAdvance/);
  assert.match(bodyOf('tuitionDashboard'), /advance-use/); assert.match(bodyOf('tuitionReport'), /advance-use/);
});

const ui = read('public/fees-ui.mjs'); const inst = read('public/institution.mjs');
test('screens: Fees & Finance has the eight tabs, class cards, ledger, search and filters, and every number comes from the server', () => {
  for (const t of ['Overview', 'Class-wise Fees', 'Student Fees', 'Payments', 'Expenses', 'Profit & Loss', 'Reports', 'Fee Settings']) assert.ok(ui.includes("'" + t + "'"), t);
  for (const s of ['coachingFeesByClass', 'coachingStudentLedger', 'coachingChargeRelief', 'coachingChargeAdd', 'tuitionPaymentRecord', 'tuitionPaymentReverse', 'View details', 'Search name, ID or mobile', 'Highest due', 'Outstanding fees by age', 'Collection efficiency', 'Advance credit']) assert.ok(ui.includes(s), s);
  assert.doesNotMatch(ui, /Math\.random\(\)\s*\*|faker|dummy|sample data/i, 'no invented numbers');
  assert.match(ui, /Nothing is shown here until real records exist/);
});
test('screens: payment methods, advance preview, discount, waiver and exam or other fee are on the screens', () => {
  for (const m of ["['cheque', 'Cheque']", "['other', 'Other']", "['upi', 'UPI']"]) assert.ok(ui.includes(m), m);
  assert.match(ui, /is kept as advance credit/); assert.match(ui, /Give discount/); assert.match(ui, /Waive fee/); assert.match(ui, /Add exam or other fee/); assert.match(ui, /Reason \(required, kept in the audit trail\)/);
  assert.match(ui, /disabled: !r\.guardianMobile/, 'the reminder is off when there is no guardian number'); assert.match(ui, /wa\.me/); assert.match(ui, /You press send|Opens WhatsApp/);
});
test('receipt: PDF, image, print and share; shows centre, student, class and batch, period, amounts, method, reference, date and time, signature and AZIZ branding', () => {
  for (const s of ['Download PDF', 'Download image', "'Print'", "'Share'", 'FEE RECEIPT', 'Authorised signature', 'Powered by AZIZ School Management System', 'azizschoolmanagementsystem.com', 'Billing period', 'Class & batch', 'Transaction reference', 'AMOUNT RECEIVED', 'Remaining balance', 'REVERSED', 'pdfFromJpegs']) assert.ok(ui.includes(s), s);
  assert.match(ui, /drawImage\(logo, 64, 40, lw, lh\)/, 'the logo is drawn at its own resolution, not shrunk to a thumbnail'); assert.ok(!/toDataURL\('image\/jpeg', 0\.[0-6]/.test(ui), 'no heavy compression');
});
test('navigation: coaching owners see Fees & Finance, the old route still opens it, teachers never reach it, Settings keeps no second copy', () => {
  assert.match(inst, /'Fees & Finance'/); assert.match(inst, /mountFees/); assert.match(inst, /args\.section === 'Fees'/); assert.match(inst, /!isTeacher/); assert.match(inst, /ByClass\|Ledger/);
  assert.match(inst, /const NAV = \{[\s\S]*coaching: \[[^\]]*'Fees'/, 'the internal route name stays Fees so old links and bookmarks keep working');
  assert.match(read('public/academic-ui.mjs'), /Open Fees & Finance/);
});
test('student form: coaching has a monthly discount box and the centre default due day', () => {
  const t = read('public/tuition-ui.mjs'); assert.match(t, /Monthly discount/); assert.match(t, /profile\.defaultDueDay/); assert.match(t, /isCoaching \? h\('div', \{\}, field\('Monthly discount/);
});
test('profile: grace days 0-15 and default due day 1-28 are validated and saved', () => {
  assert.match(src, /feeGraceDays = Number\.isInteger\(g\) && g >= 0 && g <= 15/); assert.match(src, /defaultDueDay = Number\.isInteger\(dd\) && dd >= 1 && dd <= 28/);
});
