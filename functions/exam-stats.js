'use strict';
// AZIZ Exam Hub dashboard numbers (Dashboard Guide, Mark 04). Pure functions over a learner's own attempt records, so every rule
// below is tested on synthetic fixtures. Nothing here invents a value: with no data the answer is null and the screen shows a dash.
//
// Attempt record (examAttempts/{id}, server-written only):
//   { uid, examId, paperVersionId, blueprintId, mode: 'fullMock'|'subject'|'chapter'|'previousYear'|'daily'|'live'|'custom',
//     status: 'in_progress'|'submitted'|'void', retryOf?: attemptId, score, maxScore, startedAtMs, submittedAtMs, deadlineAtMs,
//     attempted, fullyCorrect, title?, resultReleaseAtMs?, subjects: { lifeScience: { attempted, fullyCorrect }, ... } }

const SUBJECTS = [
  ['lifeScience', 'Life Science'], ['physicalScience', 'Physical Science'], ['basicEnglish', 'Basic English'],
  ['mathematics', 'Mathematics'], ['generalKnowledge', 'General Knowledge'], ['logicalReasoning', 'Logical Reasoning'],
];
// Mark 06 (W043–W048): the owner-approved WB ANM & GNM practice template, version 1. A future pattern change is a new version (new id);
// an attempt keeps the copy it started with. Positions are 1-based question numbers in the published order.
const BLUEPRINTS = { 'wb-anm-gnm': {
  id: 'wb-anm-gnm-2027-v1', questions: 100, maxScore: 115, minutes: 90, single: 85, multiple: 15,
  sections: [
    { subject: 'lifeScience', name: 'Life Science', from: 1, to: 40, catI: [1, 30], catII: [31, 40], marks: 50 },
    { subject: 'physicalScience', name: 'Physical Science', from: 41, to: 60, catI: [41, 55], catII: [56, 60], marks: 25 },
    { subject: 'basicEnglish', name: 'Basic English', from: 61, to: 75, catI: [61, 75], catII: null, marks: 15, englishOnly: true },
    { subject: 'mathematics', name: 'Mathematics', from: 76, to: 85, catI: [76, 85], catII: null, marks: 10 },
    { subject: 'generalKnowledge', name: 'General Knowledge', from: 86, to: 95, catI: [86, 95], catII: null, marks: 10 },
    { subject: 'logicalReasoning', name: 'Logical Reasoning', from: 96, to: 100, catI: [96, 100], catII: null, marks: 5, englishOnly: true }],
  // W066/W067 (scored in Mark 09): Category I one answer +1 / wrong −0.25 / blank 0; Category II 2 × correct chosen ÷ all correct, any wrong choice 0.
  marking: { I: { correct: 1, wrong: -0.25, blank: 0, input: 'single' }, II: { full: 2, wrong: 0, blank: 0, partial: true, input: 'multiple' } },
  languages: ['en', 'bn'], // owner decision 31 Dec 2026 (Mark 07): the learner chooses English or English + Bengali on the question screen
} };

// W043–W048: does a full mock paper follow the template question by question? Returns the problems (empty = good).
function paperProblems(itemIds, byId, bp) {
  const out = []; if (!bp || !bp.sections) return ['No template.'];
  if ((itemIds || []).length !== bp.questions) out.push('The paper has ' + (itemIds || []).length + ' questions; the template needs ' + bp.questions + '.');
  (itemIds || []).forEach((id, i) => { const q = i + 1; const sec = bp.sections.find((x) => q >= x.from && q <= x.to); const it = byId.get ? byId.get(id) : byId[id];
    if (!sec) return; if (!it) { out.push('Q' + q + ' is missing.'); return; }
    const cat = sec.catII && q >= sec.catII[0] && q <= sec.catII[1] ? 'II' : 'I';
    if (it.subject !== sec.subject) out.push('Q' + q + ' should be ' + sec.name + '.');
    if (it.category !== cat) out.push('Q' + q + ' should be Category ' + cat + '.'); });
  return out.slice(0, 20);
}
// Acceptance (Mark 04): Resume opens the module of the attempt that is running, not always Full Mock Tests.
const ROUTE_OF = { fullMock: '#/mocks/full', subject: '#/subjects/subject', chapter: '#/subjects/chapter', topic: '#/subjects/chapter', previousYear: '#/mocks/previous', daily: '#/daily', live: '#/mocks/live', custom: '#/mocks/custom' };
const IST = 19800000; // Asia/Kolkata is UTC+05:30 all year
const dayIST = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

// Submitted, not void, for this exam.
const counted = (attempts, examId) => attempts.filter((a) => a && a.examId === examId && a.status === 'submitted' && a.voided !== true && a.preview !== true); // a draft preview never counts
// Owner 2 Jan 2027: dashboard and performance numbers use first attempts only; a reattempt of a remembered paper would inflate them.
const firsts = (attempts, examId) => counted(attempts, examId).filter((a) => !a.retryOf && !(a.policy && a.policy.practice)); // practice runs of a paper are not first attempts either

function fullMockCards(attempts, examId) {
  const bp = BLUEPRINTS[examId];
  // Comparable: full mocks on the active blueprint; a retry is kept apart (it does not count as a new test).
  const mocks = counted(attempts, examId).filter((a) => a.mode === 'fullMock' && !a.retryOf && (!bp || a.blueprintId === bp.id));
  const scores = mocks.map((a) => num(a.score));
  const avg = scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null;
  return { testsAttempted: mocks.length, averageScore: avg, bestScore: scores.length ? Math.max(...scores) : null, maxScore: bp ? bp.maxScore : null };
}

// Fully correct ÷ attempted (partial answers count as attempted; blanks do not). Null when nothing was attempted.
// W031: partly correct answers are shown on their own (they are attempted, never "correct"); retries count as answered items.
function accuracy(attempts, examId) {
  let attempted = 0; let correct = 0; let partial = 0;
  for (const a of firsts(attempts, examId)) { attempted += num(a.attempted); correct += num(a.fullyCorrect); partial += num(a.partial); }
  return { value: attempted ? correct / attempted : null, attempted, partial, fullyCorrect: correct };
}

// W032: the next topic to study. Lowest accuracy among subjects with enough answers (at least 10), otherwise the first syllabus
// subject not ticked yet, otherwise nothing (a dash). Never a guess presented as advice.
function nextTopic(attempts, examId, syllabus) {
  const subs = subjectAccuracy(attempts, examId).filter((s) => s.attempted >= 10 && s.value !== null).sort((x, y) => x.value - y.value);
  if (subs.length && subs[0].value < 1) return { key: subs[0].key, name: subs[0].name, why: 'Lowest accuracy so far (' + Math.round(subs[0].value * 100) + '% of ' + subs[0].attempted + ' answers)' };
  const open = SUBJECTS.find(([k]) => !(syllabus || {})[k]);
  return open ? { key: open[0], name: open[1], why: 'Next subject not yet ticked in your Syllabus Tracker' } : null;
}

// W032: the next live window from published live papers (startAtMs/endAtMs); one that is running now comes first.
function liveWindow(papers, nowMs) {
  const w = (papers || []).filter((p) => p && p.mode === 'live' && num(p.startAtMs) && num(p.endAtMs) > nowMs).sort((x, y) => num(x.startAtMs) - num(y.startAtMs))[0];
  return w ? { title: String(w.title || 'Live examination'), startAtMs: num(w.startAtMs), endAtMs: num(w.endAtMs), open: num(w.startAtMs) <= nowMs } : null;
}

function subjectAccuracy(attempts, examId) {
  const out = SUBJECTS.map(([key, name]) => ({ key, name, attempted: 0, fullyCorrect: 0, value: null }));
  for (const a of firsts(attempts, examId)) for (const s of out) { const x = (a.subjects || {})[s.key]; if (x) { s.attempted += num(x.attempted); s.fullyCorrect += num(x.fullyCorrect); } }
  for (const s of out) s.value = s.attempted ? s.fullyCorrect / s.attempted : null;
  return out;
}

// Distinct consecutive study days in Asia/Kolkata ending today (or yesterday, so the streak does not drop before today's study).
function streak(attempts, nowMs) {
  const days = new Set();
  for (const a of attempts) { if (!a || a.status === 'void' || a.voided) continue; const t = num(a.submittedAtMs) || num(a.startedAtMs); if (t) days.add(dayIST(t)); }
  let d = dayIST(nowMs); if (!days.has(d)) d = dayIST(nowMs - 86400000);
  let n = 0; let t = Date.parse(d + 'T00:00:00Z');
  while (days.has(new Date(t).toISOString().slice(0, 10))) { n += 1; t -= 86400000; }
  return n;
}

// The last 3, 5 or 8 comparable full mocks, oldest first, with their real scores (negative scores included).
function scoreTrend(attempts, examId, last) {
  const n = [3, 5, 8].includes(Number(last)) ? Number(last) : 8;
  const bp = BLUEPRINTS[examId];
  const mocks = counted(attempts, examId).filter((a) => a.mode === 'fullMock' && (!bp || a.blueprintId === bp.id)).sort((x, y) => num(x.submittedAtMs) - num(y.submittedAtMs));
  return mocks.slice(-n).map((a, i, arr) => ({ id: a.id, label: a.title || 'Test ' + (mocks.length - arr.length + i + 1), score: num(a.score), maxScore: num(a.maxScore) || (bp && bp.maxScore), atMs: num(a.submittedAtMs), retry: !!a.retryOf }));
}

// Titles of attempts started before 2 Jan 2027 carry an internal "(under review)" label; learners never see it.
const cleanTitle = (t) => String(t || '').replace(/\s*\(under review\)\s*$/i, '');
function recent(attempts, examId, nowMs) {
  return attempts.filter((a) => a && a.examId === examId && a.status !== 'void' && !a.voided)
    .sort((x, y) => (num(y.submittedAtMs) || num(y.startedAtMs)) - (num(x.submittedAtMs) || num(x.startedAtMs))).slice(0, 5)
    .map((a) => ({ id: a.id, mode: a.mode, title: cleanTitle(a.title), status: a.status, score: a.status === 'submitted' && !(a.resultReleaseAtMs > nowMs) ? num(a.score) : null,
      maxScore: num(a.maxScore) || null, attempted: num(a.attempted), fullyCorrect: num(a.fullyCorrect), atMs: num(a.submittedAtMs) || num(a.startedAtMs),
      pendingUntilMs: a.resultReleaseAtMs > nowMs ? num(a.resultReleaseAtMs) : null }));
}

// An unfinished attempt whose deadline has not passed comes first (Resume test); an expired one goes to the result flow.
function activeAttempt(attempts, examId, nowMs) {
  const open = attempts.filter((a) => a && a.examId === examId && a.status === 'in_progress').sort((x, y) => num(y.startedAtMs) - num(x.startedAtMs))[0];
  if (!open) return null;
  const paused = num(open.pausedAtMs) > 0;
  return { id: open.id, mode: open.mode, title: cleanTitle(open.title), deadlineAtMs: num(open.deadlineAtMs), paused, remainingMs: paused ? num(open.remainingMs) : null, pausesUsed: num(open.pauseCount),
    expired: !paused && num(open.deadlineAtMs) > 0 && num(open.deadlineAtMs) <= nowMs, route: ROUTE_OF[open.mode] || '#/mocks/full' };
}

// My Results: every submitted or pending attempt, newest first (up to 100).
function results(attempts, examId, nowMs) {
  return attempts.filter((a) => a && a.examId === examId && a.status === 'submitted' && !a.voided).sort((x, y) => num(y.submittedAtMs) - num(x.submittedAtMs)).slice(0, 100)
    .map((a) => ({ id: a.id, mode: a.mode, title: cleanTitle(a.title), retry: !!a.retryOf, attemptNo: num(a.attemptNo) || 1, atMs: num(a.submittedAtMs), maxScore: num(a.maxScore) || null,
      score: a.resultReleaseAtMs > nowMs ? null : num(a.score), pendingUntilMs: a.resultReleaseAtMs > nowMs ? num(a.resultReleaseAtMs) : null,
      attempted: num(a.attempted), fullyCorrect: num(a.fullyCorrect) }));
}

// W031: "Tests attempted" counts every submitted attempt for this exam (all modes); averages and the best score compare full mocks
// with the same maximum only (fullMocks). Practice questions = answered items including retries.
function dashboardNumbers(attempts, examId, nowMs, last, syllabus) {
  const acc = accuracy(attempts, examId); const fm = fullMockCards(attempts, examId);
  return { ...fm, fullMocks: fm.testsAttempted, testsAttempted: firsts(attempts, examId).length, accuracy: acc.value, answersAttempted: acc.attempted, partialAnswers: acc.partial, fullyCorrect: acc.fullyCorrect,
    nextTopic: nextTopic(attempts, examId, syllabus), streakDays: streak(attempts, nowMs),
    trend: scoreTrend(attempts, examId, last), subjects: subjectAccuracy(attempts, examId), recent: recent(attempts, examId, nowMs), results: results(attempts, examId, nowMs), active: activeAttempt(attempts, examId, nowMs) };
}

module.exports = { cleanTitle, nextTopic, liveWindow, dashboardNumbers, results, fullMockCards, accuracy, subjectAccuracy, streak, scoreTrend, recent, activeAttempt, SUBJECTS, BLUEPRINTS, dayIST, ROUTE_OF, paperProblems };
