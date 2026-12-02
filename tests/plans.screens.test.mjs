// Mark 2, batch B4: the Plan tools screen is wired in everywhere it must be, only calls functions that exist, and never builds HTML from server text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ui = read('public/plans2-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const fns = read('functions/index.js');

test('the screen is registered: menu link, route, page title and the web-server whitelist', () => {
  assert.match(html, /data-r="plantools" href="#\/plantools"/);
  assert.match(admin, /name === 'plantools'\) \{ const m = await import\('\.\/plans2-admin\.mjs/);
  assert.match(admin, /NEW_TITLES = \{[^}]*plantools: 'Plan tools'/);
  assert.match(htaccess, /\|plans2-admin\\\.mjs\|/);
});
test('every function the screen calls exists, and every new B4 function is used by the screen', () => {
  const used = [...new Set([...ui.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))];
  for (const n of used) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n + ' exists');
  for (const n of ['adminSchoolPlanChange', 'adminTrialExtend', 'adminTrialOverview', 'adminLimitsReport', 'adminEntitlementsPublish', 'adminPlanList']) assert.ok(used.includes(n), n + ' is used');
});
test('server text is shown as plain text only, and the screen holds no secrets or script-injection paths', () => {
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'localStorage', 'sessionStorage']) assert.ok(!ui.includes(bad), bad);
  assert.ok(!/AIza|secret|apiKey/i.test(ui)); assert.match(ui, /from '\.\/firebase-client\.mjs'/);
});
test('the old browser plan-change path still exists as a fallback but the new server path is the one with proration and contract checks', () => {
  assert.match(fns, /exports\.adminSchoolPlanChange[\s\S]*?planChangePlan\(/); assert.match(fns, /exports\.adminSchoolPlanChange[\s\S]*?prorate\(/);
});
