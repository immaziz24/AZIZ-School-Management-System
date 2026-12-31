// Website & Database Volume 01, Mark 03 (W017-W024): login routing and moving existing customers. Pure rules and static checks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../functions/account-policy.js'); const M = require('../functions/origin-migration.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');

test('W018: a return link is opened, offered for activation, or explained — never silently dropped', () => {
  const items = [{ url: '/tuition' }]; const adds = P.addOptions('tuition', {});
  assert.deepEqual(P.nextCheck('/tuition#/students', items, 'tuition', adds), { status: 'ok', url: '/tuition#/students' });
  assert.deepEqual(P.nextCheck('/exam-hub#/mocks/full', items, 'tuition', adds), { status: 'activate', product: 'exam', url: '/exam-hub#/mocks/full' }, 'a WhatsApp mock-test link for a tuition-first login');
  assert.match(P.nextCheck('/exam-hub', [{ url: '/coaching' }], 'coaching', []).message, /Coaching Centre account/);
  assert.match(P.nextCheck('/coaching', items, 'tuition', adds).message, /cannot add a Coaching Centre/);
  assert.match(P.nextCheck('/app?school=abc', items, 'tuition', adds).message, /school this login does not belong to/);
  assert.equal(P.nextCheck('https://evil.example', items, 'tuition', adds).status, 'ignored'); assert.equal(P.nextCheck('', items, 'tuition', adds), null);
});

test('W022: the backfill decides from registration history only; both products before Mark 02 is quarantined', () => {
  assert.deepEqual(M.decideOrigin({ stored: 'exam' }), { action: 'keep', origin: 'exam' }, 'an origin is never overwritten');
  assert.equal(M.decideOrigin({ inst: { type: 'coaching', id: 'ins-1' } }).origin, 'coaching');
  assert.equal(M.decideOrigin({ exam: {} }).origin, 'exam');
  assert.equal(M.decideOrigin({ inst: { type: 'tuition' }, exam: { activatedFrom: 'tuition' } }).origin, 'tuition');
  assert.equal(M.decideOrigin({ inst: { type: 'tuition' }, exam: {} }).action, 'quarantine'); assert.equal(M.decideOrigin({}).action, 'skip');
  assert.doesNotMatch(read('functions/origin-migration.js'), /where\('email'/, 'never matched by email');
});

test('W017/W019/W024: /login resumes half-done signups, shows /workspaces with Remember choice, and explains when nothing is left', () => {
  const m = read('public/login.mjs');
  assert.match(m, /\/\^\\\/workspaces\\\/\?\$\/\.test\(location\.pathname\)/); assert.match(read('.htaccess'), /RewriteRule \^\(login\|workspaces\)\/\?\$ public\/site\/login\.html \[L\]/);
  assert.match(m, /localStorage\.getItem\('aziz-free-registration'\)/); assert.match(m, /sessionStorage\.getItem\('aziz-exam-registration'\)/);
  assert.match(m, /Remember my choice: open it straight away next time/); assert.match(m, /call\('accountHome', \{ remember: w\.key \}\)/);
  assert.match(m, /'This link opens Exam Hub'/); assert.match(m, /'This link cannot open on this login'/); assert.match(m, /Nothing else is added to your login by itself/);
  const idx = read('functions/index.js');
  assert.match(idx, /if \(!i\.exists \|\| \(i\.data\(\)\.status && i\.data\(\)\.status !== 'active'\)\) continue;/, 'W024 suspended workspaces are not destinations');
  assert.match(idx, /const home = \(nextInfo && nextInfo\.status === 'ok' \? nextInfo\.url : ''\) \|\| \(items\.length === 1 \? items\[0\]\.url : pref \? pref\.url : ''\);/);
});

test('W020: switching away from a running test warns first; W021-W023 migration page is owner-only for changes', () => {
  assert.match(read('public/exam-app.mjs'), /S\.d\.active && !S\.d\.active\.expired && !confirm\('You have a test in progress\./);
  const idx = read('functions/index.js'); const i = idx.indexOf('exports.adminAccountOrigins'); const body = idx.slice(i, i + 1600);
  assert.match(body, /await requirePlatformAdmin\(request\)/); assert.match(body, /if \(!owner\) throw new HttpsError\('permission-denied', 'Only the owner can change account origins\.'\);[\s\S]*action === 'apply'/);
  assert.match(read('functions/origin-migration.js'), /if \(backupConfirmed !== true\) return \{ ok: false/); assert.match(read('.htaccess'), /RewriteRule \^admin-origins\/\?\$ public\/origins-admin\.html \[L\]/);
  assert.match(read('public/origins-admin.html'), /noindex/);
});
