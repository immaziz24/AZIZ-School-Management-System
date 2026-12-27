// Batch 67: Role permissions on the real Firestore rules (emulator). A switched-off teacher is refused; an exception switches it back on.
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/mark5-rules.emulator.test.mjs"
import { test, beforeEach, before } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
// Its own demo project, so the other emulator test files (which wipe the whole demo-aziz database before each test) never delete this file's records mid-test.
const project = 'demo-aziz-rp67';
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
// Load this repo's rules into this file's own project (the CLI only loads them for its default project).
before(async () => {
  if (!host) return;
  const content = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const r = await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } }) });
  assert.equal(r.status, 200, 'rules loaded: ' + (await r.text()).slice(0, 200));
});
beforeEach(async () => {
  if (!host) return;
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const seed = [[S + '/members/own-a', { role: 'owner', active: true }], [S + '/members/t1', { role: 'teacher', active: true }], [S + '/members/t2', { role: 'teacher', active: true }],
    [S + '/classes/c1', { name: 'Class 1', order: 4 }], [S + '/classTeachers/c1', { teacherUid: 't1' }], [S + '/teacherClasses/t1_c1', { uid: 't1', classId: 'c1' }], [S + '/teacherClasses/t2_c1', { uid: 't2', classId: 'c1' }],
    [S + '/academicYears/y1', { label: '2020-30', status: 'active', startDate: '2020-04-01', endDate: '2030-03-31' }], [S + '/enrollments/y1_s1', { studentId: 's1', yearId: 'y1', classId: 'c1' }], [S + '/students/s1', { admissionNo: 'A1', name: 'Asha', status: 'active' }]];
  for (const [path, data] of seed) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
});
const material = (by, n) => [S + '/materials/m' + n + 'aaaaaaaaaa', { classId: 'c1', subject: 'Maths', title: 'Sheet ' + n, link: 'https://example.com/x' + n, createdAt: '2021-01-01', createdBy: by }];
const mark = (n) => [S + '/attendance/2021-05-0' + n + '_c1_s1', { yearId: 'y1', classId: 'c1', studentId: 's1', date: '2021-05-0' + n, status: 'present', markedBy: 't1' }];
const perms = (teacher, byTeacher = {}) => set(ADMIN, S + '/settings/rolePermissions', { teacher, byTeacher });

test('Batch 67 rules: by default (no record) teachers keep today\'s access', { skip }, async () => {
  assert.equal(await set('t1', ...material('t1', 1)), 200, 'study material'); assert.equal(await set('t1', ...mark(1)), 200, 'daily attendance by the class teacher');
});
test('Batch 67 rules: switched off for all teachers, a teacher is refused; another feature stays on', { skip }, async () => {
  await perms({ 'teacher-materials': false });
  assert.equal(await set('t1', ...material('t1', 2)), 403, 'materials switched off'); assert.equal(await set('t2', ...material('t2', 3)), 403, 'for every teacher');
  assert.equal(await set('t1', ...mark(2)), 200, 'attendance is still on');
  await perms({ 'attendance-mark': false }); assert.equal(await set('t1', ...mark(3)), 403, 'attendance switched off');
  assert.equal(await set('own-a', ...material('own-a', 4)), 200, 'the owner is never switched off');
});
test('Batch 67 rules: a teacher\'s own exception wins over the setting for all teachers, both ways', { skip }, async () => {
  await perms({ 'teacher-materials': false }, { t1: { 'teacher-materials': true } });
  assert.equal(await set('t1', ...material('t1', 5)), 200, 'exception: on for t1'); assert.equal(await set('t2', ...material('t2', 6)), 403, 'still off for t2');
  await perms({}, { t2: { 'teacher-materials': false } }); assert.equal(await set('t1', ...material('t1', 7)), 200); assert.equal(await set('t2', ...material('t2', 8)), 403, 'exception: off for t2 only');
});
test('Batch 67 rules: teachers and the owner read the record; nobody writes it from a browser; strangers cannot read it', { skip }, async () => {
  await perms({ 'teacher-live': false });
  assert.equal(await get('t1', S + '/settings/rolePermissions'), 200); assert.equal(await get('own-a', S + '/settings/rolePermissions'), 200);
  assert.equal(await get('stranger', S + '/settings/rolePermissions'), 403);
  for (const who of ['t1', 'own-a', 'stranger']) assert.equal(await set(who, S + '/settings/rolePermissions', { teacher: {}, byTeacher: {} }), 403, 'write as ' + who);
});
test('Batch 67 rules: a switch never adds a class: a teacher with the feature on still cannot write for a class they do not teach', { skip }, async () => {
  assert.equal(await set(ADMIN, S + '/classes/c2', { name: 'Class 2', order: 5 }), 200);
  await perms({}, { t1: { 'teacher-materials': true } });
  assert.equal(await set('t1', S + '/materials/mzzzzzzzzzzzz', { classId: 'c2', subject: 'Maths', title: 'X', link: 'https://example.com/z', createdAt: '2021-01-01', createdBy: 't1' }), 403);
});
