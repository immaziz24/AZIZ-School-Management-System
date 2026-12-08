// Mark 5, batch C4: the user behaviour screen is wired in, calls only its own function, shows server text as plain text and says plainly that time active is an estimate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/behaviour-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-196 to SA-200: the screen is routed, titled, linked in the sidebar, allowed through the web server whitelist and listed in the test runner', () => {
  assert.match(admin, /name === 'behaviour'\) \{ const m = await import\('\.\/behaviour-admin\.mjs\?v=[^']+'\); await m\.viewBehaviour\(/); assert.match(admin, /behaviour: 'User behaviour'/);
  assert.match(html, /data-r="behaviour" href="#\/behaviour"/); assert.match(html, /admin\.mjs\?v=batch-1(3[6-9]|40)/); assert.match(htaccess, /\|behaviour-admin\\\.mjs/); assert.match(cmd, /tests\/behaviour\.test\.mjs tests\/behaviour\.screens\.test\.mjs/);
});
test('the screen calls only the one owner function, and never reads or writes the database from the browser', () => {
  assert.deepEqual([...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))], ['adminUserBehaviour']); assert.match(fns, /exports\.adminUserBehaviour = onCall/);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|addDoc/);
});
test('the screen shows every block and is honest about estimates and about people being counted, never named', () => {
  for (const t of ['Device and browser (last 30 days)', 'Time active', 'Login frequency (last 30 days)', 'Retention by week of first use', 'Reactivation', 'An estimate, not a stopwatch', 'People are counted, never named', 'Dormant (30 days or more)', 'Accounts gone quiet']) assert.ok(screen.includes(t), t);
  assert.doesNotMatch(screen, /[Rr]eason|email/i);
});
