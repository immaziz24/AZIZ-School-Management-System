// Mark 05 acceptance on the Firestore emulator: a staging attempt in every mode with synthetic questions only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-modes05'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, action, args) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true } }, data: { action, args } });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const E = 'wb-anm-gnm'; const Y = new Date().getFullYear() + 1; const H = 3600000;
const SUBJ = ['lifeScience', 'physicalScience', 'basicEnglish', 'mathematics', 'generalKnowledge', 'logicalReasoning'];
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  for (const uid of ['s1', 's2']) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'QQQQQQ', origin: 'exam', displayName: 'Staging ' + uid, targetExams: [E], examYear: Y, language: 'en' });
  const batch = db.batch(); let n = 0; const full = []; const BP = require('./exam-stats.js').BLUEPRINTS[E];
  for (const s of SUBJ) for (let i = 0; i < 20; i += 1) { const id = 'q' + (n += 1); batch.set(db.doc('examItems/' + id), { examId: E, subject: s, chapter: 'Ch' + (i % 2), topic: 'T' + (i % 4), difficulty: ['easy', 'medium', 'hard'][i % 3], category: 'I', status: 'published', clearedFor: ['practice', 'previousYear'] }); }
  for (let q = 1; q <= 100; q += 1) { const sec = BP.sections.find((x) => q >= x.from && q <= x.to); const id = 'fm' + q; full.push(id);
    batch.set(db.doc('examItems/' + id), { examId: E, subject: sec.subject, chapter: 'Mock', topic: 'Mock', difficulty: 'medium', category: sec.catII && q >= sec.catII[0] ? 'II' : 'I', status: 'published', clearedFor: ['practice'] }); }
  batch.set(db.doc('examItems/draft1'), { examId: E, subject: 'mathematics', chapter: 'Ch0', topic: 'T0', difficulty: 'easy', category: 'I', status: 'draft', clearedFor: ['practice'] });
  batch.set(db.doc('paperVersions/fm1'), { examId: E, mode: 'fullMock', status: 'published', blueprintId: 'wb-anm-gnm-2027-v1', itemIds: full.slice(0, 100), title: 'Staging mock', publishedAtMs: Date.now() - H });
  batch.set(db.doc('paperVersions/py1'), { examId: E, mode: 'previousYear', status: 'published', clearedForUse: true, year: 2024, shift: 'Morning', version: 'v1', itemIds: Array.from({ length: 10 }, (_, i) => 'q' + (i + 1)), title: 'Staging 2024' });
  batch.set(db.doc('paperVersions/lv1'), { examId: E, mode: 'live', status: 'published', itemIds: full.slice(0, 20), minutes: 20, startAtMs: Date.now() - H, cutoffAtMs: Date.now() + H, endAtMs: Date.now() + 2 * H, resultReleaseAtMs: Date.now() + 3 * H, title: 'Staging live' });
  batch.set(db.doc('examRevisionItems/r1'), { uid: 's1', examId: E, itemId: 'q1', reason: 'wrong' });
  batch.set(db.doc('examBookmarks/b1'), { uid: 's1', examId: E, itemId: 'q50' });
  await batch.commit();
});

test('acceptance: a staging attempt starts in every mode; each records its mode and policy; no question list reaches the learner', { skip }, async () => {
  assert.match(await err(fn.examHub.run(req('s1', 'startAttempt', { mode: 'daily', confirmed: true, startKey: 'k0000000000' }))), /failed-precondition: New tests are not open yet/, 'the owner switch is off by default');
  await db.doc('platformConfig/examHub').set({ newStartsOpen: true });
  const inputs = { fullMock: {}, subject: { subject: 'lifeScience', count: 10 }, chapter: { subject: 'mathematics', chapter: 'Ch0', count: 5 }, topic: { subject: 'basicEnglish', topic: 'T1', count: 3 },
    previousYear: { paperVersionId: 'py1' }, daily: {}, live: { eventId: 'lv1' }, custom: { subjects: ['mathematics'], count: 6, minutes: 10 }, weakness: { count: 12 }, revision: {} };
  for (const [mode, input] of Object.entries(inputs)) {
    const p = await fn.examHub.run(req('s1', 'modePreview', { mode, input })); assert.equal(p.ok, true, mode + ' preview: ' + p.message);
    const a = await fn.examHub.run(req('s1', 'startAttempt', { mode, input, confirmed: true, startKey: 'k' + mode + 'xxxxxxxx' }));
    assert.equal(a.mode, mode); assert.ok(!('itemIds' in a), 'no question list in the reply'); assert.equal(a.ranked, mode === 'live');
    assert.match(await err(fn.examHub.run(req('s1', 'startAttempt', { mode: 'subject', input: { subject: 'mathematics', count: 2 }, confirmed: true, startKey: 'other' + mode + 'xxxx' }))), /You have a test running\. Finish it first/);
    const doc = (await db.doc('examAttempts/' + a.attemptId).get()).data();
    assert.equal(doc.policy.mode, mode); assert.equal(doc.uid, 's1'); assert.equal(doc.itemIds.length, a.count); assert.ok(!doc.itemIds.includes('draft1'), 'never an unpublished question');
    await db.doc('examAttempts/' + a.attemptId).update({ status: 'submitted', submittedAtMs: Date.now() }); // stand-in for the later finish flow
  }
  assert.match(await err(fn.examHub.run(req('s1', 'startAttempt', { mode: 'daily', confirmed: true, startKey: 'again000daily' }))), /already-exists: You have already taken today's daily practice/);
  assert.match(await err(fn.examHub.run(req('s1', 'startAttempt', { mode: 'live', input: { eventId: 'lv1' }, confirmed: true, startKey: 'again0000live' }))), /already-exists: You have already joined this live examination/);
  const s = await fn.examHub.run(req('s1', 'modePreview', { mode: 'subject', input: { subject: 'mathematics', count: 40 } }));
  assert.equal(s.ok, false); assert.equal(s.code, 'shortfall'); assert.equal(s.offer, 30);
  assert.match(await err(fn.examHub.run(req('s2', 'startAttempt', { mode: 'subject', input: { subject: 'mathematics', count: 40 }, confirmed: true, startKey: 's2short000000' }))), /out-of-range: Only 30 questions match/);
});

test('options list pools and maxima; revision mastered never changes past attempts', { skip }, async () => {
  const o = await fn.examHub.run(req('s1', 'modeOptions', {}));
  assert.equal(o.total, 220); assert.equal(o.fullMock.available, true); assert.equal(o.previous[0].year, 2024); assert.equal(o.revision.wrong, 1); assert.equal(o.revision.bookmark, 1); assert.equal(o.startsOpen, true);
  const before = (await db.collection('examAttempts').where('uid', '==', 's1').get()).size;
  assert.equal((await fn.examHub.run(req('s1', 'revisionMaster', { id: 'r1', mastered: true }))).mastered, true);
  assert.equal((await fn.examHub.run(req('s1', 'modeOptions', {}))).revision.wrong, 0);
  assert.match(await err(fn.examHub.run(req('s2', 'revisionMaster', { id: 'r1', mastered: false }))), /not-found/, 'not someone else\'s item');
  assert.equal((await db.collection('examAttempts').where('uid', '==', 's1').get()).size, before, 'scores kept');
});
