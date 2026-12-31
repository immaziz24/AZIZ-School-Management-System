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

test('W017/W024 + owner 31 Dec 2026: only /login signs in; sign-in opens the login\'s own first product; no Remember choice', () => {
  const m = read('public/login.mjs'); const ht = read('.htaccess');
  assert.match(ht, /RewriteRule \^workspaces\/\?\$ \/login \[R=301,L\]/, '/workspaces only sends people to /login'); assert.match(ht, /RewriteRule \^login\/\?\$ public\/site\/login\.html \[L\]/);
  assert.match(m, /const CHOOSE = q\.get\('choose'\) === '1';/); assert.doesNotMatch(m, /workspaces\\\/\?\$/); assert.doesNotMatch(m, /li-remember|Remember my choice/);
  assert.match(m, /localStorage\.getItem\('aziz-free-registration'\)/); assert.match(m, /sessionStorage\.getItem\('aziz-exam-registration'\)/);
  assert.match(m, /'This link opens Exam Hub'/); assert.match(m, /'This link cannot open on this login'/); assert.match(m, /Nothing else is added to your login by itself/);
  const idx = read('functions/index.js'); const body = idx.slice(idx.indexOf('exports.accountHome'), idx.indexOf('exports.adminAccountOrigins'));
  assert.match(body, /if \(!i\.exists \|\| \(i\.data\(\)\.status && i\.data\(\)\.status !== 'active'\)\) continue;/, 'W024 suspended workspaces are not destinations');
  assert.match(body, /const own = items\.filter\(\(x\) => x\.kind === origin\); const originItem = own\.find\(\(x\) => \/owner\/i\.test\(x\.role\)\) \|\| own\[0\];/);
  assert.doesNotMatch(body, /remember|defaultWorkspace/);
  assert.match(read('public/origins-admin.mjs'), /\]\.filter\(Boolean\)\);/, 'no "null" text on the migration page');
});

test('W020: switching away from a running test warns first; W021-W023 migration page is owner-only for changes', () => {
  assert.match(read('public/exam-app.mjs'), /S\.d\.active && !S\.d\.active\.expired && !confirm\('You have a test in progress\./);
  const idx = read('functions/index.js'); const i = idx.indexOf('exports.adminAccountOrigins'); const body = idx.slice(i, i + 1600);
  assert.match(body, /await requirePlatformAdmin\(request\)/); assert.match(body, /if \(!owner\) throw new HttpsError\('permission-denied', 'Only the owner can change account origins\.'\);[\s\S]*action === 'apply'/);
  assert.match(read('functions/origin-migration.js'), /if \(backupConfirmed !== true\) return \{ ok: false/); assert.match(read('.htaccess'), /RewriteRule \^admin-origins\/\?\$ public\/origins-admin\.html \[L\]/);
  assert.match(read('public/origins-admin.html'), /noindex/);
});

test('owner 31 Dec 2026: "Continue with Google" styles itself (G logo, full height) and explains how Google sign-in works, on every sign-in page', () => {
  const g = read('public/google-signin.mjs');
  assert.match(g, /min-height:48px/); assert.match(g, /"#4285F4"/); assert.doesNotMatch(g, /innerHTML/); assert.match(g, /'or'/);
  assert.match(g, /Works only if your AZIZ login uses the same Google email/); assert.match(g, /Google never makes a new AZIZ account/); assert.match(g, /never your Google password/);
  for (const f of ['public/login.mjs', 'public/institution.mjs', 'public/sign-in.mjs']) assert.match(read(f), /google-signin\.mjs\?v=gs-2/, f);
  assert.match(read('public/site/login.html'), /login\.mjs\?v=lg-5/);
});
