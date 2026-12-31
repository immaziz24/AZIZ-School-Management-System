// Mark 03 (W017-W024) on the Firestore emulator with the real function code and synthetic records only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-route03'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, name: 'Munna Aziz' } }, data });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const Y = new Date().getFullYear() + 1;
const TUITION = (uid) => ({ type: 'tuition', values: { fullName: 'Munna Aziz', tuitionName: 'Aziz Tuition', email: uid + '@example.com', mobile: '+919830012345', termsAccepted: true } });
const COACHING = (uid) => ({ type: 'coaching', values: { centreName: 'Direct Coaching', ownerName: 'Owner', email: uid + '@example.com', mobile: '+919830012345', address: '12 Main Road Malda', pin: '732101', classes: ['Class 10'], subjects: ['Mathematics'], teachingMode: 'offline', termsAccepted: true } });
const EXAM = { action: 'register', form: { displayName: 'Rina Das', targetExam: 'wb-anm-gnm', examYear: Y, examOnlyAcknowledged: true, termsAccepted: true } };
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' }); await db.doc('platformAdmins/staff1').set({ email: 'staff1@example.com', legalRoles: ['support-agent'] });
});

test('acceptance (owner 31 Dec 2026): Munna (tuition) adds Exam Hub and is a coaching teacher, but sign-in always opens tuition; a direct coaching owner and an exam-first candidate go straight home', { skip }, async () => {
  await fn.registerInstitution.run(req('munna', TUITION('munna'))); await fn.examHub.run(req('munna', { action: 'activateExam', args: { confirm: true } }));
  await fn.registerInstitution.run(req('coach1', COACHING('coach1')));
  const cTen = (await db.collection('memberships').where('uid', '==', 'coach1').get()).docs[0].data().tenantId;
  await db.collection('memberships').add({ uid: 'munna', tenantId: cTen, role: 'teacher', status: 'active', type: 'coaching' }); // Munna teaches at the coaching centre
  const h = await fn.accountHome.run(req('munna', {})); assert.ok(h.items.length >= 2, 'several places'); assert.equal(h.home, '/tuition', 'tuition first: always the tuition dashboard');
  assert.equal(h.remembered, undefined, 'no Remember choice any more');
  assert.equal((await fn.accountHome.run(req('munna', { next: '/exam-hub#/mocks/full' }))).home, '/exam-hub#/mocks/full', 'a valid link to its own place still opens');
  assert.equal((await fn.accountHome.run(req('coach1', {}))).home, '/coaching');
  await fn.examHub.run(req('cand1', EXAM)); assert.equal((await fn.accountHome.run(req('cand1', {}))).home, '/exam-hub');
});

test('W018: a mock-test link opened by a tuition-first login without Exam Hub asks to activate; a coaching owner is told why not', { skip }, async () => {
  await fn.registerInstitution.run(req('tonly', TUITION('tonly')));
  const h = await fn.accountHome.run(req('tonly', { next: '/exam-hub#/mocks/full' })); assert.equal(h.next.status, 'activate'); assert.equal(h.home, '/tuition');
  const c = await fn.accountHome.run(req('coach1', { next: '/exam-hub#/mocks/full' })); assert.equal(c.next.status, 'blocked'); assert.match(c.next.message, /Coaching Centre account/);
});

test('W024 acceptance: suspending a workspace removes it from the destinations and leaves the tuition records intact', { skip }, async () => {
  const ten = (await db.collection('memberships').where('uid', '==', 'munna').get()).docs.map((x) => x.data()).find((m) => m.role === 'owner').tenantId;
  await db.doc('institutions/' + ten + '/students/s1').set({ name: 'Test Student' });
  await db.doc('institutions/' + ten).update({ status: 'suspended' });
  const h = await fn.accountHome.run(req('munna', {})); assert.ok(!h.items.some((x) => x.url === '/tuition'), 'tuition is not offered'); assert.notEqual(h.home, '/tuition');
  assert.equal((await db.doc('institutions/' + ten + '/students/s1').get()).exists, true, 'records untouched');
  await db.doc('institutions/' + ten).update({ status: 'active' }); assert.equal((await fn.accountHome.run(req('munna', {}))).home, '/tuition');
});

test('W021-W023: inventory, dry run, owner-only apply after a backup (idempotent), quarantine, compare and undo', { skip }, async () => {
  // existing customers made before Mark 02: no origin records
  for (const u of ['munna', 'tonly', 'coach1', 'cand1']) await db.doc('accountOrigins/' + u).delete();
  await db.doc('examProfiles/tonly').set({ uid: 'tonly', aspirantId: 'EXMTONLY0001', origin: 'tuition' }); // both, no activation record → quarantine
  const inv = await fn.adminAccountOrigins.run(req('staff1', { action: 'inventory' })); assert.ok(inv.examProfiles >= 3);
  const plan = await fn.adminAccountOrigins.run(req('staff1', { action: 'plan' }));
  const byUid = Object.fromEntries(plan.rows.map((r) => [r.uid, r])); assert.equal(byUid.munna.origin, 'tuition'); assert.equal(byUid.coach1.origin, 'coaching'); assert.equal(byUid.cand1.origin, 'exam'); assert.equal(byUid.tonly.action, 'quarantine');
  assert.equal((await db.collection('accountOrigins').get()).size, 0, 'the dry run writes nothing');
  assert.match(await err(fn.adminAccountOrigins.run(req('staff1', { action: 'apply', backupConfirmed: true }))), /Only the owner/);
  assert.equal((await fn.adminAccountOrigins.run(req('owner1', { action: 'apply' }))).ok, false, 'no backup, no change');
  const a = await fn.adminAccountOrigins.run(req('owner1', { action: 'apply', backupConfirmed: true })); assert.equal(a.written, 3); assert.equal(a.quarantined, 1);
  const again = await fn.adminAccountOrigins.run(req('owner1', { action: 'apply', backupConfirmed: true })); assert.equal(again.written, 0, 'idempotent');
  assert.equal((await db.doc('accountOrigins/munna').get()).data().source, 'backfill');
  const cmp = await fn.adminAccountOrigins.run(req('owner1', { action: 'compare', runId: a.runId })); assert.equal(cmp.accessUnchanged, true);
  assert.equal((await fn.accountHome.run(req('munna', {}))).home, '/tuition', 'access unchanged after the backfill');
  const q = await fn.adminAccountOrigins.run(req('owner1', { action: 'quarantine' })); assert.deepEqual(q.items.map((x) => x.uid), ['tonly']);
  const undo = await fn.adminAccountOrigins.run(req('owner1', { action: 'rollback', runId: a.runId })); assert.equal(undo.removed, 3);
  assert.equal((await db.doc('accountOrigins/munna').get()).exists, false); assert.equal((await db.doc('accountOrigins/tonly').get()).exists, false);
  assert.equal((await fn.adminAccountOrigins.run(req('owner1', { action: 'resolve', uid: 'tonly', origin: 'tuition' }))).ok, true); assert.equal((await db.doc('accountOrigins/tonly').get()).data().origin, 'tuition');
});
