// Batch 32: the Back button never leaves a dashboard for the public website; the website never shows an empty page above the footer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('dashboards keep Back inside, the website shows sections already scrolled past', () => {
  const g = rd('public/back-guard.mjs'); assert.match(g, /azBase: true/); assert.match(g, /e\.state\.azBase/); assert.match(g, /onAuthStateChanged/);
  assert.match(rd('public/session-guard.mjs'), /guardBack\(path === '\/admin' \? '#\/dashboard' : '#Dashboard'\)/, 'coaching, tuition and Super Admin');
  assert.match(rd('public/index.html'), /guardWhenSignedIn\(''\)/, 'school dashboard and family portal at /app, only when signed in');
  assert.match(rd('.htaccess'), /\|back-guard\\\.mjs\|/);
  const s = rd('public/site/site.js'); assert.match(s, /threshold: 0/); assert.match(s, /addEventListener\('pageshow', showPassed\)/);
});
test('Batch 33: the website itself sends Back to the dashboard (Chrome skips history steps a page adds by itself)', () => {
  const a = rd('public/auth-bridge.mjs'); assert.match(a, /navType\(\) === 'back_forward'/); assert.match(a, /if \(user && viaBack && dashNote\(\)\) \{ location\.replace\(dashNote\(\)\); return; \}/);
  assert.match(a, /if \(!viaBack\) \{ try \{ store\(\) && store\(\)\.removeItem\(DASH\)/, 'opening the website on purpose clears the note'); assert.match(a, /setTimeout\(show, 2500\)/, 'never left hidden');
  assert.match(rd('public/back-guard.mjs'), /sessionStorage\.setItem\('azDash'/);
  for (const f of ['contact', 'features', 'index', 'pricing']) assert.match(rd('public/site/' + f + '.html'), /auth-bridge\.mjs\?v=ab-4-b119/);
});
