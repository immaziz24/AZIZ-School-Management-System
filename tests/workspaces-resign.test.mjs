// Batch 21l: teaching places live in My account > Workspaces (with Resign), invitations show in Notifications, and the tuition and coaching dashboards have a Switch button.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const as = require('../functions/account-security.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('WR-01: the Account menu sends "My teaching places" to Workspaces, not the teacher registration page', () => {
  const m = rd('public/account-menu.mjs');
  assert.match(m, /item\('My teaching places \(join or resign\)', go\('workspaces'\)\)/);
  assert.doesNotMatch(m, /location\.href = '\/teacher'/);
});
test('WR-02: Workspaces shows Resign, Withdraw resignation and the places count; Notifications lists invitations', () => {
  const a = rd('public/account.mjs');
  assert.match(a, /function resignBits\(x, m\)/); assert.match(a, /plain\('teacherSeparationRequest'\)/); assert.match(a, /plain\('teacherSeparationWithdraw'\)/);
  assert.match(a, /'Your teaching places'/); assert.match(a, /'Invitations · ' \+ inv\.length/); assert.match(a, /acceptTeacher\(i, vm\)/);
});
test('WR-03: tuition and coaching dashboards show Switch, not a second Account panel', () => {
  const g = rd('public/session-guard.mjs');
  assert.match(g, /btn\.textContent = '⇄ Switch'/); assert.match(g, /if \(SWITCH\) return fillSwitch\(\)/); assert.match(g, /'accountSecurity'\)\(\{ action: 'workspaces' \}\)/);
  assert.match(g, /go\('Passkeys'/, 'the admin details still keep Passkeys');
});
test('WR-04: a coaching centre joined as a teacher is listed as a workspace', () => {
  const c = rd('functions/account-centre.js');
  assert.match(c, /x\.scope === 'institution' && TENANT_RE\.test/); assert.match(c, /via: 'aziz-id', url: '\/coaching'/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('WR-05 on the emulator: a teaching place carries Resign data, an open resignation and the places count', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const now = Date.parse('2026-12-25T05:00:00Z'); const C = 'ins-0123456789abcdef0123'; const D = 'ins-aaaaaaaaaaaaaaaaaaaa';
  const ws = [{ key: 'tuition:ins-1', kind: 'tuition', id: 'ins-1', name: 'My tuition', role: 'owner', url: '/tuition' },
    { key: 'coaching:' + C, kind: 'coaching', id: C, name: 'Aziz Coaching', role: 'teacher', roleName: 'Teacher', via: 'aziz-id', url: '/coaching' },
    { key: 'coaching:' + D, kind: 'coaching', id: D, name: 'Second', role: 'teacher', roleName: 'Teacher', via: 'aziz-id', url: '/coaching' }];
  const api = as.makeAccountSecurity({ db, getAuth: () => ({ getUser: async () => ({ uid: 't1', email: 't@x.in' }) }), HttpsError, Timestamp, sendEmail: async () => ({}), record: async () => {}, gate: null,
    workspacesOf: async () => ws, requireRecentSignIn: () => {}, revokeAll: async () => ({}), clock: () => now });
  await db.doc('identityMemberships/t1_' + C).set({ uid: 't1', scope: 'institution', scopeId: C, scopeName: 'Aziz Coaching', type: 'coaching', role: 'teacher', status: 'active', active: true });
  await db.doc('identityMemberships/t1_' + D).set({ uid: 't1', scope: 'institution', scopeId: D, scopeName: 'Second', type: 'coaching', role: 'teacher', status: 'notice', active: true, noticeEndsMs: now + 86400000 * 5 });
  await db.doc('teacherSeparations/TSabcd1').set({ uid: 't1', scopeId: C, status: 'requested', lastDay: '2027-01-20' });
  const w = await api.handle({ auth: { uid: 't1', token: {} }, data: { action: 'workspaces' } });
  const own = w.workspaces.find((x) => x.key === 'tuition:ins-1'); assert.equal(own.teach, null, 'your own tuition has no Resign');
  const c = w.workspaces.find((x) => x.key === 'coaching:' + C); assert.equal(c.teach.scopeId, C); assert.equal(c.teach.pending.id, 'TSabcd1'); assert.equal(c.canLeave, false, 'a teaching place is resigned, not left');
  const d = w.workspaces.find((x) => x.key === 'coaching:' + D); assert.equal(d.teach.state, 'notice');
  assert.deepEqual(w.places, { usage: { schoolTeaching: 0, coaching: 2 }, limits: { schoolTeaching: 1, coaching: 3 } });
});
test('WR-06: invitation and resignation ids made by the live id maker (with a dash) are accepted', () => {
  const live = (p) => p + '-' + Date.now().toString(36).toUpperCase() + 'A1B2C3'; // same shape as index.js newEventId
  const inv = /INVITE_ID = (\/.+?\/);/.exec(rd('functions/teacherinvite.js'))[1]; const emp = /const ID = (\/.+?\/);/.exec(rd('functions/employment.js'))[1];
  assert.ok(eval(inv).test(live('TI')), 'invitation id'); assert.ok(eval(emp).test(live('TS')), 'resignation id'); assert.ok(eval(emp).test(live('SD')), 'dispute id');
  assert.ok(!eval(inv).test('TI-../x'), 'odd ids are still refused');
});
test('WR-07: accepting without a teacher profile asks for name and mobile in the same box and makes the profile first', () => {
  const a = rd('public/account.mjs');
  assert.match(a, /One more step: your teacher profile/); assert.match(a, /plain\('teacherRegister'\)\(\{ values: \{ fullName: pName\.value\.trim\(\), mobile: pMob\.value\.trim\(\) \} \}\)/);
  assert.match(a, /g && g\.duplicate/, 'a contact already used by another account is explained');
});
