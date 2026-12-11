import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const src = read('public/plan-registry-admin.mjs');
const REG = JSON.parse(src.match(/const REG = (\[.*?\]);\r?\n/s)[1]);
const reg = JSON.parse(read('functions/plan-registry-v2.json'));
test('screen data matches the registry file (158 rows, same tiers)', () => {
  assert.equal(REG.length, 158);
  for (const f of reg.features) { const r = REG.find((x) => x[0] === f.id); assert.equal(r[3], f.tier); assert.equal(r[4], f.currentTier); assert.equal(r[5], f.kind); }
  assert.equal(REG.filter((r) => r[3] !== r[4]).length, 59);
});
test('screen only calls the two Feature Manager draft functions and never publishes', () => {
  const s = read('public/plan-registry-admin.mjs');
  const names = [...s.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(names)].sort(), ['adminFeatureDraftGet', 'adminFeatureDraftSave']);
  assert.ok(!/adminPlanConfigPublish|fetch\(|eval\(/.test(s));
});
test('screen is wired into Super Admin (after apply script)', () => {
  const a = read('public/admin.mjs');
  assert.match(a, /name === 'planregistry'\) \{ const m = await import\('\.\/plan-registry-admin\.mjs/);
  assert.match(read('public/admin.html'), /data-r="planregistry"/);
  assert.match(read('.htaccess'), /plan-registry-admin\\\.mjs/);
});
