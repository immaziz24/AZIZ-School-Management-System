// Access Control PDF 02 Phases 07-09 (ACC036-ACC050) with the REAL function code on the Firestore emulator: coaching teacher levels,
// Student 360 actions, batch scope, one teacher's exceptions (inherit / allow / deny, preview, receipt, conflicts, reset), school scope
// display, assignment changes and one login in several workspaces. Synthetic records only. Its own demo project, so other emulator files
// that wipe their database never touch these records.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-acc07'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp; let rp;
before(async () => { if (!host) return; const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); Timestamp = fs.Timestamp; rp = require('./role-perms.js'); });

const C = 'ins-cccccccccccccccccccc'; const D = 'ins-dddddddddddddddddddd'; const S = 'school-acc07';
const T1 = 'TC-TEACH0001'; const T2 = 'TC-TEACH0002'; const T3 = 'TC-TEACH0003';
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) } } : undefined, data });
const run = (name, uid, data) => fn[name].run(req(uid, data));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (promise) => { try { await promise; return 'ok'; } catch (e) { return String(e.message); } };
const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
const inst = (type, over = {}) => ({ type, name: 'Test ' + type, status: 'active', ownerUid: 'owner-' + type, ownerEmail: 'o@example.com', planId: type + '_free', entitlementVersion: 1, createdAt: Timestamp.now(),
  limits: { activeStudents: 250, owners: 1, extraTeachers: 10, batches: 20, storageBytes: 50 * 1048576 }, usage: { activeStudents: 2, batches: 3, extraTeachers: 2, storageBytes: 0 }, profile: {}, ...over });
const member = (uid, tenantId, role, extra = {}) => db.doc('memberships/' + uid + '_' + tenantId).set({ uid, tenantId, role, status: 'active', ...extra });
const batch = (name, extra) => ({ name, className: 'Class 9', subjects: ['English'], days: ['Mon'], startTime: '16:00', endTime: '17:00', status: 'active', teacherIds: [], feePaise: 150000, ...extra });
const stu = (name, batchId) => ({ name, nameLower: name.toLowerCase(), className: 'Class 9', batchId, status: 'active', guardianName: 'G', guardianMobile: '9830012345', joiningDate: '2026-04-01', monthlyFeePaise: 50000, dueDay: 5 });
const permsC = (doc) => db.doc('institutions/' + C + '/config/teacherPermissions').set(doc);
const recC = async () => { const d = await db.doc('institutions/' + C + '/config/teacherPermissions').get(); return d.exists ? d.data() : {}; };

async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
beforeEach(async () => {
  if (!host) return;
  await wipe();
  for (const [id, own] of [[C, 'owner-c'], [D, 'owner-d']]) { await db.doc('institutions/' + id).set(inst('coaching', { ownerUid: own })); await member(own, id, 'owner'); }
  // teach-1 teaches at both coaching centres (and a school, below): one login, several workspaces (ACC050)
  await member('teach-1', C, 'teacher', { teacherId: T1 }); await member('teach-2', C, 'teacher', { teacherId: T2 }); await member('teach-3', C, 'teacher', { teacherId: T3 });
  await member('teach-1', D, 'teacher', { teacherId: T1 });
  await db.doc('institutions/' + C + '/teachers/' + T1).set({ name: 'Asha Roy', email: 'a@example.com', status: 'active', uid: 'teach-1', subjects: [], classes: [] });
  await db.doc('institutions/' + C + '/teachers/' + T2).set({ name: 'Bina Sen', email: 'b@example.com', status: 'active', uid: 'teach-2', subjects: [], classes: [''] });
  await db.doc('institutions/' + C + '/teachers/' + T3).set({ name: 'Old Teacher', email: 'c@example.com', status: 'inactive', uid: 'teach-3', subjects: [] });
  await db.doc('institutions/' + D + '/teachers/' + T1).set({ name: 'Asha Roy', email: 'a@example.com', status: 'active', uid: 'teach-1', subjects: [] });
  await db.doc('institutions/' + C + '/batches/BT-AAAAAA01').set(batch('Batch A', { teacherIds: [T1] }));
  await db.doc('institutions/' + C + '/batches/BT-BBBBBB01').set(batch('Batch B'));
  await db.doc('institutions/' + C + '/batches/BT-NOCLASS1').set(batch('No class', { className: '' }));
  await db.doc('institutions/' + D + '/batches/BT-DDDDDD01').set(batch('Batch D', { teacherIds: [T1] }));
  await db.doc('institutions/' + C + '/students/ST-AAAAAA01').set(stu('Amit A', 'BT-AAAAAA01'));
  await db.doc('institutions/' + C + '/students/ST-BBBBBB01').set(stu('Bela B', 'BT-BBBBBB01'));
  await db.doc('institutions/' + C + '/exams/EX-AAAAAA01').set({ name: 'Unit 1', subject: 'English', batchId: 'BT-AAAAAA01', date: today, maxMarks: 50, marksEntered: false, createdAt: Timestamp.now() });
  await db.doc('institutions/' + C + '/exams/EX-BBBBBB01').set({ name: 'Unit 1', subject: 'English', batchId: 'BT-BBBBBB01', date: today, maxMarks: 50, marksEntered: false, createdAt: Timestamp.now() });
  await db.doc('schools/' + S).set({ name: 'ACC07 School' }); await db.doc('schools/' + S + '/members/own-s').set({ role: 'owner', active: true });
  await db.doc('schools/' + S + '/members/teach-1').set({ role: 'teacher', active: true }); await db.doc('schools/' + S + '/members/tch-old').set({ role: 'teacher', active: false });
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'growth', status: 'active' });
  await db.doc('schools/' + S + '/classes/c6').set({ name: 'Class 6', order: 6 }); await db.doc('schools/' + S + '/classes/c7').set({ name: 'Class 7', order: 7 });
  await db.doc('schools/' + S + '/teacherSlots/teach-1_c6_maths').set({ uid: 'teach-1', classId: 'c6', subjectId: 'maths', className: 'Class 6', subject: 'Mathematics' });
  await db.doc('schools/' + S + '/classTeachers/c6').set({ teacherUid: 'teach-1' });
});
const att = (uid, batchId) => run('tuitionAttendanceGet', uid, { tenantId: C, batchId, date: today });

// ---- Phase 07: coaching teacher permissions ----
test('ACC036 coaching owner screen: the seven audited menu items (two always on), Attendance and Examinations with View, no school plan line', { skip }, async () => {
  const g = await run('tuitionPermsGet', 'owner-c', { tenantId: C });
  assert.deepEqual(g.mandatory.map((m) => m.key), ['Dashboard', 'Batches']);
  assert.deepEqual(g.teacherFeatures.map((f) => f.key), ['attendance', 'timetable', 'exams', 'announcements', 'viewProfile', 'addNotes']);
  assert.deepEqual(g.teacherFeatures.filter((f) => f.levels).map((f) => f.key), ['attendance', 'exams']);
  assert.equal(g.planCounts, undefined, 'no school-only plan assumption');
  assert.equal(g.mandatory.length + g.teacherFeatures.length - 1, 7, 'seven menu items: Student 360 has two actions');
});
test('ACC037 the two old Student 360 switches keep their saved values, per teacher, and normalising twice changes nothing', { skip }, async () => {
  const legacy = { byTeacher: { [T1]: { viewProfile: false, addNotes: true }, [T2]: { addNotes: false } } }; await permsC(legacy); // shape saved before Batch 67
  const g = await run('tuitionPermsGet', 'owner-c', { tenantId: C }); const one = (id) => g.teachers.find((t) => t.uid === id).permissions;
  assert.deepEqual([one(T1).viewProfile, one(T1).addNotes, one(T2).viewProfile, one(T2).addNotes], [false, true, true, false]);
  const n1 = rp.normalize(legacy, rp.COACH_KEYS); assert.deepEqual(rp.normalize(n1, rp.COACH_KEYS), n1, 'repeat is safe'); assert.deepEqual(n1.byTeacher, legacy.byTeacher, 'valid values kept as they are');
  assert.deepEqual(rp.normalize({ byTeacher: { [T1]: { viewProfile: 'view', bogus: true } } }, rp.COACH_KEYS).byTeacher, {}, 'never-valid values dropped, nothing widened');
  assert.equal(await code(run('tuitionStudent360Get', 'teach-1', { tenantId: C, studentId: 'ST-AAAAAA01' })), 'permission-denied', 'profile still off for T1');
  assert.equal(await code(run('tuitionStudentNoteAdd', 'teach-1', { tenantId: C, studentId: 'ST-AAAAAA01', text: 'Good work today' })), 'ok', 'notes still on for T1');
});
test('ACC038 View opens Attendance and Examinations but refuses saving; Off refuses opening; the membership is untouched', { skip }, async () => {
  await permsC({ teacher: { attendance: 'view', exams: 'view', timetable: false } });
  assert.equal(await code(att('teach-1', 'BT-AAAAAA01')), 'ok', 'View opens');
  assert.match(await msg(run('tuitionAttendanceMark', 'teach-1', { tenantId: C, batchId: 'BT-AAAAAA01', date: today, entries: [{ studentId: 'ST-AAAAAA01', status: 'present' }] })), /View only/);
  assert.equal(await code(run('coachingExamList', 'teach-1', { tenantId: C })), 'ok');
  assert.match(await msg(run('coachingExamSave', 'teach-1', { tenantId: C, values: { name: 'T2', subject: 'English', batchId: 'BT-AAAAAA01', date: today, maxMarks: 50 } })), /View only/);
  assert.match(await msg(run('coachingMarksSave', 'teach-1', { tenantId: C, examId: 'EX-AAAAAA01', entries: [{ studentId: 'ST-AAAAAA01', marks: 40 }] })), /View only/);
  assert.equal(await code(run('coachingSessionList', 'teach-1', { tenantId: C })), 'permission-denied', 'Off');
  assert.equal(await code(run('tuitionAttendanceMark', 'owner-c', { tenantId: C, batchId: 'BT-AAAAAA01', date: today, entries: [{ studentId: 'ST-AAAAAA01', status: 'present' }] })), 'ok', 'the owner is never limited');
  const mine = await run('resolveMyInstitutions', 'teach-1', {}); const it = mine.institutions.find((x) => x.tenantId === C);
  assert.equal(it.teacherLevels.exams, 'view'); assert.equal(it.teacherPerms.exams, true, 'the menu keeps View screens'); assert.equal(it.teacherPerms.timetable, false);
  assert.equal((await db.doc('memberships/teach-1_' + C).get()).data().status, 'active', 'no membership state changed');
  await permsC({ byTeacher: { [T1]: { attendance: true } }, teacher: { attendance: 'view' } });
  assert.equal(await code(run('tuitionAttendanceMark', 'teach-1', { tenantId: C, batchId: 'BT-AAAAAA01', date: today, entries: [{ studentId: 'ST-AAAAAA01', status: 'present' }] })), 'ok', 'a personal Manage saves');
});
test('ACC039 batch scope: Batch A\'s teacher cannot reach Batch B by changing the id; notes work in their own batch only while switched on', { skip }, async () => {
  assert.equal(await code(att('teach-1', 'BT-BBBBBB01')), 'permission-denied');
  assert.equal(await code(run('coachingMarksGet', 'teach-1', { tenantId: C, examId: 'EX-BBBBBB01' })), 'permission-denied');
  assert.equal(await code(run('coachingExamSave', 'teach-1', { tenantId: C, values: { name: 'Unit X', subject: 'English', batchId: 'BT-BBBBBB01', date: today, maxMarks: 50 } })), 'permission-denied');
  assert.equal(await code(run('tuitionStudent360Get', 'teach-1', { tenantId: C, studentId: 'ST-BBBBBB01' })), 'permission-denied');
  assert.equal(await code(run('tuitionStudentNoteAdd', 'teach-1', { tenantId: C, studentId: 'ST-BBBBBB01', text: 'Not my student' })), 'permission-denied');
  const found = await run('tuitionStudentFind', 'teach-1', { tenantId: C, q: 'b' }); assert.ok(!(found.items || []).some((x) => x.id === 'ST-BBBBBB01'), 'search shows only own batches');
  const n = await run('tuitionStudentNoteAdd', 'teach-1', { tenantId: C, studentId: 'ST-AAAAAA01', text: 'Did well in the test' }); assert.ok(n.id);
  await permsC({ teacher: { addNotes: false } });
  assert.equal(await code(run('tuitionStudentNoteAdd', 'teach-1', { tenantId: C, studentId: 'ST-AAAAAA01', text: 'Another note' })), 'permission-denied');
  assert.equal(await code(run('tuitionStudentNoteHide', 'teach-1', { tenantId: C, noteId: n.id })), 'permission-denied', 'hiding a note is part of adding notes');
  await permsC({ teacher: { addNotes: false, viewProfile: false } });
  assert.equal(await code(run('tuitionStudentFind', 'teach-1', { tenantId: C, q: 'a' })), 'permission-denied', 'Student 360 off: no search either');
});
test('ACC040 baseline: with no record every coaching switch stays on, the menu has all seven items and the owner keeps full access', { skip }, async () => {
  const it = (await run('resolveMyInstitutions', 'teach-1', {})).institutions.find((x) => x.tenantId === C);
  assert.deepEqual(Object.values(it.teacherPerms), [true, true, true, true, true, true]); assert.deepEqual(Object.values(it.teacherLevels), [true, true, true, true, true, true]);
  for (const [name, data] of [['coachingExamList', {}], ['coachingSessionList', {}], ['coachingNoticeList', {}]]) assert.equal(await code(run(name, 'teach-1', { tenantId: C, ...data })), 'ok', name);
  assert.equal(await code(att('teach-1', 'BT-AAAAAA01')), 'ok'); assert.equal(await code(run('tuitionStudent360Get', 'teach-1', { tenantId: C, studentId: 'ST-AAAAAA01' })), 'ok');
});

// ---- Phase 08: one teacher's exceptions ----
test('ACC041 the teacher list holds this centre\'s active teachers only, each with their batches', { skip }, async () => {
  const g = await run('tuitionPermsGet', 'owner-c', { tenantId: C });
  assert.deepEqual(g.teachers.map((t) => t.uid).sort(), [T1, T2], 'inactive teacher left out');
  assert.deepEqual(g.teachers.find((t) => t.uid === T1).scope.batches, ['Batch A']);
  assert.equal(await code(run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T3, perms: { exams: false }, revision: 0 })), 'invalid-argument', 'no exception for an inactive teacher');
  const sv = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'get' }); assert.deepEqual(sv.teachers.map((t) => t.uid), ['teach-1'], 'school: inactive membership left out');
});
test('ACC042 explicit allow, explicit deny and inherit for one teacher; another teacher is not affected', { skip }, async () => {
  await permsC({ teacher: { exams: 'view' } });
  await run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T1, explicit: true, perms: { exams: true, announcements: false, attendance: true }, revision: 0 });
  assert.deepEqual((await recC()).byTeacher[T1], { exams: true, announcements: false, attendance: true }, 'an explicit allow equal to all teachers is kept too');
  const g = await run('tuitionPermsGet', 'owner-c', { tenantId: C }); const p1 = g.teachers.find((t) => t.uid === T1).perms; const p2 = g.teachers.find((t) => t.uid === T2).perms;
  assert.deepEqual([p1.exams.level, p1.exams.from, p1.timetable.from], [true, 'person', 'default']); assert.deepEqual([p2.exams.level, p2.exams.from], ['view', 'role'], 'T2 unchanged');
  await run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'role', perms: { attendance: false }, revision: 1 });
  assert.equal((await run('tuitionPermsGet', 'owner-c', { tenantId: C })).teachers.find((t) => t.uid === T1).perms.attendance.level, true, 'the explicit allow holds when all teachers change');
  await run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T1, explicit: true, perms: { announcements: false }, revision: 2 });
  assert.deepEqual((await recC()).byTeacher[T1], { announcements: false }, 'left out = inherit');
  assert.equal(await code(run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T1, explicit: true, perms: { announcements: 'view' }, revision: 3 })), 'invalid-argument', 'View only where the screen saves something');
  // school: a personal grant of a screen the plan locks is refused
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'starter', status: 'active' });
  await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'role', perms: { 'leave-request': false }, revision: 0 });
  assert.equal(await code(run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'teach-1', explicit: true, perms: { 'leave-request': true }, revision: 1 })), 'failed-precondition', 'Elite screen on Starter');
});
test('ACC043 preview matches what the server gives after the save, and saves nothing', { skip }, async () => {
  const draft = { scope: 'person', personId: T1, explicit: true, perms: { exams: 'view', timetable: false } };
  const before = await recC(); const pv = (await run('tuitionPermsGet', 'owner-c', { tenantId: C, preview: true, ...draft })).preview;
  assert.deepEqual(await recC(), before, 'nothing written'); assert.equal(await code(run('coachingSessionList', 'teach-1', { tenantId: C })), 'ok', 'no change for the teacher yet');
  await run('tuitionPermsSave', 'owner-c', { tenantId: C, ...draft, revision: 0 });
  assert.deepEqual(pv.perms, (await run('tuitionPermsGet', 'owner-c', { tenantId: C })).teachers.find((t) => t.uid === T1).perms);
  assert.equal(await code(run('tuitionPermsGet', 'teach-1', { tenantId: C, preview: true, ...draft })), 'permission-denied', 'a teacher cannot preview');
  const spv = (await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'preview', scope: 'person', personId: 'teach-1', explicit: true, perms: { 'teacher-homework': 'view' } })).preview;
  assert.equal((await db.doc('schools/' + S + '/settings/rolePermissions').get()).exists, false, 'school preview writes nothing');
  const sv = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'teach-1', explicit: true, perms: { 'teacher-homework': 'view' }, revision: 0 });
  assert.deepEqual(spv.perms, sv.teachers[0].perms, 'school preview = server result');
});
test('ACC044 two tabs on the same teacher: the second save is refused and changes nothing; a save returns its receipt', { skip }, async () => {
  const r1 = await run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T1, explicit: true, perms: { exams: false }, revision: 0 });
  assert.deepEqual(r1.receipt, { revision: 1, scope: 'person', personId: T1, reset: false, changed: ['exams'], before: { exams: true }, after: { exams: false } });
  const after1 = await recC();
  assert.equal(await code(run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T1, explicit: true, perms: { exams: true }, revision: 0 })), 'aborted');
  assert.deepEqual(await recC(), after1, 'the failed save left the policy as it was');
  const s1 = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'teach-1', explicit: true, perms: { 'my-pay': false }, revision: 0 });
  assert.deepEqual(s1.receipt.changed, ['my-pay']); assert.equal(await code(run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'teach-1', explicit: true, perms: {}, revision: 0 })), 'aborted');
});
test('ACC045 reset removes only that teacher\'s exceptions: all-teacher defaults, batches, memberships and the other teacher stay', { skip }, async () => {
  await permsC({ teacher: { timetable: false }, byTeacher: { [T1]: { exams: false }, [T2]: { attendance: 'view' } }, revision: 4 });
  const batchBefore = (await db.doc('institutions/' + C + '/batches/BT-AAAAAA01').get()).data();
  const r = await run('tuitionPermsSave', 'owner-c', { tenantId: C, scope: 'person', personId: T1, reset: true, revision: 4 });
  const rec = await recC(); assert.deepEqual(rec.teacher, { timetable: false }); assert.deepEqual(rec.byTeacher, { [T2]: { attendance: 'view' } });
  assert.equal(r.teachers.find((t) => t.uid === T1).exceptions, 0, 'counts updated'); assert.deepEqual(r.receipt.changed, ['exams']);
  assert.deepEqual((await db.doc('institutions/' + C + '/batches/BT-AAAAAA01').get()).data(), batchBefore); assert.equal((await db.doc('memberships/teach-1_' + C).get()).data().status, 'active');
  const audit = await db.collection('institutions/' + C + '/audit').where('action', '==', 'permission-changed').get(); assert.ok(audit.docs.some((d) => d.data().reset === true), 'audit entry');
});

// ---- Phase 09: assignments decide where ----
test('ACC047 the school screen shows what each teacher is assigned to; switching screens on adds no class or subject', { skip }, async () => {
  const v = await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'get' });
  assert.deepEqual(v.teachers[0].scope, { teaches: ['Class 6 \u00b7 Mathematics'], classTeacherOf: ['Class 6'] }); assert.match(v.scopeNote, /only from Teacher Assignment/);
  const n = (await db.collection('schools/' + S + '/teacherSlots').get()).size;
  await run('schoolRolePerms', 'own-s', { schoolId: S, action: 'save', scope: 'person', personId: 'teach-1', explicit: true, perms: { 'exam-marks': true, 'teacher-homework': true }, revision: 0 });
  assert.equal((await db.collection('schools/' + S + '/teacherSlots').get()).size, n); assert.equal((await db.collection('schools/' + S + '/teacherClasses').get()).size, 0);
});
test('ACC048 a coaching teacher with no batch sees no students and no batch, and a batch with no class name never matches', { skip }, async () => {
  const bl = await run('tuitionBatchList', 'teach-2', { tenantId: C }); assert.deepEqual(bl.items, [], 'T2 has only an empty class name');
  assert.deepEqual((await run('coachingExamList', 'teach-2', { tenantId: C })).items, []);
  assert.equal(await code(att('teach-2', 'BT-NOCLASS1')), 'permission-denied', 'no centre-wide fallback');
  assert.deepEqual((await run('tuitionStudentFind', 'teach-2', { tenantId: C, q: 'a' })).items || [], []);
  assert.equal((await run('tuitionPermsGet', 'owner-c', { tenantId: C })).teachers.find((t) => t.uid === T2).scope.batches.length, 0);
});
test('ACC049 removing a teacher from a batch blocks the next read and write at once, whatever the switches say', { skip }, async () => {
  assert.equal(await code(att('teach-1', 'BT-AAAAAA01')), 'ok');
  await db.doc('institutions/' + C + '/batches/BT-AAAAAA01').update({ teacherIds: [] });
  assert.equal(await code(att('teach-1', 'BT-AAAAAA01')), 'permission-denied');
  assert.equal(await code(run('coachingMarksSave', 'teach-1', { tenantId: C, examId: 'EX-AAAAAA01', entries: [{ studentId: 'ST-AAAAAA01', marks: 40 }] })), 'permission-denied');
  assert.deepEqual((await run('tuitionBatchList', 'teach-1', { tenantId: C })).items, []);
});
test('ACC050 one login in a school and two coaching centres: each workspace has its own policy, and no owner reaches another', { skip }, async () => {
  await permsC({ teacher: { exams: false } });
  const mine = (await run('resolveMyInstitutions', 'teach-1', {})).institutions;
  assert.equal(mine.find((x) => x.tenantId === C).teacherPerms.exams, false); assert.equal(mine.find((x) => x.tenantId === D).teacherPerms.exams, true, 'centre D unaffected');
  assert.equal(await code(run('coachingExamList', 'teach-1', { tenantId: C })), 'permission-denied'); assert.equal(await code(run('coachingExamList', 'teach-1', { tenantId: D })), 'ok');
  assert.equal(await code(run('tuitionPermsSave', 'owner-c', { tenantId: D, scope: 'role', perms: { exams: false }, revision: 0 })), 'permission-denied', 'owner of C cannot manage D');
  assert.equal(await code(run('tuitionPermsGet', 'own-s', { tenantId: C })), 'permission-denied', 'a school owner cannot read a coaching policy');
  assert.equal(await code(run('schoolRolePerms', 'owner-c', { schoolId: S, action: 'get' })), 'permission-denied', 'a coaching owner cannot read a school policy');
  assert.equal(await code(att('teach-1', 'BT-DDDDDD01')), 'permission-denied', 'a batch id from centre D does not work in centre C');
  assert.equal((await db.doc('institutions/' + D + '/config/teacherPermissions').get()).exists, false);
});
