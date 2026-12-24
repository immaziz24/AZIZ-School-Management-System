// AZIZ One Mark 05 Phase 20 (ECO291): no public page shows a sample address, email or phone number; the real mailboxes are used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('ECO291 no public site page shows the sample address, email or phone number', () => {
  const bad = []; for (const f of readdirSync(new URL('../public/site/', import.meta.url))) { if (!f.endsWith('.html')) continue; if (/example-saas|Sample Street|98300 00000/.test(rd('public/site/' + f))) bad.push(f); }
  assert.deepEqual(bad, []);
});
test('ECO291 the contact page lists the real sales and support mailboxes and no invented office or hours', () => {
  const c = rd('public/site/contact.html'); assert.doesNotMatch(c, /contact@azizschoolmanagementsystem\.com/, 'one public email (Legal & Compliance LC-004)'); assert.match(c, /support@azizschoolmanagementsystem\.com/); assert.doesNotMatch(c, /Head office|Mon – Sat/);
});
