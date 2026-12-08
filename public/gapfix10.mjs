// Gap fixes, batch 10: attendance correction reasons (037), admit-card eligibility (049), message screening and filters (060),
// the risk board and its review workflow (153) and teacher workload (080). Pure functions, so each can be tested on its own.

// ---- 037: a correction needs a short reason ----
export const REASON_MIN = 3;
export const REASON_MAX = 120;
export function correctionReason(value) {
  const reason = String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, REASON_MAX);
  return reason.length >= REASON_MIN ? { ok: true, reason } : { ok: false, reason: '' };
}

// ---- 049: who may be given an admit card ----
// Present and late days out of marked days, leave not counted. null when nothing is marked.
export function attendancePercent(marks) {
  const counted = (marks ?? []).filter((mark) => mark && mark.status !== 'leave');
  if (!counted.length) return null;
  return Math.round(counted.filter((mark) => mark.status !== 'absent').length / counted.length * 1000) / 10;
}
const numberOrNull = (value) => (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
export function admitEligibility({ percent, minPercent, balance, maxDues }) {
  const reasons = []; const notes = [];
  const min = numberOrNull(minPercent); const max = numberOrNull(maxDues); const owed = Number(balance) > 0 ? Number(balance) : 0;
  if (percent === null || percent === undefined) notes.push('No attendance is marked yet.');
  else if (min !== null && min > 0 && percent < min) reasons.push('Attendance ' + percent + '% is below the minimum ' + min + '%');
  if (max !== null && max >= 0 && owed > max) reasons.push('Fees due Rs ' + Math.round(owed) + ' (allowed up to Rs ' + Math.round(max) + ')');
  return { eligible: reasons.length === 0, reasons, notes };
}

// ---- 060: messages from families ----
export const MESSAGE_DAILY_LIMIT = 5;
const BAD_WORDS = ['idiot', 'stupid', 'moron', 'bastard', 'scam', 'fraud', 'cheat', 'useless', 'dumb', 'shut up', 'bakwas', 'pagal', 'harami', 'badmaash'];
// Returns { flagged, why }. A flagged message is still delivered; it is marked for the owner to look at.
export function screenMessage(subject, body) {
  const text = (String(subject ?? '') + ' ' + String(body ?? '')).trim();
  const why = [];
  const lower = ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ') + ' ';
  if (BAD_WORDS.some((word) => lower.includes(' ' + word + ' '))) why.push('rude words');
  if (/(https?:\/\/|www\.)\S+/i.test(text)) why.push('a link');
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 20 && letters.replace(/[^\p{Lu}]/gu, '').length / letters.length > 0.7) why.push('shouting in capitals');
  if (/(.)\1{7,}/u.test(text)) why.push('repeated characters');
  return { flagged: why.length > 0, why: why.join(', ') };
}
export function messagesToday(messages, today) {
  return (messages ?? []).filter((message) => message && message.createdAt === today).length;
}
export function inboxFilterMatch(item, filter) {
  if (filter === 'needs') return !item.reply && item.mod !== 'hidden';
  if (filter === 'flagged') return item.mod === 'flagged';
  if (filter === 'hidden') return item.mod === 'hidden';
  return true;
}
export function inboxCounts(items) {
  const counts = { all: 0, needs: 0, flagged: 0, hidden: 0 };
  for (const item of items ?? []) { counts.all += 1; for (const key of ['needs', 'flagged', 'hidden']) if (inboxFilterMatch(item, key)) counts[key] += 1; }
  return counts;
}

// ---- 153: the risk board ----
export const RISK_ATTENDANCE_MIN = 75;
export const RISK_MARKS_MIN = 40;
// Attendance records ({ studentId, date, status }) grouped per student, with an earlier and a later half split at `middle`.
export function attendanceStats(records, middle) {
  const map = new Map();
  for (const item of records ?? []) {
    const entry = map.get(item.studentId) ?? { all: 0, here: 0, early: 0, earlyHere: 0, late: 0, lateHere: 0 };
    const here = item.status === 'absent' ? 0 : 1;
    entry.all += 1; entry.here += here;
    if (item.date < middle) { entry.early += 1; entry.earlyHere += here; } else { entry.late += 1; entry.lateHere += here; }
    map.set(item.studentId, entry);
  }
  return map;
}
// Marks ({ studentId, subjectId, score, maxMarks, draft }) grouped per student. Drafts are ignored.
export function marksStats(records) {
  const map = new Map();
  for (const item of records ?? []) {
    if (item.draft === true) continue;
    const entry = map.get(item.studentId) ?? { got: 0, max: 0, subjects: new Map() };
    entry.got += item.score; entry.max += item.maxMarks;
    const sub = entry.subjects.get(item.subjectId) ?? { got: 0, max: 0 };
    sub.got += item.score; sub.max += item.maxMarks;
    entry.subjects.set(item.subjectId, sub); map.set(item.studentId, entry);
  }
  return map;
}
export function attendanceFigures(a) {
  return {
    attPct: a && a.all >= 5 ? a.here / a.all * 100 : null,
    trend: a && a.early >= 3 && a.late >= 3 ? a.lateHere / a.late * 100 - a.earlyHere / a.early * 100 : null,
  };
}
export const marksPercent = (s) => (s && s.max > 0 ? s.got / s.max * 100 : null);
export function weakestSubject(s) {
  let worst = 101; let found = '';
  if (!s) return found;
  for (const [subjectId, sub] of s.subjects) if (sub.max > 0 && sub.got / sub.max * 100 < worst) { worst = sub.got / sub.max * 100; found = subjectId; }
  return found;
}
export function riskSignals({ attPct, trend, marksPct, overdue }, money = (n) => String(n)) {
  const signals = [];
  const low = attPct !== null && attPct < RISK_ATTENDANCE_MIN;
  if (low) signals.push('attendance below ' + RISK_ATTENDANCE_MIN + '%');
  if (trend !== null && trend <= -20 && !low) signals.push('attendance falling');
  if (marksPct !== null && marksPct < RISK_MARKS_MIN) signals.push('exam average below ' + RISK_MARKS_MIN + '%');
  if (overdue > 0) signals.push('fees overdue ' + money(overdue));
  return signals;
}
export const riskLevel = (signals) => (signals.length >= 2 ? 'HIGH' : signals.length === 1 ? 'Watch' : 'None');

// The review workflow: a student who shows a signal can be opened, followed up on a date, and closed with a note.
export const REVIEW_STATUSES = ['following', 'resolved'];
export const FOLLOW_UP_DAYS = 14;
export function addDaysIso(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const at = new Date(Date.UTC(y, m - 1, d + days));
  return at.toISOString().slice(0, 10);
}
export function newReview({ status, note, today, by }) {
  if (!REVIEW_STATUSES.includes(status)) return null;
  const clean = String(note ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (clean.length < REASON_MIN) return null;
  return { status, note: clean, reviewedOn: today, by, ...(status === 'following' ? { followUp: addDaysIso(today, FOLLOW_UP_DAYS) } : {}) };
}
export function reviewLabel(review, today, signals) {
  if (!review) return signals && signals.length ? 'Not reviewed' : '-';
  if (review.status === 'resolved') return 'Resolved ' + review.reviewedOn + (signals && signals.length ? ' (a signal is still showing)' : '');
  return review.followUp && review.followUp <= today ? 'Follow-up due (' + review.followUp + ')' : 'Following until ' + (review.followUp ?? '-');
}
export const reviewDue = (review, today) => Boolean(review && review.status === 'following' && review.followUp && review.followUp <= today);
export function reviewFilterMatch(review, filter, today) {
  if (filter === 'none') return !review;
  if (filter === 'following') return Boolean(review && review.status === 'following');
  if (filter === 'due') return reviewDue(review, today);
  if (filter === 'resolved') return Boolean(review && review.status === 'resolved');
  return true;
}

// ---- 080: teacher workload from the timetable ----
export const HEAVY_PERIODS = 30;
export function workloadByTeacher(rows) {
  const byTeacher = new Map();
  for (const { data } of rows ?? []) {
    const name = (data.teacher ?? '').trim() || '(no teacher named)';
    const entry = byTeacher.get(name) ?? { periods: 0, days: new Map(), classes: new Set() };
    entry.periods += 1;
    entry.days.set(data.day, (entry.days.get(data.day) ?? 0) + 1);
    entry.classes.add(data.className);
    byTeacher.set(name, entry);
  }
  return [...byTeacher].sort((a, b) => b[1].periods - a[1].periods || a[0].localeCompare(b[0]));
}
export const busiestDay = (entry) => Math.max(0, ...entry.days.values());
export function workloadLine(name, entry) {
  return name + ' - ' + entry.periods + ' periods a week, busiest day ' + busiestDay(entry) + ' periods, ' + entry.classes.size + ' classes'
    + (entry.periods >= HEAVY_PERIODS ? ' - HEAVY LOAD' : '');
}
