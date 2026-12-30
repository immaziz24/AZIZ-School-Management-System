'use strict';
// Legal & Compliance Mark 03 Phases 07 to 09 (LC-021 to LC-033): payments, refunds, disputes and digital delivery.
// Pure rules first (the unit tests run them alone), then the server parts. Nothing here takes money, refunds money or changes a
// Razorpay mandate by itself: the existing flows (plan-pay.js, refunds.js, fee-gateway.js, autopay) do that, and this file adds the
// records, checks and reports the roadmap asks for. AZIZ never holds an institution's fee money (fee-gateway.js).
const crypto = require('crypto');

const DAY = 86400000;
const QUOTE_MINUTES = 30;
const paiseOf = (rupees) => Math.round(Number(rupees) * 100);
const msOf = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : Number(t) || 0);
const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');

// ---------- LC-021: which merchant and which mode ----------
// AZIZ's own Razorpay account takes plan fees; each institution's own account takes its student fees. Test or live comes from the key.
const modeOfKey = (keyId) => (/^rzp_live_/.test(String(keyId || '')) ? 'live' : /^rzp_test_/.test(String(keyId || '')) ? 'test' : 'none');
const scopeFields = (scope, keyId, workspaceId) => ({ merchantScope: scope === 'institution' ? 'institution' : 'aziz', mode: modeOfKey(keyId), workspaceId: String(workspaceId || '') });
// Finds anything that would pool money: an institution account using AZIZ's key, an order on the wrong side, a live key while
// live payments are not approved.
function merchantCheck({ azizKeyId, gateways, payOrders, feeOrders, liveApproved }) {
  const issues = []; const notes = []; const azizKey = String(azizKeyId || '');
  for (const g of gateways || []) {
    // A shared TEST key moves no real money, so it is a note while testing; a shared live key is a real problem.
    if (g.keyId && azizKey && g.keyId === azizKey) { if (modeOfKey(g.keyId) === 'test') notes.push({ kind: 'shared-test-key', where: g.id, detail: 'Uses AZIZ\'s test key. Fine for testing (no real money moves). Before live payments, this institution must connect its own Razorpay account.' });
      else issues.push({ kind: 'pooled-key', where: g.id, detail: 'This institution is set up with AZIZ\'s own Razorpay key, so its fees would go to AZIZ. Each institution must use its own account.' }); }
    if (modeOfKey(g.keyId) === 'live' && !liveApproved) issues.push({ kind: 'live-key', where: g.id, detail: 'A live key is saved for this institution. That is the institution\'s own choice; AZIZ\'s own live payments stay off until the owner approves them.' });
  }
  for (const o of payOrders || []) if (o.notesKind && o.notesKind !== 'aziz-invoice') issues.push({ kind: 'wrong-side', where: o.id, detail: 'An AZIZ plan order is marked as an institution fee.' });
  for (const o of feeOrders || []) if (o.notesKind && o.notesKind !== 'aziz-fee') issues.push({ kind: 'wrong-side', where: o.id, detail: 'An institution fee order is marked as an AZIZ plan payment.' });
  if (modeOfKey(azizKey) === 'live' && !liveApproved) issues.push({ kind: 'live-key', where: 'AZIZ', detail: 'AZIZ\'s own key is a live key, but live payments are not approved by the owner.' });
  const count = (list, f) => (list || []).reduce((m, o) => { const k = f(o); m[k] = (m[k] || 0) + 1; return m; }, {});
  return { ok: !issues.length, issues, notes, azizMode: modeOfKey(azizKey), azizOrders: count(payOrders, (o) => o.mode || 'not recorded'), feeOrders: count(feeOrders, (o) => o.mode || 'not recorded'), gateways: (gateways || []).length };
}

// ---------- LC-022: refunds ----------
// Razorpay's own word on how much of a payment can still be refunded.
function providerRoom(payment) {
  if (!payment || !['captured', 'refunded'].includes(payment.status)) return 0;
  return Math.max(0, Math.round(Number(payment.amount) || 0) - Math.round(Number(payment.amount_refunded) || 0));
}
// What Razorpay's refund status means for our refund record. 'processed' is the only "money sent".
const refundStateOf = (rzpStatus) => (rzpStatus === 'processed' ? 'completed' : rzpStatus === 'failed' ? 'failed' : 'pending');

// ---------- LC-023: disputes and chargebacks ----------
const DISPUTE_EVENTS = { 'payment.dispute.created': 'open', 'payment.dispute.action_required': 'action_required', 'payment.dispute.under_review': 'under_review', 'payment.dispute.won': 'won', 'payment.dispute.lost': 'lost', 'payment.dispute.closed': 'closed' };
const DISPUTE_RANK = { open: 1, action_required: 2, under_review: 3, won: 9, lost: 9, closed: 9 };
const DISPUTE_FINAL = ['won', 'lost', 'closed'];
// A later or equal step replaces an earlier one; a final outcome is never undone by an event that arrives late.
function disputeNext(cur, incoming) {
  if (!cur) return incoming;
  if (DISPUTE_FINAL.includes(cur.status) && !DISPUTE_FINAL.includes(incoming.status)) return null;
  if ((DISPUTE_RANK[incoming.status] || 0) < (DISPUTE_RANK[cur.status] || 0) && (incoming.eventAtMs || 0) <= (cur.eventAtMs || 0)) return null;
  return { ...cur, ...incoming };
}
function disputeFromEvent(event) {
  const status = DISPUTE_EVENTS[event && event.event]; if (!status) return null;
  const d = event.payload && event.payload.dispute && event.payload.dispute.entity; if (!d || !/^disp_[A-Za-z0-9]{6,40}$/.test(String(d.id))) return null;
  const pay = event.payload.payment && event.payload.payment.entity;
  return { id: d.id, status, paymentId: String(d.payment_id || (pay && pay.id) || ''), amountPaise: Math.round(Number(d.amount) || 0), amountDeductedPaise: Math.round(Number(d.amount_deducted) || 0),
    currency: String(d.currency || 'INR'), reasonCode: String(d.reason_code || '').slice(0, 60), phase: String(d.phase || '').slice(0, 30), respondByMs: Number(d.respond_by) ? Number(d.respond_by) * 1000 : 0,
    providerStatus: String(d.status || ''), eventAtMs: Number(event.created_at) ? Number(event.created_at) * 1000 : 0,
    orderNotesKind: pay && pay.notes ? String(pay.notes.kind || '') : '' };
}
// Evidence and notes must never hold payment secrets. AZIZ never asks anyone for these.
const SECRET_WORDS = /\b(otp|one[- ]time password|cvv|cvc|upi pin|mpin|card number|expiry date)\b/i;
const CARD_LIKE = /\b(?:\d[ -]?){13,19}\b/;
function evidenceCheck(text) {
  const t = String(text || '').trim();
  if (t.length < 5) return 'Write at least a short note.';
  if (SECRET_WORDS.test(t)) return 'Do not put an OTP, CVV, UPI PIN, card number or expiry date here. AZIZ never asks for them and never stores them.';
  if (CARD_LIKE.test(t.replace(/\b(pay|order|disp|rfnd)_[A-Za-z0-9]+/g, ''))) return 'This looks like a card or account number. Remove it; keep only Razorpay ids and references.';
  return '';
}
function deadlineOf(d, nowMs) {
  if (DISPUTE_FINAL.includes(d.status)) return 'done';
  if (!d.respondByMs) return 'no-deadline';
  const left = d.respondByMs - nowMs; return left < 0 ? 'overdue' : left < 3 * DAY ? 'due-soon' : 'on-track';
}

// ---------- LC-025 / LC-026: prices in paise and the quote ----------
// The server's total for one invoice payment, from the invoice and the plan record. Never from the browser.
function buildQuote({ schoolId, invoiceId, invoice, plan, priceVersion, nowMs, id, orderId }) {
  const amount = Math.max(0, Math.round(Number(invoice && invoice.amount) || 0)); const paid = Math.max(0, Math.round(Number(invoice && invoice.amountPaid) || 0));
  const owingPaise = (amount - paid) * 100;
  const lines = [{ what: String((invoice && invoice.note) || 'Invoice ' + invoiceId).slice(0, 200), amountPaise: amount * 100 }];
  if (paid) lines.push({ what: 'Already paid', amountPaise: -paid * 100 });
  const body = { schoolId, invoiceId, orderId: String(orderId || ''), currency: 'INR', lines, taxPaise: 0, discountPaise: 0, totalPaise: owingPaise, planId: String((plan && plan.id) || ''), priceVersion: String(priceVersion || ''),
    createdAtMs: nowMs, expiresAtMs: nowMs + QUOTE_MINUTES * 60000 };
  return { id, ...body, hash: sha(JSON.stringify(body)) };
}
// Refuses a quote that was changed after it was made, has run out, or does not match the order.
function quoteCheck(q, { totalPaise, orderId, nowMs, forCheckout }) {
  if (!q) return 'This payment quote does not exist. Start the payment again.';
  const { id, hash, ...body } = q; const qo = q.orderId; if (sha(JSON.stringify(body)) !== hash) return 'This payment quote was changed. Start the payment again.';
  if (totalPaise !== undefined && q.totalPaise !== totalPaise) return 'The amount changed since the quote was made. Start the payment again.';
  if (orderId && qo && orderId !== qo) return 'This quote belongs to another payment.';
  if (forCheckout && nowMs > q.expiresAtMs) return 'This payment quote has run out (it lasts ' + QUOTE_MINUTES + ' minutes). Start the payment again.';
  return '';
}

// ---------- LC-028: recurring billing audit ----------
// An existing mandate is never changed by AZIZ. When the plan price differs from what the mandate charges, the owner must authorise again.
function recurringRow(s) {
  const want = Math.round(Number(s.priceInr) || 0); const has = Math.round(Number(s.mandateInr) || 0);
  const live = ['active', 'authenticated', 'created', 'pending'].includes(s.status);
  return { ...s, needsReauth: live && want > 0 && has > 0 && want !== has, note: !live ? 'Not running.' : want && has && want !== has ? 'The plan price (Rs ' + want + ') differs from the mandate (Rs ' + has + '). The owner must cancel and switch automatic renewal on again; AZIZ never changes a mandate.' : 'Matches the plan price.' };
}

// ---------- LC-029: webhook events ----------
// Only what is needed to trace an event is kept: no email, phone, card, VPA, bank or notes.
function redactEvent(event, eventId) {
  const p = (event && event.payload) || {}; const pick = (e) => (e && e.entity ? { id: e.entity.id || '', status: e.entity.status || '', amount: Number(e.entity.amount) || 0, order_id: e.entity.order_id || '', payment_id: e.entity.payment_id || '' } : undefined);
  const out = { eventId: String(eventId || ''), event: String((event && event.event) || '').slice(0, 60), createdAtMs: Number(event && event.created_at) * 1000 || 0, accountId: String((event && event.account_id) || '').slice(0, 40) };
  for (const k of ['payment', 'order', 'refund', 'dispute', 'subscription']) { const v = pick(p[k]); if (v) out[k] = v; }
  return out;
}
const eventIdOf = (headerId, rawBody) => (/^[A-Za-z0-9_-]{6,80}$/.test(String(headerId || '')) ? String(headerId) : 'h-' + sha(rawBody || '').slice(0, 40));

// ---------- LC-030: reconciliation ----------
// orders: AZIZ orders marked paid; payments: Razorpay payment objects by id; recon: Razorpay settlement recon rows.
// Gross collections are never shown as money in the bank: fees, tax and refunds come off, and only settled rows count as settled.
function reconcile(orders, payments, recon) {
  const rows = []; const issues = []; const reconBy = new Map(); for (const r of recon || []) if (r.entity_id) reconBy.set(r.entity_id, r);
  const t = { gross: 0, fee: 0, tax: 0, refunded: 0, settled: 0, unsettled: 0 };
  const seen = new Set();
  for (const o of orders || []) {
    const p = payments[o.paymentId]; const r = reconBy.get(o.paymentId); seen.add(o.paymentId);
    if (!p) { issues.push({ kind: 'no-provider-record', paymentId: o.paymentId, detail: 'Paid in the books, but Razorpay was not asked or has no such payment.' }); continue; }
    const gross = Math.round(Number(p.amount) || 0); const fee = Math.round(Number(p.fee) || 0); const tax = Math.round(Number(p.tax) || 0); const refunded = Math.round(Number(p.amount_refunded) || 0);
    if (gross !== o.amountPaise) issues.push({ kind: 'amount-differs', paymentId: o.paymentId, detail: 'Books ' + o.amountPaise / 100 + ', Razorpay ' + gross / 100 + ' rupees.' });
    const settled = !!(r && r.settled); const net = gross - fee - refunded;
    t.gross += gross; t.fee += fee; t.tax += tax; t.refunded += refunded; // Razorpay's recon row: amount = what the customer paid, credit = what reached AZIZ's bank (after fee and tax).
    if (settled) t.settled += Number.isFinite(Number(r.credit)) && r.credit !== null && r.credit !== undefined ? Math.round(Number(r.credit)) : net; else t.unsettled += net;
    if (!r) issues.push({ kind: 'not-in-settlement', paymentId: o.paymentId, detail: 'Not in Razorpay\'s settlement report for this month yet (it may settle later).' });
    rows.push({ orderId: o.orderId, paymentId: o.paymentId, schoolId: o.schoolId, gross, fee, tax, refunded, net, settled, settlementId: r ? String(r.settlement_id || '') : '', utr: r ? String(r.settlement_utr || '') : '' });
  }
  for (const r of recon || []) if (r.type === 'payment' && r.entity_id && !seen.has(r.entity_id)) issues.push({ kind: 'not-in-books', paymentId: r.entity_id, detail: 'Razorpay settled this payment, but AZIZ has no paid order for it. If the Razorpay account is shared with another business (such as plextome.com) or an institution uses AZIZ\'s key, it is probably theirs; otherwise check by hand.' });
  return { rows, issues, totals: t, note: 'Gross is what customers paid. Net is gross minus Razorpay fees and refunds. Only rows in Razorpay\'s settlement report count as settled.' };
}

// ---------- LC-031: activation ----------
const ACTIVATION_STATES = ['pending', 'active', 'failed', 'manual'];
const ACT_NEXT = { pending: ['active', 'failed', 'manual'], failed: ['active', 'failed', 'manual'], manual: ['active'], active: [] };
const activationMove = (from, to) => (!from ? ACTIVATION_STATES.includes(to) : (ACT_NEXT[from] || []).includes(to));

// ---------- LC-032: onboarding milestones (separate from activation) ----------
const MILESTONES = [['workspace', 'Workspace set up'], ['domain', 'Website and domain'], ['migration', 'Data import'], ['training', 'Training']];
const MILESTONE_STATES = ['not-started', 'in-progress', 'done', 'not-needed'];
function milestonesClean(input, old) {
  const out = {}; const prev = old || {};
  for (const [k] of MILESTONES) {
    const x = (input && input[k]) || prev[k] || {}; const status = MILESTONE_STATES.includes(x.status) ? x.status : 'not-started';
    const day = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
    out[k] = { status, startedOn: day(x.startedOn), doneOn: status === 'done' ? day(x.doneOn) || '' : '', note: String(x.note || '').replace(/[<>]/g, '').slice(0, 200) };
    if (status === 'done' && !out[k].doneOn) return { error: 'Give the date "' + MILESTONES.find((m) => m[0] === k)[1] + '" was done.' };
  }
  return { value: out };
}
// Working days between two dates (Monday to Saturday, the support week), to compare with the approved 2 and 3-10 working days.
function workingDays(fromDay, toDay) {
  if (!fromDay || !toDay) return null; let n = 0; const end = Date.parse(toDay + 'T00:00:00Z');
  for (let d = Date.parse(fromDay + 'T00:00:00Z') + DAY; d <= end; d += DAY) if (new Date(d).getUTCDay() !== 0) n++;
  return n;
}

// ---------- LC-033: invoice and receipt snapshots ----------
const snapshotOf = (kind, schoolId, invoiceId, inv) => { const body = { kind, schoolId, invoiceId, period: String(inv.period || ''), amount: Math.round(Number(inv.amount) || 0), kindOf: String(inv.kind || 'subscription'),
  dueOn: String(inv.dueOn || ''), note: String(inv.note || '').slice(0, 200), paidOn: kind === 'receipt' ? String(inv.paidOn || '') : '', amountPaid: kind === 'receipt' ? Math.round(Number(inv.amountPaid ?? inv.amount) || 0) : 0 };
  return { ...body, hash: sha(JSON.stringify(body)) }; };
const snapshotDiffers = (snap, inv) => !!snap && (snap.amount !== Math.round(Number(inv.amount) || 0) || snap.period !== String(inv.period || '') || snap.kindOf !== String(inv.kind || 'subscription'));

module.exports = { QUOTE_MINUTES, paiseOf, modeOfKey, scopeFields, merchantCheck, providerRoom, refundStateOf, DISPUTE_EVENTS, disputeNext, disputeFromEvent, evidenceCheck, deadlineOf,
  buildQuote, quoteCheck, recurringRow, redactEvent, eventIdOf, reconcile, ACTIVATION_STATES, activationMove, MILESTONES, MILESTONE_STATES, milestonesClean, workingDays, snapshotOf, snapshotDiffers, msOf };
