// Pause and resume on the Firestore emulator: practice tests only, at most 7 pauses per paper, the clock stops while paused,
// no saving or questions while paused, a paused test never times out, and it can still be submitted. Synthetic paper only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-pause08'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let BP;
const areq = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data });
const req = (uid, action, args) => areq(uid, { action, args });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1;
const NAMES = { lifeScience: 'Life Science', physicalScience: 'Physical Science', basicEnglish: 'Basic English', mathematics: 'Mathematics', generalKnowledge: 'General Knowledge', logicalReasoning: 'Logical Reasoning' };
function synthetic(id = 'TEST-PZ1', version = 1) {
  const questions = []; const solutions = [];
  for (let n = 1; n <= 100; n += 1) { const sec = BP.sections.find((x) => n >= x.from && n <= x.to); const multi = !!(sec.catII && n >= sec.catII[0]); const qid = id + '-Q' + String(n).padStart(3, '0');
    questions.push({ questionId: qid, number: n, subject: NAMES[sec.subject], category: multi ? 2 : 1, maxMarks: multi ? 2 : 1, selection: multi ? 'multiple' : 'single', en: 'Synthetic question ' + n, bn: sec.englishOnly ? '' : 'নমুনা প্রশ্ন ' + n,
      options: ['A', 'B', 'C', 'D'].map((o) => ({ id: o, en: 'Option ' + o + ' of ' + n, bn: sec.englishOnly ? '' : 'বিকল্প ' + o })) });
    solutions.push({ questionId: qid, correctOptionIds: multi ? ['A', 'C', 'D'] : ['B'], explanationBn: 'ব্যাখ্যা ' + n, topic: 'Topic ' + (n % 5), difficulty: 'medium', format: 'association' }); }
  return { paper: { paperId: id, title: 'Synthetic Pause Set', version, status: 'draft', durationSeconds: 5400, maxMarks: 115, questionCount: 100, questions }, private: { paperId: id, version, solutions } };
}
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); BP = require('./exam-stats.js').BLUEPRINTS[E];
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' });
  await db.doc('examProfiles/pz1').set({ uid: 'pz1', aspirantId: 'EXMPZ1RRRRRRR', origin: 'exam', displayName: 'Learner pz1', targetExams: [E], examYear: Y, language: 'en' });
  await fn.adminExamImport.run(areq('owner1', { action: 'apply', batchId: 'IMP-PAUSE0001', ...synthetic() }));
  await fn.adminExamImport.run(areq('owner1', { action: 'release', paperIds: ['TEST-PZ1-v1'] }));
  await db.doc('platformConfig/examHub').set({ newStartsOpen: true }, { merge: true });
});

test('pause stops the clock, hides the paper, blocks saving, and allows 7 pauses per paper', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('pz1', a, x));
  const s = await call('startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' }, confirmed: true, startKey: 'pausekey0001' });
  const P = await call('attemptPaper', { attemptId: s.attemptId }); assert.equal(P.pausable, true); assert.equal(P.pausesLeft, 7); assert.equal(P.paused, false);
  await call('saveResponses', { attemptId: s.attemptId, changes: [{ q: P.questions[0].id, s: ['B'], m: false, v: 1 }] });
  const ref = db.doc('examAttempts/' + s.attemptId);
  for (let i = 1; i <= 7; i += 1) {
    const before = (await ref.get()).data().deadlineAtMs;
    const p = await call('pauseAttempt', { attemptId: s.attemptId }); assert.equal(p.paused, true); assert.equal(p.pausesUsed, i); assert.equal(p.pausesLeft, 7 - i);
    assert.ok(p.remainingMs > 89 * 60000 && p.remainingMs <= 90 * 60000, 'time left is kept');
    assert.equal((await call('pauseAttempt', { attemptId: s.attemptId })).pausesUsed, i, 'pausing twice uses one pause');
    const x = await call('attemptPaper', { attemptId: s.attemptId }); assert.equal(x.paused, true); assert.equal(x.questions, undefined, 'no questions while paused');
    assert.match(await err(call('saveResponses', { attemptId: s.attemptId, changes: [{ q: P.questions[1].id, s: ['A'], m: false, v: 1 }] })), /paused/);
    if (i === 3) { // a paused test never runs out of time, even past its old deadline
      await ref.update({ deadlineAtMs: Date.now() - 3600000 }); assert.equal((await call('attemptPaper', { attemptId: s.attemptId })).status, 'in_progress');
      const ds = await call('dashboard', {}); assert.equal(ds.active.paused, true); assert.equal(ds.active.expired, false);
    }
    const r = await call('resumeAttempt', { attemptId: s.attemptId }); assert.equal(r.paused, false);
    assert.ok(r.deadlineAtMs - r.serverNowMs === p.remainingMs, 'resume gives back exactly the time left'); assert.ok(r.deadlineAtMs > r.serverNowMs && before > 0);
  }
  assert.match(await err(call('pauseAttempt', { attemptId: s.attemptId })), /used all 7 pauses/);
  const back = await call('attemptPaper', { attemptId: s.attemptId }); assert.deepEqual(back.responses[P.questions[0].id].s, ['B'], 'answers survive pauses'); assert.equal(back.pausesLeft, 0);
  const a = (await ref.get()).data(); assert.equal(a.pauseLog.length, 7); assert.ok(a.pauseLog.every((x) => x.resumedAtMs >= x.pausedAtMs));
  const f = await call('submitAttempt', { attemptId: s.attemptId, confirm: true }); assert.equal(f.result.score, 1);
});

test('a paused test blocks a new start and can be submitted while paused; ranked tests cannot pause', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('pz1', a, x));
  const s = await call('startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' }, confirmed: true, startKey: 'pausekey0002' });
  await call('pauseAttempt', { attemptId: s.attemptId });
  const info = await call('startInfo', { mode: 'subject', input: { subject: 'lifeScience', count: 10 } });
  assert.ok(info.checks.some((c) => c.key === 'running' && !c.ok && /paused test/.test(c.text)));
  const f = await call('submitAttempt', { attemptId: s.attemptId, confirm: true }); assert.equal(f.status, 'submitted'); assert.equal(f.result.score, 0);
  assert.match(await err(call('resumeAttempt', { attemptId: s.attemptId })), /finished/);
  const s2 = await call('startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' }, confirmed: true, startKey: 'pausekey0003' });
  await db.doc('examAttempts/' + s2.attemptId).update({ ranked: true });
  assert.match(await err(call('pauseAttempt', { attemptId: s2.attemptId })), /cannot be paused/);
  assert.equal((await call('attemptPaper', { attemptId: s2.attemptId })).pausable, false);
});

test('answer sheet: only after submission, only the owner, with the real answers, marks and explanations; ranked waits for release', { skip }, async () => {
  const call = (a, x, uid = 'pz3') => fn.examHub.run(req(uid, a, x));
  await db.doc('examProfiles/pz3').set({ uid: 'pz3', aspirantId: 'EXMPZ3RRRRRRR', origin: 'exam', displayName: 'Learner pz3', targetExams: [E], examYear: Y, language: 'en' });
  await db.doc('examProfiles/pz2').set({ uid: 'pz2', aspirantId: 'EXMPZ2RRRRRRR', origin: 'exam', displayName: 'Learner pz2', targetExams: [E], examYear: Y, language: 'en' });
  const s = await call('startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' }, confirmed: true, startKey: 'sheetkey0001' });
  const P = await call('attemptPaper', { attemptId: s.attemptId }); const q = (n) => P.questions[n - 1].id;
  await call('saveResponses', { attemptId: s.attemptId, changes: [{ q: q(1), s: ['B'], v: 1 }, { q: q(2), s: ['A'], m: true, v: 1 }, { q: q(36), s: ['A', 'C'], v: 1 }] });
  assert.match(await err(call('answerSheet', { attemptId: s.attemptId })), /after you submit/);
  await call('submitAttempt', { attemptId: s.attemptId, confirm: true });
  assert.match(await err(call('answerSheet', { attemptId: s.attemptId }, 'pz2')), /not found/i, 'another learner cannot open it');
  const A = await call('answerSheet', { attemptId: s.attemptId });
  assert.equal(A.questions.length, 100); assert.equal(A.title, 'Synthetic Pause Set'); assert.equal(A.result.display, (1 - 0.25 + 2 * 2 / 3).toFixed(2));
  const [a1, a2, a36, a3] = [A.questions[0], A.questions[1], A.questions[35], A.questions[2]];
  assert.deepEqual([a1.yours, a1.correct, a1.outcome, a1.earned], [['B'], ['B'], 'correct', 1]);
  assert.deepEqual([a2.yours, a2.outcome, a2.earned, a2.marked], [['A'], 'wrong', -0.25, true]);
  assert.equal(a36.outcome, 'partial'); assert.ok(Math.abs(a36.earned - 4 / 3) < 1e-9); assert.deepEqual(a36.correct, ['A', 'C', 'D']);
  assert.deepEqual([a3.yours, a3.outcome, a3.earned], [[], 'blank', 0]);
  assert.equal(a1.explanationBn, 'ব্যাখ্যা 1'); assert.equal(A.questions[69].explanationBn, '', 'English-only section shows no Bengali');
  await db.doc('examAttempts/' + s.attemptId).update({ ranked: true, resultReleaseAtMs: Date.now() + 3600000 });
  assert.match(await err(call('answerSheet', { attemptId: s.attemptId })), /when the result is released/);
});

test('owner 2 Jan 2027: a submitted set moves to Attempted; a reattempt is scored apart and the first score counts', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('pz4', a, x));
  await db.doc('examProfiles/pz4').set({ uid: 'pz4', aspirantId: 'EXMPZ4RRRRRRR', origin: 'exam', displayName: 'Learner pz4', targetExams: [E], examYear: Y, language: 'en' });
  const set = async () => (await call('modeOptions', {})).fullMock.sets.find((x) => x.id === 'TEST-PZ1-v1');
  assert.deepEqual([(await set()).attempts, (await set()).first], [0, null], 'a new set');
  const one = await call('startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' }, confirmed: true, startKey: 'reatt0000001' });
  const P = await call('attemptPaper', { attemptId: one.attemptId });
  await call('saveResponses', { attemptId: one.attemptId, changes: [{ q: P.questions[0].id, s: ['B'], v: 1 }] });
  await call('submitAttempt', { attemptId: one.attemptId, confirm: true });
  const s1 = await set(); assert.equal(s1.attempts, 1); assert.equal(s1.first.id, one.attemptId); assert.equal(s1.first.score, 1); assert.equal(s1.last, null);
  const info = await call('startInfo', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' } }); assert.equal(info.instructions.reattempt, 1);
  const two = await call('startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-PZ1-v1' }, confirmed: true, startKey: 'reatt0000002' });
  const a2 = (await db.doc('examAttempts/' + two.attemptId).get()).data(); assert.equal(a2.retryOf, one.attemptId); assert.equal(a2.attemptNo, 2);
  const P2 = await call('attemptPaper', { attemptId: two.attemptId });
  await call('saveResponses', { attemptId: two.attemptId, changes: P2.questions.slice(0, 30).map((x) => ({ q: x.id, s: ['B'], v: 1 })) });
  await call('submitAttempt', { attemptId: two.attemptId, confirm: true });
  const s2 = await set(); assert.equal(s2.attempts, 2); assert.equal(s2.first.score, 1, 'the first score stays'); assert.equal(s2.last.score, 30); assert.equal(s2.last.n, 2);
  const d = await call('dashboard', {}); assert.equal(d.testsAttempted, 1, 'a reattempt is not a new test'); assert.equal(d.bestScore, 1, 'full mock numbers use the first attempt');
  assert.equal(d.answersAttempted, 1, 'accuracy uses first attempts only');
  const r = d.results.find((x) => x.id === two.attemptId); assert.equal(r.retry, true); assert.equal(r.attemptNo, 2);
});
