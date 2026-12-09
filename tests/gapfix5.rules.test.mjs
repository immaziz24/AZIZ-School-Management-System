// Firestore rules tests for gap-fix batch 5: the movement note on check-in selfies. Synthetic records only.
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
const LAT = 26.7271;
const LNG = 88.3953;
const COS = Math.cos(LAT * Math.PI / 180);
const north = (metres) => LAT + metres / 111320;
const east = (metres) => LNG + metres / (111320 * COS);
const istDay = (offsetDays = 0) => new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10);
const TODAY = istDay();
const projectPath = `projects/${project}/databases/(default)/documents`;

// A write with the server time stamped into `at` (or setOn) the way the app's serverTimestamp() does.
const writeWithTime = async (who, path, data, timeField) => {
  const response = await fetch(`http://${host}/v1/${projectPath}:commit`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ writes: [{
      update: { name: `${projectPath}/${path}`, fields: fields(data) },
      ...(timeField ? { updateTransforms: [{ fieldPath: timeField, setToServerValue: 'REQUEST_TIME' }] } : {}),
    }] }),
  });
  await response.arrayBuffer();
  return response.status;
};
const place = (extra = {}) => ({ lat: LAT, lng: LNG, radiusM: 30, maxAccuracyM: 50, tzMinutes: 330, setBy: 'super', ...extra });
const saveLocation = (who, school, data, timeField = 'setOn') => writeWithTime(who, `${school}/settings/location`, data, timeField);
const checkinPath = (uid, kind, day = TODAY, school = A) => `${school}/staffCheckins/${day}_${uid}_${kind}`;
const verified = (uid, kind, where = {}, extra = {}) => ({
  staffUid: uid, date: TODAY, kind, lat: north(5), lng: LNG, accuracy: 12, status: 'verified', ...where, ...extra,
});
const send = (who, uid, kind, data, day = TODAY, school = A) => writeWithTime(who, checkinPath(uid, kind, day, school), data, 'at');

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  const seed = [
    [`${A}/members/owner-a`, { role: 'owner', active: true }],
    [`${A}/members/prin`, { role: 'principal', active: true }],
    [`${A}/members/t1`, { role: 'teacher', active: true }],
    [`${A}/members/t2`, { role: 'teacher', active: true }],
    [`${A}/members/t3`, { role: 'teacher', active: true }],
    [`${A}/members/parent-1`, { role: 'parent', active: true }],
    [`${B}/members/owner-b`, { role: 'owner', active: true }],
    [`${B}/members/t-b`, { role: 'teacher', active: true }],
    [`platformAdmins/super`, { email: 'super@example.test' }],
    [`${A}/settings/location`, { lat: LAT, lng: LNG, radiusM: 30, maxAccuracyM: 50, tzMinutes: 330, setBy: 'super', setOn: '2026-01-01T00:00:00Z' }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});


const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const selfiePath = (uid, kind) => `${A}/staffSelfies/${TODAY}_${uid}_${kind}`;
const selfie = (uid, kind, extra = {}) => ({ staffUid: uid, date: TODAY, kind, photo, ...extra });

test('131: a selfie may carry a movement score and note, and nothing else extra', async () => {
  await allowed(writeWithTime('t1', selfiePath('t1', 'in'), selfie('t1', 'in'), 'at'), 'old style selfie without the note');
  await allowed(writeWithTime('t1', selfiePath('t1', 'in'), selfie('t1', 'in', { motion: 40, liveness: 'moved' }), 'at'), 'with movement seen');
  await allowed(writeWithTime('t1', selfiePath('t1', 'out'), selfie('t1', 'out', { motion: 2, liveness: 'still' }), 'at'), 'with no movement');
  await denied(writeWithTime('t1', selfiePath('t2', 'in'), selfie('t1', 'in', { motion: 40, liveness: 'moved' }), 'at'), 'wrong document id');
  await denied(writeWithTime('t1', selfiePath('t1', 'in'), selfie('t1', 'in', { motion: 101, liveness: 'moved' }), 'at'), 'score over 100');
  await denied(writeWithTime('t1', selfiePath('t1', 'in'), selfie('t1', 'in', { motion: -1, liveness: 'moved' }), 'at'), 'negative score');
  await denied(writeWithTime('t1', selfiePath('t1', 'in'), selfie('t1', 'in', { motion: 40, liveness: 'verified' }), 'at'), 'unknown note');
  await denied(writeWithTime('t1', selfiePath('t1', 'in'), selfie('t1', 'in', { extra: 'x' }), 'at'), 'extra field');
  await denied(writeWithTime('parent-1', selfiePath('parent-1', 'in'), selfie('parent-1', 'in', { motion: 40, liveness: 'moved' }), 'at'), 'a parent cannot save one');
});
