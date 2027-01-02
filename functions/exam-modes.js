// Exam Hub — Website & Database Volume 01, Mark 05 (W033–W042): ten practice modes served by one selection engine.
// Pure rules: given the published bank, the published papers and the learner's own history, choose the questions for one attempt
// and record why (the selection policy). Nothing here writes; nothing here returns question text or answers.
//
// Bank records (server-only, no Firestore rules):
//   examItems/{itemId}      { examId, subject, chapter, topic, difficulty: easy|medium|hard, category: I|II, status: published|…,
//                             clearedFor: ['practice', 'previousYear'], version }
//   paperVersions/{id}      { examId, mode: fullMock|previousYear|live, status: published, title, itemIds (ordered), minutes, maxScore,
//                             blueprintId, publishedAtMs, year, shift, version, clearedForUse, marking,
//                             live: startAtMs (join opens), cutoffAtMs (final join), endAtMs (last submission), resultReleaseAtMs }
//   examRevisionItems/{id}  { uid, examId, itemId, reason: wrong|partial, mastered }   examBookmarks/{id} { uid, examId, itemId }
'use strict';
const { SUBJECTS, BLUEPRINTS, dayIST, paperProblems } = require('./exam-stats');

const MODES = ['fullMock', 'subject', 'chapter', 'topic', 'previousYear', 'daily', 'live', 'custom', 'weakness', 'revision'];
const RANKED = new Set(['live']); // practice scores stay out of competitive rankings
const CAT_MARKS = { I: 1, II: 2 }; // W043: Life Science 30 × Cat I + 10 × Cat II = 50 marks
const DIFFICULTY = ['easy', 'medium', 'hard'];
const SUBJECT_KEYS = SUBJECTS.map(([k]) => k);
const DAILY_COUNT = 5;
const MAX_COUNT = 100;
const nameOf = (k) => (SUBJECTS.find(([x]) => x === k) || [k, k])[1];
const num = (x) => (Number.isFinite(Number(x)) ? Number(x) : 0);
const str = (x, n = 80) => String(x == null ? '' : x).trim().slice(0, n);

// A question can be used only when it is published for this exam and cleared for this kind of use.
function usable(item, examId, use = 'practice') {
  return !!item && item.examId === examId && item.status === 'published' && Array.isArray(item.clearedFor) && item.clearedFor.includes(use);
}
const marksOf = (items) => items.reduce((s, it) => s + (CAT_MARKS[it.category] || 1), 0);

// Deterministic shuffle (same seed → same order) so a selection can be repeated and audited. Distinct ids only.
function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { let a = hash(seed); return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function distinct(items) { const seen = new Set(); return items.filter((it) => it && it.id && !seen.has(it.id) && seen.add(it.id)); }
function sample(pool, n, seed) {
  const a = distinct(pool).slice().sort((x, y) => (x.id < y.id ? -1 : 1)); const r = rng(seed);
  for (let i = a.length - 1; i > 0; i -= 1) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a.slice(0, n);
}

// The pace of the approved template (90 minutes for 100 questions) sets practice time, never less than 2 minutes.
const minutesFor = (examId, count) => { const bp = BLUEPRINTS[examId] || { minutes: 90, questions: 100 }; return Math.max(2, Math.ceil((count * bp.minutes) / bp.questions)); };

const fail = (code, message, extra) => ({ ok: false, code, message, ...(extra || {}) });

// Acceptance: a request for more distinct questions than the pool holds offers the pool size or a filter change — never filler.
function fromPool(pool, requested, seed) {
  const p = distinct(pool);
  if (!p.length) return fail('empty', 'No published question matches these choices yet. Change the filters or try again later.', { available: 0 });
  if (requested > p.length) return fail('shortfall', 'Only ' + p.length + ' question' + (p.length > 1 ? 's' : '') + ' match. Use ' + p.length + ' or change the filters.', { available: p.length, requested, offer: p.length });
  return { ok: true, items: sample(p, requested, seed) };
}
function countOf(input, dflt) { const n = Math.floor(num(input && input.count) || dflt); return n >= 1 && n <= MAX_COUNT ? n : null; }

// Topic weakness from the learner's own submitted attempts (attempt.topics = { 'subject/topic': { attempted, wrong, partial } }).
function topicStats(attempts, examId) {
  const out = {};
  for (const a of attempts || []) {
    if (!a || a.examId !== examId || a.status !== 'submitted' || a.voided === true) continue;
    for (const [k, v] of Object.entries(a.topics || {})) { const t = (out[k] = out[k] || { key: k, attempted: 0, wrong: 0, partial: 0 }); t.attempted += num(v.attempted); t.wrong += num(v.wrong); t.partial += num(v.partial); }
  }
  return Object.values(out);
}
function weakTopics(stats) {
  return stats.filter((t) => t.attempted >= 5).map((t) => ({ ...t, rate: (t.wrong + 0.5 * t.partial) / t.attempted }))
    .filter((t) => t.rate > 0).sort((x, y) => y.rate - x.rate || y.attempted - x.attempted).slice(0, 3);
}

/**
 * Choose questions for one attempt. ctx = { examId, uid, nowMs, items (bank for this exam), papers (published papers),
 * attempts (the learner's own), revisionItems, bookmarks }. Returns { ok, itemIds, maxScore, minutes, ranked, policy, title, … }.
 */
function select(mode, input, ctx) {
  const { examId, uid, nowMs } = ctx; const inp = input || {}; const bp = BLUEPRINTS[examId];
  if (!MODES.includes(mode)) return fail('mode', 'Unknown practice mode.');
  const practice = (ctx.items || []).filter((it) => usable(it, examId, 'practice'));
  const byId = new Map((ctx.items || []).map((it) => [it.id, it]));
  const papers = (ctx.papers || []).filter((p) => p && p.examId === examId && p.status === 'published');
  const done = (sel, policy, extra) => {
    const items = sel.items; const maxScore = num(extra && extra.maxScore) || marksOf(items);
    return { ok: true, mode, ranked: RANKED.has(mode), itemIds: items.map((x) => x.id), count: items.length, maxScore,
      minutes: num(extra && extra.minutes) || minutesFor(examId, items.length), title: (extra && extra.title) || '', policy: { mode, ...policy, served: items.length }, ...(extra && extra.more) };
  };
  const paperItems = (p, use) => { const its = (p.itemIds || []).map((id) => byId.get(id)); return its.every((it) => usable(it, examId, use)) ? its : null; };

  if (mode === 'fullMock') { // W033: the current approved template, its time limit, the same published order for comparable attempts
    // The learner picks one of the published sets (Practice Set 01, 02 …); without a choice, the newest.
    const fulls = papers.filter((x) => x.mode === 'fullMock' && bp && x.blueprintId === bp.id).sort((x, y) => num(y.publishedAtMs) - num(x.publishedAtMs));
    const p = inp.paperVersionId ? fulls.find((x) => x.id === str(inp.paperVersionId)) : fulls[0];
    if (inp.paperVersionId && !p) return fail('empty', 'This practice set is not available.');
    if (!p) return fail('empty', 'No full mock is published for the current pattern yet.', { available: 0 });
    const its = paperItems(p, 'practice');
    // Owner 2 Jan 2027: a set can be taken again. A reattempt points at the first attempt; the first score stays the one that counts.
    const prior = ownSubmitted(ctx, p.id); const again = prior.length ? { retryOf: prior[0].id, attemptNo: prior.length + 1 } : {};
    if (!its || its.length !== bp.questions || paperProblems(p.itemIds, byId, bp).length) return fail('incomplete', 'The published full mock is incomplete or does not follow the template, so it cannot be started. Please tell support.');
    return done({ items: its }, { kind: 'fixed-paper', paperVersionId: p.id, blueprintId: bp.id, order: 'published', requested: bp.questions },
      { maxScore: num(p.maxScore) || bp.maxScore, minutes: num(p.minutes) || bp.minutes, title: str(p.title) || 'Full mock', more: { paperVersionId: p.id, blueprintId: bp.id, ...again } });
  }

  if (mode === 'previousYear') { // W037: year, shift and version; historical order and marking; only material cleared for this use
    const p = papers.find((x) => x.mode === 'previousYear' && x.id === str(inp.paperVersionId));
    if (!p) return fail('empty', 'Choose a published previous year paper.');
    if (p.clearedForUse !== true) return fail('not-cleared', 'This paper is not cleared for practice use.');
    const its = paperItems(p, 'previousYear'); if (!its || !its.length) return fail('incomplete', 'This paper is incomplete, so it cannot be started.');
    return pyqChoice(p, its, inp, ctx, done);
  }

  if (mode === 'live') { // W039: join window, final cutoff, results release; one eligible ranked attempt per person per event
    const p = papers.find((x) => x.mode === 'live' && x.id === str(inp.eventId));
    if (!p) return fail('empty', 'This live examination is not published.');
    if (nowMs < num(p.startAtMs)) return fail('not-open', 'Joining opens at the start time.', { startAtMs: num(p.startAtMs) });
    if (nowMs >= num(p.cutoffAtMs)) return fail('closed', 'The final joining time has passed.', { cutoffAtMs: num(p.cutoffAtMs) });
    const its = paperItems(p, 'practice'); if (!its || !its.length) return fail('incomplete', 'This live paper is incomplete.');
    const minutes = num(p.minutes) || minutesFor(examId, its.length);
    return done({ items: its }, { kind: 'live-event', eventId: p.id, order: 'published', joinOpensAtMs: num(p.startAtMs), cutoffAtMs: num(p.cutoffAtMs), endAtMs: num(p.endAtMs), resultReleaseAtMs: num(p.resultReleaseAtMs), requested: its.length },
      { maxScore: num(p.maxScore) || marksOf(its), minutes, title: str(p.title) || 'Live examination',
        more: { eventId: p.id, attemptKey: 'live_' + p.id + '_' + uid, deadlineCapMs: num(p.endAtMs) || nowMs + minutes * 60000, resultReleaseAtMs: num(p.resultReleaseAtMs) } });
  }

  if (mode === 'subject') { // W034: one subject and a count; the pool and the real maximum are shown before starting
    const s = str(inp.subject); if (!SUBJECT_KEYS.includes(s)) return fail('subject', 'Choose a subject.');
    const n = countOf(inp, 20); if (!n) return fail('count', 'Choose between 1 and ' + MAX_COUNT + ' questions.');
    const sel = fromPool(practice.filter((it) => it.subject === s), n, [uid, mode, s, nowMs].join('|')); if (!sel.ok) return sel;
    return done(sel, { kind: 'random-pool', filters: { subject: s }, requested: n, poolSize: distinct(practice.filter((it) => it.subject === s)).length }, { title: nameOf(s) + ' test' });
  }

  if (mode === 'chapter') { // W035: a chapter within a subject, linked to the matching syllabus node
    const s = str(inp.subject); const c = str(inp.chapter); if (!SUBJECT_KEYS.includes(s) || !c) return fail('chapter', 'Choose a subject and a chapter.');
    const n = countOf(inp, 15); if (!n) return fail('count', 'Choose between 1 and ' + MAX_COUNT + ' questions.');
    const pool = practice.filter((it) => it.subject === s && it.chapter === c); const sel = fromPool(pool, n, [uid, mode, s, c, nowMs].join('|')); if (!sel.ok) return sel;
    return done(sel, { kind: 'random-pool', filters: { subject: s, chapter: c }, syllabusNode: s + '/' + c, requested: n, poolSize: distinct(pool).length }, { title: c + ' · ' + nameOf(s) });
  }

  if (mode === 'topic') { // W036: a subtopic and difficulty; unpublished items out; no repeat within the run
    const s = str(inp.subject); const c = str(inp.chapter); const t = str(inp.topic); const dif = str(inp.difficulty);
    if (!SUBJECT_KEYS.includes(s) || !t) return fail('topic', 'Choose a subject and a topic.');
    if (dif && !DIFFICULTY.includes(dif)) return fail('difficulty', 'Choose easy, medium or hard.');
    const n = countOf(inp, 10); if (!n) return fail('count', 'Choose between 1 and ' + MAX_COUNT + ' questions.');
    const pool = practice.filter((it) => it.subject === s && (!c || it.chapter === c) && it.topic === t && (!dif || it.difficulty === dif));
    const sel = fromPool(pool, n, [uid, mode, s, t, dif, nowMs].join('|')); if (!sel.ok) return sel;
    return done(sel, { kind: 'random-pool', filters: { subject: s, chapter: c || null, topic: t, difficulty: dif || 'any' }, syllabusNode: s + '/' + (c || '') + '/' + t, requested: n, poolSize: distinct(pool).length }, { title: t + ' · ' + nameOf(s) });
  }

  if (mode === 'daily') { // W038: a short daily selection with an IST reset, the same for everyone that day; counted once
    const date = dayIST(nowMs); const dc = num(ctx.dailyCount) || DAILY_COUNT; const sel = fromPool(practice, dc, examId + '|daily|' + date); if (!sel.ok) return sel;
    return done(sel, { kind: 'daily', date, requested: dc, poolSize: distinct(practice).length }, { title: 'Daily practice · ' + date, more: { date, attemptKey: 'daily_' + uid + '_' + date } });
  }

  if (mode === 'custom') { // W040: subjects, chapters, count, difficulty and duration; the pool size is shown and shortfalls offered
    const subs = (Array.isArray(inp.subjects) ? inp.subjects : []).map((x) => str(x)).filter((x) => SUBJECT_KEYS.includes(x));
    const chs = (Array.isArray(inp.chapters) ? inp.chapters : []).map((x) => str(x)).filter(Boolean).slice(0, 40);
    const difs = (Array.isArray(inp.difficulty) ? inp.difficulty : []).map((x) => str(x)).filter((x) => DIFFICULTY.includes(x));
    if (!subs.length) return fail('subjects', 'Choose at least one subject.');
    const n = countOf(inp, 25); if (!n) return fail('count', 'Choose between 1 and ' + MAX_COUNT + ' questions.');
    const minutes = Math.floor(num(inp.minutes)); if (minutes && (minutes < 5 || minutes > 180)) return fail('minutes', 'Choose a duration between 5 and 180 minutes.');
    const pool = practice.filter((it) => subs.includes(it.subject) && (!chs.length || chs.includes(it.chapter)) && (!difs.length || difs.includes(it.difficulty)));
    const sel = fromPool(pool, n, [uid, mode, subs, chs, difs, nowMs].join('|')); if (!sel.ok) return sel;
    return done(sel, { kind: 'random-pool', filters: { subjects: subs, chapters: chs, difficulty: difs.length ? difs : ['any'] }, requested: n, poolSize: distinct(pool).length, minutesChosen: minutes || null },
      { minutes: minutes || undefined, title: 'Custom test' });
  }

  if (mode === 'weakness') { // W041: weak topics ranked by errors and sample size; a diagnostic when evidence is sparse; reasons shown
    const n = countOf(inp, 20); if (!n) return fail('count', 'Choose between 1 and ' + MAX_COUNT + ' questions.');
    const stats = topicStats(ctx.attempts, examId); const answered = stats.reduce((s, t) => s + t.attempted, 0); const weak = weakTopics(stats);
    if (answered < 30 || !weak.length) { // diagnostic: an even spread over the six subjects
      const per = Math.max(1, Math.floor(n / SUBJECT_KEYS.length)); let items = [];
      for (const s of SUBJECT_KEYS) items = items.concat(sample(practice.filter((it) => it.subject === s), per, [uid, 'diag', s, nowMs].join('|')));
      if (!items.length) return fail('empty', 'No published question is available for a diagnostic yet.', { available: 0 });
      return done({ items: distinct(items) }, { kind: 'diagnostic', reasons: ['Not enough answers yet (' + answered + ' so far) to find weak topics, so this is a short diagnostic across all six subjects.'], requested: n },
        { title: 'Diagnostic test', more: { diagnostic: true } });
    }
    const keys = weak.map((t) => t.key); const pool = practice.filter((it) => keys.includes(it.subject + '/' + it.topic));
    const sel = fromPool(pool, n, [uid, mode, keys, nowMs].join('|')); if (!sel.ok) return sel;
    const reasons = weak.map((t) => { const [s, top] = t.key.split('/'); return nameOf(s) + ' · ' + top + ': ' + t.wrong + ' wrong' + (t.partial ? ', ' + t.partial + ' partly right' : '') + ' of ' + t.attempted + ' answers'; });
    return done(sel, { kind: 'weakness', topics: keys, reasons, requested: n, poolSize: distinct(pool).length }, { title: 'Weakness test', more: { reasons } });
  }

  // mode === 'revision' — W042: wrong, partly right and bookmarked items, filtered; mastered items are left out (scores stay)
  const want = (Array.isArray(inp.sources) && inp.sources.length ? inp.sources : ['wrong', 'partial', 'bookmark']).filter((x) => ['wrong', 'partial', 'bookmark'].includes(x));
  const s = str(inp.subject);
  const ids = new Set();
  for (const r of ctx.revisionItems || []) if (r && r.uid === uid && r.examId === examId && r.mastered !== true && want.includes(r.reason)) ids.add(r.itemId);
  if (want.includes('bookmark')) for (const b of ctx.bookmarks || []) if (b && b.uid === uid && b.examId === examId) ids.add(b.itemId);
  const pool = [...ids].map((id) => byId.get(id)).filter((it) => usable(it, examId, 'practice') && (!s || it.subject === s));
  const n = countOf(inp, Math.min(20, pool.length || 20)); if (!n) return fail('count', 'Choose between 1 and ' + MAX_COUNT + ' questions.');
  const sel = fromPool(pool, n, [uid, mode, want, s, nowMs].join('|')); if (!sel.ok) return sel;
  return done(sel, { kind: 'revision', filters: { sources: want, subject: s || null }, requested: n, poolSize: pool.length }, { title: 'Revision test' });
}

// What the learner can choose before starting (W034/W040: the pool and the real maximum). Counts only; no question content.
// The learner's own submitted attempts at one paper, oldest first (draft previews and voided attempts left out).
function ownSubmitted(ctx, paperId) {
  return (ctx.attempts || []).filter((a) => a && a.uid === ctx.uid && a.paperVersionId === paperId && a.status === 'submitted' && a.preview !== true && a.voided !== true)
    .sort((x, y) => num(x.submittedAtMs) - num(y.submittedAtMs));
}
// Owner 2 Jan 2027: a previous year paper runs in Exam mode (timed, scored at the end, reattempts kept apart) or Practice mode
// (owner 2 Jan 2027 night: the paper's own time, answers shown only after submission like Exam mode, never a first attempt). The printed order and marking never change.
const PRACTICE_MINUTES = 24 * 60;
function pyqChoice(p, its, inp, ctx, done, preview) {
  const practice = inp.practice === true; const prior = ownSubmitted(ctx, p.id).filter((a) => !(a.policy && a.policy.practice));
  const again = !practice && !preview && prior.length ? { retryOf: prior[0].id, attemptNo: prior.length + 1 } : {};
  const title = (preview ? 'Preview · ' : '') + (str(p.title) || ('Previous year ' + num(p.year))) + (practice ? ' · Practice' : '');
  return done({ items: its }, { kind: 'fixed-paper', paperVersionId: p.id, year: num(p.year), shift: p.shift ? String(p.shift) : '', version: String(p.version || ''), order: 'historical', marking: p.marking || null,
    requested: its.length, keyStatus: str(p.keyStatus, 20) || 'official', held: num(p.held), withdrawn: num(p.withdrawn), practice, delivery: str(p.delivery, 10) || 'text', ...(preview ? { kind: 'draft-preview' } : {}) },
    { maxScore: num(p.maxScore) || marksOf(its), minutes: num(p.minutes) || minutesFor(examId0(p), its.length), title, more: { paperVersionId: p.id, ...again, ...(preview ? { preview: true } : {}) } });
}
const examId0 = (p) => p.examId;
// One line per paper for the Previous Year Papers page: the learner's own Exam mode attempts (first, best, latest) and practice count.
function pyqCard(p, ctx) {
  const at = ownSubmitted(ctx, p.id); const exam = at.filter((a) => !(a.policy && a.policy.practice)); const one = (a, i) => a ? { id: a.id, score: num(a.score), held: num(a.held), atMs: num(a.submittedAtMs), n: i } : null;
  const best = exam.reduce((b, a) => (!b || num(a.score) > num(b.score) ? a : b), null);
  return { id: p.id, title: str(p.title), year: num(p.year), shift: p.shift ? num(p.shift) : null, bookletSeries: str(p.bookletSeries, 2), version: num(p.version) || 1, questions: (p.itemIds || []).length, maxScore: num(p.maxScore),
    minutes: num(p.minutes), keyStatus: str(p.keyStatus, 20) || 'official', held: num(p.held), withdrawn: num(p.withdrawn), delivery: str(p.delivery, 10) || 'text',
    attempts: exam.length, practices: at.length - exam.length, first: one(exam[0], 1), best: best ? one(best, exam.indexOf(best) + 1) : null, last: exam.length > 1 ? one(exam[exam.length - 1], exam.length) : null,
    lastPractice: one(at.filter((a) => a.policy && a.policy.practice).slice(-1)[0], 0) };
}
function options(ctx) {
  const { examId, uid, nowMs } = ctx; const practice = (ctx.items || []).filter((it) => usable(it, examId, 'practice'));
  const papers = (ctx.papers || []).filter((p) => p && p.examId === examId && p.status === 'published'); const bp = BLUEPRINTS[examId];
  const subjects = SUBJECTS.map(([key, name]) => {
    const its = practice.filter((it) => it.subject === key); const chapters = {};
    for (const it of its) { const c = (chapters[it.chapter] = chapters[it.chapter] || { name: it.chapter, count: 0, topics: {} }); c.count += 1; c.topics[it.topic] = (c.topics[it.topic] || 0) + 1; }
    return { key, name, count: its.length, maxScore: marksOf(its), difficulty: Object.fromEntries(DIFFICULTY.map((d) => [d, its.filter((it) => it.difficulty === d).length])),
      chapters: Object.values(chapters).map((c) => ({ name: c.name, count: c.count, topics: Object.entries(c.topics).map(([name, count]) => ({ name, count })) })) };
  });
  const full = papers.filter((x) => x.mode === 'fullMock' && bp && x.blueprintId === bp.id);
  const live = papers.filter((x) => x.mode === 'live' && num(x.endAtMs) > nowMs).sort((x, y) => num(x.startAtMs) - num(y.startAtMs))
    .map((p) => ({ id: p.id, title: str(p.title) || 'Live examination', startAtMs: num(p.startAtMs), cutoffAtMs: num(p.cutoffAtMs), endAtMs: num(p.endAtMs), resultReleaseAtMs: num(p.resultReleaseAtMs), open: nowMs >= num(p.startAtMs) && nowMs < num(p.cutoffAtMs) }));
  const previous = papers.filter((x) => x.mode === 'previousYear' && x.clearedForUse === true).sort((x, y) => num(y.year) - num(x.year) || num(x.shift) - num(y.shift))
    .map((p) => pyqCard(p, ctx));
  const rev = { wrong: 0, partial: 0, bookmark: 0 };
  for (const r of ctx.revisionItems || []) if (r && r.uid === uid && r.examId === examId && r.mastered !== true && rev[r.reason] !== undefined) rev[r.reason] += 1;
  for (const b of ctx.bookmarks || []) if (b && b.uid === uid && b.examId === examId) rev.bookmark += 1;
  const stats = topicStats(ctx.attempts, examId);
  return { examId, total: practice.length, subjects, difficulty: DIFFICULTY, maxCount: MAX_COUNT, dailyCount: num(ctx.dailyCount) || DAILY_COUNT, today: dayIST(nowMs),
    fullMock: { available: full.length > 0, questions: bp ? bp.questions : 0, maxScore: bp ? bp.maxScore : 0, minutes: bp ? bp.minutes : 0,
      sets: full.map((p) => { const at = ownSubmitted(ctx, p.id); const one = (a, i) => ({ id: a.id, score: num(a.score), atMs: num(a.submittedAtMs), n: i + 1 });
        return { id: p.id, title: str(p.title) || p.id, attempts: at.length, first: at.length ? one(at[0], 0) : null, last: at.length > 1 ? one(at[at.length - 1], at.length - 1) : null }; })
        .sort((a, b) => (a.title < b.title ? -1 : 1)) },
    previous, live, revision: rev, weakness: { answered: stats.reduce((s, t) => s + t.attempted, 0), diagnostic: stats.reduce((s, t) => s + t.attempted, 0) < 30 || !weakTopics(stats).length } };
}

module.exports = { ownSubmitted, pyqChoice, pyqCard, PRACTICE_MINUTES, MODES, RANKED, CAT_MARKS, DIFFICULTY, DAILY_COUNT, MAX_COUNT, usable, marksOf, sample, distinct, fromPool, topicStats, weakTopics, select, options, minutesFor };
