import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const mod = await import('../public/plan-registry-admin.mjs');
const reg = JSON.parse(read('functions/plan-registry-v2.json'));
test('screen data matches the registry file (158 rows, same tiers)', () => {
  const rows = mod.registryRows();
  assert.equal(rows.length, 158);
  for (const f of reg.features) { const r = rows.find((x) => x.id === f.id); assert.equal(r.tier, f.tier); assert.equal(r.current, f.currentTier); }
  assert.equal(rows.filter((r) => r.differs).length, 59);
});
test('screen has no publish, deploy or server call', () => {
  const s = read('public/plan-registry-admin.mjs');
  assert.ok(!/httpsCallable|getFunctions|fetch\(|publish\(/.test(s));
});
test('screen is wired into Super Admin (after apply script)', () => {
  const a = read('public/admin.mjs');
  assert.match(a, /name === 'planregistry'\) \{ const m = await import\('\.\/plan-registry-admin\.mjs/);
  assert.match(read('public/admin.html'), /data-r="planregistry"/);
  assert.match(read('.htaccess'), /plan-registry-admin\\\.mjs/);
});
