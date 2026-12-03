// Mark 4, batch B4: the reminders screen is wired in, shows server text as plain text, calls only functions that exist, and never writes to the database from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/notify-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-116 to SA-120: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'notifytools'\) \{ const m = await import\('\.\/notify-admin\.mjs\?v=[^']+'\); await m\.viewNotifyTools\(/); assert.match(admin, /notifytools: 'Reminders and delivery'/);
  assert.match(html, /data-r="notifytools" href="#\/notifytools"/); assert.match(htaccess, /\|notify-admin\\\.mjs\|/); assert.match(cmd, /tests\/notify\.test\.mjs tests\/notify\.screens\.test\.mjs/); assert.match(admin, /name === 'notifications'\) await viewNotifications\(\)/, 'the Notifications screen is still there');
});
test('the screen calls only the four reminder functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminMessageStats', 'adminNotifyPolicySet', 'adminNotifyPreview', 'adminNotifyRun']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/, 'it never writes from the browser');
});
test('sending asks to confirm, changing the settings asks for a reason, and the screen says email, SMS and WhatsApp are not connected', () => {
  assert.match(screen, /window\.confirm\('Send ' \+ count/); assert.match(screen, /ask\(toast, 'Why are the reminder settings changing\?'\)/); assert.match(screen, /Email, SMS and WhatsApp are not connected/); assert.match(screen, /Both are off until you switch them on/);
});
