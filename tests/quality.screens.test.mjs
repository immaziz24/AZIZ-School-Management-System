// Mark 4, batch B3: the quality screen is wired in, shows server text as plain text, calls only functions that exist, and never writes to the database from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/quality-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const sec = read('public/security-admin.mjs');

test('SA-271 to SA-280: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'quality'\) \{ const m = await import\('\.\/quality-admin\.mjs\?v=[^']+'\); await m\.viewQualityTools\(/); assert.match(admin, /quality: 'Quality and releases'/);
  assert.match(html, /data-r="quality" href="#\/quality"/); assert.match(htaccess, /\|quality-admin\\\.mjs\|/); assert.match(cmd, /tests\/quality\.test\.mjs tests\/quality\.screens\.test\.mjs/);
});
test('the screen calls only the three quality functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminQualityOverview', 'adminReleaseAdd', 'adminReleaseRollback']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/, 'it never writes from the browser');
});
test('a rollback asks to confirm and for a reason and says it does not change the live site, and the new alert kinds have readable names', () => {
  assert.match(screen, /window\.confirm\('Mark ' \+ x\.version/); assert.match(screen, /ask\(toast, 'Why is this release being rolled back\?'\)/); assert.match(screen, /never changes the live site/);
  for (const k of ['error-spike', 'error-repeat', 'health-stale', 'health-failing']) { assert.match(sec, new RegExp("'" + k + "': '")); assert.match(fns, new RegExp("mk\\('" + k + "'")); }
});
