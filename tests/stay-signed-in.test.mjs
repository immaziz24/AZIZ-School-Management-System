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
  for (const p of ['public/sign-in.mjs', 'public/session-guard.mjs', 'public/institution.mjs']) assert.ok(read(p).includes('session-policy.mjs?v=sp-3'), p);
  assert.equal((read('public/index.html').match(/sign-in\.mjs\?v=batch-181-switch/g) || []).length, 2);
  for (const p of ['public/admin.html', 'public/institution.html']) assert.ok(read(p).includes('session-guard.mjs?v=sg-10-cards'), p);
  // Manual and remote sign-out still work.
  assert.ok(policy.includes("callable('authSignOutEverywhere')") && policy.includes("out('revoked')"));
});

test('nobody is signed out by time: new file versions so browsers drop the old timed copy, and old time-out notes are hidden', () => {
  const logic = readFileSync('public/session-policy-logic.mjs', 'utf8');
  assert.match(logic, /AUTO_SIGN_OUT = false/);
  for (const p of ['public/sign-in.mjs', 'public/session-guard.mjs', 'public/institution.mjs']) assert.match(readFileSync(p, 'utf8'), /session-policy\.mjs\?v=sp-3/);
  assert.match(readFileSync('public/session-policy.mjs', 'utf8'), /session-policy-logic\.mjs\?v=sp-3/);
  assert.match(readFileSync('public/session-policy.mjs', 'utf8'), /if \(!AUTO_SIGN_OUT && r !== 'revoked'\) return '';/);
  for (const p of ['public/admin.html', 'public/institution.html']) assert.match(readFileSync(p, 'utf8'), /session-guard\.mjs\?v=sg-10-cards/);
});
