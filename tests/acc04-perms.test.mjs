// Access Control Centre, Mark 01 Phase 04 (ACC019-ACC024): the role and personal permission engine (school and coaching).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rp = require('../functions/role-perms.js');
const { makeControl } = require('../functions/control10.js');
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

// A small in-memory Firestore: doc, collection (where ==, add, doc), runTransaction (get, set, create; all-or-nothing).
function fakeDb() {
  const store = new Map(); let seq = 0;
  const snap = (p) => ({ exists: store.has(p), id: p.split('/').at(-1), data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p))) : undefined) });
  const db = {
    store,
    doc: (p) => ({ path: p, get firestore() { return db; }, get: async () => snap(p), set: async (d) => store.set(p, d) }),
    collection: (c, f = []) => ({
      where: (a, op, v) => db.collection(c, [...f, [a, v]]),
      limit: () => db.collection(c, f),
      doc: () => db.doc(c + '/auto' + String(++seq).padStart(4, '0')),
      add: async (d) => store.set(c + '/auto' + String(++seq).padStart(4, '0'), d),
      get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(c + '/') && !p.slice(c.length + 1).includes('/')).filter((p) => f.every(([a, v]) => store.get(p)[a] === v)).map(snap) }),
    }),
    async runTransaction(fn) {
      const ops = []; const tx = { get: async (r) => snap(r.path), set: (r, d) => ops.push(['s', r.path, d]), create: (r, d) => ops.push(['c', r.path, d]) };
      await fn(tx); // a throw here writes nothing
      for (const [t, p] of ops) if (t === 'c' && store.has(p)) throw new Error('already exists');
      for (const [, p, d] of ops) store.set(p, JSON.parse(JSON.stringify(d)));
    },
  };
  return db;
}
const Timestamp = { now: () => ({ ms: 1 }) };
const S = 'abc-school';
function school(plan = 'growth') {
  const db = fakeDb();
  db.store.set('schools/' + S + '/billing/main', { plan, status: 'active' });
  db.store.set('schools/' + S + '/members/own', { role: 'owner', active: true });
  db.store.set('schools/' + S + '/members/t1', { role: 'teacher', active: true });
  db.store.set('schools/' + S + '/members/t2', { role: 'teacher', active: false });
  const api = rp.makeRolePerms({ db, HttpsError, Timestamp, getAuth: null, requireOwner: async (req) => { if (req.auth.uid !== 'own') throw new HttpsError('permission-denied', 'Owner only'); return S; } });
  const call = (uid, data) => api.handle({ auth: { uid }, data });
  return { db, call, rec: () => db.store.get('schools/' + S + '/settings/rolePermissions'), audits: () => [...db.store.entries()].filter(([k]) => k.startsWith('schools/' + S + '/auditLog/')).map(([, v]) => v) };
}
const code = (p) => p.then(() => 'ok', (e) => e.code);

test('ACC019 a personal exception only for an active teacher of this school', async () => {
  const s = school();
  assert.equal(await code(s.call('own', { action: 'save', scope: 'person', personId: 't2', perms: { 'my-pay': false }, revision: 0 })), 'invalid-argument', 'inactive teacher');
  assert.equal(await code(s.call('own', { action: 'save', scope: 'person', personId: 'own', perms: { 'my-pay': false }, revision: 0 })), 'invalid-argument', 'the owner is not a teacher');
  assert.equal(await code(s.call('own', { action: 'save', scope: 'person', personId: 'someone-elsewhere', perms: {}, revision: 0 })), 'invalid-argument', 'not a member here');
  assert.equal(await code(s.call('own', { action: 'save', scope: 'person', personId: 't1', perms: { 'my-pay': false }, revision: 0 })), 'ok');
  assert.deepEqual(s.rec().byTeacher, { t1: { 'my-pay': false } }, 'stored under this school\'s membership id');
});
test('ACC019 school and coaching records are separate: one tenant never changes another', () => {
  const src = read('functions/role-perms.js');
  assert.match(src, /db\.doc\('schools\/' \+ schoolId \+ '\/settings\/rolePermissions'\)/);
  assert.match(read('functions/control10.js'), /ctx\.doc\('config\/teacherPermissions'\)/);
});
test('ACC020 no record means today\'s access; old coaching records keep their meaning; nothing to migrate twice', () => {
  for (const k of rp.SCHOOL_KEYS) assert.equal(rp.allowed(undefined, 't1', k), true, k);
  const old = { byTeacher: { 'TC-1': { addNotes: false } } }; // saved before Batch 67
  assert.equal(rp.allowed(old, 'TC-1', 'addNotes'), false); assert.equal(rp.allowed(old, 'TC-1', 'viewProfile'), true); assert.equal(rp.allowed(old, 'TC-2', 'addNotes'), true);
  assert.equal(rp.revisionOf(undefined), 0); assert.equal(rp.revisionOf(old), 0); assert.equal(rp.revisionOf({ revision: 4 }), 4);
});
test('ACC021 precedence: a personal choice beats the setting for all teachers, both ways; unknown names fail closed', () => {
  const d = { teacher: { 'exam-marks': false }, byTeacher: { t1: { 'exam-marks': true }, t2: { 'my-pay': false } } };
  assert.equal(rp.allowed(d, 't1', 'exam-marks'), true, 'personal on beats all-teachers off');
  assert.equal(rp.allowed(d, 't2', 'my-pay'), false, 'personal off beats default on');
  assert.equal(rp.allowed(d, 't3', 'exam-marks'), false, 'all teachers off');
  for (const k of ['bogus', '', 'constructor', '__proto__', 'backup']) assert.equal(rp.allowed(d, 't1', k), false, k);
  assert.equal(rp.allowed({ byTeacher: { t1: { 'exam-marks': 'yes' } } }, 't1', 'exam-marks'), true, 'a non-true/false value is ignored, not trusted');
});
test('ACC021 the plan and the class scope still win: the switch is only one of the checks', () => {
  const rules = read('firestore.rules');
  assert.match(rules, /canChange\(schoolId\) && planOpens\('starter'\) && \(request\.auth != null[\s\S]{0,400}teacherFeatureOn\('teacher-materials'\)/, 'materials: plan, then the teacher check');
  assert.match(read('functions/role-perms.js'), /This decides only the owner's switch: the plan/);
});
test('ACC022 only the owner saves; unknown or invalid switches are refused, not dropped', async () => {
  const s = school();
  assert.equal(await code(s.call('t1', { action: 'save', scope: 'role', perms: {}, revision: 0 })), 'permission-denied');
  for (const perms of [{ hack: false }, { 'exam-marks': 'off' }, { backup: true }, ['exam-marks']]) assert.equal(await code(s.call('own', { action: 'save', scope: 'role', perms, revision: 0 })), 'invalid-argument', JSON.stringify(perms));
  assert.equal(await code(s.call('own', { action: 'save', scope: 'everyone', perms: {}, revision: 0 })), 'invalid-argument');
  assert.equal(s.rec(), undefined, 'nothing was written');
});
test('ACC022 a personal ON for a screen outside the plan is refused; normal saves on a smaller plan still work', async () => {
  const s = school('elite'); // Live classes is Growth only
  assert.equal(await code(s.call('own', { action: 'save', scope: 'role', perms: { 'teacher-live': false }, revision: 0 })), 'ok');
  assert.equal(await code(s.call('own', { action: 'save', scope: 'person', personId: 't1', perms: { 'teacher-live': true }, revision: 1 })), 'failed-precondition');
  const all = Object.fromEntries(rp.SCHOOL_KEYS.map((k) => [k, k !== 'my-pay'])); all['teacher-live'] = false;
  assert.equal(await code(s.call('own', { action: 'save', scope: 'person', personId: 't1', perms: all, revision: 1 })), 'ok', 'the screen sends every switch');
  const s2 = school('elite'); // all teachers ON (default): a personal "on" adds nothing, so it is not refused
  assert.equal(await code(s2.call('own', { action: 'save', scope: 'person', personId: 't1', perms: { 'teacher-live': true, 'my-pay': false }, revision: 0 })), 'ok');
});
test('ACC022 two owners at once: the second save gets a conflict and changes nothing', async () => {
  const s = school();
  const v = await s.call('own', { action: 'get' }); assert.equal(v.revision, 0);
  assert.equal(await code(s.call('own', { action: 'save', scope: 'role', perms: { 'exam-marks': false }, revision: 0 })), 'ok');
  const after = JSON.stringify(s.rec());
  assert.equal(await code(s.call('own', { action: 'save', scope: 'role', perms: { 'my-pay': false }, revision: 0 })), 'aborted', 'based on an old copy');
  assert.equal(JSON.stringify(s.rec()), after, 'the first save is kept');
  assert.equal(await code(s.call('own', { action: 'save', scope: 'role', perms: { 'my-pay': false } })), 'failed-precondition', 'no revision: reload first');
  assert.equal((await s.call('own', { action: 'get' })).revision, 1);
});
test('ACC023 each save writes one audit entry with what changed, before and after, in the same transaction', async () => {
  const s = school();
  await s.call('own', { action: 'save', scope: 'role', perms: { 'exam-marks': false, 'my-pay': true }, revision: 0 });
  await s.call('own', { action: 'save', scope: 'person', personId: 't1', perms: { 'exam-marks': true }, revision: 1 });
  const a = s.audits(); assert.equal(a.length, 2);
  assert.deepEqual([a[0].kind, a[0].scope, a[0].changed, a[0].before, a[0].after, a[0].revision], ['permission-changed', 'role', ['exam-marks'], { 'exam-marks': true }, { 'exam-marks': false }, 1]);
  assert.deepEqual([a[1].personId, a[1].changed, a[1].after, a[1].revision, a[1].source], ['t1', ['exam-marks'], { 'exam-marks': true }, 2, 'server']);
  assert.equal(await code(s.call('own', { action: 'save', scope: 'role', perms: {}, revision: 0 })), 'aborted');
  assert.equal(s.audits().length, 2, 'a refused save writes no audit entry');
  const rules = read('firestore.rules'); const block = rules.slice(rules.indexOf('match /auditLog/{logId}'), rules.indexOf('// Timetable. timetable/'));
  assert.ok(!/allow (update|delete)/.test(block), 'no browser edits or deletes audit entries');
  assert.match(block, /keysIn\(item, \['actor', 'action', 'target', 'docId', 'at', 'detail'\]/, 'a browser cannot write the server\'s fields (kind, before, after)');
});
test('ACC024 nothing is cached: the next request reads the current record, and the screen gets the new revision', async () => {
  const s = school();
  await s.call('own', { action: 'save', scope: 'role', perms: { 'teacher-materials': false }, revision: 0 });
  assert.equal(rp.allowed(s.rec(), 't1', 'teacher-materials'), false);
  assert.equal((await s.call('own', { action: 'get' })).revision, 1);
  const src = read('functions/role-perms.js'); assert.ok(!/cache|memo/i.test(src), 'no cached decisions');
  assert.match(read('public/role-perms-ui.mjs'), /revision: V\.revision \?\? 0/);
});
// ---- coaching ----
function coaching() {
  const db = fakeDb(); const t = 'inst-1';
  db.store.set('institutions/' + t + '/teachers/TC-1', { name: 'Ravi', status: 'active' });
  db.store.set('institutions/' + t + '/teachers/TC-2', { name: 'Old', status: 'removed' });
  const ctx = { uid: 'own', tenantId: t, role: 'owner', inst: { type: 'coaching' }, doc: (p) => db.doc('institutions/' + t + '/' + p), col: (p) => db.collection('institutions/' + t + '/' + p) };
  let n = 0; const e = makeControl({ HttpsError, Timestamp, text: (v, m) => String(v || '').trim().slice(0, m), newId: (p) => p + '-' + (++n), todayIST: () => '2026-12-28' });
  return { db, ctx, e, rec: () => db.store.get('institutions/' + t + '/config/teacherPermissions'), audits: () => [...db.store.keys()].filter((k) => k.includes('/audit/')).length };
}
test('ACC019-ACC023 coaching: same checks: active teacher, known switches, revision, audit in one transaction', async () => {
  const c = coaching();
  await assert.rejects(c.e.permsSave(c.ctx, { scope: 'person', personId: 'TC-2', perms: { addNotes: false }, revision: 0 }), /not active/);
  await assert.rejects(c.e.permsSave(c.ctx, { scope: 'role', perms: { hack: true }, revision: 0 }), /Unknown or invalid/);
  await assert.rejects(c.e.permsSave(c.ctx, { scope: 'role', perms: { exams: false } }), /Reload/);
  await c.e.permsSave(c.ctx, { scope: 'role', perms: { exams: false }, revision: 0 });
  await assert.rejects(c.e.permsSave(c.ctx, { scope: 'role', perms: { timetable: false }, revision: 0 }), (x) => x.code === 'aborted');
  await c.e.permsSave(c.ctx, { teacherId: 'TC-1', permissions: { viewProfile: false }, revision: 1 }); // the old call shape
  assert.deepEqual(c.rec().teacher, { exams: false }); assert.deepEqual(c.rec().byTeacher, { 'TC-1': { viewProfile: false } }); assert.equal(c.rec().revision, 2);
  assert.equal(c.audits(), 2, 'one audit entry per saved change, none for refused saves');
  const g = await c.e.permsGet(c.ctx); assert.equal(g.revision, 2);
});
