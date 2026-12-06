// Firestore rules tests for Mark 5 batch D (SA-144): staff role changes still work from the browser, but a revoke or restore does not.
// Synthetic records only.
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


// Several writes in one atomic commit. serverFields are set to the request time, like serverTimestamp() in the app.
const commit = async (who, writes) => {
  const name = (path) => `projects/${project}/databases/(default)/documents/${path}`;
  const response = await fetch(`${base.replace('/documents', '')}/documents:commit`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ writes: writes.map((w) => (w.delete
      ? { delete: name(w.path) }
      : { update: { name: name(w.path), fields: fields(w.data) },
          ...(w.serverFields?.length ? { updateTransforms: w.serverFields.map((f) => ({ fieldPath: f, setToServerValue: 'REQUEST_TIME' })) } : {}),
          ...(w.mask ? { updateMask: { fieldPaths: w.mask } } : {}) })) }),
  });
  await response.arrayBuffer();
  return response.status;
};
const W = (path, data, serverFields, mask) => ({ path, data, serverFields, mask });
const minutes = (n) => new Date(Date.now() + n * 60000);

const auditDoc = (id) => W(`platformAudit/${id}`, { actor: 'padmin', actorEmail: 'admin@example.com', action: 'staff-update', schoolId: '', reason: 'Role change' }, ['at']);
const STAFF = { email: 'helper@example.com', role: 'support', perms: { support: true, finance: false, audit: false, ops: false }, status: 'active', joinedAt: new Date('2026-11-01T00:00:00Z'), auditId: 'A-OLD0001' };

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  for (const [path, data] of [['platformAdmins/padmin', { active: true }], ['platformStaff/helper1', STAFF], ['platformStaff/gone1', { ...STAFF, email: 'gone@example.com', status: 'revoked', revokedAt: new Date('2026-11-20T00:00:00Z') }]]) assert.equal(await set(ADMIN, path, data), 200, path);
});

const change = (uid, patch) => commit('padmin', [W('platformStaff/' + uid, { ...STAFF, ...(uid === 'gone1' ? { email: 'gone@example.com', status: 'revoked', revokedAt: new Date('2026-11-20T00:00:00Z') } : {}), ...patch, auditId: 'A-CHG0001' }, ['changedAt']), auditDoc('A-CHG0001')]);

test('the super admin can still change a staff member\'s role and permissions from the browser', async () => {
  assert.equal(await change('helper1', { role: 'finance', perms: { support: false, finance: true, audit: false, ops: false } }), 200);
});
test('a direct browser write can no longer revoke a staff member', async () => {
  assert.equal(await change('helper1', { status: 'revoked', revokedAt: new Date() }), 403);
  assert.equal(await change('helper1', { status: 'revoked' }), 403);
});
test('a direct browser write can no longer restore a revoked staff member either', async () => {
  assert.equal(await change('gone1', { status: 'active' }), 403);
});
test('nobody but the super admin changes a staff record', async () => {
  assert.equal(await commit('helper1', [W('platformStaff/helper1', { ...STAFF, role: 'finance', auditId: 'A-CHG0001' }, ['changedAt']), auditDoc('A-CHG0001')]), 403);
});
