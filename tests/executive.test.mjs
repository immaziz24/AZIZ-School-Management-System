// Mark 5, batch C1 (SA-291 to SA-300): the executive view. Pure rules first, then checks on the server functions. Synthetic numbers only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const X = new Function(pure('executive rules') + '\nreturn { EX_KPIS, EX_WIDGETS, exTargetsClean, exLayoutClean, exScorecard, exPeriods, exProject, exSimulate, exProducts, exRecommend, exAnswer, exReportDue };')();

test('SA-292: targets keep only numbers in range, empty means no target, and a typing mistake is refused', () => {
  assert.deepEqual(X.exTargetsClean({ mrr: '50000', churnRatePct: 5, payingSchools: '' }), { ok: true, targets: { mrr: 50000, churnRatePct: 5 } });
  assert.equal(X.exTargetsClean({ mrr: 'abc' }).ok, false); assert.equal(X.exTargetsClean({ churnRatePct: 101 }).ok, false); assert.equal(X.exTargetsClean({ mrr: -1 }).ok, false);
  assert.deepEqual(X.exTargetsClean({ other: 5 }), { ok: true, targets: {} }); assert.deepEqual(X.exTargetsClean(null), { ok: true, targets: {} });
});
test('SA-291: the layout keeps known blocks once, in order, needs at least one, and the report setting is off, weekly or monthly', () => {
  assert.deepEqual(X.exLayoutClean({ widgets: ['periods', 'scorecard', 'periods', 'bad'], frequency: 'weekly' }), { ok: true, layout: { widgets: ['periods', 'scorecard'], frequency: 'weekly' } });
  assert.equal(X.exLayoutClean({ widgets: [] }).ok, false); assert.equal(X.exLayoutClean({ widgets: ['scorecard'], frequency: 'daily' }).ok, false);
  assert.equal(X.exLayoutClean({ widgets: ['scorecard'] }).layout.frequency, 'off');
});
test('SA-300: the scorecard marks on track, close, behind and no target, and lower-is-better measures work the other way', () => {
  const v = { mrr: 100, payingSchools: 5, collectedThisMonth: 50, trialRatePct: 40, churnRatePct: 8, receivable: 0 };
  const s = Object.fromEntries(X.exScorecard(v, { mrr: 100, payingSchools: 5.5, collectedThisMonth: 100, churnRatePct: 5, receivable: 10 }).map((r) => [r.id, r]));
  assert.equal(s.mrr.status, 'on-track'); assert.equal(s.payingSchools.status, 'near'); assert.equal(s.collectedThisMonth.status, 'behind'); assert.equal(s.trialRatePct.status, 'no-target');
  assert.equal(s.churnRatePct.status, 'behind'); assert.equal(s.receivable.status, 'on-track'); assert.equal(s.mrr.pctOfTarget, 100); assert.equal(s.trialRatePct.target, null);
});
test('SA-294: this month against last month and three months against three, with new (null) when the earlier figure is zero', () => {
  const months = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'].map((m, i) => ({ month: m, collected: [100, 100, 100, 200, 200, 300][i], newSubscriptions: i % 2 }));
  const p = X.exPeriods(months, { '2026-12': 100, '2026-11': 50 });
  assert.equal(p.thisMonth.net, 200); assert.deepEqual(p.changes, { collectedPct: 50, expensesPct: 100, newSubscriptions: 1 });
  assert.deepEqual(p.threeMonths, { recent: 700, before: 300, changePct: 133.3 });
  const z = X.exPeriods([{ month: 'a', collected: 5, newSubscriptions: 0 }, { month: 'b', collected: 0, newSubscriptions: 0 }], {}); assert.equal(z.changes.collectedPct, -100); assert.equal(z.threeMonths, null);
  assert.equal(X.exPeriods([{ month: 'a', collected: 0, newSubscriptions: 0 }, { month: 'b', collected: 5, newSubscriptions: 0 }], {}).changes.collectedPct, null);
  assert.equal(X.exPeriods([], {}).changes, null);
});
test('SA-297: the projection is a straight line, never below zero, and says so when there is too little to draw', () => {
  const r = X.exProject([100, 200, 300], 3); assert.deepEqual(r.points, [400, 500, 600]); assert.equal(r.ok, true); assert.equal(r.slope, 100);
  assert.deepEqual(X.exProject([300, 200, 100], 3).points, [0, 0, 0]);
  assert.equal(X.exProject([0, 0, 0, 0], 3).ok, false); assert.equal(X.exProject([5, 5], 3).ok, false); assert.equal(X.exProject([1, 2, 3, 4], 99).points.length, 12);
});
test('SA-296: the growth simulator needs every number in range and walks month by month', () => {
  const r = X.exSimulate({ mrr: 1000, payingSchools: 10, newPerMonth: 2, churnPct: 10, priceChangePct: 0, months: 2 });
  assert.equal(r.ok, true); assert.deepEqual(r.points, [{ month: 1, schools: 11, mrr: 1100 }, { month: 2, schools: 11.9, mrr: 1190 }]); assert.equal(r.change, 190);
  assert.equal(X.exSimulate({ mrr: 1000, payingSchools: 10, newPerMonth: 0, churnPct: 0, priceChangePct: 10, months: 1 }).endMrr, 1100);
  for (const bad of [{ churnPct: 101 }, { months: 0 }, { months: 37 }, { months: 1.5 }, { newPerMonth: -1 }, { priceChangePct: -91 }, { payingSchools: 2.5 }, { mrr: '' }]) assert.equal(X.exSimulate({ mrr: 1000, payingSchools: 10, newPerMonth: 1, churnPct: 1, priceChangePct: 0, months: 3, ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(X.exSimulate({ mrr: 0, payingSchools: 0, newPerMonth: 1, churnPct: 0, priceChangePct: 0, months: 1 }).endMrr, 0);
});
test('SA-293: three kinds of account side by side, with no money shown for tuition and coaching', () => {
  const p = X.exProducts({ payingSchools: 3, mrr: 3000, trial: { inTrial: 2 }, freeAccounts: { tuition: 4, coaching: 1 } });
  assert.deepEqual(p.map((x) => [x.kind, x.accounts, x.mrr]), [['School', 5, 3000], ['Tuition teacher', 4, null], ['Coaching centre', 1, null]]);
});
test('SA-299: the recommendations come from plain rules and say nothing needs attention when that is true', () => {
  const sc = X.exScorecard({ mrr: 100 }, { mrr: 500 });
  const r = X.exRecommend({ receivable: 800, mrr: 1000, churnRatePct: 9, payingSchools: 3 }, sc, { trial: { inTrial: 2 }, freeAccounts: { tuition: 0, coaching: 0 } });
  assert.ok(r.some((x) => x.level === 'act' && /800/.test(x.text))); assert.ok(r.some((x) => /Churn is 9%/.test(x.text))); assert.ok(r.some((x) => /2 school/.test(x.text))); assert.ok(r.some((x) => /target of 500/.test(x.text)));
  assert.deepEqual(X.exRecommend({}, [], {}), [{ level: 'ok', text: 'Nothing needs attention right now.' }]);
  assert.ok(X.exRecommend({ payingSchools: 0 }, [], { freeAccounts: { tuition: 2, coaching: 0 } }).some((x) => /No school pays yet/.test(x.text)));
});
test('SA-298: the question box matches keywords, answers with the figures, and says plainly what it cannot answer', () => {
  const d = { kpis: { mrr: 5000, payingSchools: 2, collectedThisMonth: 700, trialRatePct: 40, churnRatePct: 3, receivable: 900 }, trialsNow: 1, expensesThisMonth: 200, tuition: 4, coaching: 1 };
  assert.match(X.exAnswer('What is my MRR?', d).text, /Rs 5000.*2 paying/); assert.match(X.exAnswer('annual revenue', d).text, /Rs 60000/); assert.match(X.exAnswer('how much is overdue', d).text, /Rs 900/);
  assert.match(X.exAnswer('profit', d).text, /Rs 500/); assert.match(X.exAnswer('how many tuition', d).text, /4 tuition/); assert.match(X.exAnswer('churn?', d).text, /3%/);
  const no = X.exAnswer('who will win the match', d); assert.equal(no.ok, false); assert.match(no.text, /can only answer/); assert.equal(X.exAnswer('', d).ok, false);
  assert.equal(X.exAnswer('x'.repeat(5000) + ' mrr', d).ok, false, 'a very long question is cut, not searched in full');
});
test('SA-295: a weekly report is due on Monday and a monthly one on the 1st, India time, and never when off', () => {
  const mon = Date.parse('2026-12-07T01:00:00Z'); const tue = Date.parse('2026-12-08T01:00:00Z'); const first = Date.parse('2026-12-01T01:00:00Z'); const lateSun = Date.parse('2026-12-06T19:00:00Z');
  assert.equal(X.exReportDue('weekly', mon), true); assert.equal(X.exReportDue('weekly', tue), false); assert.equal(X.exReportDue('weekly', lateSun), true, '19:00 UTC on Sunday is already Monday in India');
  assert.equal(X.exReportDue('monthly', first), true); assert.equal(X.exReportDue('monthly', tue), false); assert.equal(X.exReportDue('off', mon), false);
});
test('the server functions: owner only, cleaned input, audited, no sensitive-pass requirement, and the report job is scheduled and prunes', () => {
  for (const f of ['adminExecutive', 'adminExecutiveSet', 'adminExecutiveSimulate', 'adminExecutiveAsk']) {
    const body = src.slice(src.indexOf('exports.' + f + ' = onCall'), src.indexOf('exports.' + f + ' = onCall') + 1200); assert.match(body, /await requirePlatformAdmin\(request\)/, f);
  }
  const set = src.slice(src.indexOf('exports.adminExecutiveSet'), src.indexOf('exports.adminExecutiveSimulate'));
  assert.match(set, /exTargetsClean\(d\.targets\)/); assert.match(set, /exLayoutClean\(d\.layout\)/); assert.equal((set.match(/await adminAudit\(/g) || []).length, 3); assert.doesNotMatch(set, /reason: /);
  const job = src.slice(src.indexOf('exports.execReportRun'));
  assert.match(job, /onSchedule\(\{ schedule: '10 6 \* \* \*', timeZone: 'Asia\/Kolkata'/); assert.match(job, /exReportDue\(freq, nowMs\)/); assert.match(job, /offset\(24\)/); assert.match(job, /-auto/);
  assert.doesNotMatch(pure('executive rules'), /\bdb\.|require\(|fetch\(/);
});
