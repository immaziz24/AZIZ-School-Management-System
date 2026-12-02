// Mark 2, batch B1 (SA-051 to SA-058, SA-228): the revenue rules and the callable, tested with synthetic schools only. No emulator needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const block = src.match(/\/\/ --- revenue rules begin[\s\S]*?\/\/ --- revenue rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const { revAggregate, revMonths, revBucket } = new Function(block + '\nreturn { revAggregate, revMonths, revBucket };')();
const NOW = Date.parse('2026-12-02T05:00:00Z'); // 2 Dec 2026, 10:30 IST

const inv = (o) => ({ amount: 0, amountPaid: 0, refunded: 0, status: 'due', dueOn: '', paidOn: '', ...o });
const sch = (id, billing, invoices = [], archived = false) => ({ id, name: id, archived, billing, invoices });
const world = () => [
  sch('A', { plan: 'basic', status: 'active', monthlyPrice: 1000, startedOn: '2026-12-01' }, [
    inv({ amount: 1000, amountPaid: 1000, status: 'paid', paidOn: '2026-12-02' }),
    inv({ amount: 1000, amountPaid: 1000, refunded: 100, status: 'paid', paidOn: '2026-10-15' }),
    inv({ amount: 1000, status: 'due', dueOn: '2026-12-20' })]),
  sch('B', { plan: 'trial', status: 'trial' }, [inv({ amount: 200, status: 'overdue', dueOn: '2026-09-01' })]),
  sch('C', { plan: 'basic', status: 'active', monthlyPrice: 500, startedOn: '2026-12-01' }, [inv({ amount: 500, amountPaid: 500, status: 'paid', paidOn: '2026-12-01' }), inv({ amount: 999, status: 'overdue', dueOn: '2026-01-01' })], true),
  sch('D', { plan: 'standard', status: 'cancelled', monthlyPrice: 700, startedOn: '2026-09-03' }, [inv({ amount: 700, amountPaid: 700, status: 'paid', paidOn: '2026-09-01' })]),
  sch('E', { plan: 'trial', status: 'cancelled' }),
  sch('F', { plan: 'basic', status: 'suspended', monthlyPrice: 400, startedOn: '2026-08-10' }, [inv({ amount: 400, amountPaid: 100, status: 'due', dueOn: '2026-11-20' })]),
  sch('G', null),
];
const institutions = [{ type: 'tuition', status: 'active' }, { type: 'tuition', status: 'suspended' }, { type: 'coaching', status: 'active' }, { type: 'coaching' }];
const R = () => revAggregate({ schools: world(), institutions, nowMs: NOW });

test('SA-051/052/057: MRR counts only live, active, paid schools; ARR is MRR x 12; average per paying school', () => {
  const r = R();
  assert.equal(r.mrr, 1000, 'the archived school (500), the suspended one (400) and trials do not count');
  assert.equal(r.arr, 12000); assert.equal(r.payingSchools, 1); assert.equal(r.arps, 1000);
});
test('SA-053: total revenue is money received minus refunds, archived schools included', () => {
  const r = R();
  assert.equal(r.totalRevenue, 1000 + 900 + 500 + 700 + 100, 'A 1900, C 500, D 700, F part-paid 100');
  assert.equal(r.refundedTotal, 100);
  assert.equal(r.collectedThisMonth, 1500, 'A 1000 and C 500 were settled this month');
});
test('SA-054: monthly collections and new subscriptions for the last six months', () => {
  const r = R();
  assert.deepEqual(r.months.map((m) => m.month), ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  assert.deepEqual(r.months.map((m) => m.collected), [0, 0, 700, 900, 0, 1500]);
  assert.deepEqual(r.months.map((m) => m.newSubscriptions), [0, 1, 1, 0, 0, 1], 'the archived school is not counted');
  assert.equal(r.newSubscriptionsSixMonths, 3);
});
test('SA-056: trial conversion = paid / (paid + still in trial + lost trials)', () => {
  const r = R();
  assert.deepEqual(r.trial, { converted: 2, inTrial: 1, lost: 1, ratePct: 50 });
});
test('SA-055: churn counts cancelled paid schools and the monthly revenue they took away', () => {
  const r = R();
  assert.deepEqual(r.churn, { churned: 1, lostMrr: 700, ratePct: 50 }, '1 churned out of 1 paying + 1 churned');
});
test('SA-058: revenue by plan, biggest first, archived schools left out', () => {
  const r = R();
  assert.deepEqual(r.byPlan.map((p) => [p.plan, p.schools, p.mrr, p.collected]), [['basic', 2, 1000, 2000], ['standard', 1, 0, 700], ['trial', 2, 0, 0]]);
});
test('SA-228: receivables are aged from the due date; fully paid, archived and zero-balance invoices are left out', () => {
  const r = R();
  assert.deepEqual(r.ageing.map((b) => [b.key, b.count, b.amount]), [['notDue', 1, 1000], ['d1', 1, 300], ['d31', 0, 0], ['d61', 0, 0], ['d90', 1, 200]]);
  assert.equal(r.receivable, 1500);
  const edges = [[0, 'notDue'], [-5, 'notDue'], [1, 'd1'], [30, 'd1'], [31, 'd31'], [60, 'd31'], [61, 'd61'], [90, 'd61'], [91, 'd90']];
  for (const [late, key] of edges) assert.equal(revBucket(late), key, late + ' days late');
});
test('free tuition and coaching accounts are counted beside the paying schools, not as revenue', () => {
  const r = R(); assert.deepEqual(r.freeAccounts, { tuition: 1, coaching: 2 }); assert.equal(r.mrr, 1000);
});
test('empty and messy data never give NaN, and the month list rolls over a year', () => {
  const e = revAggregate({ schools: [], institutions: [], nowMs: NOW });
  assert.equal(e.mrr, 0); assert.equal(e.arps, 0); assert.equal(e.trial.ratePct, 0); assert.equal(e.churn.ratePct, 0); assert.equal(e.receivable, 0);
  const m = revAggregate({ schools: [sch('X', { plan: 'basic', status: 'active', monthlyPrice: 'abc' }, [inv({ amount: 'x', amountPaid: null, dueOn: 'not-a-date', status: 'due' })])], nowMs: NOW });
  assert.equal(m.mrr, 0); assert.ok(Object.values(m).every((v) => v === null || typeof v !== 'number' || Number.isFinite(v)));
  assert.deepEqual(revMonths(Date.parse('2027-02-10T00:00:00Z'), 6), ['2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02']);
});
test('the callable asks for platform-administrator access first and reads every school from the database', () => {
  const i = src.indexOf('exports.adminRevenueAnalytics'); const body = src.slice(i, src.indexOf('// --- tenant 360 rules begin', i));
  assert.ok(body.indexOf('requirePlatformAdmin(request)') > 0 && body.indexOf('requirePlatformAdmin(request)') < body.indexOf('db.collection'), 'access check comes before any read');
  assert.ok(body.includes('revAggregate('));
});
