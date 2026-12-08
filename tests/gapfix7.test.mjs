// Gap-fix batch 7: suggestions for students who need help (154) and the similarity review (140). Plain rules, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { interventionFor, interventionText, wordsOf, runsOf, similarity, similarPairs, pairLine, SIM_MIN_WORDS, SIM_FLAG } from '../public/gapfix7.mjs';

test('154: low attendance alone gives a call to the family', () => {
  const s = interventionFor({ attPct: 70, marksPct: 80, overdue: 0, trend: null });
  assert.equal(s.length, 1); assert.equal(s[0].who, 'Class teacher'); assert.match(s[0].step, /Call the family/);
});

test('154: low attendance and low marks give one joint meeting first, then extra help', () => {
  const s = interventionFor({ attPct: 70, marksPct: 35, overdue: 0, trend: null, weakSubject: 'Maths' });
  assert.match(s[0].step, /both attendance and marks/);
  assert.ok(s.some((x) => x.who === 'Subject teacher' && /Maths/.test(x.step)));
  assert.ok(s.some((x) => /two weeks/.test(x.step)), 'a follow-up is added when there are two or more steps');
});

test('154: very low attendance brings in the principal, and the follow-up is not added twice', () => {
  const s = interventionFor({ attPct: 50, marksPct: null, overdue: 0, trend: null });
  assert.ok(s.some((x) => x.who === 'Principal'));
  assert.equal(s.filter((x) => /two weeks/.test(x.step)).length, 0);
});

test('154: falling attendance, overdue fees and missing data', () => {
  const falling = interventionFor({ attPct: 80, trend: -30, marksPct: 90, overdue: 0 });
  assert.equal(falling.length, 1); assert.match(falling[0].step, /falling/);
  const fees = interventionFor({ attPct: 90, marksPct: 90, overdue: 1500, trend: 0 });
  assert.equal(fees.length, 1); assert.equal(fees[0].who, 'Owner or accountant'); assert.match(fees[0].step, /part-payment/);
  assert.deepEqual(interventionFor({ attPct: null, trend: null, marksPct: null, overdue: 0 }), []);
  assert.deepEqual(interventionFor(null), []); assert.deepEqual(interventionFor({ attPct: 95, marksPct: 90, overdue: 0, trend: 5 }), []);
  assert.equal(interventionFor({ attPct: 90, marksPct: 20, overdue: 0, trend: 0 }).some((x) => /struggling to follow/.test(x.step)), true);
  assert.equal(interventionFor({ attPct: 70, marksPct: 20, overdue: 0, trend: 0 }).some((x) => /struggling to follow/.test(x.step)), false);
});

test('154: the text is numbered and in order', () => {
  const t = interventionText({ attPct: 70, marksPct: 35, overdue: 100, trend: null });
  assert.match(t, /^1\. Class teacher:/); assert.match(t, / 2\. /); assert.match(t, /Owner or accountant/);
  assert.equal(interventionText({ attPct: 99, marksPct: 99, overdue: 0, trend: 0 }), '');
});

test('140: words ignore case, punctuation and accents of spacing', () => {
  assert.deepEqual(wordsOf('Plants make FOOD, using light! 2+2=4'), ['plants', 'make', 'food', 'using', 'light', '2', '2', '4']);
  assert.deepEqual(wordsOf(null), []); assert.deepEqual(wordsOf('   '), []);
  assert.deepEqual(wordsOf('पौधे धूप से भोजन बनाते हैं'), ['पौधे', 'धूप', 'से', 'भोजन', 'बनाते', 'हैं']);
  assert.equal(runsOf(['a', 'b', 'c', 'd']).size, 2); assert.equal(runsOf(['a', 'b']).size, 1); assert.equal(runsOf([]).size, 0);
});

const base = 'Photosynthesis is the process by which green plants make their own food using sunlight water and carbon dioxide';
test('140: identical, copied-with-additions, different and short answers', () => {
  assert.equal(similarity(base, base), 100);
  assert.equal(similarity(base, base.toUpperCase() + '!!!'), 100, 'case and punctuation do not hide a copy');
  assert.ok(similarity(base, base + ' and it also gives out oxygen which we breathe in every day') >= 90, 'copying then adding is still caught');
  assert.ok(similarity(base, 'The water cycle is when water evaporates from the sea rises as vapour and falls again as rain on the land') < 20);
  assert.equal(similarity('too short answer', base), null);
  assert.equal(similarity('', ''), null);
  assert.equal(SIM_MIN_WORDS, 8); assert.equal(SIM_FLAG, 70);
});

const sub = (id, hw, who, answer) => ({ id: hw + '_' + id, homeworkId: hw, homeworkTitle: 'Science ' + hw, studentId: id, studentName: who, answer });
test('140: pairs are only for different students on the same homework, highest first', () => {
  const subs = [
    sub('s1', 'h1', 'Asha', base), sub('s2', 'h1', 'Bina', base), sub('s3', 'h1', 'Chand', 'The water cycle is when water evaporates from the sea rises as vapour and falls again as rain on the land'),
    sub('s4', 'h2', 'Asha', base), sub('s5', 'h2', 'Dev', base + ' and it also gives out oxygen which we breathe in every day'),
    sub('s1', 'h3', 'Asha', base), sub('s1', 'h3', 'Asha', base),
  ];
  const pairs = similarPairs(subs);
  assert.equal(pairs.length, 2);
  assert.equal(pairs[0].pct, 100); assert.equal(pairs[0].a, 'Asha'); assert.equal(pairs[0].b, 'Bina');
  assert.equal(pairs[1].pct, 100, 'one answer contains all of the shorter one'); assert.equal(pairs[1].homeworkId, 'h2');
  assert.equal(pairs.some((p) => p.a === 'Chand' || p.b === 'Chand'), false, 'a different answer is not listed');
  assert.deepEqual(similarPairs([]), []); assert.deepEqual(similarPairs(null), []); assert.deepEqual(similarPairs([null, {}]), []);
  assert.deepEqual(similarPairs(subs, 101), [], 'a higher limit lists nothing');
  assert.match(pairLine(pairs[0]), /almost all of it matches/); assert.doesNotMatch(pairLine({ ...pairs[0], pct: 80 }), /almost all/);
});

test('wiring: the risk board, the copied-answers button and the version tags are in place', () => {
  const js = readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  assert.ok(js.includes("from './gapfix7.mjs?v=gf7-1'"));
  assert.ok(js.includes('advice: interventionText('));
  assert.ok(js.includes("document.querySelector('#teacher-similar')"));
  for (const id of ['teacher-similar', 'teacher-similar-status', 'teacher-similar-list']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(html.includes('<th>Suggested next steps</th>'));
  assert.equal((html.match(/sign-in\.mjs\?v=batch-111/g) || []).length, 2);
});
