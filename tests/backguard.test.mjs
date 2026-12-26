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
