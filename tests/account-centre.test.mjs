// AZIZ Account Centre, Mark 01 (ACC001-ACC032): personal profile, general settings and personalization for every role.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ac = require('../functions/account-centre.js');
const A = require('../functions/auid.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC002/003/006: names and the contact mobile are checked; the mobile is stored with its country code', () => {
  assert.deepEqual(ac.normalMobile('91264 30090'), { value: '+919126430090' }); assert.deepEqual(ac.normalMobile('09126430090'), { value: '+919126430090' });
  assert.deepEqual(ac.normalMobile('+44 7700 900123'), { value: '+447700900123' }); assert.match(ac.normalMobile('12345').error, /valid mobile/); assert.deepEqual(ac.normalMobile(''), { value: '' });
  assert.equal(ac.cleanName('  Munna   Aziz ', 'Full name', true).value, 'Munna Aziz'); assert.equal(ac.cleanName('মুন্না আজিজ', 'Full name', true).value, 'মুন্না আজিজ');
  assert.match(ac.cleanName('', 'Full name', true).error, /required/); assert.match(ac.cleanName('M<script>', 'Full name', true).error, /letters/); assert.deepEqual(ac.cleanName('', 'Display name', false), { value: '' });
});
test('ACC008: a personal AZIZ ID type (USR) exists beside the teacher, school and coaching IDs', () => {
  assert.equal(A.TYPES.person, 'USR'); const id = A.generate('person'); assert.ok(A.isAuid(id)); assert.equal(A.typeOf(id), 'person'); assert.equal(A.typeOf('TCHQ63BMHPHM'), 'teacher');
});
test('ACC012: completion counts only the fields that apply (students need no mobile or professional line)', () => {
  const st = ac.completion({ fullName: 'A B', hasPhoto: true }, { emailVerified: true }, [{ kind: 'family', relation: 'student' }]);
  assert.deepEqual(st.items.map((x) => x.label), ['Profile photo', 'Full name', 'Display name', 'Email verified']); assert.equal(st.percent, 75);
  const t = ac.completion({ fullName: 'A B', mobile: '+91', bio: 'x', displayName: 'A', hasPhoto: true }, { emailVerified: true }, [{ kind: 'school', role: 'teacher' }]); assert.equal(t.percent, 100); assert.equal(t.items.length, 6);
});
test('ACC001: only real pictures under 2 MB; JPEG metadata (EXIF) is removed', () => {
  assert.match(ac.checkPhoto('data:image/gif;base64,R0lGOD').error, /PNG, JPG or WEBP/);
  assert.match(ac.checkPhoto('data:image/png;base64,' + Buffer.from('not a png at all').toString('base64')).error, /not a real picture/);
  const exif = Buffer.concat([Buffer.from([0xff, 0xd8]), Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x4a, 0x46]), Buffer.from([0xff, 0xe1, 0x00, 0x08]), Buffer.from('GPS123'), Buffer.from([0xff, 0xda, 0x00, 0x02, 0x11, 0x22, 0xff, 0xd9])]);
  const r = ac.checkPhoto('data:image/jpeg;base64,' + exif.toString('base64')); assert.equal(r.type, 'image/jpeg'); assert.ok(!r.buf.toString('latin1').includes('GPS123'), 'EXIF block removed'); assert.ok(r.buf.includes(Buffer.from([0xff, 0xe0])), 'JFIF kept');
  assert.match(ac.checkPhoto('data:image/png;base64,' + Buffer.alloc(2 * 1024 * 1024 + 10).toString('base64')).error, /smaller than 2 MB/);
});
test('ACC013-032: preferences accept only known values; workspaces and favourites are limited', () => {
  const ok = ac.cleanPrefs({ lang: 'bn', timeZone: 'Asia/Kolkata', dateFormat: 'YYYY-MM-DD', clock: '24', theme: 'pure-black', fontScale: 125, density: 'compact', motion: 'reduce', region: 'en-GB', landing: 'fees', defaultWorkspace: 'school:abc', favourites: { 'owner-dashboard': ['fees', 'fees', 'Bad/ID'], hacker: ['x'] } }, ['school:abc']);
  assert.ok(ok.ok); assert.deepEqual(ok.prefs.favourites, { 'owner-dashboard': ['fees'] });
  for (const [k, v] of [['lang', 'fr'], ['timeZone', 'Mars/Base'], ['theme', 'pink'], ['fontScale', 300], ['clock', '13'], ['landing', '../x'], ['dateFormat', 'MM-DD']]) assert.equal(ac.cleanPrefs({ [k]: v }).ok, false, k);
  assert.match(ac.cleanPrefs({ defaultWorkspace: 'school:other' }, ['school:abc']).errors.defaultWorkspace, /belong to/);
});
test('ACC016-018, ACC023-032: display helpers, themes, system mode and the menu position', async () => {
  const pa = await import('../public/prefs-apply.mjs');
  const noon = new Date('2026-12-25T06:30:00Z'); const midnight = new Date('2026-12-24T18:30:00Z'); // 12:00 and 00:00 in India
  assert.equal(pa.formatTime(noon, { clock: '12', timeZone: 'Asia/Kolkata' }), '12:00 PM'); assert.equal(pa.formatTime(midnight, { clock: '12', timeZone: 'Asia/Kolkata' }), '12:00 AM');
  assert.equal(pa.formatTime(noon, { clock: '24', timeZone: 'Asia/Kolkata' }), '12:00'); assert.equal(pa.formatTime(midnight, { clock: '24', timeZone: 'Asia/Kolkata' }), '00:00');
  assert.equal(pa.formatDate(midnight, { dateFormat: 'DD-MM-YYYY', timeZone: 'Asia/Kolkata' }), '25-12-2026'); assert.equal(pa.formatDate(midnight, { dateFormat: 'YYYY-MM-DD', timeZone: 'UTC' }), '2026-12-24', 'time zone changes the shown day only');
  assert.equal(pa.effectiveTheme('system', false), 'royal-light'); assert.equal(pa.effectiveTheme('system', true), 'royal-dark'); assert.equal(pa.effectiveTheme('nope'), 'royal-dark');
  assert.equal(pa.effectiveMotion('system', true), 'reduce'); assert.equal(pa.effectiveMotion('full', true), 'full'); assert.equal(pa.effectiveMotion('reduce', false), 'reduce');
  for (const t of ['midnight-blue', 'pure-black', 'royal-light']) { const css = pa.themeCss(t); assert.match(css, /--gold:/); assert.match(css, /--card:/); }
  assert.equal(pa.themeCss('royal-dark'), '');
  const am = await import('../public/account-menu.mjs');
  assert.deepEqual(am.placeMenu({ right: 1900, bottom: 60, top: 20 }, 340, 400, 1920, 1080), { left: 1560, top: 68 });
  assert.equal(am.placeMenu({ right: 200, bottom: 60, top: 20 }, 340, 400, 375, 800).left, 12, 'stays on a narrow screen');
  assert.ok(am.placeMenu({ right: 300, bottom: 760, top: 720 }, 340, 400, 375, 800).top < 720, 'opens upwards near the bottom');
});
test('wiring: one menu and the preferences on every shell, the /account page, server function and hosting', () => {
  assert.match(rd('functions/index.js'), /exports\.accountCentre = onCall/); assert.match(rd('functions/gate.js'), /'account-centre'/);
  assert.match(rd('.htaccess'), /RewriteRule \^account\/\?\$ public\/account\.html/); assert.match(rd('.htaccess'), /\|account\\\.mjs\|prefs-apply\\\.mjs\|/);
  for (const f of ['public/sign-in.mjs', 'public/institution.mjs', 'public/teacher-ui.mjs', 'public/admin.mjs']) { const s = rd(f); assert.match(s, /account-menu\.mjs\?v=am2-2/, f); assert.match(s, /prefs-apply\.mjs\?v=pa1-1/, f); }
  for (const f of ['public/index.html', 'public/institution.html', 'public/teacher.html', 'public/admin.html', 'public/account.html']) assert.match(rd(f), /prefs-apply\.mjs\?v=pa1-1/, f);
  assert.doesNotMatch(rd('public/institution.mjs'), /h\('span', \{\}, 'Sign out'\)\)\)\);/, 'the bare Sign out button is replaced by the menu');
  const page = rd('public/account.mjs'); assert.doesNotMatch(page, /innerHTML/); assert.match(page, /verifyBeforeUpdateEmail/); assert.match(page, /reauthenticateWithCredential/);
  assert.equal((page.match(/\['[a-z-]+', '[^']+', [1-5]\]/g) || []).length, 13, 'thirteen sections');
  assert.match(rd('public/ui.mjs'), /FAV_NAME = '★ Favourites'/); assert.match(rd('public/ui.mjs'), /Add to favourites/);
  assert.match(rd('storage.rules'), /allow read, write: if false/, 'account photos stay private');
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: profile, photo record, preferences with revision conflict, student name lock, default workspace check, personal ID once', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const users = { u1: { uid: 'u1', email: 'owner@x.in', emailVerified: true, displayName: 'Munna Aziz', providerData: [{ providerId: 'password' }], metadata: { creationTime: 'Wed, 10 Dec 2026 10:00:00 GMT', lastSignInTime: 'Thu, 25 Dec 2026 04:00:00 GMT' } },
    s1: { uid: 's1', email: 'kid@x.in', emailVerified: false, displayName: 'Asha', providerData: [], metadata: {} } };
  const updated = [];
  const api = ac.makeAccountCentre({ db, getAuth: () => ({ getUser: async (u) => users[u], updateUser: async (u, v) => updated.push([u, v]) }), bucket: null, HttpsError, Timestamp, gate: { takeRate: async () => ({ ok: true }) } });
  await db.doc('schools/green').set({ name: 'Green Valley' }); await db.doc('schools/green/members/u1').set({ role: 'owner', active: true });
  await db.doc('schools/green/familyAccess/s1').set({ studentId: 'a1', relation: 'student', active: true });
  const as = (uid, data) => api.handle({ auth: { uid }, data });
  const g = await as('u1', { action: 'get' });
  assert.equal(g.profile.fullName, 'Munna Aziz'); assert.ok(A.isAuid(g.profile.personalId) && g.profile.personalId.startsWith('USR'));
  assert.equal((await as('u1', { action: 'get' })).profile.personalId, g.profile.personalId, 'the personal ID is made once');
  assert.equal(g.workspaces[0].roleName, 'School owner'); assert.equal(g.profile.createdAt.slice(0, 10), '2026-12-10'); assert.equal(g.prefs.theme, 'royal-dark');
  const s = await as('u1', { action: 'saveProfile', fullName: 'Munna Aziz', displayName: 'Munna', mobile: '9126430090', bio: 'School founder', baseRev: 0 });
  assert.equal(s.rev, 1); assert.deepEqual(updated.at(-1), ['u1', { displayName: 'Munna' }]);
  await assert.rejects(as('u1', { action: 'saveProfile', displayName: 'Other', baseRev: 0 }), /another window/);
  assert.equal((await db.doc('accountProfiles/u1').get()).data().mobile, '+919126430090');
  assert.equal((await db.doc('schools/green/members/u1').get()).data().role, 'owner', 'membership untouched');
  // Student: the name belongs to the school
  const sg = await as('s1', { action: 'get' }); assert.equal(sg.profile.nameLocked, true); assert.equal(sg.completion.items.some((x) => x.label === 'Mobile number'), false);
  await assert.rejects(as('s1', { action: 'saveProfile', fullName: 'New Name' }), /kept by your school/);
  assert.equal((await as('s1', { action: 'saveProfile', displayName: 'Ashu' })).ok, true);
  // Preferences: versioned, conflicts reported, workspace must be the person's own
  const p1 = await as('u1', { action: 'savePrefs', prefs: { theme: 'pure-black', lang: 'bn' }, baseRev: 0 }); assert.equal(p1.ok, true); assert.equal(p1.prefs.rev, 1);
  const stale = await as('u1', { action: 'savePrefs', prefs: { theme: 'royal-light' }, baseRev: 0 }); assert.equal(stale.ok, false); assert.equal(stale.conflict, true); assert.equal(stale.prefs.theme, 'pure-black');
  const p2 = await as('u1', { action: 'savePrefs', prefs: { theme: 'royal-light', defaultWorkspace: 'school:green' }, baseRev: 1 }); assert.equal(p2.prefs.rev, 2); assert.equal(p2.prefs.lang, 'bn', 'other fields kept');
  await assert.rejects(as('u1', { action: 'savePrefs', prefs: { defaultWorkspace: 'school:someone-else' }, baseRev: 2 }), /belong to/);
  assert.equal((await as('u1', { action: 'prefs' })).prefs.theme, 'royal-light', 'another browser reads the same copy');
  assert.equal((await db.collection('accountEvents').where('uid', '==', 'u1').get()).size >= 3, true);
  const ev = (await db.collection('accountEvents').get()).docs.map((d) => d.data()); assert.ok(ev.every((e) => !JSON.stringify(e).includes('9126430090')), 'events keep field names, not values');
  await assert.rejects(api.handle({ data: { action: 'get' } }), /Sign in first/);
});
