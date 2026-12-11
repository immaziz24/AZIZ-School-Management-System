'use strict';
// Phase 07: compare what the books say about card payments and refunds with what Razorpay says. Read only: it never refunds or changes anything.
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const rupees = (paise) => Math.round(n(paise)) / 100;

// entries: [{ schoolId, schoolName, invoiceId, paymentId, recorded (rupees), invoiceRefunded (rupees, whole invoice), entriesOnInvoice }]
// provider: { [paymentId]: razorpay payment object | null }  (null = not found at Razorpay)
function compare(entries, provider) {
  const issues = []; let ok = 0;
  const byInvoice = new Map();
  for (const e of entries) { const k = e.schoolId + '/' + e.invoiceId; byInvoice.set(k, (byInvoice.get(k) || []).concat(e)); }
  for (const e of entries) {
    const p = provider[e.paymentId]; const base = { school: e.schoolName || e.schoolId, invoice: e.invoiceId, paymentId: e.paymentId };
    if (p === undefined) { issues.push({ ...base, problem: 'not-checked', detail: 'Razorpay was not asked about this payment.' }); continue; }
    if (p === null) { issues.push({ ...base, problem: 'not-found', detail: 'Razorpay has no payment with this id, but the books count it as received.' }); continue; }
    const bad = [];
    if (String(p.currency || 'INR').toUpperCase() !== 'INR') bad.push(['currency', 'Razorpay says the payment was in ' + p.currency + ', not rupees.']);
    if (!(p.status === 'captured' || p.status === 'refunded')) bad.push(['not-captured', 'Razorpay status is "' + p.status + '", so the money may not have been received.']);
    if (rupees(p.amount) !== n(e.recorded)) bad.push(['amount-differs', 'Books say Rs ' + n(e.recorded) + ', Razorpay says Rs ' + rupees(p.amount) + '.']);
    for (const [problem, detail] of bad) issues.push({ ...base, problem, detail });
    if (!bad.length) ok += 1;
  }
  // Refunds: Razorpay's refunded total for all card payments on an invoice against the refund the books recorded for that invoice.
  for (const [key, list] of byInvoice) {
    const providerRefund = list.reduce((t, e) => t + (provider[e.paymentId] ? rupees(provider[e.paymentId].amount_refunded) : 0), 0);
    const books = n(list[0].invoiceRefunded); if (list.some((e) => provider[e.paymentId] === undefined || provider[e.paymentId] === null)) continue;
    if (Math.round(providerRefund * 100) !== Math.round(books * 100)) issues.push({ school: list[0].schoolName || list[0].schoolId, invoice: list[0].invoiceId, paymentId: list.map((e) => e.paymentId).join(', '), problem: 'refund-differs', detail: 'Books record a refund of Rs ' + books + '; Razorpay shows Rs ' + providerRefund + ' refunded.' });
  }
  return { checked: entries.length, matching: ok, issues, note: 'Only card payments that came through the Razorpay webhook can be checked. Payments recorded by hand (bank transfer, UPI, cash) have no provider record to compare with.' };
}
module.exports = { compare };
