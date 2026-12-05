// Mark 2, batch B6: the invoice schedule and bank reconciliation screen is wired in, shows server text as plain text, and never claims a bank match pays an invoice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/reconcile-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd');

test('SA-221 and SA-227: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'reconcile'\) \{ const m = await import\('\.\/reconcile-admin\.mjs\?v=[^']+'\); await m\.viewReconcile\(/); assert.match(admin, /reconcile: 'Recurring invoices and bank reconciliation'/);
  assert.match(html, /data-r="reconcile" data-tab="schedule" href="#\/reconcile\/schedule">Recurring invoices/); assert.match(html, /data-r="reconcile" data-tab="bank" href="#\/reconcile\/bank">Bank reconciliation/); assert.match(htaccess, /\|reconcile-admin\\\.mjs\|/);
  assert.match(cmd, /tests\/billing2\.test\.mjs tests\/billing2\.screens\.test\.mjs/);
});
test('the screen calls only the six B6 functions and renders text as plain text', () => {
  const called = [...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]).sort(); assert.deepEqual([...new Set(called)], ['adminBankImport', 'adminBankList', 'adminBankMatch', 'adminBankRelease', 'adminBillingScheduleOverview', 'adminBillingScheduleSet']);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});
test('every change carries an automatic reason of at least 10 characters, with no box to type in', () => {
  for (const fn of ['adminBillingScheduleSet', 'adminBankImport', 'adminBankMatch', 'adminBankRelease']) { const i = screen.indexOf("call('" + fn + "'"); const before = screen.slice(Math.max(0, i - 700), i); assert.match(before, /ask\(toast|reason/, fn); }
  assert.match(screen, /'Super Admin action: '/); assert.doesNotMatch(screen, /window\.prompt\(q/);
});
test('the screen tells the owner a match does not record a payment, and never calls anything that changes an invoice', () => {
  assert.match(screen, /never marks an invoice paid/); assert.match(screen, /Not yet:/); assert.doesNotMatch(screen, /call\('(?:markInvoicePaid|adminInvoice|recordPayment)/);
});
