// Firestore rules tests for gap-fix batch 7: live classes. Synthetic records only.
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
const projectPath = `projects/${project}/databases/(default)/documents`;
const livePath = (id, school = A) => `${school}/liveClasses/${id}`;

const writeWithTime = async (who, path, data) => {
  const response = await fetch(`http://${host}/v1/${projectPath}:commit`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ writes: [{ update: { name: `${projectPath}/${path}`, fields: fields(data) }, updateTransforms: [{ fieldPath: 'at', setToServerValue: 'REQUEST_TIME' }] }] }),
  });
  await response.arrayBuffer();
  return response.status;
};
// Changes only the named fields, the way updateDoc does.
const patchFields = async (who, path, data) => {
  const response = await fetch(`http://${host}/v1/${projectPath}:commit`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ writes: [{ update: { name: `${projectPath}/${path}`, fields: fields(data) }, updateMask: { fieldPaths: Object.keys(data) } }] }),
  });
  await response.arrayBuffer();
  return response.status;
};
const JITSI = 'https://meet.jit.si/aziz-abcdschool-k3j9x0a1b2c3';
const live = (extra = {}, by = 't1') => ({ title: 'Maths revision', classId: 'c1', date: '2027-01-12', start: '10:00', minutes: 40, link: JITSI, createdBy: by, ...extra });

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  const seed = [
    [`${A}/members/owner-a`, { role: 'owner', active: true }],
    [`${A}/members/t1`, { role: 'teacher', active: true }],
    [`${A}/members/t2`, { role: 'teacher', active: true }],
    [`${A}/members/parent-1`, { role: 'parent', active: true }],
    [`${A}/members/parent-2`, { role: 'parent', active: true }],
    [`${B}/members/owner-b`, { role: 'owner', active: true }],
    [`${A}/classes/c1`, { name: 'Class 1' }],
    [`${A}/classes/c2`, { name: 'Class 2' }],
    [`${A}/settings/academic`, { activeYearId: 'y1' }],
    [`${A}/teacherAssignments/t1`, { classId: 'c1', subjectId: 'maths' }],
    [`${A}/teacherAssignments/t2`, { classId: 'c2', subjectId: 'maths' }],
    [`${A}/familyAccess/parent-1`, { active: true, studentId: 'stu1' }],
    [`${A}/familyAccess/parent-2`, { active: true, studentId: 'stu2' }],
    [`${A}/enrollments/y1_stu1`, { classId: 'c1', studentId: 'stu1', yearId: 'y1' }],
    [`${A}/enrollments/y1_stu2`, { classId: 'c2', studentId: 'stu2', yearId: 'y1' }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

test('138: the teacher of the class and the owner can schedule a live class', async () => {
  await allowed(writeWithTime('t1', livePath('L1'), live()), 'class teacher');
  await allowed(writeWithTime('owner-a', livePath('L2'), live({}, 'owner-a')), 'owner');
  await allowed(writeWithTime('t1', livePath('L3'), live({ link: 'https://us02web.zoom.us/j/123456789' })), 'zoom link');
  await allowed(writeWithTime('t1', livePath('L4'), live({ link: 'https://meet.google.com/abc-defg-hij' })), 'google meet link');
});

test('138: nobody else can schedule one, and the record must be well formed', async () => {
  await denied(writeWithTime('t2', livePath('L1'), live({}, 't2')), 'teacher of another class');
  await denied(writeWithTime('parent-1', livePath('L1'), live({}, 'parent-1')), 'parent');
  await denied(writeWithTime('owner-b', livePath('L1'), live({}, 'owner-b')), 'owner of another school');
  await denied(writeWithTime('t1', livePath('L1'), live({}, 'owner-a')), 'made in someone else\'s name');
  await denied(writeWithTime('t1', livePath('L1'), live({ classId: 'nope' })), 'class that does not exist');
  await denied(writeWithTime('t1', livePath('L1'), live({ link: 'http://meet.jit.si/room1' })), 'not https');
  await denied(writeWithTime('t1', livePath('L1'), live({ link: 'https://evil.example.com/meet' })), 'unknown host');
  await denied(writeWithTime('t1', livePath('L1'), live({ link: 'https://meet.jit.si.evil.example.com/x' })), 'look-alike host');
  await denied(writeWithTime('t1', livePath('L1'), live({ minutes: 5 })), 'too short');
  await denied(writeWithTime('t1', livePath('L1'), live({ minutes: 500 })), 'too long');
  await denied(writeWithTime('t1', livePath('L1'), live({ start: '25:00' })), 'bad time');
  await denied(writeWithTime('t1', livePath('L1'), live({ date: 'tomorrow' })), 'bad date');
  await denied(writeWithTime('t1', livePath('L1'), live({ title: '' })), 'no title');
  await denied(writeWithTime('t1', livePath('L1'), live({ extra: 'x' })), 'extra field');
  await denied(writeWithTime('t1', livePath('L1'), live({ recording: 'http://example.com/rec' })), 'recording not https');
});

test('138: the class, its families and the school can read; other classes and schools cannot', async () => {
  await allowed(set(ADMIN, livePath('L1'), { ...live(), at: '2026-12-01T00:00:00Z' }), 'seed');
  await allowed(get('t1', livePath('L1')), 'class teacher');
  await allowed(get('owner-a', livePath('L1')), 'owner');
  await allowed(get('parent-1', livePath('L1')), 'parent of a child in the class');
  await denied(get('parent-2', livePath('L1')), 'parent of a child in another class');
  await denied(get('t2', livePath('L1')), 'teacher of another class');
  await denied(get('owner-b', livePath('L1')), 'another school');
  await denied(get(null, livePath('L1')), 'signed out');
  await allowed(query('t1', A, 'liveClasses', [['classId', 'c1']]), 'teacher lists their class');
  await allowed(query('parent-1', A, 'liveClasses', [['classId', 'c1']]), 'parent lists the class');
  await denied(query('parent-2', A, 'liveClasses', [['classId', 'c1']]), 'parent lists another class');
});

test('138: the recording link can be added by its maker or the owner, and nothing else changes', async () => {
  await writeWithTime('t1', livePath('L1'), live());
  await allowed(patchFields('t1', livePath('L1'), { recording: 'https://youtu.be/abc123' }), 'maker adds the recording');
  await allowed(patchFields('owner-a', livePath('L1'), { recording: 'https://youtu.be/abc456' }), 'owner changes it');
  await denied(patchFields('t1', livePath('L1'), { recording: 'http://example.com/x' }), 'recording not https');
  await denied(patchFields('t1', livePath('L1'), { minutes: 90 }), 'other fields are locked');
  await denied(patchFields('t1', livePath('L1'), { link: 'https://meet.jit.si/other' }), 'the join link is locked');
  await denied(patchFields('t2', livePath('L1'), { recording: 'https://youtu.be/abc789' }), 'another teacher');
  await denied(patchFields('parent-1', livePath('L1'), { recording: 'https://youtu.be/abc789' }), 'parent');
});

test('138: the maker or the owner can delete, nobody else', async () => {
  await writeWithTime('t1', livePath('L1'), live());
  await denied(remove('t2', livePath('L1')), 'another teacher');
  await denied(remove('parent-1', livePath('L1')), 'parent');
  await allowed(remove('t1', livePath('L1')), 'maker');
  await writeWithTime('t1', livePath('L2'), live());
  await allowed(remove('owner-a', livePath('L2')), 'owner');
});
