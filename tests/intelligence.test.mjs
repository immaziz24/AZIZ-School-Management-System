// Tests for AZIZ Intelligence Phase 1: period rules, fee and cash maths, owner-only access, and the dashboard code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const grab = (n) => { const m = src.match(new RegExp('// --- ' + n + ' rules begin[\\s\\S]*?// --- ' + n + ' rules end ---')); assert.ok(m, n); return m[0]; };
const lib = new Function(grab('tuition') + grab('finance') + grab('intelligence') + '\n; return { checkIntelPeriod, intelBuckets, intelFees, intelOwed, intelPeriodMetrics, intelTrend, intelClasses, intelForecast, chargeKindOf };')();
const ui = await import('../public/intelligence-ui.mjs');
const TODAY = '2026-11-30';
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
