// Firestore rules tests for gap-fix batch 3: push quiet hours and general approval rules. Synthetic records only.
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

const rule = { name: 'Big purchases', over: 50000, kind: 'purchaseOrder', active: true };
const order = { vendor: 'Sharma Books', item: 'Notebooks', quantity: 100, rate: 600, date: '2026-12-01', status: 'draft' };

test('150: quiet hours are set by the owner only, with real HH:MM times that differ', async () => {
  const q = { on: true, start: '21:00', end: '07:00' };
  await allowed(set('owner-a', P('settings', 'pushQuiet'), q), 'owner saves');
  await allowed(get('owner-a', P('settings', 'pushQuiet')), 'owner reads');
  await denied(get('par', P('settings', 'pushQuiet')), 'parent reads');
  await denied(set('t1', P('settings', 'pushQuiet'), q), 'teacher writes');
  await denied(set('owner-a', P('settings', 'pushQuiet'), { ...q, start: '25:00' }), 'bad hour');
  await denied(set('owner-a', P('settings', 'pushQuiet'), { ...q, end: '7am' }), 'bad text');
  await denied(set('owner-a', P('settings', 'pushQuiet'), { ...q, end: '21:00' }), 'same start and end');
  await denied(set('owner-a', P('settings', 'pushQuiet'), { ...q, on: 'yes' }), 'on must be true or false');
  await denied(set('owner-a', P('settings', 'pushQuiet'), { ...q, extra: 'x' }), 'extra field');
  await denied(set('owner-a', P('settings', 'pushQuiet'), { on: true, start: '21:00' }), 'missing end');
});

test('156: an approval rule can be for expenses or purchase orders, can be switched off, and nothing else', async () => {
  await allowed(set('owner-a', P('workflowRules', 'WR-1'), rule), 'purchase order rule');
  await allowed(set('owner-a', P('workflowRules', 'WR-2'), { name: 'Old style', over: 10000, kind: 'expense' }), 'old rule without active still valid');
  await allowed(set('owner-a', P('workflowRules', 'WR-1'), { ...rule, active: false, note: 'Paused for term break' }), 'switch off with a note');
  await denied(set('owner-a', P('workflowRules', 'WR-3'), { ...rule, kind: 'salary' }), 'unknown kind');
  await denied(set('owner-a', P('workflowRules', 'WR-4'), { ...rule, active: 'yes' }), 'active must be true or false');
  await denied(set('owner-a', P('workflowRules', 'WR-5'), { ...rule, over: 0 }), 'zero amount');
  await denied(set('owner-a', P('workflowRules', 'WR-6'), { ...rule, extra: 1 }), 'extra field');
  await denied(set('t1', P('workflowRules', 'WR-7'), rule), 'teacher writes a rule');
});

test('156: a purchase order can wait for approval', async () => {
  await allowed(set('owner-a', P('purchaseOrders', 'PO-1'), order), 'draft');
  await allowed(set('owner-a', P('purchaseOrders', 'PO-1'), { ...order, status: 'awaiting' }), 'send for approval');
  await allowed(set('owner-a', P('purchaseOrders', 'PO-1'), { ...order, status: 'ordered' }), 'approve and order');
  await denied(set('owner-a', P('purchaseOrders', 'PO-2'), { ...order, status: 'maybe' }), 'unknown status');
});
