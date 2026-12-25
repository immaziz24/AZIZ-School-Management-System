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
test('WR-03: tuition and coaching show one "Switch account" button in the header, and no bar above the page', () => {
  const g = rd('public/session-guard.mjs'); assert.match(g, /if \(\/\^\\\/\(tuition\|coaching\)\\\/\?\$\/\.test\(location\.pathname\)\) return;/); assert.doesNotMatch(g, /fillSwitch|⇄ Switch/);
  assert.match(g, /go\('Passkeys'/, 'the admin details still keep Passkeys');
  const w = rd('public/workspace-switch.mjs'); assert.match(w, /dock = ''/); assert.match(w, /class: 'ws-dock'/); assert.match(w, /'Switch account ▾'/); assert.match(w, /you are here/);
  assert.match(rd('public/institution.mjs'), /workspace-switch\.mjs\?v=ws1-3'\)\.then\(\(w\) => w\.mountWorkspaceSwitch\(\{[^}]+\}, anchor: root, dock: '\.bar-actions' \}\)\)/);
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
test('WR-07: Accept just accepts: no extra form; the server makes a basic teacher profile when there is none', () => {
  const a = rd('public/account.mjs'); assert.doesNotMatch(a, /One more step|teacherRegister/);
  const t = rd('functions/teacherinvite.js'); assert.match(t, /madeBy: 'invite-accept'/); assert.match(t, /already has a teacher profile on another AZIZ account/); assert.doesNotMatch(t, /Complete your teacher profile first/);
});
run('WR-08 on the emulator: a tuition owner with no teacher profile accepts in one press; the profile is made from the account', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const now = Date.parse('2026-12-25T05:00:00Z'); let n = 0;
  const api = require('../functions/teacherinvite.js').makeTeacherInviteApi({ db, gate: { takeRate: async () => ({ ok: true }) }, requireMember: async () => ({}), eligibility: async () => ({ ok: true, type: 'coaching' }), push: async () => {}, HttpsError, logger: { warn() {}, info() {} },
    newEventId: (p) => p + '-' + (++n).toString(36).toUpperCase() + 'ABCDEF', clock: () => now });
  const C = 'ins-0123456789abcdef0123';
  await db.doc('accountProfiles/u9').set({ fullName: 'Munna Aziz' }); await db.doc('auidRegistry/USR-1').set({ uid: 'u9', status: 'active' });
  await db.doc('teacherInvites/TI-1ABCDEF').set({ scope: 'institution', scopeId: C, scopeName: 'Aziz Coaching Centre', teacherUid: 'u9', auid: 'USR-1', role: 'teacher', employmentType: 'full-time', subjects: ['English'], classes: [], batches: [], startDate: '2027-01-01', terms: 'x', status: 'pending', createdAtMs: now, expiresAtMs: now + 86400000 });
  const req = (uid, email) => ({ auth: { uid, token: { email, email_verified: true } }, data: { inviteId: 'TI-1ABCDEF', decision: 'accept', confirmed: true } });
  const r = await api.inviteRespond(req('u9', 'Munna@x.in')); assert.equal(r.status, 'accepted');
  const p = (await db.doc('teacherProfiles/u9').get()).data(); assert.equal(p.fullName, 'Munna Aziz'); assert.equal(p.email, 'munna@x.in'); assert.equal(p.madeBy, 'invite-accept');
  assert.equal((await db.doc('identityMemberships/u9_' + C).get()).data().status, 'active');
  // an email whose teacher profile belongs to another account is refused, nothing merged
  const tr = require('../functions/teacherreg.js'); await db.doc('teacherContacts/' + tr.hashContact('email', 'other@x.in')).set({ uid: 'someone', kind: 'email' });
  await db.doc('auidRegistry/USR-2').set({ uid: 'u8', status: 'active' });
  await db.doc('teacherInvites/TI-1ABCDEF').set({ teacherUid: 'u8', auid: 'USR-2', status: 'pending' }, { merge: true });
  await assert.rejects(api.inviteRespond(req('u8', 'other@x.in')), /another AZIZ account/); assert.equal((await db.doc('teacherProfiles/u8').get()).exists, false);
});
test('WR-09: a teacher who joined by invitation gets a row in the coaching teacher list, counted once, with their own photo', () => {
  const i = rd('functions/index.js');
  assert.match(i, /async function syncLinkedTeachers\(tenantId\)/); assert.match(i, /await syncLinkedTeachers\(ctx\.tenantId\);/);
  assert.match(i, /source: 'aziz-id'/); assert.match(i, /!rowed\.has\(d\.data\(\)\.uid\)/, 'not counted twice in the limit of 10');
  assert.match(i, /linkedTeacherPhoto\(t\.data\(\)\.linkedUid\)/); assert.match(i, /photo === false\) return ''/, 'a teacher who hides their photo is respected');
});
test('WR-11: the school app and the teacher panel also have "Switch account" beside the Account button, not a bar above the page', () => {
  assert.match(rd('public/platform.mjs'), /dock: 'beside-account'/); assert.match(rd('public/teacher-ui.mjs'), /dock: 'beside-account'/);
  const w = rd('public/workspace-switch.mjs'); assert.match(w, /dock === 'beside-account'/); assert.match(w, /c\.style\.right = /, 'the clock moves left to make room');
  const sp = rd('functions/school-people.js'); assert.match(sp, /visibility\.photo === false/); assert.match(sp, /studioPhoto/, 'a school shows the tuition photo when the teacher profile has none');
});
test('WR-12: a teacher who joined with an AZIZ ID owns their details; a place adds only its own details, seen only there', () => {
  const i = rd('functions/index.js');
  assert.match(i, /if \(old\.data\(\)\.linkedUid\) \{ const place = checkPlaceDetails\(values\)/, 'the centre cannot overwrite name, email, mobile or qualifications');
  assert.match(i, /only the teacher can change their photo/, 'no photo upload or removal by the centre');
  assert.match(i, /exports\.coachingMyTeacherDetails/); assert.match(i, /await syncMyCoachingLogins\(request\.auth\.uid\)/, 'the teacher gets a login at the coaching centre they joined');
  assert.match(i, /if \(lg\.exists && lg\.data\(\)\.via !== 'aziz-id'\) return;/, 'an owner login of the same person is never touched');
  const c = rd('public/coaching-ui.mjs'); assert.match(c, /const linkedForm = \(t\) =>/); assert.match(c, /if \(t && t\.linked\) return linkedForm\(t\);/); assert.match(c, /'＋ Add a detail'/);
  const sp = rd('functions/school-people.js'); assert.match(sp, /d\.action === 'staffNotesSave'/); assert.match(sp, /\['owner', 'principal'\]\.includes\(ctx\.role\)/); assert.match(sp, /d\.action === 'myNotes'/); assert.match(sp, /teacherNotes\/' \+ request\.auth\.uid/, 'a person reads only their own');
  assert.match(rd('public/people-hub.mjs'), /'Added by this school'/); assert.match(rd('public/sign-in.mjs'), /action: 'myNotes'/);
  assert.doesNotMatch(rd('firestore.rules'), /teacherNotes/, 'the notes are server-only (no browser rule opens them)');
});
test('WR-13: the teacher photo falls back to the tuition photo again; Student 360 lists the students a teacher may open; the teacher card has no stray text', () => {
  const i = rd('functions/index.js'); assert.match(i, /if \(!\(x\.visibility && x\.visibility\.photo === false\)\) selfPhoto\[p\.id\] = true;/);
  assert.match(i, /batches: mine, photo: !!pd\.hasPhoto/);
  assert.match(rd('functions/student360.js'), /items\.length >= \(q \? 15 : 300\)/); assert.match(rd('public/student360-ui.mjs'), /S\.found === null && !S\.auto/);
  const inst = rd('public/institution.mjs'); assert.match(inst, /const hh = \(t, a, \.\.\.k\) => h\(t, a, \.\.\.k\.flat\(\)\.filter/); assert.match(inst, /'Your place at '/);
});
