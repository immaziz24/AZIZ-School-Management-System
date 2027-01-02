// Exam Hub server scorer (Volume 01 W066–W069; also used at Mark 07 submission so a submitted test never shows an invented result).
// Marks are counted in exact twelfths (−0.25 = −3/12, 2 × 1/3 = 8/12, 2 × 1/2 = 12/12 …) and divided only for display.
'use strict';
const T = 12; // every mark used by the template is a whole number of twelfths (keys have at most 4 correct choices)

// One question. sel = chosen option ids. Category I: +1 right, −0.25 wrong, 0 blank; several choices are invalid (treated as wrong).
// Category II: blank or any wrong choice 0; otherwise 2 × chosen correct ÷ all correct. Repeating a choice cannot add credit.
function scoreItem(category, key, sel) {
  const s = [...new Set((sel || []).map(String))]; const k = new Set(key || []);
  if (!s.length) return { t: 0, outcome: 'blank' };
  if (category === 'II') {
    if (!k.size) return { t: 0, outcome: 'wrong', invalidKey: true };
    if (s.some((x) => !k.has(x))) return { t: 0, outcome: 'wrong' };
    const t = (2 * T * s.length) / k.size; return { t, outcome: s.length === k.size ? 'correct' : 'partial' };
  }
  if (s.length !== 1) return { t: -3, outcome: 'wrong', invalidInput: true };
  return k.has(s[0]) ? { t: T, outcome: 'correct' } : { t: -3, outcome: 'wrong' };
}

// How a key counts (previous year papers, 2 Jan 2027). A key is a list of option ids, or a key record with authority and scoring:
//   normal  — a final board key (or an AZIZ mock key with no authority): scored as usual
//   credit  — withdrawn by the board with marks to all: full marks whatever the response, never an error
//   held    — editorial, unresolved, or a withdrawal whose award policy is unknown: not scored (a null score, never zero)
function policyOf(k) {
  if (Array.isArray(k)) return { ids: k, mode: 'normal' };
  const x = k || {}; const ids = Array.isArray(x.correctOptionIds) ? x.correctOptionIds : [];
  if (x.authority === 'withdrawn' && x.scoring === 'credit_all') return { ids, mode: 'credit' };
  // aziz: the AZIZ answer key where WBJEEB published none (owner decision). Scored like a final key, labelled as AZIZ's.
  if ((!x.scoring || x.scoring === 'normal') && (!x.authority || x.authority === 'board_final' || x.authority === 'aziz')) return { ids, mode: 'normal' };
  return { ids, mode: 'held', provisional: x.authority === 'editorial' && ids.length > 0 };
}

// items: [{ id, subject, topic, category, marks }]; keys: Map id → correctOptionIds or key record; responses: { id: { s: [...] } }
function scoreAttempt(items, keys, responses) {
  const out = { totalT: 0, attempted: 0, fullyCorrect: 0, partial: 0, wrong: 0, blank: 0, penaltyT: 0, subjects: {}, topics: {}, perItem: {},
    held: 0, credited: 0, resolvedMaxT: 0, provisionalT: 0, provisionalChecked: 0 };
  for (const it of items) {
    const r = (responses || {})[it.id]; const pol = policyOf(keys.get(it.id)); const maxT = T * (Number(it.marks) || (it.category === 'II' ? 2 : 1));
    if (pol.mode === 'credit') { out.totalT += maxT; out.resolvedMaxT += maxT; out.credited += 1; out.perItem[it.id] = { t: maxT, outcome: 'credit' }; continue; }
    if (pol.mode === 'held') { out.held += 1; let p = null;
      if (pol.provisional) { p = scoreItem(it.category, pol.ids, r && r.s); out.provisionalT += p.t; out.provisionalChecked += 1; }
      out.perItem[it.id] = { t: 0, outcome: 'held', provisional: p ? { t: p.t, outcome: p.outcome } : null }; continue; }
    const x = scoreItem(it.category, pol.ids, r && r.s); out.resolvedMaxT += maxT;
    out.totalT += x.t; out.perItem[it.id] = { t: x.t, outcome: x.outcome };
    const sub = (out.subjects[it.subject] = out.subjects[it.subject] || { attempted: 0, fullyCorrect: 0, partial: 0, wrong: 0, blank: 0, marksT: 0 });
    const top = (out.topics[it.subject + '/' + it.topic] = out.topics[it.subject + '/' + it.topic] || { attempted: 0, wrong: 0, partial: 0 });
    sub.marksT += x.t;
    if (x.outcome === 'blank') { out.blank += 1; sub.blank += 1; continue; }
    out.attempted += 1; sub.attempted += 1; top.attempted += 1;
    if (x.outcome === 'correct') { out.fullyCorrect += 1; sub.fullyCorrect += 1; } else if (x.outcome === 'partial') { out.partial += 1; sub.partial += 1; top.partial += 1; } else { out.wrong += 1; sub.wrong += 1; top.wrong += 1; if (x.t < 0) out.penaltyT += -x.t; }
  }
  out.score = out.totalT / T; out.penalty = out.penaltyT / T; out.resolvedMax = out.resolvedMaxT / T;
  // With held questions the official score covers only the resolved ones; a provisional score (AZIZ-worked keys) is labelled apart.
  out.provisionalScore = out.provisionalChecked ? (out.totalT + out.provisionalT) / T : null;
  for (const s of Object.values(out.subjects)) s.marks = s.marksT / T;
  return out;
}
const display = (x) => (Math.round(x * 100) / 100).toFixed(2); // round only the final display

module.exports = { scoreItem, scoreAttempt, policyOf, display, T };
