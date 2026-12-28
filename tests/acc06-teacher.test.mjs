// Access Control PDF 02, Phase 06 (ACC031-ACC035): school teacher permissions with Off / View / Manage.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as pm from '../public/plan-modules.mjs';

const require = createRequire(import.meta.url);
const rp = require('../functions/role-perms.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('ACC031 exactly the 20 existing teacher screens: 19 switches plus My assignment (always on); groups are the dashboard\'s own', () => {
  const keys = [...rp.SCHOOL_KEYS, ...rp.MANDATORY.map((m) => m[0])].sort();
  assert.deepEqual(keys, Object.keys(pm.TEACHER_MODULES).sort(), 'no extra or missing screens');
  const ui = read('public/ui.mjs'); const cats = ui.slice(ui.indexOf('const TEACHER_CATS'), ui.indexOf('const PORTAL_CATS'));
  for (const [k, , g] of rp.SCHOOL_TEACHER) if (cats.includes("'" + k + "'")) assert.match(cats, new RegExp("\\['" + g + "', \\[[^\\]]*'" + k + "'"), k + ' sits in ' + g);
});
test('ACC031 plan counts come from the registry: 5 / 10 / 19 / 20, and Live classes is Growth only', () => {
  assert.deepEqual(require('../functions/acc-registry.js').summary().counts.teacher, { light: 5, starter: 10, elite: 19, growth: 20 });
  assert.equal(pm.TEACHER_MODULES['teacher-live'], 'growth');
});
test('ACC032 three levels: Manage saves, View opens without saving, Off hides; unchanged data keeps today\'s access', () => {
  for (const k of rp.SCHOOL_KEYS) { assert.equal(rp.levelOf(undefined, 't1', k), true, k); assert.equal(rp.canWrite(undefined, 't1', k), true, k); }
  const d = { teacher: { 'teacher-homework': 'view', 'my-pay': false }, byTeacher: { t1: { 'teacher-homework': true } } };
  assert.equal(rp.levelOf(d, 't2', 'teacher-homework'), 'view'); assert.equal(rp.allowed(d, 't2', 'teacher-homework'), true, 'View opens the screen');
  assert.equal(rp.canWrite(d, 't2', 'teacher-homework'), false, 'View never saves'); assert.equal(rp.canWrite(d, 't1', 'teacher-homework'), true, 'personal Manage');
  assert.equal(rp.allowed(d, 't2', 'my-pay'), false);
});
test('ACC032 View is offered only where the screen has something to save; anything else is refused', () => {
  for (const k of ['my-pay', 'teacher-notices', 'teacher-timetable', 'teacher-calendar', 'teacher-cover', 'my-attendance']) {
    assert.equal(rp.VIEWABLE.has(k), false, k); assert.throws(() => rp.checkPerms({ [k]: 'view' }, rp.SCHOOL_KEYS), /Unknown or invalid/, k);
  }
  for (const k of ['attendance-mark', 'exam-marks', 'teacher-homework', 'leave-request', 'teacher-requests', 'checkin', 'dispute', 'teacher-studentleave']) assert.equal(rp.VIEWABLE.has(k), true, k);
  for (const bad of ['manage', 'VIEW', 1, null]) assert.throws(() => rp.checkPerms({ 'teacher-homework': bad }, rp.SCHOOL_KEYS), /Unknown or invalid/);
  assert.throws(() => rp.checkPerms({ addNotes: 'view' }, rp.COACH_KEYS), /Unknown or invalid/, 'coaching switches stay on or off');
  const d = rp.nextRecord({}, { scope: 'role', perms: { 'teacher-homework': 'view', 'exam-marks': true, 'my-pay': false } }, rp.SCHOOL_KEYS);
  assert.deepEqual(d.teacher, { 'teacher-homework': 'view', 'my-pay': false }, 'only Off and View are stored for all teachers');
  const e = rp.nextRecord(d, { scope: 'person', personId: 't1', perms: { 'teacher-homework': 'view', 'exam-marks': 'view' } }, rp.SCHOOL_KEYS);
  assert.deepEqual(e.byTeacher.t1, { 'exam-marks': 'view' }, 'a personal choice equal to the all-teachers value is not stored');
  assert.deepEqual(rp.changes(d, e, 't1', rp.SCHOOL_KEYS), { changed: ['exam-marks'], before: { 'exam-marks': true }, after: { 'exam-marks': 'view' } });
});
test('ACC033 teacher screens: Off is hidden, View shows a note, and a direct link to an Off screen shows "switched off"', () => {
  const s = read('public/sign-in.mjs');
  assert.match(s, /const teacherLevel = \(rec, uid, key\) =>/); assert.match(s, /section\.setAttribute\('data-perm-view', ''\)/);
  assert.match(s, /View only: the school owner lets you look at this screen but not save changes here\./);
  const ui = read('public/ui.mjs'); assert.match(ui, /if \(section\.hasAttribute\('data-perm-off'\)\) \{ wanted = ''; lockNotice\(section, dash, 'perm'\); return; \}/);
  assert.match(ui, /Your school owner has switched this off for you\./);
});
test('ACC034 every teacher screen that saves is checked by the database rules, and saving needs Manage', () => {
  const r = read('firestore.rules');
  assert.match(r, /function teacherFeatureOn\(key\) \{\s*return [\s\S]{0,260}\.get\(key, true\)\) == true;/, 'View and Off both refuse');
  for (const [k, , , rules, levels] of rp.SCHOOL_TEACHER) { if (levels) assert.equal(rules, true, k + ' saves, so the rules check it'); if (rules) assert.ok(r.includes("teacherFeatureOn('" + k + "')"), k); }
});
test('ACC035 the screen shows the plan counts and the always-on screen; the owner page is versioned', () => {
  const u = read('public/role-perms-ui.mjs');
  assert.match(u, /: 'Teacher'\) \+ ' screens by plan: Light '/); assert.match(u, /Always on \(the teacher\\'s home\)/); assert.match(u, /\[false, 'Off'\], \['view', 'View'\], \[true, 'Manage'\]/);
  assert.match(read('public/sign-in.mjs'), /role-perms-ui\.mjs\?v=rp-10/); assert.match(read('public/control-ui.mjs'), /role-perms-ui\.mjs\?v=rp-10/);
});
test('ACC034 a teacher removing their own item also needs Manage on that screen', () => {
  const r = read('firestore.rules');
  for (const [c, k] of [['liveClasses', 'teacher-live'], ['homework', 'teacher-homework'], ['materials', 'teacher-materials'], ['lessonPlans', 'teacher-lessons'], ['assessments', 'teacher-assessments'], ['assessmentScores', 'teacher-assessments']]) {
    const b = r.slice(r.indexOf('match /' + c + '/{')); const d = b.slice(b.indexOf('allow delete:'), b.indexOf('\n      }\n'));
    assert.ok(d.includes("od().createdBy == me() && teacherFeatureOn('" + k + "')"), c);
  }
  assert.match(r, /od\(\)\.requestedBy == me\(\) && od\(\)\.status == 'pending' && \(isActivePrincipal\(schoolId\) \|\| teacherFeatureOn\('teacher-requests'\)\)/);
});
