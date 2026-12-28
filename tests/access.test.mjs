// Mark 1, batch B4 (SA-144, SA-028): staff and owner access changes. Pure rules, plus the real function code run against a small stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = src.match(/\/\/ --- account access rules begin[\s\S]*?\/\/ --- account access rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const { ACCESS_UID, staffStatusPlan, ownerChangePlan, transferPlan } = new Function(pure + '\nreturn { ACCESS_UID, staffStatusPlan, ownerChangePlan, transferPlan };')();

test('staff status plan: only revoke and restore, no change when already so, sign-out only on revoke', () => {
  assert.deepEqual(staffStatusPlan('active', 'revoked'), { ok: true, change: true, revokeSessions: true });
  assert.deepEqual(staffStatusPlan('revoked', 'active'), { ok: true, change: true, revokeSessions: false });
  assert.deepEqual(staffStatusPlan('revoked', 'revoked'), { ok: true, change: false, revokeSessions: false });
  assert.equal(staffStatusPlan('active', 'banana').ok, false); assert.equal(staffStatusPlan('weird', 'active').ok, false); assert.equal(staffStatusPlan(undefined, 'revoked').ok, false);
});
test('owner plan: the only active owner can never be switched off; others can; repeats change nothing', () => {
  const two = [{ uid: 'a', role: 'owner', active: true }, { uid: 'b', role: 'owner', active: true }, { uid: 'c', role: 'teacher', active: true }];
  assert.deepEqual(ownerChangePlan(two, 'a', false), { ok: true, change: true, revokeSessions: true });
  assert.equal(ownerChangePlan(two, 'c', false).ok, false, 'a teacher is not an owner');
  assert.equal(ownerChangePlan(two, 'zzz', false).ok, false);
  const one = [{ uid: 'a', role: 'owner', active: true }, { uid: 'b', role: 'owner', active: false }];
  assert.match(ownerChangePlan(one, 'a', false).error, /only active owner/);
  assert.deepEqual(ownerChangePlan(one, 'b', true), { ok: true, change: true, revokeSessions: false });
  assert.deepEqual(ownerChangePlan(one, 'b', false), { ok: true, change: false, revokeSessions: false });
  assert.deepEqual(ownerChangePlan(one, 'a', true), { ok: true, change: false, revokeSessions: false });
});
test('transfer plan: the owner to keep must be an active owner; everyone else active is dropped', () => {
  const m = [{ uid: 'old1', role: 'owner', active: true }, { uid: 'old2', role: 'owner', active: true }, { uid: 'new', role: 'owner', active: true }, { uid: 'gone', role: 'owner', active: false }, { uid: 't', role: 'teacher', active: true }];
  assert.deepEqual(transferPlan(m, 'new'), { ok: true, deactivate: ['old1', 'old2'] });
  assert.equal(transferPlan(m, 'gone').ok, false, 'a deactivated owner cannot be the one kept');
  assert.equal(transferPlan(m, 't').ok, false); assert.equal(transferPlan(m, 'nobody').ok, false);
  assert.deepEqual(transferPlan([{ uid: 'x', role: 'owner', active: true }], 'x'), { ok: true, deactivate: [] });
});
test('ids are checked before any query', () => {
  for (const bad of ['', 'a/b', 'short', 'x'.repeat(129), 'has space']) assert.equal(ACCESS_UID.test(bad), false, bad);
  assert.equal(ACCESS_UID.test('uid_ABC-123'), true);
});

// ---- the real callable code, run against a stand-in database that keeps its records in memory ----
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const callText = src.slice(src.indexOf('const revokeSessions = async'), src.indexOf('// Mark 1 batch B3 (SA-001'));
function world({ staff = {}, members = {}, admins = ['admin1'], failSignOut = false } = {}) {
  const store = new Map(); const signedOut = []; const audits = [];
  Object.entries(staff).forEach(([k, v]) => store.set('platformStaff/' + k, v));
  Object.entries(members).forEach(([school, list]) => list.forEach((m) => store.set('schools/' + school + '/members/' + m.uid, { role: m.role || 'owner', active: m.active })));
  const snap = (path) => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path) });
  const db = { doc: (path) => ({ path }), collection: (path) => ({ where: (k, o, v) => ({ path, k, v }) }),
    runTransaction: async (fn) => {
      const writes = [];
      const tx = { get: async (ref) => (ref.k ? { docs: [...store.keys()].filter((p) => p.startsWith(ref.path + '/') && store.get(p)[ref.k] === ref.v).map(snap) } : snap(ref.path)),
        set: (ref, v) => writes.push(['set', ref.path, v]), update: (ref, v) => writes.push(['update', ref.path, v]) };
      const out = await fn(tx);
      for (const [kind, path, v] of writes) { if (path.startsWith('platformAudit/')) audits.push(v); store.set(path, kind === 'set' ? v : { ...store.get(path), ...v }); }
      return out;
    } };
  const FieldValue = { delete: () => '__delete__' }; const Timestamp = { now: () => 'now' };
  const requirePlatformAdmin = async (request, options) => { assert.deepEqual(options, { sensitive: true }, 'every access change asks for a recent second factor'); if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (!admins.includes(request.auth.uid)) throw new HttpsError('permission-denied', 'no'); return { uid: request.auth.uid, email: request.auth.uid + '@x.test' }; };
  const getAuth = () => ({ revokeRefreshTokens: async (uid) => { if (failSignOut) throw new Error('auth down'); signedOut.push(uid); } });
  const logger = { error() {}, warn() {} };
  const exportsObj = {};
  new Function('exports', 'onCall', 'requirePlatformAdmin', 'HttpsError', 'db', 'text', 'NEW_SCHOOL_ID', 'newEventId', 'Timestamp', 'FieldValue', 'getAuth', 'logger', pure + '\n' + callText)(
    exportsObj, (o, f) => ({ run: f }), requirePlatformAdmin, HttpsError, db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), /^[a-z][a-z0-9-]{2,29}$/, (p) => p + '-' + audits.length + store.size, Timestamp, FieldValue, getAuth, logger);
  return { fn: exportsObj, store, signedOut, audits };
}
const as = (uid, data) => ({ auth: uid ? { uid } : undefined, data });
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const REASON = 'Left the company on Friday';

test('revoking staff turns them off, writes the audit entry and signs them out everywhere', async () => {
  const w = world({ staff: { staff001: { email: 's@x.test', role: 'support', status: 'active' } } });
  const r = await w.fn.adminStaffSetStatus.run(as('admin1', { staffUid: 'staff001', status: 'revoked', reason: REASON }));
  assert.deepEqual(r, { ok: true, unchanged: false, sessionsRevoked: true });
  assert.equal(w.store.get('platformStaff/staff001').status, 'revoked'); assert.equal(w.store.get('platformStaff/staff001').revokedAt, 'now');
  assert.deepEqual(w.signedOut, ['staff001']); assert.equal(w.audits.length, 1); assert.equal(w.audits[0].action, 'staff-revoke'); assert.equal(w.audits[0].actor, 'admin1'); assert.equal(w.audits[0].reason, REASON);
});
test('restoring staff does not sign anyone out; repeating a revoke changes and signs out nothing', async () => {
  const w = world({ staff: { staff001: { email: 's@x.test', status: 'revoked' } } });
  const r = await w.fn.adminStaffSetStatus.run(as('admin1', { staffUid: 'staff001', status: 'active', reason: REASON }));
  assert.equal(r.sessionsRevoked, false); assert.equal(w.store.get('platformStaff/staff001').status, 'active'); assert.equal(w.store.get('platformStaff/staff001').revokedAt, '__delete__'); assert.equal(w.signedOut.length, 0);
  const again = await w.fn.adminStaffSetStatus.run(as('admin1', { staffUid: 'staff001', status: 'active', reason: REASON }));
  assert.equal(again.unchanged, true); assert.equal(w.audits.length, 1, 'no second audit entry for no change');
});
test('if signing out fails, the revoke still stands and the answer says so honestly', async () => {
  const w = world({ staff: { staff001: { status: 'active' } }, failSignOut: true });
  const r = await w.fn.adminStaffSetStatus.run(as('admin1', { staffUid: 'staff001', status: 'revoked', reason: REASON }));
  assert.equal(r.sessionsRevoked, false); assert.equal(w.store.get('platformStaff/staff001').status, 'revoked');
});
test('staff changes need an administrator, a real reason, a valid id and an existing person', async () => {
  const w = world({ staff: { staff001: { status: 'active' } } });
  const run = (uid, data) => code(w.fn.adminStaffSetStatus.run(as(uid, data)));
  assert.equal(await run(undefined, {}), 'unauthenticated'); assert.equal(await run('stranger', { staffUid: 'staff001', status: 'revoked', reason: REASON }), 'permission-denied');
  assert.equal(await run('admin1', { staffUid: 'staff001', status: 'revoked', reason: 'short' }), 'invalid-argument');
  assert.equal(await run('admin1', { staffUid: '../x', status: 'revoked', reason: REASON }), 'invalid-argument');
  assert.equal(await run('admin1', { staffUid: 'nobody1', status: 'revoked', reason: REASON }), 'not-found');
  assert.equal(await run('admin1', { staffUid: 'staff001', status: 'delete', reason: REASON }), 'invalid-argument');
  assert.equal(w.store.get('platformStaff/staff001').status, 'active'); assert.equal(w.signedOut.length, 0); assert.equal(w.audits.length, 0);
});
test('deactivating an owner signs them out; the last active owner cannot be deactivated', async () => {
  const w = world({ members: { 'school-a': [{ uid: 'owner01', active: true }, { uid: 'owner02', active: true }] } });
  const run = (data) => w.fn.adminOwnerSetActive.run(as('admin1', { schoolId: 'school-a', reason: REASON, ...data }));
  assert.equal((await run({ ownerUid: 'owner01', active: false })).sessionsRevoked, true); assert.deepEqual(w.signedOut, ['owner01']);
  assert.equal(w.store.get('schools/school-a/members/owner01').active, false); assert.equal(w.audits[0].action, 'deactivate-owner'); assert.equal(w.audits[0].schoolId, 'school-a');
  assert.equal(await code(run({ ownerUid: 'owner02', active: false })), 'failed-precondition'); assert.equal(w.store.get('schools/school-a/members/owner02').active, true);
  assert.equal((await run({ ownerUid: 'owner01', active: true })).sessionsRevoked, false); assert.equal(w.store.get('schools/school-a/members/owner01').active, true);
  assert.equal(await code(run({ ownerUid: 'owner01', active: 'yes' })), 'invalid-argument'); assert.equal(await code(run({ ownerUid: 'owner01', active: true, schoolId: 'Bad School' })), 'invalid-argument');
});
test('owner changes in one school never touch another school', async () => {
  const w = world({ members: { 'school-a': [{ uid: 'owner01', active: true }, { uid: 'owner02', active: true }], 'school-b': [{ uid: 'owner01', active: true }] } });
  await w.fn.adminOwnerSetActive.run(as('admin1', { schoolId: 'school-a', ownerUid: 'owner01', active: false, reason: REASON }));
  assert.equal(w.store.get('schools/school-b/members/owner01').active, true);
  assert.equal(await code(w.fn.adminOwnerSetActive.run(as('admin1', { schoolId: 'school-b', ownerUid: 'owner02', active: false, reason: REASON }))), 'failed-precondition', 'owner02 is not an owner of school-b');
});
test('completing a transfer keeps one owner, deactivates and signs out the rest, with one audit entry', async () => {
  const w = world({ members: { 'school-a': [{ uid: 'old001', active: true }, { uid: 'old002', active: true }, { uid: 'new001', active: true }, { uid: 'gone01', active: false }] } });
  const r = await w.fn.adminOwnerTransferComplete.run(as('admin1', { schoolId: 'school-a', keepUid: 'new001', reason: REASON }));
  assert.deepEqual(r, { ok: true, deactivated: 2, signedOut: 2 }); assert.deepEqual(w.signedOut.sort(), ['old001', 'old002']);
  for (const [uid, want] of [['old001', false], ['old002', false], ['new001', true], ['gone01', false]]) assert.equal(w.store.get('schools/school-a/members/' + uid).active, want, uid);
  assert.equal(w.audits.length, 1); assert.equal(w.audits[0].action, 'complete-ownership-transfer');
  assert.equal(await code(w.fn.adminOwnerTransferComplete.run(as('admin1', { schoolId: 'school-a', keepUid: 'gone01', reason: REASON }))), 'failed-precondition');
  assert.equal((await w.fn.adminOwnerTransferComplete.run(as('admin1', { schoolId: 'school-a', keepUid: 'new001', reason: REASON }))).deactivated, 0, 'repeat does nothing');
});
test('the three functions and the screens: second factor asked, sign-out after the commit, screens call the server', () => {
  const i = src.indexOf('exports.adminStaffSetStatus'); const body = src.slice(i, src.indexOf('// Mark 1 batch B3 (SA-001'));
  assert.equal((body.match(/requirePlatformAdmin\(request, \{ sensitive: true \}\)/g) || []).length, 3);
  assert.ok(body.indexOf('runTransaction') < body.indexOf('await revokeSessions(staffUid)'));
  const adm = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8').replace(/\r/g, '');
  assert.match(readFileSync(new URL('../public/staff-access-admin.mjs', import.meta.url), 'utf8'), /action: 'set-status', staffUid: m\.uid, status: 'suspended'/); // SA-M04: staff status now goes through adminStaffAccess (founder, recent sign-in, sign-out after the commit) assert.match(adm, /serverCall\('adminOwnerSetActive'/); assert.match(adm, /serverCall\('adminOwnerTransferComplete'/);
  assert.doesNotMatch(adm, /audit\(batch, status === 'revoked' \? 'staff-revoke'/); assert.doesNotMatch(adm, /'deactivate-owner', school\.id, v\.reason/);
});
