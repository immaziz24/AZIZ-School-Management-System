// Mark 5, batch C3: the messaging screen is wired in, calls only its two functions, shows server text as plain text and says plainly that no email or text provider is connected.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/messaging-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-286 to SA-290: the screen is routed, titled, linked in the sidebar, allowed through the web server whitelist and listed in the test runner', () => {
  assert.match(admin, /name === 'messaging'\) \{ const m = await import\('\.\/messaging-admin\.mjs\?v=[^']+'\); await m\.viewMessaging\(/); assert.match(admin, /messaging: 'Messaging'/);
  assert.match(html, /data-r="messaging" href="#\/messaging"/); assert.match(html, /admin\.mjs\?v=batch-1(3[5-9]|40)/); assert.match(htaccess, /\|messaging-admin\\\.mjs\|?/); assert.match(cmd, /tests\/messaging\.test\.mjs tests\/messaging\.screens\.test\.mjs/);
});
test('the screen calls only the two owner functions, uses only the five actions the server knows, and never reads or writes the database from the browser', () => {
  assert.deepEqual([...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))].sort(), ['adminMessaging', 'adminMessagingSet']);
  assert.deepEqual([...new Set([...screen.matchAll(/save\(\{ kind: '([A-Za-z]+)'/g)].map((m) => m[1]))].sort(), ['costAdd', 'costVoid', 'prefSet', 'retryNow']);
  for (const f of ['adminMessaging', 'adminMessagingSet']) assert.match(fns, new RegExp('exports\\.' + f + ' = onCall'));
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|addDoc/);
});
test('the screen shows every block and is honest about what is not connected', () => {
  for (const t of ['Provider cost tracking', 'Retry queue', 'Communication preferences, unsubscribe and consent', 'Consent log', 'Delivery and engagement', 'No email or text message provider is connected', 'Record bill', 'Record choice', 'Retry now', 'Schools cannot change this from their own dashboard yet', 'This covers scheduled messages only']) assert.ok(screen.includes(t), t);
  assert.doesNotMatch(screen, /[Rr]eason/, 'no reason box for the owner');
});
