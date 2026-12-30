'use strict';
// Feature 071/097 part 1: schools pay AZIZ online through AZIZ's own Razorpay account.
// 1. A school on trial that chose a plan starts it by paying the setup fee and the first cycle in one invoice.
// 2. Any due or overdue invoice (renewal, upgrade, storage) can be paid online.
// The amount always comes from the invoice on the server. A payment counts only after the server has checked Razorpay's
// signature and asked Razorpay itself that the payment is captured for that exact order and amount. The same payment can never
// count twice: its entry id is made from the Razorpay payment id. Webhook and a 30-minute sweep catch payments whose page was closed.
const crypto = require('crypto');
const commerce = require('./commerce'); // LC-021, LC-025, LC-026, LC-031

const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;
const INVOICE_ID = /^[A-Za-z0-9_-]{1,60}$/;
const MAX_INR = 10000000;
const OPEN_DAYS = 3; // an order nobody paid is given up after this many days

// ---- Pure helpers (tested without Firebase or Razorpay) ----

// Razorpay Checkout's signature: HMAC-SHA256 of "order_id|payment_id" with the key secret.
function checkoutSignatureOk(orderId, paymentId, signature, secret) {
  if (!secret || !ORDER_ID.test(String(orderId)) || !PAYMENT_ID.test(String(paymentId)) || !/^[0-9a-f]{64}$/i.test(String(signature))) return false;
  const want = crypto.createHmac('sha256', secret).update(orderId + '|' + paymentId).digest();
  const got = Buffer.from(String(signature), 'hex');
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

// What is still owing on an invoice, in whole rupees.
function owingOf(inv) {
  if (!inv || inv.status === 'paid') return 0;
  return Math.max(0, Math.round(Number(inv.amount) || 0) - Math.round(Number(inv.amountPaid) || 0));
}

// The invoice that starts a paid plan for a school on trial. price: billing/price (the plan the owner chose).
// plan: plans/<id>. Returns { error } or { invoice, fields } where fields are applied to billing/main once it is paid.
function startPlan({ billing, price, plan, today, addMonths }) {
  // 'pending': registered by the Super Admin and not paid yet (Batch 2, 24 Dec 2026). 'trial': the older free-trial schools.
  if (!billing || !['trial', 'pending'].includes(billing.status)) return { error: 'Only a school that has not started a plan yet can start one here.' };
  if (!price || !price.planId) return { error: 'Choose a plan first on the pricing page.' };
  if (!plan || plan.active !== true) return { error: 'The plan you chose is no longer available. Choose a plan again on the pricing page.' };
  const cycleMonths = [1, 3, 6, 12].includes(Number(price.cycleMonths)) ? Number(price.cycleMonths) : 1;
  const recurring = Math.round(Number(price.amount) || 0);
  const setup = Math.round(Number(price.quote && price.quote.setupMinor) / 100) || 0;
  if (!(recurring > 0) || recurring + setup > MAX_INR) return { error: 'The chosen plan has no price. Contact support.' };
  const cycleName = { 1: 'month', 3: 'quarter', 6: 'half-year', 12: 'year' }[cycleMonths];
  const num = (v) => Math.max(0, Math.round(Number(v) || 0));
  return {
    invoice: { period: today.slice(0, 7), amount: recurring + setup, dueOn: today, status: 'due', kind: 'subscription',
      note: ((plan.name || price.planId) + ': first ' + cycleName + ' Rs ' + recurring + (setup ? ' + setup fee Rs ' + setup : '')).slice(0, 200) },
    recurring, setup, cycleMonths, planName: String(plan.name || price.planId),
    fields: { plan: price.planId, status: 'active', studentLimit: num(plan.studentLimit), staffLimit: num(plan.staffLimit), storageMb: num(plan.storageMb),
      monthlyPrice: Math.round(Number(price.monthlyPrice) || recurring / cycleMonths), cycleMonths, startedOn: today, renewsOn: addMonths(today, cycleMonths),
      autoBilling: true, note: 'Plan started with an online payment' },
  };
}

// The order to ask Razorpay for. Amount in paise.
function orderBody(schoolId, invoiceId, owing) {
  return { amount: owing * 100, currency: 'INR', receipt: (schoolId + '|' + invoiceId).slice(0, 40), payment_capture: 1,
    notes: { kind: 'aziz-invoice', schoolId, invoiceId } };
}

// A webhook event about an invoice order: { orderId, paymentId, amountInr } or null for anything else.
function webhookPayment(event) {
  const e = event && event.event;
  if (e !== 'payment.captured' && e !== 'order.paid') return null;
  const pay = event.payload && event.payload.payment && event.payload.payment.entity;
  if (!pay || pay.status !== 'captured' || !PAYMENT_ID.test(String(pay.id)) || !ORDER_ID.test(String(pay.order_id))) return null;
  if (!pay.notes || pay.notes.kind !== 'aziz-invoice') {
    const order = event.payload.order && event.payload.order.entity;
    if (!order || !order.notes || order.notes.kind !== 'aziz-invoice') return null;
  }
  if (pay.currency && String(pay.currency).toUpperCase() !== 'INR') return null;
  return { orderId: pay.order_id, paymentId: pay.id, amountInr: Math.round(Number(pay.amount) || 0) / 100 };
}

// Whether a captured Razorpay payment matches the order we made.
function paymentMatches(payment, order) {
  return !!payment && payment.status === 'captured' && payment.order_id === order.orderId
    && Number(payment.amount) === order.amountInr * 100 && String(payment.currency || 'INR').toUpperCase() === 'INR';
}

// ---- Server API ----
function makePlanPayApi(deps) {
  const { db, FieldValue, Timestamp, HttpsError, logger, rzp, keyId, keySecret, today, addMonths, settle, entryId, sendEmail, afterStart, invoicePdf } = deps;
  const school = (id) => db.doc('schools/' + id);
  const orders = () => db.collection('platformPayOrders');
  const quotes = () => db.collection('platformQuotes');
  // LC-031: the activation of a paid plan is tracked on its own: pending, active, failed or manual. Failures are kept, never hidden.
  async function activation(schoolId, invoiceId, to, extra = {}) {
    const ref = db.doc('platformActivations/' + schoolId + '__' + invoiceId);
    try { await db.runTransaction(async (tx) => { const s = await tx.get(ref); const from = s.exists ? s.data().state : '';
      if (from === to && to !== 'failed') return; if (!commerce.activationMove(from, to)) return;
      tx.set(ref, { schoolId, invoiceId, state: to, attempts: (s.exists ? Number(s.data().attempts) || 0 : 0) + (to === 'failed' || to === 'active' ? 1 : 0), updatedAtMs: Date.now(),
        history: [...(s.exists ? s.data().history || [] : []), { state: to, atMs: Date.now(), ...extra }].slice(-20), ...(extra.error ? { lastError: String(extra.error).slice(0, 300) } : {}) }); }); }
    catch (error) { logger.warn('activation record not written', { schoolId, invoiceId }); }
  }
  // LC-025/026: the server's quote for one payment, in paise, with the plan version and a 30-minute expiry. Never changed afterwards.
  async function makeQuote(schoolId, invoiceId, inv, orderId) {
    let plan = null; let version = '';
    try { const pr = await school(schoolId).collection('billing').doc('price').get(); const pid = pr.exists ? pr.data().planId : '';
      if (pid) { const ps = await db.doc('plans/' + pid).get(); if (ps.exists) { plan = { id: pid }; version = String(ps.data().version || (ps.updateTime && ps.updateTime.toMillis ? ps.updateTime.toMillis() : '') || ''); } } }
    catch (error) { logger.warn('plan version not read', { schoolId }); }
    const q = commerce.buildQuote({ schoolId, invoiceId, invoice: inv, plan, priceVersion: version, nowMs: Date.now(), orderId, id: 'Q-' + Date.now().toString(36).toUpperCase() + crypto.randomBytes(3).toString('hex').toUpperCase() });
    await quotes().doc(q.id).set(q); return q; // written once here; nothing updates a quote
  }

  // The owner, even of a school that is read-only for an unpaid bill: paying is how it gets out of that.
  async function payingOwner(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const schoolId = request.data && request.data.schoolId;
    if (typeof schoolId !== 'string' || !/^[A-Za-z0-9_-]{1,60}$/.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await school(schoolId).collection('members').doc(request.auth.uid).get();
    if (!m.exists || m.data().active !== true || m.data().role !== 'owner') throw new HttpsError('permission-denied', 'Only the school owner can pay.');
    return schoolId;
  }

  // Records one payment on its invoice. Safe to run twice and from three places (page, webhook, sweep).
  async function apply(orderId, paymentId, amountInr) {
    const orderRef = orders().doc(orderId);
    const result = await db.runTransaction(async (tx) => {
      const o = await tx.get(orderRef);
      if (!o.exists) return { ok: false, why: 'unknown order' };
      const order = o.data();
      const invRef = school(order.schoolId).collection('invoices').doc(order.invoiceId);
      const entryRef = invRef.collection('payments').doc(entryId(paymentId));
      const [inv, entry] = await Promise.all([tx.get(invRef), tx.get(entryRef)]);
      if (entry.exists || order.status === 'paid') return { ok: true, already: true, order };
      if (!inv.exists) { tx.update(orderRef, { status: 'unmatched', paymentId, paidAt: Timestamp.now() }); return { ok: false, why: 'invoice gone', order }; }
      const cur = inv.data();
      const s = settle({ id: inv.id, amount: Math.round(Number(cur.amount) || 0), amountPaid: Math.round(Number(cur.amountPaid) || 0) }, amountInr, today());
      if (cur.status !== 'paid') tx.update(invRef, s.fields);
      tx.create(entryRef, { kind: 'payment', amount: Math.max(1, Math.round(amountInr)), method: 'gateway', status: 'verified', reference: paymentId,
        note: 'Online payment (Razorpay order ' + orderId + ')', by: 'razorpay', at: FieldValue.serverTimestamp(), auditId: 'online' });
      tx.update(orderRef, { status: 'paid', paymentId, paidAt: Timestamp.now(), excessInr: cur.status === 'paid' ? amountInr : s.excess });
      return { ok: true, full: cur.status === 'paid' || s.full, order };
    });
    if (result.ok && !result.already) await afterPaid(result.order, amountInr, paymentId);
    return result;
  }

  // After the money is in: start a waiting plan, lift a payment block, email a receipt. Each step is best effort and logged.
  async function afterPaid(order, amountInr, paymentId) {
    const sid = order.schoolId;
    try {
      const pend = await school(sid).collection('billing').doc('pendingUpgrade').get();
      const inv = await school(sid).collection('invoices').doc(order.invoiceId).get();
      if (pend.exists && pend.data().status === 'waiting' && pend.data().invoiceId === order.invoiceId && inv.exists && inv.data().status === 'paid') { await afterStart(sid); await activation(sid, order.invoiceId, 'active', { paymentId }); }
    } catch (error) { logger.error('Plan start after payment failed for ' + sid, error); await activation(sid, order.invoiceId, 'failed', { error: String(error && error.message || error) }); }
    try {
      const billRef = school(sid).collection('billing').doc('main');
      const b = await billRef.get(); const bill = b.exists ? b.data() : {};
      const blocked = ['past_due', 'grace'].includes(bill.status) || (bill.status === 'suspended' && /^Suspended automatically/.test(String(bill.note || '')));
      if (blocked) {
        const open = await school(sid).collection('invoices').where('status', 'in', ['due', 'overdue']).get();
        if (open.docs.every((d) => String(d.data().dueOn) >= today())) await billRef.update({ status: 'active', note: 'Back to active: paid online on ' + today() });
      }
    } catch (error) { logger.error('Reactivation after payment failed for ' + sid, error); }
    try {
      const s = await school(sid).get(); const to = s.exists ? String(s.data().contactEmail || '') : '';
      if (to) await sendEmail({ to, subject: 'Payment received: Rs ' + amountInr.toLocaleString('en-IN') + ' (' + order.invoiceId + ')',
        text: 'Thank you. AZIZ School Management System received Rs ' + amountInr.toLocaleString('en-IN') + ' for invoice ' + order.invoiceId
          + ' of ' + (s.data().name || sid) + '.\nRazorpay payment: ' + paymentId + '\nDate: ' + today().split('-').reverse().join('-')
          + '\n\nYou can download the invoice from Plan, billing and support in your school app.' });
    } catch (error) { logger.warn('Payment receipt email not sent for ' + sid, error); }
  }

  // Asks Razorpay about one payment and records it when it really is captured for this order.
  async function verifyAndApply(order, paymentId) {
    let payment = await rzp('GET', '/payments/' + encodeURIComponent(paymentId));
    if (payment && payment.status === 'authorized' && payment.order_id === order.orderId) {
      payment = await rzp('POST', '/payments/' + encodeURIComponent(paymentId) + '/capture', { amount: payment.amount, currency: 'INR' });
    }
    if (!paymentMatches(payment, order)) return { ok: false, why: 'not captured for this order' };
    return apply(order.orderId, paymentId, order.amountInr);
  }

  return {
    // What the owner sees: the plan waiting to start (trial schools) and whether online payment is switched on.
    async info(request) {
      const schoolId = await payingOwner(request);
      const [b, price] = await Promise.all([school(schoolId).collection('billing').doc('main').get(), school(schoolId).collection('billing').doc('price').get()]);
      const bill = b.exists ? b.data() : null; const p = price.exists ? price.data() : null;
      let start = null;
      const startable = !!bill && ['trial', 'pending'].includes(bill.status);
      if (startable && p && p.planId) {
        const plan = await db.doc('plans/' + p.planId).get();
        const s = startPlan({ billing: bill, price: p, plan: plan.exists ? plan.data() : null, today: today(), addMonths });
        start = s.error ? { error: s.error } : { planName: s.planName, cycleMonths: s.cycleMonths, recurring: s.recurring, setup: s.setup, total: s.invoice.amount };
      }
      return { online: !!keyId(), trial: !!bill && bill.status === 'trial', pending: !!bill && bill.status === 'pending', choosePlan: startable && !(p && p.planId), start };
    },

    // Makes (or reuses) the invoice and a Razorpay order for it. data: { schoolId, invoiceId } or { schoolId, start: true }.
    async begin(request) {
      const schoolId = await payingOwner(request);
      if (!keyId()) throw new HttpsError('failed-precondition', 'Online payment is not switched on yet. Pay by bank transfer or contact support.');
      const d = request.data || {};
      let invoiceId = typeof d.invoiceId === 'string' ? d.invoiceId : '';
      if (d.start === true) {
        const day = today();
        invoiceId = await db.runTransaction(async (tx) => {
          const [b, price, pend] = await Promise.all([tx.get(school(schoolId).collection('billing').doc('main')), tx.get(school(schoolId).collection('billing').doc('price')), tx.get(school(schoolId).collection('billing').doc('pendingUpgrade'))]);
          const p = price.exists ? price.data() : null;
          const plan = p && p.planId ? await tx.get(db.doc('plans/' + p.planId)) : null;
          const s = startPlan({ billing: b.exists ? b.data() : null, price: p, plan: plan && plan.exists ? plan.data() : null, today: day, addMonths });
          if (s.error) throw new HttpsError('failed-precondition', s.error);
          // Reuse a start invoice still waiting for this same plan and amount, so pressing twice makes one bill.
          if (pend.exists && pend.data().status === 'waiting' && pend.data().start === true && pend.data().plan === s.fields.plan) {
            const old = await tx.get(school(schoolId).collection('invoices').doc(pend.data().invoiceId));
            if (old.exists && old.data().status !== 'paid' && old.data().amount === s.invoice.amount) return old.id;
          }
          const id = 'INV-START-' + day.replace(/-/g, '') + '-' + crypto.randomBytes(3).toString('hex').toUpperCase();
          tx.set(school(schoolId).collection('invoices').doc(id), s.invoice);
          tx.set(school(schoolId).collection('billing').doc('pendingUpgrade'), { plan: s.fields.plan, fields: s.fields, start: true, status: 'waiting', invoiceId: id, requestedAt: Timestamp.now(), requestedBy: request.auth.uid });
          return id;
        });
      }
      if (!INVOICE_ID.test(invoiceId)) throw new HttpsError('invalid-argument', 'Unknown invoice.');
      const inv = await school(schoolId).collection('invoices').doc(invoiceId).get();
      if (!inv.exists) throw new HttpsError('not-found', 'Unknown invoice.');
      const owing = owingOf(inv.data());
      if (!(owing > 0)) throw new HttpsError('failed-precondition', 'This invoice is already paid.');
      if (owing > MAX_INR) throw new HttpsError('failed-precondition', 'This invoice is too large to pay online. Contact support.');
      // Account Centre ACC089 (retry of a failed or unfinished payment): first look at the orders already made for this invoice.
      // A payment Razorpay already took is recorded instead of asking again; an order still open for the same amount is reused,
      // so pressing Pay twice can never make two charges for one bill.
      const open = await orders().where('schoolId', '==', schoolId).where('invoiceId', '==', invoiceId).where('status', '==', 'created').limit(5).get();
      for (const doc of open.docs) {
        const o = doc.data();
        try {
          const list = await rzp('GET', '/orders/' + encodeURIComponent(o.orderId) + '/payments');
          const hit = ((list && list.items) || []).find((x) => x.status === 'captured' || x.status === 'authorized');
          if (hit) { const r = await verifyAndApply(o, hit.id); if (r.ok) return { alreadyPaid: true, invoiceId }; }
        } catch (error) { logger.warn('Open order check failed', { orderId: o.orderId }); }
      }
      let fresh = null;
      for (const od of open.docs) { const o = od.data(); if (o.amountInr !== owing || !o.quoteId) continue;
        const qs = await quotes().doc(o.quoteId).get(); if (!commerce.quoteCheck(qs.exists ? qs.data() : null, { totalPaise: owing * 100, orderId: o.orderId, nowMs: Date.now(), forCheckout: true })) { fresh = { ...o, quote: qs.data() }; break; } }
      if (fresh) {
        const s0 = await school(schoolId).get();
        return { keyId: keyId(), orderId: fresh.orderId, amountInr: owing, invoiceId, schoolName: String((s0.exists && s0.data().name) || schoolId), email: String(request.auth.token.email || ''),
          description: String(inv.data().note || ('Invoice ' + invoiceId)).slice(0, 200), reused: true, quoteId: fresh.quoteId, totalPaise: fresh.quote.totalPaise, expiresAtMs: fresh.quote.expiresAtMs, lines: fresh.quote.lines };
      }
      const order = await rzp('POST', '/orders', orderBody(schoolId, invoiceId, owing));
      if (!order || !ORDER_ID.test(String(order.id))) throw new HttpsError('unavailable', 'Razorpay did not answer. Try again in a minute.');
      const quote = await makeQuote(schoolId, invoiceId, inv.data(), order.id);
      if (quote.totalPaise !== owing * 100 || (order.amount !== undefined && Number(order.amount) !== quote.totalPaise)) throw new HttpsError('failed-precondition', 'The amount changed. Reload and try again.');
      // LC-021: every AZIZ order says it is AZIZ's own merchant account, test or live, and for which school.
      await orders().doc(order.id).set({ orderId: order.id, schoolId, invoiceId, amountInr: owing, amountPaise: owing * 100, quoteId: quote.id, ...commerce.scopeFields('aziz', keyId(), 'school:' + schoolId), notesKind: 'aziz-invoice', status: 'created', by: request.auth.uid, createdAt: Timestamp.now() });
      if (d.start === true) await activation(schoolId, invoiceId, 'pending');
      const s = await school(schoolId).get();
      return { keyId: keyId(), orderId: order.id, amountInr: owing, invoiceId, schoolName: String((s.exists && s.data().name) || schoolId), email: String(request.auth.token.email || ''),
        description: String(inv.data().note || ('Invoice ' + invoiceId)).slice(0, 200), quoteId: quote.id, totalPaise: quote.totalPaise, expiresAtMs: quote.expiresAtMs, lines: quote.lines };
    },

    // Called by the page after Razorpay Checkout. Checks the signature, then asks Razorpay before recording anything.
    async confirm(request) {
      const schoolId = await payingOwner(request);
      const d = request.data || {};
      if (!checkoutSignatureOk(d.orderId, d.paymentId, d.signature, keySecret())) throw new HttpsError('permission-denied', 'The payment could not be confirmed. If money was taken, it will be recorded within 30 minutes.');
      const o = await orders().doc(d.orderId).get();
      if (!o.exists || o.data().schoolId !== schoolId) throw new HttpsError('not-found', 'Unknown payment.');
      // LC-026: a quote that was changed or belongs to another order is refused. Money Razorpay already took is still recorded by the webhook.
      if (o.data().quoteId) { const qs = await quotes().doc(o.data().quoteId).get(); const bad = commerce.quoteCheck(qs.exists ? qs.data() : null, { totalPaise: o.data().amountInr * 100, orderId: o.data().orderId, nowMs: Date.now(), forCheckout: false });
        if (bad) throw new HttpsError('failed-precondition', bad); }
      const r = await verifyAndApply(o.data(), d.paymentId);
      if (!r.ok) throw new HttpsError('failed-precondition', 'Razorpay has not confirmed this payment yet. It will be recorded within 30 minutes if it goes through.');
      return { ok: true, invoiceId: o.data().invoiceId };
    },

    // Webhook events for invoice orders. Returns false when the event is about something else.
    async webhook(event) {
      const w = webhookPayment(event);
      if (!w) return false;
      const o = await orders().doc(w.orderId).get();
      if (!o.exists) { logger.warn('Razorpay payment for an unknown order', { orderId: w.orderId }); return true; }
      if (Math.round(w.amountInr * 100) !== o.data().amountInr * 100) { logger.warn('Razorpay payment amount differs from the order', { orderId: w.orderId }); return true; }
      await apply(w.orderId, w.paymentId, o.data().amountInr);
      return true;
    },

    // Every 30 minutes: orders still open are checked with Razorpay. Older than OPEN_DAYS: given up.
    async sweep(nowMs) {
      const open = await orders().where('status', '==', 'created').limit(200).get();
      let paid = 0; let expired = 0;
      for (const doc of open.docs) {
        const order = doc.data();
        try {
          const list = await rzp('GET', '/orders/' + encodeURIComponent(order.orderId) + '/payments');
          const hit = ((list && list.items) || []).find((p) => p.status === 'captured' || p.status === 'authorized');
          if (hit) { const r = await verifyAndApply(order, hit.id); if (r.ok && !r.already) paid += 1; continue; }
          const age = nowMs - (order.createdAt && order.createdAt.toMillis ? order.createdAt.toMillis() : nowMs);
          if (age > OPEN_DAYS * 86400000) { await doc.ref.update({ status: 'expired' }); expired += 1; }
        } catch (error) { logger.warn('Order check failed', { orderId: order.orderId }); }
      }
      return { checked: open.size, paid, expired };
    },

    // LC-031: the Super Admin retries a failed activation. It runs only for a start invoice that is paid and still waiting.
    async retryActivation(schoolId, invoiceId) {
      const [pend, inv] = await Promise.all([school(schoolId).collection('billing').doc('pendingUpgrade').get(), school(schoolId).collection('invoices').doc(invoiceId).get()]);
      if (!inv.exists || inv.data().status !== 'paid') return { ok: false, why: 'The invoice is not paid, so nothing is started.' };
      if (!pend.exists || pend.data().status !== 'waiting' || pend.data().invoiceId !== invoiceId) { await activation(schoolId, invoiceId, 'active', { note: 'already started' }); return { ok: true, already: true }; }
      try { await afterStart(schoolId); await activation(schoolId, invoiceId, 'active', { note: 'retried' }); return { ok: true }; }
      catch (error) { await activation(schoolId, invoiceId, 'failed', { error: String(error && error.message || error) }); return { ok: false, why: String(error && error.message || 'failed').slice(0, 200) }; }
    },
    markManual: (schoolId, invoiceId, note) => activation(schoolId, invoiceId, 'manual', { note: String(note || '').slice(0, 200) }),

    // The owner's copy of an invoice (and receipt, once paid) as a PDF.
    async pdf(request) {
      const schoolId = await payingOwner(request);
      const invoiceId = String((request.data || {}).invoiceId || '');
      if (!INVOICE_ID.test(invoiceId)) throw new HttpsError('invalid-argument', 'Unknown invoice.');
      return invoicePdf(schoolId, invoiceId);
    },
  };
}

module.exports = { checkoutSignatureOk, owingOf, startPlan, orderBody, webhookPayment, paymentMatches, makePlanPayApi, OPEN_DAYS };
