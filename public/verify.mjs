// Public receipt check (Batch R1), opened from the QR code on a receipt: /verify#<code>. The code is read from the part after #, which the
// browser never sends to any server log. The server answers with only the centre, receipt number, date, amount and whether it still stands.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const out = document.getElementById('out'); const title = document.getElementById('title');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const money = (p) => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(p || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const token = decodeURIComponent(location.hash.slice(1)).trim();
async function run() {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) { title.textContent = 'Receipt not found'; out.append(el('p', '', 'This link is not a valid receipt code. Scan the QR code on the receipt again.')); return; }
  try {
    const call = httpsCallable(getFunctions(app, 'asia-south1'), 'institutionApi');
    const r = (await call({ fn: 'tuitionReceiptVerify', args: { token } })).data;
    title.textContent = r.institutionName || 'Fee receipt';
    out.append(el('span', 'badge ' + (r.valid ? 'ok' : 'bad'), r.valid ? '✓ VALID RECEIPT' : '✕ ' + String(r.status).toUpperCase()));
    const dl = el('dl'); const row = (k, v, cls) => { dl.append(el('dt', '', k), el('dd', cls || '', v)); };
    row('Receipt number', r.receiptNo); row('Payment date', dmy(r.paidOn)); row(r.valid ? 'Confirmed amount' : 'Amount', money(r.amountPaise), r.valid ? 'amt' : ''); row('Payment status', r.status);
    out.append(dl);
    if (!r.valid) out.append(el('p', '', 'This receipt was ' + String(r.status).toLowerCase() + ' by the centre and is no longer valid as proof of payment.'));
  } catch (e) { title.textContent = 'Receipt not found'; out.append(el('p', '', 'We could not find a receipt for this code. Check with the centre that issued it.')); }
}
run();
