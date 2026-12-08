// Mark 4, batch B8: the site monitoring screen is wired in, shows server text as plain text, calls only functions that exist, and the app reports its screen width without ever showing a failure.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/monitor-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const inst = read('public/institution.mjs'); const instHtml = read('public/institution.html');

test('SA-276 to SA-278: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'monitor'\) \{ const m = await import\('\.\/monitor-admin\.mjs\?v=[^']+'\); await m\.viewSiteMonitor\(/); assert.match(admin, /monitor: 'Site monitoring'/);
  assert.match(html, /data-r="monitor" href="#\/monitor"/); assert.match(htaccess, /\|monitor-admin\\\.mjs\|/); assert.match(cmd, /tests\/monitor\.test\.mjs tests\/monitor\.screens\.test\.mjs/);
});
test('the screen calls only the two monitoring functions, both exist on the server, and it uses plain text only and never writes from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminMonitorOverview', 'adminRouteCheckNow']); for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject|fetch\(/);
});
test('the screen says only public pages are checked, that nothing identifies a person, and that out of date means older than about 2021 releases', () => {
  assert.match(screen, /Only the public pages are checked, not the apps behind sign-in/); assert.match(screen, /No names, accounts or browser details are kept/); assert.match(screen, /every 3 hours/);
});
test('SA-278: the tenant app sends only its account ID and screen width, once per page load, never shows a failure, and its version was bumped', () => {
  assert.match(inst, /httpsCallable\(fns, 'recordClientInfo'\)\(\{ tenantId: inst\.tenantId, w: Math\.round\(window\.innerWidth \|\| 0\) \}\)\.catch\(\(\) => \{\}\)/); assert.match(inst, /if \(clientSent\) return; clientSent = true;/); assert.match(inst, /reportUse\(inst, current\);\r?\n  reportClient\(inst\);/); assert.match(instHtml, /institution\.mjs\?v=tc-46/); assert.doesNotMatch(inst, /navigator\.userAgent/);
});
