// Access Control PDF 02 Phases 07-09 (ACC036-ACC050) without an emulator: the shared engine, the coaching screens and the owner screen.
// The same checks on the real function code and rules are in acc07-09-callables.emulator.test.mjs and acc09-scope.emulator.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rp = require('../functions/role-perms.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const reg = require('../functions/acc-registry.json');

test('ACC036 coaching uses the same engine and the registry\'s seven teacher menu items', () => {
  const menu = reg.features.filter((f) => f.surface === 'coaching-teacher');
  assert.deepEqual(menu.map((f) => f.key), ['Dashboard', 'Batches', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Student 360']);
  assert.deepEqual(menu.filter((f) => f.mandatory).map((f) => f.key), rp.COACH_MANDATORY.map((m) => m[0]), 'always-on items match the registry');
  const keysOf = menu.flatMap((f) => Object.values(f.switchKeys || {})); assert.deepEqual(keysOf.sort(), [...rp.COACH_KEYS].sort(), 'no registry conflict: every switch is a registry switch');
  // View is offered exactly where the registry lists a saving action
  for (const f of menu.filter((x) => x.switchKeys && x.switchKeys.all)) assert.equal(rp.VIEWABLE.has(f.switchKeys.all), Object.keys(f.actions).some((a) => a !== 'view'), f.key);
  assert.match(read('public/institution.mjs'), /const NAV = \{[\s\S]*teacher: \['Dashboard', 'Batches', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Student 360'\]/);
});
test('ACC037 Student 360 keeps its two switches as its two actions; nothing is migrated and normalising twice changes nothing', () => {
  const s360 = reg.features.find((f) => f.id === 'coaching.teacher.student-360'); assert.deepEqual(s360.switchKeys, { view: 'viewProfile', note: 'addNotes' });
  const legacy = { byTeacher: { 'TC-A1': { viewProfile: false, addNotes: true }, 'TC-B2': { addNotes: false } } };
  const once = rp.normalize(legacy, rp.COACH_KEYS); assert.deepEqual(once, { teacher: {}, byTeacher: legacy.byTeacher }); assert.deepEqual(rp.normalize(once, rp.COACH_KEYS), once);
  assert.equal(rp.allowed(legacy, 'TC-A1', 'viewProfile'), false); assert.equal(rp.allowed(legacy, 'TC-A1', 'addNotes'), true); assert.equal(rp.allowed(legacy, 'TC-B2', 'viewProfile'), true);
  const ix = read('functions/index.js');
  assert.match(ix, /s360Call\('tuitionStudentNoteHide', \['owner', 'teacher'\], async \(c, d\) => \{ if \(!\(await control10\.teacherAllowed\(c, 'addNotes'\)\)\)/);
  assert.match(ix, /s360Call\('tuitionStudentFind'[^\n]*teacherAllowed\(c, 'viewProfile'\)\)[^\n]*teacherAllowed\(c, 'addNotes'\)\)/);
});
test('ACC038 coaching: View opens, saving needs Manage; the teacher screens show a note and a direct link to an Off screen says why', () => {
  const ix = read('functions/index.js');
  assert.match(ix, /permLevel = rolePermsLib\.levelOf\(/); assert.match(ix, /if \(permLevel === false\) throw new HttpsError\('permission-denied'/);
  for (const name of ['tuitionAttendanceMark', 'coachingExamSave', 'coachingMarksSave']) {
    const b = ix.slice(ix.indexOf('exports.' + name + ' = onCall')); assert.match(b.slice(0, b.indexOf('\n', b.indexOf('require'))), /teacherMayWrite\(ctx\)/, name);
  }
  const ui = read('public/institution.mjs');
  assert.match(ui, /const offWanted = isTeacher && !nav\.includes\(current\) && NAV\.teacher\.includes\(current\)/); assert.match(ui, /is switched off for you\./);
  assert.match(ui, /inst\.teacherLevels\[PERM_OF\[current\]\] === 'view'/); assert.match(ui, /View only: the owner lets you look at this screen but not save changes here\./);
});
test('ACC039/ACC048 a teacher reaches a batch only through the batch\'s teacher list or a named class: never an empty name, never centre-wide', () => {
  const ix = read('functions/index.js'); const src = ix.slice(ix.indexOf('const canReachBatch = '), ix.indexOf('\n', ix.indexOf('const canReachBatch = ') + 200) + 1);
  const canReachBatch = new Function('return ' + src.slice(src.indexOf('(ctx, batch) =>'), src.lastIndexOf(';')))(); // eslint-disable-line no-new-func
  const t = (id, classes) => ({ role: 'teacher', teacherId: id, teacherClasses: classes });
  assert.equal(canReachBatch(t('TC-1', []), { teacherIds: ['TC-1'], className: 'Class 9' }), true);
  assert.equal(canReachBatch(t('TC-1', ['Class 9']), { teacherIds: [], className: 'Class 9' }), true, 'a named class of theirs');
  assert.equal(canReachBatch(t('TC-2', ['']), { teacherIds: [], className: '' }), false, 'empty class name never matches');
  assert.equal(canReachBatch(t('TC-2', [undefined]), { teacherIds: [] }), false); assert.equal(canReachBatch(t('', []), { teacherIds: [''] }), false, 'no id, no match');
  assert.equal(canReachBatch(t('TC-1', []), { teacherIds: ['TC-9'], className: 'Class 9' }), false); assert.equal(canReachBatch({ role: 'owner' }, {}), true);
});
test('ACC042 one teacher: explicit allow and deny are stored as given, left out means "same as all teachers"; the old full list still works', () => {
  const cur = { teacher: { exams: 'view' }, byTeacher: { 'TC-B2': { attendance: false } } };
  const e = rp.nextRecord(cur, { scope: 'person', personId: 'TC-A1', explicit: true, perms: { exams: true, timetable: false, attendance: true } }, rp.COACH_KEYS);
  assert.deepEqual(e.byTeacher['TC-A1'], { exams: true, timetable: false, attendance: true }); assert.deepEqual(e.byTeacher['TC-B2'], { attendance: false }, 'another teacher untouched');
  assert.deepEqual(e.teacher, cur.teacher, 'all-teachers setting untouched');
  assert.equal(rp.nextRecord(e, { scope: 'person', personId: 'TC-A1', explicit: true, perms: {} }, rp.COACH_KEYS).byTeacher['TC-A1'], undefined, 'nothing left = no exceptions');
  const old = rp.nextRecord(cur, { scope: 'person', personId: 'TC-A1', perms: { exams: 'view', timetable: false } }, rp.COACH_KEYS); assert.deepEqual(old.byTeacher['TC-A1'], { timetable: false }, 'old diff mode');
  const ef = rp.effective(e, 'TC-A1', rp.COACH_KEYS); assert.deepEqual([ef.exams.from, ef.announcements.from], ['person', 'default']);
});
test('ACC043 preview uses the same evaluator and returns exactly what the saved record gives', () => {
  const cur = { teacher: { attendance: 'view' } }; const draft = { scope: 'person', personId: 'TC-A1', explicit: true, perms: { attendance: true, exams: false } };
  const pv = rp.preview(cur, draft, rp.COACH_KEYS); const saved = rp.nextRecord(cur, draft, rp.COACH_KEYS);
  assert.deepEqual(pv.perms, rp.effective(saved, 'TC-A1', rp.COACH_KEYS)); assert.deepEqual(cur, { teacher: { attendance: 'view' } }, 'the input is not changed');
  assert.throws(() => rp.preview(cur, { ...draft, perms: { attendance: 'maybe' } }, rp.COACH_KEYS), /Unknown or invalid/);
  const rr = read('functions/role-perms.js'); assert.match(rr, /if \(data\.action === 'preview'\) \{/); assert.match(rr, /locked: true, on: false, level: false/);
  assert.match(read('functions/index.js'), /ctrlCall10\('tuitionPermsGet', \(c, d\) => \(d && d\.preview === true \? control10\.permsPreview\(c, d\) : control10\.permsGet\(c\)\)\)/);
});
test('ACC044/ACC045 saves return the server receipt; the owner screen shows it, lists unsaved choices after a conflict, and resets one teacher only', () => {
  const c10 = read('functions/control10.js'); assert.match(c10, /out\.receipt = receipt; \/\* ACC044 \*\/ if \(req\.scope === 'person'/); assert.match(c10, /return out;\r?\n/);
  assert.match(read('functions/role-perms.js'), /return \{ \.\.\.\(await view\(schoolId\)\), receipt \};/);
  const u = read('public/role-perms-ui.mjs');
  assert.match(u, /'Saved as version ' \+ r\.revision/); assert.match(u, /Your unsaved choices were:/); assert.match(u, /explicit: true, perms: Object\.fromEntries\(Object\.entries\(work\)\.filter\(\(\[, v\]\) => v !== INHERIT\)\)/);
  assert.match(u, /doSave\(\{ scope: 'person', personId: p\.uid, reset: true \}/);
  const reset = rp.nextRecord({ teacher: { timetable: false }, byTeacher: { a: { exams: false }, b: { attendance: false } } }, { scope: 'person', personId: 'a', reset: true }, rp.COACH_KEYS);
  assert.deepEqual(reset, { teacher: { timetable: false }, byTeacher: { b: { attendance: false } } });
});
test('ACC041/ACC047 the owner screen has a teacher search and shows assigned classes, subjects or batches with a link to change them there', () => {
  const u = read('public/role-perms-ui.mjs'); assert.match(u, /placeholder: 'Find a teacher'/); assert.match(u, /'Teaches: '/); assert.match(u, /'Class teacher of: '/); assert.match(u, /'Batches: '/);
  assert.match(u, /none yet, so this teacher sees no students/);
  assert.match(read('public/sign-in.mjs'), /scopeLink: \{ label: 'Change in Teacher Assignment', open: \(t\) => \{ openScreen\('h-teacher-assignment'\)/);
  assert.match(read('public/control-ui.mjs'), /scopeLink: typeof go === 'function' \? \{ label: 'Change in Teachers \\u2192 Assign to batches', open: \(\) => go\('Teachers'\) \}/);
  assert.match(read('functions/control10.js'), /teachers\.filter\(\(t\) => !\['removed', 'inactive'\]\.includes\(t\.status\)\)/);
});
test('ACC049 a refusal about a lost batch or a switched-off screen clears the kept answers and reads the teacher\'s access again', () => {
  const ui = read('public/institution.mjs');
  assert.match(ui, /const LOST = \/not assigned to you\|not in your batch\|switched this off\|View only\//); assert.match(ui, /kept\.clear\(\); refreshAccess\(\)/);
  assert.match(ui, /x\.tenantId === inst\.tenantId && x\.role === 'teacher'/, 'ACC050: the same workspace only');
});
test('Batch 75 versions: the new owner screen and coaching pages load fresh', () => {
  assert.match(read('public/sign-in.mjs'), /role-perms-ui\.mjs\?v=rp-11/); assert.match(read('public/control-ui.mjs'), /role-perms-ui\.mjs\?v=rp-11/);
  assert.match(read('public/institution.mjs'), /control-ui\.mjs\?v=ct-12/); assert.match(read('public/institution.html'), /institution\.mjs\?v=tc-123-sa09/);
  assert.match(read('public/index.html'), /sign-in\.mjs\?v=batch-201-sa09/);
});
test('Batch 75 deploy: every changed coaching call goes through institutionApi, so the gateway is part of the deploy', () => {
  const ix = read('functions/index.js'); const re = new Function('return ' + /const GATEWAY_NAME = (\/.*\/[a-z]*);/.exec(ix)[1])(); // eslint-disable-line no-new-func
  for (const n of ['tuitionPermsGet', 'tuitionPermsSave', 'tuitionAttendanceMark', 'coachingExamSave', 'coachingMarksSave', 'tuitionStudentNoteHide', 'tuitionStudentFind', 'resolveMyInstitutions']) assert.ok(re.test(n), n);
  assert.match(read('public/institution.mjs'), /httpsCallable\(fns, 'institutionApi'\)/);
  assert.match(read('docs/access-control/phase07-09-teachers.md'), /`institutionApi`\. \*\*Required:\*\*/);
});
