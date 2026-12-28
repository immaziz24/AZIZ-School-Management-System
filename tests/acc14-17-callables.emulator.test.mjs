// Access Control PDF 02 Mark 04 (ACC071-ACC090) with the REAL function code on the Firestore emulator: the history of permission
// saves (owner only, one school only, filters, pages, export size), copy and restore details in the audit entry, plan-locked grants
// left out of a save, the count of logins a role-wide change reaches, and conflicts. Synthetic records only.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-acc14'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => { if (!host) return; const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); });
const S = 'school-acc14'; const B = 'school-acc14b';
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) } } : undefined, data });
const run = (uid, data, school = S) => fn.schoolRolePerms.run(req(uid, { schoolId: school, ...data }));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
beforeEach(async () => {
  if (!host) return; await wipe();
  for (const [school, owner] of [[S, 'own-a'], [B, 'own-b']]) {
    await db.doc('schools/' + school).set({ name: school });
    await db.doc('schools/' + school + '/members/' + owner).set({ role: 'owner', active: true });
    await db.doc('schools/' + school + '/billing/main').set({ plan: 'starter', status: 'active' });
  }
  for (const [uid, role, active] of [['pr1', 'principal', true], ['pr2', 'principal', false], ['t1', 'teacher', true], ['t2', 'teacher', true], ['acc1', 'accountant', true]]) await db.doc('schools/' + S + '/members/' + uid).set({ role, active });
  await db.doc('schools/' + S + '/familyAccess/par1').set({ studentId: 's1', relation: 'parent', active: true });
  await db.doc('schools/' + S + '/familyAccess/par2').set({ studentId: 's2', relation: 'parent', active: true });
  await db.doc('schools/' + S + '/familyAccess/stu1').set({ studentId: 's1', relation: 'student', active: true });
});

test('ACC081 history: owner only, newest first, one school only, and an entry a browser wrote never shows', { skip }, async () => {
  await run('own-a', { role: 'principal', action: 'save', scope: 'role', perms: { notices: 'view' }, revision: 0 });
  await run('own-a', { role: 'principal', action: 'save', scope: 'role', perms: { notices: true, 'student-roster': false }, revision: 1 });
  await run('own-b', { role: 'principal', action: 'save', scope: 'role', perms: { notices: 'view' }, revision: 0 }, B);
  // A forged entry of the shape a browser may write (the rules allow only these fields), and one claiming to be from the server.
  await db.collection('schools/' + S + '/auditLog').add({ actor: 'pr1', action: 'save', target: 'principalPolicy', docId: 'principal', at: new Date().toISOString(), detail: 'forged' });
  for (const who of ['pr1', 't1', 'acc1', 'par1']) assert.equal(await code(run(who, { role: 'principal', action: 'history' })), 'permission-denied', who + ' cannot read the history');
  const h = await run('own-a', { role: 'principal', action: 'history', filter: {} });
  assert.equal(h.total, 2, 'two saves of this school, no forged entry, nothing from school B');
  assert.deepEqual(h.entries.map((e) => e.revision), [2, 1], 'newest first');
  assert.deepEqual(h.entries[0].changed.sort(), ['notices', 'student-roster']); assert.equal(h.entries[0].before.notices, 'view'); assert.equal(h.entries[0].after['student-roster'], false);
  assert.ok(h.entries[0].state && h.entries[0].state.notices === true, 'the full settings are kept so the version can be restored');
  assert.equal(h.entries[0].actor.name, 'School owner'); assert.ok(!JSON.stringify(h).includes('@'), 'no email addresses');
  const hb = await run('own-b', { role: 'principal', action: 'history' }, B); assert.equal(hb.total, 1);
  assert.equal(await code(run('own-a', { role: 'janitor', action: 'history' })), 'invalid-argument');
});

test('ACC081/ACC082 filters by teacher and by date; ten per page; export asks for all of them (up to 500)', { skip }, async () => {
  let rev = 0;
  for (let i = 0; i < 12; i++) { await run('own-a', { action: 'save', scope: 'role', perms: { 'teacher-notices': i % 2 ? true : false }, revision: rev }); rev++; }
  await run('own-a', { action: 'save', scope: 'person', personId: 't1', explicit: true, perms: { 'teacher-calendar': false }, revision: rev }); rev++;
  const all = await run('own-a', { action: 'history', role: 'teacher', filter: {} }); assert.equal(all.total, 13); assert.equal(all.entries.length, 10); assert.equal(all.pages, 2);
  const p2 = await run('own-a', { action: 'history', role: 'teacher', filter: { page: 1 } }); assert.equal(p2.entries.length, 3); assert.equal(p2.page, 1);
  const one = await run('own-a', { action: 'history', role: 'teacher', filter: { personId: 't1' } }); assert.equal(one.total, 1); assert.equal(one.entries[0].scope, 'person'); assert.equal(one.entries[0].person.id, 't1');
  const roleOnly = await run('own-a', { action: 'history', role: 'teacher', filter: { personId: 'role' } }); assert.equal(roleOnly.total, 12);
  const ex = await run('own-a', { action: 'history', role: 'teacher', filter: { all: true } }); assert.equal(ex.entries.length, 13, 'export gets every entry that matches');
  const future = await run('own-a', { action: 'history', role: 'teacher', filter: { from: '2999-01-01' } }); assert.equal(future.total, 0, 'the date filter applies');
  const today = new Date().toISOString().slice(0, 10); const t = await run('own-a', { action: 'history', role: 'teacher', filter: { from: today, to: today } }); assert.equal(t.total, 13);
  assert.equal((await run('own-a', { action: 'history', role: 'teacher', filter: { from: 'yesterday' } })).total, 13, 'a bad date is ignored, never an error');
});

test('ACC077/ACC083 a grant the plan does not include is left out of the save and listed; lowering it is still allowed', { skip }, async () => {
  // Starter: the school calendar is an Elite screen, so it is locked for the principal.
  const off = await run('own-a', { role: 'principal', action: 'save', scope: 'role', perms: { calendar: false }, revision: 0 });
  assert.deepEqual(off.receipt.changed, ['calendar'], 'switching a locked screen off is allowed');
  const on = await run('own-a', { role: 'principal', action: 'save', scope: 'role', perms: { calendar: 'view', notices: 'view' }, revision: 1 });
  assert.deepEqual(on.receipt.changed, ['notices'], 'the locked screen did not turn on'); assert.deepEqual(on.receipt.skipped, [{ key: 'calendar', why: 'locked' }]);
  const pol = (await db.doc('schools/' + S + '/settings/principalPolicy').get()).data(); assert.equal(pol.levels.calendar, false);
  const h = await run('own-a', { role: 'principal', action: 'history' }); assert.deepEqual(h.entries[0].skipped, [{ key: 'calendar', why: 'locked' }], 'the audit entry lists what was left out');
});

test('ACC078/ACC083 copy and restore details are kept in the audit entry; a restore is a new version, never the old one rewritten', { skip }, async () => {
  await run('own-a', { role: 'parent', action: 'save', scope: 'role', perms: { 'portal-fees': false }, revision: 0 });
  await run('own-a', { role: 'student', action: 'save', scope: 'role', perms: { 'portal-homework': false }, revision: 1,
    meta: { copiedFrom: 'Parents', skipped: [{ key: 'portal-fees', why: 'unknown' }, { key: 'bad key!', why: 'unknown' }, { key: 'portal-x', why: 'evil' }] } });
  let h = await run('own-a', { role: 'student', action: 'history' }); assert.equal(h.entries[0].copiedFrom, 'Parents');
  assert.deepEqual(h.entries[0].skipped, [{ key: 'portal-fees', why: 'unknown' }], 'only known shapes are kept');
  const v1 = h.entries[0];
  await run('own-a', { role: 'student', action: 'save', scope: 'role', perms: { 'portal-homework': true }, revision: 2 });
  const r = await run('own-a', { role: 'student', action: 'save', scope: 'role', perms: v1.state, revision: 3, meta: { restoredFrom: v1.revision } });
  assert.equal(r.receipt.revision, 4, 'a new version'); assert.deepEqual(r.receipt.changed, ['portal-homework']);
  h = await run('own-a', { role: 'student', action: 'history' }); assert.equal(h.entries[0].restoredFrom, 2); assert.equal(h.total, 3, 'student saves only, never the parent ones');
  assert.equal((await db.doc('schools/' + S + '/settings/familyPolicy').get()).data().student['portal-homework'], false);
  assert.equal(await code(run('own-a', { role: 'student', action: 'save', scope: 'role', perms: { 'portal-homework': true }, revision: 3 })), 'aborted', 'ACC080: an old version is refused, never half-saved');
  assert.equal(await code(run('own-a', { role: 'student', action: 'save', scope: 'role', perms: { 'payroll': true }, revision: 4, meta: { restoredFrom: 1 } })), 'invalid-argument', 'a restore cannot add a screen this role never has');
});

test('ACC076 the count of active logins a role-wide change reaches (inactive ones are not counted)', { skip }, async () => {
  assert.equal((await run('own-a', { role: 'principal', action: 'get' })).members, 1);
  assert.equal((await run('own-a', { role: 'parent', action: 'get' })).members, 2);
  assert.equal((await run('own-a', { role: 'student', action: 'get' })).members, 1);
  assert.equal((await run('own-a', { role: 'accountant', action: 'get' })).members, 1);
  assert.equal((await run('own-a', { role: 'admission', action: 'get' })).members, 0);
  const t = await run('own-a', { action: 'get' }); assert.equal(t.teachers.length, 2, 'teachers: the list itself is the count');
});

test('ACC079 reset is a new version with today\'s access, and the history says it was a reset', { skip }, async () => {
  await run('own-a', { role: 'accountant', action: 'save', scope: 'role', perms: { 'fin-record': false }, revision: 0 });
  const r = await run('own-a', { role: 'accountant', action: 'save', scope: 'role', reset: true, perms: {}, revision: 1 });
  assert.equal(r.receipt.revision, 2); assert.deepEqual(r.receipt.changed, ['fin-record']); assert.equal(r.teacher['fin-record'], true);
  const h = await run('own-a', { role: 'accountant', action: 'history' }); assert.equal(h.entries[0].reset, true); assert.equal(h.total, 2);
  assert.equal((await run('own-a', { role: 'admission', action: 'history' })).total, 0, 'the admission office has its own history');
});
