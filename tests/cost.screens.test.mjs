// Mark 3, batch B4: the cost per account screen is wired in, shows server text as plain text, says every figure is an estimate, and calls only functions that exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/costs-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-251 to SA-255: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'costattr'\) \{ const m = await import\('\.\/costs-admin\.mjs\?v=[^']+'\); await m\.viewCostAttribution\(/); assert.match(admin, /costattr: 'Cost per account'/);
  assert.match(html, /data-r="costattr" href="#\/costattr"/); assert.match(htaccess, /\|costs-admin\\\.mjs\|/); assert.match(cmd, /tests\/cost\.test\.mjs tests\/cost\.screens\.test\.mjs/);
});
test('the screen calls only the report and the share setting, both exist on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminCostAttribution', 'adminCostAttributionSet']); for (const n of called) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});
test('the figures the screen reads are the names the server sends back, and it never presents them as a bill', () => {
  for (const f of ['readCost', 'writeCost', 'deleteCost', 'functionsCost', 'authCost', 'totalCost', 'sharePct', 'tcPctSet', 'haveUsage', 'haveCost', 'allocated', 'firestoreCost']) { assert.ok(screen.includes(f), 'screen ' + f); assert.ok(fns.includes(f), 'server ' + f); }
  assert.match(screen, /estimate/); assert.match(screen, /not a bill/); assert.match(screen, /Google Cloud Billing/);
});
