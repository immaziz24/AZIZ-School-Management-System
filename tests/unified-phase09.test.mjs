import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { compute, resolvePeriod, statusOn } = require('../functions/analytics.js');
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const TODAY = '2026-12-11';
const sessions = [{ id: 'SS-OLD', name: '2025', startDate: '2025-01-01', endDate: '2025-12-31' }, { id: 'SS-A', name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' }, { id: 'SS-B', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }];
const S = (id, o) => ({ id, name: id, className: 'Class 5', joiningDate: '2025-02-01', status: 'active', advancePaise: 0, ...o });
const students = [S('ST-1', {}), S('ST-2', { joiningDate: '2026-12-02' }), S('ST-3', { status: 'archived', lifecycleKind: 'discontinued', statusEffectiveOn: '2026-12-05' }), S('ST-4', { className: 'Class 6', status: 'archived', lifecycleKind: 'graduated', statusEffectiveOn: '2026-12-08' }),
  S('ST-5', { status: 'inactive', lifecycleKind: 'paused', inactivePeriods: [{ from: '2026-11-20', to: null, kind: 'paused' }] }), S('ST-6', { className: 'Class 6', status: 'archived', lifecycleKind: 'discontinued', statusEffectiveOn: '2026-06-01' }), S('ST-7', { advancePaise: 5000 })];
const ch = (id, studentId, cycle, due, amt, paid, o = {}) => ({ id, studentId, cycle, dueDate: due, kind: 'monthly', amountPaise: amt, originalAmountPaise: amt, paidPaise: paid, balancePaise: amt - paid, discountPaise: 0, waivedPaise: 0, ...o });
const charges = [ch('C1', 'ST-1', '2026-12', '2026-12-05', 80000, 80000), ch('C2', 'ST-1', '2026-11', '2026-11-05', 80000, 30000), ch('C3', 'ST-1', '2025-12', '2025-12-05', 60000, 10000), ch('C4', 'ST-2', '2026-12', '2026-12-05', 80000, 0), ch('C5', 'ST-1', '2025-06', '2025-06-05', 100000, 0, { kind: 'opening' }), ch('C6', 'ST-1', '2027-01', '2027-01-05', 80000, 20000)];
const payments = [{ id: 'P1', studentId: 'ST-1', status: 'posted', paidOn: '2026-12-03', amountPaise: 140000, method: 'cash', allocations: [{ chargeId: 'C1', amountPaise: 80000 }, { chargeId: 'C3', amountPaise: 10000 }, { chargeId: 'C6', amountPaise: 20000 }, { chargeId: 'C2', amountPaise: 30000 }] }, { id: 'P2', studentId: 'ST-1', status: 'reversed', paidOn: '2026-12-04', amountPaise: 99999, method: 'cash', allocations: [] }, { id: 'P3', studentId: 'ST-7', status: 'posted', paidOn: '2026-12-09', amountPaise: 5000, method: 'upi', allocations: [], advancePaise: 5000 }];
const promotions = [{ id: 'PM-1', studentId: 'ST-1', fromSessionId: 'SS-A', toSessionId: 'SS-B', kind: 'promote', status: 'applied' }, { id: 'PM-2', studentId: 'ST-2', fromSessionId: 'SS-A', kind: 'repeat', status: 'reversed' }];
const enrollments = [{ sessionId: 'SS-A', studentId: 'ST-1' }, { sessionId: 'SS-A', studentId: 'ST-2' }, { sessionId: 'SS-A', studentId: 'ST-3' }];
const run = (period, extra = {}) => { const range = resolvePeriod({ period, today: TODAY, sessions, ...extra }, validDate); return compute({ students, charges, payments, sessions, promotions, enrollments, today: TODAY, range, curSessionId: 'SS-B', ...extra, ...(extra.className ? { className: extra.className } : {}) }); };
test('periods: daily, weekly, monthly, quarterly, half-yearly, yearly, session and custom resolve to real date ranges', () => {
  const r = (period, e) => resolvePeriod({ period, today: TODAY, sessions, ...e }, validDate); const pr = (x) => x.from + '..' + x.to;
  assert.equal(pr(r('daily')), '2026-12-11..2026-12-11'); assert.equal(pr(r('weekly')), '2026-12-05..2026-12-11'); assert.equal(pr(r('monthly')), '2026-12-01..2026-12-11'); assert.equal(pr(r('monthly', { month: '2026-10' })), '2026-10-01..2026-10-31'); assert.equal(pr(r('quarterly')), '2026-10-01..2026-12-11');
  assert.equal(pr(r('halfyearly')), '2026-07-01..2026-12-11'); assert.equal(pr(r('yearly')), '2026-01-01..2026-12-11'); assert.equal(pr(r('session', { sessionId: 'SS-OLD' })), '2025-01-01..2025-12-31'); assert.equal(pr(r('custom', { from: '2026-03-01', to: '2026-03-31' })), '2026-03-01..2026-03-31');
  assert.ok(r('custom', { from: '2026-03-31', to: '2026-03-01' }).error); assert.ok(r('custom', { from: '2020-01-01', to: '2026-03-01' }).error); assert.ok(resolvePeriod({ period: 'session', today: TODAY, sessions: [], sessionId: '' }, validDate).error);
});
test('085 status: each student is counted once, by the state on the last day of the period', () => {
  const a = run('monthly').status; assert.deepEqual(a.distribution, { active: 3, discontinued: 2, graduated: 1, paused: 1 }); assert.equal(a.total, 7); assert.equal(statusOn(students[2], '2026-12-04'), 'active'); assert.equal(statusOn(students[4], '2026-11-19'), 'active'); assert.equal(statusOn(students[1], '2026-11-30'), 'notyet');
  assert.equal(run('daily', { className: 'Class 6' }).status.total, 2);
});
test('086 growth: admissions by joining date, leavers by exit date, net change by month', () => {
  const g = run('monthly').growth; assert.equal(g.admitted, 1); const dec = g.months.find((m) => m.month === '2026-12'); assert.deepEqual([dec.admitted, dec.left, dec.graduated, dec.net], [1, 1, 1, -1]);
  assert.equal(g.activeAtEnd - g.activeAtStart, g.change);
});
test('087 retention: denominator is who was active before the period; new joiners and graduates are not dropouts', () => {
  const r = run('monthly').retention; assert.equal(r.opening, 4); // ST-1, ST-3, ST-4, ST-7 were active on 30 Nov (ST-5 paused, ST-6 left in June, ST-2 not yet joined)
  assert.deepEqual([r.dropped, r.graduated, r.retained], [1, 1, 2]); assert.equal(r.dropoutPercent, 25); assert.equal(r.retentionPercent, 75); assert.match(r.note, /Out of the 4 students/);
  assert.equal(run('daily', { className: 'Class 6' }).retention.opening, 0); assert.equal(run('daily', { className: 'Class 6' }).retention.retentionPercent, null);
});
test('088 sessions: current charges, historical receivables, discounts, collected and outstanding are kept apart', () => {
  const s = run('yearly').sessions; const y26 = s.rows.find((x) => x.name === '2026'); assert.deepEqual([y26.current, y26.historical, y26.collected, y26.outstanding], [240000, 0, 110000, 130000]); const y25 = s.rows.find((x) => x.name === '2025'); assert.deepEqual([y25.current, y25.historical, y25.outstanding], [60000, 100000, 150000]);
  assert.equal(y26.collectionPercent, 45.8); assert.equal(s.advanceCreditsPaise, 5000);
});
test('089 older dues: what is owed from before the current session, what came back in the period, aging, biggest dues', () => {
  const r = run('monthly').recovery; assert.equal(r.sinceCycle, '2027-01'); assert.equal(r.owedNowPaise, 130000 + 50000 + 100000 + 0); assert.equal(r.recoveredPaise, 80000 + 10000 + 30000); assert.equal(r.recoveryPercent, 30); assert.equal(r.students, 2); assert.equal(r.top[0].studentId, 'ST-1');
  assert.equal(r.aging.reduce((a, x) => a + x.paise, 0), r.owedNowPaise); assert.ok(r.aging.find((x) => x.name === 'Over 180 days').paise >= 100000);
});
test('090 promotion progress: decided vs still to decide for the current session; reversed decisions do not count', () => {
  const p = run('yearly').promotion; assert.deepEqual([p.from, p.to, p.total, p.decided, p.pending, p.progressPercent], ['2026', '2027', 3, 1, 2, 33.3]); assert.deepEqual(p.kinds, { promote: 1 });
});
test('091 expected vs actual: money received is split into this period, older dues, later fees and advance; reversed payments are ignored', () => {
  const c = run('monthly').collections; assert.equal(c.expectedPaise, 160000); assert.equal(c.collectedOfExpectedPaise, 80000); assert.equal(c.collectionPercent, 50); assert.equal(c.receivedPaise, 145000); assert.deepEqual(c.split, { thisPeriod: 80000, older: 40000, ahead: 20000, advance: 5000 }); assert.deepEqual(c.methods, { cash: 140000, upi: 5000 }); assert.equal(c.payments, 2);
  assert.equal(c.months[c.months.length - 1].month, '2026-12'); assert.equal(c.months[c.months.length - 1].receivedPaise, 145000);
});
test('filters by class change every section together', () => {
  const r = run('monthly', { className: 'Class 6' }); assert.equal(r.meta.students, 2); assert.equal(r.collections.expectedPaise, 0); assert.equal(r.recovery.owedNowPaise, 0);
});
