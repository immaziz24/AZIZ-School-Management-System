// Super Admin statements, notes and billing controls (Mark 2, batch B2): account statements, credit and debit notes, coupons, plan-change quotes, GST settings and period closing.
// Server text is always shown as plain text. Invoices are never changed from here; notes and coupons are separate entries on the account.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN');
const STYLE = '.bl-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.bl-row input,.bl-row select,.bl-row textarea{flex:1;min-width:150px}.bl-wrap{overflow-x:auto}.bl-wrap table{width:100%;border-collapse:collapse}'
  + '.bl-wrap th,.bl-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.bl-num{text-align:right!important;white-space:nowrap}.bl-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}'
  + '@media print{nav.side,.bl-row,.bl-noprint,header{display:none!important}}';
const TABS = [['statement', 'Statement'], ['notes', 'Credit and debit notes'], ['coupons', 'Coupons'], ['quote', 'Plan change'], ['tax', 'GST settings'], ['periods', 'Period closing']];

function picker({ h, onPick }) {
  const box = h('input', { type: 'search', placeholder: 'Search a school by name or ID', maxlength: '40', 'aria-label': 'Search a school' }); const out = h('div', {}); let timer = 0; let seq = 0;
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = box.value.trim(); const mine = ++seq; if (q.length < 2) { out.replaceChildren(); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Searching...'));
    try { const r = await call('adminDirectoryList', { q, family: 'school' }); if (mine !== seq) return; const schools = r.items.filter((x) => x.family === 'school');
      out.replaceChildren(...(schools.length ? schools.map((x) => h('div', { class: 'bl-row' }, h('button', { class: 'btn', type: 'button', onclick: () => { out.replaceChildren(); box.value = ''; onPick(x); } }, x.name || x.id))) : [h('div', { class: 'muted' }, 'No school found.')]));
    } catch (e) { if (mine === seq) out.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }, 350); });
  return h('div', {}, box, out);
}
const table = (h, head, rows, numCols = []) => h('div', { class: 'bl-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'bl-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'bl-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const field = (h, label, el) => h('label', { class: 'bl-row' }, h('span', { style: 'min-width:140px' }, label), el);

export async function viewBilling2({ h, show, toast, parts }) {
  let tab = parts[1] || 'statement'; if (!TABS.some(([k]) => k === tab)) tab = 'statement';
  const body = h('div', {}); const tabs = h('div', { class: 'bl-row bl-noprint' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ statement, notes, coupons, quote, tax, periods })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Statements and notes'), h('p', { class: 'muted bl-noprint' }, 'Account statements, credit and debit notes, coupons, plan-change quotes, GST details and month closing. Invoices are never changed here: notes and coupons are separate entries, and every change asks for a reason and is written to the audit log.'), tabs, body));
  draw();
}

function statement({ h, body, toast }) {
  let acct = null; const chosen = h('div', { class: 'muted' }, 'No school chosen.'); const out = h('div', {});
  const from = h('input', { type: 'date', 'aria-label': 'From' }); const to = h('input', { type: 'date', 'aria-label': 'To' });
  async function load() {
    if (!acct) { toast('Choose a school first.'); return; } out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminAccountStatement', { schoolId: acct.id, from: from.value, to: to.value });
      out.replaceChildren(h('h3', {}, 'Statement for ' + r.school.name), h('p', { class: 'muted' }, (r.from || 'Start') + ' to ' + (r.to || r.today) + '. A debit is money owed to AZIZ (an invoice, a debit note or a refund); a credit is money received or a credit note.'),
        h('div', { class: 'bl-row' }, h('span', { class: 'pill' }, 'Opening ' + rs(r.opening)), h('span', { class: 'pill' }, 'Debits ' + rs(r.debits)), h('span', { class: 'pill' }, 'Credits ' + rs(r.credits)), h('b', {}, 'Closing balance ' + rs(r.closing))),
        table(h, ['Date', 'Entry', 'Reference', 'Debit', 'Credit', 'Balance'], r.lines.map((l) => [l.date, l.text, l.ref, l.debit ? rs(l.debit) : '', l.credit ? rs(l.credit) : '', rs(l.balance)]), [3, 4, 5]),
        ...(r.gst ? [h('div', { class: 'bl-card' }, h('b', {}, 'GST on invoices in this statement (' + r.gst.ratePct + '%, ' + (r.gst.inclusive ? 'tax included in prices' : 'tax added to prices') + ')'),
          h('div', {}, 'Taxable value ' + rs(r.gst.base) + '  |  Tax ' + rs(r.gst.tax) + '  |  ' + (r.gst.igst ? 'IGST ' + rs(r.gst.igst) : 'CGST ' + rs(r.gst.cgst) + ' and SGST ' + rs(r.gst.sgst))),
          r.gst.placeKnown ? null : h('div', { class: 'muted' }, 'The school has no state saved, so it is treated as in your own state (CGST and SGST).'))] : []),
        h('div', { class: 'bl-row bl-noprint' }, h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, 'Print or save as PDF')));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  body.append(picker({ h, onPick: (x) => { acct = x; chosen.textContent = 'School: ' + (x.name || x.id); load(); } }), chosen,
    h('div', { class: 'bl-row' }, field(h, 'From (optional)', from), field(h, 'To (optional)', to), h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show statement')), out);
}

function notes({ h, body, toast }) {
  let acct = null; const chosen = h('div', { class: 'muted' }, 'No school chosen.'); const list = h('div', {});
  const kind = h('select', { 'aria-label': 'Type' }, h('option', { value: 'credit' }, 'Credit note (reduces what the school owes)'), h('option', { value: 'debit' }, 'Debit note (adds a charge)'));
  const amount = h('input', { type: 'number', min: '1', step: '1', 'aria-label': 'Amount in rupees', placeholder: 'Whole rupees' }); const invoice = h('input', { type: 'text', maxlength: '60', placeholder: 'Invoice ID (optional, for example inv-2026-11)', 'aria-label': 'Invoice ID' });
  const date = h('input', { type: 'date', 'aria-label': 'Date' }); const reason = h('textarea', { rows: '2', maxlength: '300', placeholder: 'Why? (at least 10 characters, saved in the audit log)', 'aria-label': 'Reason' });
  async function load() { list.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { const r = await call('adminBillingNoteList', acct ? { schoolId: acct.id } : {}); list.replaceChildren(table(h, ['Date', 'School', 'Type', 'Amount', 'Invoice', 'Coupon', 'Reason'], r.items.map((n) => [n.date, n.schoolId, n.kind, rs(n.amount), n.invoiceId, n.couponCode, n.reason]), [3])); } catch (e) { list.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }
  async function save() {
    if (!acct) { toast('Choose a school first.'); return; }
    try { await call('adminBillingNoteCreate', { schoolId: acct.id, kind: kind.value, amount: Number(amount.value), invoiceId: invoice.value.trim(), date: date.value, reason: reason.value.trim() }); toast('Note saved.'); amount.value = ''; invoice.value = ''; reason.value = ''; await load(); } catch (e) { toast(failText(e)); }
  }
  body.append(picker({ h, onPick: (x) => { acct = x; chosen.textContent = 'School: ' + (x.name || x.id); load(); } }), chosen,
    h('div', { class: 'bl-card' }, field(h, 'Type', kind), field(h, 'Amount (Rs)', amount), field(h, 'Invoice', invoice), field(h, 'Date (blank = today)', date), field(h, 'Reason', reason), h('div', { class: 'bl-row' }, h('button', { class: 'btn gold', type: 'button', onclick: save }, 'Save note'))),
    h('h3', {}, acct ? 'Notes for this school' : 'Latest notes'), list); load();
}

function coupons({ h, body, toast }) {
  const list = h('div', {}); const code = h('input', { type: 'text', maxlength: '20', placeholder: 'Code, for example WELCOME10', 'aria-label': 'Coupon code' });
  const kind = h('select', { 'aria-label': 'Kind' }, h('option', { value: 'percent' }, 'Percent off'), h('option', { value: 'fixed' }, 'Fixed rupees off')); const value = h('input', { type: 'number', min: '1', step: '1', 'aria-label': 'Value' });
  const maxUses = h('input', { type: 'number', min: '0', step: '1', placeholder: '0 = no limit', 'aria-label': 'Maximum uses' }); const expires = h('input', { type: 'date', 'aria-label': 'Expires on' }); const reason = h('textarea', { rows: '2', maxlength: '300', placeholder: 'Why? (at least 10 characters)', 'aria-label': 'Reason' });
  async function load() { list.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { const r = await call('adminCouponList'); list.replaceChildren(table(h, ['Code', 'Discount', 'Used', 'Expires', 'Status', ''], r.items.map((c) => [c.code, c.kind === 'percent' ? c.value + '%' : rs(c.value), c.uses + (c.maxUses ? ' of ' + c.maxUses : ''), c.expiresOn || 'never', c.active ? 'Active' : 'Off',
      h('button', { class: 'btn', type: 'button', onclick: async () => { const why = prompt_(c.active ? 'Why switch it off?' : 'Why switch it on?'); if (!why) return; try { await call('adminCouponSave', { code: c.code, kind: c.kind, value: c.value, maxUses: c.maxUses, expiresOn: c.expiresOn, active: !c.active, reason: why }); await load(); } catch (e) { toast(failText(e)); } } }, c.active ? 'Switch off' : 'Switch on')]))); } catch (e) { list.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }
  const prompt_ = (q) => { const v = window.prompt(q + ' (at least 10 characters)', ''); return v && v.trim().length >= 10 ? v.trim() : (v === null ? '' : (toast('Give a reason of at least 10 characters.'), '')); };
  let acct = null; const chosen = h('div', { class: 'muted' }, 'No school chosen.'); const inv = h('input', { type: 'text', maxlength: '60', placeholder: 'Invoice ID', 'aria-label': 'Invoice ID' }); const applyCode = h('input', { type: 'text', maxlength: '20', placeholder: 'Coupon code', 'aria-label': 'Coupon code to apply' }); const applyWhy = h('input', { type: 'text', maxlength: '300', placeholder: 'Reason (at least 10 characters)', 'aria-label': 'Reason for applying' });
  body.append(h('div', { class: 'bl-card' }, h('b', {}, 'Create or update a coupon'), field(h, 'Code', code), field(h, 'Kind', kind), field(h, 'Value', value), field(h, 'Maximum uses', maxUses), field(h, 'Expires on', expires), field(h, 'Reason', reason),
      h('div', { class: 'bl-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { try { await call('adminCouponSave', { code: code.value, kind: kind.value, value: Number(value.value), maxUses: maxUses.value === '' ? 0 : Number(maxUses.value), expiresOn: expires.value, reason: reason.value.trim() }); toast('Coupon saved.'); await load(); } catch (e) { toast(failText(e)); } } }, 'Save coupon'))),
    h('div', { class: 'bl-card' }, h('b', {}, 'Apply a coupon to an invoice'), h('p', { class: 'muted' }, 'This adds a credit note for the discount. The invoice itself is not changed, and a coupon can be applied once per invoice.'), picker({ h, onPick: (x) => { acct = x; chosen.textContent = 'School: ' + (x.name || x.id); } }), chosen, field(h, 'Invoice', inv), field(h, 'Coupon', applyCode), field(h, 'Reason', applyWhy),
      h('div', { class: 'bl-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { if (!acct) { toast('Choose a school first.'); return; } try { const r = await call('adminCouponApply', { schoolId: acct.id, invoiceId: inv.value.trim(), code: applyCode.value, reason: applyWhy.value.trim() }); toast('Applied: a credit of ' + rs(r.amount) + '.'); await load(); } catch (e) { toast(failText(e)); } } }, 'Apply coupon'))),
    h('h3', {}, 'Coupons'), list); load();
}

function quote({ h, body, toast }) {
  let acct = null; const chosen = h('div', { class: 'muted' }, 'No school chosen.'); const out = h('div', {}); const price = h('input', { type: 'number', min: '0', step: '1', placeholder: 'New monthly price (whole rupees)', 'aria-label': 'New monthly price' }); const date = h('input', { type: 'date', 'aria-label': 'Change date' });
  body.append(h('p', { class: 'muted' }, 'A quote only: nothing is saved. It shows the credit for the unused days of the old price and the charge for the same days at the new price. If you agree, record them as a credit note and a debit note under Credit and debit notes.'),
    picker({ h, onPick: (x) => { acct = x; chosen.textContent = 'School: ' + (x.name || x.id); } }), chosen, field(h, 'New monthly price', price), field(h, 'Change date (blank = today)', date),
    h('div', { class: 'bl-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { if (!acct) { toast('Choose a school first.'); return; } try { const r = await call('adminPlanChangeQuote', { schoolId: acct.id, newMonthly: Number(price.value), changeOn: date.value });
      out.replaceChildren(h('div', { class: 'bl-card' }, h('div', {}, 'From ' + rs(r.oldMonthly) + ' to ' + rs(r.newMonthly) + ' a month, from ' + r.from + ' to ' + r.to + ' (' + r.daysLeft + ' of ' + r.daysInMonth + ' days).'), h('div', {}, 'Credit for unused old price: ' + rs(r.credit)), h('div', {}, 'Charge at the new price: ' + rs(r.charge)), h('b', {}, r.net >= 0 ? 'Extra to charge this month: ' + rs(r.net) : 'Credit due this month: ' + rs(-r.net)))); } catch (e) { toast(failText(e)); } } }, 'Work out the quote')), out);
}

function tax({ h, body, toast }) {
  const gstin = h('input', { type: 'text', maxlength: '15', placeholder: '15-character GSTIN (optional)', 'aria-label': 'GSTIN' }); const legal = h('input', { type: 'text', maxlength: '120', placeholder: 'Legal name', 'aria-label': 'Legal name' });
  const state = h('input', { type: 'text', maxlength: '2', placeholder: 'State code, for example 19', 'aria-label': 'State code' }); const rate = h('input', { type: 'number', min: '0', max: '28', step: '0.5', 'aria-label': 'GST rate' }); const sac = h('input', { type: 'text', maxlength: '8', placeholder: 'SAC code (optional)', 'aria-label': 'SAC code' });
  const incl = h('input', { type: 'checkbox', 'aria-label': 'Prices include GST' }); const reason = h('textarea', { rows: '2', maxlength: '300', placeholder: 'Why? (at least 10 characters)', 'aria-label': 'Reason' });
  (async () => { try { const { tax: t } = await call('adminTaxGet'); if (t) { gstin.value = t.gstin || ''; legal.value = t.legalName || ''; state.value = t.stateCode || ''; rate.value = t.ratePct; sac.value = t.sac || ''; incl.checked = t.inclusive === true; } } catch (e) { toast(failText(e)); } })();
  body.append(h('p', { class: 'muted' }, 'Your GST details. They are used to show the GST split (CGST and SGST inside your state, IGST outside) on statements. Nothing is filed with the government from here.'),
    h('div', { class: 'bl-card' }, field(h, 'GSTIN', gstin), field(h, 'Legal name', legal), field(h, 'State code', state), field(h, 'GST rate (%)', rate), field(h, 'SAC code', sac), h('label', { class: 'bl-row' }, incl, ' Prices already include GST'), field(h, 'Reason', reason),
      h('div', { class: 'bl-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { try { await call('adminTaxSet', { gstin: gstin.value, legalName: legal.value, stateCode: state.value, ratePct: Number(rate.value), sac: sac.value, inclusive: incl.checked, reason: reason.value.trim() }); toast('GST settings saved.'); } catch (e) { toast(failText(e)); } } }, 'Save GST settings'))));
}

function periods({ h, body, toast }) {
  const list = h('div', {}); const month = h('input', { type: 'month', 'aria-label': 'Month' }); const reason = h('textarea', { rows: '2', maxlength: '300', placeholder: 'Why? (at least 10 characters)', 'aria-label': 'Reason' });
  async function load() { list.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { const r = await call('adminPeriodList'); list.replaceChildren(table(h, ['Month', 'Status', 'Collected', 'Receivable at close', 'Closed by'], r.items.map((p) => [p.month, p.closed ? 'Closed' : 'Reopened', p.snapshot ? rs(p.snapshot.collected) : '', p.snapshot ? rs(p.snapshot.receivableAtClose) : '', p.closedBy]), [2, 3])); } catch (e) { list.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }
  const set = async (closed) => { try { const r = await call('adminPeriodSet', { month: month.value, closed, reason: reason.value.trim() }); toast(r.unchanged ? 'Nothing to change.' : closed ? 'Period closed.' : 'Period reopened.'); await load(); } catch (e) { toast(failText(e)); } };
  body.append(h('p', { class: 'muted' }, 'Closing a finished month saves its figures and stops new credit or debit notes being dated inside it. Reopen it first if a correction is needed. Only a month that has ended can be closed. This does not change invoices or payments.'),
    h('div', { class: 'bl-card' }, field(h, 'Month', month), field(h, 'Reason', reason), h('div', { class: 'bl-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => set(true) }, 'Close month'), h('button', { class: 'btn', type: 'button', onclick: () => set(false) }, 'Reopen month'))), h('h3', {}, 'Periods'), list); load();
}
