// Access Control PDF 02 Mark 04 (ACC071-ACC090): the owner's Access Control screen, history and restore, live policy refresh,
// the coverage map and the migration dry-run. The server parts run on the emulator in acc14-17-callables.emulator.test.mjs and
// acc17-migrate.emulator.test.mjs; this file checks the screen code, the wiring and the documents.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const P = require('../functions/role-policy.js');
const ui = read('public/role-perms-ui.mjs'); const si = read('public/sign-in.mjs');

test('ACC071 the screen stays owner only and inside Set up your school; no new menu item', () => {
  assert.match(read('functions/role-perms.js'), /const schoolId = await requireOwner\(request\); const data = request\.data \|\| \{\};\r?\n      \/\/ Access Control Mark 04 \(ACC081-ACC082\)/, 'history is behind the same owner check');
  assert.doesNotMatch(read('public/ui.mjs'), /'access-control'/, 'no separate Access Control menu item');
});
test('ACC072 counts: on and off among switchable screens, then locked, always on and owner only, each on its own', () => {
  assert.match(ui, /const lockedN = V\.teacherFeatures\.filter\(\(f\) => lockOf\(f\.key\)\)\.length; const editN = total - lockedN;/);
  assert.match(ui, /lockedN \? el\('span', \{\}, lockedN \+ ' locked by the plan'\)/); assert.match(ui, / \+ ' always on'\)/); assert.match(ui, / \+ ' owner only'\)/);
});
test('ACC073 search by name or ID and filters for all, on, off and locked; searching never changes a switch', () => {
  assert.match(ui, /const hit = \(f\) => !qq \|\| \(f\.name \+ ' ' \+ f\.key \+ ' ' \+ \(f\.group \|\| ''\)\)\.toLowerCase\(\)\.includes\(qq\);/);
  for (const c of ["chip('all'", "chip('on'", "chip('off'", "chip('locked'"]) assert.ok(ui.includes(c), c);
  assert.match(ui, /oninput: \(e\) => \{ q2 = e\.target\.value;/); assert.doesNotMatch(ui.slice(ui.indexOf('const vis ='), ui.indexOf('const vis =') + 400), /work\[/, 'the filter only reads');
});
test('ACC074 / ACC077 bulk changes only the screens shown, never locked or always-on ones, and says what it did', () => {
  assert.match(ui, /const ed = list\.filter\(\(f\) => !lockOf\(f\.key\)\);/); assert.match(ui, /'Turn these ' \+ shownEd \+ ' on'/); assert.match(ui, /Left out: ' \+ left \+ ' locked by the plan\./);
  assert.match(ui, /They can add, change and remove records on this screen\./, 'a warning next to Manage');
  assert.match(ui, /const onOf = \(f\) => \(f\.levels \? \(segments && lookOnlyOn \? 'view' : true\) : onVal\(f\)\);/, 'turning on a principal, family or office screen gives View, never Manage');
});
test('ACC075 / ACC080 review before save, Cancel, one save at a time, and a warning before leaving with unsaved changes', () => {
  assert.match(ui, /const reviewBox = unsaved && review \?/); assert.match(ui, /'Cancel changes'/); assert.match(ui, /const cancel = \(\) => \{ work = \{ \.\.\.base \};/);
  assert.match(ui, /const doSave = async \(data, done\) => \{ if \(busy\) return; busy = true;/); assert.match(ui, /addEventListener\('beforeunload'/);
  assert.match(ui, /el\('button', \{ type: 'button', class: 'as-save rpx-save', disabled: busy,/);
});
test('ACC076 who a role-wide change reaches is shown; ACC079 reset asks first and is a new version', () => {
  assert.match(ui, /'Applies to ' \+ V\.members \+ ' active '/); assert.match(ui, /their own settings for some screens; those stay as they are\./);
  assert.match(ui, /confirm\('Put every switch for ' \+ \(V\.roleName \|\| roleName\) \+ ' back to the default/); assert.doesNotMatch(ui, /prompt\(/, 'no reason box');
});
test('ACC078 copy: from another teacher or All teachers, or between students and parents; never assignments; left-out entries are listed', () => {
  assert.match(ui, /async function copyIn\(src\)/); assert.match(ui, /skipped\.push\(\{ key: f\.key, why: 'locked' \}\)/); assert.match(ui, /Classes, subjects and batches are never copied/);
  assert.match(si, /copyFrom: other \? \{ list: \[\{ id: 'copy-' \+ other/); assert.doesNotMatch(read('public/control-ui.mjs'), /copyFrom/, 'coaching is never a copy source for a school');
  assert.deepEqual(P.cleanMeta({ copiedFrom: 'Students', skipped: [{ key: 'portal-fees', why: 'unknown' }, { key: 'X', why: 'locked' }] }), { copiedFrom: 'Students', skipped: [{ key: 'portal-fees', why: 'unknown' }] });
  assert.deepEqual(P.cleanMeta('nope'), {}); assert.deepEqual(P.cleanMeta({ restoredFrom: -1 }), {});
});
test('ACC081-ACC083 history with filters and pages, CSV export safe for spreadsheets, restore as a new version that skips locked screens', () => {
  assert.match(ui, /async function openHistory\(f\)/); assert.match(ui, /'Download CSV'/); assert.match(ui, /'Restore this version'/);
  assert.match(ui, /\/\^\[=\+\\-@\]\/\.test\(t\)/, 'cells that start like a formula are made safe');
  assert.match(ui, /Saving makes it a new version\./); assert.match(ui, /if \(lockOf\(f\.key\)\) \{ if \(v !== INHERIT && v !== resolved\(f\.key\)\) skipped\.push\(\{ key: f\.key, why: 'locked' \}\); continue; \}/);
  for (const r of ['teacher', 'principal', 'student', 'parent', 'accountant', 'admission']) assert.ok(P.HISTORY_TARGET[r], r);
  assert.match(read('functions/role-policy.js'), /r\.kind === 'permission-changed' && r\.source === 'server'/, 'only entries the server wrote');
  assert.equal((si.match(/history: \(filter\) => /g) || []).length, 3, 'teacher, principal/family and office tabs');
});
test('ACC084 preview stays read-only and individual denial stays enforced by the server', () => {
  assert.match(read('functions/role-perms.js'), /a read-only preview of what the teacher would get\. It saves nothing and grants nothing\./);
  assert.match(read('functions/index.js'), /teacherMayWrite\(ctx\)/);
});
test('ACC087 an open principal, family or teacher tab follows the owner\'s switches live and closes a screen that is switched off', () => {
  assert.match(si, /policyStop\.push\(onSnapshot\(doc\(ref, 'settings', path\)/); assert.match(si, /live\('principalPolicy',/); assert.match(si, /live\('familyPolicy',/);
  assert.match(si, /policyStop\.push\(onSnapshot\(doc\(ref, 'settings', 'rolePermissions'\)/); assert.match(si, /function closeIfSwitchedOff\(\)/);
  assert.match(si, /const request = \+\+schoolRequest; stopPolicy\(\);/, 'switching school stops the old listeners');
  assert.match(si, /function clearPolicyMarks\(\)/, 'a screen switched back on shows again');
});
test('ACC086 the coverage map covers every registry entry and the document is up to date', async () => {
  const { coverage } = await import('../scripts/acc-coverage-map.mjs'); const rows = coverage();
  assert.equal(rows.filter((r) => r.kind === 'UNMAPPED').length, 0, rows.filter((r) => r.kind === 'UNMAPPED').map((r) => r.id).join(', '));
  assert.equal(rows.filter((r) => r.id.startsWith('school.') || r.id.startsWith('coaching.')).length, require('../functions/acc-registry.json').features.length);
  for (const r of rows) assert.ok(r.guard && r.test, r.id + ' has a guard and a test');
  const doc = read('docs/access-control/coverage-map.md'); for (const r of rows) assert.ok(doc.includes('| ' + r.id + ' |'), r.id + ' in the document (run node scripts/acc-coverage-map.mjs --write)');
});
test('ACC088-ACC090 dry-run, release notes and tracker; nothing is marked Completed', () => {
  assert.match(read('scripts/acc-migrate-dryrun.mjs'), /add --read-only to confirm a read-only run/);
  const notes = read('docs/access-control/phase14-17-release.md'); for (const t of ['Rollback', 'Changed files', 'Known limits', 'Owner approval', 'Android']) assert.ok(notes.includes(t), t);
  const tr = read('docs/access-control/tracker.md'); for (let i = 71; i <= 90; i++) assert.match(tr, new RegExp('ACC0' + i + '[^\\n]*Implemented'), 'ACC0' + i);
  assert.doesNotMatch(tr.split('\n').filter((l) => /ACC0(7[1-9]|8\d|90)/.test(l)).join('\n'), /\| Completed/, 'never Completed before the owner checks it live');
});
test('Batch 83 copy says plainly when nothing changes, messages show next to the tools, search finds groups, history refreshes after a save', () => {
  assert.match(ui, /say\(src\.label \+ verb \+ ' the same switches as ' \+ tgt \+ ', so nothing changed\.'/);
  assert.match(ui, /toolsBox\(\), topMsg, histBox\(\),/); assert.match(ui, /\(f\.name \+ ' ' \+ f\.key \+ ' ' \+ \(f\.group \|\| ''\)\)/);
  assert.match(ui, /say\(done, true\); if \(hist\) openHistory\(hist\.f\); \}/);
});
test('Batch 84 the Copy from choice stays shown, the Teacher tab (school and coaching) uses the same switches, and a refresh stays on the open tab', () => {
  assert.match(ui, /el\('option', \{ value: x\.id, selected: copySel === x\.id \}, x\.label\)/); assert.match(ui, /const cancel = \(\) => \{ work = \{ \.\.\.base \}; meta = null; copySel = '';/);
  assert.match(si, /segments: true, noun: 'teacher', lookOnlyOn: false,/); assert.match(read('public/control-ui.mjs'), /segments: true, noun: 'teacher', lookOnlyOn: false,/);
  assert.match(ui, /'Same as ' \+ roleName\) : null,/, 'one teacher can follow All teachers again');
  assert.match(si, /sessionStorage\.setItem\('aziz-rp-tab', role\)/); assert.match(si, /lastTab = sessionStorage\.getItem\('aziz-rp-tab'\) \|\| 'teacher'/);
  assert.match(si, /if \(t && t\.dataset\.role !== 'teacher'\) mountRoleBox\(t\.dataset\.role\);/);
});
