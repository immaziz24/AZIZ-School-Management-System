// Batch 38: the school's Academic Setup in the coaching layout (tiles, cards, quick picks). Coaching is not changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countsFrom, nextYear, orderOf, SCHOOL_CLASSES } from '../public/academic-school.mjs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('counts, next year and class order', () => {
  const c = countsFrom({ years: ['2025-26 (2025-04-01 to 2026-03-31) - closed', '2026-27 (2026-04-01 to 2027-03-31) - active'], classes: ['5. Class 5', '8. Class 8'], sections: ['Class 8 - Section A'], subjects: ['English (ENG)', 'Maths'], mappings: ['Class 8 - English'] });
  assert.deepEqual([c.active, c.classes, c.sections, c.subjects, c.configured], ['2026-27', 2, 1, 2, 1]); assert.deepEqual(c.subjectNames, ['English', 'Maths']);
  assert.deepEqual(nextYear(['2026-27 (2026-04-01 to 2027-03-31) - active']), { label: '2027-28', startDate: '2027-04-01', endDate: '2028-03-31' });
  assert.deepEqual(nextYear([], new Date('2026-12-27')), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' });
  assert.equal(orderOf('Class 6', 3), 6); assert.equal(orderOf('LKG', 3), 1); assert.equal(orderOf('Class 9 Science', 3), 4); assert.equal(SCHOOL_CLASSES.length, 15);
});
test('wired into the school only; the coaching screen is untouched; served by the web server', () => {
  assert.match(rd('public/sign-in.mjs'), /import\('\.\/academic-school\.mjs\?v=as-1'\)\.then\(\(m\) => m\.enhanceAcademic\(\)\)/);
  assert.doesNotMatch(rd('public/academic-ui.mjs'), /academic-school/); assert.match(rd('.htaccess'), /\|academic-school\\\.mjs\|/);
  const a = rd('public/academic-school.mjs'); assert.doesNotMatch(a, /innerHTML|insertAdjacentHTML/); assert.match(a, /'aziz-open-setup', \{ detail: key \}/);
});
