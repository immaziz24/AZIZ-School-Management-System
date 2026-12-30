// Mark 4, batch B2: the data governance screen is wired in, shows server text as plain text, calls only functions that exist, and never deletes or exports from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/governance-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const sec = read('public/security-admin.mjs');

test('SA-113 to SA-270: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'governance'\) \{ const m = await import\('\.\/governance-admin\.mjs\?v=[^']+'\); await m\.viewGovernanceTools\(/); assert.match(admin, /governance: 'Data governance'/);
  assert.match(html, /data-r="governance" href="#\/governance"/); assert.match(htaccess, /\|governance-admin\\\.mjs\|/); assert.match(cmd, /tests\/governance\.test\.mjs tests\/governance\.screens\.test\.mjs/);
});
test('the screen calls only the governance functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminAccessReviewRecord', 'adminAccessReviewReport', 'adminExportClose', 'adminExportDecide', 'adminExportList', 'adminExportRequest', 'adminLegalHoldList', 'adminLegalHoldPlace', 'adminLegalHoldRelease', 'adminRetentionJob', 'adminRetentionPolicySet', 'adminRetentionReport', 'adminSupportSla']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/, 'it never writes from the browser');
});
test('every change asks for a reason, releasing a hold asks to confirm, the screen says it never deletes or exports, and the new alert kinds have readable names', () => {
  for (const q of ['Why is this school being put on legal hold\\?', 'Why is the hold being released\\?', 'Why is the retention policy changing\\?', 'Why is this export approved\\?', 'Why is this approval being closed\\?']) assert.match(screen, new RegExp("ask\\(toast, (decision === 'approved' \\? )?'" + q + "'"), q);
  assert.match(screen, /window\.confirm\('Release the legal hold/); assert.match(screen, /window\.confirm\('Send this export request for approval\?'\)/); assert.match(screen, /It never exports anything itself; old records are deleted only by the nightly retention job, and only after the owner switches deletion on/); assert.match(screen, /Approved by the person who asked/);
  for (const k of ['support-overdue', 'support-unassigned']) { assert.match(sec, new RegExp("'" + k + "': '")); assert.match(fns, new RegExp("mk\\('" + k + "'")); }
});
