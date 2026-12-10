import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const s = fs.readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
test('index.js has Phase 06 wiring', () => {
  assert.ok(s.includes('phase06-wired'));
  assert.ok(s.includes("'past_due', 'grace'"));
  assert.ok(s.includes("billing/snapshot"));
  assert.ok(s.includes("status: 'suspended'"));
});
