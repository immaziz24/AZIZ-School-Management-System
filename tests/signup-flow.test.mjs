// School signup (24 Dec 2026, owner request): problems show as a red animated alert, the web name tidies itself,
// and a new account is signed out after creating its school and sent to the sign-in page with a one-time note.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const pf = rd('public/platform.mjs'); const html = rd('public/index.html');

test('signup uses its own red animated alerts instead of the browser bubble', () => {
  assert.match(html, /<form id="signup-form" novalidate>/);
  assert.match(pf, /@keyframes su-shake/); assert.match(pf, /prefers-reduced-motion: reduce\)\{\.su-alert,\.su-bad\{animation:none\}/);
  assert.match(pf, /auth\/email-already-in-use'\) signupAlert\('This email is already registered\./);
  assert.match(pf, /signup\.status\.setAttribute\('role', 'alert'\)/);
  assert.doesNotMatch(pf.slice(pf.indexOf("signup.form.addEventListener('submit'"), pf.indexOf('// ---------- Invitations')), /signup\.status\.textContent =/);
});

test('a new account is signed out and sent to sign in; an already signed-in owner still opens the new school', () => {
  const h = pf.slice(pf.indexOf("signup.form.addEventListener('submit'"), pf.indexOf('// ---------- Invitations'));
  assert.match(h, /newAccount = true/); assert.match(h, /if \(newAccount\) \{[\s\S]{0,400}await signOut\(auth\)[\s\S]{0,120}location\.href = '\/app\?school=' \+ encodeURIComponent\(slug\) \+ '#signin'/);
  assert.match(pf, /sessionStorage\.removeItem\('aziz-signup-done'\)/); assert.match(pf, /note\.textContent = 'Your school '/);
  assert.doesNotMatch(pf, /innerHTML/);
});

test('the web name box turns capitals, spaces and underscores into a valid name', () => {
  assert.match(pf, /replace\(\/\[\\s_\]\+\/g, '-'\)/);
  assert.equal((html.match(/platform\.mjs\?v=batch-113-signup/g) || []).length, 2);
});
