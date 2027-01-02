// Website & Database Volume 01, Mark 05 (W033-W042): the ten practice modes. Synthetic question bank only (no real content).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const M = require('../functions/exam-modes.js'); const { BLUEPRINTS, SUBJECTS } = require('../functions/exam-stats.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const E = 'wb-anm-gnm'; const NOW = Date.parse('2026-12-31T06:00:00Z'); const H = 3600000;
const item = (id, o) => ({ id, examId: E, subject: 'mathematics', chapter: 'Ratio', topic: 'Proportion', difficulty: 'easy', category: 'I', status: 'published', clearedFor: ['practice'], ...o });
const bank = () => { const out = []; let n = 0;
  for (const [s] of SUBJECTS) for (let i = 0; i < 20; i += 1) out.push(item('q' + (n += 1), { subject: s, chapter: 'Ch' + (i % 2), topic: 'T' + (i % 4), difficulty: ['easy', 'medium', 'hard'][i % 3], category: i % 5 === 0 ? 'II' : 'I' }));
  return out; };
const ctx = (o) => ({ examId: E, uid: 'u1', nowMs: NOW, items: bank(), papers: [], attempts: [], revisionItems: [], bookmarks: [], ...o });

test('acceptance: 20 distinct questions from a pool of 12 → an offer of 12 or a filter change; no filler, no repeats', () => {
  const items = Array.from({ length: 12 }, (_, i) => item('m' + i)).concat([item('m0'), item('x1', { status: 'draft' }), item('x2', { clearedFor: [] }), item('x3', { examId: 'other' })]);
  const r = M.select('subject', { subject: 'mathematics', count: 20 }, ctx({ items }));
  assert.equal(r.ok, false); assert.equal(r.code, 'shortfall'); assert.equal(r.available, 12, 'a duplicate, a draft, an uncleared and another exam\'s item are not counted'); assert.equal(r.offer, 12);
  assert.match(r.message, /Only 12 questions match\. Use 12 or change the filters\./);
  const ok = M.select('subject', { subject: 'mathematics', count: 12 }, ctx({ items }));
  assert.equal(ok.ok, true); assert.equal(ok.count, 12); assert.equal(new Set(ok.itemIds).size, 12, 'no accidental repeats'); assert.ok(ok.itemIds.every((id) => /^m\d+$/.test(id)), 'no filler from outside the pool');
  assert.equal(M.select('subject', { subject: 'mathematics', count: 5 }, ctx({ items: [] })).code, 'empty');
});

test('every mode records its mode and selection policy; practice is never ranked, live is', () => {
  const ids = (n, pre) => Array.from({ length: n }, (_, i) => pre + i);
  const tpl = (i) => { const q = i + 1; const sec = BLUEPRINTS[E].sections.find((x) => q >= x.from && q <= x.to); return { subject: sec.subject, category: sec.catII && q >= sec.catII[0] ? 'II' : 'I' }; };
  const its = bank().concat(ids(100, 'f').map((id, i) => item(id, tpl(i))), ids(10, 'p').map((id) => item(id, { clearedFor: ['previousYear'] })));
  const papers = [{ id: 'fm1', examId: E, mode: 'fullMock', status: 'published', blueprintId: BLUEPRINTS[E].id, itemIds: ids(100, 'f'), publishedAtMs: NOW - H, title: 'Mock 1' },
    { id: 'py1', examId: E, mode: 'previousYear', status: 'published', clearedForUse: true, year: 2024, shift: 'Morning', version: 'v1', itemIds: ids(10, 'p'), marking: { negative: 0 } },
    { id: 'lv1', examId: E, mode: 'live', status: 'published', itemIds: ids(30, 'f'), startAtMs: NOW - H, cutoffAtMs: NOW + H, endAtMs: NOW + 3 * H, resultReleaseAtMs: NOW + 5 * H, minutes: 30 }];
  const revisionItems = [{ uid: 'u1', examId: E, itemId: 'q1', reason: 'wrong' }, { uid: 'u1', examId: E, itemId: 'q2', reason: 'partial' }, { uid: 'u1', examId: E, itemId: 'q3', reason: 'wrong', mastered: true }];
  const c = ctx({ items: its, papers, revisionItems, bookmarks: [{ uid: 'u1', examId: E, itemId: 'q4' }] });
  const inputs = { fullMock: {}, subject: { subject: 'lifeScience', count: 10 }, chapter: { subject: 'mathematics', chapter: 'Ch0', count: 5 }, topic: { subject: 'basicEnglish', topic: 'T1', difficulty: 'medium', count: 1 },
    previousYear: { paperVersionId: 'py1' }, daily: {}, live: { eventId: 'lv1' }, custom: { subjects: ['mathematics', 'generalKnowledge'], difficulty: ['hard'], count: 6, minutes: 15 }, weakness: { count: 12 }, revision: {} };
  for (const m of M.MODES) {
    const r = M.select(m, inputs[m], c); assert.equal(r.ok, true, m + ': ' + r.message);
    assert.equal(r.policy.mode, m); assert.equal(r.ranked, m === 'live', m + ' ranked?'); assert.equal(new Set(r.itemIds).size, r.itemIds.length, m + ' repeats');
    assert.equal(r.policy.served, r.count);
  }
  const fm = M.select('fullMock', {}, c); assert.equal(fm.count, 100); assert.equal(fm.minutes, 90); assert.equal(fm.maxScore, 115); assert.deepEqual(fm.itemIds, ids(100, 'f'), 'W033 the published order');
  assert.deepEqual(M.select('fullMock', {}, c).itemIds, fm.itemIds, 'comparable attempts get the same order');
  const py = M.select('previousYear', { paperVersionId: 'py1' }, c); assert.equal(py.policy.order, 'historical'); assert.equal(py.policy.year, 2024); assert.equal(py.policy.shift, 'Morning'); assert.deepEqual(py.policy.marking, { negative: 0 });
  const ch = M.select('chapter', inputs.chapter, c); assert.equal(ch.policy.syllabusNode, 'mathematics/Ch0', 'W035 linked to the syllabus node');
  const rv = M.select('revision', {}, c); assert.deepEqual(rv.itemIds.sort(), ['q1', 'q2', 'q4'], 'W042 wrong, partial and bookmarked; mastered left out');
  assert.deepEqual(M.select('revision', { sources: ['bookmark'] }, c).itemIds, ['q4'], 'filters');
  const cu = M.select('custom', inputs.custom, c); assert.equal(cu.minutes, 15); assert.ok(cu.itemIds.every((id) => { const it = its.find((x) => x.id === id); return ['mathematics', 'generalKnowledge'].includes(it.subject) && it.difficulty === 'hard'; }));
});

test('W033/W037/W039 edges: incomplete paper, uncleared paper, live join window and cutoff', () => {
  const c = ctx({ papers: [{ id: 'fm', examId: E, mode: 'fullMock', status: 'published', blueprintId: BLUEPRINTS[E].id, itemIds: ['q1', 'q2'] }] });
  assert.equal(M.select('fullMock', {}, c).code, 'incomplete'); assert.equal(M.select('fullMock', {}, ctx()).code, 'empty');
  assert.equal(M.select('previousYear', { paperVersionId: 'p' }, ctx({ papers: [{ id: 'p', examId: E, mode: 'previousYear', status: 'published', itemIds: ['q1'] }] })).code, 'not-cleared');
  const live = (o) => ctx({ papers: [{ id: 'l', examId: E, mode: 'live', status: 'published', itemIds: ['q1'], startAtMs: NOW + H, cutoffAtMs: NOW + 2 * H, endAtMs: NOW + 3 * H, ...o }] });
  assert.equal(M.select('live', { eventId: 'l' }, live()).code, 'not-open'); assert.equal(M.select('live', { eventId: 'l' }, live({ startAtMs: NOW - 2 * H, cutoffAtMs: NOW - H })).code, 'closed');
  const ok = M.select('live', { eventId: 'l' }, live({ startAtMs: NOW - H })); assert.equal(ok.attemptKey, 'l' ? 'live_l_u1' : ''); assert.equal(ok.deadlineCapMs, NOW + 3 * H);
});

test('W038 daily: the same selection for everyone on an IST day, a new one after midnight IST, one attempt key per day', () => {
  const a = M.select('daily', {}, ctx()); const b = M.select('daily', {}, ctx({ uid: 'u2' }));
  assert.deepEqual(a.itemIds, b.itemIds); assert.equal(a.count, 5); assert.equal(a.attemptKey, 'daily_u1_2026-12-31');
  const late = Date.parse('2026-12-31T18:29:00Z'); const next = Date.parse('2026-12-31T18:31:00Z'); // 23:59 and 00:01 India time
  assert.deepEqual(M.select('daily', {}, ctx({ nowMs: late })).itemIds, a.itemIds); assert.equal(M.select('daily', {}, ctx({ nowMs: next })).policy.date, '2027-01-01');
  assert.equal(M.select('daily', {}, ctx({ dailyCount: 8 })).count, 8);
});

test('W041 weakness: a diagnostic when evidence is sparse; otherwise topics ranked by errors with the reasons shown', () => {
  const d = M.select('weakness', { count: 12 }, ctx()); assert.equal(d.policy.kind, 'diagnostic'); assert.match(d.policy.reasons[0], /Not enough answers yet \(0 so far\)/);
  assert.equal(new Set(d.itemIds.map((id) => bank().find((x) => x.id === id).subject)).size, 6, 'spread over all six subjects');
  const attempts = [{ examId: E, status: 'submitted', topics: { 'mathematics/T1': { attempted: 12, wrong: 7 }, 'lifeScience/T0': { attempted: 20, wrong: 1, partial: 2 }, 'basicEnglish/T2': { attempted: 3, wrong: 3 } } }];
  const w = M.select('weakness', { count: 4 }, ctx({ attempts })); assert.equal(w.policy.kind, 'weakness');
  assert.deepEqual(w.policy.topics, ['mathematics/T1', 'lifeScience/T0'], 'basic English has too few answers (3) to judge');
  assert.equal(w.reasons[0], 'Mathematics · T1: 7 wrong of 12 answers');
});

test('options show pools and real maxima per subject and chapter, with no question content', () => {
  const o = M.options(ctx()); const ls = o.subjects.find((s) => s.key === 'lifeScience');
  assert.equal(o.total, 120); assert.equal(ls.count, 20); assert.equal(ls.maxScore, 24, '16 × Cat I + 4 × Cat II'); assert.deepEqual(ls.chapters.map((c) => [c.name, c.count]), [['Ch0', 10], ['Ch1', 10]]);
  assert.equal(o.weakness.diagnostic, true); assert.equal(o.fullMock.available, false);
  assert.doesNotMatch(JSON.stringify(o), /"(text|stem|choices|answer|answerKey|correct|correctOption|solution)":/i);
});

test('the server never sends the question list or answers to the learner; starts need the owner switch and one running test at a time', () => {
  const h = read('functions/exam-hub.js'); const body = h.slice(h.indexOf('async function startAttempt'), h.indexOf('async function revisionMaster'));
  assert.match(body, /const reply = \(id, a, nowMs\) => \(\{ attemptId: id, mode: a\.mode, count: a\.count, maxScore: a\.maxScore, minutes: a\.minutes, deadlineAtMs: a\.deadlineAtMs, serverNowMs: nowMs, title: stats\.cleanTitle\(a\.title\), ranked: a\.ranked \}\);/);
  assert.match(body, /const \{ r, checks, ready \} = await readiness\(uid, ctx, d\);/); assert.match(h, /New tests are not open yet\./); assert.match(h, /You have a test running\. Finish it first\./);
  const prev = h.slice(h.indexOf('async function modePreview'), h.indexOf('async function startAttempt')); assert.doesNotMatch(prev, /itemIds/);
});

test('the page: one setup form for the ten modes, the pool and real maximum before starting, the shortfall offer as a button, Start not live yet', () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /hub\('modePreview', \{ examId: S\.d\.examId, mode: pickMode\(mode, f\), input: inputOf\(mode, f\) \}\)/);
  assert.match(m, /r\.code === 'shortfall' && r\.offer \? \[' ', h\('button', \{ type: 'button', class: 'btn', onclick: \(\) => \{ f\.count = r\.offer; paint\(\); preview\(\); \} \}, 'Use ' \+ r\.offer\)\]/);
  assert.match(m, /' · ranked' : ' · practice \(not ranked\)'/); assert.match(m, /\(mode === 'chapter' && f\.topic \? 'topic' : mode\)/, 'a subtopic turns a chapter test into a topic test');
  for (const t of ["setupPanel('weakness'", "setupPanel('revision'", "prev ? [setupPanel(mode, title, intro), prev] : setupPanel(mode, title, intro)"]) assert.ok(m.includes(t), t);
  for (const [k, v] of Object.entries({ "'mocks/full'": 'fullMock', "'mocks/previous'": 'previousYear', "'mocks/live'": 'live', "'mocks/custom'": 'custom', "'subjects/subject'": 'subject', "'subjects/chapter'": 'chapter', 'daily': 'daily' })) assert.ok(m.includes(k + ": '" + v + "'"), v);
  assert.match(m, /'Continue to instructions'/);
  assert.match(read('functions/index.js'), /if \(action === 'startAttempt'\) return examHubApi\.startAttempt\(request, d\);/);
});

test('live check 31 Dec 2026: hidden optional fields never print "null"; a subject without chapters says so', () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /box\.replaceChildren\(\.\.\.fields\(\)\.filter\(Boolean\), out,/);
  assert.match(m, /'No chapter of ' \+ subjOf\(f\.subject\)\.name \+ ' has published questions yet\. Try another subject\.'/);
});
