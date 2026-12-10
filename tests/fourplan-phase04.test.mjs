import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const fm = require('../functions/featuremgr.js');
const reg = require('../functions/plan-registry.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
class HE extends Error { constructor(c, m) { super(m); this.code = c; } }
const mkdb = () => { const store = {}; const ref = (p) => ({ get: async () => ({ exists: p in store, data: () => store[p] }) , _p: p });
  return { store, doc: ref, runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r, v) => { store[r._p] = v; } }) }; };
const api = (db, admin = true) => fm.makeFeatureManagerApi({ db, requirePlatformAdmin: async () => { if (!admin) throw new HE('permission-denied', 'no'); return { uid: 'u', email: 'e' }; }, adminAudit: async () => {}, now: () => 1, HttpsError: HE });

test('default draft equals Rev 2 and counts 45/70/136/158', async () => {
  const v = await api(mkdb()).get({});
  assert.deepEqual(v.counts, [45, 70, 136, 158]); assert.deepEqual(v.errors, []); assert.equal(v.published, false); assert.equal(v.rows.length, 158);
});
test('saved draft persists and reload restores it', async () => {
  const db = mkdb(); const a = api(db);
  const movable = reg.registry.features.find((f) => f.kind === 'school' && f.tier === 'starter');
  const out = await a.save({ data: { tiers: { [movable.id]: 'elite' } } });
  assert.equal(out.revision, 1); assert.equal(out.changed.length, 1);
  const again = await a.get({});
  assert.equal(again.rows.find((r) => r.id === movable.id).tier, 'elite'); assert.equal(again.counts[1], 69);
});
test('unauthorized users cannot read or edit', async () => {
  const a = api(mkdb(), false);
  await assert.rejects(a.get({}), (e) => e.code === 'permission-denied');
  await assert.rejects(a.save({ data: { tiers: {} } }), (e) => e.code === 'permission-denied');
});
test('validation errors are actionable', async () => {
  const a = api(mkdb());
  const mand = reg.registry.features.find((f) => f.kind === 'mandatory');
  await assert.rejects(a.save({ data: { tiers: { [mand.id]: 'growth' } } }), (e) => e.code === 'invalid-argument' && /must stay in every plan/.test(e.message));
  const plat = reg.registry.features.find((f) => f.kind === 'platform' && f.tier !== 'growth');
  await assert.rejects(a.save({ data: { tiers: { [plat.id]: 'growth' } } }), (e) => /AZIZ-only/.test(e.message));
  await assert.rejects(a.save({ data: { tiers: { 999: 'light' } } }), (e) => /Unknown feature/.test(e.message));
  await assert.rejects(a.save({ data: { tiers: { 1: 'gold' } } }), (e) => /choose Light/.test(e.message));
  await assert.rejects(a.save({ data: { tiers: [] } }), (e) => e.code === 'invalid-argument');
});
test('dependency check: prerequisites in a higher plan warn, cycles are rejected', () => {
  const t = fm.merge({});
  const c = fm.check(t, { 33: [32] }); // 33 (Light) needs 32
  assert.ok(Array.isArray(c.warnings));
  t[32] = 'growth'; t[33] = 'light';
  assert.match(fm.check(t, { 33: [32] }).warnings[0], /needs 032/);
  assert.ok(fm.findCycle({ 1: [2], 2: [1] }));
  assert.match(fm.check(fm.merge({}), { 1: [2], 2: [1] }).errors[0], /circle/);
});
test('saving never publishes: no live plan or school record is written', async () => {
  const db = mkdb(); await api(db).save({ data: { tiers: {} } });
  assert.deepEqual(Object.keys(db.store), ['platformConfig/featureDraft']);
});
test('wiring script exists; index.js is untouched or has exactly the two draft callables', () => {
  assert.ok(fs.existsSync(new URL('../scripts/wire-feature-manager.mjs', import.meta.url)));
  const t = read('functions/index.js');
  const n = (t.match(/exports\.adminFeatureDraft(Get|Save)/g) || []).length; assert.ok(n === 0 || n === 2);
  assert.ok(!/adminPlanConfigPublish[^\n]*featuremgr/.test(t));
});
test('the new collection has no browser rule', () => {
  assert.ok(!/featureDraft/.test(read('firestore.rules')));
});
test('CSV export protects against spreadsheet formulas', () => {
  const src = read('public/plan-registry-admin.mjs');
  assert.match(src, /replace\(\/\^\(\[=\+\\-@\]\)\/, "'\$1"\)/);
});
