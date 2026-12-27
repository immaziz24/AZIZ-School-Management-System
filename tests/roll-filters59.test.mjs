import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
test('Fees & Finance students rows carry the roll number and parent phone', () => {
  const s = rd('functions/school-finance.js');
  assert.match(s, /collection|enrollments'\)\.where\('yearId', '==', year\.id\)\.get\(\)/); assert.match(s, /rollNo: rollOf\.get\(s\.studentId\)/); assert.match(s, /guardianPhone: String\(st\.guardianPhone/);
  const f = rd('public/fin-centre.mjs');
  assert.match(f, /'Roll ' \+ r\.rollNo/); assert.match(f, /'Parent: ' \+ r\.guardianName/); assert.match(f, /'Section', 'Roll', 'Parent'/);
});
test('Student profiles filter by class, section and roll, search box kept', () => {
  const s = rd('public/people-hub.mjs');
  assert.match(s, /'aria-label': 'Section'/); assert.match(s, /'aria-label': 'Roll number'/); assert.match(s, /Search by name, ID, email or class/);
  assert.match(s, /\(!sv \|\| x\.section === sv\) && \(!rv \|\| String\(x\.rollNo\) === rv\)/);
});
