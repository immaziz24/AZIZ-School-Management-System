// Exam Hub Volume 01 Mark 01 (W005-W008) on the Firestore emulator with the real function code and synthetic records only.
// The catalogue shows real published counts (0 now); registration needs a confirmed email, makes one profile with a public aspirant ID,
// repeats safely, and refuses any school, tuition or coaching login.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-exam01'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, data, verified = true) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: verified } } : undefined, data });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const form = { displayName: 'Rina Das', targetExam: 'wb-anm-gnm', examYear: new Date().getFullYear() + 1, language: 'bn', district: 'Malda', alertFirstPaper: true, examOnlyAcknowledged: true, termsAccepted: true };
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('schools/demo-school').set({ name: 'Demo School' }); await db.doc('schools/demo-school/members/teach1').set({ role: 'teacher', active: true });
  await db.doc('institutions/ins-00000000000000000001').set({ type: 'coaching', name: 'Bright Coaching' });
  await db.doc('memberships/coach1_ins-00000000000000000001').set({ uid: 'coach1', tenantId: 'ins-00000000000000000001', role: 'owner', status: 'active' });
  await db.doc('paperVersions/draft-1').set({ examId: 'wb-anm-gnm', status: 'draft', mode: 'fullMock' });
});

test('W005/W008: the public catalogue gives real published counts; a draft paper is not counted', { skip }, async () => {
  const c = await fn.examHub.run(req(null, { action: 'catalogue' }));
  assert.equal(c.exams[0].id, 'wb-anm-gnm'); assert.equal(c.exams[0].published.total, 0); assert.equal(c.exams[0].published.fullMock, 0); assert.equal(c.checkoutOpen, false);
});

test('W006: a confirmed email makes one Exam Hub profile with a public aspirant ID; asking again returns the same one', { skip }, async () => {
  assert.match(await err(fn.examHub.run(req(null, { action: 'register', form }))), /unauthenticated/);
  assert.match(await err(fn.examHub.run(req('asp1', { action: 'register', form }, false))), /Confirm your email first/);
  assert.match(await err(fn.examHub.run(req('asp1', { action: 'register', form: { ...form, examOnlyAcknowledged: false } }))), /Exam Hub only/);
  const r = await fn.examHub.run(req('asp1', { action: 'register', form }));
  assert.equal(r.created, true); assert.match(r.profile.aspirantId, /^EXM[23456789A-HJ-NP-Z]{8}$/); assert.notEqual(r.profile.aspirantId, 'asp1');
  const p = (await db.doc('examProfiles/asp1').get()).data();
  assert.equal(p.origin, 'exam'); assert.deepEqual(p.targetExams, ['wb-anm-gnm']); assert.equal(p.language, 'bn'); assert.equal(p.alerts.firstPaper, true); assert.equal(p.institutionCode, undefined);
  assert.equal((await db.doc('examAspirantIds/' + r.profile.aspirantId).get()).data().uid, 'asp1');
  const again = await fn.examHub.run(req('asp1', { action: 'register', form: { ...form, displayName: 'Someone Else' } }));
  assert.equal(again.created, false); assert.equal(again.profile.aspirantId, r.profile.aspirantId); assert.equal(again.profile.displayName, 'Rina Das');
  assert.equal((await db.collection('examAspirantIds').where('uid', '==', 'asp1').get()).size, 1);
  const me = await fn.examHub.run(req('asp1', { action: 'me' })); assert.equal(me.profile.aspirantId, r.profile.aspirantId);
});

test('W006/W007: a school member or a coaching owner can never become an aspirant', { skip }, async () => {
  for (const uid of ['teach1', 'coach1']) {
    assert.equal((await fn.examHub.run(req(uid, { action: 'me' }))).hasBusinessAccount, true, uid);
    assert.match(await err(fn.examHub.run(req(uid, { action: 'register', form }))), /already has an AZIZ school, tuition or coaching account/, uid);
    assert.equal((await db.doc('examProfiles/' + uid).get()).exists, false, uid);
  }
  assert.match(await err(fn.examHub.run(req('asp1', { action: 'nope' }))), /Unknown action/);
});
