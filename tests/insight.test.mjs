// Tests for Fees & Finance Phase 3: daily register, monthly comparison, yearly summary (cash basis, owner only, read only).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const t = src.match(/\/\/ --- tuition rules begin[\s\S]*?\/\/ --- tuition rules end ---/); const f = src.match(/\/\/ --- finance rules begin[\s\S]*?\/\/ --- finance rules end ---/); assert.ok(t && f);
const lib = new Function(t[0] + f[0] + '\n; return { fyStartYear, fyCycles, fyLabel, cyclesBetween, pctChange, foldSeries, compareRows, dayBook };')();
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };

test('financial year runs April to March', () => {
  assert.equal(lib.fyStartYear('2026-03-31'), 2025); assert.equal(lib.fyStartYear('2026-04-01'), 2026); assert.equal(lib.fyStartYear('2026-11-29'), 2026); assert.equal(lib.fyLabel(2026), 'FY 2026-27');
  assert.deepEqual(lib.fyCycles(2026), ['2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03']);
});
test('months between: inclusive, in order, at most 24, bad input gives nothing', () => {
  assert.deepEqual(lib.cyclesBetween('2026-11', '2027-02'), ['2026-11', '2026-12', '2027-01', '2027-02']); assert.equal(lib.cyclesBetween('2020-01', '2026-11').length, 24); assert.deepEqual(lib.cyclesBetween('x', '2026-11'), []); assert.deepEqual(lib.cyclesBetween('2026-11', '2026-10'), []);
});
test('series: money in is fees plus other income, money out is salaries plus expenses, surplus is the difference; other months are ignored', () => {
  const s = lib.foldSeries(['2026-10', '2026-11'], { fees: [{ date: '2026-10-05', amountPaise: 100000 }, { date: '2026-11-02', amountPaise: 50000 }, { date: '2026-12-02', amountPaise: 999 }], incomes: [{ date: '2026-11-09', amountPaise: 20000 }], salaries: [{ date: '2026-11-05', amountPaise: 30000 }], expenses: [{ date: '2026-10-07', amountPaise: 120000 }] });
  assert.deepEqual(s.rows[0], { cycle: '2026-10', feesPaise: 100000, otherIncomePaise: 0, salariesPaise: 0, expensesPaise: 120000, refundsPaise: 0, incomePaise: 100000, outPaise: 120000, surplusPaise: -20000 });
  assert.equal(s.rows[1].surplusPaise, 40000); assert.equal(s.totals.incomePaise, 170000); assert.equal(s.totals.outPaise, 150000); assert.equal(s.totals.surplusPaise, 20000);
});
test('comparison: change and percent; percent is empty when the earlier figure is zero', () => {
  assert.equal(lib.pctChange(150, 100), 50); assert.equal(lib.pctChange(50, 100), -50); assert.equal(lib.pctChange(10, 0), null);
  const c = lib.compareRows({ incomePaise: 200 }, { incomePaise: 100 }).find((x) => x.key === 'incomePaise'); assert.deepEqual([c.changePaise, c.pct], [100, 100]);
});
test('day book: each day split in and out, by payment method, newest data kept apart per day', () => {
  const b = lib.dayBook([{ date: '2026-11-02', type: 'fee', method: 'cash', amountPaise: 5000 }, { date: '2026-11-02', type: 'income', method: 'upi', amountPaise: 2000 }, { date: '2026-11-02', type: 'expense', method: 'cash', amountPaise: 1500 }, { date: '2026-11-01', type: 'salary', method: 'bank', amountPaise: 9000 }]);
  assert.deepEqual(b.days.map((d) => d.date), ['2026-11-01', '2026-11-02']); const d = b.days[1];
  assert.deepEqual([d.inPaise, d.outPaise, d.netPaise], [7000, 1500, 5500]); assert.deepEqual(d.methods.cash, { inPaise: 5000, outPaise: 1500 }); assert.equal(b.totals.netPaise, -3500);
});
test('server: owner-only, read-only, advance credit and reversed entries are not counted, long periods refused', () => {
  for (const n of ['coachingFinanceSeries', 'coachingDayBook']) { const b = bodyOf(n); assert.match(b, /require(?:Coaching|FinanceInst)\(request, data, \['owner'\]\)/); assert.doesNotMatch(b, /\.(set|update|create|delete)\(/, n + ' must not write'); }
  const all = src.slice(src.indexOf('async function financeParts'), src.indexOf('exports.institutionProfileSave'));
  assert.match(all, /status === 'posted'/); assert.match(all, /advance-use/); assert.match(bodyOf('coachingDayBook'), /93 \* 86400000/); assert.match(bodyOf('coachingFinanceSeries'), /cyclesBetween/);
});
test('screens: Daily Register and Profit & Loss are real tabs with monthly and yearly views; no placeholder is left for them', () => {
  const fees = read('public/fees-ui.mjs'); const ui = read('public/insight-ui.mjs');
  assert.match(fees, /import \{ insightTab \} from '\.\/insight-ui\.mjs/); assert.match(fees, /'Daily Register'/); assert.doesNotMatch(fees, /const profitLoss = async/);
  for (const w of ['coachingDayBook', 'coachingFinanceSeries', 'Monthly comparison', 'Yearly summary', 'Cash basis', 'April']) assert.ok(ui.includes(w), w);
  assert.match(read('public/institution.mjs'), /Series\|Book(?:\|Intelligence)?\)\$/);
});
