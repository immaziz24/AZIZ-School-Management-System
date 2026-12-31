// Mark 04 on the Firestore emulator: the dashboard returns the learner's own counts, the live window, and exam-scoped cards.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-dash04'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, action, args) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data: { action, args } });
const Y = new Date().getFullYear() + 1; const H = 3600000;
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  for (const uid of ['new1', 'old1']) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'ZZZZ', origin: 'exam', displayName: 'Test ' + uid, targetExams: ['wb-anm-gnm'], examYear: Y, language: 'en', alerts: { firstPaper: true } });
  const t = Date.now();
  await db.doc('examAttempts/o1').set({ uid: 'old1', examId: 'wb-anm-gnm', blueprintId: 'wb-anm-gnm-2027-v1', mode: 'fullMock', status: 'submitted', score: 70, maxScore: 115, attempted: 90, fullyCorrect: 60, partial: 4, submittedAtMs: t - 2 * H });
  await db.doc('examAttempts/o2').set({ uid: 'old1', examId: 'wb-anm-gnm', mode: 'daily', status: 'in_progress', startedAtMs: t - 60000, deadlineAtMs: t + 600000 });
  await db.doc('examAttempts/o3').set({ uid: 'old1', examId: 'demo-other', mode: 'fullMock', status: 'submitted', score: 10, maxScore: 50, attempted: 10, fullyCorrect: 1, submittedAtMs: t - 3 * H });
  for (const [id, uid, examId] of [['b1', 'old1', 'wb-anm-gnm'], ['b2', 'old1', 'wb-anm-gnm'], ['b3', 'new1', 'demo-other']]) await db.doc('examBookmarks/' + id).set({ uid, examId });
  await db.doc('examRevisionItems/r1').set({ uid: 'old1', examId: 'wb-anm-gnm' });
  await db.doc('paperVersions/live1').set({ examId: 'wb-anm-gnm', status: 'published', mode: 'live', title: 'Sunday live mock', startAtMs: t + 24 * H, endAtMs: t + 26 * H });
});

test('acceptance: a new learner sees no fabricated performance — zeros for counts, dashes for scores, rank and streak', { skip }, async () => {
  const d = await fn.examHub.run(req('new1', 'dashboard', {}));
  assert.equal(d.testsAttempted, 0); assert.equal(d.averageScore, null); assert.equal(d.bestScore, null); assert.equal(d.accuracy, null); assert.equal(d.rank, null); assert.equal(d.streakDays, 0);
  assert.equal(d.bookmarks, 0, 'b3 belongs to another exam'); assert.equal(d.revision, 0); assert.equal(d.active, null);
  assert.equal(d.liveWindow.title, 'Sunday live mock'); assert.equal(d.alerts.firstPaper, true); assert.equal(d.nextTopic.key, 'lifeScience');
});

test('acceptance: a returning learner gets own counts and resumes the right attempt; another exam scopes the cards, history kept', { skip }, async () => {
  const d = await fn.examHub.run(req('old1', 'dashboard', {}));
  assert.equal(d.testsAttempted, 1); assert.equal(d.averageScore, 70); assert.equal(d.partialAnswers, 4); assert.equal(d.bookmarks, 2); assert.equal(d.revision, 1);
  assert.equal(d.active.mode, 'daily'); assert.equal(d.active.route, '#/daily');
  const ex = require('./exam-hub.js').EXAMS; ex['demo-other'] = { id: 'demo-other', name: 'Demo exam' };
  try {
    const o = await fn.examHub.run(req('old1', 'dashboard', { examId: 'demo-other' })); assert.equal(o.examId, 'demo-other');
    assert.equal(o.testsAttempted, 1); assert.equal(o.accuracy, 0.1); assert.equal(o.bookmarks, 0); assert.equal(o.active, null); assert.equal(o.liveWindow, null);
    const back = await fn.examHub.run(req('old1', 'dashboard', { examId: 'wb-anm-gnm' })); assert.equal(back.averageScore, 70); assert.equal(back.bookmarks, 2);
  } finally { delete ex['demo-other']; }
  assert.equal((await db.collection('examAttempts').where('uid', '==', 'old1').get()).size, 3, 'nothing deleted');
});
