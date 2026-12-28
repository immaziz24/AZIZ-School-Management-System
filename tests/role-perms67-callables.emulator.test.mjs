// Batch 67: Role permissions with the REAL function code on the emulator: a switched-off coaching teacher is refused, an exception switches
// one teacher back on, the two old switches keep working, and a school's Role permissions are saved only by its owner.
// Run through firebase emulators:exec (see run-tests.cmd). Synthetic records only.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp;
before(async () => { if (!host) return; const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); Timestamp = fs.Timestamp; });

const A = 'ins-aaaaaaaaaaaaaaaaaaaa'; const B = 'ins-bbbbbbbbbbbbbbbbbbbb'; const C = 'ins-cccccccccccccccccccc';
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) } } : undefined, data });
const run = (name, uid, data) => fn[name].run(req(uid, data));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const today = new Date().toISOString().slice(0, 10);
const student = (n) => ({ name: 'Student ' + n, className: 'Class 9', guardianName: 'Guardian ' + n, guardianMobile: '9830012345', joiningDate: today, monthlyFee: '500', dueDay: 5, subjects: ['English'] });
const batchValues = (n) => ({ name: 'Batch ' + n, className: 'Class 9', subjects: ['English'], days: ['Mon'], startTime: '16:00', endTime: '17:00' });
const inst = (type, over = {}) => ({ type, name: 'Test ' + type, status: 'active', ownerUid: 'owner-' + type, ownerEmail: 'o@example.com', planId: type + '_free', entitlementVersion: 1, createdAt: Timestamp.now(),
  limits: { activeStudents: 250, owners: 1, extraTeachers: 5, batches: 20, storageBytes: 50 * 1048576 }, usage: { activeStudents: 0, batches: 0, extraTeachers: 0, storageBytes: 0 }, profile: {}, ...over });
const member = (uid, tenantId, role, extra = {}) => db.doc('memberships/' + uid + '_' + tenantId).set({ uid, tenantId, role, status: 'active', ...extra });

async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
beforeEach(async () => {
  if (!host) return;
  await wipe();
  await db.doc('institutions/' + A).set(inst('tuition')); await member('owner-a', A, 'owner');
  await db.doc('institutions/' + B).set(inst('tuition', { ownerUid: 'owner-b' })); await member('owner-b', B, 'owner');
  await db.doc('institutions/' + C).set(inst('coaching', { ownerUid: 'owner-c' })); await member('owner-c', C, 'owner'); await member('teach-c', C, 'teacher', { teacherId: 'TC-TEACH0001' });
  await db.doc('institutions/' + C + '/teachers/TC-TEACH0001').set({ name: 'T One', email: 't@example.com', status: 'active', uid: 'teach-c', subjects: [] });
  await db.doc('institutions/' + C + '/batches/BT-ASSIGNED01').set({ name: 'Mine', className: 'Class 9', subjects: ['English'], days: ['Mon'], startTime: '16:00', endTime: '17:00', status: 'active', teacherIds: ['TC-TEACH0001'], feePaise: 150000 });
  await db.doc('institutions/' + C + '/batches/BT-OTHER00001').set({ name: 'Not mine', className: 'Class 9', subjects: ['English'], days: ['Mon'], startTime: '16:00', endTime: '17:00', status: 'active', teacherIds: [], feePaise: 150000 });
  await db.doc('platformAdmins/root-admin').set({ active: true });
});


const perms = (doc) => db.doc('institutions/' + C + '/config/teacherPermissions').set(doc);
test('Batch 67 coaching: by default the teacher keeps today\'s access', { skip }, async () => {
  assert.equal(await code(run('tuitionAttendanceGet', 'teach-c', { tenantId: C, batchId: 'BT-ASSIGNED01', date: today })), 'ok');
});
test('Batch 67 coaching: switched off for all teachers, the teacher is refused (server), the owner is not; an exception switches it back on', { skip }, async () => {
  await perms({ teacher: { attendance: false } });
  assert.equal(await code(run('tuitionAttendanceGet', 'teach-c', { tenantId: C, batchId: 'BT-ASSIGNED01', date: today })), 'permission-denied');
  assert.equal(await code(run('tuitionAttendanceGet', 'owner-c', { tenantId: C, batchId: 'BT-ASSIGNED01', date: today })), 'ok');
  await perms({ teacher: { attendance: false }, byTeacher: { 'TC-TEACH0001': { attendance: true } } });
  assert.equal(await code(run('tuitionAttendanceGet', 'teach-c', { tenantId: C, batchId: 'BT-ASSIGNED01', date: today })), 'ok', 'exception');
  assert.equal(await code(run('tuitionAttendanceGet', 'teach-c', { tenantId: C, batchId: 'BT-OTHER00001', date: today })), 'permission-denied', 'a switch never adds a batch');
});
test('Batch 67 coaching: owner saves for all teachers and for one teacher; old call shape and old saved choices keep working; the menu gets the switches', { skip }, async () => {
  await perms({ byTeacher: { 'TC-TEACH0001': { addNotes: false } } }); // saved by the old screen
  let g = await run('tuitionPermsGet', 'owner-c', { tenantId: C });
  assert.equal(g.teachers[0].permissions.addNotes, false); assert.equal(g.teachers[0].permissions.viewProfile, true); assert.ok(g.teacherFeatures.some((f) => f.key === 'exams'));
  g = await run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'role', perms: { exams: false, announcements: true }, revision: 0 });
  assert.deepEqual((await db.doc('institutions/' + C + '/config/teacherPermissions').get()).data().teacher, { exams: false });
  assert.equal(await code(run('coachingExamSave', 'teach-c', { tenantId: C, values: { name: 'Test', batchId: 'BT-ASSIGNED01', date: today, maxMarks: 50 } })), 'permission-denied');
  await run('tuitionPermsSave', 'owner-c', { tenantId: C, teacherId: 'TC-TEACH0001', permissions: { viewProfile: false, addNotes: true }, revision: 1 }); // old shape
  const rec = (await db.doc('institutions/' + C + '/config/teacherPermissions').get()).data(); assert.equal(rec.byTeacher['TC-TEACH0001'].viewProfile, false);
  assert.equal(await code(run('tuitionPermsSave', 'teach-c', { tenantId: C, scope: 'role', perms: {} })), 'permission-denied', 'a teacher cannot change permissions');
  const mine = await run('resolveMyInstitutions', 'teach-c', {}); const it = mine.institutions.find((x) => x.tenantId === C);
  assert.equal(it.teacherPerms.exams, false); assert.equal(it.teacherPerms.viewProfile, false); assert.equal(it.teacherPerms.attendance, true);
});
test('Batch 67 school: only the owner reads and saves Role permissions; a save for one teacher keeps only real exceptions', { skip }, async () => {
  const S = 'school-rp'; await db.doc('schools/' + S).set({ name: 'RP School' }); await db.doc('schools/' + S + '/members/own-s').set({ role: 'owner', active: true });
  await db.doc('schools/' + S + '/members/tch-s').set({ role: 'teacher', active: true }); await db.doc('schools/' + S + '/billing/main').set({ plan: 'growth', status: 'active' });
  assert.equal(await code(run('schoolRolePerms', 'tch-s', { schoolId: S, action: 'get' })), 'permission-denied');
  let v = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'get' }); assert.equal(v.teachers.length, 1); assert.equal(v.teachers[0].on, v.teacherFeatures.length);
  v = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'role', perms: { 'teacher-live': false, 'exam-marks': true }, revision: 0 });
  assert.deepEqual((await db.doc('schools/' + S + '/settings/rolePermissions').get()).data().teacher, { 'teacher-live': false });
  v = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'tch-s', perms: { 'teacher-live': true, 'exam-marks': true, 'my-pay': false }, revision: 1 });
  assert.deepEqual((await db.doc('schools/' + S + '/settings/rolePermissions').get()).data().byTeacher['tch-s'], { 'teacher-live': true, 'my-pay': false });
  assert.equal(v.teachers[0].exceptions, 2);
  assert.equal(await code(run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'nobody' })), 'invalid-argument');
  v = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'tch-s', reset: true, revision: 2 }); assert.equal(v.teachers[0].exceptions, 0);
  assert.ok((await db.collection('schools/' + S + '/auditLog').get()).size >= 3, 'every change is in the activity log');
});
