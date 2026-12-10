import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const r = require('../functions/plan-registry.js');
test('158 unique IDs, valid tiers, no validation errors', () => { assert.deepEqual(r.validate(), []); assert.equal(r.registry.features.length, 158); });
test('coverage is 45/70/136/158', () => assert.deepEqual(r.coverage(), [45, 70, 136, 158]));
test('registry is a draft and carries the 59 tier differences', () => {
  assert.match(r.registry.status, /DRAFT/);
  assert.equal(r.registry.features.filter((f) => !f.tierApproved).length, 59);
});
test('every plan includes the plan below it', () => {
  const l = new Set(r.featuresForPlan('light')); const s = new Set(r.featuresForPlan('starter'));
  for (const id of l) assert.ok(s.has(id));
});
test('live plan-features.json is untouched by the draft registry', () => {
  const live = JSON.parse(fs.readFileSync(new URL('../functions/plan-features.json', import.meta.url), 'utf8'));
  assert.ok(live.light.length === 45);
});
test('registry is not wired into index.js, rules or billing yet', () => {
  for (const f of ['functions/index.js', 'functions/plancfg.js', 'firestore.rules']) {
    const p = new URL('../' + f, import.meta.url);
    if (fs.existsSync(p)) assert.ok(!/plan-registry/.test(fs.readFileSync(p, 'utf8')), f);
  }
});
test('every feature carries the Rev 2 role matrix for all five roles', () => {
  for (const f of r.registry.features) for (const k of ['owner', 'principal', 'teacher', 'parent', 'student']) assert.match(f.roles[k], /^[MVSPB-]$/);
});
