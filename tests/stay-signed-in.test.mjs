// Owner's rule (23 Dec 2026): nobody is signed out automatically. Only the person (or "Sign out everywhere" / a device sign-out) ends a session.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AUTO_SIGN_OUT } from '../public/session-policy-logic.mjs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('no automatic sign-out: switch off, check() stops before any timer rule, no idle timers anywhere', () => {
  assert.equal(AUTO_SIGN_OUT, false);
  const policy = read('public/session-policy.mjs');
  assert.match(policy, /function check\(\) \{\r?\n\s+if \(!AUTO_SIGN_OUT\) \{[^\r\n]*return; \}/, 'the idle / time-limit / browser-closed check returns at once');
  assert.match(policy, /export function rememberBox\(\) \{\r?\n\s+if \(!AUTO_SIGN_OUT\)/, 'no "keep me signed in" box: everyone stays signed in');
  assert.ok(policy.includes("session-policy-logic.mjs?v=sp-3"));
  assert.match(read('public/sign-in.mjs'), /const IDLE_MINUTES = 0;/);
  assert.match(read('public/session-guard.mjs'), /const IDLE_MINUTES = 0;/);
  for (const p of ['public/sign-in.mjs', 'public/session-guard.mjs', 'public/institution.mjs']) assert.ok(read(p).includes('session-policy.mjs?v=sp-4'), p);
  assert.equal((read('public/index.html').match(/sign-in\.mjs\?v=batch-200-sa09/g) || []).length, 2);
  for (const p of ['public/admin.html', 'public/institution.html']) assert.ok(read(p).includes('session-guard.mjs?v=sg-15-b44'), p);
  // Manual and remote sign-out still work.
  assert.ok(policy.includes("callable('authSignOutEverywhere')") && policy.includes("out('revoked')"));
});

test('nobody is signed out by time: new file versions so browsers drop the old timed copy, and old time-out notes are hidden', () => {
  const logic = readFileSync('public/session-policy-logic.mjs', 'utf8');
  assert.match(logic, /AUTO_SIGN_OUT = false/);
  for (const p of ['public/sign-in.mjs', 'public/session-guard.mjs', 'public/institution.mjs']) assert.match(readFileSync(p, 'utf8'), /session-policy\.mjs\?v=sp-4/);
  assert.match(readFileSync('public/session-policy.mjs', 'utf8'), /session-policy-logic\.mjs\?v=sp-3/);
  assert.match(readFileSync('public/session-policy.mjs', 'utf8'), /if \(!AUTO_SIGN_OUT && r !== 'revoked'\) return '';/);
  for (const p of ['public/admin.html', 'public/institution.html']) assert.match(readFileSync(p, 'utf8'), /session-guard\.mjs\?v=sg-15-b44/);
});

// Batch 26: browsers were signed out overnight. After the computer woke, the session check left before the sign-in was refreshed,
// the server saw no sign-in (401 "auth: MISSING" in the logs) and the page took that as "expired" and signed the person out.
test('Batch 26: a failed session check never signs anyone out; only "revoked" from the server does', () => {
  const s = read('public/session-policy.mjs'); const ping = s.slice(s.indexOf('async function ping()'), s.indexOf('function check()'));
  assert.doesNotMatch(ping, /out\('expired'\)/, 'no sign-out on an error'); assert.match(ping, /r\.revoked === true\) out\('revoked'\)/); assert.match(ping, /catch \{ \/\* never a reason to sign out \*\/ \}/);
  assert.match(ping, /getIdToken\(\); \} catch \{ return; \}/, 'waits for a fresh sign-in first');
  assert.match(read('functions/index.js'), /exports\.authSessionPing = onCall\(authSessionOpts02, async \(request\) => \{ if \(!request\.auth\) return \{ revoked: false, skipped: true \};/);
  assert.equal(read('public/session-policy-logic.mjs').includes('export const AUTO_SIGN_OUT = false;'), true, 'automatic sign-out stays off');
});
