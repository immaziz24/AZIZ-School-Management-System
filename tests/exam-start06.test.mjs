// Website & Database Volume 01, Mark 06 (W043-W051): the approved template and the start flow. Static and pure checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/exam-stats.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const BP = S.BLUEPRINTS['wb-anm-gnm'];

test('W043-W048: six subject quotas, 85 single + 15 multiple = 100 questions, 115 marks, 90 minutes, English only', () => {
  const rows = BP.sections.map((x) => [x.name, x.from, x.to, x.catII ? x.catII.join('-') : '', x.marks, !!x.englishOnly]);
  assert.deepEqual(rows, [['Life Science', 1, 40, '31-40', 50, false], ['Physical Science', 41, 60, '56-60', 25, false], ['Basic English', 61, 75, '', 15, true],
    ['Mathematics', 76, 85, '', 10, false], ['General Knowledge', 86, 95, '', 10, false], ['Logical Reasoning', 96, 100, '', 5, true]]);
  let single = 0; let multiple = 0; let marks = 0;
  for (const x of BP.sections) { const m = x.catII ? x.catII[1] - x.catII[0] + 1 : 0; multiple += m; single += x.to - x.from + 1 - m; marks += x.marks; }
  assert.equal(single, 85); assert.equal(multiple, 15); assert.equal(single + multiple, BP.questions); assert.equal(single * 1 + multiple * 2, BP.maxScore); assert.equal(marks, 115); assert.equal(BP.minutes, 90);
  assert.deepEqual(BP.marking.I, { correct: 1, wrong: -0.25, blank: 0, input: 'single' }); assert.equal(BP.marking.II.full, 2); assert.equal(BP.marking.II.wrong, 0);
  assert.deepEqual(BP.languages, ['en', 'bn'], 'owner decision 31 Dec 2026 (Mark 07): the learner chooses English or English + Bengali');
});

test('W043-W048: a full mock must follow the template question by question', () => {
  const byId = new Map(); const ids = [];
  for (let q = 1; q <= 100; q += 1) { const sec = BP.sections.find((x) => q >= x.from && q <= x.to); byId.set('m' + q, { subject: sec.subject, category: sec.catII && q >= sec.catII[0] ? 'II' : 'I' }); ids.push('m' + q); }
  assert.deepEqual(S.paperProblems(ids, byId, BP), []);
  const swapped = ids.slice(); [swapped[29], swapped[30]] = [swapped[30], swapped[29]];
  assert.deepEqual(S.paperProblems(swapped, byId, BP), ['Q30 should be Category I.', 'Q31 should be Category II.']);
  assert.match(S.paperProblems(ids.slice(0, 99), byId, BP)[0], /has 99 questions; the template needs 100/);
});

test('W049-W051 on the page: instructions, readiness, acknowledgement, one Start Examination, a server-based clock', () => {
  const m = read('public/exam-app.mjs');
  assert.match(m, /hub\('startInfo', \{ examId: S\.d\.examId, mode: I\.mode, input: I\.input \}\)/);
  for (const t of ["'Marking'", "'Language'", "'Results'", "'Online'", "'Readiness check'", "'I have read the instructions.'", "'Start Examination'"]) assert.ok(m.includes(t), t);
  assert.match(m, /disabled: !\(ready && I\.ack\) \|\| I\.starting/, 'Start Examination needs every check and the tick');
  assert.match(m, /hub\('startAttempt', \{ examId: S\.d\.examId, mode: I\.mode, input: I\.input, confirmed: true, startKey: I\.key \}\)/);
  assert.match(m, /if \(I\.starting\) return; I\.starting = true; e\.target\.disabled = true;/, 'a second click does nothing in the page either');
  assert.match(m, /const clockNow = \(\) => \(S\.clock \? S\.clock\.serverNowMs \+ \(performance\.now\(\) - S\.clock\.at\) : Date\.now\(\)\);/);
  assert.match(m, /indexedDB\.open\('aziz-exam-check'\)/); assert.match(m, /navigator\.storage\.estimate\(\)/); assert.match(m, /navigator\.onLine/);
  const h = read('functions/exam-hub.js'); const si = h.slice(h.indexOf('async function startInfo'), h.indexOf('async function startAttempt'));
  assert.doesNotMatch(si, /itemIds/, 'W050 no ranked questions during preflight');
  assert.match(h, /frozen: \{ blueprintId: bp \? bp\.id : null, marking:/, 'the paper, marking and language are fixed when the attempt starts');
});
