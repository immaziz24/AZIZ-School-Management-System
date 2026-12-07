// Mark 5, batch D: the new screens and the changed report and email screens are wired in, call only their own functions, show server text as plain text, and take no reason box.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const screen = read('public/automation-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const rules = read('firestore.rules');

test('the support access and automation screens are routed, titled, linked, allowed through the web server whitelist and listed in the test runner', () => {
  assert.match(admin, /name === 'supportaccess'\) \{ const m = await import\('\.\/automation-admin\.mjs\?v=[^']+'\); await m\.viewSupportAccess\(/); assert.match(admin, /name === 'automation'\) \{ const m = await import\('\.\/automation-admin\.mjs\?v=[^']+'\); await m\.viewAutomation\(/);
  assert.match(admin, /supportaccess: 'Support access', automation: 'Automation and review'/); assert.match(html, /data-r="supportaccess" href="#\/supportaccess"/); assert.match(html, /data-r="automation" href="#\/automation"/); assert.match(html, /admin\.mjs\?v=batch-13[8-9]/); assert.match(htaccess, /\|automation-admin\\\.mjs\|/);
  for (const t of ['reports.test.mjs', 'supportaccess.test.mjs', 'automation.test.mjs', 'batchd.screens.test.mjs']) assert.match(cmd, new RegExp('tests/' + t.replace('.', '\\.'))); assert.match(cmd, /tests\/staffstatus\.rules\.test\.mjs/);
});
test('staff with the support permission can reach Support access, and only the super admin reaches Automation', () => {
  assert.match(admin, /const ROUTE_PERM = \{ supportaccess: 'support', support: 'support'/); assert.doesNotMatch(admin.match(/const ROUTE_PERM = \{[^}]*\}/)[0], /automation/);
});
test('the screens call only functions that exist, with actions the server knows, and never touch the database from the browser', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('([A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminAutomation', 'adminAutomationSet', 'adminSignalReview', 'adminSignals', 'adminSupportAccessList', 'adminSupportAccessSet', 'adminSupportView', 'adminTriageList', 'adminTriageReview', 'triageOpenTickets']);
  for (const f of called) assert.match(fns, new RegExp('exports\\.' + f + ' = onCall'), f); assert.deepEqual([...new Set([...screen.matchAll(/kind: '([A-Za-z]+)'/g)].map((m) => m[1]))].sort(), ['decide', 'grant', 'revoke', 'runNow', 'settings']);
  assert.deepEqual([...new Set([...screen.matchAll(/decision: '([a-z]+)'/g)].map((m) => m[1]))].sort(), ['send', 'skip']); assert.deepEqual([...new Set([...screen.matchAll(/review\(s, '([a-z]+)'\)/g)].map((m) => m[1]))].sort(), ['acknowledged', 'actioned', 'dismissed', 'open']);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|addDoc/); assert.doesNotMatch(screen, /window\.prompt|window\.confirm|[Rr]eason/);
});
test('the screens say plainly what they are: read-only support access that ends, notices that wait for you, signals that are rules and not AI', () => {
  for (const t of ['Student, family and money records are never part of it', 'for 1 to 72 hours', 'Every time you open this, it is written to the audit log', 'Nothing here takes a payment', 'Review first: nothing is sent until I send it', 'Dry run: show what would be made', 'there is no AI model behind them', 'A dismissed signal stays hidden for 30 days', 'Hidden for 30 days', 'the ticket itself is never changed', 'ANTHROPIC_API_KEY']) assert.ok(screen.includes(t), t);
});
test('reports are made on the server: the screen asks for them, downloads what comes back, lists recent exports with expiry, and no longer asks for a reason', () => {
  const v = admin.slice(admin.indexOf('async function viewReports'), admin.indexOf('// ---- platform settings')); for (const f of ['adminReportMake', 'adminReportGet', 'adminReportList']) { assert.match(v, new RegExp("callFn\\('" + f + "'")); assert.match(fns, new RegExp('exports\\.' + f + ' = onCall')); }
  assert.match(v, /Recent exports/); assert.match(v, /Each file is kept for/); assert.match(v, /Download PDF/); assert.doesNotMatch(v, /formDialog|REASON|exportCsv\(|printReport\(/);
});
test('the email settings page can check the setup, shows each item as OK, Check or Fix, and never shows or saves the key', () => {
  const v = admin.slice(admin.indexOf('async function viewSettings'), admin.indexOf('// ---- insights')); assert.match(v, /callFn\('adminEmailCheck'\)/); assert.match(v, /Check email setup/); assert.match(v, /The key itself is never shown or saved here/); assert.match(fns, /exports\.adminEmailCheck = onCall/); assert.doesNotMatch(v.slice(v.indexOf('const checkEmail'), v.indexOf('const checkBox') + 3000), /RESEND_API_KEY'\)|apiKey|secret:/i);
});
test('SA-144: staff status can no longer be changed by a direct browser write, only role and permissions, and the screen never writes a status', () => {
  const m = rules.match(/match \/platformStaff\/\{staffUid\} \{[\s\S]*?\n    \}/)[0]; const upd = m.slice(m.indexOf('allow update')); assert.match(upd, /request\.resource\.data\.status == resource\.data\.status/); assert.match(upd, /get\('revokedAt', null\) == resource\.data\.get\('revokedAt', null\)/); assert.match(upd, /isPlatformAdmin\(\)/);
  assert.doesNotMatch(admin, /batch\.update\(doc\(db, 'platformStaff'[^)]*\)[^;]*status/); assert.match(fns, /exports\.adminStaffSetStatus = onCall/); assert.match(read('tests/staffstatus.rules.test.mjs'), /can no longer revoke/);
});
