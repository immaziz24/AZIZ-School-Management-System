// Mark 2, batch B8: the billing record may carry a billing cycle of 1, 3 or 12 months, so the Suspend, Activate and Archive buttons keep working for a school on a quarterly or yearly cycle. Synthetic records only.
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
const base0 = { plan: 'standard', status: 'active', monthlyPrice: 500, renewsOn: '2026-12-20', autoBilling: true, graceDays: 7 };
beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  for (const [p, data] of [['platformAdmins/padmin', { ok: true }], [`${A}/members/owner-a`, { role: 'owner', active: true }], [`${A}/billing/main`, base0]]) assert.equal(await set(ADMIN, p, data), 200, p);
});

test('SA-222: the platform administrator may save a billing cycle of 1, 3 or 12 months and nothing else', async () => {
  for (const n of [1, 3, 6, 12]) await allowed(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: n }), 'cycle ' + n);
  for (const n of [0, 2, 5, 24, -3]) await denied(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: n }), 'cycle ' + n);
  await denied(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: '3' }), 'cycle as text');
  await denied(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: 3.5 }), 'cycle as a fraction');
});
test('SA-222: a school on a quarterly cycle can still be suspended, reactivated and archived from the browser', async () => {
  await set(ADMIN, `${A}/billing/main`, { ...base0, cycleMonths: 3 });
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: 3, status: 'suspended' }), 'suspend');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: 3, status: 'active' }), 'activate');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: 3, status: 'cancelled' }), 'archive');
});
test('SA-222: the school owner cannot change the billing record, cycle included', async () => {
  await denied(set('owner-a', `${A}/billing/main`, { ...base0, cycleMonths: 12 }), 'owner');
  await denied(set(null, `${A}/billing/main`, { ...base0, cycleMonths: 12 }), 'anonymous');
});
