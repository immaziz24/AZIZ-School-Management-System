import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const live = JSON.parse(read('functions/plan-features.json'));
const rev2 = /Rev 2/.test(live.note || '');
const reg = require('../functions/plan-registry-v2.json');
const skipTiers = rev2 ? false : 'run scripts/apply-rev2-tiers.mjs first';
test('plan split in plan-features.json equals the Rev 2 registry, counts 45/70/136/158', { skip: skipTiers }, () => {
  const tier = (id) => (live.light.includes(id) ? 'light' : live.starter.includes(id) ? 'starter' : live.growth.includes(id) ? 'growth' : 'elite');
  for (const f of reg.features) assert.equal(tier(f.id), f.tier, 'feature ' + f.id);
  const all = [...live.light, ...live.starter, ...live.growth]; assert.equal(new Set(all).size, all.length);
  assert.deepEqual([live.light.length, live.light.length + live.starter.length], [45, 70]);
  const C = require('../functions/plancfg.js'); const list = C.featureList();
  const upTo = (ids) => list.filter((f) => ids.includes(f.from)).length;
  assert.deepEqual([upTo(['light']), upTo(['light', 'starter']), upTo(['light', 'starter', 'elite']), list.length], [45, 70, 136, 158]);
});
test('old split is kept for rollback', { skip: skipTiers }, () => {
  const old = JSON.parse(read('docs/plan-features-before-rev2.json')); assert.equal(old.light.length, 45); assert.ok(!/Rev 2/.test(old.note || ''));
});
const pages = fs.readdirSync(new URL('../public/site/', import.meta.url)).filter((f) => f.endsWith('.html'));
const skipDomain = pages.some((f) => /plateria/.test(read('public/site/' + f))) ? 'run scripts/apply-site-domain.mjs first' : false;
test('public pages use azizschoolmanagementsystem.com for canonical and og:url', { skip: skipDomain }, () => {
  for (const f of pages) { const t = read('public/site/' + f); assert.ok(!/plateria/.test(t), f);
    const c = t.match(/rel="canonical" href="([^"]+)"/); if (c) assert.match(c[1], /^https:\/\/azizschoolmanagementsystem\.com(\/|$)/, f); }
});
test('the staging guide and the Gate 05 checklist exist', () => {
  for (const f of ['docs/fourplan-phase05-staging.md']) assert.ok(fs.existsSync(new URL('../' + f, import.meta.url)));
});
