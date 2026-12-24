// Public receipt check (Batch R1), opened from the QR code on a receipt: /verify#<code>. The code is read from the part after #, which the
// browser never sends to any server log. The server answers with only the centre, receipt number, date, amount and whether it still stands.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const out = document.getElementById('out'); const title = document.getElementById('title');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const money = (p) => '₹' + (Number(p || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: Number(p || 0) % 100 ? 2 : 0, maximumFractionDigits: 2 });
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const token = decodeURIComponent(location.hash.slice(1)).trim();
// AZIZ ID card check (Mark 4, ECO205): /verify#id.CODE. Only the name, ID, status and notice come back; an unknown, expired or cancelled code looks the same.
const idCode = /^id\.([A-Za-z0-9_-]{20,40})$/.exec(token);
async function runId(code) {
  try {
    const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'passportVerify')({ code })).data;
    if (!r.valid) { title.textContent = 'ID card not found'; out.append(el('p', '', 'This code is not valid, has expired or was cancelled by the teacher.')); return; }
    title.textContent = 'AZIZ teacher ID'; out.append(el('span', 'badge ok', '\u2713 ID FOUND'));
    const dl = el('dl'); const row = (k, v) => { dl.append(el('dt', '', k), el('dd', '', v)); }; row('Name', r.fullName); row('AZIZ ID', r.auid); row('Verification', r.verificationStatus); out.append(dl, el('p', '', r.notice));
  } catch (e) { title.textContent = 'ID card not found'; out.append(el('p', '', 'We could not check this code just now. Try again in a minute.')); }
}
// School receipt check (Financial Centre): /verify#sc.CODE. Only the school, number, date, amount, a short name and the status come back.
const scCode = /^sc\.([A-Za-z0-9_-]{20,40})$/.exec(token);
async function runSchool(code) {
  try {
    const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'schoolReceiptVerify')({ token: code })).data;
    title.textContent = r.schoolName || 'Fee receipt';
    out.append(el('span', 'badge ' + (r.valid ? 'ok' : 'bad'), r.valid ? '\u2713 VALID RECEIPT' : '\u2715 ' + String(r.status).toUpperCase()));
    const dl = el('dl'); const row = (k, v, cls) => { dl.append(el('dt', '', k), el('dd', cls || '', v)); };
    row('Receipt number', r.receiptNo); row('Payment date', dmy(r.paidOn)); row(r.valid ? 'Confirmed amount' : 'Amount', money(r.amountPaise), r.valid ? 'amt' : ''); if (r.student) row('Student', r.student); row('Payment status', r.status);
    out.append(dl);
    if (!r.valid) out.append(el('p', '', 'This receipt was ' + String(r.status).toLowerCase() + ' by the school and is no longer valid as proof of payment.'));
  } catch (e) { title.textContent = 'Receipt not found'; out.append(el('p', '', 'We could not find a receipt for this code. Check with the school that issued it.')); }
}
async function run() {
  if (idCode) return runId(idCode[1]);
  if (scCode) return runSchool(scCode[1]);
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
