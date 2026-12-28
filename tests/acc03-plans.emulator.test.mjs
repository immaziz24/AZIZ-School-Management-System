// Access Control Centre Phase 03 (ACC013-ACC017, part of ACC029): plan locks on the real Firestore rules (emulator).
// The plan is read exactly as the screen reads it; trial, unpaid and older plans stay open; a custom plan follows its base plan.
import { test, beforeEach, before } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
// Its own demo project, so the other emulator test files (which wipe the whole demo-aziz database before each test) never delete this file's records mid-test.
const project = 'demo-aziz-acc03';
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
const seed = async (billing, extra = []) => {
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const rows = [[S + '/members/own-a', { role: 'owner', active: true }], [S + '/members/t1', { role: 'teacher', active: true }],
    [S + '/classes/c1', { name: 'Class 1', order: 4 }], [S + '/teacherClasses/t1_c1', { uid: 't1', classId: 'c1' }],
    [S + '/familyAccess/fam1', { studentId: 's1', relation: 'parent', active: true }], [S + '/students/s1', { admissionNo: 'A1', name: 'Asha', status: 'active' }],
    [S + '/notices/n1aaaaaaaaaa', { title: 'Hi', body: 'Hello', audience: 'all', createdAt: '2021-01-01', createdBy: 'own-a' }],
    ['plans/c-small', { basedOn: 'starter' }], ['plans/c-big', { basedOn: 'growth' }], ['plans/c-tiny', { basedOn: 'light' }], ...extra];
  if (billing) rows.push([S + '/billing/main', billing]);
  for (const [path, data] of rows) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
};
const lost = (n) => [S + '/lostFound/lf' + n + 'aaaaaaaa', { item: 'Bag ' + n, kind: 'lost', date: '2021-01-0' + n, status: 'open' }]; // Growth
const minutes = (n) => [S + '/minutes/mi' + n + 'aaaaaaaa', { date: '2021-01-0' + n, title: 'Meeting ' + n, notes: 'Notes' }]; // Elite
const diary = (n) => [S + '/diary/di' + n + 'aaaaaaaa', { date: '2021-01-0' + n, entry: 'Entry ' + n }]; // Starter
const material = (n) => [S + '/materials/m' + n + 'aaaaaaaaaa', { classId: 'c1', subject: 'Maths', title: 'Sheet ' + n, link: 'https://example.com/x' + n, createdAt: '2021-01-01', createdBy: 't1' }]; // Starter, teacher
const leave = (n) => [S + '/leaveRequests/t1_2021-02-0' + n, { staffUid: 't1', fromDate: '2021-02-0' + n, toDate: '2021-02-0' + n, reason: 'Family', status: 'pending' }]; // Elite, teacher
const active = (plan) => ({ plan, status: 'active' });

test('ACC014 owner writes: each plan opens only its own screens and the smaller plans\' screens', { skip }, async () => {
  const want = { light: [403, 403, 403], starter: [200, 403, 403], elite: [200, 200, 403], growth: [200, 200, 200] };
  for (const [plan, [d, m, l]] of Object.entries(want)) {
    await seed(active(plan));
    assert.equal(await set('own-a', ...diary(1)), d, plan + ' diary (Starter)');
    assert.equal(await set('own-a', ...minutes(1)), m, plan + ' minutes (Elite)');
    assert.equal(await set('own-a', ...lost(1)), l, plan + ' lost and found (Growth)');
  }
});
test('ACC014 a screen every plan has (Staff directory) stays open on Light, through the same owner rule', { skip }, async () => {
  for (const plan of ['light', 'starter', 'elite', 'growth']) {
    await seed(active(plan));
    assert.equal(await set('own-a', S + '/staffDirectory/sdaaaaaaaaaa', { name: 'Ravi', role: 'Clerk' }), 200, plan);
  }
});
test('ACC013 the plan is read like the screen: trial, unpaid, no billing and older plans such as "standard" stay open', { skip }, async () => {
  for (const [label, billing] of [['trial', { plan: 'trial', status: 'trial' }], ['unpaid', { status: 'pending' }], ['no billing record', null], ['standard (ABCD)', active('standard')], ['custom plan with no plan record', active('c-gone')]]) {
    await seed(billing);
    assert.equal(await set('own-a', ...lost(2)), 200, label);
  }
});
test('ACC013 a custom plan follows its base plan', { skip }, async () => {
  await seed(active('c-small')); assert.equal(await set('own-a', ...diary(2)), 200, 'based on Starter: diary'); assert.equal(await set('own-a', ...minutes(2)), 403, 'based on Starter: no Elite screen');
  await seed(active('c-big')); assert.equal(await set('own-a', ...lost(3)), 200, 'based on Growth');
});
test('ACC014 teacher writes follow the plan too', { skip }, async () => {
  await seed(active('light')); assert.equal(await set('t1', ...material(1)), 403, 'Light: no study materials');
  await seed(active('starter')); assert.equal(await set('t1', ...material(2)), 200, 'Starter: study materials'); assert.equal(await set('t1', ...leave(1)), 403, 'Starter: no leave requests');
  await seed(active('elite')); assert.equal(await set('t1', ...leave(2)), 200, 'Elite: leave requests');
});
test('ACC015 Light, or a custom plan based on Light, has no family login; other plans do', { skip }, async () => {
  await seed(active('light')); assert.equal(await get('fam1', S + '/notices/n1aaaaaaaaaa'), 403, 'Light');
  await seed(active('c-tiny')); assert.equal(await get('fam1', S + '/notices/n1aaaaaaaaaa'), 403, 'custom plan based on Light');
  await seed(active('starter')); assert.equal(await get('fam1', S + '/notices/n1aaaaaaaaaa'), 200, 'Starter');
  await seed({ plan: 'trial', status: 'trial' }); assert.equal(await get('fam1', S + '/notices/n1aaaaaaaaaa'), 200, 'trial');
});
test('ACC017 a downgrade locks new writes at once, with the same sign-in, and keeps the records', { skip }, async () => {
  await seed(active('growth'));
  assert.equal(await set('own-a', ...lost(4)), 200, 'on Growth');
  assert.equal(await set(ADMIN, S + '/billing/main', active('starter')), 200, 'plan goes down to Starter');
  assert.equal(await set('own-a', ...lost(5)), 403, 'new record refused');
  assert.equal(await get('own-a', lost(4)[0]), 200, 'the old record is still there and readable');
  assert.equal(await set(ADMIN, S + '/billing/main', active('growth')), 200, 'upgrade again');
  assert.equal(await set('own-a', ...lost(5)), 200, 'open again');
});
test('ACC014 a strict screen never opens by naming another collection: a billing record cannot be written by the owner', { skip }, async () => {
  await seed(active('growth'));
  assert.equal(await set('own-a', S + '/billing/main', active('growth')), 403);
});
