// Access Control PDF 02 Phase 09 (ACC046): a school teacher's assignment decides where they work, on the real Firestore rules (emulator).
// Permissions never widen it: a switch at Manage still needs the class and subject (or the class-teacher post).
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/mark5-rules.emulator.test.mjs"
import { test, beforeEach, before } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
// Its own demo project, so the other emulator test files (which wipe the whole demo-aziz database before each test) never delete this file's records mid-test.
const project = 'demo-aziz-acc09';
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
const S = 'schools/school-a';
const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
before(async () => {
  if (!host) return;
  const content = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const r = await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
  assert.equal(r.status, 200, 'rules loaded: ' + (await r.text()).slice(0, 200));
});
beforeEach(async () => {
  if (!host) return;
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const seed = [[S + '/billing/main', { plan: 'growth', status: 'active' }], [S + '/members/own-a', { role: 'owner', active: true }], [S + '/members/t1', { role: 'teacher', active: true }],
    [S + '/classes/c6', { name: 'Class 6', order: 6 }], [S + '/classes/c7', { name: 'Class 7', order: 7 }],
    [S + '/teacherSlots/t1_c6_maths', { uid: 't1', classId: 'c6', subjectId: 'maths', className: 'Class 6', subject: 'Mathematics' }], [S + '/teacherClasses/t1_c6', { uid: 't1', classId: 'c6' }],
    [S + '/classTeachers/c6', { teacherUid: 't1' }], [S + '/academicYears/y1', { name: '2026-27', status: 'active', startDate: '2021-01-01', endDate: '2030-12-31' }],
    [S + '/enrollments/y1_s6', { yearId: 'y1', studentId: 's6', classId: 'c6' }], [S + '/enrollments/y1_s7', { yearId: 'y1', studentId: 's7', classId: 'c7' }]];
  for (const [path, data] of seed) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
});
const hw = (n, classId, subjectId) => [S + '/homework/h' + n + 'aaaaaaaaaa', { classId, subjectId, subject: subjectId, title: 'Sums ' + n, details: 'Page ' + n, dueDate: '2030-01-09', createdAt: '2021-01-01', createdBy: 't1' }];
const att = (classId, studentId) => [S + '/attendance/' + today + '_' + classId + '_' + studentId, { yearId: 'y1', classId, studentId, date: today, status: 'present', markedBy: 't1' }];

test('ACC046 Class 6 Mathematics: homework only for that class and subject; attendance only for the class they are class teacher of', { skip }, async () => {
  assert.equal(await set('t1', ...hw(1, 'c6', 'maths')), 200, 'assigned class and subject');
  assert.equal(await set('t1', ...hw(2, 'c6', 'english')), 403, 'another subject in the same class');
  assert.equal(await set('t1', ...hw(3, 'c7', 'maths')), 403, 'the same subject in another class');
  assert.equal(await set('t1', ...att('c6', 's6')), 200, 'class teacher of Class 6');
  assert.equal(await set('t1', ...att('c7', 's7')), 403, 'not class teacher of Class 7');
});
test('ACC046/ACC047 a personal Manage never adds a class or a subject; removing the assignment stops the next write (ACC049)', { skip }, async () => {
  await set(ADMIN, S + '/settings/rolePermissions', { teacher: {}, byTeacher: { t1: { 'teacher-homework': true, 'attendance-mark': true } } });
  assert.equal(await set('t1', ...hw(4, 'c7', 'maths')), 403); assert.equal(await set('t1', ...att('c7', 's7')), 403);
  assert.equal(await set('t1', ...hw(5, 'c6', 'maths')), 200);
  assert.equal(await del(ADMIN, S + '/teacherSlots/t1_c6_maths'), 200); assert.equal(await del(ADMIN, S + '/classTeachers/c6'), 200);
  assert.equal(await set('t1', ...hw(6, 'c6', 'maths')), 403, 'assignment removed: homework refused'); assert.equal(await set('t1', ...att('c6', 's6')), 403, 'class teacher removed: attendance refused');
  assert.equal(await get('t1', S + '/teacherSlots/t1_c6_maths'), 403, 'and the old assignment cannot be read back');
});
