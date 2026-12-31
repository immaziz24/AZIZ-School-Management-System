// Batch 28: the last partly-done scheduling items (ATS069, ATS113, ATS114, ATS150) and two fixes (verified teachers shown as unverified; the Super Admin page link).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const L = (s, t, x) => ({ subjectId: s, teacherId: t, ...(x || {}) });

test('wiring: alternatives, private links, delivery, staged rollout, verification, Super Admin link', () => {
  const s = rd('functions/schedule.js'); for (const a of ['alternatives', 'shareList', 'shareCreate', 'shareStop']) assert.match(s, new RegExp('ACTIONS = \\{[\\s\\S]*?' + a + '[\\s\\S]*?\\}'), a);
  assert.match(s, /send = !cur\.sentAt \|\| clock\(\) - cur\.sentAt > 30 \* 60000;/); assert.match(s, /f\.rollout === 'pilot'/);
  const i = rd('functions/index.js'); assert.match(i, /exports\.scheduleShared = onCall/); assert.match(i, /async function schedDeliver\(uid, m\)/); assert.equal((i.match(/deliver: \(uid, m\) => schedDeliver\(uid, m\)/g) || []).length, 4);
  assert.match(rd('functions/mark5.js'), /const verifyWord = \(tv, pd\) =>/); assert.match(rd('functions/teacherinvite.js'), /teacherVerification\/' \+ uid/);
  assert.match(rd('public/identity-admin.mjs'), /href: '#\/timetables' \}, 'Timetable planner'/); assert.match(rd('.htaccess'), /RewriteRule \^timetable\/\?\$ public\/timetable\.html/);
  const u = rd('public/schedule-ui.mjs'); for (const k of ["'Who else is free?'", "'Make a link'", "'Share on WhatsApp'", "'Publish checklist'", "'Phone / email'"]) assert.ok(u.includes(k), k);
  const t = rd('public/timetable.html'); assert.match(t, /noindex/); assert.match(t, /scheduleShared/); assert.doesNotMatch(t, /innerHTML/);
  assert.match(rd('public/schedule-admin.mjs'), /'Pilot places only'/);
});

test('the Teacher IDs list reads the verification decision, not an old copy', async () => {
  const src = rd('functions/mark5.js'); const fn = src.slice(src.indexOf('const verifyWord'), src.indexOf('\n', src.indexOf('const verifyWord')));
  const verifyWord = eval('(' + fn.replace('const verifyWord = ', '').replace(/;\s*$/, '') + ')'); // eslint-disable-line no-eval
  const tv = (status) => ({ exists: !!status, data: () => ({ status }) });
  assert.equal(verifyWord(tv('verified'), { verificationStatus: 'unverified' }), 'verified', 'the screenshot case: verified, but the profile copy said unverified');
  assert.equal(verifyWord(tv('pending'), {}), 'waiting for check'); assert.equal(verifyWord(tv('rejected'), { verificationStatus: 'verified' }), 'not verified'); assert.equal(verifyWord(tv(''), {}), 'unverified');
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: free teachers next to a clash, a private batch link, one phone and email alert per notice, pilot rollout', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }
  const A = db.doc('institutions/ins-b28'); for (const c of ['schedConfig', 'schedDraft', 'schedVersions', 'schedOverrides', 'schedEvents', 'audit', 'schedNoticeLog', 'schedErrors']) { const q = await A.collection(c).get(); for (const d of q.docs) await d.ref.delete(); }
  for (const d of (await db.collection('schedShares').where('path', '==', A.path).get()).docs) await d.ref.delete(); for (const d of (await db.collection('userNotices/u2/items').get()).docs) await d.ref.delete(); await db.doc('platformFlags/scheduling').delete().catch(() => null);
  const groups = [{ id: 'b1', name: 'Batch 1', className: 'C1', subjectIds: [] }, { id: 'b2', name: 'Batch 2', className: 'C1', subjectIds: [] }];
  const T = [{ id: 't1', name: 'Munna Aziz', ref: 'R1', uid: 'u1' }, { id: 't2', name: 'Meera Banerjee', ref: 'R2', uid: 'u2' }, { id: 't3', name: 'Rakesh Kumar', ref: 'R3', uid: 'u3' }]; const SUB = [{ id: 'en', name: 'English' }, { id: 'ma', name: 'Maths' }];
  const src = { year: { id: 'y', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }, groups, teachers: T, subjects: SUB, holidays: [], busy: {}, leave: {}, exams: [], calEvents: [], placeName: 'ABCD', ownerUids: [] };
  let now = Date.parse('2027-01-04T03:00:00Z'); let n = 0; const sent = [];
  const api = S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind: 'coaching', root: A, uid: 'owner', canEdit: true }), sourceOf: async () => src, clock: () => now, newId: (p) => p + '-' + (++n), deliver: async (uid, m) => { sent.push([uid, m.title]); return { push: 'sent', email: 'sent' }; } });
  const call = (a, d) => api.handle({ data: { action: a, ...(d || {}) } });
  let g = await call('get'); await call('configSave', { config: { ...g.config, blocks: [], periodCount: 2, duration: 45, shifts: [{ id: 'm', name: 'Main', start: '09:00', end: '11:00' }], defaultShift: 'm' }, baseRev: 0 });
  await call('draftSave', { groupId: 'b1', cells: { 1: { P1: L('en', 't1') } }, baseRev: 0 }); g = await call('get'); await call('draftSave', { groupId: 'b2', cells: { 1: { P1: L('ma', 't1'), P2: L('ma', 't2') } }, baseRev: g.draftRev });
  // ATS069: t1 clashes in P1; t2 teaches b2 in P2 (free in P1), t3 is free
  const v = await call('validate'); const clash = v.errors.find((e) => e.type === 'teacher'); assert.ok(clash && clash.slotId === 'P1' && clash.day === 1);
  const alt = await call('alternatives', { groupId: 'b2', day: 1, slotId: 'P1' }); assert.deepEqual(alt.ok.map((x) => x.teacherId).sort(), ['t2', 't3']);
  const cells = JSON.parse(JSON.stringify((await call('get')).draft.b2)); cells[1].P1.teacherId = 't3'; await call('draftSave', { groupId: 'b2', cells, baseRev: alt.draftRev }); assert.equal((await call('validate')).errors.length, 0);
  // publish; ATS113 private link: only that batch, no ids, no links; switched off works
  const v2 = await call('validate'); await call('publish', { draftRev: v2.draftRev, allowUnfilled: true });
  const sh = await call('shareCreate', { groupId: 'b2' }); const doc = (await db.doc('schedShares/' + sh.token).get()).data(); assert.equal(doc.groupId, 'b2'); assert.equal(doc.active, true);
  const pub = await api.mineFor({ kind: 'coaching', root: A, uid: 'public', canEdit: false, viewOnly: true, groupId: doc.groupId }); assert.equal(pub.who, 'family'); assert.equal(pub.group, 'Batch 2');
  const txt = JSON.stringify(pub); assert.ok(!/"t[123]"|u[123]|b1|Batch 1/.test(txt), 'no ids and no other batch'); assert.match(txt, /Rakesh Kumar/);
  await call('shareStop', { token: sh.token }); assert.equal((await db.doc('schedShares/' + sh.token).get()).data().active, false);
  // ATS114: a dated change -> one alert; a second change on the same day within 30 minutes joins the same notice without another alert
  sent.length = 0; await call('overrideSave', { override: { kind: 'cancel', date: '2027-01-11', groupId: 'b2', slotId: 'P2', title: 'Teacher training' } });
  assert.equal(sent.filter((x) => x[0] === 'u2').length, 1); now += 5 * 60000; await call('overrideSave', { override: { kind: 'closure', date: '2027-01-11', title: 'Power cut', from: '09:00', to: '09:45', groupIds: ['b2'] } });
  assert.equal(sent.filter((x) => x[0] === 'u2').length, 1, 'no second alert within 30 minutes'); const nt = (await db.collection('userNotices/u2/items').get()).docs.map((d) => d.data()).find((x) => x.date === '2027-01-11'); assert.deepEqual(nt.delivery.push, 'sent');
  const ack = await call('acks'); assert.equal(ack.items.find((x) => x.date === '2027-01-11' && x.who.startsWith('Meera')).delivery.email, 'sent');
  // ATS150: pilot rollout; a non-pilot place keeps reading but cannot change
  await db.doc('platformFlags/scheduling').set({ rollout: 'pilot', pilotPlaces: [] }); now += 120000; g = await call('get'); assert.ok(g.versions.length);
  await assert.rejects(call('draftSave', { groupId: 'b1', cells: {}, baseRev: g.draftRev }), /switched on in stages/);
  await db.doc('platformFlags/scheduling').set({ rollout: 'pilot', pilotPlaces: [api.placeKey({ root: A })] }); now += 120000; await call('draftSave', { groupId: 'b1', cells: { 1: { P1: L('en', 't1') } }, baseRev: g.draftRev });
  await db.doc('platformFlags/scheduling').delete();
});

// Batch 29: Switch account is only for teachers (own tuition, and as a teacher at a coaching centre or school). Coaching owners and school owners/principals do not get it.
test('Switch account: tuition and teachers only', () => {
  const i = rd('public/institution.mjs'); assert.match(i, /if \(pathType === 'tuition' \|\| list\[chosen\]\.role === 'teacher' \|\| list\.some\(\(x\) => x\.type === 'tuition' && x\.role === 'owner'\)\) import\('\.\/workspace-switch\.mjs/);
  const p = rd('public/platform.mjs'); assert.match(p, /if \(role === 'teacher'\) getDoc\(schoolRef\)\.then\(\(sd\) => import\('\.\/workspace-switch\.mjs/);
  assert.match(rd('public/teacher-ui.mjs'), /workspace-switch\.mjs/, 'the teacher panel keeps it');
});

// Batch 30: Period setup and Teacher subjects are buttons beside "Draft saved", not in the tab row (coaching and school share this screen).
test('Period setup and Teacher subjects sit beside Draft saved', () => {
  const u = rd('public/schedule-ui.mjs'); assert.match(u, /\[\['setup', '⚙️', 'Period setup'\], \['elig', '📚', 'Teacher subjects'\]\]/);
  assert.doesNotMatch(u, /\['imp', 'Import & bulk'\], \['setup', 'Period setup'\]/, 'no longer in the tab row');
});
