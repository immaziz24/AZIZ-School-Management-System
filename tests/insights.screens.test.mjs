// Mark 2, batch B5: the insights screen is wired in everywhere it must be, only calls functions that exist, only reads, and never builds HTML from server text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ui = read('public/insights-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const fns = read('functions/index.js');

test('the screen is registered: menu link, route, page title and the web-server whitelist', () => {
  assert.match(html, /data-r="insights" href="#\/insights"/);
  assert.match(admin, /name === 'insights'\) \{ const m = await import\('\.\/insights-admin\.mjs/);
  assert.match(admin, /NEW_TITLES = \{[^}]*insights: 'Tuition and coaching insights'/);
  assert.match(htaccess, /\|insights-admin\\\.mjs\|/);
});
test('every function the screen calls exists, both new functions are used, and the screen only reads', () => {
  const used = [...new Set([...ui.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))];
  for (const n of used) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n + ' exists');
  assert.deepEqual(used.sort(), ['adminInstitutionBatchReport', 'adminInstitutionInsights']);
  const body = fns.slice(fns.indexOf('exports.adminInstitutionInsights'), fns.indexOf('// --- tenant 360 rules begin'));
  for (const bad of ['.set(', '.update(', '.create(', '.delete(', 'runTransaction', 'batch()']) assert.ok(!body.includes(bad), 'the insight functions never write: ' + bad);
});
test('server text is shown as plain text only, and the screen holds no secrets or script-injection paths', () => {
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'localStorage', 'sessionStorage']) assert.ok(!ui.includes(bad), bad);
  assert.ok(!/AIza|secret|apiKey/i.test(ui)); assert.match(ui, /from '\.\/firebase-client\.mjs'/);
});
