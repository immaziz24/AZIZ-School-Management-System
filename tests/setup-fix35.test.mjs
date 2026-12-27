// Batch 35: Academic setup and years shows in Set up your school, every checklist step opens its screen, fees are reachable from Set up your school.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('moved modules are shown, checklist steps open their screen, Fees for each class sits in the setup menu', () => {
  const s = rd('public/sign-in.mjs'); const u = rd('public/ui.mjs');
  assert.match(s, /querySelectorAll\('#owner-dashboard > \.mod, #owner-dashboard #school-setup \.su-pane > \.mod'\)/);
  assert.match(s, /\['Classes are created', examData\.classes\.length > 0, 'academic-setup'\]/); assert.match(s, /\['Fees are set for this year', [^\n]+'fees'\]/);
  assert.match(s, /go\.textContent = 'Do it now →'/); assert.match(s, /function openScreen\(key\)/); assert.match(s, /Add classes now →/);
  assert.match(u, /\['fees', 'Fees for each class', 'borrow'\]/); assert.match(u, /kind === 'borrow'/); /* Batch 48: opens inside Set up your school */
  assert.match(rd('public/index.html'), /sign-in\.mjs\?v=batch-195-b43/);
});
