import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('Batch 45: the module home has no "Set up your school" category; its parts open only from the ⚙️ button (search still finds them)', () => {
  const u = rd('public/ui.mjs');
  assert.ok(!/\['Set up your school', \[/.test(u), 'category removed');
  assert.match(u, /const inSetup = \(section\) => !!\(catList && \(section\.closest\('\.su-pane'\) \|\| SETUP_ALL\.has\(keyOf\(section\)\)\)\)/);
  assert.match(u, /const shown = words \? counted : counted\.filter\(\(section\) => !inSetup\(section\)\)/);
  assert.match(u, /su-cta/);
  assert.match(rd('public/index.html'), /ui\.mjs\?v=batch-10[67]-b(50|67|7[46])/);
});

test('Batch 46: the All count still includes the Set up your school parts', () => {
  const u = rd('public/ui.mjs');
  assert.match(u, /const counted = modules\.filter\(\(section\) => !section\.hasAttribute\('data-notile'\)/);
  assert.match(u, /openCount\(name === 'All' \? counted : name === FAV_NAME/);
  assert.match(u, /const SETUP_ALL = new Set\(SETUP_ITEMS\.map\(\(x\) => x\[0\]\)\)/);
});
