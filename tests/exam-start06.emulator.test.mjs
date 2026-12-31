// Website & Database Volume 01, Mark 06 acceptance on the Firestore emulator (synthetic questions only).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-start06'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, action, args) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data: { action, args } });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1; const H = 3600000; const MIN = 60000;
let BP;
// A fresh server instance (empty 60-second bank cache), as after a paper is published.
const freshHub = () => require('./exam-hub.js').makeExamHub({ db, HttpsError: require('firebase-functions/v2/https').HttpsError, Timestamp: require('firebase-admin/firestore').Timestamp, workspacesOf: async () => [], randomInt: () => 1, policy: null });
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); BP = require('./exam-stats.js').BLUEPRINTS[E];
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  for (const uid of ['a1', 'a2', 'a3', 'a4']) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'WWWWWW', origin: 'exam', displayName: 'Learner ' + uid, targetExams: [E], examYear: Y, language: 'en' });
  await db.doc('platformConfig/examHub').set({ newStartsOpen: true });
  const b = db.batch(); const ids = [];
  for (let q = 1; q <= 100; q += 1) { const sec = BP.sections.find((x) => q >= x.from && q <= x.to); ids.push('m' + q);
    b.set(db.doc('examItems/m' + q), { examId: E, subject: sec.subject, chapter: 'C', topic: 'T', difficulty: 'medium', category: sec.catII && q >= sec.catII[0] ? 'II' : 'I', status: 'published', clearedFor: ['practice'] }); }
  b.set(db.doc('paperVersions/live-old'), { examId: E, mode: 'live', status: 'published', itemIds: ids.slice(0, 10), startAtMs: Date.now() - 3 * H, cutoffAtMs: Date.now() - H, endAtMs: Date.now() + H, title: 'Closed event' });
  b.set(db.doc('paperVersions/live-now'), { examId: E, mode: 'live', status: 'published', itemIds: ids.slice(0, 10), minutes: 90, startAtMs: Date.now() - H, cutoffAtMs: Date.now() + H, endAtMs: Date.now() + 30 * MIN, resultReleaseAtMs: Date.now() + 2 * H, title: 'Open event' });
  await b.commit();
});

test('acceptance: an unconfirmed start, an expired event or a missing paper cannot start a timer', { skip }, async () => {
  assert.match(await err(fn.examHub.run(req('a1', 'startAttempt', { mode: 'subject', input: { subject: 'lifeScience', count: 5 }, startKey: 'noconfirm0001' }))), /Read the instructions and tick that you have read them/);
  assert.match(await err(fn.examHub.run(req('a1', 'startAttempt', { mode: 'live', input: { eventId: 'live-old' }, confirmed: true, startKey: 'expired000001' }))), /The final joining time has passed/);
  assert.match(await err(fn.examHub.run(req('a1', 'startAttempt', { mode: 'fullMock', confirmed: true, startKey: 'nopaper000001' }))), /No full mock is published for the current pattern yet/);
  const info = await fn.examHub.run(req('a1', 'startInfo', { mode: 'fullMock' })); assert.equal(info.ready, false); assert.equal(info.instructions, null);
  assert.equal(info.checks.find((c) => c.key === 'content').ok, false, 'missing content is explained');
  assert.equal((await db.collection('examAttempts').where('uid', '==', 'a1').get()).size, 0, 'no attempt, no timer');
});

test('W043–W048: a full mock that breaks the template is refused; the right one gives instructions with the six sections and marking', { skip }, async () => {
  const ids = Array.from({ length: 100 }, (_, i) => 'm' + (i + 1));
  const bad = ids.slice(); [bad[0], bad[40]] = [bad[40], bad[0]]; // Q1 Physical Science, Q41 Life Science
  await db.doc('paperVersions/fm-bad').set({ examId: E, mode: 'fullMock', status: 'published', blueprintId: BP.id, itemIds: bad, publishedAtMs: Date.now() });
  assert.match((await freshHub().startInfo({ auth: { uid: 'a2' } }, { mode: 'fullMock' })).checks.find((c) => c.key === 'content').text, /does not follow the template/);
  await db.doc('paperVersions/fm-bad').update({ status: 'withdrawn' });
  await db.doc('paperVersions/fm1').set({ examId: E, mode: 'fullMock', status: 'published', blueprintId: BP.id, itemIds: ids, publishedAtMs: Date.now(), title: 'Practice Set 001' });
  assert.equal((await freshHub().startInfo({ auth: { uid: 'a2' } }, { mode: 'fullMock' })).ready, true);
});

test('acceptance: double-clicking Start returns one attempt; a refresh after 17 minutes shows about 73 minutes; live ends at the event close', { skip }, async () => {
  const hub = freshHub();
  const call = (uid, fnName, d) => hub[fnName]({ auth: { uid } }, d);
  const info = await call('a3', 'startInfo', { mode: 'fullMock' });
  assert.equal(info.ready, true, JSON.stringify(info.checks)); assert.equal(info.instructions.count, 100); assert.equal(info.instructions.maxScore, 115); assert.equal(info.instructions.minutes, 90);
  assert.deepEqual(info.instructions.sections.map((x) => [x.range, x.marks]), [['Q1–40', 50], ['Q41–60', 25], ['Q61–75', 15], ['Q76–85', 10], ['Q86–95', 10], ['Q96–100', 5]]);
  assert.match(info.instructions.marking.single, /\+1 if correct, −0\.25 if wrong, 0 if left blank/); assert.match(info.instructions.language, /English, or English with Bengali where available/);
  assert.ok(!JSON.stringify(info).includes('"m1"'), 'no question ids in preflight');
  const [x, y] = await Promise.all([call('a3', 'startAttempt', { mode: 'fullMock', confirmed: true, startKey: 'dbl000000001' }), call('a3', 'startAttempt', { mode: 'fullMock', confirmed: true, startKey: 'dbl000000001' })]);
  assert.equal(x.attemptId, y.attemptId); assert.equal((await db.collection('examAttempts').where('uid', '==', 'a3').get()).size, 1, 'one attempt');
  for (const r of [x, y]) { const left = r.deadlineAtMs - r.serverNowMs; assert.ok(left <= 90 * MIN && left > 89 * MIN, 'a fresh standard mock has 90 minutes (the second click\'s reply may be a few seconds later)'); } assert.equal(x.deadlineAtMs, y.deadlineAtMs); assert.ok(!('itemIds' in x));
  const doc = (await db.doc('examAttempts/' + x.attemptId).get()).data(); assert.equal(doc.frozen.blueprintId, BP.id); assert.equal(doc.frozen.marking.I.wrong, -0.25); assert.deepEqual(doc.frozen.languages, ['en', 'bn']);
  await db.doc('examAttempts/' + x.attemptId).update({ startedAtMs: doc.startedAtMs - 17 * MIN, deadlineAtMs: doc.deadlineAtMs - 17 * MIN }); // 17 minutes later
  const st = await call('a3', 'attemptStatus', { attemptId: x.attemptId }); const left = (st.deadlineAtMs - st.serverNowMs) / MIN;
  assert.ok(left > 72.9 && left <= 73.05, 'about 73 minutes left: ' + left.toFixed(2));
  assert.match(await err(call('a4', 'attemptStatus', { attemptId: x.attemptId })), /not-found/, 'not someone else\'s test');
  const lv = await call('a4', 'startAttempt', { mode: 'live', input: { eventId: 'live-now' }, confirmed: true, startKey: 'live00000001' });
  assert.ok(Math.abs(lv.deadlineAtMs - (lv.serverNowMs + 30 * MIN)) < 5000, 'live: the event close (30 min) comes before start + 90 min');
});
