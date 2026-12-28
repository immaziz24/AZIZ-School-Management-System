// Access Control PDF 02 Mark 03 (ACC051-ACC065): the principal, student and parent switches on the real Firestore rules (emulator).
// The policy records are made by the real role-policy.js functions, exactly as the server stores them. Synthetic records only.
import { test, beforeEach, before } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const P = createRequire(import.meta.url)('../functions/role-policy.js');
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
// Its own demo project, so the other emulator test files (which wipe the whole demo-aziz database before each test) never delete this file's records mid-test.
const project = 'demo-aziz-acc10';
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
const seed = async (billing = { plan: 'growth', status: 'active' }, extra = []) => {
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const rows = [[S + '/billing/main', billing], [S + '/members/own-a', { role: 'owner', active: true }], [S + '/members/pr1', { role: 'principal', active: true }],
    [S + '/familyAccess/stu1', { studentId: 's1', relation: 'student', active: true }], [S + '/familyAccess/par1', { studentId: 's1', relation: 'parent', active: true, extraStudentIds: ['s2'] }],
    [S + '/familyAccess/par3', { studentId: 's3', relation: 'parent', active: true }],
    [S + '/students/s1', { admissionNo: 'A1', name: 'Asha', status: 'active' }], [S + '/students/s2', { admissionNo: 'A2', name: 'Bina', status: 'active' }], [S + '/students/s3', { admissionNo: 'A3', name: 'Chand', status: 'active' }],
    [S + '/notices/n1aaaaaaaaaa', { title: 'Hi', body: 'Hello', audience: 'all', createdAt: '2021-01-01', createdBy: 'own-a' }],
    [S + '/calendar/cal1aaaaaaaa', { title: 'Sports day', date: '2021-02-01', kind: 'event' }],
    [S + '/attendance/2021-01-04_c1_s1', { yearId: 'y1', classId: 'c1', studentId: 's1', date: '2021-01-04', status: 'present', markedBy: 't1' }],
    [S + '/attendance/2021-01-04_c1_s2', { yearId: 'y1', classId: 'c1', studentId: 's2', date: '2021-01-04', status: 'present', markedBy: 't1' }],
    [S + '/attendance/2021-01-04_c1_s3', { yearId: 'y1', classId: 'c1', studentId: 's3', date: '2021-01-04', status: 'absent', markedBy: 't1' }],
    [S + '/payroll/pay1aaaaaaaa', { staffUid: 't1', month: '2021-01', netPaise: 1000 }], ...extra];
  for (const [path, data] of rows) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
};
// The records the server writes (role-policy.js): the policy plus one marker per blocked collection (the rules check the markers).
const marks = (role, lists) => P.markerOps(role, lists).filter(([, on]) => on).map(([id]) => [S + '/settings/' + id, { role, revision: 1 }]);
const principalPolicy = (levels) => { const l = P.principalLists(P.principalLevels({ levels }, null)); return [[S + '/settings/principalPolicy', { levels, ...l, revision: 1 }], ...marks('principal', l)]; };
const familyPolicy = (role, levels) => { const l = P.familyLists(P.familyLevels({ [role]: levels }, role), role); return [[S + '/settings/familyPolicy', { [role]: levels, revision: 1 }], ...marks(role, l)]; };
const notice = (n, by) => [S + '/notices/n' + n + 'bbbbbbbbb', { title: 'Note ' + n, body: 'Body', audience: 'all', createdAt: '2021-01-0' + n, createdBy: by }];
const ack = (who) => [S + '/noticeAcks/n1aaaaaaaaaa_s1', { noticeId: 'n1aaaaaaaaaa', studentId: 's1', studentName: 'Asha', by: who, on: '2021-01-05' }];

// ---- Phase 10: principal ----
test('ACC053 principal: by default the calendar opens and a notice can be posted; Off refuses the calendar, View refuses posting but still reads', { skip }, async () => {
  await seed();
  assert.equal(await get('pr1', S + '/calendar/cal1aaaaaaaa'), 200); assert.equal(await set('pr1', ...notice(2, 'pr1')), 200, 'Manage (default) posts');
  await seed(undefined, principalPolicy({ calendar: false, notices: 'view' }));
  assert.equal(await get('pr1', S + '/calendar/cal1aaaaaaaa'), 403, 'Off'); assert.equal(await get('own-a', S + '/calendar/cal1aaaaaaaa'), 200, 'the owner is never limited');
  assert.equal(await set('pr1', ...notice(3, 'pr1')), 403, 'View: no posting'); assert.equal(await get('pr1', S + '/notices/n1aaaaaaaaaa'), 200, 'View still reads');
  assert.equal(await get('pr1', S + '/attendance/2021-01-04_c1_s1'), 200, 'other screens untouched');
});
test('ACC052 the old payroll switch keeps its meaning: off by default, on when the owner switches it on', { skip }, async () => {
  await seed(); assert.equal(await get('pr1', S + '/payroll/pay1aaaaaaaa'), 403, 'payroll off by default');
  await seed(undefined, [[S + '/settings/principalAccess', { payroll: true, fees: true, admissions: true }]]); assert.equal(await get('pr1', S + '/payroll/pay1aaaaaaaa'), 200);
});
test('ACC054 a principal cannot write Role permissions, principal settings, the plan or backups, even by calling the database directly', { skip }, async () => {
  await seed();
  for (const [path, data] of [[S + '/settings/principalPolicy', { off: [], viewOnly: [] }], [S + '/settings/familyPolicy', { studentOff: [] }], [S + '/settings/rolePermissions', { teacher: {} }],
    [S + '/settings/principalAccess', { payroll: true, fees: true, admissions: true }], [S + '/billing/main', { plan: 'growth', status: 'active' }], [S + '/settings/autoBackup', { on: true }]]) assert.equal(await set('pr1', path, data), 403, path);
  assert.equal(await set('own-a', S + '/settings/principalPolicy', { off: ['members'] }), 403, 'only the server writes the policy');
  assert.equal(await set('own-a', S + '/settings/pol_principalgetcalendar', { role: 'principal' }), 403, 'nor its markers'); assert.equal(await set('par1', S + '/settings/pol_parentgetcalendar', { role: 'parent' }), 403);
  assert.equal(await get('pr1', S + '/settings/principalPolicy'), 404, 'the principal may read it (none saved yet)');
});

// ---- Phases 11 and 12: student and parent ----
test('ACC058/ACC063 a parent reads only linked children; a student only themself; changing the child id does not help', { skip }, async () => {
  await seed();
  assert.equal(await get('par1', S + '/attendance/2021-01-04_c1_s1'), 200); assert.equal(await get('par1', S + '/attendance/2021-01-04_c1_s2'), 200, 'second linked child');
  assert.equal(await get('par1', S + '/attendance/2021-01-04_c1_s3'), 403, 'another household'); assert.equal(await get('stu1', S + '/attendance/2021-01-04_c1_s2'), 403, 'the student\'s sibling');
  assert.equal(await get('stu1', S + '/payroll/pay1aaaaaaaa'), 403, 'staff pay'); assert.equal(await get('stu1', S + '/members/own-a'), 403, 'staff records');
});
test('ACC062 parents: Calendar off is refused, Notices at View still reads but cannot confirm; students are not affected by the parent switches', { skip }, async () => {
  await seed(undefined, familyPolicy('parent', { 'portal-calendar': false, 'portal-notices': 'view' }));
  assert.equal(await get('par1', S + '/calendar/cal1aaaaaaaa'), 403, 'Off'); assert.equal(await get('par1', S + '/notices/n1aaaaaaaaaa'), 200, 'View reads');
  assert.equal(await set('par1', ...ack('par1')), 403, 'View: no confirming');
  assert.equal(await get('stu1', S + '/calendar/cal1aaaaaaaa'), 200, 'the student keeps the calendar'); assert.equal(await set('stu1', ...ack('stu1')), 200, 'and can confirm');
  assert.equal(await get('par1', S + '/attendance/2021-01-04_c1_s1'), 200, 'other screens untouched');
});
test('ACC057 students: switching submitting off leaves homework reading alone; switching attendance off refuses it', { skip }, async () => {
  await seed(undefined, familyPolicy('student', { 'portal-submit': false, 'portal-attendance': false }));
  assert.equal(await get('stu1', S + '/attendance/2021-01-04_c1_s1'), 403, 'Off'); assert.equal(await get('par1', S + '/attendance/2021-01-04_c1_s1'), 200, 'parents keep it');
  const l = P.familyLists(P.familyLevels({ student: { 'portal-submit': false } }, 'student'), 'student'); assert.deepEqual(l.off, ['submissions'], 'only submissions, never homework');
  assert.equal(await get('stu1', S + '/notices/n1aaaaaaaaaa'), 200);
});
test('ACC059/ACC065 Light: no student or parent reads anything, whatever the switches say; Starter opens again', { skip }, async () => {
  await seed({ plan: 'light', status: 'active' }); for (const who of ['stu1', 'par1']) assert.equal(await get(who, S + '/notices/n1aaaaaaaaaa'), 403, who);
  await seed({ plan: 'starter', status: 'active' }); assert.equal(await get('par1', S + '/notices/n1aaaaaaaaaa'), 200);
});
