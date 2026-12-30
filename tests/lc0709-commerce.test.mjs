// Legal & Compliance Mark 03 Phases 07 to 09 (LC-021 to LC-033): pure rules and wiring, without the emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
const C = require('../functions/commerce.js'); const P = require('../functions/policies.js'); const { DRAFTS } = require('../functions/policy-drafts.js');
const DAY = 86400000;

test('LC-021: AZIZ and institution money never mix; test or live comes from the key', () => {
  assert.equal(C.modeOfKey('rzp_test_abc'), 'test'); assert.equal(C.modeOfKey('rzp_live_abc'), 'live'); assert.equal(C.modeOfKey(''), 'none');
  assert.deepEqual(C.scopeFields('aziz', 'rzp_test_x', 'school:a'), { merchantScope: 'aziz', mode: 'test', workspaceId: 'school:a' });
  const ok = C.merchantCheck({ azizKeyId: 'rzp_test_AZIZ', gateways: [{ id: 'sch_a', keyId: 'rzp_test_SCHOOL' }], payOrders: [{ id: 'o1', mode: 'test', notesKind: 'aziz-invoice' }], feeOrders: [{ id: 'f1', mode: 'test', notesKind: 'aziz-fee' }], liveApproved: false });
  assert.equal(ok.ok, true);
  const bad = C.merchantCheck({ azizKeyId: 'rzp_live_AZIZ', gateways: [{ id: 'sch_b', keyId: 'rzp_live_AZIZ' }], payOrders: [{ id: 'o2', notesKind: 'aziz-fee' }], feeOrders: [], liveApproved: false });
  assert.deepEqual(bad.issues.map((x) => x.kind).sort(), ['live-key', 'live-key', 'pooled-key', 'wrong-side']);
  assert.match(rd('functions/plan-pay.js'), /commerce\.scopeFields\('aziz', keyId\(\), 'school:' \+ schoolId\)/); assert.match(rd('functions/fee-gateway.js'), /merchantScope: 'institution'/);
});

test('LC-022: Razorpay\'s own figures cap a refund; only "processed" counts as money sent; a retry reuses Razorpay\'s refund', () => {
  assert.equal(C.providerRoom({ status: 'captured', amount: 199900, amount_refunded: 50000 }), 149900); assert.equal(C.providerRoom({ status: 'authorized', amount: 100 }), 0); assert.equal(C.providerRoom(null), 0);
  assert.equal(C.refundStateOf('processed'), 'completed'); assert.equal(C.refundStateOf('pending'), 'pending'); assert.equal(C.refundStateOf('failed'), 'failed');
  const r = rd('functions/refunds.js'); assert.match(r, /x\.notes && x\.notes\.refundId === id/); assert.match(r, /r\.amountPaise > room/); assert.match(r, /'pending'/);
  assert.match(rd('functions/index.js'), /rzpRefundsOf: \(paymentId\) => rzpCall\('GET', '\/payments\/' \+ encodeURIComponent\(paymentId\) \+ '\/refunds'\)/);
});

test('LC-023: dispute steps only move forward; evidence refuses payment secrets; deadlines', () => {
  const a = { status: 'won', eventAtMs: 300 }; assert.equal(C.disputeNext(a, { status: 'under_review', eventAtMs: 200 }), null); assert.equal(C.disputeNext(a, { status: 'open', eventAtMs: 900 }), null);
  assert.equal(C.disputeNext({ status: 'open', eventAtMs: 1 }, { status: 'lost', eventAtMs: 2 }).status, 'lost');
  for (const t of ['his OTP was 445566', 'CVV 123', 'UPI PIN given', 'card number 4111111111111111', 'pan 4111-1111-1111-1111']) assert.notEqual(C.evidenceCheck(t), '', t);
  assert.equal(C.evidenceCheck('Sent invoice INV-1 and pay_ABC123456789 records to Razorpay'), '');
  const now = Date.UTC(2026, 11, 30); assert.equal(C.deadlineOf({ status: 'open', respondByMs: now - 1 }, now), 'overdue'); assert.equal(C.deadlineOf({ status: 'open', respondByMs: now + DAY }, now), 'due-soon'); assert.equal(C.deadlineOf({ status: 'lost' }, now), 'done');
  const d = C.disputeFromEvent({ event: 'payment.dispute.created', created_at: 10, payload: { dispute: { entity: { id: 'disp_ABCDEF12', payment_id: 'pay_X1234567', amount: 5000, respond_by: 20 } } } });
  assert.equal(d.status, 'open'); assert.equal(d.respondByMs, 20000); assert.equal(C.disputeFromEvent({ event: 'payment.captured' }), null);
});

test('LC-024 and LC-032: refund and delivery drafts use only approved figures, keep the two payment systems apart, and say AZIZ never asks for secrets', () => {
  for (const k of ['refund', 'delivery']) { assert.ok(P.cleanSections(DRAFTS[k]).ok, k); assert.deepEqual(P.openItems(DRAFTS[k]), [], k); }
  const r = DRAFTS.refund.map((x) => x.body).join('\n'); for (const f of ['7 days', '2 working days', '5 to 7 working days', '5 to 10', 'credit note', 'own Razorpay account', 'never receives or holds', 'OTP, CVV, UPI PIN']) assert.ok(r.includes(f), f);
  assert.match(DRAFTS.refund.find((x) => x.id === 'institution-fees').body, /decides and makes its own refunds/);
  const dl = DRAFTS.delivery.map((x) => x.body).join('\n'); for (const f of ['within 24 hours', 'within 2 working days', '3 to 10 working days', 'never a password']) assert.ok(dl.includes(f), f);
  assert.match(DRAFTS.delivery.find((x) => x.id === 'onboarding').body, /separate from activation/);
});

test('LC-025/026: the quote is the server\'s, in paise, with the plan version and a 30-minute expiry; a changed or expired quote is refused', () => {
  const q = C.buildQuote({ schoolId: 's', invoiceId: 'INV-1', invoice: { amount: 8999, amountPaid: 1000, note: 'Starter' }, plan: { id: 'starter' }, priceVersion: '7', nowMs: 1000, id: 'Q-1', orderId: 'order_ABCDEF' });
  assert.equal(q.totalPaise, 799900); assert.equal(q.priceVersion, '7'); assert.equal(q.expiresAtMs, 1000 + 30 * 60000); assert.equal(q.lines[1].amountPaise, -100000);
  assert.equal(C.quoteCheck(q, { totalPaise: 799900, orderId: 'order_ABCDEF', nowMs: 2000, forCheckout: true }), '');
  assert.match(C.quoteCheck({ ...q, totalPaise: 100 }, { nowMs: 2000 }), /changed/); assert.match(C.quoteCheck(q, { totalPaise: 1, nowMs: 2000 }), /amount changed/);
  assert.match(C.quoteCheck(q, { orderId: 'order_OTHER1', nowMs: 2000 }), /another payment/); assert.match(C.quoteCheck(q, { nowMs: 1000 + 31 * 60000, forCheckout: true }), /run out/);
  assert.equal(C.quoteCheck(q, { nowMs: 1000 + 31 * 60000, forCheckout: false }), '', 'money already taken is still recorded after the quote runs out');
  const pp = rd('functions/plan-pay.js'); assert.match(pp, /forCheckout: true/); assert.match(pp, /Number\(order\.amount\) !== quote\.totalPaise/);
});

test('LC-027 to LC-029: checkout signature and capture checks stay; mandates are never changed; webhook events logged once and redacted', () => {
  const pp = rd('functions/plan-pay.js'); assert.match(pp, /checkoutSignatureOk\(d\.orderId, d\.paymentId, d\.signature, keySecret\(\)\)/); assert.match(pp, /payment\.status === 'captured' && payment\.order_id === order\.orderId/);
  assert.equal(C.recurringRow({ status: 'active', mandateInr: 1999, priceInr: 2499 }).needsReauth, true); assert.equal(C.recurringRow({ status: 'cancelled', mandateInr: 1999, priceInr: 2499 }).needsReauth, false);
  const red = C.redactEvent({ event: 'payment.captured', created_at: 5, payload: { payment: { entity: { id: 'pay_1', amount: 100, status: 'captured', email: 'a@b.c', contact: '+919999999999', vpa: 'x@upi', card: { last4: '1111' }, notes: { a: 1 } } } } }, 'evt_1');
  assert.deepEqual(Object.keys(red.payment).sort(), ['amount', 'id', 'order_id', 'payment_id', 'status']); assert.doesNotMatch(JSON.stringify(red), /a@b\.c|9999|x@upi|1111/);
  assert.equal(C.eventIdOf('evt_ABC123', 'x'), 'evt_ABC123'); assert.match(C.eventIdOf('', 'body'), /^h-[0-9a-f]{40}$/);
  const idx = rd('functions/index.js'); const wh = idx.slice(idx.indexOf('exports.razorpayWebhook'), idx.indexOf('exports.razorpayWebhook') + 2200);
  assert.match(wh, /verifySignature\(req\.rawBody/); assert.ok(wh.indexOf('verifySignature') < wh.indexOf('platformWebhookEvents'), 'nothing is written before the signature is checked');
  assert.match(wh, /processingStatus === 'done'/);
});

test('LC-030: reconciliation never calls gross collections settled money', () => {
  const orders = [{ orderId: 'o1', paymentId: 'pay_1', schoolId: 's', amountPaise: 100000 }, { orderId: 'o2', paymentId: 'pay_2', schoolId: 's', amountPaise: 50000 }];
  const payments = { pay_1: { amount: 100000, fee: 2360, tax: 360, amount_refunded: 0 }, pay_2: { amount: 50000, fee: 1180, tax: 180, amount_refunded: 10000 } };
  const recon = [{ entity_id: 'pay_1', type: 'payment', settled: true, amount: 100000, credit: 97640, settlement_id: 'setl_1', settlement_utr: 'UTR1' }, { entity_id: 'pay_9', type: 'payment', settled: true, amount: 1 }];
  const r = C.reconcile(orders, payments, recon);
  assert.equal(r.totals.gross, 150000); assert.equal(r.totals.settled, 97640); assert.equal(r.totals.unsettled, 50000 - 1180 - 10000); assert.notEqual(r.totals.gross, r.totals.settled, 'settled is what reached the bank (credit), not what the customer paid');
  assert.deepEqual(r.issues.map((x) => x.kind).sort(), ['not-in-books', 'not-in-settlement']);
  assert.deepEqual(C.reconcile([{ orderId: 'o', paymentId: 'pay_3', amountPaise: 1 }], {}, []).issues[0].kind, 'no-provider-record');
});

test('LC-031 to LC-033: activation moves, milestones, working days, snapshots; no password is ever emailed', () => {
  assert.ok(C.activationMove('', 'pending')); assert.ok(C.activationMove('pending', 'active')); assert.ok(C.activationMove('failed', 'active')); assert.ok(!C.activationMove('active', 'failed')); assert.ok(!C.activationMove('manual', 'pending'));
  assert.match(C.milestonesClean({ training: { status: 'done' } }).error, /Give the date/); assert.equal(C.milestonesClean({}).value.domain.status, 'not-started');
  assert.equal(C.workingDays('2026-12-26', '2026-12-29'), 2, 'Sunday is not a working day');
  const s1 = C.snapshotOf('issued', 's', 'i', { period: '2026-12', amount: 100, dueOn: '2026-12-01' }); assert.match(s1.hash, /^[0-9a-f]{64}$/);
  assert.equal(C.snapshotDiffers(s1, { period: '2026-12', amount: 100 }), false); assert.equal(C.snapshotDiffers(s1, { period: '2026-12', amount: 90 }), true);
  const rules = rd('firestore.rules'); assert.match(rules, /allow update: if isPlatformAdmin\(\) && validInvoice\(nd\(\)\) && !nd\(\)\.diff\(od\(\)\)\.affectedKeys\(\)\.hasAny\(\['amount', 'period', 'kind'\]\);/);
  assert.match(rules, /allow delete: if isPlatformAdmin\(\) && od\(\)\.status != 'paid' && od\(\)\.get\('amountPaid', 0\) == 0;/); assert.doesNotMatch(rules, /match \/(platformDisputes|platformWebhookEvents|platformQuotes|platformActivations|invoiceSnapshots)/);
  for (const f of ['functions/index.js', 'functions/account-admin.js', 'functions/school-quickreg.js', 'functions/plan-pay.js']) { const t = rd(f); for (const m of t.matchAll(/sendEmail\(\{[^\n]*/g)) assert.doesNotMatch(m[0], /\+\s*(password|pass|pwd|tempPassword)\b|\$\{\s*password/i, f); }
});

test('screen: Payments and delivery checks is under Money, plain text only, and never moves money', () => {
  const ui = rd('public/commerce-admin.mjs'); assert.doesNotMatch(ui, /innerHTML/); for (const a of ['merchantCheck', 'disputes', 'disputeNote', 'refundSync', 'webhooks', 'reconcile', 'recurring', 'activations', 'activationRetry', 'onboardingSet', 'invoiceCheck']) assert.match(ui, new RegExp("'" + a + "'"), a);
  assert.match(rd('public/admin-nav.mjs'), /\['Payments and delivery checks', '#\/commerce'\]/); assert.match(rd('public/admin.mjs'), /name === 'commerce'[^\n]*commerce-admin\.mjs\?v=cm4/); assert.match(rd('.htaccess'), /commerce-admin\\\.mjs/);
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.adminCommerce = onCall/); assert.match(idx, /const CM_SENSITIVE = \['disputeNote', 'activationRetry', 'activationManual', 'onboardingSet', 'invoiceBackfill', 'liveSet'\];/);
  const body = idx.slice(idx.indexOf('exports.adminCommerce')); assert.doesNotMatch(body.slice(0, body.indexOf('const msOfAny')), /\/refund'|\/capture|\/subscriptions\/[^']*\/cancel|'POST'/, 'no money is moved from this screen');
});
