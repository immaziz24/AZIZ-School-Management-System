'use strict';
// Gap fixes, batch 11: opt-in comparison between schools (feature 155). Plain functions, so they can be tested without Firebase.
// A school only sees its own band and the middle of the group. It never sees another school's figures or name,
// and nothing is shown until MIN_COHORT schools have joined.

const MIN_COHORT = 5;
const MIN_ATTENDANCE_MARKS = 200;
const MIN_EXAM_MARKS = 50;
const round1 = (n) => Math.round(n * 10) / 10;

// Present and late days out of marked days (leave is not counted). null when there are too few marks to mean anything.
function attendanceRate(records) {
  const counted = (records || []).filter((r) => r && r.status !== 'leave' && ['present', 'late', 'absent'].includes(r.status));
  if (counted.length < MIN_ATTENDANCE_MARKS) return null;
  return round1(counted.filter((r) => r.status !== 'absent').length / counted.length * 100);
}
// Total score over total maximum for marks that are not drafts.
function examAverage(records) {
  let got = 0; let max = 0; let n = 0;
  for (const r of records || []) {
    if (!r || r.draft === true || !(r.maxMarks > 0) || !Number.isFinite(r.score) || r.score < 0) continue;
    got += r.score; max += r.maxMarks; n += 1;
  }
  if (n < MIN_EXAM_MARKS || max <= 0) return null;
  return round1(got / max * 100);
}
function percentile(sorted, p) {
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * p; const lo = Math.floor(at); const hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}
function cohortStats(values) {
  const sorted = (values || []).filter((v) => typeof v === 'number' && Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return { n: 0 };
  return { n: sorted.length, p25: round1(percentile(sorted, 0.25)), median: round1(percentile(sorted, 0.5)), p75: round1(percentile(sorted, 0.75)) };
}
function bandOf(value, stats) {
  if (typeof value !== 'number' || !Number.isFinite(value) || !stats || !stats.n) return 'no-data';
  if (value >= stats.p75) return 'top quarter';
  if (value >= stats.median) return 'above the middle';
  if (value >= stats.p25) return 'below the middle';
  return 'bottom quarter';
}
const METRICS = [['attendance', 'Attendance (last 30 days)'], ['exams', 'Exam average']];
// own: this school's metrics. others: metrics of the OTHER schools that have joined. Returns one row per metric.
function benchmarkView(own, others) {
  return METRICS.map(([key, label]) => {
    const mine = own && typeof own[key] === 'number' ? own[key] : null;
    const values = [...(others || []).map((m) => (m && typeof m[key] === 'number' ? m[key] : null)), mine].filter((v) => v !== null);
    const stats = cohortStats(values);
    if (mine === null) return { key, label, status: 'no-data' };
    if (stats.n < MIN_COHORT) return { key, label, status: 'suppressed' };
    return { key, label, status: 'ok', own: mine, median: stats.median, p25: stats.p25, p75: stats.p75, band: bandOf(mine, stats), n: stats.n };
  });
}
module.exports = { MIN_COHORT, MIN_ATTENDANCE_MARKS, MIN_EXAM_MARKS, METRICS, attendanceRate, examAverage, percentile, cohortStats, bandOf, benchmarkView };
