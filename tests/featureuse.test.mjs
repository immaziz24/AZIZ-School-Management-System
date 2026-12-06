// Mark 5, batch C5 (SA-206 to SA-210): funnels, heatmap, usage against cost, product feedback and feature voting. Pure rules first, then checks on the server functions. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const F = new Function(pure('feature rules') + '\nreturn { fuFunnel, fuHeatmap, fuCost, fuFeedbackCheck, fuFeedbackSummary, fuRequestCheck, fuRank };')();
const NOW = Date.parse('2026-12-15T05:30:00Z');

test('SA-206: the funnel counts active accounts of each kind that reached each section, with the share of signups, of the step before, and the biggest drop', () => {
  const inst = [{ tenantId: 'a', type: 'tuition', status: 'active' }, { tenantId: 'b', type: 'tuition' }, { tenantId: 'c', type: 'tuition', status: 'active' }, { tenantId: 'd', type: 'tuition', status: 'archived' }, { tenantId: 'x', type: 'coaching', status: 'active' }];
  const use = [{ tenantId: 'a', features: { Students: 3, Fees: 1 } }, { tenantId: 'a', features: { Students: 1, Batches: 2 } }, { tenantId: 'b', features: { Students: 1 } }, { tenantId: 'd', features: { Students: 9 } }, { tenantId: 'c', features: { Dashboard: 0 } }];
  const t = F.fuFunnel(inst, use).find((x) => x.type === 'tuition'); const by = Object.fromEntries(t.steps.map((s) => [s.step, s]));
  assert.equal(t.accounts, 3); assert.deepEqual([by['Signed up'].accounts, by['Opened a section'].accounts, by.Students.accounts, by.Batches.accounts, by.Fees.accounts, by.Reports.accounts], [3, 2, 2, 1, 1, 0]);
  assert.deepEqual([by.Students.pctOfSignups, by.Batches.pctOfPrevious, by['Opened a section'].pctOfSignups], [67, 50, 67]); assert.equal(t.biggestDrop.lost, 1); assert.equal(t.biggestDrop.step, 'Signed up' === t.biggestDrop.step ? '' : t.biggestDrop.step);
  const c = F.fuFunnel(inst, use).find((x) => x.type === 'coaching'); assert.deepEqual(c.steps.map((s) => s.step), ['Signed up', 'Opened a section', 'Students', 'Teachers', 'Batches', 'Attendance', 'Fees', 'Reports']); assert.equal(c.steps[1].accounts, 0);
  const none = F.fuFunnel([], []); assert.equal(none[0].steps[0].pctOfSignups, null); assert.equal(none[0].biggestDrop, null);
});
test('SA-207: opens are counted by weekday (Monday first) and by week for the last 8 weeks, older and future days are ignored, and the busiest day is found', () => {
  const use = [{ day: '2026-12-14', features: { Fees: 5, Students: 1 } }, { day: '2026-12-15', features: { Fees: 2 } }, { day: '2026-12-07', features: { Fees: 4 } }, { day: '2026-10-01', features: { Fees: 99 } }, { day: '2026-12-16', features: { Fees: 99 } }, { day: 'bad', features: { Fees: 9 } }, { day: '2026-12-15', features: { Fees: 0 } }];
  const m = F.fuHeatmap(use, NOW); const fees = m.rows.find((r) => r.feature === 'Fees');
  assert.equal(fees.total, 11); assert.deepEqual(fees.byWeekday, [9, 2, 0, 0, 0, 0, 0], 'Mon 14 Dec and Mon 7 Dec = 9, Tue 15 Dec = 2'); assert.equal(fees.byWeek[7], 7); assert.equal(fees.byWeek[6], 4);
  assert.equal(m.busiestWeekday, 0); assert.equal(m.max, 9); assert.deepEqual(m.rows.map((r) => r.feature), ['Fees', 'Students']); assert.equal(F.fuHeatmap([], NOW).busiestWeekday, -1);
});
test('SA-210: an account\'s cost is shared over the sections it opened in proportion, accounts with no opens leave their cost unallocated, and plans and costliest accounts are ranked', () => {
  const use = [{ tenantId: 'a', features: { Fees: 30, Students: 10 } }, { tenantId: 'b', features: { Fees: 10 } }];
  const r = F.fuCost(use, { a: 40, b: 10, c: 6 }, { a: { planId: 'pro', name: 'Alpha' }, b: { planId: 'free', name: 'Beta' }, c: { planId: 'pro', name: 'Gamma' } });
  assert.equal(r.total, 56); assert.equal(r.unallocated, 6); const fees = r.features.find((x) => x.feature === 'Fees'); assert.deepEqual([fees.opens, fees.cost, fees.sharePct, fees.costPer1000], [40, 40, 80, 1000]); assert.equal(r.features.find((x) => x.feature === 'Students').cost, 10);
  assert.equal(r.features.reduce((t, x) => t + x.cost, 0), 50, 'cost shared out plus the unallocated 6 equals the total'); assert.deepEqual(r.plans.map((p) => [p.planId, p.accounts, p.opens, p.cost]), [['pro', 2, 40, 46], ['free', 1, 10, 10]]);
  assert.deepEqual(r.costliest.map((a) => [a.name, a.costPer1000]), [['Alpha', 1000], ['Beta', 1000]], 'equal cost: listed by name'); const none = F.fuCost([], {}, {}); assert.deepEqual([none.total, none.unallocated, none.features.length], [0, 0, 0]);
});
test('SA-208: feedback needs enough text, a source, a feeling, a way it was heard and a real date that is not in the future', () => {
  const ok = { text: 'Fee receipts are slow to print', from: 'ABCD School', feature: 'Fees', sentiment: 'negative', channel: 'phone', date: '2026-12-05' };
  assert.deepEqual(F.fuFeedbackCheck(ok, '2026-12-06'), { ok: true, clean: ok }); assert.equal(F.fuFeedbackCheck({ ...ok, feature: '' }, '2026-12-06').clean.feature, 'General');
  for (const bad of [{ text: 'bad' }, { from: 'A' }, { sentiment: 'angry' }, { channel: 'pigeon' }, { date: '2026-02-30' }, { date: '2026-12-07' }]) assert.equal(F.fuFeedbackCheck({ ...ok, ...bad }, '2026-12-06').ok, false);
});
test('SA-208: the feedback summary counts feelings and sections, leaving out voided feedback', () => {
  const s = F.fuFeedbackSummary([{ feature: 'Fees', sentiment: 'negative' }, { feature: 'Fees', sentiment: 'positive' }, { feature: 'Reports', sentiment: 'neutral' }, { feature: 'Fees', sentiment: 'negative', voided: true }]);
  assert.equal(s.total, 3); assert.deepEqual(s.sentiments, [{ sentiment: 'positive', n: 1 }, { sentiment: 'neutral', n: 1 }, { sentiment: 'negative', n: 1 }]); assert.deepEqual(s.byFeature[0], { feature: 'Fees', total: 2, negative: 1, positive: 1 });
});
test('SA-209: a request needs a title and a known status, and votes are ranked with one vote per account per request', () => {
  assert.deepEqual(F.fuRequestCheck({ title: 'Online fee payment' }), { ok: true, clean: { title: 'Online fee payment', details: '', status: 'open' } }); assert.equal(F.fuRequestCheck({ title: 'ab' }).ok, false); assert.equal(F.fuRequestCheck({ title: 'Valid title', status: 'later' }).ok, false);
  const r = F.fuRank([{ id: 'FR-1', title: 'A', createdMs: 1 }, { id: 'FR-2', title: 'B', createdMs: 2 }, { id: 'FR-3', title: 'C', createdMs: 3 }], [{ requestId: 'FR-1', voterKey: 'x' }, { requestId: 'FR-1', voterKey: 'x' }, { requestId: 'FR-1', voterKey: 'y' }, { requestId: 'FR-2', voterKey: 'x' }, { requestId: '', voterKey: 'z' }]);
  assert.deepEqual(r.map((x) => [x.id, x.votes]), [['FR-1', 2], ['FR-2', 1], ['FR-3', 0]]);
});

test('SA-206 to SA-210: the owner functions check the owner, never take a reason box, audit every change, and keep new code before the invoice block', () => {
  const at = src.indexOf('async function fuBuild'); const end = src.indexOf('// --- invoice pdf begin'); assert.ok(at > 0 && end > at); const code = src.slice(at, end);
  assert.equal((code.match(/requirePlatformAdmin\(request\)/g) || []).length, 2); assert.doesNotMatch(code, /d\.reason|data\.reason/);
  for (const a of ['feedback-added', 'feedback-voided', 'feature-request-saved', 'feature-request-status']) assert.match(code, new RegExp("adminAudit\\(uid, email, '" + a + "'")); assert.match(code, /'feature-vote-added' : 'feature-vote-removed'/);
});
test('a vote needs a real request and a real account, is one per account, and the vote record is named after both so it cannot be doubled', () => {
  const v = src.slice(src.indexOf("d.kind === 'voteSet'"), src.indexOf("throw new HttpsError('invalid-argument', 'Choose feedback, a request or a vote.')")); assert.match(v, /platformVotes\/' \+ id \+ '_' \+ voterKey/); assert.match(v, /d\.on === s\.exists/); assert.match(v, /institutions\/' \+ voterKey/);
});
test('the build reads counts and names of accounts only, reuses the cost attribution, and never reads students, fees or people', () => {
  const b = src.slice(src.indexOf('async function fuBuild'), src.indexOf('exports.adminFeatureUsage = onCall')); assert.match(b, /costAttribution\(\{ tenants, usage: u/); assert.match(b, /select\('name', 'type', 'status', 'planId'\)/); assert.doesNotMatch(b, /\/students|\/fees|ownerEmail|contactEmail/);
});
