// Mark 1, batch B4 (SA-025, SA-028, SA-144): verification status, staff revoke and owner changes against the Firestore emulator with the REAL function code.
// Sign-out needs the Auth service, which is not running here, so the sign-out step is pointed at a closed port and must fail quietly and honestly.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
process.env.GCLOUD_PROJECT = project; process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:1';
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp;
before(async () => { const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); Timestamp = fs.Timestamp; });
async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
const req = (uid, data, token = {}) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, ...token } } : undefined, data });
const run = (name, uid, data, token) => fn[name].run(req(uid, data, token));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const REASON = 'Checked the documents by phone';
const auditActions = async () => (await db.collection('platformAudit').get()).docs.map((d) => d.data().action).sort();

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await db.doc('platformStaff/staff001').set({ email: 's@example.com', role: 'support', status: 'active', perms: { support: true } });
  await db.doc('schools/school-a').set({ name: 'School A' });
  await db.doc('schools/school-a/registration/main').set({ verificationStatus: 'Verified', activationStatus: 'Active' });
  await db.doc('schools/school-a/members/owner01').set({ role: 'owner', active: true }); await db.doc('schools/school-a/members/owner02').set({ role: 'owner', active: true });
  await db.doc('schools/school-b').set({ name: 'School B' }); await db.doc('schools/school-b/members/owner09').set({ role: 'owner', active: true });
});

test('SA-025 verification: only an administrator, a reason, a known status; un-verifying an active school sends it back to pending activation; every change is audited', async () => {
  const set = (uid, data) => run('setVerificationStatus', uid, { schoolId: 'school-a', status: 'Documents received', reason: REASON, ...data });
  assert.equal(await code(set(undefined, {})), 'unauthenticated'); assert.equal(await code(set('stranger', {})), 'permission-denied');
  assert.equal(await code(set('admin1', { reason: 'short' })), 'invalid-argument'); assert.equal(await code(set('admin1', { status: 'Approved!' })), 'invalid-argument');
  assert.equal(await code(set('admin1', { schoolId: 'school-zzz' })), 'not-found');
  assert.equal((await db.doc('schools/school-a/registration/main').get()).data().verificationStatus, 'Verified', 'nothing changed by the refused calls');
  assert.equal(await code(set('admin1', {})), 'ok');
  const reg = (await db.doc('schools/school-a/registration/main').get()).data();
  assert.equal(reg.verificationStatus, 'Documents received'); assert.equal(reg.activationStatus, 'Pending activation');
  assert.deepEqual(await auditActions(), ['verification-status']);
  await set('admin1', { status: 'Verified' });
  assert.equal((await db.doc('schools/school-a/registration/main').get()).data().verificationStatus, 'Verified'); assert.equal((await auditActions()).length, 2);
});
test('SA-144 revoking staff: status, audit entry, and a quiet honest answer when sign-out cannot run', async () => {
  assert.equal(await code(run('adminStaffSetStatus', 'stranger', { staffUid: 'staff001', status: 'revoked', reason: REASON })), 'permission-denied');
  const r = await run('adminStaffSetStatus', 'admin1', { staffUid: 'staff001', status: 'revoked', reason: REASON });
  assert.equal(r.ok, true); assert.equal(r.sessionsRevoked, false, 'the Auth service is not running here, so no sign-out is claimed');
  const s = (await db.doc('platformStaff/staff001').get()).data(); assert.equal(s.status, 'revoked'); assert.ok(s.revokedAt);
  assert.deepEqual(await auditActions(), ['staff-revoke']);
  await run('adminStaffSetStatus', 'admin1', { staffUid: 'staff001', status: 'active', reason: REASON });
  const back = (await db.doc('platformStaff/staff001').get()).data(); assert.equal(back.status, 'active'); assert.equal(back.revokedAt, undefined);
});
test('SA-144 with the second-factor switch on: a sign-in without a recent second factor is refused and the refusal is audited', async () => {
  await db.doc('platformConfig/security').set({ requireMfa: true });
  const stale = { auth_time: Math.floor(Date.now() / 1000), firebase: {} };
  assert.equal(await code(run('adminStaffSetStatus', 'admin1', { staffUid: 'staff001', status: 'revoked', reason: REASON }, stale)), 'failed-precondition');
  assert.equal((await db.doc('platformStaff/staff001').get()).data().status, 'active');
  assert.ok((await auditActions()).some((a) => a.startsWith('denied-mfa')));
  const good = { auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_second_factor: 'totp' } };
  assert.equal(await code(run('adminStaffSetStatus', 'admin1', { staffUid: 'staff001', status: 'revoked', reason: REASON }, good)), 'ok');
});
test('SA-028 owners: the last active owner is protected, other schools are untouched, a transfer keeps exactly one owner', async () => {
  const off = (schoolId, ownerUid) => run('adminOwnerSetActive', 'admin1', { schoolId, ownerUid, active: false, reason: REASON });
  assert.equal(await code(off('school-b', 'owner09')), 'failed-precondition');
  assert.equal(await code(off('school-a', 'owner01')), 'ok');
  assert.equal(await code(off('school-a', 'owner02')), 'failed-precondition', 'owner02 is now the only active owner');
  assert.equal((await db.doc('schools/school-a/members/owner02').get()).data().active, true); assert.equal((await db.doc('schools/school-b/members/owner09').get()).data().active, true);
  await run('adminOwnerSetActive', 'admin1', { schoolId: 'school-a', ownerUid: 'owner01', active: true, reason: REASON });
  const t = await run('adminOwnerTransferComplete', 'admin1', { schoolId: 'school-a', keepUid: 'owner02', reason: REASON });
  assert.equal(t.deactivated, 1); assert.equal((await db.doc('schools/school-a/members/owner01').get()).data().active, false); assert.equal((await db.doc('schools/school-a/members/owner02').get()).data().active, true);
  assert.ok((await auditActions()).includes('complete-ownership-transfer'));
});
test('two owners switched off at the same moment can never leave a school with nobody', async () => {
  const results = await Promise.all(['owner01', 'owner02'].map((o) => code(run('adminOwnerSetActive', 'admin1', { schoolId: 'school-a', ownerUid: o, active: false, reason: REASON }))));
  assert.equal(results.filter((r) => r === 'ok').length, 1, results.join(','));
  const active = (await db.collection('schools/school-a/members').get()).docs.filter((d) => d.data().active === true);
  assert.equal(active.length, 1);
});
