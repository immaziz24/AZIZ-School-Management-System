// Mark 1, batch B9: the Global explorer screen and the changed owner, reset and school-profile screens use real server functions, show server text as plain text, and never read data straight from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/global-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist, and its tests are in the run list', () => {
  assert.match(admin, /name === 'globalx'\) \{ const m = await import\('\.\/global-admin\.mjs\?v=[^']+'\); await m\.viewGlobalExplorer\(/); assert.match(admin, /globalx: 'Global explorer'/);
  assert.match(html, /data-r="globalx" href="#\/globalx"/); assert.match(htaccess, /\|global-admin\\\.mjs\|/); assert.match(cmd, /tests\/globalx\.test\.mjs tests\/globalx\.screens\.test\.mjs/); assert.match(cmd, /tests\/activation\.test\.mjs/);
});
test('the screen calls only functions that exist, uses plain text only and never reads or writes data directly from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminGlobalAccount', 'adminGlobalOverview', 'adminGlobalRefresh', 'adminGlobalReveal', 'adminGlobalSearch', 'adminGroupDelete', 'adminGroupList', 'adminGroupSave', 'adminLifecycleTimeline', 'adminOwnerDirectory']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject|fetch\(/);
});
test('searching and revealing send a standard Super Admin reason with no typing, and a reveal still asks for confirmation; the screen says details are masked and logged', () => {
  assert.match(screen, /const ask = \(what\) => 'Super Admin action: ' \+ what;/); assert.doesNotMatch(screen, /window\.prompt/); assert.match(screen, /ask\('Search every account/); assert.match(screen, /window\.confirm\('Show the full details/); assert.match(screen, /Results show masked details only/); assert.match(screen, /Passwords, tokens, fingerprint data and document links are never shown/);
});
test('the screen is responsive: tables scroll sideways, controls wrap and there is a narrow-screen layout', () => { assert.match(screen, /overflow-x:auto/); assert.match(screen, /flex-wrap:wrap/); assert.match(screen, /@media \(max-width:640px\)/); });
test('SA-030: the owner list comes from the server in pages and no longer reads every school from the browser', () => {
  const v = admin.slice(admin.indexOf('async function viewOwners()'), admin.indexOf('async function viewPlans()')); assert.match(v, /serverCall\('adminOwnerDirectory'/); assert.doesNotMatch(v, /loadOwnersOf|pool\(|loadSchools/);
});
test('SA-027: the password reset is prepared and audited by the server first, and the email goes to the address the server returns, not the one in the browser', () => {
  const v = admin.slice(admin.indexOf('async function resetPassword('), admin.indexOf('// Open school administration')); const prep = v.indexOf("serverCall('adminOwnerResetPrepare'"); const send = v.indexOf('sendPasswordResetEmail(auth, prep.email)');
  assert.ok(prep > 0 && send > prep); assert.match(v, /window\.confirm\('Send a password reset email to /); assert.doesNotMatch(v, /formDialog/); assert.doesNotMatch(v, /sendPasswordResetEmail\(auth, owner\.email\)/);
});
test('SA-152: the school page links to the full profile with timeline and totals', () => { assert.match(admin, /'#\/globalx\/account\/school\/' \+ encodeURIComponent\(school\.id\)/); });
