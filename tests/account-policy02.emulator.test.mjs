// Mark 02 (W011-W016) on the Firestore emulator with the real function code and synthetic records only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-acct02'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const auth = (uid) => ({ uid, token: { email: uid + '@example.com', email_verified: true, name: 'Rina Das' } });
const req = (uid, data) => ({ auth: auth(uid), data });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const Y = new Date().getFullYear() + 1;
const TUITION = (uid) => ({ type: 'tuition', values: { fullName: 'Rina Das', tuitionName: 'Rina Tuition', email: uid + '@example.com', mobile: '+919830012345', termsAccepted: true } });
const COACHING = (uid, activate) => ({ type: 'coaching', ...(activate ? { activate: true } : {}), values: { centreName: 'Bright Coaching', ownerName: 'Rina Das', email: uid + '@example.com', mobile: '+919830012345', address: '12 Main Road Malda', pin: '732101', classes: ['Class 10'], subjects: ['Mathematics'], teachingMode: 'offline', termsAccepted: true } });
const EXAM = { action: 'register', form: { displayName: 'Rina Das', targetExam: 'wb-anm-gnm', examYear: Y, language: 'en', examOnlyAcknowledged: true, termsAccepted: true } };
const origin = async (uid) => { const o = await db.doc('accountOrigins/' + uid).get(); return o.exists ? o.data().origin : null; };
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
});

test('acceptance: two first registrations for different products at the same moment — exactly one origin wins, no second account, origin not overwritten', { skip }, async () => {
  for (let i = 0; i < 4; i++) {
    const uid = 'race' + i;
    const [a, b] = await Promise.all([err(fn.registerInstitution.run(req(uid, TUITION(uid)))), err(fn.examHub.run(req(uid, EXAM)))]);
    const o = await origin(uid); assert.ok(['tuition', 'exam'].includes(o), 'one origin: ' + o);
    const inst = (await db.collection('institutions').where('ownerUid', '==', uid).get()).size || (await db.collection('memberships').where('uid', '==', uid).get()).size;
    const prof = (await db.doc('examProfiles/' + uid).get()).exists;
    if (o === 'tuition') { assert.equal(a, 'ok'); assert.match(b, /started with Tuition|already has an AZIZ/, 'the loser is refused (policy or the older account check)'); assert.equal(prof, false); }
    else { assert.equal(b, 'ok'); assert.match(a, /Exam Hub only/); assert.equal(inst, 0); }
    assert.equal((await db.collection('accountOrigins').where('uid', '==', uid).get()).size, 1);
  }
});

test('W013 (owner 31 Dec 2026): tuition first adds Exam Hub by explicit activation; a Coaching Centre is refused even by direct request', { skip }, async () => {
  const uid = 'tfirst'; assert.equal(await err(fn.registerInstitution.run(req(uid, TUITION(uid)))), 'ok'); assert.equal(await origin(uid), 'tuition');
  for (const a of [false, true]) assert.match(await err(fn.registerInstitution.run(req(uid, COACHING(uid, a)))), /cannot add a Coaching Centre/);
  assert.equal((await db.collection('memberships').where('uid', '==', uid).get()).size, 1, 'no coaching workspace was made');
  assert.match(await err(fn.examHub.run(req(uid, EXAM))), /started with Tuition/);
  assert.match(await err(fn.examHub.run(req(uid, { action: 'activateExam', args: {} }))), /confirm/);
  const e = await fn.examHub.run(req(uid, { action: 'activateExam', args: { confirm: true } })); assert.equal(e.created, true); assert.equal(e.profile.origin, 'tuition');
  assert.equal(await origin(uid), 'tuition', 'the origin never changes');
  const home = await fn.accountHome.run(req(uid, { next: '/exam-hub#/profile/settings' }));
  assert.deepEqual(home.items.map((x) => x.url).sort(), ['/exam-hub', '/tuition']); assert.deepEqual(home.adds, []); assert.equal(home.home, '/exam-hub#/profile/settings');
  assert.equal((await fn.accountHome.run(req(uid, { next: 'https://evil.example' }))).home, '/tuition', 'unsafe return address ignored; tuition first always opens tuition (owner 31 Dec 2026)');
});

test('W014: coaching first — Coaching Centre only; tuition and Exam Hub refused even by direct request; nothing to add', { skip }, async () => {
  const uid = 'cfirst'; assert.equal(await err(fn.registerInstitution.run(req(uid, COACHING(uid, false)))), 'ok'); assert.equal(await origin(uid), 'coaching');
  assert.match(await err(fn.registerInstitution.run(req(uid, TUITION(uid)))), /Coaching Centre account/);
  assert.match(await err(fn.examHub.run(req(uid, EXAM))), /Coaching Centre account|already has an AZIZ/);
  assert.match(await err(fn.examHub.run(req(uid, { action: 'activateExam', args: { confirm: true } }))), /Coaching Centre account/);
  const home = await fn.accountHome.run(req(uid, {})); assert.deepEqual(home.adds, []); assert.equal(home.home, '/coaching');
});

test('W015: exam first — Exam Hub only; no business creation; more exams stay in the one profile', { skip }, async () => {
  const uid = 'efirst'; assert.equal(await err(fn.examHub.run(req(uid, EXAM))), 'ok'); assert.equal(await origin(uid), 'exam');
  assert.match(await err(fn.registerInstitution.run(req(uid, TUITION(uid)))), /Exam Hub only/); assert.match(await err(fn.registerInstitution.run(req(uid, COACHING(uid, true)))), /Exam Hub only/);
  const home = await fn.accountHome.run(req(uid, {})); assert.deepEqual(home.items.map((x) => x.url), ['/exam-hub']); assert.deepEqual(home.adds, []); assert.equal(home.home, '/exam-hub');
});

test('W011: an account made before Mark 02 gets its origin from what it registered; a repeat registration returns the existing record', { skip }, async () => {
  const uid = 'legacy1'; await fn.registerInstitution.run(req(uid, TUITION(uid))); await db.doc('accountOrigins/' + uid).delete(); // as if made before Mark 02
  const r = await fn.registerInstitution.run(req(uid, TUITION(uid))); assert.equal(r.created, false); assert.equal(await origin(uid), 'tuition', 'claimed from the existing tuition account');
  assert.equal((await fn.examHub.run(req(uid, { action: 'me' }))).canActivate, true);
});
