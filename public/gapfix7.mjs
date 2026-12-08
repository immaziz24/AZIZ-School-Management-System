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
