// Previous year papers as real text (owner, 2 Jan 2027 evening): English + Bengali wording instead of page scans, a picture only
// for questions with a diagram, the AZIZ answer key for 2021 (scored, labelled as AZIZ's, never as WBJEEB's), and owner wording
// corrections with a reason and history. Synthetic papers and fake pictures only: no real question content is in the repo.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-pyq10'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const areq = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data });
const req = (uid, action, args) => areq(uid, { action, args });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1;
const jpeg = (n) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1500, n % 251)]).toString('base64');
const ENGLISH = ['English Grammar', 'Basic English', 'Logical Reasoning'];
function synthetic(year, opts = {}) {
  const P = require('./exam-pyq.js').patternOf(year); const pid = 'WB-ANM-GNM-PYQ-' + year + (opts.shift ? '-S' + opts.shift : '') + '-A';
  const questions = []; const solutions = [];
  for (let n = 1; n <= P.questions; n += 1) { const two = P.catII.some(([a, b]) => n >= a && n <= b); const subj = P.ranges.find(([, a, b]) => n >= a && n <= b)[0]; const qid = pid + '-Q' + String(n).padStart(3, '0');
    const en = { q: 'Synthetic question ' + n + ' with *printed* emphasis.\nSecond line.', o: ['Alpha ' + n, 'Beta ' + n, 'Gamma ' + n, 'Delta ' + n] };
    const bn = ENGLISH.includes(subj) ? en : { q: 'নমুনা প্রশ্ন ' + n, o: ['ক ' + n, 'খ ' + n, 'গ ' + n, 'ঘ ' + n] };
    const fig = (opts.figures || []).includes(n);
    questions.push({ questionId: qid, number: n, subject: subj, category: two ? 2 : 1, maxMarks: two ? 2 : 1, selection: two ? 'multiple' : 'single', sourcePage: 1,
      ...(fig ? { image: 'scans/f' + year + '/' + String(n).padStart(3, '0') + '.jpg' } : {}), optionIds: ['A', 'B', 'C', 'D'], text: { en, bn } });
    const w = (opts.withdrawn || []).includes(n);
    solutions.push({ questionId: qid, number: n, correctOptionIds: w ? [] : two ? ['A', 'C'] : ['B'], sourceCode: w ? 'W' : two ? 'AC' : 'B',
      authority: w ? 'withdrawn' : opts.aziz ? 'aziz' : 'board_final', scoring: w ? 'credit_all' : 'normal',
      explanationEn: 'Synthetic teaching note for question ' + n + '.', explanationBn: 'নমুনা ব্যাখ্যা ' + n, reviewStatus: 'aziz_checked' }); }
  const meta = { paperId: pid, type: 'previous_year', title: 'Synthetic text ' + year, year, shift: opts.shift || null, bookletSeries: 'A', version: 1, status: 'draft', durationSeconds: 5400,
    questionCount: P.questions, maxMarks: P.marks, delivery: 'text', shuffle: false };
  return { meta, paper: { paperId: pid, version: 1, delivery: 'text', questions }, private: { paperId: pid, version: 1, boardNotice: 'https://example.com/notice.pdf', solutions } };
}
const T21 = () => synthetic(2021, { shift: 1, aziz: true, figures: [61] });
const T22 = () => synthetic(2022, { shift: 1, withdrawn: [76], figures: [60, 100] });
const pack = (list) => ({ manifest: { papers: list.map((x) => x.meta) }, papers: list.map((x) => x.paper), privates: list.map((x) => x.private),
  scanPaths: list.flatMap((x) => x.paper.questions.filter((q) => q.image).map((q) => q.image)) });
const admin = (action, args) => fn.adminExamImport.run(areq('owner1', { action, ...args }));
const all = { sourcePermission: true, qrChecked: true, keysChecked: true, subjectReviewed: true, bengaliReviewed: true };

before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' });
  for (const uid of ['ln1', 'ln2']) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'TTTTTTTT', origin: 'exam', displayName: 'Learner ' + uid, targetExams: [E], examYear: Y, language: 'en' });
  await db.doc('platformConfig/examHub').set({ newStartsOpen: true, previewUids: [] }, { merge: true });
});

test('text import: wording in English and Bengali, English-only sections keep no Bengali copy, pictures only for diagrams, AZIZ key status', { skip }, async () => {
  const two = [T21(), T22()];
  const broken = T22(); broken.paper.questions[4].text.en.o = ['only', 'three', 'options']; const b = await admin('pyqDryRun', pack([broken]));
  assert.equal(b.ok, false); assert.match(b.papers[0].problems.join(' '), /English question and all four options/);
  const d = await admin('pyqDryRun', pack(two)); assert.equal(d.ok, true, JSON.stringify(d.papers.map((x) => x.problems)));
  assert.deepEqual(d.papers.map((x) => [x.keyStatus, x.held, x.withdrawn]), [['aziz', 0, 0], ['official', 0, 1]]);
  assert.equal((await admin('pyqApply', { batchId: 'PYQ-TEXT0001', ...pack(two) })).ok, true);
  const q1 = (await db.doc('examItems/WB-ANM-GNM-PYQ-2022-S1-A-Q001-v1').get()).data();
  assert.equal(q1.delivery, 'text'); assert.match(q1.en, /Synthetic question 1/); assert.equal(q1.bn, 'নমুনা প্রশ্ন 1'); assert.deepEqual(q1.options[1], { id: 'B', en: 'Beta 1', bn: 'খ 1' });
  assert.equal(q1.scanPath, null); assert.equal(q1.figure, null); assert.ok(!('correctOptionIds' in q1));
  const q61 = (await db.doc('examItems/WB-ANM-GNM-PYQ-2022-S1-A-Q061-v1').get()).data(); assert.equal(q61.bn, '', 'an English-only section keeps no Bengali copy'); assert.equal(q61.options[0].bn, '');
  const q60 = (await db.doc('examItems/WB-ANM-GNM-PYQ-2022-S1-A-Q060-v1').get()).data(); assert.deepEqual(q60.figure, { type: 'scan' }); assert.equal(q60.scanPath, 'scans/f2022/060.jpg');
  assert.match((await admin('pyqScans', { files: [{ itemId: 'WB-ANM-GNM-PYQ-2022-S1-A-Q001-v1', path: 'scans/f2022/001.jpg', data: jpeg(1) }] })).problems.join(), /has no picture/, 'no picture for a text-only question');
  const p = await admin('pyqPublish', { paperId: 'WB-ANM-GNM-PYQ-2022-S1-A-v1', checks: all, confirm: true }); assert.match(p.error, /2 picture\(s\) are not stored/);
  const files = [['WB-ANM-GNM-PYQ-2022-S1-A-Q060-v1', 'scans/f2022/060.jpg'], ['WB-ANM-GNM-PYQ-2022-S1-A-Q100-v1', 'scans/f2022/100.jpg'], ['WB-ANM-GNM-PYQ-2021-S1-A-Q061-v1', 'scans/f2021/061.jpg']];
  assert.equal((await admin('pyqScans', { batchId: 'PYQ-TEXT0001', files: files.map(([itemId, path], i) => ({ itemId, path, data: jpeg(i) })) })).done, 3);
  const l = await admin('pyqList', {}); assert.deepEqual(l.papers.map((x) => [x.keyStatus, x.scans, x.questions, x.pictures]), [['official', 2, 100, 2], ['aziz', 1, 65, 1]], 'pictures are counted only for questions with a diagram');
  assert.deepEqual(l.papers.map((x) => x.missingBn), [0, 0], 'English-only sections need no Bengali note');
  for (const id of ['WB-ANM-GNM-PYQ-2022-S1-A-v1', 'WB-ANM-GNM-PYQ-2021-S1-A-v1']) assert.equal((await admin('pyqPublish', { paperId: id, checks: all, confirm: true })).ok, true, 'only the diagram pictures are needed to publish');
});

test('Exam mode on a text paper: wording without keys, the diagram picture for its question only, withdrawn Q76 gives marks to all', { skip }, async () => {
  const call = (u, a, x) => fn.examHub.run(req(u, a, x)); const ID = 'WB-ANM-GNM-PYQ-2022-S1-A-v1';
  const info = await call('ln1', 'startInfo', { mode: 'previousYear', input: { paperVersionId: ID } }); assert.match(info.instructions.language, /word for word/); assert.match(info.instructions.notes.join(' '), /1 question was withdrawn by WBJEEB: everyone gets the marks/);
  const s = await call('ln1', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyqtext00001' });
  const P = await call('ln1', 'attemptPaper', { attemptId: s.attemptId }); const q = P.questions;
  assert.equal(q[0].delivery, 'text'); assert.match(q[0].en, /\*printed\*/); assert.equal(q[0].options[2].en, 'Gamma 1'); assert.equal(q[59].figure.type, 'scan'); assert.equal(q[0].figure, null);
  assert.doesNotMatch(JSON.stringify(P), /correctOptionIds|explanation|Synthetic teaching/);
  const sc = await call('ln1', 'attemptScans', { attemptId: s.attemptId, ns: [59, 60, 100] }); assert.deepEqual(sc.scans.map((x) => [x.n, !!x.data, !!x.missing]), [[59, false, true], [60, true, false], [100, true, false]]);
  await call('ln1', 'saveResponses', { attemptId: s.attemptId, changes: q.map((x) => ({ q: x.id, s: x.selection === 'multiple' ? ['A', 'C'] : ['B'], v: 1 })) });
  const r = await call('ln1', 'submitAttempt', { attemptId: s.attemptId, confirm: true }); assert.equal(r.result.score, 115); assert.equal(r.result.credited, 1); assert.equal(r.result.held, 0);
  const sheet = await call('ln1', 'answerSheet', { attemptId: s.attemptId }); assert.equal(sheet.delivery, 'text'); assert.equal(sheet.questions[0].en.split('\n')[1], 'Second line.');
  assert.deepEqual([sheet.questions[75].outcome, sheet.questions[75].earned], ['credit', 1]);
});

test('2021 with the AZIZ key: scored like a final key, no provisional score, labelled as AZIZ’s in the notes and the sheet', { skip }, async () => {
  const call = (u, a, x) => fn.examHub.run(req(u, a, x)); const ID = 'WB-ANM-GNM-PYQ-2021-S1-A-v1';
  const info = await call('ln2', 'startInfo', { mode: 'previousYear', input: { paperVersionId: ID } }); assert.match(info.instructions.notes.join(' '), /AZIZ answer key.*not an official WBJEEB key/);
  const s = await call('ln2', 'startAttempt', { mode: 'previousYear', input: { paperVersionId: ID }, confirmed: true, startKey: 'pyqtext21001' }); const P = await call('ln2', 'attemptPaper', { attemptId: s.attemptId });
  await call('ln2', 'saveResponses', { attemptId: s.attemptId, changes: P.questions.map((x, i) => ({ q: x.id, s: i < 60 ? ['B'] : ['A'], v: 1 })) });
  const r = await call('ln2', 'submitAttempt', { attemptId: s.attemptId, confirm: true }); assert.equal(r.result.score, 58.75, '60 right, 5 wrong (−0.25 each)');
  assert.equal(r.result.held, 0); assert.equal(r.result.provisional ?? null, null, 'no separate provisional score');
  const sheet = await call('ln2', 'answerSheet', { attemptId: s.attemptId }); assert.equal(sheet.questions[0].authority, 'aziz'); assert.equal(sheet.questions[0].outcome, 'correct'); assert.equal(sheet.questions[64].outcome, 'wrong');
  const card = (await call('ln2', 'modeOptions', {})).previous.find((x) => x.id === ID); assert.equal(card.keyStatus, 'aziz');
});

test('downloads, before or after a test: the question paper without answers, the answer key with explanations, diagrams; only papers learners can see', { skip }, async () => {
  const call = (u, a, x) => fn.examHub.run(req(u, a, x)); const ID = 'WB-ANM-GNM-PYQ-2022-S1-A-v1';
  await db.doc('examProfiles/ln3').set({ uid: 'ln3', aspirantId: 'EXMLN3TTTTTTTT', origin: 'exam', displayName: 'Learner ln3', targetExams: [E], examYear: Y, language: 'en' }); // has not attempted anything
  const q = await call('ln3', 'pyqDownload', { paperVersionId: ID, part: 'paper' }); assert.equal(q.questions.length, 100); assert.equal(q.part, 'paper'); assert.equal(q.maxScore, 115);
  assert.doesNotMatch(JSON.stringify(q), /"correct"|explanation|Synthetic teaching/, 'the question paper carries no answers');
  assert.equal(q.questions[0].bn, 'নমুনা প্রশ্ন 1'); assert.equal(q.questions[60].bn, ''); assert.equal(q.questions[59].picture, true); assert.equal(q.questions[0].picture, false);
  const k = await call('ln3', 'pyqDownload', { paperVersionId: ID, part: 'key' }); assert.deepEqual(k.questions[0].correct, ['B']); assert.deepEqual(k.questions[30].correct, ['A', 'C']);
  assert.equal(k.questions[75].authority, 'withdrawn'); assert.match(k.questions[0].explanationEn, /Synthetic teaching note for question 1/); assert.equal(k.questions[0].explanationBn, 'নমুনা ব্যাখ্যা 1'); assert.equal(k.questions[60].explanationBn, '');
  const a21 = await call('ln3', 'pyqDownload', { paperVersionId: 'WB-ANM-GNM-PYQ-2021-S1-A-v1', part: 'key' }); assert.equal(a21.keyStatus, 'aziz'); assert.equal(a21.questions[0].authority, 'aziz');
  const pic = await call('ln3', 'pyqPictures', { paperVersionId: ID, ns: [59, 60, 100] }); assert.deepEqual(pic.scans.map((x) => [x.n, !!x.data, !!x.missing]), [[59, false, true], [60, true, false], [100, true, false]]);
  assert.match(await err(call('ln3', 'pyqDownload', { paperVersionId: 'WB-ANM-GNM-PYQ-2099-A-v1', part: 'key' })), /not-found/);
  assert.match(await err(call('stranger', 'pyqDownload', { paperVersionId: ID, part: 'key' })), /No Exam Hub profile/);
  await db.doc('paperVersions/ZZ-DRAFT-PYQ-v1').set({ pyq: true, status: 'draft', examId: E, itemIds: ['WB-ANM-GNM-PYQ-2022-S1-A-Q001-v1'], title: 'Draft' });
  assert.match(await err(call('ln3', 'pyqDownload', { paperVersionId: 'ZZ-DRAFT-PYQ-v1', part: 'key' })), /not-found/, 'a draft stays hidden');
  await db.doc('platformConfig/examHub').set({ previewUids: ['ln3'] }, { merge: true });
  assert.equal((await call('ln3', 'pyqDownload', { paperVersionId: 'ZZ-DRAFT-PYQ-v1', part: 'paper' })).draft, true, 'but opens for a preview login');
  await db.doc('platformConfig/examHub').set({ previewUids: [] }, { merge: true }); await db.doc('paperVersions/ZZ-DRAFT-PYQ-v1').delete();
});

test('owner wording corrections: a reason is needed, the previous wording is kept, published papers are locked', { skip }, async () => {
  const before0 = (await db.doc('examItems/WB-ANM-GNM-PYQ-2022-S1-A-Q005-v1').get()).data();
  const text = { en: 'Corrected question 5', bn: 'সংশোধিত প্রশ্ন 5', optionsEn: ['a', 'b', 'c', 'd'], optionsBn: ['ক', 'খ', 'গ', 'ঘ'] };
  assert.match((await admin('pyqEdit', { itemId: 'WB-ANM-GNM-PYQ-2022-S1-A-Q005-v1', text, reason: 'typo fix' })).error, /published/, 'a published paper is locked');
  assert.equal((await admin('pyqWithdraw', { paperId: 'WB-ANM-GNM-PYQ-2022-S1-A-v1' })).ok, true);
  assert.equal((await db.doc('paperVersions/WB-ANM-GNM-PYQ-2022-S1-A-v1').get()).data().status, 'withdrawn');
  assert.match((await admin('pyqEdit', { itemId: 'WB-ANM-GNM-PYQ-2022-S1-A-Q005-v1', text })).error, /reason/);
  assert.match((await admin('pyqEdit', { itemId: 'WB-ANM-GNM-PYQ-2022-S1-A-Q005-v1', text: { ...text, optionsEn: ['a', 'b'] }, reason: 'typo fix' })).error, /all four English options/);
  const ok = await admin('pyqEdit', { itemId: 'WB-ANM-GNM-PYQ-2022-S1-A-Q005-v1', text, reason: 'typo checked against the printed paper' }); assert.equal(ok.ok, true); assert.deepEqual(ok.changed, ['text']);
  const after = (await db.doc('examItems/WB-ANM-GNM-PYQ-2022-S1-A-Q005-v1').get()).data(); assert.equal(after.en, 'Corrected question 5'); assert.equal(after.options[3].bn, 'ঘ');
  assert.equal(after.textRevisions.length, 1); assert.equal(after.textRevisions[0].before.en, before0.en); assert.equal(after.textRevisions[0].reason, 'typo checked against the printed paper');
  const rows = (await admin('pyqQuestions', { paperId: 'WB-ANM-GNM-PYQ-2022-S1-A-v1' })).rows; assert.equal(rows[4].en, 'Corrected question 5'); assert.equal(rows[4].textEdits, 1); assert.equal(rows[59].picture, true);
});
