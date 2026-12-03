// Mark 4, batch B1: the backup tools screen is wired in, shows server text as plain text, calls only functions that exist, and never writes to the database or storage from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/backup-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const sec = read('public/security-admin.mjs');

test('SA-103 to SA-108: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'backuptools'\) \{ const m = await import\('\.\/backup-admin\.mjs\?v=[^']+'\); await m\.viewBackupTools\(/); assert.match(admin, /backuptools: 'Backup tools'/);
  assert.match(html, /data-r="backuptools" href="#\/backuptools"/); assert.match(htaccess, /\|backup-admin\\\.mjs\|/); assert.match(cmd, /tests\/backup\.test\.mjs tests\/backuphealth\.test\.mjs tests\/backuptools\.screens\.test\.mjs/);
  assert.match(admin, /name === 'backups'\) await viewBackups\(\)/, 'the old Backups screen is still there');
});
test('the screen calls only the four read and drill functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminBackupHealth', 'adminDrillRecord', 'adminInfraStatus', 'adminRestorePreview']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject|restoreBackup/, 'it never writes or restores from the browser');
});
test('a drill asks for a reason, says it never restores, and the new alert kinds have readable names on the Security alerts screen', () => {
  assert.match(screen, /ask\(toast, 'Why record this drill\?'\)/); assert.match(screen, /It never restores, changes or deletes a backup/);
  for (const k of ['backup-failed', 'backup-missing', 'backup-stale']) { assert.match(sec, new RegExp("'" + k + "': '")); assert.match(fns, new RegExp("mk\\('" + k + "'")); }
});
