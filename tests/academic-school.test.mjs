// Batch 38: the school's Academic Setup in the coaching layout (tiles, cards, quick picks). Coaching is not changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countsFrom, byNatural, orderOf, SCHOOL_CLASSES, COMMON_SUBJECTS } from '../public/academic-school.mjs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('counts, next year and class order', () => {
  const c = countsFrom({ years: ['2025-26 (2025-04-01 to 2026-03-31) - closed', '2026-27 (2026-04-01 to 2027-03-31) - active'], classes: ['5. Class 5', '8. Class 8'], sections: ['Class 8 - Section A'], subjects: ['English (ENG)', 'Maths'], mappings: ['Class 8 - English'] });
  assert.deepEqual([c.active, c.classes, c.sections, c.subjects, c.configured], ['2026-27', 2, 1, 2, 1]); assert.deepEqual(c.subjectNames, ['English', 'Maths']);
  assert.equal(c.usedIn('English'), 1); assert.equal(c.usedIn('Maths'), 0);
  const coaching = /export const ALL_SUBJECTS = (\[[^\]]+\])/.exec(rd('public/academic-ui.mjs'))[1]; for (const x of JSON.parse(coaching.replace(/'/g, '"'))) assert.ok(COMMON_SUBJECTS.includes(x), 'school has the coaching subject ' + x);
  assert.doesNotMatch(rd('public/academic-school.mjs'), /Fill the next year/);
  assert.equal(orderOf('Nursery', 3), 1); assert.equal(orderOf('LKG', 3), 2); assert.equal(orderOf('UKG', 3), 3); assert.equal(orderOf('Class 1', 3), 4); assert.equal(orderOf('Class 12', 3), 15); assert.ok(orderOf('Class 9 Science', 3) >= 16); assert.equal(SCHOOL_CLASSES.length, 15);
});
test('wired into the school only; the coaching screen is untouched; served by the web server', () => {
  assert.match(rd('public/sign-in.mjs'), /import\('\.\/academic-school\.mjs\?v=as-[67]'\)\.then\(\(m\) => m\.enhanceAcademic\(\{/);
  assert.doesNotMatch(rd('public/academic-ui.mjs'), /academic-school/); assert.match(rd('.htaccess'), /\|academic-school\\\.mjs\|/);
  const a = rd('public/academic-school.mjs'); assert.doesNotMatch(a, /innerHTML|insertAdjacentHTML/); 
});

test('Batch 40: tick boxes that untick, mapping Remove buttons, templates and admission inside Academic Setup', () => {
  const a = rd('public/academic-school.mjs'); assert.match(a, /role: 'checkbox'/); assert.doesNotMatch(a, /untick\('class'|untick\('subject'|requestSubmit\(\)/, 'no saving on a single tap'); assert.match(a, /untick\('mapping'/); assert.match(a, /saveBar\('class', 'classes'\)/); assert.match(a, /saveBar\('subject', 'subjects'\)/); assert.match(a, /Leave without saving\?/);
  assert.match(a, /\['templates', 'setup-curriculum'/); assert.match(a, /\['prefs', 'setup-admission'/); assert.doesNotMatch(a, /aziz-open-setup/);
  const items = /const SETUP_ITEMS = \[([\s\S]*?)\n\];/.exec(rd('public/ui.mjs'))[1]; assert.doesNotMatch(items, /'setup-curriculum'|'setup-admission'/, 'not in the Set up your school menu any more');
  assert.match(rd('public/sign-in.mjs'), /restoreCall\('schoolSetup', \{ action: 'academicRemove', kind, id \}\)/); assert.match(rd('public/sign-in.mjs'), /restoreCall\('schoolSetup', \{ action: 'academicApply', kind, add, remove \}\)/);
});

test('Batch 42: the mapping screen has everything the coaching one has', () => {
  const a = rd('public/academic-school.mjs'); const c = rd('public/academic-ui.mjs');
  for (const k of ["'Search subjects'", "'Select all'", "'Clear'", "'Apply template…'", "'No templates yet'", "'Save changes'", "'Copy to classes'", "'Save as template'", "'Add it to the subject library'", "' selected'", "'Not configured'", "'Copy subjects to classes'", "'Target classes'", 'replaces ', "'A class can have up to '", 'New students in '])
    { assert.ok(a.includes(k), 'school has ' + k); }
  assert.ok(c.includes("'Copy to classes'") && c.includes("'Save as template'"), 'the coaching screen is unchanged');
  assert.match(a, /call\('mappingSet', \{ classIds: \[cls\], subjectIds: \[\.\.\.working\], mode: 'replace' \}\)/); assert.match(a, /call\('templatesSave'/);
  assert.match(rd('public/sign-in.mjs'), /call: \(action, data\) => restoreCall\('schoolSetup', \{ action, \.\.\.\(data \|\| \{\}\) \}\)/);
});

test('Batch 43: classes sort like Classes offered (Nursery, LKG, UKG, Class 1 … Class 12, then others), whatever their saved order', () => {
  const list = [{ name: 'Class 1', order: 1 }, { name: 'LKG', order: 1 }, { name: 'Class 10', order: 10 }, { name: 'Nursery', order: 1 }, { name: 'Class 9 Science', order: 5 }, { name: 'UKG', order: 1 }, { name: 'Class 2', order: 2 }];
  assert.deepEqual(list.sort(byNatural).map((x) => x.name), ['Nursery', 'LKG', 'UKG', 'Class 1', 'Class 2', 'Class 10', 'Class 9 Science']);
  assert.match(rd('public/academic-school.mjs'), /D\.classes\.sort\(byNatural\)/);
});
