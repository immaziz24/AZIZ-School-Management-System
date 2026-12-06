// SA-275: the school, tuition and coaching apps report their own errors to errorReports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/error-report.mjs', import.meta.url), 'utf8');
const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');

test('SA-275 reporter listens for errors and unhandled promise failures', () => {
  assert.match(src, /addEventListener\('error'/);
  assert.match(src, /addEventListener\('unhandledrejection'/);
});
test('SA-275 reporter writes only the fields the rules allow, with the person\'s own uid and server time', () => {
  assert.ok(src.includes("doc(getFirestore(app), 'errorReports', id)"));
  for (const k of ['uid: user.uid', 'message,', 'page:', 'agent:', 'at: serverTimestamp()']) assert.ok(src.includes(k), k);
  const block = rules.slice(rules.indexOf('match /errorReports/'), rules.indexOf('match /accessAttempts/'));
  assert.match(block, /keysOnly\(\['uid', 'schoolId', 'message', 'page', 'agent', 'at'\]\)/);
  assert.match(block, /E-\[A-Za-z0-9-\]\{4,40\}/);
});
test('SA-275 id fits the rule, message is cut to 300, and reporting never throws or floods', () => {
  assert.match(src, /'E-' \+ Date\.now\(\)\.toString\(36\) \+ '-' \+ Math\.random\(\)\.toString\(36\)\.slice\(2, 8\)/);
  assert.match(src, /clip\(raw && raw\.message \? raw\.message : raw, 300\)/);
  assert.match(src, /MAX_PER_PAGE = 5/);
  assert.match(src, /catch \{\s*return false;/);
  assert.match(src, /if \(!user\) return false/);
});
test('SA-275 tuition and coaching load the reporter; the main app has its own; Super Admin has none', () => {
  const idx = readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
  const ins = readFileSync(new URL('../public/institution.html', import.meta.url), 'utf8');
  const adm = readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8');
  assert.match(idx, /errorReports/);
  assert.match(ins, /error-report\.mjs\?v=er-1/);
  assert.ok(!/error-report/.test(adm));
});
