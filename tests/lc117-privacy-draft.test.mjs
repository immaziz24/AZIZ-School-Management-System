// Batch 117 live-check fixes: the Privacy Policy has its own AZIZ draft (it was empty), with the same retention numbers the
// nightly job uses and no promise of owner emails (not set up); the payment-check school box asks for a school ID instead of an error.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { DRAFTS } = require('../functions/policy-drafts.js');
test('Privacy Policy draft: complete, filled from the business identity, retention matches the job', () => {
  const p = DRAFTS.privacy; assert.ok(Array.isArray(p) && p.length >= 10);
  const body = p.map((x) => x.title + '\n' + x.body).join('\n');
  for (const w of ['data fiduciary', 'Razorpay', 'Mumbai', 'Grievance officer', 'Data Protection Board', '365 days', '730 days', '8 years', '{{supportEmail}}', '{{proprietor}}']) assert.ok(body.includes(w), w);
  assert.doesNotMatch(body, /\[OPEN/); assert.doesNotMatch(body, /by email or in the app/); assert.ok(p.every((x) => x.audiences.includes('all')));
  assert.equal(new Set(p.map((x) => x.id)).size, p.length);
});
test('Payment checks: an empty school box gives a plain hint, not a server error', () => {
  const t = readFileSync(new URL('../public/commerce-admin.mjs', import.meta.url), 'utf8'); assert.match(t, /Type a school ID first/);
});
test('About page: no stray punctuation', () => { assert.doesNotMatch(readFileSync(new URL('../public/site/about.html', import.meta.url), 'utf8').replace(/<style[\s\S]*?<\/style>/g, ''), /,\./); });
test('Data requests list shows every status by default (a moved request arrives already identity-checked)', () => {
  const t = readFileSync(new URL('../public/privacy-admin.mjs', import.meta.url), 'utf8'); assert.match(t, /let status = '';/); assert.doesNotMatch(t, /let status = 'received'/);
  assert.match(readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'), /privacy-admin\.mjs\?v=lc117-1/);
});
test('Delivery draft does not claim the AZIZ One app works before it is released', () => {
  const body = DRAFTS.delivery.map((x) => x.body).join('\n'); assert.match(body, /AZIZ One Android app once it is released/); assert.doesNotMatch(body, /in a web browser and in the AZIZ One app\./);
});
