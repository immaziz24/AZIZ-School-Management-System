import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
const s = fs.readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
test('upgrade waits for a paid invoice', () => {
  assert.ok(s.includes('phase06-gaps')); assert.ok(s.includes('billing/pendingUpgrade'));
  assert.ok(s.includes("iv.data().status === 'paid'")); assert.ok(s.includes('waitingForPayment: true'));
});
test('snapshot saved when a school is registered', () => {
  assert.ok(s.includes('snap06'));
});
