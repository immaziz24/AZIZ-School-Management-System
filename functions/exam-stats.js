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
const BLUEPRINTS = { 'wb-anm-gnm': { id: 'wb-anm-gnm-2027-v1', questions: 100, maxScore: 115, minutes: 90 } };
const IST = 19800000; // Asia/Kolkata is UTC+05:30 all year
const dayIST = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);

// Submitted, not void, for this exam.
const counted = (attempts, examId) => attempts.filter((a) => a && a.examId === examId && a.status === 'submitted' && a.voided !== true);

function fullMockCards(attempts, examId) {
  const bp = BLUEPRINTS[examId];
  // Comparable: full mocks on the active blueprint; a retry is kept apart (it does not count as a new test).
  const mocks = counted(attempts, examId).filter((a) => a.mode === 'fullMock' && !a.retryOf && (!bp || a.blueprintId === bp.id));
  const scores = mocks.map((a) => num(a.score));
  const avg = scores.length ? scores.reduce((s, x) => s + x, 0) / scores.length : null;
  return { testsAttempted: mocks.length, averageScore: avg, bestScore: scores.length ? Math.max(...scores) : null, maxScore: bp ? bp.maxScore : null };
}

// Fully correct ÷ attempted (partial answers count as attempted; blanks do not). Null when nothing was attempted.
function accuracy(attempts, examId) {
  let attempted = 0; let correct = 0;
  for (const a of counted(attempts, examId)) { attempted += num(a.attempted); correct += num(a.fullyCorrect); }
  return { value: attempted ? correct / attempted : null, attempted };
}

function subjectAccuracy(attempts, examId) {
  const out = SUBJECTS.map(([key, name]) => ({ key, name, attempted: 0, fullyCorrect: 0, value: null }));
  for (const a of counted(attempts, examId)) for (const s of out) { const x = (a.subjects || {})[s.key]; if (x) { s.attempted += num(x.attempted); s.fullyCorrect += num(x.fullyCorrect); } }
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

function recent(attempts, examId, nowMs) {
  return attempts.filter((a) => a && a.examId === examId && a.status !== 'void' && !a.voided)
    .sort((x, y) => (num(y.submittedAtMs) || num(y.startedAtMs)) - (num(x.submittedAtMs) || num(x.startedAtMs))).slice(0, 5)
    .map((a) => ({ id: a.id, mode: a.mode, title: a.title || '', status: a.status, score: a.status === 'submitted' && !(a.resultReleaseAtMs > nowMs) ? num(a.score) : null,
      maxScore: num(a.maxScore) || null, attempted: num(a.attempted), fullyCorrect: num(a.fullyCorrect), atMs: num(a.submittedAtMs) || num(a.startedAtMs),
      pendingUntilMs: a.resultReleaseAtMs > nowMs ? num(a.resultReleaseAtMs) : null }));
}

// An unfinished attempt whose deadline has not passed comes first (Resume test); an expired one goes to the result flow.
function activeAttempt(attempts, examId, nowMs) {
  const open = attempts.filter((a) => a && a.examId === examId && a.status === 'in_progress').sort((x, y) => num(y.startedAtMs) - num(x.startedAtMs))[0];
  if (!open) return null;
  return { id: open.id, mode: open.mode, title: open.title || '', deadlineAtMs: num(open.deadlineAtMs), expired: num(open.deadlineAtMs) > 0 && num(open.deadlineAtMs) <= nowMs };
}

// My Results: every submitted or pending attempt, newest first (up to 100).
function results(attempts, examId, nowMs) {
  return attempts.filter((a) => a && a.examId === examId && a.status === 'submitted' && !a.voided).sort((x, y) => num(y.submittedAtMs) - num(x.submittedAtMs)).slice(0, 100)
    .map((a) => ({ id: a.id, mode: a.mode, title: a.title || '', retry: !!a.retryOf, atMs: num(a.submittedAtMs), maxScore: num(a.maxScore) || null,
      score: a.resultReleaseAtMs > nowMs ? null : num(a.score), pendingUntilMs: a.resultReleaseAtMs > nowMs ? num(a.resultReleaseAtMs) : null,
      attempted: num(a.attempted), fullyCorrect: num(a.fullyCorrect) }));
}

function dashboardNumbers(attempts, examId, nowMs, last) {
  const acc = accuracy(attempts, examId);
  return { ...fullMockCards(attempts, examId), accuracy: acc.value, answersAttempted: acc.attempted, streakDays: streak(attempts, nowMs),
    trend: scoreTrend(attempts, examId, last), subjects: subjectAccuracy(attempts, examId), recent: recent(attempts, examId, nowMs), results: results(attempts, examId, nowMs), active: activeAttempt(attempts, examId, nowMs) };
}

module.exports = { dashboardNumbers, results, fullMockCards, accuracy, subjectAccuracy, streak, scoreTrend, recent, activeAttempt, SUBJECTS, BLUEPRINTS, dayIST };
