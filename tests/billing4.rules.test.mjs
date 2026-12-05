// Mark 2, batch B9 (SA-039): a platform administrator can no longer change a school's plan, limits or price straight from the browser; only the server does. Status and the other settings still work. Synthetic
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
const A = 'schools/abcd-school';
const base0 = { plan: 'standard', status: 'active', studentLimit: 1000, staffLimit: 100, storageMb: 5000, monthlyPrice: 4999, renewsOn: '2026-12-20', autoBilling: true, graceDays: 7 };
beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  for (const [p, data] of [['platformAdmins/padmin', { ok: true }], [`${A}/members/owner-a`, { role: 'owner', active: true }], [`${A}/billing/main`, base0]]) assert.equal(await set(ADMIN, p, data), 200, p);
});

test('SA-039: the browser can no longer change the plan, either limit, the storage limit or the price', async () => {
  await denied(set('padmin', `${A}/billing/main`, { ...base0, plan: 'premium' }), 'plan');
  await denied(set('padmin', `${A}/billing/main`, { ...base0, studentLimit: 5000 }), 'student limit');
  await denied(set('padmin', `${A}/billing/main`, { ...base0, staffLimit: 500 }), 'staff limit');
  await denied(set('padmin', `${A}/billing/main`, { ...base0, storageMb: 99999 }), 'storage limit');
  await denied(set('padmin', `${A}/billing/main`, { ...base0, monthlyPrice: 1 }), 'price');
});
test('SA-039: status, grace days, notes, the legal hold and the billing cycle can still be changed from the browser', async () => {
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, status: 'suspended' }), 'suspend');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, status: 'cancelled' }), 'archive');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, graceDays: 14 }), 'grace days');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, note: 'Called the owner' }), 'note');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, legalHold: true }), 'legal hold');
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, cycleMonths: 3 }), 'cycle');
});
test('SA-039: saving the same plan, limits and price again changes nothing and is allowed', async () => {
  await allowed(set('padmin', `${A}/billing/main`, { ...base0, status: 'suspended' }), 'same values with a new status');
});
test('SA-039: a school with no billing record can still be given one, but only the owner of nothing else can write it', async () => {
  await allowed(set('padmin', 'schools/new-school/billing/main', { plan: 'trial', status: 'trial', studentLimit: 50, staffLimit: 10 }), 'platform administrator creates');
  await denied(set('owner-a', `${A}/billing/main`, { ...base0, plan: 'premium' }), 'owner');
  await denied(set(null, `${A}/billing/main`, { ...base0, plan: 'premium' }), 'anonymous');
});
