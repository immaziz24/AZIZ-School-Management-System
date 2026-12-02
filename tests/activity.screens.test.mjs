// Mark 3, batch B3: the user activity screen is wired in, read-only, shows server text as plain text, and the recording stays server-only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/activity-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-191 to SA-195: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'activity'\) \{ const m = await import\('\.\/activity-admin\.mjs\?v=[^']+'\); await m\.viewActivity\(/); assert.match(admin, /activity: 'User activity'/);
  assert.match(html, /data-r="activity" href="#\/activity"/); assert.match(htaccess, /\|activity-admin\\\.mjs\|/); assert.match(cmd, /tests\/activity\.test\.mjs tests\/activity\.screens\.test\.mjs/);
});
test('the screen calls only the one read-only report, which exists on the server, and uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))]; assert.deepEqual(called, ['adminActivityReport']); assert.ok(/exports\.adminActivityReport = onCall/.test(fns));
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|window\.prompt/);
});
test('the figures the screen reads are the names the server sends back, and it says plainly that they are estimates', () => {
  for (const f of ['dau', 'wau', 'mau', 'activeNow', 'sessionsToday', 'sessionsPerUserToday', 'stickinessPct', 'byRole', 'byType', 'daily', 'centresToday', 'activeUsers', 'lastMs']) { assert.ok(screen.includes(f), 'screen ' + f); assert.ok(fns.includes(f), 'server ' + f); }
  assert.match(screen, /estimates/); assert.match(screen, /day recording began|Recording began/);
});
