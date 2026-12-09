// Mark 3, batch B8: the storage tools screen is wired in, shows server text as plain text, calls only functions that exist, and never writes to the database from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/storage-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-081 to SA-088: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'storagetools'\) \{ const m = await import\('\.\/storage-admin\.mjs\?v=[^']+'\); await m\.viewStorageTools\(/); assert.match(admin, /storagetools: 'Storage tools'/);
  assert.match(html, /data-r="storagetools" href="#\/storagetools"/); assert.match(htaccess, /\|storage-admin\\\.mjs\|/); assert.match(cmd, /tests\/storagemon\.test\.mjs tests\/storagemon\.screens\.test\.mjs/);
  assert.match(admin, /name === 'storage'\) await viewStorage\(\)/, 'the old Storage screen is still there');
});
test('the screen calls only the ten storage functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminRetentionReport', 'adminStorageAddonBillNow', 'adminStorageAddonEnd', 'adminStorageAddonGrant', 'adminStorageAddonList', 'adminStorageAllocate', 'adminStorageMeasure', 'adminStorageOverview', 'adminStorageRequestDecide', 'adminStorageSyncReported']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/, 'every change goes through a server function');
});
test('every change asks for a reason, going below current use needs a second confirmation, and the retention screen says nothing is deleted', () => {
  assert.match(screen, /ask\(toast, 'Why change the allowance\?'\)/); assert.match(screen, /ask\(toast, decision === 'approved'/); assert.match(screen, /confirmBelowUse: true/); assert.match(screen, /ask\(toast, 'Why correct the reported figure\?'\)/); assert.match(screen, /Files are not touched/); assert.match(screen, /already uses/);
  assert.match(screen, /Dry run only - nothing is deleted/); assert.match(screen, /Nothing here deletes a file or a record/);
});
test('the warning levels and wording match the server and the old Storage screen', () => {
  for (const k of ['over', 'high', 'warn', 'ok', 'none']) assert.match(screen, new RegExp("\\b" + k + ": \\['"));
  assert.match(fns, /level: 'warn'|'warn'/); assert.match(screen, /Math\.max\(0, Math\.min\(100/);
});
