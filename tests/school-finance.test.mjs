// Financial Intelligence Centre, Batch 1 (schools): ledger maths, bill issue, overview and class figures, and the switch-on check.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const sf = createRequire(import.meta.url)('../functions/school-finance.js');
const fg = createRequire(import.meta.url)('../functions/fee-gateway.js');

const YEAR = { id: 'y26', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' };
const bill = (id, dueOn, rupees, extra = {}) => ({ id, studentId: 's1', yearId: 'y26', dueOn, grossPaise: rupees * 100, category: 'tuition', ...extra });

test('spec fixture: 2000 bill, 200 concession, 1000 paid leaves 800; a 300 refund leaves 1100; a repeated event changes nothing', () => {
  const bills = [bill('b1', '2026-04-10', 2000)];
  const a = sf.computeLedger({ bills, concessions: [{ amountPaise: 20000 }], payments: [{ id: 'p1', amountPaise: 100000, date: '2026-05-01' }], today: '2026-06-01' });
  assert.equal(a.totals.netPaise, 180000); assert.equal(a.totals.paidPaise, 100000); assert.equal(a.totals.balancePaise, 80000); assert.equal(a.totals.status, 'partial');
  const b = sf.computeLedger({ bills, concessions: [{ amountPaise: 20000 }], payments: [{ id: 'p1', amountPaise: 100000, date: '2026-05-01' }], refunds: [{ paise: 30000 }], today: '2026-06-01' });
  assert.equal(b.totals.paidPaise, 70000); assert.equal(b.totals.balancePaise, 110000);
  const again = sf.computeLedger({ bills, concessions: [{ amountPaise: 20000 }], payments: [{ id: 'p1', amountPaise: 100000, date: '2026-05-01' }], refunds: [{ paise: 30000 }], today: '2026-06-01' });
  assert.deepEqual(again.totals, b.totals);
});

test('payments pay the earliest bills first, concessions come off the latest, voided/failed/pending never count, extra money is an advance', () => {
  const bills = [bill('b1', '2026-04-10', 1000), bill('b2', '2026-07-10', 1000), bill('b3', '2026-10-10', 1000)];
  const r = sf.computeLedger({ bills, concessions: [{ amountPaise: 50000 }], today: '2026-08-01',
    payments: [{ amountPaise: 120000 }, { amountPaise: 99900, voided: true }, { amountPaise: 99900, status: 'failed' }, { amountPaise: 99900, status: 'pending' }] });
  const by = Object.fromEntries(r.bills.map((b) => [b.id, b]));
  assert.equal(by.b3.concessionPaise, 50000); assert.equal(by.b1.paidPaise, 100000); assert.equal(by.b2.paidPaise, 20000); assert.equal(by.b3.paidPaise, 0);
  assert.equal(by.b1.state, 'paid'); assert.equal(by.b2.state, 'part'); assert.equal(r.totals.overduePaise, 80000); assert.equal(r.totals.nextDueOn, '2026-10-10'); assert.equal(r.totals.oldestOverdueOn, '2026-07-10');
  const over = sf.computeLedger({ bills: [bill('b1', '2026-04-10', 1000)], payments: [{ amountPaise: 150000 }], today: '2026-05-01' });
  assert.equal(over.totals.balancePaise, 0); assert.equal(over.totals.advancePaise, 50000); assert.equal(over.totals.status, 'full');
});

test('adjustments, write-offs and cancelled bills; no negative bills', () => {
  const bills = [bill('b1', '2026-04-10', 1000), bill('b2', '2026-05-10', 500, { status: 'cancelled' })];
  const r = sf.computeLedger({ bills, adjustments: [{ billId: 'b1', paise: -200000 }, { billId: 'b1', paise: 50000 }], writeOffs: [{ billId: 'b1', paise: 999999 }], today: '2026-06-01' });
  assert.equal(r.bills.length, 1); assert.equal(r.bills[0].adjustPaise, -100000); assert.equal(r.bills[0].netPaise, 0); assert.equal(r.totals.status, 'none');
  const w = sf.computeLedger({ bills: [bill('b1', '2026-04-10', 1000)], writeOffs: [{ billId: 'b1', paise: 30000 }], payments: [{ amountPaise: 20000 }], today: '2026-06-01' });
  assert.equal(w.totals.writtenOffPaise, 30000); assert.equal(w.totals.balancePaise, 50000);
  const big = sf.computeLedger({ bills: [bill('b1', '2026-04-10', 1000)], concessions: [{ amountPaise: 500000 }], today: '2026-06-01' });
  assert.equal(big.totals.netPaise, 0); assert.equal(big.totals.unusedConcessionPaise, 400000);
});

test('fee heads: monthly, quarterly, installments, optional and admission-only bills, with fixed ids', () => {
  const heads = sf.normalizeHeads([
    { name: 'Tuition Fee', frequency: 'monthly', amount: 2000, dueDay: 5 },
    { name: 'Exam', frequency: 'quarterly', amount: 500 },
    { name: 'Annual Charges', frequency: 'installments', installments: [{ dueOn: '2026-04-10', amount: 1500 }, { dueOn: '2026-10-10', amount: 1500 }] },
    { name: 'Bus', category: 'transport', frequency: 'once', amount: 6000, dueOn: '2026-04-15', optional: true, studentIds: ['s1'] },
    { name: 'Admission', frequency: 'once', amount: 5000, newOnly: true }], YEAR).heads;
  assert.equal(heads[0].category, 'tuition'); assert.equal(heads[2].amountPaise, 300000); assert.equal(heads[4].dueOn, YEAR.startDate);
  const a = sf.billsFor({ yearId: 'y26', year: YEAR, classId: 'c1', studentId: 's1', heads, isNew: true });
  assert.equal(a.filter((b) => b.headKey === 'tuition-fee').length, 12); assert.equal(a.find((b) => b.headKey === 'tuition-fee').dueOn, '2026-04-05');
  assert.equal(a.filter((b) => b.headKey === 'exam').length, 4); assert.equal(a.filter((b) => b.headKey === 'annual-charges').length, 2);
  assert.ok(a.some((b) => b.headKey === 'bus')); assert.ok(a.some((b) => b.headKey === 'admission'));
  const b = sf.billsFor({ yearId: 'y26', year: YEAR, classId: 'c1', studentId: 's2', heads, isNew: false });
  assert.ok(!b.some((x) => x.headKey === 'bus')); assert.ok(!b.some((x) => x.headKey === 'admission'));
  assert.deepEqual(sf.billsFor({ yearId: 'y26', year: YEAR, classId: 'c1', studentId: 's1', heads, isNew: true }).map((x) => x.id), a.map((x) => x.id));
  assert.ok(sf.normalizeHeads([{ name: 'A', amount: 1 }, { name: 'a', amount: 2 }], YEAR).error);
  assert.ok(sf.normalizeHead({ name: 'X', amount: 10.5 }, YEAR).error);
  assert.ok(sf.normalizeHead({ name: 'X', frequency: 'installments', installments: [{ dueOn: '2030-01-01', amount: 5 }] }, YEAR).error);
  // Copy round trip keeps the head.
  assert.deepEqual(sf.normalizeHead(sf.headToInput(heads[2]), YEAR), heads[2]);
});

test('late fee: grace, flat plus per day, cap; never on a paid bill or a late bill', () => {
  const rule = sf.normalizeLateRule({ on: true, graceDays: 5, flat: 50, perDay: 10, cap: 200 });
  const b = { dueOn: '2026-04-10', balancePaise: 100, category: 'tuition' };
  assert.equal(sf.lateFeeFor(b, rule, '2026-04-15'), 0); assert.equal(sf.lateFeeFor(b, rule, '2026-04-18'), 5000 + 3000); assert.equal(sf.lateFeeFor(b, rule, '2026-08-01'), 20000);
  assert.equal(sf.lateFeeFor({ ...b, balancePaise: 0 }, rule, '2026-08-01'), 0); assert.equal(sf.lateFeeFor({ ...b, category: 'late' }, rule, '2026-08-01'), 0);
  assert.ok(sf.normalizeLateRule({ on: true }).error); assert.ok(sf.normalizeLateRule({ on: true, flat: 1.5 }).error);
});

test('overview A001-A015 and class figures add up to the same records', () => {
  const students = [
    { studentId: 's1', classId: 'c1', sectionId: 'c1-a', netPaise: 100000, paidPaise: 100000, balancePaise: 0, overduePaise: 0, advancePaise: 0, grossPaise: 100000, concessionPaise: 0, status: 'full' },
    { studentId: 's2', classId: 'c1', sectionId: 'c1-b', netPaise: 100000, paidPaise: 40000, balancePaise: 60000, overduePaise: 60000, advancePaise: 0, grossPaise: 120000, concessionPaise: 20000, status: 'partial' },
    { studentId: 's3', classId: 'c2', sectionId: '', netPaise: 50000, paidPaise: 0, balancePaise: 50000, overduePaise: 0, advancePaise: 0, grossPaise: 50000, concessionPaise: 0, status: 'unpaid' }];
  const payments = [{ studentId: 's1', yearId: 'y26', amount: 1000, date: '2026-12-24', method: 'online', receiptNo: 'ON-1' }, { studentId: 's2', yearId: 'y26', amount: 400, date: '2026-12-21', method: 'cash', receiptNo: 'R-2' },
    { studentId: 's2', yearId: 'y26', amount: 999, date: '2026-12-24', method: 'cash', receiptNo: 'R-3', voided: true }];
  const o = sf.overviewOf({ students, payments, today: '2026-12-24', year: YEAR, classNames: { c1: 'Class 1', c2: 'Class 2' } });
  assert.equal(o.kpi.A001, 250000); assert.equal(o.kpi.A002, 140000); assert.equal(o.kpi.A003, 110000); assert.equal(o.kpi.A004, 100000); assert.equal(o.kpi.A005, 140000);
  assert.equal(o.kpi.A008, 100000); assert.equal(o.kpi.A009, 40000); assert.equal(o.kpi.A010, 60000); assert.equal(o.kpi.A011, 56); assert.deepEqual([o.kpi.A012, o.kpi.A013, o.kpi.A014], [1, 1, 1]);
  assert.equal(o.kpi.A002 + o.kpi.A003, o.kpi.A001); assert.equal(o.recent.length, 2);
  const c = sf.classesOf({ students, payments, year: YEAR, classNames: { c1: 'Class 1', c2: 'Class 2' } });
  assert.equal(c.length, 2); assert.equal(c[0].billedPaise, 200000); assert.equal(c[0].efficiency, 70); assert.equal(c[0].sections.length, 2); assert.equal(c[0].revenuePaise, 140000);
  assert.equal(c[1].efficiency, 0); assert.equal(c[0].months.find((m) => m.month === '2026-12').paise, 140000);
  const empty = sf.overviewOf({ students: [], payments: [], today: '2026-12-24', year: YEAR }); assert.equal(empty.kpi.A011, null);
});

test('switch-on plan matches the old way for the same records', () => {
  const fin = sf.makeSchoolFinance({ db: {}, HttpsError: Error, Timestamp: { now: () => 0 }, todayIST: () => '2026-12-24', logger: console, schoolIdPattern: /.*/ });
  const snap = { academicYears: [YEAR], feeStructures: [{ yearId: 'y26', classId: 'c1', head: 'tuition', name: 'Tuition Fee', amount: 24000, dueOn: '2026-04-10' }, { yearId: 'y26', classId: 'c1', head: 'exam', name: 'Examination Fee', amount: 1500, dueOn: '2026-09-01' }],
    enrollments: [{ studentId: 's1', yearId: 'y26', classId: 'c1', sectionId: 'c1-a' }, { studentId: 's2', yearId: 'y26', classId: 'c1' }],
    payments: [{ studentId: 's1', yearId: 'y26', amount: 5000, date: '2026-05-01', method: 'cash' }, { studentId: 's2', yearId: 'y26', amount: 30000, date: '2026-05-01', method: 'upi' }, { studentId: 's1', yearId: 'y26', amount: 700, voided: true, date: '2026-05-02', method: 'cash' }],
    concessions: [{ studentId: 's1', amount: 2000, givenOn: '2026-06-09' }], transportRiders: [{ id: 's1', routeId: 'r1', months: 10 }], routes: [{ id: 'r1', monthlyFee: 500 }], students: [], classes: [], sections: [] };
  const plan = fin.planFrom(snap, '2026-12-24');
  assert.equal(plan.mismatches.length, 0); assert.equal(plan.counts.students, 2); assert.equal(plan.bills.length, 5);
  const s1 = plan.ledgers.find((l) => l.studentId === 's1').totals; assert.equal(s1.netPaise, (24000 + 1500 + 5000 - 2000) * 100); assert.equal(s1.balancePaise, (28500 - 5000) * 100);
  const s2 = plan.ledgers.find((l) => l.studentId === 's2').totals; assert.equal(s2.advancePaise, 450000);
  assert.equal(sf.guessCategory('Annual Charges'), 'development'); assert.equal(sf.guessCategory('Activity Fee'), 'events');
});

test('guardian phone for the Razorpay window: 10-digit Indian mobiles only', () => {
  assert.equal(fg.phoneOf('+91 98765 43210'), '9876543210'); assert.equal(fg.phoneOf('09876543210'), '9876543210'); assert.equal(fg.phoneOf('+91 00000 58155'), ''); assert.equal(fg.phoneOf(''), '');
});

test('Batch 3: analytics totals, previous period, last year, categories, weekdays, efficiency and targets', () => {
  const Y = { id: 'y26', startDate: '2026-04-01', endDate: '2027-03-31' };
  const payments = [{ id: 'p1', amount: 1000, date: '2026-12-01', method: 'cash' }, { id: 'p2', amount: 500, date: '2026-12-07', method: 'upi' }, { id: 'p3', amount: 300, date: '2026-11-15', method: 'cash' },
    { id: 'p4', amount: 999, date: '2026-12-02', method: 'cash', voided: true }, { id: 'p5', amount: 200, date: '2025-12-03', method: 'cash' }, { id: 'p6', amount: 700, date: '2026-12-03', method: 'cheque', status: 'pending' }];
  const allocs = [{ date: '2026-12-01', paise: 100000, category: 'tuition', dueOn: '2026-04-10', billId: 'b1' }, { date: '2026-12-07', paise: 50000, category: 'exam', dueOn: '2026-09-01', billId: 'b2' }];
  const bills = [{ id: 'b1', dueOn: '2026-04-10', netPaise: 100000 }, { id: 'b2', dueOn: '2026-09-01', netPaise: 100000 }, { id: 'b3', dueOn: '2026-12-10', netPaise: 80000 }];
  const a = sf.analyticsOf({ payments, refunds: [{ status: 'done', date: '2026-12-05', paise: 10000 }], allocs, bills, from: '2026-12-01', to: '2026-12-24', year: Y, today: '2026-12-24', targets: { '2026-12': 200000 } });
  assert.equal(a.now.grossPaise, 150000); assert.equal(a.now.refundsPaise, 10000); assert.equal(a.now.netPaise, 140000); assert.equal(a.granularity, 'day'); assert.equal(a.series.length, 24);
  assert.equal(a.prev.grossPaise, 30000); assert.equal(a.lastYear.grossPaise, 20000); assert.equal(a.vsLastYearPct, 600);
  assert.deepEqual(a.categories.map((c) => c.category), ['tuition', 'exam']); assert.equal(a.methods.cash, 100000);
  assert.equal(a.peak.weekdays[1].paise, 100000); // 2026-12-01 is a Tuesday
  const dec = a.months.find((m) => m.month === '2026-12'); assert.equal(dec.targetPaise, 200000); assert.equal(dec.scheduledPaise, 80000); assert.equal(dec.vsTargetPct, 70); assert.equal(dec.efficiency, Math.round(150000 / 280000 * 1000) / 10);
  const longer = sf.analyticsOf({ payments, allocs, bills, from: '2026-04-01', to: '2026-12-24', year: Y, today: '2026-12-24' }); assert.equal(longer.granularity, 'month'); assert.equal(longer.series.length, 9);
});

test('Batch 3: forecast says when there is not enough history, and projects with rates and bands when there is', () => {
  const Y = { id: 'y26', startDate: '2026-04-01', endDate: '2027-03-31' };
  const thin = sf.forecastOf({ bills: [{ id: 'b', studentId: 's', dueOn: '2027-01-10', netPaise: 100000, balancePaise: 100000, paidPaise: 0 }], allocs: [], payments: [], today: '2026-04-20', year: Y });
  assert.equal(thin.assumptions.enough, false); assert.equal(thin.nextMonth.expectedPaise, null); assert.match(thin.assumptions.note, /Not enough history/);
  // Monthly bills of Rs 1000 for 10 students, 80% paid on time each month, the rest paid the month after.
  const bills = []; const allocs = []; const payments = [];
  const months = sf.monthsBetween('2026-04-01', '2027-03-31');
  for (let s = 0; s < 10; s++) for (const m of months) { const id = s + m; const due = m + '-10'; const onTime = s < 8 && due < '2026-12-24'; const late = s >= 8 && due < '2026-11-01';
    const paid = onTime || late ? 100000 : 0; bills.push({ id, studentId: 's' + s, dueOn: due, netPaise: 100000, balancePaise: 100000 - paid, paidPaise: paid, writtenOffPaise: 0 });
    if (paid) { const date = onTime ? m + '-12' : sf.monthsBetween(m + '-01', '2027-12-01')[1] + '-15'; allocs.push({ billId: id, dueOn: due, date, paise: paid }); payments.push({ id: 'p' + id, studentId: 's' + s, amount: 1000, date, method: 'cash' }); } }
  const f = sf.forecastOf({ bills, allocs, payments, today: '2026-12-24', year: Y, payroll: [{ month: '2026-11', basic: 3000, allowances: 0, deductions: 0 }], expenses: [{ date: '2026-11-05', amount: 1000 }],
    students: Array.from({ length: 10 }, (_, i) => ({ studentId: 's' + i, classId: 'c1', className: 'Class 1', netPaise: 1200000 })), sim: { increasePct: 10, enrolmentPct: 0 } });
  assert.equal(f.assumptions.enough, true); assert.ok(f.assumptions.onTimeRate > 0.79 && f.assumptions.onTimeRate <= 1);
  assert.equal(f.nextMonth.month, '2027-01'); assert.ok(f.nextMonth.expectedPaise > 0 && f.nextMonth.lowPaise <= f.nextMonth.expectedPaise && f.nextMonth.highPaise >= f.nextMonth.expectedPaise);
  assert.equal(f.quarter.months.length, 3); assert.ok(f.year.projectedPaise > f.year.collectedSoFarPaise); assert.equal(f.assumptions.outflow.totalPaise, 400000);
  assert.equal(f.nextYear.billedPaise, Math.round(12000000 * 1.1)); assert.equal(f.nextYear.extraFromIncreasePaise, 1200000);
  assert.ok(f.risks.some((r) => r.key === 'old-dues') && f.risks.every((r) => ['ok', 'watch', 'high'].includes(r.level)));
});

test('Batch 3: daily report groups by method, person and class; reversed and pending are shown but not counted', () => {
  const r = sf.reportOf({ kind: 'daily', from: '2026-12-24', to: '2026-12-24', classOfStudent: new Map([['s1', 'c1'], ['s2', 'c2']]), classNames: { c1: 'Class 1', c2: 'Class 2' }, nameOf: (id) => 'Kid ' + id,
    payments: [{ id: 'a', studentId: 's1', amount: 1000, date: '2026-12-24', method: 'cash', recordedByEmail: 'acc@x' }, { id: 'b', studentId: 's2', amount: 500, date: '2026-12-24', method: 'online', gatewayFeePaise: 1000 },
      { id: 'c', studentId: 's2', amount: 700, date: '2026-12-24', method: 'cash', voided: true }, { id: 'd', studentId: 's1', amount: 300, date: '2026-12-24', method: 'cheque', status: 'pending' }],
    refunds: [{ status: 'done', date: '2026-12-24', paise: 20000, studentId: 's1' }] });
  assert.equal(r.totals.grossPaise, 150000); assert.equal(r.totals.netPaise, 130000); assert.equal(r.totals.pendingPaise, 30000); assert.equal(r.totals.reversedPaise, 70000); assert.equal(r.totals.gatewayFeePaise, 1000);
  assert.deepEqual(r.byPerson.map((x) => x.key).sort(), ['Online (parent)', 'acc@x']); assert.equal(r.byClass.length, 2); assert.equal(r.rows.length, 4); assert.equal(r.refunds.length, 1);
});

test('Batch 4: aging buckets, priority, promises, recovery and reminder planning', () => {
  const bills = [{ dueOn: '2026-12-20', balancePaise: 100 }, { dueOn: '2026-12-01', balancePaise: 200 }, { dueOn: '2026-11-10', balancePaise: 300 }, { dueOn: '2026-09-01', balancePaise: 400 }, { dueOn: '2026-12-30', balancePaise: 999 }, { dueOn: '2026-08-01', balancePaise: 0 }];
  const a = sf.agingOf(bills, '2026-12-24'); assert.deepEqual([a.b1, a.b2, a.b3, a.b4], [100, 200, 300, 400]); assert.equal(a.overduePaise, 1000); assert.equal(a.oldestOn, '2026-09-01'); assert.equal(a.daysLate, 114);
  assert.ok(sf.priorityOf(a, 0, false) > sf.priorityOf(a, 0, true));
  const pays = [{ studentId: 's', amount: 300, date: '2026-12-10' }, { studentId: 's', amount: 300, date: '2026-12-12' }, { studentId: 's', amount: 999, date: '2026-11-01' }];
  assert.equal(sf.promiseStatus({ studentId: 's', madeOn: '2026-12-05', promisedOn: '2026-12-15', amountPaise: 50000 }, pays, '2026-12-24').status, 'kept');
  assert.equal(sf.promiseStatus({ studentId: 's', madeOn: '2026-12-05', promisedOn: '2026-12-11', amountPaise: 50000 }, pays, '2026-12-24').status, 'broken');
  assert.equal(sf.promiseStatus({ studentId: 's', madeOn: '2026-12-20', promisedOn: '2026-12-30', amountPaise: 50000 }, pays, '2026-12-24').status, 'open');
  const rule = { before: [7, 1], onDue: true, after: [1, 7, 15, 30] };
  assert.equal(sf.reminderFor([{ dueOn: '2026-12-31', balancePaise: 100, category: 'tuition' }], '2026-12-24', rule).kind, 'upcoming');
  assert.equal(sf.reminderFor([{ dueOn: '2026-12-24', balancePaise: 100, category: 'tuition' }], '2026-12-24', rule).kind, 'due');
  const od = sf.reminderFor([{ dueOn: '2026-12-17', balancePaise: 100, category: 'tuition' }, { dueOn: '2026-12-01', balancePaise: 50, category: 'tuition' }], '2026-12-24', rule); assert.equal(od.kind, 'overdue'); assert.equal(od.paise, 150);
  assert.equal(sf.reminderFor([{ dueOn: '2026-12-21', balancePaise: 100, category: 'tuition' }], '2026-12-24', rule), null);
  assert.equal(sf.reminderFor([{ dueOn: '2026-12-31', balancePaise: 0, category: 'tuition' }], '2026-12-24', rule), null);
  const t = sf.reminderText({ kind: 'overdue', schoolName: 'ABCD', studentName: 'Kid', paise: 150000, daysLate: 7 }); assert.match(t.body, /Rs 1,500 for Kid is overdue \(7 days\)/); assert.match(t.email.subject, /ABCD/);
  assert.match(sf.waLink('+91 98300 12345', 'hi there'), /^https:\/\/wa\.me\/919830012345\?text=hi%20there$/); assert.equal(sf.waLink('+91 00000 58155', 'x'), '');
  const Y = { id: 'y26', startDate: '2026-04-01', endDate: '2027-03-31' };
  const rec = sf.recoveryOf({ bills: [{ id: 'b', dueOn: '2026-10-10', netPaise: 100000 }], allocs: [{ billId: 'b', dueOn: '2026-10-10', date: '2026-11-20', paise: 60000 }], year: Y, today: '2026-12-24', promises: [{ status: 'kept', amountPaise: 1 }, { status: 'broken', amountPaise: 1 }] });
  const nov = rec.months.find((m) => m.month === '2026-11'); assert.equal(nov.lateAtStartPaise, 100000); assert.equal(nov.recoveredPaise, 60000); assert.equal(nov.ratePct, 60); assert.equal(rec.promises.keptRatePct, 50);
});

test('Batch 4: discounts (percent, fixed, categories, dates, stacking, cap), early payment and write-offs in the ledger', () => {
  const bills = [{ id: 't1', dueOn: '2026-04-10', grossPaise: 1000000, category: 'tuition' }, { id: 't2', dueOn: '2026-10-10', grossPaise: 1000000, category: 'tuition' }, { id: 'e1', dueOn: '2026-09-01', grossPaise: 200000, category: 'exam' }, { id: 'l1', dueOn: '2026-11-01', grossPaise: 10000, category: 'late' }];
  const sib = { id: 'd1', kind: 'percent', value: 10, categories: ['tuition'] }; const merit = { id: 'd2', kind: 'fixed', value: 3000, categories: [] }; const staff = { id: 'd3', kind: 'percent', value: 50, from: '2026-10-01' };
  const all = sf.discountsFor(bills, [sib, merit]); assert.equal(all.get('t1').paise, 100000); assert.equal(all.get('t2').paise, 100000 + 300000); assert.ok(!all.has('l1'), 'late fees get no discount unless named');
  const best = sf.discountsFor(bills, [sib, merit], { stack: 'best' }); assert.equal(best.get('t2').paise, 300000);
  const capped = sf.discountsFor(bills, [sib, merit, staff], { capPct: 40 }); assert.equal(capped.get('t2').paise, 400000); assert.equal(capped.get('t1').paise, 100000);
  const led = sf.computeLedger({ bills, discounts: [sib], concessions: [{ amountPaise: 50000 }], writeOffs: [{ billId: 'e1', paise: 20000 }], payments: [], today: '2026-12-24' });
  const t1 = led.bills.find((b) => b.id === 't1'); assert.equal(t1.discountPaise, 100000); assert.equal(t1.netPaise, 900000);
  assert.equal(led.totals.discountPaise, 200000); assert.equal(led.totals.writtenOffPaise, 20000); assert.equal(led.totals.netPaise, 2210000 - 200000 - 50000);
  // Early payment: 5% off when paid in full 10 days before the due date.
  const early = { on: true, pct: 5, daysBefore: 10, categories: ['tuition'] };
  const paidEarly = sf.computeLedger({ bills: [bills[1]], payments: [{ id: 'p', amountPaise: 950000, date: '2026-09-25' }], early, today: '2026-12-24' });
  assert.equal(paidEarly.bills[0].earlyPaise, 50000); assert.equal(paidEarly.bills[0].balancePaise, 0); assert.equal(paidEarly.totals.status, 'full');
  const paidLate = sf.computeLedger({ bills: [bills[1]], payments: [{ id: 'p', amountPaise: 950000, date: '2026-10-05' }], early, today: '2026-12-24' });
  assert.equal(paidLate.bills[0].earlyPaise, 0); assert.equal(paidLate.bills[0].balancePaise, 50000);
  const offer = sf.computeLedger({ bills: [bills[1]], payments: [], early, today: '2026-09-01' }); assert.deepEqual(offer.bills[0].earlyOffer, { byDate: '2026-09-30', savePaise: 50000, payPaise: 950000 });
});

test('Batch 5: income vs expenses without double counting, budgets, and the finance code never deletes a record', async () => {
  const p = sf.profitOf({ from: '2026-11-01', to: '2026-12-31',
    payments: [{ amount: 10000, date: '2026-11-05', method: 'cash' }, { amount: 5000, date: '2026-12-02', method: 'online', gatewayFeePaise: 10000, gatewayTaxPaise: 1800 }, { amount: 999, date: '2026-12-03', method: 'cash', voided: true }, { amount: 700, date: '2026-12-04', method: 'cheque', status: 'pending' }],
    refunds: [{ status: 'done', date: '2026-12-10', paise: 50000 }],
    expenses: [{ date: '2026-11-10', category: 'Electricity', amount: 2000 }, { date: '2026-11-11', category: 'Staff salary', amount: 9000 }, { date: '2026-12-11', category: 'Repairs', amount: 3000, status: 'pending' }, { date: '2026-12-12', category: 'electricity', amount: 1500 }],
    payroll: [{ staffUid: 't1', month: '2026-11', basic: 6000, allowances: 500, deductions: 500 }, { staffUid: 'SD1', month: '2026-11', basic: 2000 }],
    roleOf: (u) => (u === 't1' ? 'teacher' : 'staff'), bills: [{ dueOn: '2026-11-10', netPaise: 1200000 }, { dueOn: '2026-12-10', netPaise: 300000, status: 'cancelled' }],
    budgets: [{ month: '2026-11', category: 'Electricity', amount: 2500 }, { month: '2026-12', category: 'Electricity', amount: 1000 }] });
  const [nov, dec] = p.months;
  assert.equal(nov.feesReceivedPaise, 1000000); assert.equal(nov.teachingSalaryPaise, 600000); assert.equal(nov.otherSalaryPaise, 200000); assert.equal(nov.expensesPaise, 200000); assert.equal(nov.excludedSalaryLikePaise, 900000, 'salary in expenses is not counted twice');
  assert.equal(nov.recognisedPaise, 1200000); assert.equal(nov.surplusPaise, 1000000 - 600000 - 200000 - 200000);
  assert.equal(dec.gatewayChargesPaise, 11800); assert.equal(dec.refundsPaise, 50000); assert.equal(dec.cashInPaise, 500000 - 50000 - 11800); assert.equal(dec.pendingExpensesPaise, 300000); assert.equal(dec.expensesPaise, 150000); assert.equal(dec.recognisedPaise, 0);
  assert.equal(dec.cumulativePaise, nov.surplusPaise + dec.surplusPaise);
  assert.deepEqual(p.budget.map((b) => [b.month, b.actualPaise, b.variancePaise]), [['2026-11', 200000, 50000], ['2026-12', 150000, -50000]]);
  assert.ok(sf.PERMISSIONS.every(([w, who]) => typeof w === 'string' && who.length));
  const fs = await import('node:fs'); const src = fs.readFileSync(new URL('../functions/school-finance.js', import.meta.url), 'utf8');
  assert.equal((src.match(/\.delete\(/g) || []).length, 0, 'no finance record is ever deleted; corrections are new records');
});
