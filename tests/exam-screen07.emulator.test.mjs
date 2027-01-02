// Mark 07 batch on the Firestore emulator: draft import (owner), draft preview, the question paper without keys, autosave,
// submission and exact scoring. A synthetic paper in the owner's file format; no real questions.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-screen07'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let BP;
const areq = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data });
const req = (uid, action, args) => areq(uid, { action, args });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1;
const NAMES = { lifeScience: 'Life Science', physicalScience: 'Physical Science', basicEnglish: 'Basic English', mathematics: 'Mathematics', generalKnowledge: 'General Knowledge', logicalReasoning: 'Logical Reasoning' };
function synthetic(id = 'TEST-P01', version = 1) {
  const questions = []; const solutions = [];
  for (let n = 1; n <= 100; n += 1) { const sec = BP.sections.find((x) => n >= x.from && n <= x.to); const multi = !!(sec.catII && n >= sec.catII[0]); const qid = id + '-Q' + String(n).padStart(3, '0');
    questions.push({ questionId: qid, number: n, subject: NAMES[sec.subject], category: multi ? 2 : 1, maxMarks: multi ? 2 : 1, selection: multi ? 'multiple' : 'single', en: 'Synthetic question ' + n, bn: sec.englishOnly ? '' : 'নমুনা প্রশ্ন ' + n,
      options: ['A', 'B', 'C', 'D'].map((o) => ({ id: o, en: 'Option ' + o + ' of ' + n, bn: sec.englishOnly ? '' : 'বিকল্প ' + o })), ...(n === 100 ? { figure: { type: 'squareGrid', rows: 3, columns: 4 } } : {}) });
    solutions.push({ questionId: qid, correctOptionIds: multi ? ['A', 'C', 'D'] : ['B'], explanationBn: 'ব্যাখ্যা ' + n, topic: 'Topic ' + (n % 5), difficulty: 'medium', format: 'association' }); }
  return { paper: { paperId: id, title: 'Synthetic Set 01', version, status: 'draft', durationSeconds: 5400, maxMarks: 115, questionCount: 100, questions }, private: { paperId: id, version, solutions } };
}
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); BP = require('./exam-stats.js').BLUEPRINTS[E];
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' }); await db.doc('platformAdmins/staff1').set({ email: 'staff1@example.com', legalRoles: ['support-agent'] });
  for (const uid of ['pv1', 'kid1']) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'RRRRRR', origin: 'exam', displayName: 'Learner ' + uid, targetExams: [E], examYear: Y, language: 'en' });
});

test('owner import: dry run, hidden drafts, keys apart, a released paper is never overwritten, undo', { skip }, async () => {
  const f = synthetic();
  assert.match(await err(fn.adminExamImport.run(areq('staff1', { action: 'dryRun', ...f }))), /Only the owner can import exam papers/);
  const bad = synthetic(); bad.private.solutions[0].correctOptionIds = ['A', 'B']; bad.paper.questions[61].bn = 'x'; delete bad.paper.questions[5].bn;
  const b = await fn.adminExamImport.run(areq('owner1', { action: 'dryRun', ...bad })); assert.equal(b.ok, false);
  assert.ok(b.problems.some((x) => /Q1 .* is single-answer but its key has 2 answers/.test(x))); assert.ok(b.problems.some((x) => /Q6 .* has no Bengali text/.test(x)));
  const d = await fn.adminExamImport.run(areq('owner1', { action: 'dryRun', ...f })); assert.equal(d.ok, true); assert.deepEqual(d.counts, { create: 201, same: 0, update: 0 });
  const a = await fn.adminExamImport.run(areq('owner1', { action: 'apply', batchId: 'IMP-TESTBATCH1', ...f })); assert.equal(a.ok, true);
  const it = (await db.doc('examItems/TEST-P01-Q001-v1').get()).data(); assert.equal(it.status, 'draft'); assert.equal(it.subject, 'lifeScience'); assert.ok(!('correctOptionIds' in it), 'no key on the question');
  assert.deepEqual((await db.doc('examKeys/TEST-P01-Q001-v1').get()).data().correctOptionIds, ['B']); assert.equal((await db.doc('examItems/TEST-P01-Q070-v1').get()).data().bn, '', 'English-only section');
  assert.deepEqual((await fn.adminExamImport.run(areq('owner1', { action: 'dryRun', ...f }))).counts, { create: 0, same: 201, update: 0 }, 'identical drafts');
  const o = await fn.examHub.run(req('kid1', 'modeOptions', {})); assert.equal(o.total, 0, 'drafts are invisible'); assert.deepEqual(o.previews, []);
  await db.doc('paperVersions/TEST-P01-v1').update({ status: 'published' });
  assert.match((await fn.adminExamImport.run(areq('owner1', { action: 'dryRun', ...f }))).problems.join(), /already released, so this file can never overwrite it/);
  await db.doc('paperVersions/TEST-P01-v1').update({ status: 'draft' });
  const u = await fn.adminExamImport.run(areq('owner1', { action: 'undo', batchId: 'IMP-TESTBATCH1' })); assert.equal(u.removed, 201);
  assert.equal((await db.doc('examItems/TEST-P01-Q001-v1').get()).exists, false);
  await fn.adminExamImport.run(areq('owner1', { action: 'apply', batchId: 'IMP-TESTBATCH2', ...f }));
});

test('Mark 07: a previewer takes the draft; the paper comes without keys; autosave keeps the newest; Mark 09 scoring vectors', { skip }, async () => {
  assert.match(await err(fn.examHub.run(req('kid1', 'startAttempt', { mode: 'fullMock', input: { previewPaperId: 'TEST-P01-v1' }, confirmed: true, startKey: 'pvkid0000001' }))), /Draft preview is not switched on for this login/);
  await db.doc('platformConfig/examHub').set({ previewUids: ['pv1'] }, { merge: true });
  assert.deepEqual((await fn.examHub.run(req('pv1', 'modeOptions', {}))).previews.map((x) => x.id), ['TEST-P01-v1']);
  const start = (key) => fn.examHub.run(req('pv1', 'startAttempt', { mode: 'fullMock', input: { previewPaperId: 'TEST-P01-v1' }, confirmed: true, startKey: key }));
  const s1 = await start('allright0001'); assert.equal(s1.count, 100);
  const P = await fn.examHub.run(req('pv1', 'attemptPaper', { attemptId: s1.attemptId }));
  assert.equal(P.questions.length, 100); assert.deepEqual(P.questions.slice(0, 2).map((q) => q.n), [1, 2]); assert.equal(P.questions[35].selection, 'multiple'); assert.equal(P.questions[70].bn, '');
  assert.deepEqual(P.questions[99].figure, { type: 'squareGrid', rows: 3, columns: 4 });
  assert.doesNotMatch(JSON.stringify(P), /correctOptionIds|explanation|ব্যাখ্যা/, 'no keys or explanations reach the learner');
  assert.match(await err(fn.examHub.run(req('kid1', 'attemptPaper', { attemptId: s1.attemptId }))), /not-found/, 'only the owner of the attempt');
  const all = P.questions.map((q) => ({ q: q.id, s: q.selection === 'multiple' ? ['A', 'C', 'D'] : ['B'], v: 2 }));
  await fn.examHub.run(req('pv1', 'saveResponses', { attemptId: s1.attemptId, changes: all }));
  const old = await fn.examHub.run(req('pv1', 'saveResponses', { attemptId: s1.attemptId, changes: [{ q: P.questions[0].id, s: ['A'], v: 1 }] })); assert.equal(old.saved[P.questions[0].id], 2, 'an older save never wins');
  await fn.examHub.run(req('pv1', 'saveResponses', { attemptId: s1.attemptId, changes: [{ q: P.questions[1].id, s: [], m: true, v: 3 }, { q: P.questions[1].id, s: ['B'], m: true, v: 4 }] })); // clear, then answer + mark
  assert.match(await err(fn.examHub.run(req('pv1', 'submitAttempt', { attemptId: s1.attemptId }))), /Confirm the submission first/);
  const r1 = await fn.examHub.run(req('pv1', 'submitAttempt', { attemptId: s1.attemptId, confirm: true })); assert.equal(r1.result.score, 115, 'all correct = 115'); assert.equal(r1.result.display, '115.00');
  assert.equal((await fn.examHub.run(req('pv1', 'submitAttempt', { attemptId: s1.attemptId, confirm: true }))).result.score, 115, 'submitting twice changes nothing');
  assert.match(await err(fn.examHub.run(req('pv1', 'saveResponses', { attemptId: s1.attemptId, changes: [{ q: P.questions[0].id, s: ['A'], v: 9 }] }))), /This test is finished/, 'edits locked');
  const s2 = await start('allwrong0001'); const W = P.questions.map((q) => ({ q: q.id, s: q.selection === 'multiple' ? ['B'] : ['A'], v: 1 }));
  await fn.examHub.run(req('pv1', 'saveResponses', { attemptId: s2.attemptId, changes: W }));
  const r2 = await fn.examHub.run(req('pv1', 'submitAttempt', { attemptId: s2.attemptId, confirm: true })); assert.equal(r2.result.score, -21.25, 'all incorrect = −21.25'); assert.equal(r2.result.penalty, 21.25);
  const s3 = await start('partial00001'); // three Category II answers worth 2/3 each = 2.00 (key A, C, D; choose A only)
  await fn.examHub.run(req('pv1', 'saveResponses', { attemptId: s3.attemptId, changes: [35, 36, 37].map((i) => ({ q: P.questions[i].id, s: ['A'], v: 1 })) }));
  const r3 = await fn.examHub.run(req('pv1', 'submitAttempt', { attemptId: s3.attemptId, confirm: true })); assert.equal(r3.result.display, '2.00'); assert.equal(r3.result.partial, 3); assert.equal(r3.result.blank, 97);
  const s4 = await start('blank0000001'); const r4 = await fn.examHub.run(req('pv1', 'submitAttempt', { attemptId: s4.attemptId, confirm: true })); assert.equal(r4.result.score, 0, 'all blank = 0');
  const dsh = await fn.examHub.run(req('pv1', 'dashboard', {})); assert.equal(dsh.testsAttempted, 0, 'previews never count');
});

test('W057: when time runs out the test is submitted and locked', { skip }, async () => {
  const s = await fn.examHub.run(req('pv1', 'startAttempt', { mode: 'fullMock', input: { previewPaperId: 'TEST-P01-v1' }, confirmed: true, startKey: 'expiry000001' }));
  await db.doc('examAttempts/' + s.attemptId).update({ deadlineAtMs: Date.now() - 10000 });
  const p = await fn.examHub.run(req('pv1', 'attemptPaper', { attemptId: s.attemptId })); assert.equal(p.status, 'submitted'); assert.equal(p.result.score, 0); assert.ok(!p.questions);
  assert.equal((await db.doc('examAttempts/' + s.attemptId).get()).data().finishedBy, 'time');
});

test('owner 31 Dec 2026: release to every learner (under review), open new tests, choose a set, withdraw keeps scores, undo never touches released', { skip }, async () => {
  const f2 = synthetic('TEST-P02'); f2.paper.title = 'Synthetic Set 02';
  await fn.adminExamImport.run(areq('owner1', { action: 'apply', batchId: 'IMP-TESTBATCH3', ...f2 }));
  assert.match(await err(fn.adminExamImport.run(areq('staff1', { action: 'release', paperIds: ['TEST-P01-v1'] }))), /Only the owner/);
  const r = await fn.adminExamImport.run(areq('owner1', { action: 'release', paperIds: ['TEST-P01-v1', 'TEST-P02-v1'] })); assert.deepEqual(r.done, ['TEST-P01-v1', 'TEST-P02-v1']);
  assert.equal((await db.doc('examItems/TEST-P01-Q050-v1').get()).data().status, 'published');
  await fn.adminExamImport.run(areq('owner1', { action: 'setStarts', open: true })); assert.equal((await fn.adminExamImport.run(areq('owner1', { action: 'list' }))).startsOpen, true);
  const hub = require('./exam-hub.js').makeExamHub({ db, HttpsError: require('firebase-functions/v2/https').HttpsError, Timestamp: require('firebase-admin/firestore').Timestamp, workspacesOf: async () => [], randomInt: () => 1, policy: null });
  const call = (uid, name, d) => hub[name]({ auth: { uid } }, d);
  const o = await call('kid1', 'modeOptions', {});
  assert.deepEqual(o.fullMock.sets.map((x) => x.title), ['Synthetic Set 01', 'Synthetic Set 02'], 'owner 2 Jan 2027: learners never see the review label'); assert.equal(o.total, 200, 'both papers feed the practice pool');
  assert.equal(o.subjects.find((x) => x.key === 'lifeScience').count, 80);
  const a = await call('kid1', 'startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-P02-v1' }, confirmed: true, startKey: 'realkid00001' });
  assert.equal(a.title, 'Synthetic Set 02'); assert.equal((await db.doc('paperVersions/TEST-P02-v1').get()).data().reviewStatus, 'under-review', 'the owner still sees it'); const P = await call('kid1', 'attemptPaper', { attemptId: a.attemptId }); assert.match(P.questions[0].id, /^TEST-P02-/);
  await fn.adminExamImport.run(areq('owner1', { action: 'withdraw', paperIds: ['TEST-P02-v1'] }));
  const res = await call('kid1', 'submitAttempt', { attemptId: a.attemptId, confirm: true }); assert.equal(res.status, 'submitted', 'a running test of a withdrawn paper can still be finished');
  const hub2 = require('./exam-hub.js').makeExamHub({ db, HttpsError: require('firebase-functions/v2/https').HttpsError, Timestamp: require('firebase-admin/firestore').Timestamp, workspacesOf: async () => [], randomInt: () => 1, policy: null });
  assert.deepEqual((await hub2.modeOptions({ auth: { uid: 'kid1' } }, {})).fullMock.sets.map((x) => x.id), ['TEST-P01-v1'], 'withdrawn paper hidden');
  assert.equal((await db.doc('examAttempts/' + a.attemptId).get()).data().status, 'submitted', 'score kept');
  await fn.adminExamImport.run(areq('owner1', { action: 'undo', batchId: 'IMP-TESTBATCH2' }));
  assert.equal((await db.doc('examItems/TEST-P01-Q001-v1').get()).exists, true, 'undo never deletes a released paper'); assert.equal((await db.doc('examKeys/TEST-P01-Q001-v1').get()).exists, true, 'nor its keys');
  assert.match((await fn.adminExamImport.run(areq('owner1', { action: 'dryRun', ...f2 }))).problems.join(), /already released/, 'a withdrawn paper is never overwritten either');
});
