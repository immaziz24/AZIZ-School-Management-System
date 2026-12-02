// Mark 2, batch B3: the Business expenses screen is wired in everywhere it must be, only calls functions that exist, and never builds HTML from server text.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ui = read('public/expenses-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const fns = read('functions/index.js');

test('the screen is registered: menu link, route, page title and the web-server whitelist', () => {
  assert.match(html, /data-r="expenses" href="#\/expenses"/);
  assert.match(admin, /name === 'expenses'\) \{ const m = await import\('\.\/expenses-admin\.mjs/);
  assert.match(admin, /NEW_TITLES = \{[^}]*expenses: 'Business expenses'/);
  assert.match(htaccess, /\|expenses-admin\\\.mjs\|/);
});
test('every function the screen calls exists, and every new B3 function is used by the screen except the scheduled one', () => {
  const used = [...new Set([...ui.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))];
  for (const n of used) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n + ' exists');
  for (const n of ['adminExpenseSave', 'adminExpenseVoid', 'adminExpenseList', 'adminRecurringSave', 'adminRecurringList', 'adminRecurringRun', 'adminProfitLoss']) assert.ok(used.includes(n), n + ' is used');
  assert.match(fns, /exports\.expenseRecurringScheduled = onSchedule\(/);
});
test('server text is shown as plain text only, and the screen holds no secrets or script-injection paths', () => {
  for (const bad of ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'document.write', 'eval(', 'new Function', 'localStorage', 'sessionStorage']) assert.ok(!ui.includes(bad), bad);
  assert.ok(!/AIza|secret|apiKey/i.test(ui)); assert.match(ui, /from '\.\/firebase-client\.mjs'/);
});
test('the screen never edits an entry in place: the only ways to change an expense are add and void', () => {
  assert.ok(!/adminExpenseUpdate|adminExpenseEdit|adminExpenseDelete/.test(ui + fns));
  assert.match(fns, /exports\.adminExpenseVoid[\s\S]*?voided: true/);
});
test('the expense and recurring collections have no browser access in the rules', () => {
  const rules = read('firestore.rules'); assert.ok(!/platformExpenses|platformRecurring/.test(rules), 'no rule names them, so they stay closed to browsers');
  assert.ok(!/match \/\{[a-z]+=\*\*\}/.test(rules), 'there is no catch-all that would open them'); // anything not named is denied by default
});
