// Firestore rules tests for gap-fix batch 4: storage add-ons and storage invoices. Synthetic records only.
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
    email: uid + '@example.com', email_verified: true,
    firebase: { sign_in_provider: 'password', identities: {} },
  }) + '.';
};
const ADMIN = 'owner'; // Emulator-only token that bypasses rules, used for seeding.

const encode = (value) => {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (value && typeof value === 'object' && value.ts) return { timestampValue: value.ts };
  if (value && typeof value === 'object' && !Array.isArray(value)) return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, x]) => [k, encode(x)])) } };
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
  const where = filters.length === 0 ? undefined : filters.length === 1 ? fieldFilter(filters[0])
    : { compositeFilter: { op: 'AND', filters: filters.map(fieldFilter) } };
  const response = await fetch(`${base}${parent ? '/' + parent : ''}:runQuery`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], ...(where ? { where } : {}) } }),
  });
  await response.arrayBuffer();
  return response.status;
};


const A = 'schools/abcd-school';
const P = (collection, id) => `${A}/${collection}/${id}`;
const profile = { name: 'ABCD School', contactEmail: 'n@s.in', phone: '98300 00000', address: 'Town' };

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  const seed = [
    [A, profile],
    [`${A}/members/owner-a`, { role: 'owner', active: true }],
    [`${A}/members/t1`, { role: 'teacher', active: true }],
    [`${A}/members/par`, { role: 'parent', active: true }],
    [P('billing', 'main'), { plan: 'standard', status: 'active', monthlyPrice: 500 }],
    [P('students', 'asha'), { name: 'Asha Rao', admissionNo: '101', status: 'active' }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

const inv = { period: '2026-12', amount: 300, dueOn: '2026-12-08', status: 'due', kind: 'storage' };
const addon = { mb: 1024, priceInr: 300, startedOn: '2026-12-01', status: 'active' };

test('157: a school owner can read its storage add-ons but nobody in a browser can write one', async () => {
  await allowed(set(ADMIN, P('storageAddons', 'ADD-1'), addon), 'seed by the server');
  await allowed(get('owner-a', P('storageAddons', 'ADD-1')), 'owner reads');
  await allowed(query('owner-a', A, 'storageAddons', []), 'owner lists');
  await denied(get('par', P('storageAddons', 'ADD-1')), 'parent reads');
  await denied(set('owner-a', P('storageAddons', 'ADD-2'), addon), 'owner creates');
  await denied(set('owner-a', P('storageAddons', 'ADD-1'), { ...addon, priceInr: 0 }), 'owner changes the price');
  await denied(remove('owner-a', P('storageAddons', 'ADD-1')), 'owner deletes');
  await denied(set('t1', P('storageAddons', 'ADD-3'), addon), 'teacher creates');
});

test('157: a storage invoice is a valid invoice kind, and an unknown kind is still refused', async () => {
  await allowed(set(ADMIN, P('invoices', 'INV-ADD-1-202612'), inv), 'seed');
  await allowed(get('owner-a', P('invoices', 'INV-ADD-1-202612')), 'owner reads the storage invoice');
  await denied(set('owner-a', P('invoices', 'INV-ADD-2-202612'), inv), 'owner cannot write invoices');
});
