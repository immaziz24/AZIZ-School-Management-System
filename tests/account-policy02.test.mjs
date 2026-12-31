// Website & Database Volume 01, Mark 02 (W009-W016): Option A account policy. Pure rules and static checks of the pages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('../functions/account-policy.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');

test('W013-W015: the decision table (origin × product)', () => {
  const ok = (o, p, a) => P.decide(o, p, { activate: a }).ok;
  for (const p of ['tuition', 'coaching', 'exam']) { assert.equal(P.decide(null, p).mode, 'create', 'a new login may start with ' + p); assert.equal(P.decide(p, p).mode, 'existing', p + ' again returns the existing record'); }
  assert.equal(ok('tuition', 'exam', true), true, 'tuition first: Exam Hub by explicit activation'); assert.equal(P.decide('tuition', 'exam').needsActivation, true, 'never without the explicit activation');
  for (const a of [true, false]) assert.match(P.decide('tuition', 'coaching', { activate: a }).message, /cannot add a Coaching Centre/, 'owner 31 Dec 2026: a tuition login can never add a Coaching Centre');
  for (const p of ['tuition', 'exam']) for (const a of [true, false]) assert.equal(ok('coaching', p, a), false, 'coaching first blocks ' + p + ' even by direct request');
  for (const p of ['tuition', 'coaching']) for (const a of [true, false]) assert.equal(ok('exam', p, a), false, 'exam first blocks ' + p);
  assert.equal(ok('school', 'exam', true), false); assert.equal(P.decide(null, 'school').ok, false, 'unknown product');
});

test('W013/W014/W015: "Add workspace" offers only what the origin allows, once each', () => {
  assert.deepEqual(P.addOptions('tuition', {}).map((x) => x.product), ['exam'], 'Exam Hub only'); assert.deepEqual(P.addOptions('tuition', { exam: true }), []);
  assert.deepEqual(P.addOptions('tuition', { coaching: true, exam: true }), []);
  assert.deepEqual(P.addOptions('coaching', {}), []); assert.deepEqual(P.addOptions('exam', {}), []); assert.deepEqual(P.addOptions(null, {}), []);
});

test('W009: the return address after sign-in is internal and one of this login\'s own places', () => {
  const items = [{ url: '/tuition' }, { url: '/exam-hub' }, { url: '/app?school=abcd-school' }];
  assert.equal(P.safeNext('/exam-hub#/profile/settings', items), '/exam-hub#/profile/settings'); assert.equal(P.safeNext('/app?school=abcd-school', items), '/app?school=abcd-school');
  assert.equal(P.safeNext('/coaching-centre?activate=1', items), ''); assert.equal(P.safeNext('/account', items), '/account');
  for (const bad of ['https://evil.example/x', '//evil.example', '/admin', '/coaching', 'javascript:alert(1)', '/exam-hub/../admin', '']) assert.equal(P.safeNext(bad, items), '', bad);
});

test('W009/W010: /login signs in with email or Google, offers recovery and verification, and says nothing about an email before sign-in', () => {
  const m = read('public/login.mjs'); const page = read('public/site/login.html');
  assert.match(page, /<script type="module" src="\/login\.mjs\?v=lg-3"><\/script>/); assert.match(page, /<meta name="robots" content="noindex">/);
  assert.match(m, /signInWithEmailAndPassword/); assert.match(m, /googleButton\(auth, say\)/); assert.match(m, /sendPasswordResetEmail/); assert.match(m, /verifyInstitutionOtp/);
  assert.match(m, /If this email has an AZIZ login, a reset link is on its way/); assert.match(m, /'Email or password is not right\.'/);
  assert.match(m, /linkWithPopup\(auth\.currentUser, new GoogleAuthProvider\(\)\)/, 'a second method is linked only while signed in');
  assert.match(m, /call\('accountHome', \{ next: NEXT \}\)/); assert.doesNotMatch(m, /fetchSignInMethodsForEmail/, 'no email lookup before sign-in');
  assert.match(m, /getMultiFactorResolver/, 'a second factor is still asked for');
  const ht = read('.htaccess'); assert.match(ht, /RewriteRule \^\(login\|workspaces\)\/\?\$ public\/site\/login\.html \[L\]/); assert.match(ht, /login\\\.mjs\|/); assert.match(read('public/robots.txt'), /Disallow: \/login/);
  for (const f of ['index', 'features', 'register', 'exams', 'tuition-teacher']) assert.match(read('public/site/' + f + '.html'), /<a class="btn" href="\/login">Sign in<\/a>/, f);
  assert.match(read('public/auth-bridge.mjs'), /a\[href="\/login"\]/);
});

test('W011/W016: the origin is claimed in the same transaction as the first product, and every path asks the policy', () => {
  const idx = read('functions/index.js'); const hub = read('functions/exam-hub.js');
  assert.match(idx, /const pol = await accountPolicy\.check\(tx, uid, type, \{ activate: data\.activate === true, legacy \}\);/);
  assert.match(hub, /const pol = policy \? await policy\.check\(tx, uid, 'exam', \{ activate, legacy: origin \}\)/);
  assert.match(read('functions/account-policy.js'), /tx\.create\(ref, \{ uid, origin: origin \|\| product/);
  assert.equal((read('firestore.rules').match(/accountOrigins/g) || []).length, 0, 'server-only, no client rules');
  assert.match(hub, /if \(origin === 'coaching'\) throw new HttpsError\('permission-denied', 'Exam Hub is not available on a Coaching Centre account\.'\)/);
});

test('W013/W014: switching — tuition-first gets Switch workspace and Add workspace (Exam Hub only); coaching-first and exam-first do not', () => {
  const inst = read('public/institution.mjs'); assert.match(inst, /list\.some\(\(x\) => x\.type === 'tuition' && x\.role === 'owner'\)\) import\('\.\/workspace-switch\.mjs\?v=ws1-4'\)/);
  assert.match(read('public/workspace-switch.mjs'), /exam: 'Exam Hub', add: 'Coaching Centre or Exam Hub'/);
  assert.match(read('functions/index.js'), /out\.push\(\{ kind: 'add', id: 'add', name: 'Add workspace', url: '\/login\?choose=1' \}\)/);
  const ea = read('public/exam-app.mjs'); assert.match(ea, /d\.profile && d\.profile\.origin === 'tuition' && !S\.places\) placesFn\(\{\}\)/); assert.match(ea, /S\.places && S\.places\.length > 1 \? h\('div', \{ class: 'who ws' \}, h\('button', \{ type: 'button', id: 'ws-btn'/, 'a visible one-click switch in the Exam Hub bar');
  const reg = read('public/register.mjs'); assert.match(reg, /if \(ACTIVATE\) \{ root\.append\(h\('div', \{ class: 'card formcard' \}, h\('h3', \{\}, 'Coaching Centres are registered separately'\)/);
  assert.doesNotMatch(reg, /activate: true/, 'the coaching form never asks the server to activate'); assert.doesNotMatch(read('public/site/coaching-centre.html'), />sign in<\/a>/, 'the staff note is not renamed to Open dashboard'); assert.match(read('public/exam-register.mjs'), /action: 'activateExam', args: \{ confirm: true/);
});

test('Batch 126: the coaching app header stays on one line (the centre picker is not full width)', () => {
  const html = read('public/institution.html');
  assert.match(html, /header\.bar \.bar-actions\{flex-wrap:nowrap;margin-left:auto\}/); assert.match(html, /header\.bar \.bar-actions select\{width:auto;max-width:260px;/);
});
