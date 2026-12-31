// Exam Hub dashboard on the Firestore emulator with the real function code and synthetic records only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-dash01'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, action, args) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true } } : undefined, data: { action, args } });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const Y = new Date().getFullYear() + 1;
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); const { Timestamp } = require('firebase-admin/firestore');
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  for (const [uid, name] of [['a1', 'Asha Roy'], ['a2', 'Bina Sen']]) await db.doc('examProfiles/' + uid).set({ uid, aspirantId: 'EXM' + uid.toUpperCase() + 'AAAAAA', origin: 'exam', displayName: name, targetExams: ['wb-anm-gnm'], examYear: Y, language: 'en', alerts: { firstPaper: false } });
  const t = Date.now();
  await db.doc('examAttempts/t1').set({ uid: 'a1', examId: 'wb-anm-gnm', blueprintId: 'wb-anm-gnm-2027-v1', mode: 'fullMock', status: 'submitted', score: 88.5, maxScore: 115, attempted: 95, fullyCorrect: 76, submittedAtMs: t - 3600000, subjects: { lifeScience: { attempted: 38, fullyCorrect: 33 } } });
  await db.doc('examAttempts/t2').set({ uid: 'a2', examId: 'wb-anm-gnm', blueprintId: 'wb-anm-gnm-2027-v1', mode: 'fullMock', status: 'submitted', score: 20, maxScore: 115, attempted: 50, fullyCorrect: 10, submittedAtMs: t - 7200000 });
  await db.doc('examNotifications/n1').set({ uid: 'a1', title: 'Welcome', body: 'Hello', read: false, at: Timestamp.now() });
  await db.doc('examNotifications/n2').set({ uid: 'a2', title: 'Other', body: 'Not yours', read: false, at: Timestamp.now() });
});

test('the dashboard shows the caller\'s own numbers only, dashes for rank, and no start while nothing is published', { skip }, async () => {
  const d = await fn.examHub.run(req('a1', 'dashboard', {}));
  assert.equal(d.profile.displayName, 'Asha Roy'); assert.equal(d.testsAttempted, 1); assert.equal(d.averageScore, 88.5); assert.equal(d.accuracy, 0.8);
  assert.equal(d.subjects[0].value, 33 / 38); assert.equal(d.rank, null); assert.equal(d.unread, 1); assert.equal(d.streakDays >= 1, true);
  assert.deepEqual(d.eligible, { fullMock: false, subject: false, daily: false }); assert.equal(d.published.total, 0); assert.equal(d.dailyCount, 5);
  assert.ok(!JSON.stringify(d).includes('Bina') && !JSON.stringify(d).includes('a2'), 'nothing of another learner');
  const n = await fn.examHub.run(req('a1', 'notifications', {})); assert.deepEqual(n.items.map((x) => x.title), ['Welcome']);
  assert.equal((await fn.examHub.run(req('a1', 'notificationsRead', { ids: ['n1', 'n2'] }))).marked, 1, 'cannot mark another learner\'s notice');
  assert.equal((await db.doc('examNotifications/n2').get()).data().read, false);
  assert.match(await err(fn.examHub.run(req(null, 'dashboard', {}))), /unauthenticated/);
  assert.match(await err(fn.examHub.run(req('nobody', 'dashboard', {}))), /No Exam Hub profile/);
});

test('profile editor saves editable fields only; aspirant ID, origin and role cannot be changed; bad input is refused', { skip }, async () => {
  const out = await fn.examHub.run(req('a1', 'profileSave', { displayName: 'Asha R.', targetExam: 'wb-anm-gnm', examYear: Y, language: 'en', district: 'Malda', mobile: '+919830012345', alertFirstPaper: true, aspirantId: 'HACK', origin: 'tuition', role: 'owner' }));
  assert.equal(out.profile.displayName, 'Asha R.'); assert.equal(out.profile.language, 'en'); assert.equal(out.profile.aspirantId, 'EXMA1AAAAAA'); assert.equal(out.profile.origin, 'exam');
  const p = (await db.doc('examProfiles/a1').get()).data(); assert.equal(p.origin, 'exam'); assert.equal(p.role, undefined); assert.equal(p.alerts.firstPaper, true);
  assert.match(await err(fn.examHub.run(req('a1', 'profileSave', { displayName: 'A', targetExam: 'wb-anm-gnm', examYear: Y, language: 'en' }))), /at least 2 letters/);
  assert.equal((await fn.examHub.run(req('a1', 'syllabusSet', { subject: 'mathematics', done: true }))).done, true);
  assert.match(await err(fn.examHub.run(req('a1', 'syllabusSet', { subject: 'astrology', done: true }))), /Unknown subject/);
  assert.equal((await db.doc('examProfiles/a1').get()).data().syllabus.mathematics, true);
});

test('the owner can close the dashboard; learners then see a pause message', { skip }, async () => {
  await db.doc('platformConfig/examHub').set({ dashboardOpen: false });
  assert.equal((await fn.examHub.run(req('a1', 'dashboard', {}))).closed, true);
  await db.doc('platformConfig/examHub').delete();
});
