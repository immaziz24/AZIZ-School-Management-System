// Firestore rules tests for gap-fix batch 6: the automatic card renewal record. Synthetic records only.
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
    [`${B}/members/owner-b`, { role: 'owner', active: true }],
    [`platformAdmins/super`, { email: 'super@example.test' }],
    [`${A}/billing/main`, { plan: 'standard', status: 'active' }],
    [`${A}/billing/autopay`, { subscriptionId: 'sub_TEST1234', status: 'active', amountInr: 1500, cycleMonths: 1 }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

test('071: the owner and the platform administrator can read the renewal record', async () => {
  await allowed(get('owner-a', `${A}/billing/autopay`), 'owner');
  await allowed(get('super', `${A}/billing/autopay`), 'platform administrator');
});

test('071: another school and signed-out visitors cannot read it', async () => {
  await denied(get('owner-b', `${A}/billing/autopay`), 'owner of another school');
  await denied(get(null, `${A}/billing/autopay`), 'signed out');
});

test('071: who can read it matches who can read the plan record', async () => {
  for (const who of ['t1', 'parent-1']) {
    assert.equal(await get(who, `${A}/billing/autopay`), await get(who, `${A}/billing/main`), who + ' gets the same answer for both');
  }
});

test('071: nobody can write the renewal record from the app, only the server', async () => {
  const forged = { subscriptionId: 'sub_FAKE9999', status: 'active', amountInr: 1, cycleMonths: 1 };
  await denied(set('owner-a', `${A}/billing/autopay`, forged), 'owner overwrites');
  await denied(set('super', `${A}/billing/autopay`, forged), 'platform administrator overwrites');
  await denied(set('t1', `${A}/billing/autopay`, forged), 'teacher overwrites');
  await denied(set('owner-a', `${A}/billing/autopay2`, forged), 'another doc under billing');
  await denied(remove('owner-a', `${A}/billing/autopay`), 'owner deletes');
  await denied(remove('super', `${A}/billing/autopay`), 'platform administrator deletes');
});

test('071: the plan record still works as before', async () => {
  await allowed(get('owner-a', `${A}/billing/main`), 'owner reads the plan');
  await denied(set('owner-a', `${A}/billing/main`, { plan: 'standard', status: 'active', monthlyPrice: 1 }), 'owner cannot edit the plan');
});
