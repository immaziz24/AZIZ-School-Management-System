// Access Control PDF 02 Phase 06 (ACC032-ACC035): Off / View / Manage for school teachers on the real Firestore rules (emulator).
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/mark5-rules.emulator.test.mjs"
import { test, beforeEach, before } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
// Its own demo project, so the other emulator test files (which wipe the whole demo-aziz database before each test) never delete this file's records mid-test.
const project = 'demo-aziz-acc06';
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
    [S + '/classes/c1', { name: 'Class 1', order: 4 }], [S + '/classTeachers/c1', { teacherUid: 't1' }], [S + '/teacherClasses/t1_c1', { uid: 't1', classId: 'c1' }]];
  for (const [path, data] of seed) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
});
const material = (n) => [S + '/materials/m' + n + 'aaaaaaaaaa', { classId: 'c1', subject: 'Maths', title: 'Sheet ' + n, link: 'https://example.com/x' + n, createdAt: '2021-01-01', createdBy: 't1' }];
const leave = (n) => [S + '/leaveRequests/t1_2021-02-0' + n, { staffUid: 't1', fromDate: '2021-02-0' + n, toDate: '2021-02-0' + n, reason: 'Family', status: 'pending' }];
const ask = (n) => [S + '/approvalRequests/AR-aaaaaaaa' + n, { kind: 'purchase', title: 'Chalk ' + n, requestedBy: 't1', requestedByName: 'Teacher One', createdOn: '2021-01-01', status: 'pending' }];
const perms = (teacher, byTeacher = {}) => set(ADMIN, S + '/settings/rolePermissions', { teacher, byTeacher });

test('ACC032 Manage (default) saves; View and Off do not save; a personal Manage beats View for all teachers', { skip }, async () => {
  assert.equal(await set('t1', ...material(1)), 200, 'default is Manage');
  await perms({ 'teacher-materials': 'view' }); assert.equal(await set('t1', ...material(2)), 403, 'View saves nothing');
  await perms({ 'teacher-materials': false }); assert.equal(await set('t1', ...material(3)), 403, 'Off');
  await perms({ 'teacher-materials': 'view' }, { t1: { 'teacher-materials': true } }); assert.equal(await set('t1', ...material(4)), 200, 'personal Manage');
  await perms({}, { t1: { 'teacher-materials': 'view' } }); assert.equal(await set('t1', ...material(5)), 403, 'personal View');
});
test('ACC034 the switches now also cover Request leave and Ask for approval', { skip }, async () => {
  assert.equal(await set('t1', ...leave(1)), 200, 'leave request on'); assert.equal(await set('t1', ...ask(1)), 200, 'approval request on');
  await perms({ 'leave-request': 'view', 'teacher-requests': false });
  assert.equal(await set('t1', ...leave(2)), 403, 'leave request: view only'); assert.equal(await set('t1', ...ask(2)), 403, 'approval request: off');
  assert.equal(await set('own-a', S + '/staffDirectory/sdaaaaaaaaaa', { name: 'Ravi', role: 'Clerk' }), 200, 'the owner is never switched off');
});
test('ACC035 the plan wins over the owner: Manage never opens a screen the plan does not include', { skip }, async () => {
  for (const [plan, want] of [['light', 403], ['starter', 200], ['elite', 200], ['growth', 200]]) {
    assert.equal(await set(ADMIN, S + '/billing/main', { plan, status: 'active' }), 200);
    await perms({}, { t1: { 'teacher-materials': true } }); // personal Manage
    assert.equal(await set('t1', ...material(plan.length + 6)), want, plan + ': study materials (a Starter screen)');
  }
});
const homework = (n) => [S + '/homework/h' + n + 'aaaaaaaaaa', { classId: 'c1', subjectId: 'maths', subject: 'Maths', title: 'Sums ' + n, details: 'Page ' + n, dueDate: '2021-01-09', createdAt: '2021-01-01', createdBy: 't1' }];
test('ACC033 Homework switched off: the teacher cannot add or remove homework; switched back on, both work again', { skip }, async () => {
  assert.equal(await set(ADMIN, S + '/teacherSlots/t1_c1_maths', { uid: 't1', classId: 'c1', subjectId: 'maths' }), 200);
  assert.equal(await set('t1', ...homework(1)), 200, 'default Manage adds homework');
  await perms({ 'teacher-homework': false });
  assert.equal(await set('t1', ...homework(2)), 403, 'Off: adding is refused');
  assert.equal(await del('t1', homework(1)[0]), 403, 'Off: removing is refused too');
  await perms({ 'teacher-homework': 'view' }); assert.equal(await del('t1', homework(1)[0]), 403, 'View: removing is refused');
  assert.equal(await get('t1', homework(1)[0]), 200, 'View still lets the teacher look');
  await perms({}); assert.equal(await del('t1', homework(1)[0]), 200, 'Manage again: removing works');
});
test('ACC034 removing a study material or withdrawing a request also needs Manage', { skip }, async () => {
  assert.equal(await set('t1', ...material(9)), 200); assert.equal(await set('t1', ...ask(9)), 200);
  await perms({ 'teacher-materials': 'view', 'teacher-requests': false });
  assert.equal(await del('t1', material(9)[0]), 403, 'View: material stays'); assert.equal(await del('t1', ask(9)[0]), 403, 'Off: request stays');
  await perms({}); assert.equal(await del('t1', material(9)[0]), 200); assert.equal(await del('t1', ask(9)[0]), 200);
});
