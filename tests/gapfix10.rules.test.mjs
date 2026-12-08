// Firestore rules tests for gap-fix batch 10: correction reasons, message screening and risk reviews. Synthetic records only.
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
const today = new Date().toISOString().slice(0, 10);

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  const seed = [
    [`${A}/members/owner-a`, { role: 'owner', active: true }],
    [`${A}/members/t1`, { role: 'teacher', active: true }],
    [`${A}/members/parent-1`, { role: 'parent', active: true }],
    [`${A}/familyAccess/parent-1`, { active: true, studentId: 'stu1' }],
    [`${A}/students/stu1`, { name: 'Test Student', admissionNo: 'A1', status: 'active' }],
    [`${A}/academicYears/y1`, { label: '2026', status: 'active', startDate: '2020-01-01', endDate: '2099-12-31' }],
    [`${A}/classes/c1`, { name: 'Class 1' }],
    [`${A}/classTeachers/c1`, { teacherUid: 't1' }],
    [`${A}/enrollments/y1_stu1`, { yearId: 'y1', studentId: 'stu1', classId: 'c1', sectionId: 's1', rollNo: 1 }],
    [`${A}/attendance/${today}_c1_stu1`, { yearId: 'y1', classId: 'c1', studentId: 'stu1', date: today, status: 'present', markedBy: 't1' }],
    [`${A}/staffAttendance/${today}_t1`, { staffUid: 't1', date: today, status: 'present', markedBy: 'owner-a' }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

const student = (extra) => ({ yearId: 'y1', classId: 'c1', studentId: 'stu1', date: today, markedBy: 't1', ...extra });
const staff = (extra) => ({ staffUid: 't1', date: today, markedBy: 'owner-a', ...extra });

test('037: changing a saved student mark needs a reason of at least 3 characters', async () => {
  const path = `${A}/attendance/${today}_c1_stu1`;
  await denied(set('t1', path, student({ status: 'absent' })), 'status changed, no reason');
  await denied(set('t1', path, student({ status: 'absent', reason: 'ab' })), 'reason too short');
  await allowed(set('t1', path, student({ status: 'absent', reason: 'Was ill, parent called' })), 'status changed with a reason');
  await allowed(set('t1', path, student({ status: 'absent' })), 'saving the same status again needs no reason');
});

test('037: changing a saved staff mark needs a reason, and only the owner can do it', async () => {
  const path = `${A}/staffAttendance/${today}_t1`;
  await denied(set('owner-a', path, staff({ status: 'absent' })), 'status changed, no reason');
  await denied(set('owner-a', path, staff({ status: 'absent', reason: 'x' })), 'reason too short');
  await denied(set('t1', path, staff({ status: 'absent', reason: 'Self correction' })), 'a teacher cannot correct their own mark');
  await allowed(set('owner-a', path, staff({ status: 'absent', reason: 'Machine was down' })), 'status changed with a reason');
  await allowed(set('owner-a', path, staff({ status: 'absent' })), 'same status again');
  await denied(set('owner-a', path, staff({ status: 'late', reason: 'y'.repeat(121) })), 'reason too long');
  await denied(set('owner-a', path, staff({ status: 'late', reason: 'Late bus', extra: 'x' })), 'unknown field');
});

test('037: a new staff mark needs no reason', async () => {
  await allowed(set('owner-a', `${A}/staffAttendance/2026-01-05_t1`, staff({ date: '2026-01-05', status: 'present' })), 'new mark');
});

const msg = (extra) => ({ studentId: 'stu1', subject: 'Question', body: 'Hello teacher', createdAt: today, createdBy: 'parent-1', ...extra });

test('060: a family can send a message, and the app may mark it flagged with an Auto note', async () => {
  await allowed(set('parent-1', `${A}/messages/MS-1`, msg({})), 'plain message');
  await allowed(set('parent-1', `${A}/messages/MS-2`, msg({ mod: 'flagged', modNote: 'Auto: rude words' })), 'auto flagged');
});

test('060: a family cannot hide its own message, add a reply or invent a moderation note', async () => {
  await denied(set('parent-1', `${A}/messages/MS-3`, msg({ mod: 'hidden', modNote: 'Auto: x' })), 'hidden');
  await denied(set('parent-1', `${A}/messages/MS-4`, msg({ mod: 'flagged', modNote: 'looks fine' })), 'flag without the Auto marker');
  await denied(set('parent-1', `${A}/messages/MS-5`, msg({ mod: 'flagged' })), 'flag without a note');
  await denied(set('parent-1', `${A}/messages/MS-6`, msg({ modNote: 'Auto: x' })), 'note without a flag');
  await denied(set('parent-1', `${A}/messages/MS-7`, msg({ reply: 'Thanks', repliedAt: today })), 'reply');
});

test('060: only the owner moderates and replies', async () => {
  await set(ADMIN, `${A}/messages/MS-8`, msg({}));
  await allowed(set('owner-a', `${A}/messages/MS-8`, msg({ mod: 'hidden', modNote: 'Rude' })), 'owner hides');
  await allowed(set('owner-a', `${A}/messages/MS-8`, msg({})), 'owner restores');
  await denied(set('t1', `${A}/messages/MS-8`, msg({ mod: 'hidden' })), 'teacher hides');
  await denied(set('parent-1', `${A}/messages/MS-8`, msg({ mod: 'hidden' })), 'parent hides');
});

const review = (extra) => ({ status: 'following', note: 'Spoke to the parents', reviewedOn: today, followUp: '2027-01-01', by: 'owner-a', ...extra });

test('153: only the owner saves and reads risk reviews', async () => {
  await allowed(set('owner-a', `${A}/riskReviews/stu1`, review({})), 'owner saves');
  await allowed(get('owner-a', `${A}/riskReviews/stu1`), 'owner reads');
  await denied(set('t1', `${A}/riskReviews/stu1`, review({})), 'teacher saves');
  await denied(get('t1', `${A}/riskReviews/stu1`), 'teacher reads');
  await denied(get('parent-1', `${A}/riskReviews/stu1`), 'parent reads');
  await denied(get(null, `${A}/riskReviews/stu1`), 'signed out');
});

test('153: a review has to be shaped right', async () => {
  const path = `${A}/riskReviews/stu1`;
  await allowed(set('owner-a', path, (({ followUp, ...rest }) => rest)(review({ status: 'resolved' }))), 'resolved has no follow-up date');
  await denied(set('owner-a', path, review({ status: 'resolved' })), 'resolved with a follow-up date');
  await denied(set('owner-a', path, (({ followUp, ...rest }) => rest)(review({}))), 'following without a follow-up date');
  await denied(set('owner-a', path, review({ status: 'ignored' })), 'unknown status');
  await denied(set('owner-a', path, review({ note: '' })), 'empty note');
  await denied(set('owner-a', path, review({ note: 'n'.repeat(301) })), 'long note');
  await denied(set('owner-a', path, review({ reviewedOn: 'yesterday' })), 'bad date');
  await denied(set('owner-a', path, review({ extra: 'x' })), 'extra field');
});
