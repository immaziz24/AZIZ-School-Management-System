// Mark 3, batch B1: the sales CRM screen is wired in, shows server text as plain text, and its stage buttons match the server rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/sales-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-231 to SA-240: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'sales'\) \{ const m = await import\('\.\/sales-admin\.mjs\?v=[^']+'\); await m\.viewSales\(/); assert.match(admin, /sales: 'Sales CRM'/);
  assert.match(html, /data-r="sales" href="#\/sales"/); assert.match(htaccess, /\|sales-admin\\\.mjs\|/); assert.match(cmd, /tests\/crm\.test\.mjs tests\/crm\.screens\.test\.mjs/);
});
test('the screen calls only the CRM functions, and every one of them exists on the server', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminLeadList', 'adminLeadSave', 'adminLeadStage', 'adminQuoteList', 'adminQuoteSave', 'adminSalesOverview', 'adminTargetSet']); for (const n of called) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});
test('the stage buttons on the screen are exactly the steps the server allows, and the sources and lost reasons match too', () => {
  const grab = (text, name) => new Function('return ' + text.match(new RegExp('const ' + name + ' = (\\{[^;]*\\}|\\[[^;]*\\]);'))[1])();
  assert.deepEqual(grab(screen, 'NEXT'), grab(fns, 'CRM_NEXT')); assert.deepEqual(grab(screen, 'SOURCES'), grab(fns, 'CRM_SOURCES')); assert.deepEqual(grab(screen, 'LOST'), grab(fns, 'CRM_LOST'));
});
test('the screen never claims to send anything and asks for a reason before setting a target', () => {
  assert.match(screen, /sends no messages and creates no accounts/); assert.match(screen, /ask\(toast, 'Why set this target\?'\)/);
});
