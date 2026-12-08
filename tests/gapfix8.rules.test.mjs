// Firestore rules tests for gap-fix batch 8: bus location and the fingerprint import settings. Synthetic records only.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenFor = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid,
    iat: now, auth_time: now, exp: now + 3600,
    firebase: { sign_in_provider: 'password', identities: {} },
  }) + '.';
};
const ADMIN = 'owner'; // Emulator-only token that bypasses rules, used for seeding.

const encode = (value) => {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (value && typeof value === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)])) } };
  if (typeof value === 'number') return { doubleValue: value };
  throw new Error('Unsupported value');
};
const fields = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
const headers = (who) => ({
  'Content-Type': 'application/json',
  ...(who ? { Authorization: 'Bearer ' + (who === ADMIN ? ADMIN : tokenFor(who)) } : {}),
});
const call = async (method, who, path, data) => {
  const response = await fetch(base + '/' + path, {
    method, headers: headers(who), ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}),
  });
  await response.arrayBuffer();
  return response.status;
};
const set = (who, path, data) => call('PATCH', who, path, data);
const get = (who, path) => call('GET', who, path);
const remove = (who, path) => call('DELETE', who, path);
const allowed = async (promise, label) => assert.equal(await promise, 200, label);
const denied = async (promise, label) => assert.equal(await promise, 403, label);

// Structured query over REST, so list rules can be tested with the filters the app uses.
const query = async (who, parent, collectionId, filters) => {
  const fieldFilter = ([field, value]) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: encode(value) } });
  const where = filters.length === 1 ? fieldFilter(filters[0])
    : { compositeFilter: { op: 'AND', filters: filters.map(fieldFilter) } };
  const response = await fetch(`${base}/${parent}:runQuery`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], where } }),
  });
  await response.arrayBuffer();
  return response.status;
};

const A = 'schools/abcd-school';
const B = 'schools/second-demo-school';

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  const seed = [
    [`${A}/members/owner-a`, { role: 'owner', active: true }],
    [`${A}/members/t1`, { role: 'teacher', active: true }],
    [`${A}/members/parent-1`, { role: 'parent', active: true }],
    [`${A}/members/parent-2`, { role: 'parent', active: true }],
    [`${A}/members/parent-3`, { role: 'parent', active: true }],
    [`${B}/members/owner-b`, { role: 'owner', active: true }],
    [`${A}/routes/r1`, { name: 'North route' }],
    [`${A}/routes/r2`, { name: 'South route' }],
    [`${A}/familyAccess/parent-1`, { active: true, studentId: 'stu1' }],
    [`${A}/familyAccess/parent-2`, { active: true, studentId: 'stu2' }],
    [`${A}/familyAccess/parent-3`, { active: true, studentId: 'stu3' }],
    [`${A}/transportRiders/stu1`, { studentId: 'stu1', routeId: 'r1' }],
    [`${A}/transportRiders/stu2`, { studentId: 'stu2', routeId: 'r2' }],
    [`${A}/busLocations/r1`, { routeId: 'r1', lat: 26.7271, lng: 88.3953, sharing: true, atMs: 1796700000000 }],
    [`${A}/busKeys/r1`, { hash: 'a'.repeat(64) }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

test('082: the owner and the family of a child on the route can read the bus position', async () => {
  await allowed(get('owner-a', `${A}/busLocations/r1`), 'owner');
  await allowed(get('parent-1', `${A}/busLocations/r1`), 'parent of a child on route r1');
});

test('082: other families, other schools and signed-out visitors cannot', async () => {
  await denied(get('parent-2', `${A}/busLocations/r1`), 'parent of a child on another route');
  await denied(get('parent-3', `${A}/busLocations/r1`), 'parent of a child who does not ride the bus');
  await denied(get('owner-b', `${A}/busLocations/r1`), 'owner of another school');
  await denied(get(null, `${A}/busLocations/r1`), 'signed out');
});

test('082: a teacher gets the same answer for the bus as for the routes', async () => {
  assert.equal(await get('t1', `${A}/busLocations/r1`), await get('t1', `${A}/routes/r1`));
});

test('082: only staff can list the positions, and nobody can write them from the app', async () => {
  await allowed(get('owner-a', `${A}/busLocations`), 'owner lists all positions');
  await denied(get('parent-1', `${A}/busLocations`), 'a parent cannot list every bus');
  const spot = { routeId: 'r1', lat: 1.5, lng: 2.5, sharing: true, atMs: 1796700000001 };
  await denied(set('owner-a', `${A}/busLocations/r1`, spot), 'owner writes');
  await denied(set('parent-1', `${A}/busLocations/r1`, spot), 'parent writes');
  await denied(set('t1', `${A}/busLocations/r1`, spot), 'teacher writes');
  await denied(remove('owner-a', `${A}/busLocations/r1`), 'owner deletes');
  await denied(remove('parent-1', `${A}/busLocations/r1`), 'parent deletes');
});

test('082: the driver link keys cannot be read or written by anyone from the app', async () => {
  await denied(get('owner-a', `${A}/busKeys/r1`), 'owner reads the key hash');
  await denied(get('parent-1', `${A}/busKeys/r1`), 'parent reads the key hash');
  await denied(set('owner-a', `${A}/busKeys/r1`, { hash: 'b'.repeat(64) }), 'owner writes a key');
  await denied(set('parent-1', `${A}/busKeys/r9`, { hash: 'b'.repeat(64) }), 'parent writes a key');
});

test('126: only the owner reads and saves the fingerprint machine numbers', async () => {
  const good = { map: { '101': 't1', '102': 'someone' }, lateAfter: '09:15' };
  await allowed(set('owner-a', `${A}/settings/biometric`, good), 'owner saves');
  await allowed(get('owner-a', `${A}/settings/biometric`), 'owner reads');
  await denied(get('t1', `${A}/settings/biometric`), 'teacher reads');
  await denied(get('parent-1', `${A}/settings/biometric`), 'parent reads');
  await denied(set('t1', `${A}/settings/biometric`, good), 'teacher saves');
  await denied(set('owner-b', `${A}/settings/biometric`, good), 'owner of another school saves');
});

test('126: the saved settings must have the right shape', async () => {
  await denied(set('owner-a', `${A}/settings/biometric`, { map: { '101': 't1' }, lateAfter: '9:15' }), 'bad time');
  await denied(set('owner-a', `${A}/settings/biometric`, { map: { '101': 't1' }, lateAfter: '25:00' }), 'impossible time');
  await denied(set('owner-a', `${A}/settings/biometric`, { map: { '101': 't1' } }), 'no late time');
  await denied(set('owner-a', `${A}/settings/biometric`, { map: 'x', lateAfter: '09:15' }), 'map is not a map');
  await denied(set('owner-a', `${A}/settings/biometric`, { map: {}, lateAfter: '09:15', extra: 'x' }), 'extra field');
  await allowed(set('owner-a', `${A}/settings/biometric`, { map: {}, lateAfter: '09:15' }), 'an empty map is fine');
});
