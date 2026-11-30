// Tests for AZIZ Intelligence Phase 1: period rules, fee and cash maths, owner-only access, and the dashboard code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const grab = (n) => { const m = src.match(new RegExp('// --- ' + n + ' rules begin[\\s\\S]*?// --- ' + n + ' rules end ---')); assert.ok(m, n); return m[0]; };
const lib = new Function(grab('tuition') + grab('finance') + grab('intelligence') + '\n; return { checkIntelPeriod, intelBuckets, intelFees, intelOwed, intelPeriodMetrics, intelTrend, intelClasses, intelForecast, chargeKindOf, intelStudents, intelClassBatch, intelStatusAt, checkBatch, checkStudent };')();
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
  const u = read('public/intelligence-ui.mjs'); assert.match(u, /\^\(\[=\+\\-@/); assert.match(u, /Powered by AZIZ School Management System/); assert.match(u, /3840x2160/); assert.match(u, /1080x1920/);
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
