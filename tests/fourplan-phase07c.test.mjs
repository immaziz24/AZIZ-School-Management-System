// Phase 07 follow-up (final names): refund/payment check against Razorpay's records, churn date stamp, and the screen wiring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const { compare } = req('../functions/refund-check.js');
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const E = (o = {}) => ({ schoolId: 's1', schoolName: 'School One', invoiceId: 'INV-AUTO-2026-12', paymentId: 'pay_AAA1', recorded: 2499, invoiceRefunded: 0, ...o });
const P = (o = {}) => ({ id: 'pay_AAA1', amount: 249900, currency: 'INR', status: 'captured', amount_refunded: 0, ...o });

test('matching payment and refund: no issues', () => {
  const r = compare([E()], { pay_AAA1: P() }); assert.deepEqual([r.checked, r.matching, r.issues.length], [1, 1, 0]);
  const refunded = compare([E({ invoiceRefunded: 500 })], { pay_AAA1: P({ amount_refunded: 50000, status: 'refunded' }) }); assert.equal(refunded.issues.length, 0);
});
test('every kind of difference is reported', () => {
  const kinds = (e, p) => compare([e], { pay_AAA1: p }).issues.map((x) => x.problem);
  assert.deepEqual(kinds(E(), null), ['not-found']); assert.deepEqual(kinds(E(), undefined), ['not-checked']);
  assert.deepEqual(kinds(E(), P({ amount: 100000 })), ['amount-differs']); assert.deepEqual(kinds(E(), P({ status: 'failed' })), ['not-captured']);
  assert.deepEqual(kinds(E(), P({ currency: 'USD' })), ['currency']);
  assert.deepEqual(kinds(E({ invoiceRefunded: 0 }), P({ amount_refunded: 50000 })), ['refund-differs'], 'refunded at Razorpay but not in the books');
  assert.deepEqual(kinds(E({ invoiceRefunded: 500 }), P({ amount_refunded: 0 })), ['refund-differs'], 'books say refunded but Razorpay shows none');
});
test('two card payments on one invoice: refunds are added up before comparing', () => {
  const r = compare([E({ invoiceRefunded: 300 }), E({ paymentId: 'pay_BBB2', recorded: 100 })], { pay_AAA1: P({ amount_refunded: 20000 }), pay_BBB2: P({ id: 'pay_BBB2', amount: 10000, amount_refunded: 10000 }) });
  assert.equal(r.issues.length, 0);
});
test('the check is read only and needs a platform admin', () => {
  const m = src.match(/exports\.adminRefundReconcile[\s\S]*?\n\}\);/); assert.ok(m, 'function exists'); assert.match(m[0], /requirePlatformAdmin/);
  assert.equal(/rzpCall\('(POST|PUT|PATCH|DELETE)'/.test(m[0]), false); assert.match(m[0], /rzpCall\('GET'/);
  assert.equal(/\.(set|update|create|delete)\(/.test(m[0]), false, 'writes nothing');
});
test('churn date: stamped once, only on the change to cancelled, never loops', () => {
  const m = src.match(/exports\.billingCancelStamp[\s\S]*?\n\}\);/)[0];
  assert.match(m, /after\.status !== 'cancelled'/); assert.match(m, /before\.status === 'cancelled'/); assert.match(m, /after\.cancelledOn/); assert.match(m, /cancelledOn: billIstDay/);
});
test('no new browser rules for any of this', () => {
  assert.equal(/refund-check|cancelledOn/.test(readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')), false);
});
test('the revenue screen is linked and shows movement and the refund check', { skip: !existsSync(new URL('../public/pricing-revenue-admin.mjs', import.meta.url)) }, () => {
  const s = readFileSync(new URL('../public/pricing-revenue-admin.mjs', import.meta.url), 'utf8');
  assert.match(s, /movementCard\(r\.movement\)/); assert.match(s, /adminRefundReconcile/); assert.match(s, /textContent|h\('/);
  const a = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'); assert.match(a, /name === 'pricingrev'/);
  const hub = readFileSync(new URL('../public/plan-hub-admin.mjs', import.meta.url), 'utf8'); assert.match(hub, /#\/pricingrev/);
  assert.match(hub, /export const TABS = \[[\s\S]*?\];/); assert.equal((hub.match(/\['[^']+', '#\/[^']*'\]/g) || []).length >= 12, true);
});
