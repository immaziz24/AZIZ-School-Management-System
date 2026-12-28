// Batch 67: the shared teacher permission engine (pure checks) and the screens that use it.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module';
const rp = createRequire(import.meta.url)('../functions/role-perms.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
test('default ON, the setting for all teachers, then one teacher\'s exception wins', () => {
  assert.equal(rp.allowed(null, 't1', 'exam-marks'), true);
  const d = { teacher: { 'exam-marks': false }, byTeacher: { t1: { 'exam-marks': true }, t2: { 'my-pay': false } } };
  assert.equal(rp.allowed(d, 't1', 'exam-marks'), true); assert.equal(rp.allowed(d, 't2', 'exam-marks'), false); assert.equal(rp.allowed(d, 't2', 'my-pay'), false); assert.equal(rp.allowed(d, 't3', 'my-pay'), true);
  assert.deepEqual(rp.effective(d, 't1', ['exam-marks', 'my-pay']), { 'exam-marks': { on: true, level: true, from: 'person' }, 'my-pay': { on: true, level: true, from: 'default' } });
});
test('saving: unknown keys dropped, only OFF stored for the role, only real differences stored for one teacher, reset removes them', () => {
  let d = rp.nextRecord({}, { scope: 'role', perms: { 'exam-marks': false, 'teacher-live': true, hack: false } }, rp.SCHOOL_KEYS);
  assert.deepEqual(d.teacher, { 'exam-marks': false });
  d = rp.nextRecord(d, { scope: 'person', personId: 't1', perms: { 'exam-marks': false, 'teacher-live': false } }, rp.SCHOOL_KEYS);
  assert.deepEqual(d.byTeacher.t1, { 'teacher-live': false }, 'exam-marks already off for all');
  d = rp.nextRecord(d, { scope: 'person', personId: 't1', reset: true }, rp.SCHOOL_KEYS); assert.equal(d.byTeacher.t1, undefined);
  assert.throws(() => rp.nextRecord({}, { scope: 'person', personId: '../x' }, rp.SCHOOL_KEYS), /Choose a teacher/);
});
test('the two old coaching switches keep their names', () => {
  assert.ok(rp.COACH_KEYS.includes('viewProfile') && rp.COACH_KEYS.includes('addNotes'));
  for (const k of ['attendance', 'timetable', 'exams', 'announcements']) assert.ok(rp.COACH_KEYS.includes(k));
});
test('school wiring: screen in Set up your school, owner only, teacher screens hidden when off, rules read the record, tiles ignore switched-off screens', () => {
  const s = rd('public/sign-in.mjs'); assert.match(s, /'schoolRolePerms'/); assert.match(s, /applyTeacherPerms\(user\.uid, request, schoolRef\)/); assert.match(s, /\[data-perm-off\]\{display:none!important\}/);
  for (const [k] of rp.SCHOOL_TEACHER) assert.ok(s.includes("'" + k + "'"), k);
  assert.match(rd('public/ui.mjs'), /\['role-perms', 'Role permissions'\]/); assert.match(rd('public/ui.mjs'), /!m\.hasAttribute\('data-perm-off'\)/);
  assert.match(rd('public/index.html'), /<section id="role-perms"/);
  const r = rd('firestore.rules'); for (const [k, , , rules] of rp.SCHOOL_TEACHER) if (rules) assert.ok(r.includes("teacherFeatureOn('" + k + "')"), 'rules check ' + k);
  assert.match(r, /match \/settings\/rolePermissions \{\n\s+allow get:/); assert.match(rd('.htaccess'), /role-perms-ui\\\.mjs/);
  assert.match(rd('functions/index.js'), /exports\.schoolRolePerms = onCall/);
});
test('coaching wiring: menu follows the switches, server refuses switched-off screens, Control Centre uses the shared screen', () => {
  assert.match(rd('public/institution.mjs'), /inst\.teacherPerms\[PERM_OF\[n\]\] !== false/);
  assert.match(rd('functions/index.js'), /rolePermsLib\.COACH_KEYS\.includes\(feature\)/);
  assert.match(rd('public/control-ui.mjs'), /mountRolePerms\(tBox/);
});
test('Batch 68: a teacher without a name or email is shown readably, never just "Teacher"', () => {
  assert.equal(rp.readableId('demo-anita-das'), 'Anita Das'); assert.equal(rp.readableId('I4Mmba5fzQYgHOLjxShpwnCPDSH3'), 'Teacher account I4Mmba5f');
  assert.match(rd('functions/role-perms.js'), /\/invitations\/' \+ t\.inviteId/);
});
