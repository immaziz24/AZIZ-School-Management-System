import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('Batch 44: a coaching centre has no Fee Settings in Settings; old links and the Account menu open Fees & Finance on its Fee Settings tab', () => {
  const a = rd('public/academic-ui.mjs');
  assert.match(a, /inst\.type === 'coaching' \? \[\] : \[\['fees', 'Fee Settings', 'wallet'\]\]/);
  assert.match(a, /inst\.type === 'coaching' && view\.sec === 'fees'[^\n]*azFeesTab[^\n]*go\('Fees'\)/);
  assert.match(rd('public/fees-ui.mjs'), /getItem\('azFeesTab'\)/);
  assert.match(rd('public/session-guard.mjs'), /inst\.type === 'coaching' \? go\('Fee settings'[^\n]*goTo\('Fees'\)/);
  assert.match(rd('public/tuition-ui.mjs'), /academic-ui\.mjs\?v=ac-21-b44/);
  assert.match(rd('public/institution.mjs'), /fees-ui\.mjs\?v=fx-1[2-5]/);
});
