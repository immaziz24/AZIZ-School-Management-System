// Previous year papers (owner 2 Jan 2027) on the Firestore emulator: owner-only import as hidden drafts with scans, release checks,
// scan delivery without keys, Exam and Practice modes, withdrawn / held / provisional scoring, review edits with history, bookmarks,
// the wrong answer notebook and error reports. Synthetic papers and fake scans only: no real question content is in the repo.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-pyq09'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const areq = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data });
const req = (uid, action, args) => areq(uid, { action, args });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1;
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1500, n % 251)]).toString('base64');
// A synthetic paper in the owner's file format. 2021: 65 single-answer items; later: 100 items with Category II at Q31–40, Q56–60.
function synthetic(year, opts = {}) {
  const P = require('./exam-pyq.js').patternOf(year); const pid = 'WB-ANM-GNM-PYQ-' + year + (opts.shift ? '-S' + opts.shift : '') + '-A'; const dir = 'scans/t' + year + (opts.shift || '');
  const questions = []; const solutions = [];
  for (let n = 1; n <= P.questions; n += 1) { const two = P.catII.some(([a, b]) => n >= a && n <= b); const subj = P.ranges.find(([, a, b]) => n >= a && n <= b)[0]; const qid = pid + '-Q' + String(n).padStart(3, '0');
    questions.push({ questionId: qid, number: n, subject: subj, category: two ? 2 : 1, maxMarks: two ? 2 : 1, selection: two ? 'multiple' : 'single', sourcePage: 1 + Math.floor(n / 5), image: dir + '/' + String(n).padStart(3, '0') + '.jpg', optionIds: ['A', 'B', 'C', 'D'] });
    const w = (opts.withdrawn || []).includes(n); const h = (opts.pending || []).includes(n); const u = (opts.unresolved || []).includes(n);
    solutions.push({ questionId: qid, number: n, correctOptionIds: w || h || u ? [] : two ? ['A', 'C'] : ['B'], sourceCode: w || h ? 'W' : u ? '?' : two ? 'AC' : 'B',
      authority: w || h ? 'withdrawn' : u ? 'unresolved' : opts.editorial ? 'editorial' : 'board_final', scoring: w ? 'credit_all' : h ? 'pending_policy' : u || opts.editorial ? 'hold' : 'normal',
      explanationEn: 'Synthetic teaching note for question ' + n + '.', explanationBn: n % 10 === 0 ? 'নমুনা ব্যাখ্যা ' + n : null, reviewStatus: 'awaiting_review' }); }
  const meta = { paperId: pid, type: 'previous_year', title: 'Synthetic ' + year + (opts.shift ? ' • Shift ' + opts.shift : ''), year, shift: opts.shift || null, bookletSeries: 'A', version: 1, status: 'draft', durationSeconds: 5400, questionCount: P.questions, maxMarks: P.marks, delivery: 'scan', shuffle: false };
  return { meta, paper: { paperId: pid, version: 1, questions }, private: { paperId: pid, version: 1, boardNotice: 'https://example.com/notice.pdf', solutions } };
}
const S21 = () => synthetic(2021, { shift: 1, editorial: true, unresolved: [25] });
const S24 = () => synthetic(2024, { withdrawn: [6, 48], pending: [81] });
const pack = (list) => ({ manifest: { papers: list.map((x) => x.meta) }, papers: list.map((x) => x.paper), privates: list.map((x) => x.private), scanPaths: list.flatMap((x) => x.paper.questions.map((q) => q.image)) });
const admin = (action, args) => fn.adminExamImport.run(areq('owner1', { action, ...args }));

before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' }); await db.doc('platformAdmins/staff1').set({ email: 'staff1@example.com', legalRoles: ['support-agent'] });
  for (const uid of ['ln1', 'ln2', 'pv1']) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'RRRRRRRR', origin: 'exam', displayName: 'Learner ' + uid, targetExams: [E], examYear: Y, language: 'en' });
  await db.doc('platformConfig/examHub').set({ newStartsOpen: true, previewUids: ['pv1'] }, { merge: true });
});

test('import: owner only, dry run catches broken files, hidden drafts with keys and scans apart, repeatable, invisible to learners', { skip }, async () => {
  const two = [S21(), S24()];
  assert.match(await err(fn.adminExamImport.run(areq('staff1', { action: 'pyqDryRun', ...pack(two) }))), /Only the owner can import exam papers/);
  const broken = S24(); broken.paper.questions.pop(); const b = await admin('pyqDryRun', pack([broken])); assert.equal(b.ok, false); assert.match(b.papers[0].problems.join(' '), /partial file/);
  const d = await admin('pyqDryRun', pack(two)); assert.equal(d.ok, true, JSON.stringify(d.papers.map((x) => x.problems)));
  assert.deepEqual(d.papers.map((x) => [x.paperId, x.keyStatus, x.held, x.withdrawn, x.counts.create]), [['WB-ANM-GNM-PYQ-2021-S1-A-v1', 'provisional', 65, 0, 66], ['WB-ANM-GNM-PYQ-2024-A-v1', 'partial-hold', 1, 3, 101]]);
  const a = await admin('pyqApply', { batchId: 'PYQ-TEST0001', ...pack(two) }); assert.equal(a.ok, true); assert.equal(a.questions, 165);
  const it = (await db.doc('examItems/WB-ANM-GNM-PYQ-2024-A-Q036-v1').get()).data(); assert.equal(it.status, 'draft'); assert.equal(it.category, 'II'); assert.equal(it.delivery, 'scan'); assert.ok(!('correctOptionIds' in it));
  assert.deepEqual((await db.doc('examKeys/WB-ANM-GNM-PYQ-2024-A-Q036-v1').get()).data().correctOptionIds, ['A', 'C']);
  assert.deepEqual((await admin('pyqDryRun', pack(two))).papers.map((x) => x.counts), [{ create: 0, same: 66, update: 0 }, { create: 0, same: 101, update: 0 }], 'a repeated import changes nothing');
  for (const x of two) { const files = x.paper.questions.map((q, i) => ({ itemId: q.questionId + '-v1', path: q.image, data: jpeg(i) }));
    for (let i = 0; i < files.length; i += 40) assert.equal((await admin('pyqScans', { batchId: 'PYQ-TEST0001', files: files.slice(i, i + 40) })).ok, true); }
  assert.match((await admin('pyqScans', { files: [{ itemId: 'WB-ANM-GNM-PYQ-2024-A-Q001-v1', path: 'scans/t2024/001.jpg', data: Buffer.from('not an image at all, just text padding '.repeat(40)).toString('base64') }] })).problems.join(), /not a JPEG/);
  const l = await admin('pyqList', {}); assert.deepEqual(l.papers.map((x) => [x.id, x.status, x.scans, x.questions]), [['WB-ANM-GNM-PYQ-2024-A-v1', 'draft', 100, 100], ['WB-ANM-GNM-PYQ-2021-S1-A-v1', 'draft', 65, 65]]);
  const o = await fn.examHub.run(req('ln1', 'modeOptions', {})); assert.deepEqual(o.previous, [], 'drafts are invisible'); assert.deepEqual(o.pyqPreviews, []);
  assert.match(await err(fn.examHub.run(req('ln1', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: 'WB-ANM-GNM-PYQ-2024-A-v1' }, confirmed: true, startKey: 'pyqdirect001' }))), /Choose a published previous year paper/, 'a hidden paper cannot be started by its ID');
  assert.match(await err(fn.examHub.run(req('ln1', 'startAttempt', { mode: 'previousYear', input: { previewPaperId: 'WB-ANM-GNM-PYQ-2024-A-v1' }, confirmed: true, startKey: 'pyqdirect002' }))), /not switched on/);
  assert.equal((await fn.examHub.run(req('pv1', 'modeOptions', {}))).pyqPreviews.length, 2, 'the owner\'s preview logins see the drafts');
  assert.equal((await fn.examHub.run(req('ln1', 'modeOptions', {}))).fullMock.sets.length, 0, 'the mock catalogue is unchanged');
  assert.equal((await admin('list', {})).papers.length, 0, 'the mock release table does not list previous year papers');
});

test('publication needs every release check ticked by the owner; learners then see newest first with the key status', { skip }, async () => {
  assert.match((await admin('pyqPublish', { paperId: 'WB-ANM-GNM-PYQ-2024-A-v1', checks: { sourcePermission: true }, confirm: true })).error, /Tick every release check/);
  const all = { sourcePermission: true, qrChecked: true, keysChecked: true, subjectReviewed: true, bengaliReviewed: true };
  assert.match((await admin('pyqPublish', { paperId: 'WB-ANM-GNM-PYQ-2024-A-v1', checks: all })).error, /Confirm/);
  for (const id of ['WB-ANM-GNM-PYQ-2024-A-v1', 'WB-ANM-GNM-PYQ-2021-S1-A-v1']) assert.equal((await admin('pyqPublish', { paperId: id, checks: all, confirm: true })).ok, true);
  await new Promise((r) => setTimeout(r, 61000)); // the learner bank is cached for a minute
  const o = await fn.examHub.run(req('ln1', 'modeOptions', {}));
  assert.deepEqual(o.previous.map((x) => [x.year, x.shift, x.keyStatus, x.questions, x.maxScore, x.attempts]), [[2024, null, 'partial-hold', 100, 115, 0], [2021, 1, 'provisional', 65, 65, 0]]);
});

test('Exam mode: scans without keys, own attempt only; withdrawn gives marks to all, held is not scored; reattempts kept apart', { skip }, async () => {
  const call = (u, a, x) => fn.examHub.run(req(u, a, x)); const ID = 'WB-ANM-GNM-PYQ-2024-A-v1';
  const info = await call('ln1', 'startInfo', { mode: 'previousYear', input: { paperVersionId: ID } }); assert.equal(info.ready, true); assert.equal(info.instructions.sections[0].marks, 50);
  assert.match(info.instructions.notes.join(' '), /1 question is on hold/); assert.match(info.instructions.notes.join(' '), /2 questions were withdrawn by WBJEEB: everyone gets the marks/);
  const s = await call('ln1', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyqexam00001' }); assert.equal(s.count, 100); assert.equal(s.minutes, 90);
  const P = await call('ln1', 'attemptPaper', { attemptId: s.attemptId }); assert.equal(P.questions[0].delivery, 'scan'); assert.equal(P.questions[0].en, '');
  assert.doesNotMatch(JSON.stringify(P), /correctOptionIds|explanation|Synthetic teaching/);
  const sc = await call('ln1', 'attemptScans', { attemptId: s.attemptId, ns: [1, 2, 3, 999] }); assert.deepEqual(sc.scans.map((x) => x.n), [1, 2, 3]); assert.equal(Buffer.from(sc.scans[0].data, 'base64')[0], 0xff);
  assert.match(await err(call('ln2', 'attemptScans', { attemptId: s.attemptId, ns: [1] })), /not found/i, 'another learner cannot fetch them');
  assert.match(await err(call('ln1', 'checkAnswer', { attemptId: s.attemptId, n: 1 })), /after you submit/, 'no key during an exam');
  const all = P.questions.map((q) => ({ q: q.id, s: q.selection === 'multiple' ? ['A', 'C'] : ['B'], v: 1 }));
  await call('ln1', 'saveResponses', { attemptId: s.attemptId, changes: all.slice(0, 100) });
  const r = await call('ln1', 'submitAttempt', { attemptId: s.attemptId, confirm: true });
  assert.equal(r.result.score, 114, 'all correct: the held one-mark Q81 is left out, the two withdrawn give their marks'); assert.equal(r.result.held, 1); assert.equal(r.result.credited, 2); assert.equal(r.result.resolvedMax, 114);
  const blank = await call('ln1', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyqexam00002' });
  const a2 = (await db.doc('examAttempts/' + blank.attemptId).get()).data(); assert.equal(a2.retryOf, s.attemptId); assert.equal(a2.attemptNo, 2);
  const r2 = await call('ln1', 'submitAttempt', { attemptId: blank.attemptId, confirm: true }); assert.equal(r2.result.score, 2, 'all blank: only the two withdrawn questions give marks');
  const sheet = await call('ln1', 'answerSheet', { attemptId: s.attemptId }); const q6 = sheet.questions[5]; const q81 = sheet.questions[80];
  assert.deepEqual([q6.outcome, q6.earned, q6.authority], ['credit', 1, 'withdrawn']); assert.deepEqual([q81.outcome, q81.earned, q81.scoring], ['held', 0, 'pending_policy']);
  assert.equal(sheet.questions[0].explanationEn, 'Synthetic teaching note for question 1.'); assert.equal(sheet.delivery, 'scan');
  const card = (await call('ln1', 'modeOptions', {})).previous.find((x) => x.id === ID); assert.deepEqual([card.attempts, card.first.score, card.best.score, card.last.n], [2, 114, 114, 2]);
  const nb = await call('ln1', 'notebook', {}); assert.equal(nb.items.length, 0, 'an all-correct run and a blank run add nothing wrong');
});

test('2021 (no final key): a provisional score clearly apart, never an official one; Practice mode has the real time and shows answers only after submission', { skip }, async () => {
  const call = (u, a, x) => fn.examHub.run(req(u, a, x)); const ID = 'WB-ANM-GNM-PYQ-2021-S1-A-v1';
  const info = await call('ln2', 'startInfo', { mode: 'previousYear', input: { paperVersionId: ID } }); assert.match(info.instructions.notes.join(' '), /provisional/); assert.equal(info.instructions.sections.length, 6);
  const s = await call('ln2', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyq21exam001' }); const P = await call('ln2', 'attemptPaper', { attemptId: s.attemptId });
  await call('ln2', 'saveResponses', { attemptId: s.attemptId, changes: [{ q: P.questions[0].id, s: ['B'], v: 1 }, { q: P.questions[1].id, s: ['A'], v: 1 }, { q: P.questions[24].id, s: ['C'], v: 1 }] });
  const r = await call('ln2', 'submitAttempt', { attemptId: s.attemptId, confirm: true });
  assert.equal(r.result.score, 0); assert.equal(r.result.held, 65); assert.equal(r.result.resolvedMax, 0); assert.equal(r.result.provisional, '0.75', '1 − 0.25; the unresolved Q25 is not scored even provisionally');
  const dash = await call('ln2', 'dashboard', {}); const before = dash.testsAttempted;
  const p = await call('ln2', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID, practice: true }, confirmed: true, startKey: 'pyq21prac001' }); assert.equal(p.minutes, 90, 'owner 2 Jan 2027 night: Practice mode has the real exam time');
  const PP = await call('ln2', 'attemptPaper', { attemptId: p.attemptId }); assert.equal(PP.practice, true);
  assert.match(await err(call('ln2', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyq21second1' })), /You have a test running/, 'one test at a time');
  await call('ln2', 'pauseAttempt', { attemptId: p.attemptId });
  assert.match(await err(call('ln2', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyq21second2' })), /You have a paused test/, 'a paused test also blocks a new one');
  await call('ln2', 'resumeAttempt', { attemptId: p.attemptId });
  assert.match(await err(call('ln2', 'checkAnswer', { attemptId: p.attemptId, n: 2, change: { s: ['A'], v: 1 } })), /after you submit/, 'no answer is shown during Practice mode either');
  await call('ln2', 'saveResponses', { attemptId: p.attemptId, changes: [{ q: PP.questions[1].id, s: ['A'], v: 1 }] }); await call('ln2', 'saveResponses', { attemptId: p.attemptId, changes: [{ q: PP.questions[1].id, s: ['B'], v: 2 }] });
  assert.deepEqual((await db.doc('examResponses/' + p.attemptId).get()).data().r[PP.questions[1].id].s, ['B'], 'an answer can be changed until submission');
  await call('ln2', 'submitAttempt', { attemptId: p.attemptId, confirm: true });
  assert.equal((await call('ln2', 'dashboard', {})).testsAttempted, before, 'a practice run is not a first attempt');
  assert.equal((await db.doc('examAttempts/' + p.attemptId).get()).data().retryOf, undefined);
});

test('review: edits keep the original, the reason and the reviewer; keys of a published version never change; bookmarks, notebook, reports', { skip }, async () => {
  const call = (u, a, x) => fn.examHub.run(req(u, a, x)); const item = 'WB-ANM-GNM-PYQ-2021-S1-A-Q003-v1';
  assert.match((await admin('pyqEdit', { itemId: item, key: ['C'] })).error, /published/, 'a published paper keeps its keys');
  assert.equal((await admin('pyqWithdraw', { paperId: 'WB-ANM-GNM-PYQ-2021-S1-A-v1' })).ok, true);
  assert.match((await admin('pyqEdit', { itemId: item, key: ['C'] })).error, /reason/);
  assert.equal((await admin('pyqEdit', { itemId: item, key: ['C'], reason: 'Checked against the printed wording', explanationBn: 'নমুনা সংশোধন', reviewed: true, flags: { image: true } })).ok, true);
  const k = (await db.doc('examKeys/' + item).get()).data(); assert.deepEqual(k.correctOptionIds, ['C']); assert.deepEqual(k.original.correctOptionIds, ['B']);
  assert.equal(k.revisions[0].by, 'owner1@example.com'); assert.equal(k.revisions[0].reason, 'Checked against the printed wording'); assert.deepEqual(k.revisions[0].before.correctOptionIds, ['B']);
  assert.match((await admin('pyqEdit', { itemId: item, key: ['A', 'B'], reason: 'test two keys' })).error, /single-answer/);
  const q = await admin('pyqQuestions', { paperId: 'WB-ANM-GNM-PYQ-2021-S1-A-v1', filter: 'image' }); assert.deepEqual(q.rows.map((x) => x.number), [3]);
  assert.equal((await admin('pyqQuestions', { paperId: 'WB-ANM-GNM-PYQ-2021-S1-A-v1', filter: 'nobn' })).rows.length, 65 - 6 - 1, 'missing Bengali filter');
  const att = (await db.collection('examAttempts').where('uid', '==', 'ln2').get()).docs[0].id;
  await call('ln2', 'bookmark', { attemptId: att, n: 7 }); assert.deepEqual((await call('ln2', 'bookmarks', {})).items.map((x) => x.number), [7]);
  await call('ln2', 'bookmark', { attemptId: att, n: 7, on: false }); assert.equal((await call('ln2', 'bookmarks', {})).items.length, 0);
  assert.match(await err(call('ln1', 'bookmark', { attemptId: att, n: 7 })), /not found/i);
  await call('ln2', 'reportQuestion', { attemptId: att, n: 9, text: 'Option C is cut off in the scan' });
  const rep = await admin('pyqQuestions', { paperId: 'WB-ANM-GNM-PYQ-2021-S1-A-v1', filter: 'reports' }); assert.deepEqual(rep.rows.map((x) => [x.number, x.reports[0].text]), [[9, 'Option C is cut off in the scan']]);
  // a wrong answer on a normally scored paper goes to the notebook; withdrawn and held ones never do
  const s = await call('ln2', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: 'WB-ANM-GNM-PYQ-2024-A-v1' }, confirmed: true, startKey: 'pyqnote00001' }); const P = await call('ln2', 'attemptPaper', { attemptId: s.attemptId });
  await call('ln2', 'saveResponses', { attemptId: s.attemptId, changes: [[1, ['A']], [6, ['A']], [81, ['A']], [31, ['A']]].map(([n, sel]) => ({ q: P.questions[n - 1].id, s: sel, v: 1 })) });
  await call('ln2', 'submitAttempt', { attemptId: s.attemptId, confirm: true });
  assert.deepEqual((await call('ln2', 'notebook', {})).items.map((x) => [x.number, x.reason]).sort(), [[1, 'wrong'], [31, 'partial']]);
  const u = await admin('pyqUndo', { batchId: 'PYQ-TEST0001' }); assert.equal(u.papers, 0, 'published and withdrawn papers are never undone');
  assert.equal((await db.doc('examItems/' + item).get()).exists, true);
});
