// Pricing roadmap, Phase 05 (PRC043, PRC044): the Light plan has no student or parent portal. Synthetic records only.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
// Emails for the people in these tests. Everyone but 'unverified' has a verified email address.
const EMAIL = { padmin: 'boss@example.com', newbie: 'newbie@example.com', other: 'other@example.com', unverified: 'newbie@example.com', 'staff-support': 'sam@example.com', 'staff-finance': 'fiona@example.com', 'staff-audit': 'adam@example.com', 'staff-ops': 'olga@example.com', 'staff-revoked': 'rita@example.com' };
const tokenFor = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid,
    iat: now, auth_time: now, exp: now + 3600,
    ...(EMAIL[uid] ? { email: EMAIL[uid], email_verified: uid !== 'unverified' } : {}),
    firebase: { sign_in_provider: 'password', identities: {} },
  }) + '.';
};
const ADMIN = 'owner'; // Emulator-only token that bypasses rules, used for seeding.

const encode = (value) => {
  if (value instanceof Date) return { timestampValue: value.toISOString() };
  if (value && typeof value === 'object' && !Array.isArray(value)) return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, encode(v)])) } };
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (typeof value === 'number') return { doubleValue: value };
  throw new Error('Unsupported value');
};
const fields = (data) => Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined).map(([key, value]) => [key, encode(value)]));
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
const minutes = (n) => new Date(Date.now() + n * 60000);

const S = 'schools/green-valley';
beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  for (const [path, data] of [
    ['members/owner-g', { role: 'owner', active: true }],
    ['members/parent-g', { role: 'parent', active: true }],
    ['members/pupil-g', { role: 'student', active: true }],
    ['familyAccess/parent-g', { studentId: 'a1', relation: 'parent', active: true }],
    ['familyAccess/pupil-g', { studentId: 'a1', relation: 'student', active: true }],
    ['students/a1', { admissionNo: 'A1', name: 'Test Pupil', status: 'active' }],
  ]) assert.equal(await set(ADMIN, `${S}/${path}`, data), 200, 'seed ' + path);
});
const plan = (name) => set(ADMIN, `${S}/billing/main`, { plan: name, status: 'active' });

test('Light closes the student record to parents and students, not to the owner', async () => {
  await plan('light');
  await denied(get('parent-g', `${S}/students/a1`), 'parent on Light');
  await denied(get('pupil-g', `${S}/students/a1`), 'student on Light');
  await allowed(get('owner-g', `${S}/students/a1`), 'owner on Light');
});

test('the other plans, a trial and a school with no billing record keep the portal', async () => {
  await allowed(get('parent-g', `${S}/students/a1`), 'no billing record');
  for (const name of ['trial', 'starter', 'elite', 'growth']) {
    await plan(name);
    await allowed(get('parent-g', `${S}/students/a1`), name);
  }
});

test('moving down to Light closes the portal at once, and moving up opens it again', async () => {
  await plan('starter');
  await allowed(get('pupil-g', `${S}/students/a1`), 'before');
  await plan('light');
  await denied(get('pupil-g', `${S}/students/a1`), 'after moving down');
  await plan('elite');
  await allowed(get('pupil-g', `${S}/students/a1`), 'after moving up');
});

test('the platform administrator can mark an add-on invoice with a long id as paid', async () => {
  assert.equal(await set(ADMIN, 'platformAdmins/padmin', { active: true }), 200);
  const path = `${S}/invoices/INV-ADD-ADD-S-ABCDEFGH123456-202612`;
  await allowed(set('padmin', path, { period: '2026-12', amount: 149, dueOn: '2026-12-16', status: 'paid' }), 'long id');
  await denied(set('owner-g', path, { period: '2026-12', amount: 1, dueOn: '2026-12-16', status: 'paid' }), 'owner cannot');
});
