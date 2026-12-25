// AZIZ Account Centre, Mark 02 (ACC033-ACC067): security, devices and sessions, workspaces and roles.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const as = require('../functions/account-security.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC045: the checklist is built from real settings only', () => {
  const c = as.securityChecklist({ emailVerified: true, mfa: 1, passkeys: 0, recoveryVerified: false, unknownDevices: 0 });
  assert.deepEqual(c.map((x) => [x.key, x.done]), [['email', true], ['mfa', true], ['passkey', false], ['recovery', false], ['devices', true]]);
  assert.doesNotMatch(rd('functions/account-security.js'), /score\s*[:=]\s*\d/, 'no invented score');
});
test('ACC065: leaving has safeguards', () => {
  assert.equal(as.leaveRule({ kind: 'school', role: 'owner' }, 0).ok, false); assert.equal(as.leaveRule({ kind: 'school', role: 'owner' }, 1).ok, true);
  assert.equal(as.leaveRule({ kind: 'school', role: 'teacher', via: 'aziz-id' }, 0).via, 'identity'); assert.equal(as.leaveRule({ kind: 'school', role: 'teacher' }, 0).via, 'member');
  assert.equal(as.leaveRule({ kind: 'family', relation: 'student' }, 0).ok, false); assert.equal(as.leaveRule({ kind: 'tuition', role: 'owner' }, 0).ok, false); assert.equal(as.leaveRule({ kind: 'admin' }, 0).ok, false); assert.equal(as.leaveRule(null, 0).ok, false);
});
test('wiring: function, event kinds, second sign-in step on every sign-in page, account page sections', () => {
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.accountSecurity = onCall/); assert.match(idx, /accountSecurityApi\.newDeviceAlert/);
  for (const k of ['password-changed', 'mfa-added', 'provider-linked', 'recovery-email-set', 'account-recovery', 'new-device-alert']) assert.match(rd('functions/authaudit.js'), new RegExp("'" + k + "'"));
  for (const f of ['public/institution.mjs', 'public/teacher-ui.mjs']) assert.match(rd(f), /mfa-step\.mjs\?v=mf-1/, f);
  assert.match(rd('.htaccess'), /\|mfa-step\\\.mjs\|/);
  const page = rd('public/account.mjs'); for (const fn of ['updatePassword', 'validatePassword', 'sendPasswordResetEmail', 'TotpMultiFactorGenerator.generateSecret', 'unenroll', 'linkWithPopup', 'authPasskeyRemove', 'authSignOutEverywhere', 'authSessionRevoke', 'teacherInviteRespond', "action: 'leave'"]) assert.ok(page.includes(fn), fn);
  assert.match(page, /BUILT = new Set\(\['profile', 'general', 'personalization', 'security', 'devices', 'workspaces'\]\)/);
  const menu = rd('public/account-menu.mjs'); assert.match(menu, /'acct-nm' \}, 'Account'\)/, 'the button says Account');
  assert.match(rd('public/index.html'), /#clock\{right:286px\}/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: security changes recorded only when real, recovery email codes, self-recovery, new-device notice, workspaces and leaving', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  let now = Date.parse('2026-12-25T05:00:00Z');
  const users = { u1: { uid: 'u1', email: 'owner@x.in', emailVerified: true, providerData: [{ providerId: 'password' }], multiFactor: { enrolledFactors: [] }, tokensValidAfterTime: new Date(now - 86400000).toUTCString() },
    t1: { uid: 't1', email: 'teach@x.in', emailVerified: true, providerData: [{ providerId: 'password' }], multiFactor: { enrolledFactors: [] }, tokensValidAfterTime: '' } };
  const recorded = []; const mails = []; let revoked = '';
  const ws = { u1: [{ key: 'school:green', kind: 'school', id: 'green', name: 'Green', role: 'owner', roleName: 'School owner', url: '/app?school=green' }],
    t1: [{ key: 'school:green', kind: 'school', id: 'green', name: 'Green', role: 'teacher', roleName: 'Teacher', url: '/app?school=green' }, { key: 'tuition:ins-1', kind: 'tuition', id: 'ins-1', name: 'My tuition', role: 'owner', url: '/tuition' }] };
  const api = as.makeAccountSecurity({ db, getAuth: () => ({ getUser: async (u) => users[u] }), HttpsError, Timestamp, sendEmail: async (m) => { mails.push(m); return { ok: true }; },
    record: async (uid, kind, method) => { recorded.push([uid, kind, method]); }, gate: null, workspacesOf: async (uid) => ws[uid] || [],
    requireRecentSignIn: (r) => { if (!r.auth.token || !r.auth.token.recent) throw new HttpsError('failed-precondition', 'RECENT_LOGIN_REQUIRED: Confirm your password again to do this.'); },
    revokeAll: async (uid) => { revoked = uid; return { ok: true, devices: 2 }; }, clock: () => now });
  const call = (uid, data, recent) => api.handle({ auth: { uid, token: recent ? { recent: true } : {} }, data });
  await db.doc('authPasskeys/k1').set({ uid: 'u1', label: 'Phone' }); await db.doc('authDevices/u1_a').set({ uid: 'u1', deviceId: 'a', label: 'Chrome on Windows', first: 1, last: 2, revoked: false });
  await db.collection('authEvents').add({ uid: 'u1', kind: 'session-start', device: 'Chrome on Windows', ip: '1.2.x.x', at: now - 1000 });
  const s1 = await call('u1', { action: 'security' }); assert.equal(s1.passkeys.length, 1); assert.equal(s1.signIns.length, 1); assert.equal(s1.checklist.find((c) => c.key === 'passkey').done, true); assert.equal(s1.recoveryCodes, 'unsupported');
  // a claimed change that did not happen is not recorded; a real one is
  assert.equal((await call('u1', { action: 'confirmChange', kind: 'mfa-added' })).recorded, false);
  users.u1.multiFactor.enrolledFactors = [{ uid: 'f1', factorId: 'totp', displayName: 'Authenticator app', enrollmentTime: new Date(now).toUTCString() }];
  assert.equal((await call('u1', { action: 'confirmChange', kind: 'mfa-added' })).recorded, true);
  users.u1.tokensValidAfterTime = new Date(now - 1000).toUTCString(); assert.equal((await call('u1', { action: 'confirmChange', kind: 'password-changed' })).recorded, true);
  users.u1.providerData.push({ providerId: 'google.com' }); await call('u1', { action: 'security' }); assert.ok(recorded.some((r) => r[1] === 'provider-linked'), 'a link seen by the server is recorded');
  // recovery email: needs a fresh sign-in, a real address, the right code; wrong codes are counted
  await assert.rejects(call('u1', { action: 'recoverySend', email: 'back@y.in' }), /RECENT_LOGIN/);
  await assert.rejects(call('u1', { action: 'recoverySend', email: 'owner@x.in' }, true), /different address/);
  await call('u1', { action: 'recoverySend', email: 'Back@Y.in' }, true); const code = /(\d{6})/.exec(mails.at(-1).subject)[1]; assert.equal(mails.at(-1).to, 'back@y.in');
  await assert.rejects(call('u1', { action: 'recoveryVerify', code: code === '000000' ? '111111' : '000000' }), /not right/);
  assert.equal((await call('u1', { action: 'recoveryVerify', code })).verified, true); assert.equal((await call('u1', { action: 'security' })).recoveryEmail, 'back@y.in');
  assert.ok(!JSON.stringify((await db.doc('accountRecovery/u1').get()).data()).includes(code), 'the code itself is never stored');
  // self-recovery signs out everything and lists places to review
  const r = await call('u1', { action: 'recover' }, true); assert.equal(revoked, 'u1'); assert.equal(r.review[0].name, 'Green');
  // new device notice: not for the first device, once per 6 hours after that
  assert.equal(await api.newDeviceAlert('t1', 'Chrome'), false); await db.doc('authDevices/u1_b').set({ uid: 'u1', deviceId: 'b', label: 'Safari on iOS' });
  assert.equal(await api.newDeviceAlert('u1', 'Safari on iOS'), true); assert.equal(await api.newDeviceAlert('u1', 'Edge'), false); now += 7 * 3600000; assert.equal(await api.newDeviceAlert('u1', 'Edge'), true);
  // workspaces, invitations and leaving
  await db.doc('schools/green').set({ name: 'Green' }); await db.doc('schools/green/members/u1').set({ role: 'owner', active: true }); await db.doc('schools/green/members/t1').set({ role: 'teacher', active: true, via: 'aziz-id' });
  await db.doc('identityMemberships/t1_green').set({ uid: 't1', scope: 'school', scopeId: 'green', scopeName: 'Green', role: 'teacher', roles: ['teacher', 'coordinator'], status: 'active', active: true, startedAtMs: now - 5000 });
  await db.doc('teacherInvites/i1').set({ teacherUid: 't1', scopeName: 'Bright Coaching', scopeId: 'ins-2', role: 'teacher', status: 'pending', expiresAtMs: now + 86400000 });
  await db.doc('invites/s1').set({ schoolId: 'green', email: 'teach@x.in', role: 'principal', status: 'pending', createdBy: 'u1' });
  const w = await call('t1', { action: 'workspaces' });
  assert.deepEqual(w.workspaces[0].roles, ['teacher', 'coordinator']); assert.equal(w.pending.length, 1, 'a school invite for a school already joined is not listed twice'); assert.equal(w.pending[0].place, 'Bright Coaching'); assert.ok(w.history.some((h) => /Joined Green/.test(h.what)));
  await assert.rejects(call('u1', { action: 'leave', key: 'school:green', confirmed: true }, true), /only owner/, 'the last owner cannot leave');
  await assert.rejects(call('t1', { action: 'leave', key: 'school:someone-else', confirmed: true }, true), /not part of/, 'a typed workspace id is never trusted');
  await assert.rejects(call('t1', { action: 'leave', key: 'tuition:ins-1', confirmed: true }, true), /cannot be left/);
  await assert.rejects(call('t1', { action: 'leave', key: 'school:green' }, true), /Tick the box/);
  await assert.rejects(call('t1', { action: 'leave', key: 'school:green', confirmed: true }), /RECENT_LOGIN/);
  assert.equal((await call('t1', { action: 'leave', key: 'school:green', confirmed: true }, true)).left, true);
  assert.equal((await db.doc('identityMemberships/t1_green').get()).data().status, 'ended', 'the AZIZ-ID membership ends (the existing sync then removes the school login)');
  await assert.rejects(call('u1', { action: 'declineSchoolInvite', inviteId: 's1' }), /not for your email/);
  assert.equal((await call('t1', { action: 'declineSchoolInvite', inviteId: 's1' })).declined, true); assert.equal((await db.doc('invites/s1').get()).data().status, 'revoked');
  assert.ok((await call('t1', { action: 'workspaces' })).history.some((h) => /Left Green/.test(h.what)));
  await assert.rejects(api.handle({ data: { action: 'security' } }), /Sign in first/);
});
