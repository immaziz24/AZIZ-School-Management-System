import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const po = require('../functions/planoverview.js');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const hub = read('public/plan-hub-admin.mjs');
test('failed-job detection', () => {
  assert.equal(po.failedOf({ failed: 2 }), true); assert.equal(po.failedOf({ failed: [] }), false); assert.equal(po.failedOf({ failed: 0, done: 5 }), false);
  assert.equal(po.failedOf({ ok: false }), true); assert.equal(po.failedOf({ status: 'failed' }), true); assert.equal(po.failedOf({ at: 1 }), false);
});
test('jobs endpoint is platform-admin only and read-only', async () => {
  let wrote = false;
  const db = { collection: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [{ id: 'backup-1', data: () => ({ failed: 1, at: '2026-12-09' }) }, { id: 'ping', data: () => ({}) }] }) }) }) }), set: () => { wrote = true; } };
  const ok = po.makePlanOverviewApi({ db, requirePlatformAdmin: async () => ({}) });
  const r = await ok.jobs({}); assert.equal(r.failed, 1); assert.equal(r.checked, 2); assert.equal(wrote, false);
  const no = po.makePlanOverviewApi({ db, requirePlatformAdmin: async () => { throw new Error('denied'); } });
  await assert.rejects(no.jobs({}), /denied/);
});
test('tab bar has the 12 spec tabs, in order, each with a route', () => {
  const m = hub.match(/export const TABS = \[([\s\S]*?)\];/)[1];
  const labels = [...m.matchAll(/\['([^']+)', '(#\/[a-z\/]+)'\]/g)].map((x) => x[1]);
  assert.deepEqual(labels, ['Overview', 'Plans', 'Feature Manager', 'Limits', 'Add-ons', 'Discounts', 'Trials', 'School overrides', 'Subscriptions', 'History', 'Publish', 'Analytics']);
});
test('overview shows the five spec cards and only reads', () => {
  for (const t of ['Active plans', 'Subscribers', 'Monthly recurring revenue', 'Draft changes waiting', 'Failed background jobs', 'Search plans']) assert.ok(hub.includes(t), t);
  const names = [...hub.matchAll(/\['(?:plans|rev|cfg|feat|jobs)', '([A-Za-z]+)'\]/g)].map((m) => m[1]).sort();
  assert.deepEqual(names, ['adminFeatureDraftGet', 'adminPlanConfigGet', 'adminPlanList', 'adminPlanOverviewJobs', 'adminRevenueAnalytics']);
  assert.ok(!/Save|Publish\(|adminPlanConfigPublish|adminPlanConfigSave|adminFeatureDraftSave/.test(hub.replace("'Publish', '#/plans'", '')));
});
test('bar is keyboard friendly: real links, labelled nav, current page marked', () => {
  assert.match(hub, /<nav|h\('nav'/); assert.match(hub, /aria-label/); assert.match(hub, /aria-current/); assert.match(hub, /focus-visible/);
});
test('every bar route exists in Super Admin once the apply scripts have run', () => {
  const a = read('public/admin.mjs');
  if (/name === 'planhub'/.test(a)) {
    for (const r of ['plans', 'planregistry', 'plantools', 'addons', 'billing', 'trials', 'features', 'analytics', 'planhub']) assert.match(a, new RegExp("name === '" + r + "'"), r);
    assert.match(a, /installPlanBar\(h\)/); assert.match(read('public/admin.html'), /data-r="planhub"/); assert.match(read('.htaccess'), /plan-hub-admin\\\.mjs/);
  }
});
test('wire script adds the jobs function; index.js has all three or none', () => {
  assert.match(read('scripts/wire-feature-manager.mjs'), /adminPlanOverviewJobs/);
  const t = read('functions/index.js'); const n = (t.match(/exports\.(adminFeatureDraftGet|adminFeatureDraftSave|adminPlanOverviewJobs)/g) || []).length; assert.ok(n === 0 || n === 3);
});
