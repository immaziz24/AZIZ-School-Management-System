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

test('Light: parent and student denied on every non-public feature', () => {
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
  assert.match(t, /function familyPlan\(\)[\s\S]{0,200}!= 'light'/);
  assert.match(t, /function familyActive\(\) \{\s*return sg\('familyAccess', me\(\)\)\.data\.active == true && familyPlan\(\);/);
  assert.match(t, /function familyOwns[\s\S]{0,200}familyPlan\(\)/);
  const lines = t.split(/\r?\n/);
  const bad = [];
  lines.forEach((l, i) => { if (/familyAccess/.test(l) && !/^\s*\/\//.test(l)) {
    const ctx = lines.slice(Math.max(0, i - 6), i + 1).join('\n');
    if (!/familyActive|familyPlan|function familyOwns|function familyInClass|match \/familyAccess|link = |familyAccess\/\$\(me\(\)\)\)\.data\.studentId/.test(ctx)) bad.push(i + 1);
  } });
  assert.deepEqual(bad, []);
});
test('known gap is tracked: storage library read has no plan check (documented)', () => {
  const s = read('storage.rules');
  const doc = read('docs/fourplan-phase03-entitlements.md');
  if (!/billing/.test(s.slice(s.indexOf('canReadLibrary')))) assert.match(doc, /canReadLibrary lets any active family account/);
});
test('engine is not wired into live code yet', () => {
  for (const f of ['functions/index.js', 'firestore.rules']) assert.ok(!/require\(['"]\.\/entitlements/.test(read(f)), f);
});
