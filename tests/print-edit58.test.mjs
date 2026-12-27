import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
test('Student 360 print uses the plain-white print mode', () => {
  const s = rd('public/people-hub.mjs');
  assert.match(s, /function printNow\(all\)/); assert.match(s, /classList\.add\('print-target'\)/); assert.match(s, /document\.body\.classList\.add\('printing'\)/);
  assert.equal((s.match(/window\.print\(\)/g) || []).length, 1, 'only printNow calls window.print');
  assert.match(s, /ph-tabs ph-ptabs no-print/);
});
test('Edit from Student 360 opens that student in a popup', () => {
  const s = rd('public/sign-in.mjs');
  assert.match(s, /st-edit-veil/); assert.match(s, /aria-modal/); assert.match(s, /mark\.replaceWith\(studentForm\)/);
  const block = s.slice(s.indexOf("addEventListener('aziz-edit-student'"), s.indexOf("addEventListener('aziz-edit-student'") + 2500);
  assert.doesNotMatch(block, /ui-open', \{ detail: 'student-roster'/);
});
