// AZIZ One Mark 05 Phase 20 (ECO289, ECO291): the public privacy page is real text with a real contact, and matches the live retention periods.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const page = rd('public/site/privacy.html');
const main = page.slice(page.indexOf('page-hero'), page.indexOf('</footer>') > 0 ? page.indexOf('<footer') : page.length);

test('ECO289 the privacy page is no longer sample text and has no placeholder contact', () => {
  assert.doesNotMatch(page, /Sample text|Sample:|example-saas|Sample Street|98300 00000/);
  assert.match(main, /Last updated 10 December 2026/);
});

test('ECO289 and ECO291 the support email is the real mailbox, shown in the policy and the footer', () => {
  assert.ok((page.match(/support@azizschoolmanagementsystem\.com/g) || []).length >= 3);
});

test('ECO289 the policy covers each kind of data the system stores, and says nothing is sold', () => {
  for (const w of ['Account details', 'Teacher ID and profile', 'Attendance check-ins', 'Earnings statements', 'Notification token', 'do not sell', 'expires', 'Mumbai', 'audit']) assert.ok(page.includes(w), w);
});

test('ECO289 the retention periods match the live platform setting (365, 365, 730, 365) and the page does not promise automatic deletion', () => {
  for (const w of ['selfies 365 days', 'visitor logs 365 days', 'messages 730 days', '365 days after it is archived']) assert.ok(page.includes(w), w);
  assert.doesNotMatch(page, /automatically (deleted|removed)|removed or made anonymous/);
});

test('ECO291 the privacy page is served at /privacy', () => {
  assert.match(rd('.htaccess'), /\(features\|pricing\|about\|contact\|security\|privacy\|terms\|register\)/);
});
