// Mark 5, batch C5: the feature usage screen is wired in, calls only its two functions, shows server text as plain text and says plainly what schools cannot yet do themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/features-use-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-206 to SA-210: the screen is routed, titled, linked in the sidebar, allowed through the web server whitelist and listed in the test runner', () => {
  assert.match(admin, /name === 'featureuse'\) \{ const m = await import\('\.\/features-use-admin\.mjs\?v=[^']+'\); await m\.viewFeatureUse\(/); assert.match(admin, /featureuse: 'Feature usage'/);
  assert.match(html, /data-r="featureuse" href="#\/featureuse"/); assert.match(html, /admin\.mjs\?v=batch-1(3[7-9]|40)/); assert.match(htaccess, /\|features-use-admin\\\.mjs/); assert.match(cmd, /tests\/featureuse\.test\.mjs tests\/featureuse\.screens\.test\.mjs/);
});
test('the screen calls only the two owner functions, uses only actions the server knows, and never reads or writes the database from the browser', () => {
  assert.deepEqual([...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))].sort(), ['adminFeatureUsage', 'adminFeatureUsageSet']);
  assert.deepEqual([...new Set([...screen.matchAll(/kind: '([A-Za-z]+)'/g)].map((m) => m[1]))].sort(), ['feedbackAdd', 'feedbackVoid', 'requestSave', 'requestStatus', 'voteSet']);
  for (const f of ['adminFeatureUsage', 'adminFeatureUsageSet']) assert.match(fns, new RegExp('exports\\.' + f + ' = onCall'));
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|addDoc/);
});
test('the screen shows every block and is honest that costs are estimates and that feedback and votes are typed in by the owner', () => {
  for (const t of ['Funnels: how far accounts get', 'Heatmap: when sections are used', 'Usage against cost (estimate)', 'Product feedback', 'Feature requests and voting', 'an estimate built on an estimate', 'Schools cannot send feedback from inside their app yet', 'Schools cannot vote from inside their app yet', 'the time of day is not recorded', 'Record vote']) assert.ok(screen.includes(t), t);
  assert.doesNotMatch(screen, /[Rr]eason/, 'no reason box for the owner');
});
