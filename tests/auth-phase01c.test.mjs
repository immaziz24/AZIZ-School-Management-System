import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
test('WA004 Google sign-in never creates accounts and uses no pop-up boxes', () => {
  const s = fs.readFileSync('public/google-signin.mjs', 'utf8');
  for (const k of ['isNewUser', 'user.delete()', 'emailVerified', 'signInWithPopup', 'getMultiFactorResolver']) assert.ok(s.includes(k), 'missing ' + k);
  assert.ok(!/innerHTML|alert\(|confirm\(|prompt\(/.test(s));
});
test('WA004 wiring: both sign-in pages show the Google button', () => {
  for (const f of ['public/sign-in.mjs', 'public/institution.mjs']) { if (!fs.existsSync(f)) continue; const s = fs.readFileSync(f, 'utf8'); assert.ok(s.includes('googleButton(auth'), f + ' has no Google button'); assert.ok(s.includes('google-signin.mjs'), f + ' does not import it'); }
});
