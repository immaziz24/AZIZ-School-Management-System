// Firestore rules tests for gap-fix batch 13: hostel visitors and incidents, notification delivery log, storage ledger. Synthetic records only.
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
  for (const [seedPath, data] of [[`${A}/members/owner-a`, { role: 'owner', active: true }], [`${A}/members/t1`, { role: 'teacher', active: true }], [`${B}/members/owner-b`, { role: 'owner', active: true }], [`${A}/students/asha`, { name: 'Asha Rao', admissionNo: '101', status: 'active' }]]) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

const P = (collection, id) => `${A}/${collection}/${id}`;

test('144: hostel visitors are for a real student, with a valid time, and are never removed', async () => {
  const v = { studentId: 'asha', studentName: 'Asha Rao', visitor: 'R. Das', relation: 'Father', date: '2026-12-08', timeIn: '10:30' };
  await allowed(set('owner-a', P('hostelVisitors', 'HV-1'), v), 'owner records a visit');
  await allowed(set('owner-a', P('hostelVisitors', 'HV-1'), { ...v, timeOut: '11:15' }), 'owner marks the visitor left');
  await allowed(get('owner-a', P('hostelVisitors', 'HV-1')), 'owner reads');
  await denied(set('owner-a', P('hostelVisitors', 'HV-2'), { ...v, studentId: 'nobody' }), 'unknown student');
  await denied(set('owner-a', P('hostelVisitors', 'HV-3'), { ...v, timeIn: '25:00' }), 'bad time');
  await denied(set('owner-a', P('hostelVisitors', 'HV-4'), { ...v, timeOut: 'soon' }), 'bad time out');
  await denied(set('owner-a', P('hostelVisitors', 'HV-5'), { ...v, extra: 'x' }), 'extra field');
  await denied(set('owner-a', P('hostelVisitors', 'HV-6'), { studentId: 'asha', studentName: 'Asha Rao', date: '2026-12-08', timeIn: '10:30' }), 'no visitor name');
  await denied(set('t1', P('hostelVisitors', 'HV-7'), v), 'teacher records');
  await denied(set('owner-b', P('hostelVisitors', 'HV-8'), v), 'owner of another school');
  await denied(remove('owner-a', P('hostelVisitors', 'HV-1')), 'a visit record cannot be removed');
});

test('144: hostel incidents have a kind and a status, and are never removed', async () => {
  const i = { studentId: 'asha', studentName: 'Asha Rao', date: '2026-12-08', kind: 'health', detail: 'Fever at night', status: 'open' };
  await allowed(set('owner-a', P('hostelIncidents', 'HI-1'), i), 'owner records');
  await allowed(set('owner-a', P('hostelIncidents', 'HI-1'), { ...i, status: 'resolved', resolvedOn: '2026-12-09', action: 'Doctor called' }), 'owner resolves');
  await denied(set('owner-a', P('hostelIncidents', 'HI-2'), { ...i, kind: 'fight' }), 'unknown kind');
  await denied(set('owner-a', P('hostelIncidents', 'HI-3'), { ...i, status: 'closed' }), 'unknown status');
  await denied(set('owner-a', P('hostelIncidents', 'HI-4'), { ...i, studentId: 'nobody' }), 'unknown student');
  await denied(set('owner-a', P('hostelIncidents', 'HI-5'), { ...i, detail: '' }), 'no detail');
  await denied(set('t1', P('hostelIncidents', 'HI-6'), i), 'teacher records');
  await denied(remove('owner-a', P('hostelIncidents', 'HI-1')), 'an incident cannot be removed');
});

test('150 and 157: the delivery log and the storage ledger are readable by the owner and written by the server only', async () => {
  await allowed(set(ADMIN, P('pushLog', 'N-1'), { title: 'Holiday', state: 'sent', sent: 3, atMs: 1, day: '2026-12-08' }), 'server writes the delivery log');
  await allowed(set(ADMIN, P('storageLedger', 'ADD-1-grant'), { kind: 'grant', mb: 1024, before: 2048, after: 3072, day: '2026-12-08', atMs: 1 }), 'server writes the ledger');
  for (const name of ['pushLog/N-1', 'storageLedger/ADD-1-grant']) {
    await allowed(get('owner-a', `${A}/${name}`), 'owner reads ' + name);
    await denied(get('t1', `${A}/${name}`), 'teacher reads ' + name);
    await denied(get('owner-b', `${A}/${name}`), 'other school reads ' + name);
    await denied(get(null, `${A}/${name}`), 'signed out reads ' + name);
    await denied(set('owner-a', `${A}/${name}`, { state: 'sent' }), 'owner writes ' + name);
    await denied(remove('owner-a', `${A}/${name}`), 'owner removes ' + name);
  }
});
