// Mark 07 batch: importer checks, the server scorer's test vectors and the question screen (static + the palette rule).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SC = require('../functions/exam-score.js'); const IM = require('../functions/exam-import.js'); const { BLUEPRINTS } = require('../functions/exam-stats.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const BP = BLUEPRINTS['wb-anm-gnm'];

test('W066-W068 test vectors: key A, B, C — A 2/3, A+B 4/3, A+B+C 2, A+D 0, repeating A no extra; Category I +1 / −0.25 / 0', () => {
  const t = (sel) => SC.scoreItem('II', ['A', 'B', 'C'], sel).t / SC.T;
  assert.equal(t(['A']), 2 / 3); assert.equal(t(['A', 'B']), 4 / 3); assert.equal(t(['A', 'B', 'C']), 2); assert.equal(t(['A', 'D']), 0); assert.equal(t(['A', 'A']), 2 / 3); assert.equal(t([]), 0);
  assert.equal(SC.scoreItem('II', ['A', 'C', 'D'], ['A', 'C']).t / SC.T, 4 / 3); assert.equal(SC.scoreItem('II', ['A', 'C', 'D'], ['A', 'B']).t, 0);
  assert.equal(SC.scoreItem('I', ['B'], ['B']).t / SC.T, 1); assert.equal(SC.scoreItem('I', ['B'], ['A']).t / SC.T, -0.25); assert.equal(SC.scoreItem('I', ['B'], []).t, 0);
  assert.equal(SC.scoreItem('I', ['B'], ['A', 'B']).invalidInput, true, 'several answers on a single-answer question are invalid');
  const items = [0, 1, 2].map((i) => ({ id: 'x' + i, subject: 's', topic: 't', category: 'II' })); const keys = new Map(items.map((x) => [x.id, ['A', 'B', 'C']]));
  const r = SC.scoreAttempt(items, keys, { x0: { s: ['A'] }, x1: { s: ['A'] }, x2: { s: ['A'] } }); assert.equal(r.totalT, 24); assert.equal(SC.display(r.score), '2.00', 'three answers worth 2/3 each total 2.00 (exact twelfths)');
});

test('importer: a correct pair passes; IDs, versions, sections, options, keys and Bengali are checked; case matters in options', () => {
  const mk = () => { const questions = []; const solutions = []; for (let n = 1; n <= 100; n += 1) { const s = BP.sections.find((x) => n >= x.from && n <= x.to); const m = !!(s.catII && n >= s.catII[0]); const id = 'PX1-Q' + n;
    questions.push({ questionId: id, number: n, subject: s.name, category: m ? 2 : 1, maxMarks: m ? 2 : 1, selection: m ? 'multiple' : 'single', en: 'q' + n, bn: s.englishOnly ? '' : 'প্র' + n, options: ['A', 'B', 'C', 'D'].map((o) => ({ id: o, en: o === 'A' ? 'Tt' : o === 'B' ? 'TT' : o + n, bn: s.englishOnly ? '' : 'ব' + o })) });
    solutions.push({ questionId: id, correctOptionIds: m ? ['A', 'B'] : ['C'], topic: 'T', difficulty: 'easy', explanationBn: 'ব্যাখ্যা' }); } return { paper: { paperId: 'PX1', version: 1, title: 'X', durationSeconds: 5400, maxMarks: 115, questions }, priv: { paperId: 'PX1', version: 1, solutions } }; };
  const ok = mk(); const r = IM.checkPair(ok.paper, ok.priv); assert.deepEqual(r.problems, []); assert.equal(r.items.length, 100); assert.equal(r.paper.data.status, 'draft'); assert.equal(r.paper.id, 'PX1-v1');
  assert.ok(r.items.every((x) => x.data.status === 'draft' && !('correctOptionIds' in x.data))); assert.deepEqual(r.keys[0].data.correctOptionIds, ['C']);
  const b = mk(); b.priv.version = 2; b.paper.questions[1].questionId = 'PX1-Q1'; b.paper.questions[45].subject = 'Mathematics'; b.paper.questions[3].options[3].id = 'E'; b.priv.solutions[40].correctOptionIds = ['A', 'B'];
  const p = IM.checkPair(b.paper, b.priv).problems.join('\n');
  for (const re of [/belongs to PX1 v2, not PX1 v1/, /Q2 \(PX1-Q1\) is a duplicate ID/, /Q46 .* is Mathematics; the template needs Physical Science/, /Q4 .* must have options A, B, C and D/, /Q41 .* is single-answer but its key has 2 answers/]) assert.match(p, re);
});

test('W052-W057 on the page: radio vs checkboxes, no count of correct answers, five palette states, finish summary, keys stay off the page', () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /type: multi \? 'checkbox' : 'radio'/); assert.match(m, /'Choose one or more options\.'/);
  assert.doesNotMatch(m.slice(m.indexOf('function examScreen'), m.indexOf('function vResults')), /correctOptionIds|correct choices: \d|\d+ correct/, 'never says how many are correct');
  for (const t of ["'Clear Response'", "'Mark for Review'", "'Save & Next →'", "'← Previous'", "'Return to test'", "'Confirm submission'", "'Not yet saved: '", "'Marked for review: '", "'Left blank: '", "'Attempted: '", "'English + বাংলা'"]) assert.ok(m.includes(t), t);
  for (const t of ["a: ['Answered', '✓']", "v: ['Not answered', '✗']", "n: ['Not visited', '·']", "m: ['Marked for review', '⚑']", "am: ['Answered and marked', '✓⚑']"]) assert.ok(m.includes(t), t);
  assert.match(m, /history\.replaceState\(null, '', '#\/attempt\?id=' \+ encodeURIComponent\(E\.id\) \+ '&q=' \+ \(i \+ 1\)\)/, 'browser Back leaves the test without losing answers');
  assert.match(m, /if \(E\.pending\.get\(c\.q\) === c\) \{ E\.pending\.delete\(c\.q\); IDB\.put\('ops', \{ \.\.\.c, acked: true \}\)/, 'a newer change made while a save was on its way stays queued, on the page and on the device');
  // W055 / acceptance: each item is in exactly one state; the example palette 42/8/40/6/4 totals 100 with 46 answered and 54 blank
  const body = m.slice(m.indexOf('function stateOf'), m.indexOf('const STATE')); const stateOf = new Function(body + '; return stateOf;')();
  const qs = Array.from({ length: 100 }, (_, i) => ({ id: 'q' + i })); const E = { resp: {}, visited: new Set() };
  qs.forEach((q, i) => { if (i < 42) { E.resp[q.id] = { s: ['A'], m: false }; E.visited.add(q.id); } else if (i < 50) E.visited.add(q.id); else if (i < 90) { /* not visited */ } else if (i < 96) { E.resp[q.id] = { s: [], m: true }; E.visited.add(q.id); } else { E.resp[q.id] = { s: ['B'], m: true }; E.visited.add(q.id); } });
  const c = { a: 0, v: 0, n: 0, m: 0, am: 0 }; for (const q of qs) c[stateOf(E, q)] += 1;
  assert.deepEqual(c, { a: 42, v: 8, n: 40, m: 6, am: 4 }); assert.equal(c.a + c.am, 46, 'answered'); assert.equal(c.v + c.n + c.m, 54, 'blank');
  assert.match(read('public/exam-app.html'), /\.ex-nums \[data-s=a\]\{background:#1E9E5A/);
  assert.match(read('.htaccess'), /RewriteRule \^admin-exam-import\/\?\$ public\/exam-import-admin\.html \[L\]/); assert.match(read('public/exam-import-admin.html'), /noindex/);
});

test('import page (owner, 31 Dec 2026): two boxes, papers and keys, each from its own folder; no "null" on the page', () => {
  const m = read('public/exam-import-admin.mjs');
  assert.match(m, /id: 'f-papers', type: 'file', multiple: true/); assert.match(m, /id: 'f-keys', type: 'file', multiple: true/);
  assert.match(m, /readFiles\(\[\.\.\.e\.target\.files\], 'paper'\)/); assert.match(m, /readFiles\(\[\.\.\.e\.target\.files\], 'key'\)/);
  assert.match(m, /\(a key file: put it in the Key files box\)/); assert.match(m, /\]\.filter\(Boolean\)\);\n\}/);
  assert.match(read('public/exam-import-admin.html'), /exam-import-admin\.mjs\?v=xi-4/);
});

test('owner 31 Dec 2026: room for 100 papers — no file limit on the page, 1000 drafts listed, 20000 published questions read', () => {
  const m = read('public/exam-import-admin.mjs'); assert.match(m, /any number, up to 100 papers or more/); assert.doesNotMatch(m, /\(20 files\)/);
  assert.match(read('functions/exam-import.js'), /db\.collection\('paperVersions'\)\.limit\(1000\)\.get\(\)/);
  const h = read('functions/exam-hub.js'); assert.match(h, /where\('status', '==', 'draft'\)\.limit\(1000\)/); assert.match(h, /where\('status', '==', 'published'\)\.limit\(20000\)/);
});

test('owner 31 Dec 2026: Super Admin links, release / withdraw / open new tests on the page, learners choose a practice set', () => {
  assert.match(read('public/admin-nav.mjs'), /\['Exam Hub papers', '\/admin-exam-import'\], \['Account origins', '\/admin-origins'\]/);
  const m = read('public/exam-import-admin.mjs');
  for (const t of ["'4. Release to learners'", "'Release ticked'", "'Release all'", "'Withdraw ticked'", "'Open new tests'", "'Close new tests'"]) assert.ok(m.includes(t), t);
  assert.match(m, /call\('release', \{ paperIds: ids \}\)/); assert.match(m, /call\('withdraw', \{ paperIds: ids \}\)/); assert.match(m, /call\('setStarts', \{ open: !S\.list\.startsOpen \}\)/);
  const app = read('public/exam-app.mjs'); assert.match(app, /tab\('new', 'New tests \(' \+ fresh\.length/); assert.match(app, /tab\('done', 'Attempted \(' \+ done\.length/); assert.match(app, /input: \{ paperVersionId: x\.id \}/); assert.match(app, /if \(mode === 'fullMock'\) return f\.paper \? \{ paperVersionId: f\.paper \} : \{\};/);
  const imp = read('functions/exam-import.js'); assert.match(imp, /filter\(\(x\) => gone\.has\(x\.id\)\); \/\/ keys of released questions stay/);
  assert.doesNotMatch(read('functions/exam-modes.js'), /' \(under review\)'/, 'owner 2 Jan 2027: learners never see the review label'); assert.match(read('functions/exam-import.js'), /underReview: x\.data\(\)\.reviewStatus === 'under-review'/, 'the owner page still shows it');
});
