// Tests for AZIZ Intelligence Phase 1: period rules, fee and cash maths, owner-only access, and the dashboard code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const grab = (n) => { const m = src.match(new RegExp('// --- ' + n + ' rules begin[\\s\\S]*?// --- ' + n + ' rules end ---')); assert.ok(m, n); return m[0]; };
const lib = new Function(grab('tuition') + grab('finance') + grab('intelligence') + grab('coaching') + '\n; return { checkIntelPeriod, intelBuckets, intelFees, intelOwed, intelPeriodMetrics, intelTrend, intelClasses, intelForecast, chargeKindOf, intelStudents, intelClassBatch, intelStatusAt, checkBatch, checkStudent, checkExam, intelAttendance, intelAcademic, intelTeachers, intelOperations };')();
const ui = await import('../public/intelligence-ui.mjs');
const TODAY = '2026-11-30';
const S = (id, cls, join, status = 'active', extra = {}) => ({ id, name: id, className: cls, batchId: 'B1', joiningDate: join, status, gender: '', ...extra });
const ch = (o) => ({ studentId: 'ST-A', kind: 'monthly', dueDate: '2026-11-05', amountPaise: 100000, paidPaise: 0, balancePaise: 100000, ...o });
const emptyParts = { fees: [], salaries: [], expenses: [], incomes: [], refunds: [] };

test('period check: dates, order, five-year cap, comparison period', () => {
  assert.equal(lib.checkIntelPeriod({ from: '2026-11-01', to: '2026-11-30' }, TODAY).ok, true);
  assert.equal(lib.checkIntelPeriod({ from: '2026-11-30', to: '2026-11-01' }, TODAY).ok, false);
  assert.equal(lib.checkIntelPeriod({ from: '2018-01-01', to: '2026-11-01' }, TODAY).ok, false);
  assert.equal(lib.checkIntelPeriod({ from: '2026-11-01', to: '2026-11-30', prevFrom: 'bad', prevTo: '2026-10-31' }, TODAY).ok, false);
  assert.equal(lib.checkIntelPeriod({ from: '2026-11-01', to: '2026-11-30', grain: 'hour' }, TODAY).clean.grain, 'month');
});
test('buckets: day, week and month, and long ranges become coarser', () => {
  assert.equal(lib.intelBuckets('2026-11-01', '2026-11-07', 'day').buckets.length, 7);
  assert.equal(lib.intelBuckets('2026-01-01', '2026-12-31', 'month').buckets.length, 12);
  assert.ok(lib.intelBuckets('2021-01-01', '2026-01-01', 'day').grain !== 'day');
});
test('fees: billed, paid, pending, efficiency, student status counts', () => {
  const f = lib.intelFees([ch({ studentId: 'ST-A', paidPaise: 100000, balancePaise: 0 }), ch({ studentId: 'ST-B', paidPaise: 40000, balancePaise: 60000 }), ch({ studentId: 'ST-C' })], TODAY, 0);
  assert.equal(f.billedPaise, 300000); assert.equal(f.allocatedPaise, 140000); assert.equal(f.outstandingPaise, 160000); assert.equal(f.efficiency, 46.7);
  assert.deepEqual([f.students.paid, f.students.partial, f.students.unpaid], [1, 1, 1]);
});
test('efficiency is N/A (null) when nothing was billed', () => { assert.equal(lib.intelFees([], TODAY, 0).efficiency, null); });
test('overdue students are counted once, not once per charge', () => {
  const o = lib.intelOwed([ch({ id: 'a', dueDate: '2026-09-05' }), ch({ id: 'b', dueDate: '2026-10-05' }), ch({ id: 'c', studentId: 'ST-B', dueDate: '2026-10-05' })], TODAY, 0, '2026-11-01');
  assert.equal(o.overdueStudents, 2); assert.equal(o.overdueCharges, 3); assert.equal(o.totalPaise, 300000); assert.equal(o.previousPeriodPaise, 300000);
  assert.equal(o.ageing.d60 + o.ageing.d90 + o.ageing.d30 + o.ageing.current + o.ageing.d90p, 300000);
});
test('cash vs revenue: advance is not fee income, refunds and unpaid salary are handled', () => {
  const parts = { ...emptyParts, fees: [{ amountPaise: 150000, advancePaise: 50000, method: 'cash', date: '2026-11-03', allocations: [{ chargeId: 'ST-A_2026-11', amountPaise: 100000 }] }], salaries: [{ amountPaise: 30000, date: '2026-11-04', method: 'bank' }], expenses: [{ amountPaise: 20000, category: 'Rent', date: '2026-11-02', method: 'cash' }], incomes: [{ amountPaise: 10000, date: '2026-11-02', method: 'cash' }], refunds: [{ amountPaise: 5000, date: '2026-11-09', method: 'cash' }] };
  const m = lib.intelPeriodMetrics({ parts, charges: [ch({ paidPaise: 100000, balancePaise: 0 })], dues: [{ cycle: '2026-11', amountPaise: 80000, balancePaise: 50000 }], nonMonthly: {}, today: TODAY, grace: 0 });
  assert.equal(m.cash.inPaise, 160000); assert.equal(m.cash.outPaise, 55000); assert.equal(m.cash.netPaise, 105000);
  assert.equal(m.revenue.bySource.tuition, 100000);
  assert.equal(m.expense.salariesAccruedPaise, 80000); assert.equal(m.expense.salariesPaidPaise, 30000); assert.equal(m.cash.salariesPaidPaise, 30000);
  assert.equal(m.profit.operatingProfitPaise, 100000 + 10000 - (80000 + 20000) - 5000);
});
test('forecast: N/A with fewer than two closed months, and always flagged as an estimate', () => {
  const st = [{ status: 'active', feePlan: { monthlyFeePaise: 100000 }, joiningCycle: '2026-01' }];
  const none = lib.intelForecast(st, [{ efficiency: 80, outPaise: 1 }], TODAY); assert.equal(none.projectedCollectionPaise, null); assert.equal(none.isEstimate, true);
});
test('class rows sorted by billed, unknown class kept', () => {
  const rows = lib.intelClasses([ch({ studentId: 'ST-A' }), ch({ studentId: 'ST-B', amountPaise: 500000, balancePaise: 500000 })], { 'ST-A': 'Class 5', 'ST-B': 'Class 6' }, TODAY, 0);
  assert.equal(rows[0].className, 'Class 6');
});
test('server: coachingIntelligence is owner only, read only and not cached wrongly', () => {
  const i = src.indexOf('exports.coachingIntelligence = '); assert.ok(i > 0); const j = src.indexOf('\nexports.', i + 10); const body = src.slice(i, j);
  assert.match(body, /requireCoaching\(request, data, \['owner'\]\)/);
  assert.doesNotMatch(body, /\.doc\([^)]*\)\.(set|update|delete)\(|\.col\([^)]*\)\.add\(|runTransaction|\.batch\(\)|tx\.(set|update|delete)/);
  assert.match(read('public/institution.mjs'), /Intelligence\)\$/);
});
test('dates: Indian financial year, quarters, comparison periods', () => {
  assert.deepEqual(ui.rangeFor('year', '2026-11-15'), { from: '2026-04-01', to: '2027-03-31' });
  assert.deepEqual(ui.rangeFor('year', '2026-02-10'), { from: '2025-04-01', to: '2026-03-31' });
  assert.deepEqual(ui.rangeFor('quarter', '2026-11-15'), { from: '2026-10-01', to: '2026-12-31' });
  assert.deepEqual(ui.rangeFor('half', '2026-11-15'), { from: '2026-10-01', to: '2027-03-31' });
  assert.deepEqual(ui.rangeFor('week', '2026-11-30'), { from: '2026-11-30', to: '2026-12-06' });
  assert.deepEqual(ui.rangeFor('month', '2026-02-10'), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(ui.compareRange('month', { from: '2026-11-01', to: '2026-11-30' }, 'previous'), { prevFrom: '2026-10-01', prevTo: '2026-10-31' });
  assert.deepEqual(ui.compareRange('month', { from: '2026-11-01', to: '2026-11-30' }, 'year'), { prevFrom: '2025-11-01', prevTo: '2025-11-30' });
  assert.deepEqual(ui.compareRange('day', { from: '2026-11-10', to: '2026-11-10' }, 'previous'), { prevFrom: '2026-11-09', prevTo: '2026-11-09' });
  assert.equal(ui.stepAnchor('month', '2026-01-15', -1), '2025-12-01');
});
test('formats: Indian money, N/A, change arrows', () => {
  assert.equal(ui.money(123456789), '₹12,34,567.89'); assert.equal(ui.money(null), 'N/A'); assert.equal(ui.short(1250000), '₹12.5K'.replace('12.5K', '12.5K')); assert.equal(ui.short(2500000000), '₹2.5Cr');
  assert.deepEqual(ui.change(120, 100), { pct: 20, dir: 1 }); assert.equal(ui.change(5, null), null); assert.equal(ui.change(5, 0).pct, null);
});
test('charts: valid svg, text is escaped, empty data is handled', () => {
  const th = { bg: '#000', text: '#fff', mut: '#999', grid: '#333' };
  const s = ui.svgBars(th, { cats: ['<b>x</b>'], series: [{ name: 'A&B', color: '#fff', vals: [1000] }] }); assert.match(s, /^<svg/); assert.doesNotMatch(s, /<b>x/); assert.match(s, /A&amp;B/);
  assert.match(ui.svgDonut(th, { items: [{ name: 'a', value: 0, color: '#fff' }] }), /No data/); assert.match(ui.svgHBars(th, { items: [] }), /No data/);
  assert.match(ui.svgGauge(th, { value: null, label: 'x' }), /N\/A/); assert.match(ui.svgLines(th, { cats: ['a', 'b'], series: [{ name: 'a', color: '#fff', vals: [1, -2] }] }), /polyline/);
  assert.equal(ui.exportName('Revenue', 'November 2026', 'png'), 'AZIZ-Coaching-Revenue-November-2026.png');
});
test('dashboard: spreadsheet formula injection is blocked in CSV, wiring and htaccess are in place', () => {
  const u = read('public/intelligence-ui.mjs'); assert.match(u, /csvCell as xCsvCell/); assert.match(read('public/intelligence-export.mjs'), /\[=\+\\-@/); assert.match(u, /Powered by AZIZ School Management System/); assert.match(u, /3840x2160/); assert.match(u, /1080x1920/);
  const m = read('public/institution.mjs'); assert.match(m, /mountIntelligence/); assert.match(m, /Classic dashboard/);
});

test('students: admissions, leavers, retention, dropout, growth are worked out from join dates and logged status changes', () => {
  const st = [S('ST-A', 'Class 5', '2026-01-10'), S('ST-B', 'Class 5', '2026-01-10', 'inactive'), S('ST-C', 'Class 6', '2026-11-05'), S('ST-D', 'Class 6', '2026-01-12', 'active', { gender: 'female' })];
  const ev = [{ studentId: 'ST-B', to: 'inactive', from: 'active', date: '2026-11-12', reason: 'moved' }];
  const r = lib.intelStudents({ students: st, events: ev, from: '2026-11-01', to: '2026-11-30', buckets: lib.intelBuckets('2026-11-01', '2026-11-30', 'month').buckets, today: TODAY, limit: 200 });
  assert.equal(r.registered, 4); assert.equal(r.active, 3); assert.equal(r.newAdmissions, 1); assert.equal(r.discontinuedInPeriod, 1);
  assert.equal(r.activeAtStart, 3); assert.equal(r.activeAtEnd, 3); assert.equal(r.retentionPct, 66.7); assert.equal(r.dropoutPct, 33.3); assert.equal(r.growthPct, 0);
  assert.equal(r.classes['Class 6'], 2); assert.equal(r.gender.female, 1); assert.equal(r.gender.notRecorded, 2); assert.equal(r.capacity.usedPct, 1.5);
});
test('students: inactive students without a dated event are left out of rates, never guessed; no history gives N/A', () => {
  const r = lib.intelStudents({ students: [S('ST-A', 'Class 5', '2026-01-10', 'inactive')], events: [], from: '2026-11-01', to: '2026-11-30', buckets: [], today: TODAY, limit: 0 });
  assert.equal(r.undatedDiscontinued, 1); assert.equal(r.retentionPct, null); assert.equal(r.growthPct, null); assert.equal(r.avgEnrolmentDays, null);
  assert.equal(lib.intelStatusAt(S('ST-A', 'x', '2026-01-10'), [{ to: 'active', from: 'inactive', date: '2026-06-01' }], '2026-03-01'), false);
});
test('class cards come from the centre settings, never a fixed list; batch utilisation needs seats', () => {
  const r = lib.intelClassBatch({ classNames: ['Class 5', 'Class 9'], students: [S('ST-A', 'Class 5', '2026-01-01', 'active', { batchId: 'B1' }), S('ST-B', 'Class 5', '2026-01-01', 'active', { batchId: 'B2' })],
    batches: [{ id: 'B1', name: 'Morning', className: 'Class 5', teacherIds: ['T1'], subjects: ['Maths'], capacity: 4 }, { id: 'B2', name: 'Evening', className: 'Class 5', teacherIds: [], subjects: [] }], teachers: [{ id: 'T1', name: 'Rahul Sir', classes: [] }],
    classFees: { 'Class 5': 100000 }, feeClasses: [{ className: 'Class 5', billedPaise: 200000, collectedPaise: 100000, pendingPaise: 100000, overduePaise: 0, efficiency: 50, paid: 1, partial: 0, unpaid: 1 }], feeBatches: [],
    attendance: [{ batchId: 'B1', status: 'present' }, { batchId: 'B1', status: 'absent' }], exams: [{ id: 'E1', batchId: 'B1', maxMarks: 50 }], marks: [{ examId: 'E1', marks: 40 }] });
  assert.deepEqual(r.classes.map((c) => c.className), ['Class 5', 'Class 9']); assert.equal(r.classes[0].students, 2); assert.equal(r.classes[0].teachers[0], 'Rahul Sir'); assert.equal(r.classes[0].attendancePct, 50); assert.equal(r.classes[0].examAvgPct, 80); assert.equal(r.classes[1].students, 0);
  assert.equal(r.batches[0].utilisationPct, 25); assert.equal(r.batches[1].utilisationPct, null); assert.equal(r.batches[1].capacity, null);
});
test('optional seats and gender are validated and stored', () => {
  const b = (cap) => lib.checkBatch({ name: 'Morning A', className: 'Class 5', subjects: ['Maths'], days: ['Mon'], startTime: '10:00', endTime: '11:00', fee: '', capacity: cap });
  assert.equal(b('30').clean.capacity, 30); assert.equal(b('').clean.capacity, 0); assert.equal(b('abc').ok, false); assert.equal(b('501').ok, false);
  assert.match(src, /gender: c\.gender \|\| ''/); assert.match(read('public/tuition-ui.mjs'), /name: 'capacity'|inp\('capacity'/);
});
test('server: student and class intelligence are owner only and read only', () => {
  for (const n of ['coachingStudentIntelligence', 'coachingClassIntelligence']) { const i = src.indexOf('exports.' + n + ' = '); assert.ok(i > 0, n); const j = src.indexOf('\nexports.', i + 10); const body = src.slice(i, j); assert.match(body, /requireCoaching\(request, data, \['owner'\]\)/); assert.doesNotMatch(body, /\.doc\([^)]*\)\.(set|update|delete)\(|\.col\([^)]*\)\.add\(|runTransaction|\.batch\(\)/); }
  assert.match(read('public/intelligence-ui.mjs'), /coachingStudentIntelligence/); assert.match(read('public/intelligence-ui.mjs'), /coachingClassIntelligence/);
});

const A = (date, studentId, status, batchId = 'B1') => ({ date, studentId, status, batchId });
test('attendance: unmarked days are not absences, leave is separate, duplicates and out-of-roll days are ignored', () => {
  const st = [S('ST-A', 'Class 5', '2026-01-01'), S('ST-B', 'Class 5', '2026-11-10')];
  const rec = [A('2026-11-02', 'ST-A', 'present'), A('2026-11-03', 'ST-A', 'absent'), A('2026-11-04', 'ST-A', 'absent'), A('2026-11-05', 'ST-A', 'late'), A('2026-11-05', 'ST-A', 'late'), A('2026-11-06', 'ST-A', 'excused'), A('2026-11-02', 'ST-B', 'absent')];
  const r = lib.intelAttendance({ records: rec, students: st, events: [], from: '2026-11-01', to: '2026-11-30', buckets: lib.intelBuckets('2026-11-01', '2026-11-30', 'week').buckets });
  assert.deepEqual([r.totals.present, r.totals.absent, r.totals.late, r.totals.excused], [1, 2, 1, 1]); assert.equal(r.totals.ratePct, 50);
  const a = r.students.find((x) => x.id === 'ST-A'); assert.equal(a.maxStreak, 2); assert.equal(a.currentStreak, 0); assert.equal(r.students.find((x) => x.id === 'ST-B'), undefined);
  assert.equal(lib.intelAttendance({ records: [], students: st, events: [], from: '2026-11-01', to: '2026-11-30', buckets: [] }).totals.ratePct, null);
});
test('academics: percentages use each exam maximum, pass needs a pass mark, absent is never fail', () => {
  const ex = [{ id: 'E1', name: 'T1', date: '2026-11-05', subject: 'Maths', batchId: 'B1', maxMarks: 50, passMarks: 20 }, { id: 'E2', name: 'T2', date: '2026-11-20', subject: 'Maths', batchId: 'B1', maxMarks: 100, passMarks: 0 }, { id: 'E3', name: 'T3', date: '2026-12-20', subject: 'Maths', batchId: 'B1', maxMarks: 100 }];
  const mk = [{ examId: 'E1', studentId: 'ST-A', marks: 40 }, { examId: 'E1', studentId: 'ST-B', marks: 10 }, { examId: 'E1', studentId: 'ST-C', marks: null }, { examId: 'E2', studentId: 'ST-A', marks: 60 }];
  const r = lib.intelAcademic({ exams: ex, marks: mk, students: [S('ST-A', 'Class 5', '2026-01-01'), S('ST-B', 'Class 5', '2026-01-01'), S('ST-C', 'Class 5', '2026-01-01')], batches: [{ id: 'B1', name: 'M', className: 'Class 5' }], today: '2026-11-30' });
  assert.equal(r.pass, 1); assert.equal(r.fail, 1); assert.equal(r.passPct, 50); assert.equal(r.resultsWithoutPassMark, 1); assert.equal(r.exams.upcoming, 1); assert.equal(r.exams.held, 2);
  assert.equal(r.avgPct, 53.3); assert.equal(r.students[0].id, 'ST-A'); assert.equal(r.students[0].avgPct, 70); assert.equal(r.students.find((x) => x.id === 'ST-C'), undefined); assert.equal(r.subjects[0].box.median, 60);
  assert.equal(lib.checkExam({ name: 'Unit 1', batchId: 'BT-ABCDEF', date: '2026-11-01', maxMarks: 50, passMarks: 60 }).ok, false); assert.equal(lib.checkExam({ name: 'Unit 1', batchId: 'BT-ABCDEF', date: '2026-11-01', maxMarks: 50, passMarks: '' }).clean.passMarks, 0);
});
test('teachers: scheduled is not held; held needs attendance marked for the batch that day; salary figures come from salary records', () => {
  const sessions = [{ id: 'S1', teacherId: 'TC-1', batchId: 'B1', weekday: 'Mon', startTime: '10:00', endTime: '11:30' }];
  const marked = new Set(['B1|2026-11-02']); // Mondays in November up to the 9th: 2nd and 9th
  const r = lib.intelTeachers({ teachers: [{ id: 'TC-1', name: 'Rahul Sir', subjects: ['Maths'], classes: [] }], batches: [{ id: 'B1', name: 'Morning', className: 'Class 5', teacherIds: ['TC-1'], status: 'active' }], sessions, marked, students: [S('ST-A', 'Class 5', '2026-01-01', 'active', { batchId: 'B1' })],
    dues: [{ teacherId: 'TC-1', amountPaise: 100000, paidPaise: 40000, balancePaise: 60000 }], payments: [{ teacherId: 'TC-1', status: 'posted', paidOn: '2026-11-05', amountPaise: 40000, method: 'bank' }, { teacherId: 'TC-1', status: 'reversed', paidOn: '2026-11-06', amountPaise: 9 }], from: '2026-11-01', to: '2026-11-09', today: '2026-11-30' })[0];
  assert.equal(r.scheduledClasses, 2); assert.equal(r.heldClasses, 1); assert.equal(r.notRecordedClasses, 1); assert.equal(r.scheduledHours, 3); assert.equal(r.confirmedHours, 1.5); assert.equal(r.students, 1);
  assert.deepEqual([r.salaryPayablePaise, r.salaryPaidPaise, r.salaryPendingPaise], [100000, 40000, 60000]); assert.equal(r.history.length, 1);
});
test('operations: today, conflicts, gaps, and plan usage read from the real limits with 80/90/100 warnings', () => {
  const ss = [{ id: 'S1', teacherId: 'T1', batchId: 'B1', weekday: 'Mon', startTime: '10:00', endTime: '11:00', room: 'R1' }, { id: 'S2', teacherId: 'T1', batchId: 'B2', weekday: 'Mon', startTime: '10:30', endTime: '11:30', room: 'R2' }];
  const conflictsOf = (s, all) => all.filter((e) => e.id !== s.id && e.weekday === s.weekday && s.startTime < e.endTime && e.startTime < s.endTime && e.teacherId === s.teacherId).map((e) => ({ type: 'teacher', sessionId: e.id }));
  const r = lib.intelOperations({ sessions: ss, batches: [{ id: 'B1', name: 'A', status: 'active', teacherIds: ['T1'] }, { id: 'B2', name: 'B', status: 'active', teacherIds: [] }, { id: 'B3', name: 'C', status: 'active', teacherIds: [] }], teachers: [{ id: 'T1', name: 'R' }, { id: 'T2', name: 'Idle' }], exams: [{ id: 'E', date: '2026-12-01' }], today: '2026-11-30', nowMin: 600 + 15, markedToday: new Set(), conflictsOf,
    limits: { activeStudents: 200, batches: 20, owners: 1 }, usage: { activeStudents: 190, batches: 3 }, teacherLimit: 10, activeTeachers: 10 });
  assert.equal(r.weekday, 'Mon'); assert.equal(r.todayList.length, 2); assert.equal(r.todayList[0].state, 'ongoing'); assert.equal(r.conflicts.length, 1);
  assert.deepEqual(r.unassignedBatches.map((b) => b.id), ['B2', 'B3']); assert.deepEqual(r.unscheduledBatches.map((b) => b.id), ['B3']); assert.deepEqual(r.unassignedTeachers.map((t) => t.id), ['T2']);
  const lv = Object.fromEntries(r.usage.map((u) => [u.key, u.level])); assert.equal(lv.activeStudents, 90); assert.equal(lv.batches, 0); assert.equal(lv.teachers, 100); assert.equal(r.usage.find((u) => u.key === 'owners'), undefined);
});
test('server: teacher, attendance, academic and operations intelligence are owner only and read only', () => {
  for (const n of ['coachingTeacherIntelligence', 'coachingAttendanceIntelligence', 'coachingAcademicIntelligence', 'coachingOperationsIntelligence']) { const i = src.indexOf('exports.' + n + ' = '); assert.ok(i > 0, n); const j = src.indexOf('\nexports.', i + 10); const body = src.slice(i, j); assert.match(body, /requireCoaching\(request, data, \['owner'\]\)/); assert.doesNotMatch(body, /\.doc\([^)]*\)\.(set|update|delete)\(|\.col\([^)]*\)\.add\(|runTransaction|\.batch\(\)/); assert.match(read('public/intelligence-ui.mjs'), new RegExp(n)); }
  assert.match(read('public/coaching-ui.mjs'), /passMarks/);
});

// ---- Phase 4: smart insights and forecasts ----
const lib4 = new Function(grab('tuition') + grab('finance') + grab('intelligence') + grab('coaching') + '\n; return { checkInsightSettings, intelCapacityForecast, intelAbsentStudents, intelAttendanceShift, intelExamAlerts, intelAgeingStudents, intelRetentionList, intelInsights, intelForecast, intelClassesWithoutTeacher, intelFollowUps, intelHistorySeries, INSIGHT_DEFAULTS };')();
const F4 = (o = {}) => ({ today: '2026-11-30', settings: { ...lib4.INSIGHT_DEFAULTS }, collectionPct: 90, collectionBilled: 100000, dues: [], out: [], salary: { count: 0, totalPaise: 0, overdueCount: 0 }, classesWithoutTeacher: [], emptyBatches: [], attendance: { enough: false }, absentCount: 0, examAlerts: [], conflictCount: 0, cash: { inPaise: 0, outPaise: 0 }, forecast: null, usage: [], fullBatches: [], capacity: null, ...o });
test('phase 4: settings are validated and defaulted', () => {
  assert.equal(lib4.checkInsightSettings({}).clean.collectionTargetPct, 85);
  assert.equal(lib4.checkInsightSettings({ collectionTargetPct: '90' }).clean.collectionTargetPct, 90);
  assert.equal(lib4.checkInsightSettings({ collectionTargetPct: 500 }).ok, false); assert.equal(lib4.checkInsightSettings({ absentTimes: 1.5 }).ok, false);
});
test('phase 4: no alerts when everything is healthy', () => { assert.equal(lib4.intelInsights(F4()).length, 0); });
test('phase 4: each rule fires with title, explanation, metric, priority, action, link and a month-scoped key', () => {
  const all = lib4.intelInsights(F4({ collectionPct: 40, dues: [{ cycle: '2026-09', unpaidPaise: 100000 }, { cycle: '2026-10', unpaidPaise: 150000 }], out: [{ cycle: '2026-09', outPaise: 100000 }, { cycle: '2026-10', outPaise: 150000 }], salary: { count: 2, totalPaise: 5000000, overdueCount: 1 },
    classesWithoutTeacher: ['Class 7'], emptyBatches: [{ id: 'B1', name: 'Eve' }], attendance: { enough: true, recentRate: 70, priorRate: 85, dropPts: 15 }, absentCount: 4, examAlerts: [{ examId: 'E1', name: 'Unit 1', passRatePct: 20, graded: 30 }], conflictCount: 2, cash: { inPaise: 1000, outPaise: 9000 },
    forecast: { projectedSurplusPaise: -500000, projectedCollectionPaise: 100000, projectedOutPaise: 600000, historicMonths: 3 }, usage: [{ key: 'activeStudents', label: 'Active students', used: 240, limit: 250, pct: 96 }], fullBatches: [{ id: 'B2', name: 'Morning', capacity: 20, students: 19 }], capacity: { enough: true, monthsToFull: 3, reason: 'x', active: 240, limit: 250 } }));
  const rules = all.map((i) => i.rule); for (const r of ['collection-low', 'dues-rising', 'expenses-up', 'salary-pending', 'classes-no-teacher', 'batch-empty', 'attendance-down', 'repeat-absence', 'exams-low-pass', 'timetable-conflict', 'cash-out-over-in', 'forecast-short', 'limits-near', 'batches-full', 'capacity-estimate']) assert.ok(rules.includes(r), r);
  for (const i of all) { assert.ok(i.title && i.explanation && i.metric.label && i.metric.value && i.action && i.link && i.date === '2026-11-30'); assert.match(i.priority, /^(high|medium|low)$/); assert.match(i.key, /:2026-11$/); }
  assert.equal(all[0].priority, 'high'); assert.ok(all.findIndex((i) => i.priority === 'low') > all.findIndex((i) => i.priority === 'medium'));
});
test('phase 4: thresholds change the outcome', () => {
  assert.equal(lib4.intelInsights(F4({ collectionPct: 80 })).length, 1);
  assert.equal(lib4.intelInsights(F4({ collectionPct: 80, settings: { ...lib4.INSIGHT_DEFAULTS, collectionTargetPct: 70 } })).length, 0);
});
test('phase 4: capacity forecast gives no guess without 3 months of history', () => {
  const j = ['2026-10-05', '2026-11-02']; const r = lib4.intelCapacityForecast({ active: 100, limit: 200, joins: j, exits: [], today: '2026-11-30' }); assert.equal(r.enough, false); assert.equal(r.monthsToFull, null);
  assert.equal(lib4.intelCapacityForecast({ active: 100, limit: 0, joins: j, exits: [], today: '2026-11-30' }).enough, false);
  assert.equal(lib4.intelCapacityForecast({ active: 250, limit: 250, joins: j, exits: [], today: '2026-11-30' }).monthsToFull, 0);
});
test('phase 4: capacity forecast uses net admissions over closed months', () => {
  const joins = []; for (const m of ['2026-06', '2026-07', '2026-08', '2026-09', '2026-10']) for (let i = 1; i <= 10; i++) joins.push(m + '-' + String(i).padStart(2, '0'));
  const r = lib4.intelCapacityForecast({ active: 150, limit: 200, joins, exits: ['2026-09-10', '2026-10-10', '2026-10-11', '2026-08-01', '2026-07-03'], today: '2026-11-30' });
  assert.equal(r.enough, true); assert.equal(r.netPerMonth, 9); assert.equal(r.monthsToFull, 5.6); assert.equal(r.fullBy, '2027-05'); assert.equal(r.isEstimate, true);
  const flat = lib4.intelCapacityForecast({ active: 150, limit: 200, joins, exits: joins.slice(0, 50), today: '2026-11-30' }); assert.equal(flat.monthsToFull, null);
});
test('phase 4: repeated absence ignores excused leave and old dates', () => {
  const rec = [['S1', '2026-11-25', 'absent'], ['S1', '2026-11-26', 'absent'], ['S1', '2026-11-27', 'absent'], ['S2', '2026-11-25', 'absent'], ['S2', '2026-11-26', 'excused'], ['S2', '2026-11-27', 'excused'], ['S3', '2026-09-01', 'absent'], ['S3', '2026-09-02', 'absent'], ['S3', '2026-09-03', 'absent']].map(([studentId, date, status]) => ({ studentId, date, status }));
  const r = lib4.intelAbsentStudents(rec, '2026-11-30', 30, 3); assert.equal(r.length, 1); assert.equal(r[0].studentId, 'S1'); assert.equal(r[0].absences, 3);
});
test('phase 4: attendance shift needs enough records in both windows', () => {
  const mk = (from, n, absent) => Array.from({ length: n }, (_, i) => ({ date: from, studentId: 'S' + i, status: i < absent ? 'absent' : 'present' }));
  const thin = lib4.intelAttendanceShift([...mk('2026-11-25', 10, 5), ...mk('2026-11-10', 10, 0)], '2026-11-30'); assert.equal(thin.enough, false); assert.equal(thin.dropPts, null);
  const ok = lib4.intelAttendanceShift([...mk('2026-11-25', 40, 10), ...mk('2026-11-10', 40, 2)], '2026-11-30'); assert.equal(ok.enough, true); assert.equal(ok.recentRate, 75); assert.equal(ok.priorRate, 95); assert.equal(ok.dropPts, 20);
});
test('phase 4: exam alerts need a pass mark and enough graded students', () => {
  const marks = Array.from({ length: 10 }, (_, i) => ({ examId: 'E1', studentId: 'S' + i, marks: i < 3 ? 40 : 10 })); const e = (o) => ({ id: 'E1', name: 'T', date: '2026-11-20', ...o });
  assert.equal(lib4.intelExamAlerts({ exams: [e({})], marks, today: '2026-11-30', minPct: 50, windowDays: 60 }).length, 0);
  const r = lib4.intelExamAlerts({ exams: [e({ passMarks: 33 })], marks, today: '2026-11-30', minPct: 50, windowDays: 60 }); assert.equal(r.length, 1); assert.equal(r[0].passRatePct, 30);
  assert.equal(lib4.intelExamAlerts({ exams: [e({ passMarks: 33 })], marks: marks.slice(0, 4), today: '2026-11-30', minPct: 50, windowDays: 60 }).length, 0);
});
test('phase 4: follow-up list gives reasons, never a score or label', () => {
  const students = [{ id: 'S1', name: 'A', className: 'Class 5', status: 'active' }, { id: 'S2', name: 'B', className: 'Class 6', status: 'inactive' }, { id: 'S3', name: 'C', className: 'Class 6', status: 'active' }];
  const r = lib4.intelRetentionList({ students, absent: [{ studentId: 'S1', absences: 4, lastDate: '2026-11-27' }, { studentId: 'S2', absences: 5, lastDate: '2026-11-27' }], owing: [{ studentId: 'S1', daysLate: 90 }, { studentId: 'S3', daysLate: 10 }], settings: lib4.INSIGHT_DEFAULTS });
  assert.equal(r.length, 1); assert.equal(r[0].studentId, 'S1'); assert.equal(r[0].reasons.length, 2); assert.deepEqual(Object.keys(r[0]).sort(), ['className', 'name', 'reasons', 'studentId']);
});
test('server: insights callable is owner only and read only; the update callable only writes settings and alert states', () => {
  const i = src.indexOf('exports.coachingInsightsIntelligence = '); assert.ok(i > 0); const j = src.indexOf('\nexports.', i + 10); const body = src.slice(i, j);
  assert.match(body, /requireCoaching\(request, data, \['owner'\]\)/); assert.doesNotMatch(body, /\.doc\([^)]*\)\.(set|update|delete)\(|\.col\([^)]*\)\.add\(|runTransaction|\.batch\(\)|tx\.(set|update|delete)/);
  const u = src.indexOf('exports.coachingInsightUpdate = '); assert.ok(u > 0); const ub = src.slice(u, src.indexOf('\nexports.', u + 10)); assert.match(ub, /requireCoaching\(request, data, \['owner'\]\)/);
  const paths = [...ub.matchAll(/ctx\.doc\('([^']+)/g)].map((m) => m[1]); for (const p of paths) assert.match(p, /^(config\/insightSettings|insightStates\/|audit\/)/); assert.doesNotMatch(ub, /feeCharges|payments|students/);
  assert.match(ub, /INSIGHT_KEY\.test/);
});
test('ui: smart insights page is wired with dismiss, resolve, settings and links', () => {
  const u = read('public/intelligence-ui.mjs') + read('public/intelligence-insights.mjs'); assert.match(u, /coachingInsightsIntelligence/); assert.match(u, /coachingInsightUpdate/); assert.match(u, /'Smart Insights'/); assert.match(u, /Mark resolved/); assert.match(u, /Dismiss/); assert.match(u, /Save settings/); assert.match(u, /estimate/i);
  assert.ok(ui.PAGES.includes('Smart Insights'));
});
test('redesign: forecast counts active students from fee plans, never double counts existing charges, and says N/A without history', () => {
  const st = [{ id: 'A', status: 'active', feePlan: { type: 'monthly', amountPaise: 100000 }, monthlyFeePaise: 100000, joiningCycle: '2026-01' }, { id: 'B', status: 'inactive', monthlyFeePaise: 50000 }];
  const r = lib4.intelForecast(st, [{ efficiency: 80, outPaise: 10000 }, { efficiency: 90, outPaise: 20000 }], '2026-11-30', { A: 90000 });
  assert.equal(r.cycle, '2026-12'); assert.equal(r.expectedBillingPaise, 90000); assert.equal(r.students, 1);
  assert.equal(r.projectedCollectionPaise, Math.round(90000 * 0.85)); assert.equal(r.projectedOutPaise, 15000);
  const none = lib4.intelForecast(st, [{ efficiency: 80, outPaise: 10000 }], '2026-11-30', {}); assert.equal(none.projectedCollectionPaise, null); assert.equal(none.projectedOutPaise, null); assert.equal(none.projectedSurplusPaise, null);
});
test('redesign: a class has a teacher when any authoritative record says so', () => {
  const students = [{ id: 's1', status: 'active', className: 'Class 5' }, { id: 's2', status: 'active', className: 'Class 6' }, { id: 's3', status: 'active', className: 'Class 7' }];
  const batches = [{ id: 'b5', className: 'Class 5', teacherIds: ['t1'] }, { id: 'b6', className: 'Class 6', teacherIds: [] }, { id: 'b7', className: 'Class 7', teacherIds: [] }];
  const teachers = [{ id: 't1', status: 'active', classes: [] }, { id: 't2', status: 'active', classes: ['Class 7'] }];
  const sessions = [{ id: 'x', batchId: 'b6', teacherId: 't1' }];
  assert.deepEqual(lib4.intelClassesWithoutTeacher({ students, batches, sessions, teachers }), []);
  assert.deepEqual(lib4.intelClassesWithoutTeacher({ students, batches, sessions: [], teachers: [{ id: 't1', status: 'active', classes: [] }] }), ['Class 6', 'Class 7']);
});
test('redesign: unique-student follow-ups group several charges into one row', () => {
  const students = [{ id: 'S1', name: 'Asha', className: 'Class 7', batchId: 'B1', status: 'active' }]; const open = [{ id: 'c1', studentId: 'S1', cycle: '2026-08', dueDate: '2026-08-10', balancePaise: 100000 }, { id: 'c2', studentId: 'S1', cycle: '2026-09', dueDate: '2026-09-10', balancePaise: 100000 }];
  const rows = lib4.intelFollowUps({ students, batches: [{ id: 'B1', name: 'Morning' }], open: open.map((c) => ({ ...c, amountPaise: c.balancePaise, paidPaise: 0 })), absent: [], lastPay: { S1: '2026-07-01' }, today: '2026-11-30', grace: 0, settings: { ...lib4.INSIGHT_DEFAULTS } });
  assert.equal(rows.length, 1); assert.equal(rows[0].studentId, 'S1'); assert.equal(rows[0].unpaidCharges, 2); assert.equal(rows[0].outstandingPaise, 200000); assert.equal(rows[0].oldestDue, '2026-08-10'); assert.equal(rows[0].batchName, 'Morning');
});
test('redesign: layout has no width cap, one export dialog, grouped navigation and a batch filter', () => {
  const ui = read('public/intelligence-ui.mjs'); const kit = read('public/intelligence-kit.mjs');
  assert.match(ui, /classList\.add\('wide'\)/); assert.doesNotMatch(kit, /\.iq\{[^}]*max-width:1100px/); assert.match(ui, /NAV_GROUPS/); assert.match(ui, /Export Report/); assert.match(ui, /openExport/); assert.match(ui, /batchId/); assert.match(ui, /Include student names/);
  assert.doesNotMatch(ui, /reportBar|filterBar/);
});
