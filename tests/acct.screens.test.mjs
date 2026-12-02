// Mark 3, batch B2: the account money screen is wired in, read-only, shows server text as plain text, and calls only functions that exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/accounts-money-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-186 to SA-190: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'accountmoney'\) \{ const m = await import\('\.\/accounts-money-admin\.mjs\?v=[^']+'\); await m\.viewAccountMoney\(/); assert.match(admin, /accountmoney: 'Account money and growth'/);
  assert.match(html, /data-r="accountmoney" href="#\/accountmoney"/); assert.match(htaccess, /\|accounts-money-admin\\\.mjs\|/); assert.match(cmd, /tests\/acct\.test\.mjs tests\/acct\.screens\.test\.mjs/);
});
test('the screen calls only the two read-only functions, both exist on the server, and nothing is written from the page', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminAccountMoneyReport', 'adminCoachingGrowth']); for (const n of called) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|window\.prompt/);
});
test('the figures the screen reads are the names the server sends back', () => {
  for (const f of ['outstandingPaise', 'overduePaise', 'overdueDebtors', 'collected30Paise', 'pendingReceipts', 'collectedByMonth', 'salariesPaise', 'expensesPaise', 'outPaise', 'byCategory', 'newCentres', 'totalCentres', 'activeNow']) { assert.ok(screen.includes(f), 'screen ' + f); assert.ok(fns.includes(f), 'server ' + f); }
});
