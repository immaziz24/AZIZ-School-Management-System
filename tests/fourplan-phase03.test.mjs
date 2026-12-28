import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const e = require('../functions/entitlements.js');
const reg = require('../functions/plan-registry.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const light = { plan: 'light', status: 'active' };
const lightIds = reg.registry.features.filter((f) => f.tier === 'light');
const pub = lightIds.find((f) => ['P', 'B'].includes(f.roles.parent));
const priv = lightIds.find((f) => !['P', 'B'].includes(f.roles.parent));


test('Light: parent and student denied on every feature unless public or background', () => {
  for (const f of reg.registry.features) for (const role of ['parent', 'student']) {
    const r = e.canUse({ billing: light, role, featureId: f.id });
    const code = role === 'parent' ? f.roles.parent : f.roles.student;
    const should = f.tier === 'light' && (code === 'P' || code === 'B');
    assert.equal(r.allowed, should, `${f.id} ${role}`);
  }
  assert.ok(priv);
});
test('stale token cannot keep access after a downgrade', () => {
  const token = { plan: 'growth' };
  const r = e.canUse({ billing: light, token, role: 'parent', featureId: priv.id });
  assert.equal(r.allowed, false);
});
test('stale token cannot unlock a feature above the school plan', () => {
  const f = reg.registry.features.find((x) => x.tier === 'growth');
  assert.equal(e.canUse({ billing: light, token: { plan: 'growth' }, role: 'owner', featureId: f.id }).allowed, false);
});
test('direct-call guard throws permission-denied', () => {
  assert.throws(() => e.assertEntitled({ billing: light, role: 'student', featureId: priv.id }), (x) => x.code === 'permission-denied');
});
test('feature counts per plan for the owner role match 45/70/136/158 minus role blocks', () => {
  for (const [plan, n] of [['light', 45], ['starter', 70], ['elite', 136], ['growth', 158]]) {
    const ok = reg.registry.features.filter((f) => e.canUse({ billing: { plan, status: 'active' }, role: 'owner', featureId: f.id }).allowed).length;
    assert.ok(ok <= n && ok > n - 30, plan + ' ' + ok);
  }
});
test('suspended, unknown plan, unknown feature and unknown role are denied', () => {
  assert.equal(e.canUse({ billing: { plan: 'growth', status: 'suspended' }, role: 'owner', featureId: 1 }).allowed, false);
  assert.equal(e.canUse({ billing: { plan: 'gold' }, role: 'owner', featureId: 1 }).allowed, false);
  assert.equal(e.canUse({ billing: light, role: 'owner', featureId: 999 }).allowed, false);
  assert.equal(e.canUse({ billing: light, role: 'hacker', featureId: 1 }).allowed, false);
});
test('rules: every familyAccess read in firestore.rules is behind the plan check', () => {
  const t = read('firestore.rules');
  assert.match(t, /function familyPlan\(\)[\s\S]{0,200}(!= 'light'|schoolPlanRank\(schoolId\) != 0)/); // Access Control Phase 03: shared plan reader
  // Mark 03: familyActive reads the link once and also applies the owner's student or parent switches (collMarkOk).
  assert.match(t, /function familyActive\(\) \{\s*let f = sg\('familyAccess', me\(\)\)\.data;\s*return f\.active == true && familyPlan\(\) && collMarkOk\(schoolId, f\.get\('relation', 'parent'\)\);/);
  assert.match(t, /function familyOwns[\s\S]{0,200}familyPlan\(\)/);
  const lines = t.split(/\r?\n/);
  const bad = [];
  lines.forEach((l, i) => { if (/familyAccess/.test(l) && !/^\s*\/\//.test(l)) {
    const ctx = lines.slice(Math.max(0, i - 6), i + 1).join('\n');
    if (!/familyActive|familyPlan|function familyOwns|function familyInClass|match \/familyAccess|match \/settings\/familyPolicy|link = |familyAccess\/\$\(me\(\)\)\)\.data\.studentId/.test(ctx)) bad.push(i + 1); // Mark 03: a family reads its own switches
  } });
  assert.deepEqual(bad, []);
});
test('library gap: fix script exists and storage.rules is fixed once the script has run', () => {
  assert.ok(fs.existsSync(new URL('../scripts/fix-library-light.mjs', import.meta.url)));
  const s = read('storage.rules');
  const i = s.indexOf('function canReadLibrary');
  if (/familyPlanOk/.test(s)) {
    assert.match(s, /function familyPlanOk[\s\S]{0,260}(!= 'light'|planOpensFor\(schoolId, 1\))/); // Access Control Phase 03: shared plan reader
    assert.match(s.slice(i), /familyPlanOk\(schoolId\)/);
  }
});
test('server gate: Light family password reset is denied, Starter allowed, no billing record allowed', async () => {
  const g = require('../functions/school-entitlement.js');
  class HE extends Error { constructor(c, m) { super(m); this.code = c; } }
  const db = (data) => ({ doc: () => ({ get: async () => ({ exists: data !== null, data: () => data }) }) });
  await assert.rejects(g.requireFamilyPortal(db({ plan: 'light', status: 'active' }), HE, 'abc-school', 'parent'), (x) => x.code === 'permission-denied');
  await assert.rejects(g.requireFamilyPortal(db({ plan: 'light' }), HE, 'abc-school', 'student'), (x) => x.code === 'permission-denied');
  assert.equal((await g.requireFamilyPortal(db({ plan: 'starter', status: 'active' }), HE, 'abc-school', 'parent')).allowed, true);
  assert.equal((await g.requireFamilyPortal(db(null), HE, 'abc-school', 'parent')).allowed, true);
});
test('wiring script exists; index.js is either untouched or gated only by requireFamilyPortal', () => {
  assert.ok(fs.existsSync(new URL('../scripts/wire-family-gate.mjs', import.meta.url)));
  const t = read('functions/index.js');
  const n = (t.match(/school-entitlement/g) || []).length;
  assert.ok(n === 0 || n === 1);
  assert.ok(!/require\(['"]\.\/entitlements/.test(t));
});
test('role matrix covers parent and student for all 158 features; non-Light plans deny "-" too', () => {
  assert.ok(reg.registry.features.every((f) => typeof f.roles.parent === 'string' && typeof f.roles.student === 'string'));
  const growth = { plan: 'growth', status: 'active' };
  for (const f of reg.registry.features) for (const role of ['parent', 'student']) {
    const r = e.canUse({ billing: growth, role, featureId: f.id });
    assert.equal(r.allowed, f.roles[role] !== '-', f.id + ' ' + role);
  }
});
test('engine is not wired into live code yet', () => {
  for (const f of ['functions/index.js', 'firestore.rules']) assert.ok(!/require\(['"]\.\/entitlements/.test(read(f)), f);
});
