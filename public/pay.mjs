// Public fee payment page for coaching and tuition (feature 097 part 2): /pay#<code>. The code is read from the part after #, which the
// browser never sends to any server log. The server shows only the centre, the student's first name and the amount due, and makes the order.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { payWith } from './fee-online.mjs?v=fo-1';
const fns = getFunctions(app, 'asia-south1');
const call = (name) => async (data) => (await httpsCallable(fns, name)(data || {})).data;
const out = document.getElementById('out'); const title = document.getElementById('title');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const rupees = (n) => '\u20b9' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const token = decodeURIComponent(location.hash.slice(1)).trim();
async function run() {
  out.replaceChildren();
  if (!/^[A-Za-z0-9_-]{24,40}$/.test(token)) { title.textContent = 'Link not valid'; out.append(el('p', '', 'Open the full link the centre sent you, or ask for a new one.')); return; }
  let r;
  try { r = await call('feeLinkInfo')({ token }); }
  catch (e) { title.textContent = 'Link not valid'; out.append(el('p', '', e && e.message && /expired|not valid/.test(e.message) ? e.message : 'We could not open this link. Try again in a minute.')); return; }
  title.textContent = r.centre;
  if (!r.online) { out.append(el('p', '', 'Online payment is switched off for now. Please pay the centre directly.')); return; }
  const dl = el('dl'); const row = (k, v, cls) => dl.append(el('dt', '', k), el('dd', cls || '', v));
  row('Student', r.student); row('Due now', rupees(r.dueInr), 'amt'); row('Link works until', dmy(r.expiresOn)); out.append(dl);
  if (!(r.dueInr > 0)) { out.append(el('p', 'ok', 'Nothing is due right now. Thank you!')); return; }
  let amount = null;
  if (r.allowPartial) { const l = el('label', '', 'Amount to pay (₹)'); amount = el('input'); Object.assign(amount, { type: 'number', min: '1', max: String(r.dueInr), step: '1', value: String(r.dueInr) }); l.append(amount); out.append(l); }
  const b = el('button', '', 'Pay ' + (r.allowPartial ? 'now' : rupees(r.dueInr))); const status = el('p', '', ''); status.setAttribute('role', 'status');
  b.onclick = () => payWith(() => call('feeLinkBegin')({ token, ...(amount ? { amount: Number(amount.value) } : {}) }), (c) => call('feeLinkConfirm')({ token, ...c }), status, (c) => {
    b.remove(); if (amount) amount.parentElement.remove();
    status.className = 'ok';
    if (c.verifyToken) { const a = el('a', '', 'Check the receipt online'); a.href = '/verify#' + c.verifyToken; status.after(el('p', '', ''), a); }
  });
  out.append(b, status);
}
run();
