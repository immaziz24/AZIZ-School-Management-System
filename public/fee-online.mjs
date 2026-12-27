// Feature 097 part 2: online fee payment into the school's / centre's OWN Razorpay account.
// 1. Owner settings: connect Razorpay (Key ID + Key Secret), switch on/off, allow part payments, see what Razorpay received.
// 2. School parent portal: "Pay online" for each year with a balance.
// 3. Coaching / tuition: a private payment link for a student, shared with the parent by WhatsApp or SMS.
// The Key Secret goes to the server once and is never shown again. Amounts always come from the server.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const fns = getFunctions(app, 'asia-south1');
const direct = (name) => async (data) => (await httpsCallable(fns, name)(data || {})).data;
const el = (tag, text, attrs) => { const e = document.createElement(tag); if (text != null) e.textContent = text; for (const [k, v] of Object.entries(attrs || {})) { if (k === 'style') e.style.cssText = v; else e[k] = v; } return e; };
const rupees = (n) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const errText = (e, fallback) => (e && /^functions\/(failed-precondition|invalid-argument|permission-denied|not-found|already-exists|unauthenticated)$/.test(String(e.code)) ? e.message : fallback);
export const PAY_BASE = 'https://azizschoolmanagementsystem.com/pay';

export function loadCheckout() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = resolve; s.onerror = () => reject(new Error('checkout')); document.head.append(s); });
}
// Opens Razorpay Checkout for an order the server made, then asks the server to confirm. status: an element for messages.
export async function payWith(begin, confirm, status, done) {
  status.style.color = ''; status.textContent = 'Opening the secure Razorpay payment window.';
  try {
    const r = await begin(); await loadCheckout();
    const box = new window.Razorpay({ key: r.keyId, order_id: r.orderId, amount: Math.round(r.amountInr * 100), currency: 'INR', name: r.name, description: r.description,
      prefill: { ...(r.email ? { email: r.email } : {}), ...(r.contact ? { contact: r.contact } : {}) }, theme: { color: '#1a4fa0' },
      handler: async (resp) => {
        status.textContent = 'Payment done. Confirming with Razorpay.';
        try { const c = await confirm({ orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature }); status.textContent = 'Paid ' + rupees(r.amountInr) + '. Thank you. Receipt ' + (c.receiptNo || 'is being made') + '.'; if (done) done(c, r); }
        catch (e) { status.style.color = '#b00020'; status.textContent = errText(e, 'The payment was made but could not be confirmed yet. It will show within 30 minutes.'); }
      },
      modal: { ondismiss: () => { if (/Opening/.test(status.textContent)) status.textContent = 'Payment window closed. Nothing was charged.'; } } });
    box.on?.('payment.failed', (resp) => { status.style.color = '#b00020'; status.textContent = 'The payment failed: ' + (resp?.error?.description || 'try another way') + '. Nothing was charged.'; });
    box.open();
  } catch (e) { status.style.color = '#b00020'; status.textContent = errText(e, 'Could not open the payment. Try again in a minute.'); }
}

// ---- 1. Owner settings (school or institution) ----
function settings(root, api, intro) {
  const box = el('div', null, { style: 'border:1px solid #8885;border-radius:10px;padding:12px;margin:10px 0' }); box.dataset.feeOnline = 'settings';
  box.append(el('h3', 'Online fee payment (your own Razorpay)'));
  box.append(el('p', intro));
  const status = el('p', '', { role: 'status' }); const body = el('div');
  box.append(body, status); root.append(box);
  const say = (t, bad) => { status.style.color = bad ? '#b00020' : ''; status.textContent = t; };
  async function draw() {
    body.replaceChildren(); let v;
    try { v = await api.get(); } catch (e) { say(errText(e, 'Could not load the payment settings.'), true); return; }
    // Batch 63: on Light and Starter the box only explains the plan; keys already saved stay saved (and switched off on the server side for parents).
    if (v.planOk === false) {
      body.append(el('p', '\ud83d\udd12 ' + (v.planText || 'Online fee payment is on the Growth and Elite plans.'), { style: 'font-weight:600' }),
        el('p', 'Parents see no Pay online button on this plan. Fees paid at the school counter are recorded as usual. Upgrade from Plan and billing to switch online payment on.', { style: 'font-size:13px;opacity:.85' }));
      return;
    }
    if (v.connected) {
      body.append(el('p', 'Connected: ' + v.keyId + ' (' + (v.mode === 'live' ? 'LIVE - real money' : 'TEST mode - no real money') + ')' + (v.connectedOn ? ', since ' + dmy(v.connectedOn) : '') + '. Online payment is ' + (v.enabled ? 'ON' : 'OFF') + '.'));
    } else body.append(el('p', 'Not connected yet. Parents cannot pay online until you connect your Razorpay account.'));
    const keyId = el('input', null, { placeholder: 'rzp_live_... or rzp_test_...', value: v.connected ? v.keyId : '', autocomplete: 'off', style: 'width:100%;max-width:360px' });
    const secret = el('input', null, { type: 'password', placeholder: v.connected ? 'Leave empty to keep the saved secret' : 'Key Secret from Razorpay', autocomplete: 'new-password', style: 'width:100%;max-width:360px' });
    const on = el('input', null, { type: 'checkbox', checked: v.connected ? v.enabled : true });
    const part = el('input', null, { type: 'checkbox', checked: v.connected ? v.allowPartial : false });
    const row = (label, input) => { const l = el('label', null, { style: 'display:block;margin:6px 0' }); l.append(label + ' ', input); return l; };
    body.append(row('Key ID', keyId), row('Key Secret', secret));
    const l1 = el('label', null, { style: 'display:block;margin:6px 0' }); l1.append(on, ' Online payment is on');
    const l2 = el('label', null, { style: 'display:block;margin:6px 0' }); l2.append(part, ' Parents may pay part of the amount (otherwise the full balance)');
    body.append(l1, l2, el('p', 'Find the keys in Razorpay: Account & Settings > API keys. The Key Secret is checked with Razorpay, then stored encrypted. It is never shown again.', { style: 'font-size:13px;opacity:.8' }));
    const save = el('button', v.connected ? 'Save' : 'Connect Razorpay', { type: 'button' });
    save.onclick = async () => { save.disabled = true; say('Checking the keys with Razorpay.'); try { await api.save({ keyId: keyId.value.trim(), keySecret: secret.value.trim(), enabled: on.checked, allowPartial: part.checked }); say('Saved. Online payment is ' + (on.checked ? 'ON.' : 'OFF.')); await draw(); } catch (e) { say(errText(e, 'Could not save. Try again.'), true); } finally { save.disabled = false; } };
    body.append(save);
    if (v.connected) {
      const off = el('button', 'Disconnect Razorpay', { type: 'button', style: 'margin-left:8px' });
      off.onclick = async () => { if (!confirm('Disconnect Razorpay? Parents will not be able to pay online until you connect again. Payments already made stay recorded.')) return; try { await api.remove(); say('Disconnected.'); await draw(); } catch (e) { say(errText(e, 'Could not disconnect.'), true); } };
      const rep = el('button', 'What Razorpay received (last 30 days)', { type: 'button', style: 'margin-left:8px' });
      const out = el('div');
      rep.onclick = async () => {
        out.replaceChildren(el('p', 'Asking Razorpay.'));
        try {
          const r = await api.report({ days: 30 }); out.replaceChildren();
          out.append(el('p', 'Received online: ' + rupees(r.total) + ' in ' + r.rows.filter((x) => x.status === 'captured').length + ' payment(s).' + (r.problems ? ' ' + r.problems + ' need a look (marked below).' : ' Everything matches.') + (r.limited ? ' Only the latest 100 are shown.' : '')));
          const ul = el('ul');
          for (const x of r.rows) {
            const bad = (x.status === 'captured' && !x.recorded) || x.refundedInr > 0;
            ul.append(el('li', new Date(x.at).toLocaleString('en-IN') + ' - ' + rupees(x.amountInr) + ' - ' + x.status + (x.receiptNo ? ' - receipt ' + x.receiptNo : '') + (x.status === 'captured' && !x.recorded ? ' - NOT RECORDED YET (recorded within 30 minutes; if it stays, contact support)' : '') + (x.refundedInr ? ' - refunded ' + rupees(x.refundedInr) + ' in Razorpay: adjust the fee record' : '') + ' - ' + x.paymentId, bad ? { style: 'color:#b00020' } : {}));
          }
          out.append(ul);
        } catch (e) { out.replaceChildren(el('p', errText(e, 'Could not reach Razorpay.'), { style: 'color:#b00020' })); }
      };
      body.append(off, rep, out);
    }
  }
  draw();
  return box;
}
export function mountSchoolGateway(root, { schoolId }) {
  const call = (n) => (data) => direct(n)({ schoolId, ...(data || {}) });
  return settings(root, { get: call('schoolFeeGatewayGet'), save: call('schoolFeeGatewaySave'), remove: call('schoolFeeGatewayRemove'), report: call('schoolFeeGatewayReport') },
    'Parents pay school fees from the parent portal. The money goes straight to your own Razorpay account; AZIZ never holds it. AZIZ records the payment and makes the receipt. A refund is done in your Razorpay dashboard.');
}

// ---- 2. School parent portal ----
export async function mountParentPay(root, { schoolId, studentId, onPaid }) {
  root.replaceChildren();
  let info; try { info = await direct('schoolFeePayInfo')({ schoolId, studentId }); } catch { return; }
  if (!info.online) return; // also on Light and Starter plans (planLocked): no Pay online button
  const due = info.years.filter((y) => y.balance > 0); if (!due.length) return;
  const status = el('p', '', { role: 'status' });
  root.append(el('h4', 'Pay fees online'));
  for (const y of due) {
    // Batch 63: choose how many months to pay: 1 month, 2 months, 3 months ... or the whole balance. Oldest months come first.
    if (Array.isArray(y.months) && y.months.length) {
      const wrap = el('div', null, { style: 'border:1px solid #8885;border-radius:12px;padding:12px;margin:8px 0' });
      wrap.append(el('p', y.yearId + ': balance ' + rupees(y.balance), { style: 'font-weight:600;margin:0 0 6px' }));
      const pick = el('select', null, { title: 'How many months to pay' }); pick.setAttribute('aria-label', 'How many months to pay');
      y.months.forEach((m, i) => { const o = el('option', (i + 1) + ' month' + (i ? 's' : '') + ': ' + (i ? y.months[0].label + ' to ' : '') + m.label + ' \u2013 ' + rupees(m.cumulativeInr) + (m.overdue && i === 0 ? ' (overdue)' : ''), { value: m.month }); pick.append(o); });
      const left = y.months[y.months.length - 1];
      const note = el('p', '', { style: 'font-size:13px;opacity:.85;margin:6px 0' });
      const b = el('button', '', { type: 'button', style: 'margin-left:8px' });
      const show = () => { const i = y.months.findIndex((m) => m.month === pick.value); const m = y.months[i];
        b.textContent = 'Pay ' + rupees(m.cumulativeInr) + ' online';
        note.textContent = 'Covers ' + (i + 1) + ' month' + (i ? 's' : '') + ' (' + y.months.slice(0, i + 1).map((x) => x.label + ' ' + rupees(x.dueInr)).join(', ') + ').' + (i < y.months.length - 1 ? ' Still to pay after this: ' + rupees(left.cumulativeInr - m.cumulativeInr) + '.' : ' This clears the year.'); };
      pick.onchange = show;
      b.onclick = () => payWith(() => direct('schoolFeePayBegin')({ schoolId, studentId, yearId: y.yearId, throughMonth: pick.value }),
        (c) => direct('schoolFeePayConfirm')({ schoolId, studentId, ...c }), status, () => { if (onPaid) setTimeout(onPaid, 1500); });
      const row = el('div', null, { style: 'display:flex;flex-wrap:wrap;gap:8px;align-items:center' }); row.append(pick, b);
      wrap.append(row, note); root.append(wrap); show(); continue;
    }
    const line = el('p', y.yearId + ': balance ' + rupees(y.balance) + ' ');
    const amount = el('input', null, { type: 'number', min: '1', max: String(y.balance), step: '1', value: String(y.balance), style: 'width:120px', title: 'Amount to pay' });
    if (info.allowPartial) line.append(amount, ' ');
    const b = el('button', 'Pay ' + (info.allowPartial ? '' : rupees(y.balance) + ' ') + 'online', { type: 'button' });
    b.onclick = () => payWith(() => direct('schoolFeePayBegin')({ schoolId, studentId, yearId: y.yearId, ...(info.allowPartial ? { amount: Number(amount.value) } : {}) }),
      (c) => direct('schoolFeePayConfirm')({ schoolId, studentId, ...c }), status, () => { if (onPaid) setTimeout(onPaid, 1500); });
    line.append(b); root.append(line);
  }
  root.append(status, el('p', 'Paid by UPI, card or net banking on the secure Razorpay page, straight to the school.', { style: 'font-size:13px;opacity:.8' }));
}

// ---- 3. Coaching / tuition: settings + payment links (an Owner page in the dashboard) ----
export function mountInstitutionOnline({ inst, call, h, body }) {
  const tenantId = inst.tenantId || inst.id;
  // Called directly (not through the shared institutionApi gateway), because only these functions hold the key that encrypts the Razorpay secret.
  const api = (n) => (data) => direct(n)({ tenantId, ...(data || {}) });
  body.append(h('h2', {}, 'Online Payments'));
  settings(body, { get: api('institutionFeeGatewayGet'), save: api('institutionFeeGatewaySave'), remove: api('institutionFeeGatewayRemove'), report: api('institutionFeeGatewayReport') },
    'Parents pay through a private payment link you send them. The money goes straight to your own Razorpay account; AZIZ never holds it. The payment is recorded at once, with the usual receipt and QR check.');
  const box = el('div', null, { style: 'border:1px solid #8885;border-radius:10px;padding:12px;margin:10px 0' });
  box.append(el('h3', 'Payment link for a student'), el('p', 'Search the student, make a link and send it to the parent. A link works for ' + 30 + ' days and always asks for the balance at that moment.'));
  const q = el('input', null, { placeholder: 'Student or guardian name, or mobile', style: 'width:100%;max-width:320px' });
  const find = el('button', 'Search', { type: 'button', style: 'margin-left:6px' });
  const list = el('div'); const status = el('p', '', { role: 'status' });
  find.onclick = async () => {
    list.replaceChildren(el('p', 'Searching.'));
    try {
      const r = await call('tuitionStudentList', { tenantId, q: q.value.trim(), status: 'active' }); list.replaceChildren();
      if (!r.items.length) { list.append(el('p', 'No active student found.')); return; }
      for (const s of r.items.slice(0, 10)) {
        const line = el('p', s.name + (s.className ? ' (' + s.className + ')' : '') + (s.guardianName ? ' - ' + s.guardianName : '') + ' ');
        const make = el('button', 'Make payment link', { type: 'button' });
        make.onclick = async () => {
          status.style.color = ''; status.textContent = 'Making the link.';
          try {
            const k = await direct('institutionFeeLinkCreate')({ tenantId, studentId: s.id }); const url = PAY_BASE + '#' + k.token;
            status.textContent = 'Link for ' + k.studentName + ' (due now ' + rupees(k.dueInr) + ', works ' + k.days + ' days):';
            const out = el('div'); out.append(el('input', null, { value: url, readOnly: true, style: 'width:100%;max-width:520px' }));
            const copy = el('button', 'Copy link', { type: 'button' }); copy.onclick = () => navigator.clipboard?.writeText(url).then(() => { copy.textContent = 'Copied'; }).catch(() => {});
            const msg = 'Dear parent, please pay the fees of ' + k.studentName + ' online here: ' + url;
            const mobile = String(k.guardianMobile || '').replace(/\D/g, '').slice(-10);
            const wa = el('a', 'Send by WhatsApp', { href: 'https://wa.me/' + (mobile.length === 10 ? '91' + mobile : '') + '?text=' + encodeURIComponent(msg), target: '_blank', rel: 'noopener', style: 'margin-left:8px' });
            const sms = el('a', 'Send by SMS', { href: 'sms:' + (mobile.length === 10 ? '+91' + mobile : '') + '?body=' + encodeURIComponent(msg), style: 'margin-left:8px' });
            out.append(' ', copy, wa, sms); status.after(out);
          } catch (e) { status.style.color = '#b00020'; status.textContent = errText(e, 'Could not make the link.'); }
        };
        line.append(make); list.append(line);
      }
    } catch (e) { list.replaceChildren(el('p', errText(e, 'Could not search.'))); }
  };
  box.append(q, find, list, status); body.append(box);
}
