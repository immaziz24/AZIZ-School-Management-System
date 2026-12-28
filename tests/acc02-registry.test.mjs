// Access Control Centre, Mark 01 Phase 02 (ACC007-ACC012): the central feature registry.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { build, OUT } from '../scripts/acc-registry-build.mjs';
import * as pm from '../public/plan-modules.mjs';

const require = createRequire(import.meta.url);
const R = require('../functions/acc-registry.js');
const rp = require('../functions/role-perms.js');
const clone = () => JSON.parse(JSON.stringify(R.DATA));
const ask = (feature, role, action, institutionType = 'school') => R.eligible({ feature, role, action, institutionType });
const feat = (key, surface = 'school-owner') => R.DATA.features.find((f) => f.key === key && f.surface === surface);

test('ACC012 the saved registry is exactly what the builder makes from today\'s screens (CI drift check)', async () => {
  const saved = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  assert.deepEqual(saved, JSON.parse(JSON.stringify(await build())), 'run: node scripts/acc-registry-build.mjs');
});
test('ACC012 the registry passes its own check and loads', () => {
  assert.deepEqual(R.ERRORS, []);
  assert.equal(R.OK, true);
  assert.equal(R.DATA.schema, 1);
  assert.equal(R.compatible(1), true);
  assert.equal(R.compatible(2), false);
});
test('ACC007 every plan-controlled screen has exactly one entry, and no entry was invented', () => {
  const surfaceOf = { ...Object.fromEntries(Object.keys(pm.OWNER_MODULES).map((k) => [k, 'school-owner'])), ...Object.fromEntries(Object.keys(pm.TEACHER_MODULES).map((k) => [k, 'school-teacher'])), ...Object.fromEntries(Object.keys(pm.PORTAL_MODULES).map((k) => [k, 'school-portal'])) };
  for (const [key, surface] of Object.entries(surfaceOf)) {
    const hits = R.DATA.features.filter((f) => f.key === key && f.surface === surface);
    assert.equal(hits.length, 1, key);
    assert.equal(hits[0].plan, { 'school-owner': pm.OWNER_MODULES, 'school-teacher': pm.TEACHER_MODULES, 'school-portal': pm.PORTAL_MODULES }[surface][key], key + ' plan');
  }
  const extra = R.DATA.features.filter((f) => !(f.key in surfaceOf) && f.surface !== 'coaching-teacher').map((f) => f.key).sort();
  assert.deepEqual(extra, ['account', 'people-parents', 'people-staff', 'people-teachers', 'portal-bus', 'portal-live', 'role-perms', 'setup-receipt'], 'only the audited always-open and unmetered screens');
  assert.equal(R.DATA.features.length, 113 + 6 + 20 + 25 + 7);
});
test('ACC007 every section in the school page maps to a feature or a listed system route', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const ids = new Set([...html.matchAll(/<section[^>]*\bid="([^"]+)"/g)].map((m) => m[1]));
  for (const f of R.DATA.features.filter((x) => x.surface !== 'coaching-teacher' && !x.key.includes(' '))) {
    if (['people-teachers', 'people-staff', 'people-parents', 'setup-receipt', 'account', 'role-perms'].includes(f.key)) continue; // drawn by scripts after sign-in
    if (f.partOf) { assert.ok(ids.has(f.partOf) && html.includes('id="' + f.key + '"'), f.key + ' is a part of ' + f.partOf); continue; } // Batch 76: a tab inside another screen
    assert.ok(ids.has(f.key), f.key + ' has a section');
  }
  for (const r of R.DATA.systemRoutes) assert.equal(R.resolve(r), null, r + ' is a system route, not a feature');
});
test('ACC008 counts come from the entries: owner 29/36/82/113, teacher 5/10/19/20, student 0/9/15/16, parent 0/10/20/22', () => {
  const c = R.summary().counts;
  assert.deepEqual(c.owner, { light: 29, starter: 36, elite: 82, growth: 113 });
  assert.deepEqual(c.teacher, { light: 5, starter: 10, elite: 19, growth: 20 });
  assert.deepEqual(c.student, { light: 0, starter: 9, elite: 15, growth: 16 });
  assert.deepEqual(c.parent, { light: 0, starter: 10, elite: 20, growth: 22 });
  assert.equal(pm.ownerCount('growth'), c.owner.growth);
});
test('ACC008 school teacher has 20 entries, coaching teacher 7 menus, and every existing switch is covered', () => {
  const t = R.DATA.features.filter((f) => f.surface === 'school-teacher');
  assert.equal(t.length, 20);
  assert.deepEqual(t.filter((f) => f.switchKey).map((f) => f.switchKey).sort(), [...rp.SCHOOL_KEYS].sort());
  const c = R.DATA.features.filter((f) => f.surface === 'coaching-teacher');
  assert.deepEqual(c.map((f) => f.label), ['Dashboard', 'Batches', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Student 360']);
  const keys = new Set(c.flatMap((f) => Object.values(f.switchKeys || {})));
  assert.deepEqual([...keys].sort(), [...rp.COACH_KEYS].sort());
  assert.ok(c.every((f) => f.plan === null), 'coaching keeps its own entitlements');
});
test('ACC008 principal defaults match Principal access: fees and admissions on, payroll off', () => {
  assert.deepEqual(R.DATA.principalDefaults, { fees: true, payroll: false, admissions: true });
  assert.equal(ask('school.owner.payroll', 'principal', 'view').defaultOn, false);
  assert.equal(ask('school.owner.fees', 'principal', 'view').defaultOn, true);
  assert.equal(ask('school.owner.enquiries', 'principal', 'view').defaultOn, true);
  assert.equal(ask('school.owner.summary', 'principal', 'view').allowed, true);
  assert.equal(ask('school.owner.summary', 'principal', 'edit').reason, 'action-not-for-role', 'the principal is view only');
  assert.equal(ask('school.owner.leave-review', 'principal', 'approve').allowed, true, 'except what the rules let a principal do');
});
test('ACC009 unknown actions are refused; marking attendance gives no correction or export; marks entry cannot publish', () => {
  assert.equal(ask('school.teacher.attendance-mark', 'teacher', 'mark').allowed, true);
  for (const a of ['correct', 'export', 'delete', 'anything']) assert.equal(ask('school.teacher.attendance-mark', 'teacher', a).reason, 'unknown-action', a);
  assert.equal(ask('school.teacher.exam-marks', 'teacher', 'publish').reason, 'unknown-action');
  assert.equal(ask('school.owner.marks-review', 'teacher', 'publish').reason, 'role-not-eligible');
  assert.equal(ask('school.owner.marks-review', 'owner', 'publish').allowed, true);
  assert.equal(ask('coaching.teacher.announcements', 'teacher', 'create', 'coaching').reason, 'unknown-action', 'coaching teachers read announcements only');
  assert.equal(ask('nope.feature', 'owner', 'view').reason, 'unknown-feature');
  assert.equal(ask('school.owner.fees', 'janitor', 'view').reason, 'unknown-role');
  assert.equal(ask('school.owner.fees', 'owner', 'view', 'coaching').reason, 'wrong-institution-type');
});
test('ACC010 whose record: the server-built context decides, and a record of another school or child is refused', () => {
  const ctx = { institutionId: 'S1', uid: 'u1', classIds: ['C1'], subjectKeys: ['C1|math'], batchIds: ['B1'], studentIds: ['ST1'] };
  assert.equal(R.inScope('class', ctx, { institutionId: 'S1', classId: 'C1' }), true);
  assert.equal(R.inScope('class', ctx, { institutionId: 'S1', classId: 'C2' }), false);
  assert.equal(R.inScope('class', ctx, { institutionId: 'S2', classId: 'C1' }), false, 'same class id in another school');
  assert.equal(R.inScope('linked-child', ctx, { institutionId: 'S1', studentId: 'ST2' }), false);
  assert.equal(R.inScope('linked-child', ctx, { institutionId: 'S1', studentId: 'ST1' }), true);
  assert.equal(R.inScope('self', ctx, { institutionId: 'S1', uid: 'u2' }), false);
  assert.equal(R.inScope('batch', ctx, { institutionId: 'S1', batchId: '' }), false);
  assert.equal(R.inScope('institution', { institutionId: '' }, { institutionId: '' }), false, 'no school, no access');
  assert.equal(R.inScope('everything', ctx, { institutionId: 'S1' }), false);
  // A forged payload that claims a class: only the context counts, so claiming the class in the record does not help.
  assert.equal(R.inScope('class', { ...ctx, classIds: [] }, { institutionId: 'S1', classId: 'C1', claimedClassIds: ['C1'] }), false);
});
test('ACC011 owner-only screens and actions can never reach anyone else, even if the data is edited to say so', () => {
  for (const key of ['backup', 'plan-section', 'principal-access', 'role-perms', 'people']) {
    assert.equal(feat(key).ownerOnly, true, key);
    for (const role of ['principal', 'teacher', 'accountant', 'office']) assert.equal(ask('school.owner.' + key, role, 'view').reason, 'owner-only', key + ' ' + role);
  }
  assert.equal(ask('school.owner.fees', 'accountant', 'manage-keys').reason, 'owner-only');
  assert.equal(ask('school.owner.fees', 'principal', 'manage-keys').reason, 'owner-only');
  assert.equal(ask('school.owner.fees', 'owner', 'manage-keys').allowed, true);
  const bad = clone(); bad.features.find((f) => f.key === 'backup').roles.principal = 'on';
  assert.ok(R.validate(bad).some((e) => e.includes('owner-only screen given to principal')));
  const bad2 = clone(); bad2.features.find((f) => f.key === 'fees').deskActions.accountant.push('manage-keys');
  assert.ok(R.validate(bad2).some((e) => e.includes('owner-only action manage-keys')));
});
test('ACC012 the check refuses unknown ids, roles, actions, scopes, duplicates and colliding old names', () => {
  const cases = [
    (r) => { r.features[0].id = 'Bad Id'; }, (r) => { r.features[1].id = r.features[0].id; }, (r) => { r.features[0].plan = 'platinum'; },
    (r) => { r.features[0].roles.janitor = 'on'; }, (r) => { r.features[0].actions.fly = { scope: 'institution' }; }, (r) => { r.features[0].actions.view.scope = 'world'; },
    (r) => { r.features[0].aliases = ['school.owner.fees']; }, (r) => { r.features[0].aliases = ['fin-centre']; }, (r) => { r.schema = 2; },
    (r) => { r.features.find((f) => f.surface === 'coaching-teacher').roles.principal = 'on'; },
  ];
  for (const [i, change] of cases.entries()) { const r = clone(); change(r); assert.ok(R.validate(r).length > 0, 'case ' + i); }
});
test('ACC012 an old name gives the same entry and no extra rights', () => {
  const f = R.resolve('fin-centre');
  assert.equal(f, R.resolve('school.owner.fees'));
  assert.deepEqual(ask('fin-centre', 'accountant', 'manage-keys'), ask('school.owner.fees', 'accountant', 'manage-keys'));
  assert.equal(R.resolve('school-owner:fees'), f);
  assert.equal(R.resolve(''), null);
});
test('ACC012 the summary for screens and apps carries no typed-in counts and no tenant data', () => {
  const s = R.summary();
  assert.equal(s.ok, true);
  assert.equal(s.features.length, R.DATA.features.length);
  for (const f of s.features) assert.deepEqual(Object.keys(f).sort(), ['id', 'kind', 'label', 'plan', 'surface']);
  const src = fs.readFileSync(new URL('../functions/acc-registry.js', import.meta.url), 'utf8');
  assert.ok(!/\b(29|36|82|113)\b/.test(src), 'no count constants in the engine');
});
test('Phase 03: the server loads the registry only through plan-gate.js', () => {
  const idx = fs.readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  assert.ok(!idx.includes("require('./acc-registry")); assert.ok(idx.includes("require('./plan-gate')"));
});
