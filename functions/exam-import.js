// Exam Hub — importing the owner's practice papers as hidden drafts (owner decision 31 Dec 2026, Volume 01 Mark 07 batch).
// Pure checks and mapping. A paper file (questions, no answers) is joined with its private file (keys, Bengali explanations,
// topic, difficulty) by paperId, version and questionId. Everything is stored as status "draft": nothing becomes visible to
// learners until a paper is reviewed and released (Mark 12). Keys and explanations go to server-only examKeys.
'use strict';
const { BLUEPRINTS, SUBJECTS } = require('./exam-stats');

const SUBJECT_KEY = Object.fromEntries(SUBJECTS.map(([k, n]) => [n, k]));
const OPTION_IDS = ['A', 'B', 'C', 'D'];
const DIFF = ['easy', 'medium', 'hard'];
const str = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
const itemIdOf = (questionId, version) => questionId + '-v' + version;
const paperDocId = (paperId, version) => paperId + '-v' + version;

// Returns { ok, problems[], paper, items[], keys[] } for one paper + private pair. Problems are plain sentences for the owner.
function checkPair(paper, priv, examId = 'wb-anm-gnm') {
  const P = []; const bp = BLUEPRINTS[examId];
  if (!paper || typeof paper !== 'object' || !Array.isArray(paper.questions)) return { ok: false, problems: ['The paper file has no questions list.'] };
  if (!priv || typeof priv !== 'object' || !Array.isArray(priv.solutions)) return { ok: false, problems: ['The key file has no solutions list.'] };
  const pid = str(paper.paperId, 40); const ver = Number(paper.version);
  if (!/^[A-Z0-9-]{3,40}$/.test(pid)) P.push('The paper ID is missing or invalid.');
  if (!Number.isInteger(ver) || ver < 1) P.push('The paper version must be a whole number from 1.');
  if (priv.paperId !== paper.paperId || Number(priv.version) !== ver) P.push('The key file belongs to ' + priv.paperId + ' v' + priv.version + ', not ' + pid + ' v' + ver + '.');
  if (paper.questions.length !== bp.questions) P.push('The paper has ' + paper.questions.length + ' questions; the template needs ' + bp.questions + '.');
  if (Number(paper.maxMarks) !== bp.maxScore) P.push('The paper says ' + paper.maxMarks + ' marks; the template has ' + bp.maxScore + '.');
  if (Number(paper.durationSeconds) !== bp.minutes * 60) P.push('The paper lasts ' + paper.durationSeconds + ' seconds; the template has ' + bp.minutes * 60 + '.');
  const keyOf = new Map(); const seenK = new Set();
  for (const s of priv.solutions) { if (seenK.has(s.questionId)) P.push('Key for ' + s.questionId + ' appears twice.'); seenK.add(s.questionId); keyOf.set(s.questionId, s); }
  const seen = new Set(); const items = []; const keys = [];
  paper.questions.forEach((q, i) => {
    const n = i + 1; const tag = 'Q' + n + ' (' + (q && q.questionId) + ')';
    if (!q || !q.questionId) { P.push('Q' + n + ' has no question ID.'); return; }
    if (seen.has(q.questionId)) P.push(tag + ' is a duplicate ID.'); seen.add(q.questionId);
    if (!String(q.questionId).startsWith(pid + '-')) P.push(tag + ' does not belong to ' + pid + '.');
    if (Number(q.number) !== n) P.push(tag + ' is numbered ' + q.number + '.');
    const sec = bp.sections.find((x) => n >= x.from && n <= x.to); const subject = SUBJECT_KEY[q.subject];
    const cat = sec.catII && n >= sec.catII[0] && n <= sec.catII[1] ? 'II' : 'I';
    if (subject !== sec.subject) P.push(tag + ' is ' + q.subject + '; the template needs ' + sec.name + '.');
    if ((cat === 'II' ? 2 : 1) !== Number(q.category)) P.push(tag + ' is Category ' + q.category + '; the template needs Category ' + cat + '.');
    if ((cat === 'II' ? 'multiple' : 'single') !== q.selection) P.push(tag + ' has selection "' + q.selection + '".');
    if ((cat === 'II' ? 2 : 1) !== Number(q.maxMarks)) P.push(tag + ' is worth ' + q.maxMarks + ' marks.');
    if (!str(q.en, 4000)) P.push(tag + ' has no English text.');
    const bnNeeded = !sec.englishOnly;
    if (bnNeeded && !str(q.bn, 4000)) P.push(tag + ' has no Bengali text.');
    const opts = Array.isArray(q.options) ? q.options : [];
    if (opts.length !== 4 || opts.map((o) => o.id).join('') !== 'ABCD') P.push(tag + ' must have options A, B, C and D in order.');
    if (new Set(opts.map((o) => str(o.en, 1000))).size !== opts.length) P.push(tag + ' has two options with the same English text.'); // case matters (genotypes Tt and TT)
    for (const o of opts) { if (!str(o.en, 1000)) P.push(tag + ' option ' + o.id + ' has no English text.'); if (bnNeeded && !str(o.bn, 1000)) P.push(tag + ' option ' + o.id + ' has no Bengali text.'); }
    if (q.figure && !(q.figure.type === 'squareGrid' && Number.isInteger(q.figure.rows) && Number.isInteger(q.figure.columns) && q.figure.rows >= 1 && q.figure.rows <= 20 && q.figure.columns >= 1 && q.figure.columns <= 20)) P.push(tag + ' has a figure this screen cannot draw.');
    const k = keyOf.get(q.questionId);
    if (!k) { P.push(tag + ' has no key.'); return; }
    const correct = Array.isArray(k.correctOptionIds) ? k.correctOptionIds : [];
    if (!correct.length || correct.some((c) => !OPTION_IDS.includes(c)) || new Set(correct).size !== correct.length) P.push(tag + ' has an invalid key.');
    if (cat === 'I' && correct.length !== 1) P.push(tag + ' is single-answer but its key has ' + correct.length + ' answers.');
    if (!DIFF.includes(k.difficulty)) P.push(tag + ' has no difficulty.');
    if (!str(k.topic, 120)) P.push(tag + ' has no topic.');
    const id = itemIdOf(q.questionId, ver);
    items.push({ id, data: { examId, paperId: pid, paperVersion: ver, questionId: q.questionId, number: n, subject, chapter: str(k.topic, 120), topic: str(k.topic, 120), difficulty: k.difficulty,
      category: cat, marks: cat === 'II' ? 2 : 1, selection: q.selection, en: str(q.en, 4000), bn: sec.englishOnly ? '' : str(q.bn, 4000),
      options: opts.map((o) => ({ id: o.id, en: str(o.en, 1000), bn: sec.englishOnly ? '' : str(o.bn, 1000) })), figure: q.figure || null, status: 'draft', clearedFor: ['practice'] } });
    keys.push({ id, data: { examId, paperId: pid, paperVersion: ver, questionId: q.questionId, correctOptionIds: correct.slice().sort(), explanationBn: str(k.explanationBn, 4000), explanationEn: str(k.explanationEn, 4000), topic: str(k.topic, 120), difficulty: k.difficulty, format: str(k.format, 60) } });
  });
  for (const id of seenK) if (!seen.has(id)) P.push('Key ' + id + ' has no question in the paper.');
  return { ok: P.length === 0, problems: P.slice(0, 50), problemCount: P.length,
    paper: { id: paperDocId(pid, ver), data: { examId, paperId: pid, version: ver, title: str(paper.title, 80), mode: 'fullMock', status: 'draft', blueprintId: bp.id, minutes: bp.minutes, maxScore: bp.maxScore, itemIds: items.map((x) => x.id) } },
    items, keys };
}

module.exports = { checkPair, itemIdOf, paperDocId, SUBJECT_KEY };

// Server side (owner only): dry run, import as hidden drafts, list, undo a batch, and choose which logins may preview drafts.
function makeExamAdmin({ db, Timestamp, getAuth, FieldValue }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clean = (x) => { const { importBatch, importedAtMs, ...rest } = x || {}; return rest; };
  async function plan(paper, priv) {
    const r = checkPair(paper, priv); if (!r.ok && !r.paper) return { ok: false, problems: r.problems };
    const refs = [db.doc('paperVersions/' + r.paper.id)].concat(r.items.map((x) => db.doc('examItems/' + x.id)), r.keys.map((x) => db.doc('examKeys/' + x.id)));
    const snaps = r.problems.length ? [] : await db.getAll(...refs);
    const old = snaps[0]; const counts = { create: 0, same: 0, update: 0 };
    const released = old && old.exists && old.data().status !== 'draft';
    snaps.forEach((s, i) => { const want = i === 0 ? r.paper.data : i <= r.items.length ? r.items[i - 1].data : r.keys[i - 1 - r.items.length].data;
      if (!s.exists) counts.create += 1; else if (same(clean(s.data()), want)) counts.same += 1; else counts.update += 1; });
    const problems = r.problems.slice(); if (released) problems.push(r.paper.id + ' is already released, so this file can never overwrite it. Give the changed paper a new version number.');
    return { ok: problems.length === 0, problems, paperId: r.paper.id, title: r.paper.data.title, questions: r.items.length, counts, r };
  }
  async function dryRun(d) { const p = await plan(d.paper, d.private); delete p.r; return p; }
  async function apply(d, by) {
    const batchId = String(d.batchId || ''); if (!/^IMP-[A-Z0-9]{6,20}$/.test(batchId)) return { ok: false, problems: ['Start the import again from the page.'] };
    const p = await plan(d.paper, d.private); if (!p.ok) { delete p.r; return p; }
    const at = Date.now(); const meta = { importBatch: batchId, importedAtMs: at };
    const writes = [['paperVersions/' + p.r.paper.id, p.r.paper.data]].concat(p.r.items.map((x) => ['examItems/' + x.id, x.data]), p.r.keys.map((x) => ['examKeys/' + x.id, x.data]));
    for (let i = 0; i < writes.length; i += 400) { const b = db.batch(); for (const [path, data] of writes.slice(i, i + 400)) b.set(db.doc(path), { ...data, ...meta }); await b.commit(); }
    await db.doc('examImports/' + batchId).set({ batchId, by, atMs: at, papers: FieldValue.arrayUnion(p.r.paper.id), questions: FieldValue.increment(p.questions) }, { merge: true });
    return { ok: true, paperId: p.paperId, title: p.title, questions: p.questions, counts: p.counts, batchId };
  }
  async function list() {
    const [imps, drafts] = await Promise.all([db.collection('examImports').orderBy('atMs', 'desc').limit(20).get(), db.collection('paperVersions').where('status', '==', 'draft').limit(1000).get()]);
    return { imports: imps.docs.map((x) => ({ batchId: x.id, atMs: x.data().atMs, by: x.data().by, papers: (x.data().papers || []).length, questions: x.data().questions || 0, undone: !!x.data().undone })),
      drafts: drafts.docs.map((x) => ({ id: x.id, title: x.data().title, questions: (x.data().itemIds || []).length, batch: x.data().importBatch || '' })).sort((a, b) => (a.id < b.id ? -1 : 1)) };
  }
  // Undo removes only what that batch wrote and only while it is still a draft. Released material is never touched.
  async function undo(batchId) {
    let removed = 0;
    for (const col of ['examItems', 'examKeys', 'paperVersions']) {
      const snap = await db.collection(col).where('importBatch', '==', batchId).get(); const docs = snap.docs.filter((x) => (col === 'examKeys' ? true : x.data().status === 'draft'));
      for (let i = 0; i < docs.length; i += 400) { const b = db.batch(); for (const x of docs.slice(i, i + 400)) b.delete(x.ref); await b.commit(); } removed += docs.length;
    }
    await db.doc('examImports/' + batchId).set({ undone: true, undoneAtMs: Date.now() }, { merge: true });
    return { ok: true, removed };
  }
  // Logins (found by the email the owner types) that may open draft papers in a preview that never counts anywhere.
  async function previewers() { const c = await db.doc('platformConfig/examHub').get(); const uids = (c.exists && c.data().previewUids) || [];
    const out = []; for (const uid of uids.slice(0, 20)) { let email = ''; try { email = (await getAuth().getUser(uid)).email || ''; } catch { email = '(login removed)'; } out.push({ uid, email }); } return { previewers: out }; }
  async function setPreview(d) {
    const email = String(d.email || '').trim().toLowerCase(); let u; try { u = await getAuth().getUserByEmail(email); } catch { return { ok: false, error: 'No login uses that email.' }; }
    await db.doc('platformConfig/examHub').set({ previewUids: d.on === false ? FieldValue.arrayRemove(u.uid) : FieldValue.arrayUnion(u.uid) }, { merge: true });
    return { ok: true, uid: u.uid, ...(await previewers()) };
  }
  return { dryRun, apply, list, undo, previewers, setPreview };
}
module.exports.makeExamAdmin = makeExamAdmin;
