'use strict';
// Automatic card renewal (feature 071). Pure rules only, so they can be tested without Razorpay or Firestore.
// The server code in index.js does the network calls and the writes.
const crypto = require('crypto');

const SCHOOL_ID = /^[A-Za-z0-9_-]{1,60}$/;
const CYCLES = [1, 3, 6, 12];
const MAX_INR = 10000000;

const cycleOf = (billing) => (CYCLES.includes(Number(billing && billing.cycleMonths)) ? Number(billing.cycleMonths) : 1);

// Razorpay allows a repeat count; these keep the subscription running for about ten years.
const totalCount = (cycle) => (cycle === 12 ? 10 : cycle === 6 ? 20 : cycle === 3 ? 40 : 120);

// The plan the school pays for: the monthly price times the months one invoice covers. Amounts are whole rupees, Razorpay wants paise.
function planBody(billing, schoolName, agreedInr) {
  const b = billing || {};
  const price = Math.round(Number(b.monthlyPrice));
  if (b.status !== 'active') return { ok: false, error: 'Only an active plan can be renewed automatically.' };
  if (b.autoBilling !== true) return { ok: false, error: 'Automatic billing is not switched on for your school yet. Ask AZIZ support to switch it on first.' };
  if (!(price > 0)) return { ok: false, error: 'Your plan has no price yet. Ask AZIZ support.' };
  const cycle = cycleOf(b);
  const amountInr = agreedInr > 0 ? Math.round(agreedInr) : price * cycle;
  if (amountInr > MAX_INR) return { ok: false, error: 'That amount is too large for automatic renewal.' };
  const label = cycle === 12 ? 'yearly' : cycle === 6 ? 'half-yearly' : cycle === 3 ? 'quarterly' : 'monthly';
  return {
    ok: true, amountInr, cycle,
    body: {
      period: cycle === 12 ? 'yearly' : 'monthly',
      interval: cycle === 12 ? 1 : cycle,
      item: { name: ('AZIZ plan, ' + label + ' renewal').slice(0, 100), amount: amountInr * 100, currency: 'INR', description: String(schoolName || '').slice(0, 200) },
    },
  };
}

// The first charge is on the renewal date (midnight India time) when that is still ahead. Otherwise Razorpay charges at once.
function startAt(renewsOn, nowSec) {
  if (typeof renewsOn !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(renewsOn)) return null;
  const ms = Date.parse(renewsOn + 'T00:00:00+05:30');
  if (!Number.isFinite(ms)) return null;
  const sec = Math.floor(ms / 1000);
  return sec > nowSec + 3600 ? sec : null;
}

// Razorpay signs the exact bytes it sends. Anything unsigned or wrongly signed is refused.
function verifySignature(rawBody, signature, secret) {
  if (!secret || typeof signature !== 'string' || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody || ''), 'utf8');
  const want = crypto.createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(signature, 'hex');
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// What a webhook means. Returns { type: 'ignore' } for anything the school does not need to know about.
function eventAction(event) {
  const e = event && typeof event.event === 'string' ? event.event : '';
  const payload = (event && event.payload) || {};
  const sub = payload.subscription && payload.subscription.entity;
  const pay = payload.payment && payload.payment.entity;
  const notes = (sub && sub.notes) || (pay && pay.notes) || {};
  const schoolId = typeof notes.schoolId === 'string' && SCHOOL_ID.test(notes.schoolId) ? notes.schoolId : '';
  const subscriptionId = String((sub && sub.id) || (pay && pay.subscription_id) || '');
  if (!schoolId || !subscriptionId) return { type: 'ignore' };
  const base = { schoolId, subscriptionId };
  if (e === 'subscription.charged') {
    const paise = Number(pay && pay.amount);
    if (!pay || typeof pay.id !== 'string' || !/^[A-Za-z0-9_]{4,40}$/.test(pay.id) || !(paise > 0) || pay.status === 'failed' || (pay.currency && String(pay.currency).toUpperCase() !== 'INR')) return { type: 'ignore' }; // phase07-currency
    return { ...base, type: 'charged', paymentId: pay.id, amountInr: Math.round(paise) / 100, createdAt: Number(pay.created_at) || 0 };
  }
  if (e === 'payment.failed') return { ...base, type: 'failed', reason: String((pay && (pay.error_description || pay.error_reason)) || 'The payment failed.').slice(0, 200) };
  if (e === 'subscription.pending') return { ...base, type: 'failed', reason: 'The last charge failed. Razorpay will try again.' };
  if (e === 'subscription.halted') return { ...base, type: 'halted', reason: 'Razorpay stopped trying after repeated failures.' };
  if (e === 'subscription.activated') return { ...base, type: 'activated' };
  if (e === 'subscription.cancelled' || e === 'subscription.completed') return { ...base, type: 'ended' };
  return { type: 'ignore' };
}

// Which unpaid renewal invoice a charge settles: the oldest automatic invoice that is still owing.
function chooseInvoice(invoices) {
  const rows = (Array.isArray(invoices) ? invoices : [])
    .filter((i) => i && typeof i.id === 'string' && i.id.startsWith('INV-AUTO-') && ['due', 'overdue'].includes(i.status))
    .map((i) => ({ id: i.id, amount: Math.max(0, Number(i.amount) || 0), amountPaid: Math.max(0, Number(i.amountPaid) || 0), dueOn: String(i.dueOn || '') }))
    .sort((a, b) => (a.dueOn < b.dueOn ? -1 : a.dueOn > b.dueOn ? 1 : a.id < b.id ? -1 : 1));
  return rows.length ? rows[0] : null;
}

// What to write on the invoice. A charge that covers what is owing marks it paid; a smaller one is kept as a part payment.
function settle(invoice, amountInr, day) {
  const owing = Math.max(0, invoice.amount - invoice.amountPaid);
  const paid = invoice.amountPaid + amountInr;
  if (amountInr >= owing) return { fields: { status: 'paid', paidOn: day, amountPaid: Math.max(paid, invoice.amount) }, full: true, excess: Math.max(0, amountInr - owing) };
  return { fields: { amountPaid: paid }, full: false, excess: 0 };
}

// The id of the payment entry under the invoice. It is made from the Razorpay payment id, so a repeated webhook cannot count twice.
const paymentEntryId = (paymentId) => 'PAY-' + String(paymentId).replace(/_/g, '-').slice(0, 40);

// What the owner sees on the Plan page. state: the autopay record or null.
function statusLine(state) {
  const s = state || {};
  if (s.status === 'active') return { tone: 'ok', text: 'Automatic renewal is on. Rs ' + s.amountInr + ' is charged to your card every ' + (s.cycleMonths === 12 ? 'year' : s.cycleMonths === 6 ? '6 months' : s.cycleMonths === 3 ? '3 months' : 'month') + (s.lastChargeOn ? '. Last charge: ' + s.lastChargeOn + '.' : '.') };
  if (s.status === 'failed' || s.status === 'halted') return { tone: 'bad', text: 'The last card charge failed' + (s.lastFailureReason ? ' (' + s.lastFailureReason + ')' : '') + '. Pay the invoice by hand or switch auto-renewal on again with another card.' };
  if (s.status === 'created') return { tone: 'wait', text: 'Auto-renewal was started but the card step is not finished yet. You can start it again.' };
  if (s.status === 'cancelled') return { tone: 'off', text: 'Automatic renewal is off.' };
  return { tone: 'off', text: 'Automatic renewal is off. Invoices are paid by hand.' };
}

module.exports = { cycleOf, totalCount, planBody, startAt, verifySignature, eventAction, chooseInvoice, settle, paymentEntryId, statusLine, MAX_INR };
