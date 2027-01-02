// Website & Database Volume 01, Mark 04 (W025-W032): student dashboard navigation, statistics and personalisation. Synthetic fixtures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/exam-stats.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const BP = 'wb-anm-gnm-2027-v1'; const E = 'wb-anm-gnm'; const D = 86400000; const NOW = Date.parse('2026-12-31T06:00:00Z');
const a = (o) => ({ uid: 'u1', examId: E, blueprintId: BP, status: 'submitted', mode: 'fullMock', score: 80, maxScore: 115, attempted: 90, fullyCorrect: 70, partial: 0, submittedAtMs: NOW - D, ...o });

test('W031 + owner 2 Jan 2027: tests attempted counts every first attempt; averages compare full mocks with the same maximum; partials apart; reattempts kept apart', () => {
  const list = [a({ score: 90 }), a({ score: 70 }), a({ mode: 'daily', score: 4, attempted: 5, fullyCorrect: 4 }), a({ retryOf: 'x', score: 110, attempted: 100, fullyCorrect: 95, partial: 3 }), a({ blueprintId: 'old', score: 10 }), a({ status: 'void' }), a({ status: 'in_progress' })];
  const n = S.dashboardNumbers(list, E, NOW, 8, {});
  assert.equal(n.testsAttempted, 4, 'two mocks, a daily and an old-pattern paper; the reattempt is not a new test'); assert.equal(n.fullMocks, 2);
  assert.equal(n.averageScore, 80); assert.equal(n.bestScore, 90, 'the retry and the old pattern are not compared');
  assert.equal(n.answersAttempted, 90 + 90 + 5 + 90, 'a reattempt of a remembered paper does not count'); assert.equal(n.partialAnswers, 0); assert.equal(n.accuracy, (70 + 70 + 4 + 70) / n.answersAttempted);
});

test('W032 + acceptance: a new learner sees no made-up numbers; the next topic comes from real accuracy, then the syllabus', () => {
  const n = S.dashboardNumbers([], E, NOW, 8, {});
  assert.equal(n.testsAttempted, 0); assert.equal(n.averageScore, null); assert.equal(n.bestScore, null); assert.equal(n.accuracy, null); assert.equal(n.streakDays, 0); assert.equal(n.active, null);
  assert.deepEqual(n.nextTopic, { key: 'lifeScience', name: 'Life Science', why: 'Next subject not yet ticked in your Syllabus Tracker' });
  assert.equal(S.nextTopic([], E, Object.fromEntries(S.SUBJECTS.map(([k]) => [k, true]))), null, 'everything ticked and no tests: a dash');
  const t = S.nextTopic([a({ subjects: { lifeScience: { attempted: 40, fullyCorrect: 36 }, mathematics: { attempted: 20, fullyCorrect: 8 }, basicEnglish: { attempted: 5, fullyCorrect: 0 } } })], E, {});
  assert.equal(t.key, 'mathematics', 'lowest accuracy with at least 10 answers'); assert.match(t.why, /40% of 20 answers/);
});

test('W032: the live window is the next published live paper, one running now first; none → nothing', () => {
  const H = 3600000;
  assert.equal(S.liveWindow([], NOW), null); assert.equal(S.liveWindow([{ mode: 'live', startAtMs: NOW - 3 * H, endAtMs: NOW - H }], NOW), null, 'finished');
  const w = S.liveWindow([{ mode: 'live', title: 'Sunday live', startAtMs: NOW + 5 * H, endAtMs: NOW + 7 * H }, { mode: 'live', title: 'Running', startAtMs: NOW - H, endAtMs: NOW + H }], NOW);
  assert.equal(w.title, 'Running'); assert.equal(w.open, true);
});

test('acceptance: Resume opens the module of the running attempt; switching exams changes exam cards and keeps every record', () => {
  for (const [mode, route] of [['fullMock', '#/mocks/full'], ['daily', '#/daily'], ['chapter', '#/subjects/chapter'], ['previousYear', '#/mocks/previous'], ['live', '#/mocks/live']])
    assert.equal(S.activeAttempt([a({ mode, status: 'in_progress', startedAtMs: NOW - 60000, deadlineAtMs: NOW + 60000 })], E, NOW).route, route, mode);
  const list = [a({ score: 90 }), a({ examId: 'other', blueprintId: 'x', score: 40, attempted: 10, fullyCorrect: 2 })];
  const one = S.dashboardNumbers(list, E, NOW, 8, {}); const two = S.dashboardNumbers(list, 'other', NOW, 8, {});
  assert.equal(one.testsAttempted, 1); assert.equal(two.testsAttempted, 1); assert.equal(one.accuracy, 70 / 90); assert.equal(two.accuracy, 0.2);
  assert.equal(S.dashboardNumbers(list, E, NOW, 8, {}).bestScore, 90, 'switching back finds the same history'); assert.equal(list.length, 2);
});

test('W025-W030: the sidebar lists the 21 destinations by name in order; phones get Home, Tests, Results, Revision and More', () => {
  const m = read('public/exam-app.mjs'); const html = read('public/exam-app.html');
  const names = ['Dashboard', 'My Examinations', 'Full Mock Tests', 'Subject-wise Tests', 'Chapter-wise Tests', 'Previous Year Papers', 'Daily Practice', 'Live Examinations', 'Custom Test Builder',
    'My Results', 'Performance Analysis', 'Rank & Leaderboard', 'Wrong Answer Notebook', 'Bookmarked Questions', 'Revision Centre', 'Study Materials', 'Syllabus Tracker', 'Subscription & Payments', 'Notifications', 'Profile & Settings', 'Help & Support'];
  const nav = m.slice(m.indexOf('export const NAV'), m.indexOf('const navHref'));
  const found = [...nav.matchAll(/\['([^']+)', '([a-z]+)', '([a-z]*)', '[a-z]+'\]/g)].map((x) => x[1]); assert.deepEqual(found, names);
  for (const [, , v] of [...nav.matchAll(/\['([^']+)', '([a-z]+)', '([a-z]*)', '[a-z]+'\]/g)]) assert.ok(m.includes(v + ": {"), 'route ' + v + ' exists');
  assert.match(m, /const BOTTOM = \[\['Home', '#\/dashboard'[\s\S]*\['Tests', '#\/mocks\/full'[\s\S]*\['Results', '#\/results'[\s\S]*\['Revision', '#\/revision\/wrong'/); assert.match(m, /h\('small', \{\}, 'More'\)/);
  assert.match(html, /@media\(max-width:760px\)\{\n  \.bottombar\{display:grid;grid-template-columns:repeat\(5,1fr\)/); assert.match(html, /\.burger\{display:none!important\}/);
  assert.match(m, /h\('div', \{ class: 'drawer-exam' \}, examSelect\('exam-drawer'\)\)/, 'the exam choice is inside the More menu too');
  assert.match(m, /'Next for you'/); assert.match(m, /'Recommended topic: '/); assert.match(m, /'Live examination: '/); assert.match(m, /'Alert settings'/);
  assert.match(m, /href: d\.active\.id \? '#\/attempt\?id=' \+ encodeURIComponent\(d\.active\.id\) : d\.active\.route \|\| '#\/mocks\/full' \}, 'Resume test →'/, 'Resume opens the running test itself');
  assert.doesNotMatch(m, /78\.50|158\/4,250|2,400|128|\b86\b(?!\d)/, 'no illustrative numbers from the PDF');
});

test('live check 31 Dec 2026: ticking a syllabus subject updates its label and the count at once', () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /label\.textContent = 'Completed: ' \+ \(\(p\.syllabus \|\| \{\}\)\[s\.key\] \? 'yes' : 'not yet'\); count\.textContent = doneCount\(\) \+ ' of ' \+ d\.subjects\.length \+ ' subjects done';/);
  assert.match(m, /box\.disabled = true; label\.textContent = 'Saving…';/);
});

test('owner 31 Dec 2026: the recommended topic changes as soon as a tick is saved (no page refresh), with the server rule', async () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /p\.syllabus = \{ \.\.\.\(p\.syllabus \|\| \{\}\), \[s\.key\]: done \}; refreshNextTopic\(\);/);
  const body = m.slice(m.indexOf('function refreshNextTopic'), m.indexOf('async function load'));
  const S = { d: { profile: { syllabus: { lifeScience: true } }, subjects: require('../functions/exam-stats.js').SUBJECTS.map(([key, name]) => ({ key, name })), nextTopic: { key: 'lifeScience', name: 'Life Science', why: 'Next subject not yet ticked in your Syllabus Tracker' } } };
  const run = new Function('S', body + '; refreshNextTopic(); return S.d.nextTopic;');
  assert.equal(run(S).key, 'physicalScience');
  const srv = require('../functions/exam-stats.js').nextTopic([], 'wb-anm-gnm', { lifeScience: true }); assert.deepEqual(run(S), srv, 'same answer as the server');
  S.d.nextTopic = { key: 'mathematics', name: 'Mathematics', why: 'Lowest accuracy so far (40% of 20 answers)' }; assert.equal(run(S).key, 'mathematics', 'an accuracy-based topic is kept');
});
