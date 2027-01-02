// Exam Hub — original previous year papers (owner decision 2 Jan 2027). WB ANM(R) & GNM 2021–2025.
// Owner, 2 Jan 2027 evening: delivered as real text (English + Bengali, transcribed from the printed papers), not as page scans.
// Only questions with a diagram keep a picture, with the printed QR codes blanked out. The older scan delivery still loads.
// A repeatable owner-only import: dry run, hidden drafts, scans as server-only records, undo of a batch while it is a draft.
// Identity is paperId + version (never the wording: the same question can recur across years). Keys, explanations, flags and
// review notes live in examKeys (server-only). A paper reaches learners only when the owner publishes that version after ticking
// every release check himself. Nothing here publishes on its own.
'use strict';
const crypto = require('crypto');

const EXAM = 'wb-anm-gnm';
const SUBJECT = { 'Life Science': 'lifeScience', 'Physical Science': 'physicalScience', Mathematics: 'mathematics', 'English Grammar': 'basicEnglish', 'Basic English': 'basicEnglish',
  'General Knowledge': 'generalKnowledge', 'Logical Reasoning': 'logicalReasoning' };
// aziz = an answer key worked out and checked by AZIZ where WBJEEB published no final key (owner decision for 2021, 2 Jan 2027).
// It is scored, and always shown to learners as "AZIZ answer key", never as an official WBJEEB key.
const AUTHORITY = ['board_final', 'aziz', 'editorial', 'withdrawn', 'unresolved'];
const SCORING = ['normal', 'hold', 'credit_all', 'pending_policy'];
const FLAGS = ['image', 'academic', 'bengali', 'qr'];
// The printed patterns: 2021 had 65 single-answer items (65 marks); from 2022, 100 items (115 marks) with Category II at Q31–40 and Q56–60.
const PATTERN = {
  2021: { questions: 65, marks: 65, minutes: 90, ranges: [['Life Science', 1, 25], ['Physical Science', 26, 40], ['Mathematics', 41, 45], ['English Grammar', 46, 55], ['General Knowledge', 56, 60], ['Logical Reasoning', 61, 65]], catII: [] },
  later: { questions: 100, marks: 115, minutes: 90, ranges: [['Life Science', 1, 40], ['Physical Science', 41, 60], ['Basic English', 61, 75], ['Mathematics', 76, 85], ['General Knowledge', 86, 95], ['Logical Reasoning', 96, 100]], catII: [[31, 40], [56, 60]] },
};
const patternOf = (year) => (Number(year) <= 2021 ? PATTERN[2021] : PATTERN.later);
const str = (x, n) => String(x == null ? '' : x).trim().slice(0, n);
const docIdOf = (paperId, version) => paperId + '-v' + version;
const itemIdOf = (questionId, version) => questionId + '-v' + version;
const PID = /^WB-ANM-GNM-PYQ-20\d\d(-S[12])?-[A-D]$/;
const MAX_SCAN = 700 * 1024;

// Pure check of one paper: its manifest entry, paper file, private key file and the scan paths the owner picked.
function checkPyq(meta, paper, priv, scanPaths) {
  const problems = []; const bad = (m) => { if (problems.length < 60) problems.push(m); };
  const m = meta || {}; const p = paper || {}; const k = priv || {};
  const pid = str(m.paperId, 60); const ver = Number(m.version);
  if (!PID.test(pid)) bad('Manifest paper ID "' + pid + '" is not a WB ANM & GNM previous year ID.');
  if (!(Number.isInteger(ver) && ver >= 1 && ver <= 99)) bad(pid + ': version must be a whole number 1–99.');
  if (m.type !== 'previous_year') bad(pid + ': the manifest type must be previous_year.');
  if (p.paperId !== pid || k.paperId !== pid) bad(pid + ': the paper file and key file must carry the same paper ID as the manifest.');
  if (Number(p.version) !== ver || Number(k.version) !== ver) bad(pid + ': the paper file and key file must carry version ' + ver + '.');
  const year = Number(m.year); const pat = patternOf(year);
  if (!(year >= 2015 && year <= 2035)) bad(pid + ': year ' + m.year + ' is not valid.');
  if (Number(m.questionCount) !== pat.questions || Number(m.maxMarks) !== pat.marks || Number(m.durationSeconds) !== pat.minutes * 60)
    bad(pid + ': ' + year + ' papers have ' + pat.questions + ' questions, ' + pat.marks + ' marks and ' + pat.minutes + ' minutes.');
  const text = m.delivery === 'text';
  if (m.shuffle !== false || !['scan', 'text'].includes(m.delivery)) bad(pid + ': previous year papers keep the printed order (shuffle false) and are delivered as text or scans.');
  const qs = Array.isArray(p.questions) ? p.questions : []; const sols = Array.isArray(k.solutions) ? k.solutions : [];
  if (qs.length !== pat.questions) bad(pid + ': ' + qs.length + ' questions in the paper file, ' + pat.questions + ' expected (a partial file cannot be imported).');
  if (sols.length !== qs.length) bad(pid + ': ' + sols.length + ' keys for ' + qs.length + ' questions.');
  const have = new Set((scanPaths || []).map((x) => String(x))); const seen = new Set(); const items = []; const keys = []; let sum = 0;
  qs.forEach((q, i) => {
    const n = i + 1; const s = sols[i] || {}; const qid = str(q.questionId, 80); const tag = pid + ' Q' + n;
    if (q.number !== n || s.number !== n) bad(tag + ': questions must be numbered 1, 2, 3 … in printed order.');
    if (qid !== pid + '-Q' + String(n).padStart(3, '0')) bad(tag + ': question ID "' + qid + '" does not match the paper.');
    if (s.questionId !== qid) bad(tag + ': the key file question ID does not match.');
    if (seen.has(qid)) bad(tag + ': duplicate question ID.'); seen.add(qid);
    const range = pat.ranges.find(([, a, b]) => n >= a && n <= b); if (!range || q.subject !== range[0]) bad(tag + ': subject "' + q.subject + '" is not where the ' + year + ' pattern puts it (' + (range ? range[0] : '?') + ').');
    const two = pat.catII.some(([a, b]) => n >= a && n <= b);
    if (q.category !== (two ? 2 : 1)) bad(tag + ': Category ' + (two ? 'II' : 'I') + ' is expected here. Category is never changed to fit a key.');
    if ((q.selection === 'multiple') !== two || Number(q.maxMarks) !== (two ? 2 : 1)) bad(tag + ': selection and marks do not match its category.');
    const opts = Array.isArray(q.optionIds) ? q.optionIds : [];
    if (opts.join() !== 'A,B,C,D') bad(tag + ': options must be A, B, C, D in printed order.');
    if (q.correctOptionIds !== undefined || q.explanationEn !== undefined) bad(tag + ': the paper file must not contain answers or explanations.');
    const img = str(q.image, 120); const needImg = !text || !!img;
    if (needImg && !/^scans\/[0-9a-z]+\/\d{3}\.jpg$/.test(img)) bad(tag + ': picture path "' + img + '" is not valid.'); else if (needImg && scanPaths && !have.has(img)) bad(tag + ': the picture ' + img + ' was not among the chosen files.');
    const tx = text ? q.text || {} : {}; const side = (l) => ({ q: str((tx[l] || {}).q, 3000), o: (Array.isArray((tx[l] || {}).o) ? tx[l].o : []).map((x) => str(x, 600)) });
    const en = side('en'); const bn = side('bn');
    if (text && (!en.q || en.o.length !== 4 || en.o.some((x) => !x))) bad(tag + ': the English question and all four options are needed.');
    if (text && bn.q && (bn.o.length !== 4 || bn.o.some((x) => !x))) bad(tag + ': the Bengali text needs all four options.');
    if (!AUTHORITY.includes(s.authority) || !SCORING.includes(s.scoring)) bad(tag + ': authority and scoring must be one of the known values.');
    const key = Array.isArray(s.correctOptionIds) ? s.correctOptionIds.map(String) : null;
    if (!key || new Set(key).size !== key.length || key.some((x) => !opts.includes(x))) bad(tag + ': malformed key.');
    else if (['board_final', 'aziz', 'editorial'].includes(s.authority) && !key.length) bad(tag + ': a ' + s.authority + ' key needs at least one option.');
    else if ((s.authority === 'withdrawn' || s.authority === 'unresolved') && key.length) bad(tag + ': a ' + s.authority + ' question keeps an empty key.');
    else if (!two && key.length > 1) bad(tag + ': a single-answer question has ' + key.length + ' keyed options.');
    if ((s.authority === 'board_final' || s.authority === 'aziz') && s.scoring !== 'normal') bad(tag + ': a ' + (s.authority === 'aziz' ? 'AZIZ' : 'final board') + ' key is scored normally.');
    if (s.scoring === 'credit_all' && s.authority !== 'withdrawn') bad(tag + ': only a withdrawn question can give marks to all.');
    if (str(s.explanationEn, 4000).length < 20) bad(tag + ': the English explanation or exception note is missing.');
    sum += two ? 2 : 1;
    const id = itemIdOf(qid, ver);
    items.push({ id, data: { examId: EXAM, paperId: docIdOf(pid, ver), questionId: qid, version: ver, number: n, subject: SUBJECT[q.subject] || '', subjectLabel: str(q.subject, 40),
      category: two ? 'II' : 'I', marks: two ? 2 : 1, selection: two ? 'multiple' : 'single', delivery: text ? 'text' : 'scan', scanPath: img || null, sourcePage: Number(q.sourcePage) || null,
      ...(text ? { en: en.q, bn: bn.q && bn.q !== en.q ? bn.q : '', figure: img ? { type: 'scan' } : null } : {}),
      options: opts.map((o, j) => (text ? { id: o, en: en.o[j] || '', bn: bn.q && bn.q !== en.q ? bn.o[j] || '' : '' } : { id: o })), chapter: str(q.subject, 40), topic: str(q.subject, 40), difficulty: 'medium', status: 'draft', clearedFor: ['previousYear'] } });
    const rec = { correctOptionIds: key ? key.slice().sort() : [], sourceCode: str(s.sourceCode, 8), authority: s.authority, scoring: s.scoring,
      explanationEn: str(s.explanationEn, 4000), explanationBn: str(s.explanationBn, 6000) };
    keys.push({ id, data: { examId: EXAM, paperId: docIdOf(pid, ver), questionId: qid, version: ver, number: n, ...rec, reviewStatus: str(s.reviewStatus, 40) || 'awaiting_review',
      boardNotice: str(k.boardNotice, 300), original: rec, revisions: [], flags: {}, reviewed: false } });
  });
  if (qs.length === pat.questions && sum !== pat.marks) bad(pid + ': marks add to ' + sum + ', ' + pat.marks + ' expected.');
  const held = keys.filter((x) => !['normal'].includes(x.data.scoring) && x.data.scoring !== 'credit_all').length;
  const withdrawn = keys.filter((x) => x.data.authority === 'withdrawn').length;
  const keyStatus = keys.length && keys.every((x) => x.data.authority === 'editorial' || x.data.authority === 'unresolved') ? 'provisional'
    : keys.length && keys.some((x) => x.data.authority === 'aziz') ? (held ? 'aziz-hold' : 'aziz') : held ? 'partial-hold' : 'official';
  const title = str(m.title, 120) || ('WB ANM(R) & GNM ' + year + (m.shift ? ' • Shift ' + m.shift : ''));
  return { ok: problems.length === 0, problems, paper: { id: docIdOf(pid, ver), data: { examId: EXAM, paperId: pid, version: ver, mode: 'previousYear', pyq: true, status: 'draft',
    title, year, shift: m.shift ? Number(m.shift) : null, bookletSeries: str(m.bookletSeries, 2), minutes: pat.minutes, maxScore: pat.marks, questionCount: pat.questions,
    itemIds: items.map((x) => x.id), delivery: text ? 'text' : 'scan', pictures: items.filter((x) => x.data.scanPath).length, shuffle: false, sourcePdf: str(m.sourcePdf, 120), fileSHA256: str(m.fileSHA256, 64), boardNotice: str(k.boardNotice, 300),
    keyStatus, held, withdrawn, clearedForUse: false, reviewStatus: 'awaiting_review' } }, items, keys };
}

function makePyqAdmin({ db, FieldValue }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clean = (x) => { const { importBatch, importedAtMs, ...rest } = x || {}; return rest; };
  async function plan(d) {
    const m = d.manifest || {}; const out = []; const scanPaths = Array.isArray(d.scanPaths) ? d.scanPaths.map(String) : null;
    const metas = Array.isArray(m.papers) ? m.papers : []; if (!metas.length) return [{ ok: false, problems: ['Choose the extracted folder: manifest.json was not found or lists no papers.'] }];
    const byId = (list) => new Map((Array.isArray(list) ? list : []).map((x) => [x && x.paperId, x]));
    const papers = byId(d.papers); const privs = byId(d.privates); const ids = new Set();
    for (const meta of metas.slice(0, 20)) {
      const pid = str(meta && meta.paperId, 60); if (ids.has(pid)) { out.push({ ok: false, paperId: pid, problems: [pid + ' is listed twice in the manifest.'] }); continue; } ids.add(pid);
      const r = checkPyq(meta, papers.get(pid), privs.get(pid), scanPaths);
      if (!r.paper) { out.push({ ok: false, paperId: pid, problems: r.problems }); continue; }
      const old = await db.doc('paperVersions/' + r.paper.id).get(); const counts = { create: 0, same: 0, update: 0 };
      if (old.exists && old.data().status !== 'draft') r.problems.push(r.paper.id + ' is already published or withdrawn, so this file can never overwrite it. Give the changed paper a new version number.');
      if (!r.problems.length) { const snaps = await db.getAll(...[db.doc('paperVersions/' + r.paper.id)].concat(r.items.map((x) => db.doc('examItems/' + x.id))));
        snaps.forEach((s, i) => { const want = i === 0 ? r.paper.data : r.items[i - 1].data; if (!s.exists) counts.create += 1; else if (same(clean(s.data()), want)) counts.same += 1; else counts.update += 1; }); }
      out.push({ ok: r.problems.length === 0, paperId: r.paper.id, title: r.paper.data.title, year: r.paper.data.year, shift: r.paper.data.shift, questions: r.items.length,
        keyStatus: r.paper.data.keyStatus, held: r.paper.data.held, withdrawn: r.paper.data.withdrawn, counts, problems: r.problems, r });
    }
    return out;
  }
  const strip = (list) => list.map((x) => { const { r, ...rest } = x; return rest; });
  async function dryRun(d) { const p = await plan(d); return { ok: p.every((x) => x.ok), papers: strip(p) }; }
  // Writes the papers, questions and keys as hidden drafts. A key already edited in review is never replaced by a re-import.
  async function apply(d, by) {
    const batchId = String(d.batchId || ''); if (!/^PYQ-[A-Z0-9]{6,20}$/.test(batchId)) return { ok: false, papers: [], problems: ['Start the import again from the page.'] };
    const p = await plan(d); if (!p.every((x) => x.ok)) return { ok: false, papers: strip(p) };
    const at = Date.now(); const meta = { importBatch: batchId, importedAtMs: at }; let questions = 0;
    for (const x of p) {
      const keySnaps = await db.getAll(...x.r.keys.map((k) => db.doc('examKeys/' + k.id)));
      const writes = [['paperVersions/' + x.r.paper.id, x.r.paper.data]].concat(x.r.items.map((i) => ['examItems/' + i.id, i.data]),
        x.r.keys.filter((k, i) => !(keySnaps[i].exists && (keySnaps[i].data().revisions || []).length)).map((k) => ['examKeys/' + k.id, k.data]));
      for (let i = 0; i < writes.length; i += 400) { const b = db.batch(); for (const [path, data] of writes.slice(i, i + 400)) b.set(db.doc(path), { ...data, ...meta }); await b.commit(); }
      questions += x.r.items.length;
    }
    await db.doc('examImports/' + batchId).set({ batchId, by, atMs: at, kind: 'previousYear', papers: p.map((x) => x.paperId), questions }, { merge: true });
    return { ok: true, batchId, papers: strip(p), questions };
  }
  // Scans arrive in small groups after the papers. Each is checked (JPEG, size, the question exists as a draft) and kept server-only.
  async function putScans(d) {
    const files = (Array.isArray(d.files) ? d.files : []).slice(0, 40); const done = []; const problems = [];
    const items = await db.getAll(...files.map((f) => db.doc('examItems/' + str(f.itemId, 90))));
    const b = db.batch(); let n = 0;
    files.forEach((f, i) => {
      const it = items[i]; const id = str(f.itemId, 90); const data = String(f.data || '');
      if (!it.exists || !it.data().scanPath) { problems.push(id + ': question not found, or it has no picture.'); return; }
      if (it.data().status !== 'draft') { problems.push(id + ': already published; its scan is kept as it is.'); return; }
      if (str(f.path, 120) !== it.data().scanPath) { problems.push(id + ': the file ' + f.path + ' is not this question\'s scan.'); return; }
      let buf; try { buf = Buffer.from(data, 'base64'); } catch { buf = Buffer.alloc(0); }
      if (buf.length < 1000 || buf.length > MAX_SCAN || buf[0] !== 0xff || buf[1] !== 0xd8) { problems.push(id + ': not a JPEG scan of a sensible size.'); return; }
      b.set(db.doc('examScans/' + id), { itemId: id, paperId: it.data().paperId, path: it.data().scanPath, mime: 'image/jpeg', bytes: buf.length, sha256: crypto.createHash('sha256').update(buf).digest('hex'), data, atMs: Date.now(), importBatch: str(d.batchId, 30) });
      n += 1; done.push(id);
    });
    if (n) await b.commit();
    return { ok: !problems.length, done: done.length, problems };
  }
  async function paperRows() {
    const q = await db.collection('paperVersions').where('pyq', '==', true).limit(100).get();
    const rows = [];
    for (const x of q.docs) { const p = x.data(); const ids = p.itemIds || [];
      const [scans, keys, reps, its] = await Promise.all([db.getAll(...ids.map((i) => db.doc('examScans/' + i)), { fieldMask: ['bytes'] }), db.getAll(...ids.map((i) => db.doc('examKeys/' + i)), { fieldMask: ['authority', 'scoring', 'explanationBn', 'reviewed', 'flags'] }),
        db.collection('examReports').where('paperId', '==', x.id).where('open', '==', true).limit(200).get().catch(() => ({ size: 0 })),
        db.getAll(...ids.map((i) => db.doc('examItems/' + i)), { fieldMask: ['scanPath', 'delivery', 'subject'] })]);
      const k = keys.map((s) => (s.exists ? s.data() : {})); const need = its.map((s) => (s.exists && (s.data().scanPath || s.data().delivery === 'scan')) || false);
      const eo = new Set(['basicEnglish', 'logicalReasoning']); // printed in English only: no Bengali note is expected there
      rows.push({ id: x.id, title: p.title, year: p.year, shift: p.shift, bookletSeries: p.bookletSeries, status: p.status, keyStatus: p.keyStatus, questions: ids.length, scans: scans.filter((s, i) => s.exists && need[i]).length, pictures: need.filter(Boolean).length,
        withdrawn: k.filter((y) => y.authority === 'withdrawn').length, held: k.filter((y) => y.scoring === 'hold' || y.scoring === 'pending_policy').length,
        missingBn: k.filter((y, i) => !str(y.explanationBn, 10) && !(its[i].exists && eo.has(its[i].data().subject))).length, reviewed: k.filter((y) => y.reviewed).length, flagged: k.filter((y) => Object.values(y.flags || {}).some(Boolean)).length,
        reports: reps.size || 0, publishedAtMs: p.publishedAtMs || null, checks: p.releaseChecks || null, batch: p.importBatch || '' });
    }
    return rows.sort((a, b) => b.year - a.year || (a.shift || 0) - (b.shift || 0));
  }
  async function list() { const imps = await db.collection('examImports').where('kind', '==', 'previousYear').limit(20).get().catch(() => ({ docs: [] }));
    return { papers: await paperRows(), imports: imps.docs.map((x) => ({ batchId: x.id, atMs: x.data().atMs, papers: (x.data().papers || []).length, questions: x.data().questions || 0, undone: !!x.data().undone })).sort((a, b) => b.atMs - a.atMs) }; }
  // The review queue for one paper, with filters: all, unverified, withdrawn, hold, missing Bengali, flags, reports.
  async function questions(d) {
    const id = str(d.paperId, 80); const ps = await db.doc('paperVersions/' + id).get(); if (!ps.exists || !ps.data().pyq) return { ok: false, error: 'Paper not found.' };
    const ids = ps.data().itemIds || []; const [keys, reps] = await Promise.all([db.getAll(...ids.map((i) => db.doc('examKeys/' + i))),
      db.collection('examReports').where('paperId', '==', id).where('open', '==', true).limit(500).get().catch(() => ({ docs: [] }))]);
    const repBy = {}; for (const r of reps.docs) { const n = r.data().number; (repBy[n] = repBy[n] || []).push({ id: r.id, text: r.data().text, atMs: r.data().atMs }); }
    const its = await db.getAll(...ids.map((i) => db.doc('examItems/' + i)));
    const rows = keys.map((s, i) => { const k = s.exists ? s.data() : {}; const q = its[i].exists ? its[i].data() : {}; return { itemId: ids[i], number: i + 1, key: k.correctOptionIds || [], sourceCode: k.sourceCode, authority: k.authority, scoring: k.scoring,
      delivery: q.delivery || 'scan', picture: !!q.scanPath, subject: q.subjectLabel || '', category: q.category, en: q.en || '', bn: q.bn || '', options: (q.options || []).map((o) => ({ id: o.id, en: o.en || '', bn: o.bn || '' })), textEdits: (q.textRevisions || []).length,
      explanationEn: k.explanationEn || '', explanationBn: k.explanationBn || '', reviewed: !!k.reviewed, reviewStatus: k.reviewStatus, flags: k.flags || {}, edited: (k.revisions || []).length,
      original: k.original || null, revisions: (k.revisions || []).slice(-5), reports: repBy[i + 1] || [] }; });
    const f = str(d.filter, 20); const pick = { unverified: (r) => !r.reviewed, withdrawn: (r) => r.authority === 'withdrawn', hold: (r) => r.scoring === 'hold' || r.scoring === 'pending_policy',
      nobn: (r) => !r.explanationBn, image: (r) => r.flags.image, academic: (r) => r.flags.academic, reports: (r) => r.reports.length }[f];
    return { ok: true, paper: { id, title: ps.data().title, status: ps.data().status }, rows: pick ? rows.filter(pick) : rows };
  }
  async function scanOf(d) { const s = await db.doc('examScans/' + str(d.itemId, 90)).get(); return s.exists ? { ok: true, mime: s.data().mime, data: s.data().data } : { ok: false, error: 'No scan stored yet.' }; }
  // An edit keeps the original import, the previous value, the reason, the reviewer and the time. A key change needs a reason.
  async function edit(d, by) {
    const id = str(d.itemId, 90); const ref = db.doc('examKeys/' + id); const s = await ref.get(); if (!s.exists || !s.data().paperId || !/PYQ/.test(id)) return { ok: false, error: 'Question not found.' };
    const k = s.data(); const upd = {}; const before = {}; const paper = await db.doc('paperVersions/' + k.paperId).get(); const live = paper.exists && paper.data().status === 'published';
    if (live && (d.key !== undefined || d.authority !== undefined || d.scoring !== undefined)) return { ok: false, error: 'This paper is published. Withdraw it first, or import a new version; keys of a published version never change under learners.' };
    const set = (f, v) => { if (JSON.stringify(k[f]) !== JSON.stringify(v)) { before[f] = k[f] === undefined ? null : k[f]; upd[f] = v; } };
    if (d.explanationEn !== undefined) { const v = str(d.explanationEn, 4000); if (v.length < 20) return { ok: false, error: 'The English explanation needs at least 20 characters.' }; set('explanationEn', v); }
    if (d.explanationBn !== undefined) set('explanationBn', str(d.explanationBn, 6000));
    if (d.flags !== undefined) set('flags', Object.fromEntries(FLAGS.map((x) => [x, !!(d.flags || {})[x]])));
    if (d.reviewed !== undefined) set('reviewed', d.reviewed === true);
    if (d.key !== undefined || d.authority !== undefined || d.scoring !== undefined) {
      const key = (Array.isArray(d.key) ? d.key : k.correctOptionIds).map(String).filter((x) => /^[A-D]$/.test(x)); const uniq = [...new Set(key)].sort();
      const authority = d.authority !== undefined ? d.authority : k.authority; const scoring = d.scoring !== undefined ? d.scoring : k.scoring;
      if (!AUTHORITY.includes(authority) || !SCORING.includes(scoring)) return { ok: false, error: 'Unknown authority or scoring.' };
      if ((authority === 'withdrawn' || authority === 'unresolved') ? uniq.length : !uniq.length) return { ok: false, error: authority + ' needs ' + ((authority === 'withdrawn' || authority === 'unresolved') ? 'an empty key.' : 'at least one option.') };
      if ((authority === 'board_final' || authority === 'aziz') && scoring !== 'normal') return { ok: false, error: 'A final board key or an AZIZ key is scored normally.' };
      if (scoring === 'credit_all' && authority !== 'withdrawn') return { ok: false, error: 'Only a withdrawn question can give marks to all.' };
      const its = await db.doc('examItems/' + id).get(); if (its.exists && its.data().category !== 'II' && uniq.length > 1) return { ok: false, error: 'A single-answer question takes one key.' };
      set('correctOptionIds', uniq); set('authority', authority); set('scoring', scoring);
      if ((upd.correctOptionIds || upd.authority || upd.scoring) && str(d.reason, 300).length < 5) return { ok: false, error: 'Write the reason for changing the key or its status.' };
    }
    const textIn = d.text && typeof d.text === 'object' ? d.text : null; let textUpd = null;
    if (textIn) {
      if (live) return { ok: false, error: 'This paper is published. Withdraw it first to correct the wording.' };
      const its = await db.doc('examItems/' + id).get(); const q = its.exists ? its.data() : null; if (!q || q.delivery !== 'text') return { ok: false, error: 'This question has no text to edit.' };
      const en = str(textIn.en, 3000); const bn = str(textIn.bn, 3000); const oe = (Array.isArray(textIn.optionsEn) ? textIn.optionsEn : []).map((x) => str(x, 600)); const ob = (Array.isArray(textIn.optionsBn) ? textIn.optionsBn : []).map((x) => str(x, 600));
      if (!en || oe.length !== 4 || oe.some((x) => !x)) return { ok: false, error: 'The English question and all four English options are needed.' };
      if (bn && (ob.length !== 4 || ob.some((x) => !x))) return { ok: false, error: 'Give all four Bengali options, or leave the Bengali question empty.' };
      const options = q.options.map((o, j) => ({ id: o.id, en: oe[j], bn: bn ? ob[j] : '' }));
      if (en !== q.en || bn !== (q.bn || '') || JSON.stringify(options) !== JSON.stringify(q.options)) {
        if (str(d.reason, 300).length < 5) return { ok: false, error: 'Write the reason for correcting the wording (for example: typo against the printed paper).' };
        textUpd = { en, bn, options, textRevisions: FieldValue.arrayUnion({ atMs: Date.now(), by, reason: str(d.reason, 300), before: { en: q.en, bn: q.bn || '', options: q.options } }) };
      }
    }
    if (textUpd) { await db.doc('examItems/' + id).update(textUpd); if (!Object.keys(upd).length) return { ok: true, changed: ['text'] }; }
    if (!Object.keys(upd).length) return { ok: true, unchanged: true };
    const rev = { atMs: Date.now(), by, reason: str(d.reason, 300), before };
    await ref.update({ ...upd, revisions: FieldValue.arrayUnion(rev), reviewedBy: upd.reviewed ? by : k.reviewedBy || null, updatedAtMs: rev.atMs });
    return { ok: true, changed: Object.keys(upd) };
  }
  async function closeReport(d) { await db.doc('examReports/' + str(d.reportId, 60)).set({ open: false, closedAtMs: Date.now() }, { merge: true }); return { ok: true }; }
  // Publication is per version and explicit: every scan stored, and the owner has ticked each release check himself.
  const CHECKS = ['sourcePermission', 'qrChecked', 'keysChecked', 'subjectReviewed', 'bengaliReviewed'];
  async function publish(d, by) {
    const id = str(d.paperId, 80); const ref = db.doc('paperVersions/' + id); const s = await ref.get(); if (!s.exists || !s.data().pyq) return { ok: false, error: 'Paper not found.' };
    const p = s.data(); if (p.status === 'published') return { ok: true, already: true };
    const checks = d.checks || {}; const missing = CHECKS.filter((c) => checks[c] !== true);
    if (missing.length) return { ok: false, error: 'Tick every release check first: ' + missing.join(', ') + '.' };
    if (d.confirm !== true) return { ok: false, error: 'Confirm the publication.' };
    const its = await db.getAll(...p.itemIds.map((i) => db.doc('examItems/' + i)), { fieldMask: ['scanPath'] }); const withPic = p.itemIds.filter((i, j) => its[j].exists && its[j].data().scanPath);
    const scans = withPic.length ? await db.getAll(...withPic.map((i) => db.doc('examScans/' + i)), { fieldMask: ['bytes'] }) : []; const lost = scans.filter((x) => !x.exists).length;
    if (lost) return { ok: false, error: lost + ' picture(s) are not stored yet. Choose the folder again and import.' };
    const at = Date.now();
    for (let i = 0; i < p.itemIds.length; i += 400) { const b = db.batch(); for (const it of p.itemIds.slice(i, i + 400)) b.update(db.doc('examItems/' + it), { status: 'published', statusAtMs: at }); await b.commit(); }
    await ref.update({ status: 'published', clearedForUse: true, publishedAtMs: at, releasedBy: by, releaseChecks: { ...Object.fromEntries(CHECKS.map((c) => [c, true])), by, atMs: at } });
    return { ok: true, published: id };
  }
  async function withdraw(d, by) {
    const id = str(d.paperId, 80); const ref = db.doc('paperVersions/' + id); const s = await ref.get(); if (!s.exists || !s.data().pyq) return { ok: false, error: 'Paper not found.' };
    const p = s.data(); if (p.status !== 'published') return { ok: false, error: 'Only a published paper can be withdrawn.' }; const at = Date.now();
    for (let i = 0; i < p.itemIds.length; i += 400) { const b = db.batch(); for (const it of p.itemIds.slice(i, i + 400)) b.update(db.doc('examItems/' + it), { status: 'withdrawn', statusAtMs: at }); await b.commit(); }
    await ref.update({ status: 'withdrawn', clearedForUse: false, withdrawnAtMs: at, withdrawnBy: by }); return { ok: true }; // attempts and scores already made are kept
  }
  // Undo removes only what the batch wrote and only while it is a draft, with its keys and scans. Published material is never touched.
  async function undo(batchId) {
    const bid = str(batchId, 30); if (!/^PYQ-/.test(bid)) return { ok: false, error: 'Not a previous year import batch.' };
    const papers = (await db.collection('paperVersions').where('importBatch', '==', bid).get()).docs.filter((x) => x.data().status === 'draft' && x.data().pyq);
    let removed = 0;
    for (const p of papers) { const ids = p.data().itemIds || []; const refs = [p.ref].concat(...ids.map((i) => [db.doc('examItems/' + i), db.doc('examKeys/' + i), db.doc('examScans/' + i)]));
      for (let i = 0; i < refs.length; i += 400) { const b = db.batch(); for (const r of refs.slice(i, i + 400)) b.delete(r); await b.commit(); } removed += refs.length; }
    await db.doc('examImports/' + bid).set({ undone: true, undoneAtMs: Date.now() }, { merge: true });
    return { ok: true, removed, papers: papers.length };
  }
  return { dryRun, apply, putScans, list, questions, scanOf, edit, closeReport, publish, withdraw, undo, CHECKS };
}

module.exports = { checkPyq, makePyqAdmin, PATTERN, SUBJECT, docIdOf, itemIdOf, patternOf };
