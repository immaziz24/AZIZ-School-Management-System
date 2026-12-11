'use strict';
// Phase 09 item 14: GST on every kind of invoice. A trigger looks at each new invoice; while GST is off nothing happens.
const serviceOf = (inv, id) => (inv.kind === 'setup' ? 'onboarding' : inv.kind === 'storage' || /^INV-(ADD)-/.test(id) ? 'extraStorage' : /extra students/i.test(inv.note || '') ? 'extraStudents' : /extra staff/i.test(inv.note || '') ? 'extraStaff' : 'addons');
// Returns the fields to add to the invoice, or null when nothing should change.
async function stampOf({ invoice, id, forLine }) {
  if (!invoice || invoice.gst || invoice.gstChecked || invoice.status !== 'due' || !(Number(invoice.amount) > 0) || invoice.kind === 'refund') return null;
  const g = await forLine({ amount: Number(invoice.amount), service: serviceOf(invoice, id), customerStateCode: '' });
  if (!g) return null;
  return { amount: g.total, amountBeforeTax: Number(invoice.amount), gst: g, gstChecked: true };
}
module.exports = { serviceOf, stampOf };
