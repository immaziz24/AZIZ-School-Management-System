// Mark 4, batch B5: the usage screen is wired in, shows server text as plain text, calls only the report function, and the apps report only a section name without ever blocking or showing an error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/usage-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const client = read('public/institution.mjs'); const page = read('public/institution.html');

test('SA-201 to SA-205: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'usage'\) \{ const m = await import\('\.\/usage-admin\.mjs\?v=[^']+'\); await m\.viewUsageAnalytics\(/); assert.match(admin, /usage: 'Product usage'/);
  assert.match(html, /data-r="usage" href="#\/usage"/); assert.match(htaccess, /\|usage-admin\\\.mjs\|/); assert.match(cmd, /tests\/usage\.test\.mjs tests\/usage\.screens\.test\.mjs/);
});
test('the screen calls only the report function, it exists on the server, and it uses plain text only and never writes from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))]; assert.deepEqual(called, ['adminUsageAnalytics']); assert.match(fns, /exports\.adminUsageAnalytics = onCall/);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/);
  for (const t of ['Most and least used', 'Most used sections', 'Least used sections', 'Adoption', 'Trends', 'Rising and falling sections', 'no names, students or fees']) assert.ok(screen.includes(t), t);
});
test('SA-201: the tuition and coaching app reports only the section name, not more than once in 5 minutes, and a failure is silent; the page version was bumped so browsers load it', () => {
  assert.match(client, /httpsCallable\(fns, 'recordFeatureUse'\)\(\{ tenantId: inst\.tenantId, features: \[section\] \}\)\.catch\(\(\) => \{\}\)/); assert.match(client, /now - lastUse\.at < 300000/); assert.match(client, /reportUse\(inst, current\);/);
  assert.match(fns, /exports\.recordFeatureUse = onCall/); assert.doesNotMatch(page, /institution\.mjs\?v=tc-43/); assert.match(page, /institution\.mjs\?v=tc-\d+/);
  const nav = [...client.matchAll(/^  (tuition|coaching|teacher): \[([^\]]+)\],$/gm)].filter((m, i) => i < 3).map((m) => [m[1], m[2].replace(/'/g, '').split(', ')]); const server = fns.match(/const US_NAV = \{([\s\S]*?)\n\};/)[1];
  assert.equal(nav.length, 3); for (const [k, list] of nav) assert.ok(server.includes(k + ": [" + list.map((x) => "'" + x + "'").join(', ') + "]"), 'the menu for ' + k + ' matches the server list');
});
