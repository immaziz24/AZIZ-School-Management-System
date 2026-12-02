// Mark 3, batch B6: the domain health screen is wired in, read-only, shows server text as plain text, and calls only functions that exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/domains-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-061 to SA-064: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'domainhealth'\) \{ const m = await import\('\.\/domains-admin\.mjs\?v=[^']+'\); await m\.viewDomainHealth\(/); assert.match(admin, /domainhealth: 'Domain health'/);
  assert.match(html, /data-r="domainhealth" href="#\/domainhealth"/); assert.match(htaccess, /\|domains-admin\\\.mjs\|/); assert.match(cmd, /tests\/domains\.test\.mjs tests\/domains\.screens\.test\.mjs/);
});
test('the screen calls only the overview and the one-address check, both exist on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminDomainCheck', 'adminDomainOverview']); for (const n of called) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|window\.prompt/);
});
test('every status the server can give has a plain label on the screen, and the figures the screen reads exist on the server', () => {
  const statuses = ['healthy', 'dns-missing', 'dns-wrong', 'tls-expiring', 'tls-expired', 'tls-invalid', 'tls-unreachable', 'not-checked']; for (const s of statuses) assert.ok(screen.includes("'" + s + "'") || screen.includes(s + ':'), s);
  for (const f of ['problems', 'orphans', 'daysLeft', 'checkedMs', 'requestStatus', 'published', 'schoolName']) { assert.ok(screen.includes(f), 'screen ' + f); assert.ok(fns.includes(f), 'server ' + f); }
});
