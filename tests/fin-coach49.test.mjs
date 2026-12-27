// Batch 49: the school Fees & Finance in the coaching layout (month view, Other Income) and the setup menu name.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const sf = createRequire(import.meta.url)('../functions/school-finance.js');
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const B = (studentId, classId, sectionId, dueOn, gross, net, paid, overdue = 0, extra = {}) => ({ studentId, classId, sectionId, dueOn, grossPaise: gross, netPaise: net, paidPaise: paid, balancePaise: net - paid, overduePaise: overdue, ...extra });

test('month view: billed, collected and pending are the bills due in the month; earlier dues, aging, methods and paid/partial/unpaid/overdue match the coaching cards', () => {
  const bills = [B('a', 'c5', 's1', '2026-12-10', 50000, 50000, 40000, 10000), B('a', 'c5', 's1', '2026-11-10', 50000, 50000, 0, 50000), B('b', 'c5', 's1', '2026-12-10', 50000, 45000, 45000),
    B('c', 'c6', '', '2026-12-10', 60000, 60000, 0, 60000), B('c', 'c6', '', '2027-01-10', 60000, 60000, 0), B('c', 'c6', '', '2026-12-10', 1, 1, 0, 0, { status: 'cancelled' })];
  const students = [{ studentId: 'a', classId: 'c5', sectionId: 's1' }, { studentId: 'b', classId: 'c5', sectionId: 's1', advancePaise: 2000 }, { studentId: 'c', classId: 'c6', sectionId: '' }];
  const r = sf.monthViewOf({ bills, students, month: '2026-12', today: '2026-12-27', classNames: { c5: 'Class 5', c6: 'Class 6' }, sectionNames: { s1: 'A' }, classOrder: [{ id: 'c6', order: 9 }, { id: 'c5', order: 8 }],
    payments: [{ date: '2026-12-03', amount: 400, method: 'cash' }, { date: '2026-12-04', amount: 450, method: 'upi' }, { date: '2026-11-04', amount: 9, method: 'cash' }, { date: '2026-12-05', amount: 5, method: 'cash', voided: true }],
    structures: [{ classId: 'c5', heads: [{ frequency: 'monthly', amountPaise: 50000 }, { frequency: 'once', amountPaise: 900 }, { frequency: 'monthly', optional: true, amountPaise: 700 }] }] });
  assert.deepEqual(r.kpi, { expectedPaise: 160000, billedPaise: 155000, collectedPaise: 85000, pendingPaise: 70000, earlierPaise: 50000, overdueStudents: 2, advancePaise: 2000, cashPaise: 85000, receipts: 2, efficiency: 54.8 });
  assert.deepEqual(r.aging, { notDue: 60000, d30: 70000, d60: 50000, d90: 0, d90plus: 0 });
  assert.deepEqual(r.methods, { cash: 40000, upi: 45000 });
  assert.deepEqual(r.classes.map((c) => c.name), ['Class 5', 'Class 6'], 'school order, not A to Z');
  const c5 = r.classes[0]; assert.deepEqual([c5.students, c5.defaultMonthlyPaise, c5.billedPaise, c5.collectedPaise, c5.pendingPaise, c5.earlierPaise, c5.paid, c5.partial, c5.unpaid, c5.overdue], [2, 50000, 95000, 85000, 10000, 50000, 1, 1, 0, 1]);
  assert.deepEqual(c5.sections.map((x) => [x.name, x.students, x.billedPaise]), [['A', 2, 95000]]);
  const c6 = r.classes[1]; assert.deepEqual([c6.unpaid, c6.overdue, c6.sections[0].name], [1, 1, 'No section']);
});

test('Other Income adds to money in on Profit & Loss; a reversed entry does not count', () => {
  const r = sf.profitOf({ payments: [{ date: '2026-12-02', amount: 1000, method: 'cash' }], income: [{ date: '2026-12-05', amountPaise: 30000, status: 'posted' }, { date: '2026-12-06', amountPaise: 99900, status: 'reversed' }], from: '2026-12-01', to: '2026-12-31' });
  assert.equal(r.totals.otherIncomePaise, 30000); assert.equal(r.totals.cashInPaise, 130000); assert.equal(r.totals.surplusPaise, 130000);
  assert.equal(sf.profitOf({ payments: [{ date: '2026-12-02', amount: 1000, method: 'cash' }], from: '2026-12-01', to: '2026-12-31' }).totals.cashInPaise, 100000, 'unchanged without income');
  assert.ok(sf.INCOME_CATEGORIES.includes('Exam form fee'));
});

test('the server offers the month view and Other Income; writing income is owner-only and audited, never deleted', () => {
  const s = rd('functions/school-finance.js');
  assert.match(s, /monthView: \[monthView, false\], incomeList: \[incomeList, false\], incomeSave: \[incomeSave, true\], incomeReverse: \[incomeReverse, true\]/);
  assert.match(s, /'other-income-added'/); assert.match(s, /'other-income-reversed'/); assert.ok(!/finIncome[^\n]*\.delete\(/.test(s));
});

test('the screen has the coaching tabs in the coaching order, the old year screens under More, and the same tabs before the switch-on', () => {
  const f = rd('public/fin-centre.mjs');
  assert.match(f, /\[\['overview', 'Overview'\], \['classes', 'Class-wise Fees'\], \['collections', 'Payments'\], \['daybook', 'Daily Register'\], \['otherincome', 'Other Income'\], \['income', 'Profit & Loss'\], \['reminders', 'Reminders'\], \['reports', 'Reports'\], \['control', 'Audit History'\], \['feesettings', 'Fee Settings'\],/);
  assert.match(f, /const PRIMARY = st\.canWrite \? 11 : 10;/); assert.match(f, /overview: coachOverview, dashboard: overview, classreport: classes, classes: coachClasses, otherincome: otherIncome/);
  for (const t of ['Expected monthly fees', 'Fees billed', 'Collected against these fees', 'Pending this month', 'Previous outstanding', 'Students with overdue fees', 'Advance credit held', 'Cash received in ', 'Collection efficiency', 'Outstanding fees by age', 'Received by method in ', 'Class-wise collection', 'Monthly default fee: ', 'Earlier dues', 'View details', 'By section', 'Download list (CSV)', 'Billing month'])
    assert.ok(f.includes("'" + t), t);
  assert.match(f, /\['daybook', 'Daily Register', needOn\('Daily Register'\)\],\s*\['otherincome', 'Other Income', \(\) => oi\]/);
  assert.ok(f.indexOf("let cwMonth = ''") < f.indexOf('if (!st.enabled) { basicView(); return; }'), 'declared before the early return');
  assert.match(rd('public/ui.mjs'), /\['fees', 'Fees & Finance', 'borrow'\]/);
  assert.match(rd('public/sign-in.mjs'), /fin-centre\.mjs\?v=fc-(9|1[0-9]|2[0-9])/);
});
