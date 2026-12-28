// Access Control Centre Phase 05 (ACC025, ACC028, ACC029): negative and positive authorization tests on the real Firestore rules.
// Two schools (A and B); owner, principal, teachers, families, an inactive teacher and a stranger. Synthetic data only.
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/mark5-rules.emulator.test.mjs"
import { test, beforeEach, before } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
// Its own demo project, so the other emulator test files (which wipe the whole demo-aziz database before each test) never delete this file's records mid-test.
const project = 'demo-aziz-acc05';
if (host && !project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const ADMIN = 'owner'; // emulator-only token that bypasses rules, used for seeding
const encode = (v) => { if (v && typeof v === 'object' && !Array.isArray(v)) return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } }; if (Number.isInteger(v)) return { integerValue: String(v) }; throw new Error('Unsupported value'); };
const fields = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, encode(v)]));
const headers = (who) => ({ 'Content-Type': 'application/json', ...(who ? { Authorization: 'Bearer ' + (who === ADMIN ? ADMIN : tokenFor(who)) } : {}) });
const call = async (method, who, path, data) => { const r = await fetch(base + '/' + path, { method, headers: headers(who), ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}) }); await r.arrayBuffer(); return r.status; };
const set = (who, path, data) => call('PATCH', who, path, data); const get = (who, path) => call('GET', who, path); const del = (who, path) => call('DELETE', who, path);
const A = 'schools/school-a'; const B = 'schools/school-b';
before(async () => {
  if (!host) return;
  const content = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const r = await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
  assert.equal(r.status, 200, 'rules loaded: ' + (await r.text()).slice(0, 200));
});
// A list query over REST (rules are not filters: an unfiltered query a user may not fully read is refused).
const list = async (who, parent, collectionId, where) => {
  const structuredQuery = { from: [{ collectionId }], ...(where ? { where: { fieldFilter: { field: { fieldPath: where[0] }, op: 'EQUAL', value: encode(where[1]) } } } : {}) };
  const r = await fetch(base + '/' + parent + ':runQuery', { method: 'POST', headers: headers(who), body: JSON.stringify({ structuredQuery }) }); await r.arrayBuffer(); return r.status;
};
beforeEach(async () => {
  if (!host) return;
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const seed = [
    [A + '/billing/main', { plan: 'growth', status: 'active' }], [B + '/billing/main', { plan: 'growth', status: 'active' }],
    [A + '/members/own-a', { role: 'owner', active: true }], [A + '/members/pri-a', { role: 'principal', active: true }],
    [A + '/members/t1', { role: 'teacher', active: true }], [A + '/members/t2', { role: 'teacher', active: true }], [A + '/members/ina', { role: 'teacher', active: false }],
    [B + '/members/own-b', { role: 'owner', active: true }],
    [A + '/classes/c1', { name: 'Class 1', order: 4 }], [A + '/classes/c2', { name: 'Class 2', order: 5 }],
    [A + '/classTeachers/c1', { teacherUid: 't1' }], [A + '/classTeachers/c2', { teacherUid: 't2' }],
    [A + '/teacherClasses/t1_c1', { uid: 't1', classId: 'c1' }], [A + '/teacherClasses/t2_c2', { uid: 't2', classId: 'c2' }], [A + '/teacherClasses/ina_c1', { uid: 'ina', classId: 'c1' }],
    [A + '/academicYears/y1', { label: '2020-30', status: 'active', startDate: '2020-04-01', endDate: '2030-03-31' }], [A + '/settings/academic', { activeYearId: 'y1' }],
    [A + '/students/s1', { admissionNo: 'A1', name: 'Asha', status: 'active' }], [A + '/students/s2', { admissionNo: 'A2', name: 'Bilal', status: 'active' }],
    [A + '/enrollments/y1_s1', { studentId: 's1', yearId: 'y1', classId: 'c1' }], [A + '/enrollments/y1_s2', { studentId: 's2', yearId: 'y1', classId: 'c2' }],
    [A + '/familyAccess/fam1', { studentId: 's1', relation: 'parent', active: true }], [A + '/familyAccess/fam2', { studentId: 's2', relation: 'parent', active: true }],
    [A + '/familyAccess/famoff', { studentId: 's1', relation: 'parent', active: false }],
    [A + '/payments/p1', { studentId: 's1', amount: 500 }], [A + '/payments/p2', { studentId: 's2', amount: 700 }],
    [A + '/marks/e1_s1', { studentId: 's1', examId: 'e1', marks: 40 }], [A + '/marks/e1_s2', { studentId: 's2', examId: 'e1', marks: 30 }],
    [A + '/attendance/2021-05-01_c2_s2', { yearId: 'y1', classId: 'c2', studentId: 's2', date: '2021-05-01', status: 'present', markedBy: 't2' }],
    [A + '/exams/e1', { yearId: 'y1', classId: 'c1', subjectId: 'maths', status: 'open', examKey: 'unit1' }],
    [B + '/students/sb1', { admissionNo: 'B1', name: 'Other', status: 'active' }], [B + '/payments/pb1', { studentId: 'sb1', amount: 900 }],
  ];
  for (const [path, data] of seed) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
});
const att = (cls, stu, n = 2) => [A + '/attendance/2021-05-0' + n + '_' + cls + '_' + stu, { yearId: 'y1', classId: cls, studentId: stu, date: '2021-05-0' + n, status: 'present', markedBy: 't1' }];

test('ACC025 institution isolation: school A\'s owner reads and writes nothing of school B', { skip }, async () => {
  for (const p of [B + '/students/sb1', B + '/payments/pb1', B + '/members/own-b', B + '/billing/main']) assert.equal(await get('own-a', p), 403, p);
  assert.equal(await list('own-a', B, 'students'), 403, 'scan of B\'s students');
  assert.equal(await list('own-a', B, 'payments'), 403, 'scan of B\'s payments');
  assert.equal(await set('own-a', B + '/staffDirectory/sdaaaaaaaaaa', { name: 'X', role: 'Y' }), 403, 'write into B');
  assert.equal(await get('own-b', B + '/students/sb1'), 200, 'B\'s owner still reads B');
  assert.equal(await list('own-a', A, 'students'), 200, 'and A\'s owner reads A');
});
test('ACC025 strangers and signed-out visitors read nothing', { skip }, async () => {
  for (const who of [null, 'stranger']) for (const p of [A + '/students/s1', A + '/payments/p1', A + '/marks/e1_s1', A + '/familyAccess/fam1']) assert.equal(await get(who, p), 403, (who || 'signed out') + ' ' + p);
  assert.equal(await list('stranger', A, 'students'), 403);
});
test('ACC025 inactive members are refused', { skip }, async () => {
  assert.equal(await get('ina', A + '/students/s1'), 403, 'inactive teacher');
  assert.equal(await set('ina', ...att('c1', 's1')), 403, 'inactive teacher cannot mark attendance');
  assert.equal(await get('famoff', A + '/payments/p1'), 403, 'switched-off family login');
  assert.equal(await get('famoff', A + '/students/s1'), 403);
});
test('ACC025 teachers stay in their own classes: a forged class or student is refused', { skip }, async () => {
  assert.equal(await set('t1', ...att('c1', 's1')), 200, 'own class, own student');
  assert.equal(await set('t1', ...att('c2', 's2', 3)), 403, 'another teacher\'s class');
  assert.equal(await set('t1', ...att('c1', 's2', 4)), 403, 'claims class 1 for a class 2 student');
  assert.equal(await get('t1', A + '/attendance/2021-05-01_c2_s2'), 403, 'reads another class\'s attendance');
  assert.equal(await get('t1', A + '/payments/p1'), 403, 'teachers do not read fees');
});
test('ACC025 families see only their own child', { skip }, async () => {
  assert.equal(await get('fam1', A + '/payments/p1'), 200, 'own child\'s payment');
  assert.equal(await get('fam1', A + '/payments/p2'), 403, 'another child\'s payment');
  assert.equal(await get('fam1', A + '/marks/e1_s2'), 403, 'another child\'s marks');
  assert.equal(await get('fam1', A + '/students/s2'), 403, 'another child\'s record');
  assert.equal(await get('fam1', A + '/students/s1'), 200, 'own child\'s record');
  assert.equal(await list('fam1', A, 'payments'), 403, 'a scan of all payments');
  assert.equal(await list('fam1', A, 'payments', ['studentId', 's1']), 200, 'a query for their own child');
  assert.equal(await list('fam1', A, 'payments', ['studentId', 's2']), 403, 'a query for another child');
});
test('ACC025 field allowlists and fixed fields: extra fields, role changes and edited amounts are refused', { skip }, async () => {
  assert.equal(await set('own-a', A + '/staffDirectory/sdaaaaaaaaaa', { name: 'Ravi', role: 'Clerk' }), 200);
  assert.equal(await set('own-a', A + '/staffDirectory/sdbbbbbbbbbb', { name: 'Ravi', role: 'Clerk', isAdmin: true }), 403, 'an extra field');
  assert.equal(await set('t1', A + '/members/t1', { role: 'owner', active: true }), 403, 'a teacher makes themself owner');
  assert.equal(await set('own-a', A + '/members/t1', { role: 'owner', active: true }), 403, 'the owner cannot change a role from the browser');
  assert.equal(await set('own-a', A + '/payments/p1', { studentId: 's1', amount: 1 }), 403, 'a payment amount is never edited');
  assert.equal(await set('own-a', A + '/billing/main', { plan: 'growth', status: 'active' }), 403, 'billing is written by the platform only');
});
test('ACC028 view cannot change: the principal reads but cannot write owner records or owner-only settings', { skip }, async () => {
  assert.equal(await get('pri-a', A + '/students/s1'), 200, 'the principal reads');
  assert.equal(await set('pri-a', A + '/staffDirectory/sdaaaaaaaaaa', { name: 'Ravi', role: 'Clerk' }), 403, 'but does not write owner records');
  assert.equal(await set('pri-a', A + '/settings/principalAccess', { payroll: true, fees: true, admissions: true }), 403, 'cannot open more for themself');
  assert.equal(await set('pri-a', A + '/settings/rolePermissions', { teacher: {}, byTeacher: {} }), 403, 'cannot change role permissions');
  assert.equal(await list('pri-a', A, 'payroll'), 403, 'payroll is off for the principal by default');
  assert.equal(await set('own-a', A + '/settings/principalAccess', { payroll: true, fees: true, admissions: true }), 200, 'the owner can');
});
test('ACC028 marks entry cannot publish, and the activity log cannot be faked', { skip }, async () => {
  assert.equal(await set('t1', A + '/exams/e1', { yearId: 'y1', classId: 'c1', subjectId: 'maths', status: 'published', examKey: 'unit1', published: true }), 403, 'a teacher publishes results');
  assert.equal(await set('t1', A + '/auditLog/log1', { actor: 't1', action: 'save', target: 'rolePermissions', docId: 'x', at: '2021-05-01T10:00:00.000Z' }), 403, 'a teacher writes a fake permission entry');
  assert.equal(await set('own-a', A + '/auditLog/log2', { actor: 'own-a', action: 'save', target: 'rolePermissions', docId: 'x', at: '2021-05-01T10:00:00.000Z', kind: 'permission-changed', before: {}, after: {} }), 403, 'nobody writes the server\'s audit fields from a browser');
  assert.equal(await del('own-a', A + '/auditLog/log3'), 403, 'audit entries are never deleted from a browser');
});
