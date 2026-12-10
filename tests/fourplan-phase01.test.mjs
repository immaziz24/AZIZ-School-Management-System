import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const csv = fs.readFileSync(new URL('../docs/fourplan-phase01-ledger.csv', import.meta.url), 'utf8').trim().split(/\r?\n/);
const head = csv[0].split(',');
const rows = csv.slice(1).map((l) => { const o = {}; const c = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '')); head.forEach((h, i) => { o[h] = c[i]; }); return o; });
test('ledger has 158 unique IDs 001-158', () => {
  assert.equal(rows.length, 158);
  assert.equal(new Set(rows.map((r) => r.ID)).size, 158);
  for (let i = 1; i <= 158; i++) assert.ok(rows.find((r) => r.ID === String(i).padStart(3, '0')));
});
test('Rev 2 plan coverage is 45/70/136/158', () => {
  const n = (t) => rows.filter((r) => r.PDF_tier === t).length;
  const L = n('Light'), S = n('Starter'), E = n('Elite'), G = n('Growth');
  assert.deepEqual([L, L + S, L + S + E, L + S + E + G], [45, 70, 136, 158]);
});
test('nothing is marked Verified before Phase 09', () => {
  assert.equal(rows.filter((r) => /verified$/i.test(r.Status) && r.Status !== 'Unverified').length, 0);
});
test('Light parent/student access is denied except public or background', () => {
  for (const r of rows) for (const k of ['Parent_Light', 'Student_Light']) assert.match(r[k], /^(-|P|B)$/);
});
test('Phase 01 docs exist', () => {
  for (const f of ['audit', 'inventory', 'migration-rollback', 'tier-differences']) assert.ok(fs.existsSync(new URL(`../docs/fourplan-phase01-${f}.md`, import.meta.url)));
});
