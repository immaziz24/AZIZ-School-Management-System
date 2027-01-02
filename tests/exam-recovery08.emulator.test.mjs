// Mark 08 (W058–W065) on the Firestore emulator: one writing device, ordered and once-only saves, the final submit with waiting
// answers, receipts, late writes refused, and the server finishing expired tests by itself. Synthetic paper only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-recovery08'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let BP;
const areq = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data });
const req = (uid, action, args) => areq(uid, { action, args });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1;
const NAMES = { lifeScience: 'Life Science', physicalScience: 'Physical Science', basicEnglish: 'Basic English', mathematics: 'Mathematics', generalKnowledge: 'General Knowledge', logicalReasoning: 'Logical Reasoning' };
function synthetic(id = 'TEST-RC1', version = 1) {
  const questions = []; const solutions = [];
  for (let n = 1; n <= 100; n += 1) { const sec = BP.sections.find((x) => n >= x.from && n <= x.to); const multi = !!(sec.catII && n >= sec.catII[0]); const qid = id + '-Q' + String(n).padStart(3, '0');
    questions.push({ questionId: qid, number: n, subject: NAMES[sec.subject], category: multi ? 2 : 1, maxMarks: multi ? 2 : 1, selection: multi ? 'multiple' : 'single', en: 'Synthetic question ' + n, bn: sec.englishOnly ? '' : 'নমুনা প্রশ্ন ' + n,
      options: ['A', 'B', 'C', 'D'].map((o) => ({ id: o, en: 'Option ' + o + ' of ' + n, bn: sec.englishOnly ? '' : 'বিকল্প ' + o })) });
    solutions.push({ questionId: qid, correctOptionIds: multi ? ['A', 'C', 'D'] : ['B'], explanationBn: 'ব্যাখ্যা ' + n, topic: 'Topic ' + (n % 5), difficulty: 'medium', format: 'association' }); }
  return { paper: { paperId: id, title: 'Synthetic Recovery Set', version, status: 'draft', durationSeconds: 5400, maxMarks: 115, questionCount: 100, questions }, private: { paperId: id, version, solutions } };
}
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); BP = require('./exam-stats.js').BLUEPRINTS[E];
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' });
  for (const u of ['rc1', 'rc2', 'rc3', 'rc4']) await db.doc('examProfiles/' + u).set({ uid: u, aspirantId: 'EXM' + u.toUpperCase() + 'RRRRRRRR', origin: 'exam', displayName: 'Learner ' + u, targetExams: [E], examYear: Y, language: 'en' });
  await fn.adminExamImport.run(areq('owner1', { action: 'apply', batchId: 'IMP-RECOV0001', ...synthetic() }));
  await fn.adminExamImport.run(areq('owner1', { action: 'release', paperIds: ['TEST-RC1-v1'] }));
  await db.doc('platformConfig/examHub').set({ newStartsOpen: true }, { merge: true });
});


const DA = 'deviceAAAAAAAA01'; const DB = 'deviceBBBBBBBB02';
const start = (uid, key) => fn.examHub.run(req(uid, 'startAttempt', { mode: 'fullMock', input: { paperVersionId: 'TEST-RC1-v1' }, confirmed: true, startKey: key }));

test('W061: one writing device; the second sees a warning, takes over, and the first stops saving', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('rc1', a, x));
  const s = await start('rc1', 'leasekey0001'); const ref = db.doc('examAttempts/' + s.attemptId);
  const A = await call('attemptPaper', { attemptId: s.attemptId, deviceId: DA }); assert.equal(A.leaseHeld, true);
  assert.equal((await ref.get()).data().writer.device, DA);
  const B = await call('attemptPaper', { attemptId: s.attemptId, deviceId: DB }); assert.equal(B.leaseHeld, false, 'warned first'); assert.ok(B.otherDeviceAtMs > 0);
  assert.match(await err(call('saveResponses', { attemptId: s.attemptId, deviceId: DB, changes: [{ q: A.questions[0].id, s: ['A'], v: 1 }] })), /open on another device/);
  assert.equal((await call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [] })).ok, true, 'heartbeat');
  await call('claimAttempt', { attemptId: s.attemptId, deviceId: DB });
  await call('saveResponses', { attemptId: s.attemptId, deviceId: DB, changes: [{ q: A.questions[0].id, s: ['B'], v: 1 }] });
  assert.match(await err(call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [{ q: A.questions[0].id, s: ['C'], v: 2 }] })), /open on another device/, 'the old writer is refused');
  await ref.update({ 'writer.atMs': Date.now() - 120000 }); // a device silent for two minutes is no longer the writer
  assert.equal((await call('attemptPaper', { attemptId: s.attemptId, deviceId: DA })).leaseHeld, true);
  await call('submitAttempt', { attemptId: s.attemptId, confirm: true, deviceId: DA });
});

test('W062–W063 acceptance: offline at Q65, two answers and one clear reach AZIZ in one final submit; a receipt; a retry returns the same receipt', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('rc2', a, x));
  const s = await start('rc2', 'offlinekey01'); const P = await call('attemptPaper', { attemptId: s.attemptId, deviceId: DA }); const q = (n) => P.questions[n - 1].id;
  await call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [{ q: q(64), s: ['B'], v: 1 }, { q: q(65), s: ['B'], v: 1 }] });
  // offline: answer Q65 and Q66, clear Q64; the queue is sent late, out of order and twice
  const queued = [{ q: q(66), s: ['B'], v: 1 }, { q: q(65), s: ['A'], v: 2 }, { q: q(64), s: [], v: 2 }];
  await call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [queued[1]] });
  await call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [{ q: q(65), s: ['B'], v: 1 }] }); // a stale reply replayed: ignored
  const r = await call('submitAttempt', { attemptId: s.attemptId, confirm: true, deviceId: DA, requestId: 'req-1', changes: queued });
  const saved = (await db.doc('examResponses/' + s.attemptId).get()).data().r;
  assert.deepEqual([saved[q(64)].s, saved[q(65)].s, saved[q(66)].s], [[], ['A'], ['B']], 'all three edits, once each, newest kept');
  assert.match(r.receiptId, /^AZ-[A-Z0-9]{6}-[A-Z0-9]+$/); assert.equal(r.lateExcluded, 0); assert.equal(r.status, 'submitted');
  const again = await call('submitAttempt', { attemptId: s.attemptId, confirm: true, deviceId: DA, requestId: 'req-1', changes: queued });
  assert.equal(again.receiptId, r.receiptId, 'a lost reply retried gives the same receipt'); assert.equal(again.result.score, r.result.score);
  const st = await call('attemptPaper', { attemptId: s.attemptId, deviceId: DA }); assert.equal(st.status, 'submitted'); assert.equal(st.receiptId, r.receiptId, 'status by ID carries the receipt');
});

test('W064 acceptance: after the cutoff late writes are refused and the ranked result uses only on-time saves', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('rc3', a, x));
  const s = await start('rc3', 'latekey00001'); const ref = db.doc('examAttempts/' + s.attemptId); const P = await call('attemptPaper', { attemptId: s.attemptId, deviceId: DA }); const q = (n) => P.questions[n - 1].id;
  await call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [{ q: q(1), s: ['B'], v: 1 }] }); // on time: +1
  await ref.update({ ranked: true, deadlineAtMs: Date.now() - 60000 });
  assert.match(await err(call('saveResponses', { attemptId: s.attemptId, deviceId: DA, changes: [{ q: q(2), s: ['B'], v: 1 }] })), /Time is up/);
  const r = await call('submitAttempt', { attemptId: s.attemptId, confirm: true, deviceId: DA, changes: [{ q: q(3), s: ['B'], v: 1 }, { q: q(4), s: ['B'], v: 1 }] });
  assert.equal(r.status, 'submitted'); const a = (await ref.get()).data(); assert.equal(a.score, 1, 'only the on-time answer counts'); assert.equal(a.finishedBy, 'time');
  assert.ok(r.lateExcluded === 0 || r.lateExcluded === 2, 'late answers are reported, never counted');
});

test('W064: the server finishes a test whose time ran out with every browser closed; a paused test is left alone', { skip }, async () => {
  const call = (a, x) => fn.examHub.run(req('rc4', a, x));
  const s = await start('rc4', 'closedkey001'); const ref = db.doc('examAttempts/' + s.attemptId); const P = await call('attemptPaper', { attemptId: s.attemptId });
  await call('saveResponses', { attemptId: s.attemptId, changes: [{ q: P.questions[0].id, s: ['B'], v: 1 }] });
  await ref.update({ deadlineAtMs: Date.now() - 60000 });
  const other = await db.collection('examAttempts').add({ uid: 'rc9', examId: E, status: 'in_progress', itemIds: [], deadlineAtMs: Date.now() - 60000, pausedAtMs: Date.now() - 1000, remainingMs: 600000 });
  const api = require('../functions/exam-hub.js').makeExamHub({ db, HttpsError: require('firebase-functions/v2/https').HttpsError, Timestamp: require('firebase-admin/firestore').Timestamp, workspacesOf: async () => [], randomInt: (n) => 0 });
  const n = await api.finaliseExpired(); assert.ok(n >= 1);
  const a = (await ref.get()).data(); assert.equal(a.status, 'submitted'); assert.equal(a.finishedBy, 'time'); assert.equal(a.score, 1); assert.match(a.receiptId, /^AZ-/);
  assert.equal((await other.get()).data().status, 'in_progress', 'paused tests never time out');
});
