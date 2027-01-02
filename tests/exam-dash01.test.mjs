// Exam Hub student dashboard (Dashboard Guide v1.0). The number rules of Mark 04 on synthetic fixtures, and static checks of the page.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/exam-stats.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const BP = 'wb-anm-gnm-2027-v1'; const E = 'wb-anm-gnm'; const D = 86400000;
const NOW = Date.parse('2026-12-31T06:00:00Z'); // 11:30 in India
const a = (o) => ({ uid: 'u1', examId: E, blueprintId: BP, status: 'submitted', mode: 'fullMock', score: 80, maxScore: 115, attempted: 90, fullyCorrect: 70, submittedAtMs: NOW - D, ...o });

test('full mock cards: submitted full mocks on the active blueprint only; void, retries, other modes and other blueprints are left out', () => {
  const list = [a({ score: 90 }), a({ score: 70 }), a({ status: 'void', score: 115 }), a({ retryOf: 'x', score: 112 }), a({ mode: 'daily', score: 5 }), a({ blueprintId: 'old', score: 10 }), a({ status: 'in_progress' })];
  const c = S.fullMockCards(list, E); assert.equal(c.testsAttempted, 2); assert.equal(c.averageScore, 80); assert.equal(c.bestScore, 90); assert.equal(c.maxScore, 115);
  assert.deepEqual(S.fullMockCards([], E), { testsAttempted: 0, averageScore: null, bestScore: null, maxScore: 115 }, 'no data: dashes, never zeros for scores');
});

test('accuracy = fully correct ÷ attempted (partials attempted, blanks out); a dash with nothing attempted', () => {
  assert.equal(S.accuracy([a({ attempted: 80, fullyCorrect: 60 }), a({ mode: 'daily', attempted: 20, fullyCorrect: 20 })], E).value, 0.8);
  assert.equal(S.accuracy([], E).value, null); assert.equal(S.accuracy([a({ attempted: 0, fullyCorrect: 0 })], E).value, null);
});

test('subject accuracy lists the six subjects in order with their sample size', () => {
  const s = S.subjectAccuracy([a({ subjects: { lifeScience: { attempted: 40, fullyCorrect: 30 } } })], E);
  assert.deepEqual(s.map((x) => x.name), ['Life Science', 'Physical Science', 'Basic English', 'Mathematics', 'General Knowledge', 'Logical Reasoning']);
  assert.equal(s[0].value, 0.75); assert.equal(s[0].attempted, 40); assert.equal(s[1].value, null);
});

test('streak counts distinct consecutive study days in Asia/Kolkata', () => {
  const ist = (d, hm) => Date.parse(d + 'T' + hm + ':00+05:30');
  const days = [ist('2026-12-31', '00:30'), ist('2026-12-30', '23:50'), ist('2026-12-30', '08:00'), ist('2026-12-29', '19:00'), ist('2026-12-27', '10:00')];
  assert.equal(S.streak(days.map((t) => a({ submittedAtMs: t })), NOW), 3, '29, 30 and 31 Dec in India (00:30 IST on the 31st is still the 30th in UTC)');
  assert.equal(S.streak([a({ submittedAtMs: ist('2026-12-30', '20:00') })], NOW), 1, 'yesterday keeps the streak alive until today ends');
  assert.equal(S.streak([a({ submittedAtMs: ist('2026-12-28', '20:00') })], NOW), 0);
  assert.equal(S.streak([a({ status: 'void', submittedAtMs: ist('2026-12-31', '09:00') })], NOW), 0);
});

test('score trend: last 3, 5 or 8 comparable tests, oldest first, real values including negatives', () => {
  const list = [-3.5, 10, 20, 30, 40, 50, 60, 70, 80, 90].map((s, i) => a({ id: 'm' + i, score: s, submittedAtMs: NOW - (10 - i) * D }));
  assert.deepEqual(S.scoreTrend(list, E, 3).map((x) => x.score), [70, 80, 90]);
  assert.equal(S.scoreTrend(list, E, 8).length, 8); assert.equal(S.scoreTrend(list, E, 99).length, 8);
  assert.equal(S.scoreTrend(list.slice(0, 1), E, 5)[0].score, -3.5); assert.deepEqual(S.scoreTrend([], E, 5), []);
});

test('recent activity hides a score until a pending live result is released; an open attempt is offered as Resume', () => {
  const r = S.recent([a({ id: 'l', mode: 'live', resultReleaseAtMs: NOW + 3600000, submittedAtMs: NOW - 60000 }), a({ id: 'd', mode: 'daily', score: 4 })], E, NOW);
  assert.equal(r[0].id, 'l'); assert.equal(r[0].score, null); assert.equal(r[0].pendingUntilMs, NOW + 3600000); assert.equal(r[1].score, 4);
  assert.deepEqual(S.activeAttempt([a({ id: 'o', status: 'in_progress', startedAtMs: NOW - 600000, deadlineAtMs: NOW + 600000 })], E, NOW), { id: 'o', mode: 'fullMock', title: '', deadlineAtMs: NOW + 600000, paused: false, remainingMs: null, pausesUsed: 0, expired: false, route: '#/mocks/full' });
  const pz = S.activeAttempt([a({ id: 'p', status: 'in_progress', startedAtMs: NOW - 600000, deadlineAtMs: NOW - 1000, pausedAtMs: NOW - 5000, remainingMs: 120000, pauseCount: 2 })], E, NOW);
  assert.equal(pz.paused, true); assert.equal(pz.expired, false, 'a paused test is never expired'); assert.equal(pz.remainingMs, 120000); assert.equal(pz.pausesUsed, 2);
  assert.equal(S.activeAttempt([a({ status: 'in_progress', deadlineAtMs: NOW - 1 })], E, NOW).expired, true, 'an expired test goes to the result flow');
});

test('the page: 21 destinations with stable routes, light theme only on /exam-hub, no answer keys or sample scores in the client', () => {
  const m = read('public/exam-app.mjs'); const html = read('public/exam-app.html');
  const dests = ['Dashboard', 'My Examinations', 'Full Mock Tests', 'Subject-wise Tests', 'Chapter-wise Tests', 'Previous Year Papers', 'Daily Challenge', 'Live Examinations', 'Custom Test Builder',
    'My Results', 'Performance', 'Leaderboard', 'Wrong Answer Notebook', 'Bookmarks', 'Revision Centre', 'Study Materials', 'Syllabus Tracker', 'Subscription & Payments', 'Notifications', 'Profile & Settings', 'Help & Support'];
  for (const d of dests) assert.ok(m.includes("'" + d + "'"), d);
  for (const c of ['#F6F8FA', '#FFFFFF', '#087E71', '#E4F8F1', '#18283A', '#E6AA3B', '#E5EAF0']) assert.ok(html.includes(c), c);
  assert.match(html, /--rail:232px;--head:74px/); assert.match(html, /@media\(max-width:1040px\)/); assert.match(html, /@media\(max-width:820px\)/); assert.match(html, /@media\(max-width:590px\)/);
  assert.match(html, /family=Manrope/); assert.equal((m.match(/বাংলা/g) || []).length, 4, 'Bengali appears only as the language choice on the question screen, the answer sheet and the previous year paper download (owner: the learner chooses), plus the "As printed" label on scanned previous-year papers'); assert.match(html, /<meta name="robots" content="noindex,nofollow">/);
  assert.doesNotMatch(m, /correctOption|answerKey|isCorrect|solution\s*:/i, 'no answers in the client');
  assert.doesNotMatch(m, /78\.50|#158|Riya|112\/115/, 'no sample scores or identity from the design image');
  assert.match(m, /if \(!S\.user \|\| S\.user\.uid !== uid\) return;/, 'a reply for an older login is dropped');
  assert.match(m, /async function doSignOut\(\) \{[\s\S]{0,700}S = fresh\(\); draw\(\); forgetWorkspace\(\); await signOut\(auth\)/); assert.match(m, /for \(const st of \['ops', 'papers', 'scans'\]\) await IDB\.clear\(st, uid \+ '\|'\)/, 'Mark 08 W065 + Mark 09: sign-out clears answers, papers and printed-question pictures from this device'); assert.match(m, /role="presentation" aria-hidden="true"/, 'the illustration is decorative');
  assert.match(m, /'Practice sets coming soon'/); assert.doesNotMatch(read('public/site/site.css'), /#087E71/, 'the public website theme is untouched');
});

test('routes: /exam-hub is served, kept out of search, and the registration done page leads there', () => {
  const ht = read('.htaccess'); assert.match(ht, /RewriteRule \^exam-hub\/\?\$ public\/exam-app\.html \[L\]/); assert.match(ht, /exam-app\\\.mjs\|/);
  assert.match(read('public/robots.txt'), /Disallow: \/exam-hub/); assert.match(read('public/exam-register.mjs'), /href: '\/exam-hub' \}, 'Open my Exam Hub dashboard'/);
  assert.match(read('public/exam-app.html'), /\/exam-app\.mjs\?v=eh-24/);
});

test('after sign-in the header "Open dashboard" leads an exam aspirant to /exam-hub (same login, no second sign-in)', async () => {
  const L = await import('../public/session-logic.mjs');
  assert.ok(L.PORTALS.includes('/exam-hub')); assert.equal(L.workspaceTarget({ p: '/exam-hub', h: '#/profile/settings', at: Date.now() }), '/exam-hub#/profile/settings');
  assert.match(read('public/exam-app.mjs'), /confirmWorkspace\(uid, '\/exam-hub'\)/); assert.match(read('public/exam-app.mjs'), /forgetWorkspace\(\); await signOut/);
  for (const f of ['public/auth-bridge.mjs', 'public/session-core.mjs']) assert.match(read(f), /session-logic\.mjs\?v=ws4/, f);
});

test('the Exam Hub sign-in page lets in Exam Hub logins only: any other login is signed straight out with "Incorrect email or password."', () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /if \(!me \|\| !me\.profile\) \{ S\.siErr = 'Incorrect email or password\.'; await signOut\(auth\)\.catch\(\(\) => \{\}\); checking = false;/);
  assert.match(m, /if \(checking\) return; \/\/ the sign-in form decides first/, 'no dashboard or "Open my dashboard" screen opens meanwhile');
});
