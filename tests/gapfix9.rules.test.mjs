// Firestore rules tests for gap-fix batch 9: face check reference photos. Synthetic records only.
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
  for (const [seedPath, data] of [[`${A}/members/owner-a`, { role: 'owner', active: true }], [`${A}/members/t1`, { role: 'teacher', active: true }], [`${B}/members/owner-b`, { role: 'owner', active: true }]]) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

test('131: only the owner reads and saves the reference photo choices', async () => {
  const good = { refs: { t1: '2026-12-08_t1_in' } };
  await allowed(set('owner-a', `${A}/settings/faceRefs`, good), 'owner saves');
  await allowed(get('owner-a', `${A}/settings/faceRefs`), 'owner reads');
  await denied(get('t1', `${A}/settings/faceRefs`), 'teacher reads');
  await denied(set('t1', `${A}/settings/faceRefs`, good), 'teacher saves');
  await denied(set('owner-b', `${A}/settings/faceRefs`, good), 'owner of another school saves');
  await denied(get(null, `${A}/settings/faceRefs`), 'signed out');
});

test('131: the saved choices must have the right shape', async () => {
  await denied(set('owner-a', `${A}/settings/faceRefs`, { refs: 'x' }), 'refs is not a map');
  await denied(set('owner-a', `${A}/settings/faceRefs`, { refs: {}, extra: 'x' }), 'extra field');
  await denied(set('owner-a', `${A}/settings/faceRefs`, {}), 'no refs');
  await allowed(set('owner-a', `${A}/settings/faceRefs`, { refs: {} }), 'empty is fine');
});
