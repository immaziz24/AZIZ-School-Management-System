// Gap fixes, batch 7: suggestions for students who need help (feature 154) and a similarity review of homework answers (feature 140).
// Pure functions, so they can be tested on their own. Both are plain rules, not a language model: every result can be explained in one sentence.

// ---------- 154: what to do for a student the risk board has flagged ----------
// row: { attPct, trend, marksPct, overdue, weakSubject } where each number may be null. Returns the steps in the order to do them.
export function interventionFor(row) {
  const r = row || {};
  const low = (v, limit) => typeof v === 'number' && Number.isFinite(v) && v < limit;
  const lowAtt = low(r.attPct, 75); const veryLowAtt = low(r.attPct, 60);
  const falling = typeof r.trend === 'number' && r.trend <= -20 && !lowAtt;
  const lowMarks = low(r.marksPct, 40); const veryLowMarks = low(r.marksPct, 25);
  const owes = Number(r.overdue) > 0;
  const steps = [];
  if (lowAtt && lowMarks) steps.push({ who: 'Class teacher', step: 'Meet the family once and talk about both attendance and marks, so they hear one plan.' });
  else if (lowAtt) steps.push({ who: 'Class teacher', step: 'Call the family this week and ask what is keeping the student away.' });
  if (veryLowAtt) steps.push({ who: 'Principal', step: 'Invite the family to meet at school. Attendance is below 60%.' });
  if (falling) steps.push({ who: 'Class teacher', step: 'Have a short talk with the student. Attendance has been falling over the last two weeks.' });
  if (lowMarks) steps.push({ who: 'Subject teacher', step: r.weakSubject ? 'Arrange extra help in ' + r.weakSubject + ', the weakest subject, and a short practice plan.' : 'Arrange extra help in the weakest subject and a short practice plan.' });
  if (veryLowMarks && !lowAtt) steps.push({ who: 'Class teacher', step: 'Check whether the student is struggling to follow lessons (sitting, reading, eyesight) before adding more homework.' });
  if (owes) steps.push({ who: 'Owner or accountant', step: 'Send a fee reminder, and offer a part-payment plan if the family is finding it hard.' });
  if (steps.length >= 2 && !steps.some((s) => s.who === 'Principal')) steps.push({ who: 'Class teacher', step: 'Look at this student again after two weeks and note what changed.' });
  return steps;
}
export const interventionText = (row) => interventionFor(row).map((s, i) => (i + 1) + '. ' + s.who + ': ' + s.step).join(' ');

// ---------- 140: homework answers that look copied from each other ----------
export const SIM_MIN_WORDS = 8;
export const SIM_FLAG = 70;

export function wordsOf(text) {
  return String(text ?? '').toLowerCase().normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);
}
// Runs of three words. A short answer that is not even three words long counts as one run.
export function runsOf(words) {
  const out = new Set();
  if (!words.length) return out;
  if (words.length < 3) { out.add(words.join(' ')); return out; }
  for (let i = 0; i + 2 < words.length; i += 1) out.add(words[i] + ' ' + words[i + 1] + ' ' + words[i + 2]);
  return out;
}
// How much of the shorter answer appears in the other one, 0 to 100. Copying and then adding a few words still scores high.
export function similarity(a, b) {
  const wa = wordsOf(a); const wb = wordsOf(b);
  if (wa.length < SIM_MIN_WORDS || wb.length < SIM_MIN_WORDS) return null;
  const ra = runsOf(wa); const rb = runsOf(wb);
  let shared = 0;
  for (const run of ra) if (rb.has(run)) shared += 1;
  return Math.round((shared / Math.min(ra.size, rb.size)) * 100);
}
// subs: [{ id, homeworkId, homeworkTitle, studentId, studentName, answer }]. Pairs of different students on the same homework at or above the limit.
export function similarPairs(subs, limit = SIM_FLAG) {
  const byHomework = new Map();
  for (const s of Array.isArray(subs) ? subs : []) {
    if (!s || !s.homeworkId || !s.studentId) continue;
    const list = byHomework.get(s.homeworkId) ?? []; list.push(s); byHomework.set(s.homeworkId, list);
  }
  const out = [];
  for (const list of byHomework.values()) {
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
      if (list[i].studentId === list[j].studentId) continue;
      const pct = similarity(list[i].answer, list[j].answer);
      if (pct !== null && pct >= limit) out.push({ homeworkId: list[i].homeworkId, title: list[i].homeworkTitle ?? '', a: list[i].studentName, b: list[j].studentName, pct });
    }
  }
  return out.sort((x, y) => y.pct - x.pct || x.title.localeCompare(y.title) || x.a.localeCompare(y.a));
}
export const pairLine = (p) => p.a + ' and ' + p.b + ' on "' + p.title + '": ' + p.pct + '% of the shorter answer appears in the other' + (p.pct >= 95 ? ' (almost all of it matches)' : '') + '.';

// ---------- 138: online live classes ----------
// A free video room link is made for the class (no account needed), or the teacher pastes a Google Meet, Zoom or Teams link.
// AZIZ does not host video or store recordings: the teacher adds the recording link afterwards.
const LIVE_LINK = /^https:\/\/(meet\.jit\.si|meet\.google\.com|([a-z0-9-]+\.)?zoom\.us|teams\.microsoft\.com|teams\.live\.com)\/\S{1,250}$/;
const RECORDING_LINK = /^https:\/\/[^\s]{4,280}$/;
export const LIVE_EARLY_MIN = 10;

export const liveToken = (bytes) => Array.from(bytes).slice(0, 12).map((b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
// The room name has a long random part, so only people given the link can guess it.
export function liveRoom(schoolId, token) {
  const school = String(schoolId ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 24) || 'school';
  return 'aziz-' + school + '-' + String(token ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
}
export const liveLink = (room) => 'https://meet.jit.si/' + room;

export function validLive(f) {
  const x = f || {}; const errors = {};
  const title = String(x.title ?? '').trim();
  if (title.length < 1 || title.length > 100) errors.title = 'Give the class a title (up to 100 characters).';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(x.date ?? '')) || Number.isNaN(Date.parse(x.date))) errors.date = 'Choose the date.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(x.start ?? ''))) errors.start = 'Choose the start time.';
  const minutes = Number(x.minutes);
  if (!Number.isInteger(minutes) || minutes < 10 || minutes > 240) errors.minutes = 'Length must be 10 to 240 minutes.';
  if (!/^[a-z0-9-]{1,20}$/.test(String(x.classId ?? ''))) errors.classId = 'Choose a class.';
  if (!LIVE_LINK.test(String(x.link ?? ''))) errors.link = 'Use a meet.jit.si, Google Meet, Zoom or Teams link (https).';
  if (x.recording !== undefined && x.recording !== '' && !RECORDING_LINK.test(String(x.recording))) errors.recording = 'The recording link must start with https://.';
  const clean = { title, classId: x.classId, date: x.date, start: x.start, minutes, link: String(x.link ?? '').trim() };
  if (x.recording) clean.recording = String(x.recording).trim();
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

// upcoming (more than 10 minutes away), live (from 10 minutes before the start to the end), or ended. Times are India time.
export function liveState(live, nowMs) {
  const start = Date.parse(String(live && live.date) + 'T' + String(live && live.start) + ':00+05:30');
  const minutes = Number(live && live.minutes);
  if (!Number.isFinite(start) || !(minutes > 0)) return 'ended';
  if (nowMs < start - LIVE_EARLY_MIN * 60000) return 'upcoming';
  return nowMs <= start + minutes * 60000 ? 'live' : 'ended';
}
export const liveStateLabel = (state) => (state === 'live' ? 'Live now' : state === 'upcoming' ? 'Upcoming' : 'Ended');
// Newest first for finished classes, soonest first for the rest; live ones lead.
export function sortLive(list, nowMs) {
  const rank = { live: 0, upcoming: 1, ended: 2 };
  const key = (l) => l.date + 'T' + l.start;
  return [...list].sort((a, b) => { const sa = liveState(a, nowMs); const sb = liveState(b, nowMs); if (sa !== sb) return rank[sa] - rank[sb]; return sa === 'ended' ? (key(a) < key(b) ? 1 : -1) : (key(a) < key(b) ? -1 : 1); });
}
