// Super Admin billing schedule and bank reconciliation (Mark 2, batch B6): when each school's next invoice is made, and matching bank statement lines to invoices.
// Server text is always shown as plain text. Matching a bank line only records a link: it never marks an invoice paid. Payments are still recorded by hand.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN');
const rsPaise = (p) => '₹' + ((Number(p) || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STYLE = '.rc-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.rc-row input,.rc-row select,.rc-row textarea{flex:1;min-width:140px}.rc-wrap{overflow-x:auto}.rc-wrap table{width:100%;border-collapse:collapse}'
  + '.rc-wrap th,.rc-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.rc-num{text-align:right!important;white-space:nowrap}.rc-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const TABS = [['schedule', 'Recurring invoices'], ['bank', 'Bank reconciliation']];
const STATE_LABEL = { misconfigured: 'Needs fixing', overdue: 'Overdue invoice', inactive: 'School not active', 'waiting-payment': 'Waiting for payment', 'invoice-due': 'Invoice made tonight', 'will-renew': 'Renews next night', scheduled: 'Scheduled', off: 'Automatic billing off', none: 'No billing record' };
const table = (h, head, rows, numCols = []) => h('div', { class: 'rc-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'rc-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'rc-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
// The Super Admin does not type a reason: the question itself is recorded as the reason, with who and when kept by the server.
const ask = (toast, q) => 'Super Admin action: ' + String(q).replace(/\?$/, '').slice(0, 180);
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export async function viewReconcile({ h, show, toast, parts }) {
  let tab = parts[1] || 'schedule'; if (!TABS.some(([k]) => k === tab)) tab = 'schedule';
  const title = h('h2', {}); const intro = h('p', { class: 'muted' }); const body = h('div', {}); const tabs = h('div', { class: 'rc-row' });
  const draw = () => { title.textContent = tab === 'bank' ? 'Bank reconciliation' : 'Recurring invoices'; intro.textContent = tab === 'bank' ? 'Match money that reached the bank to the invoices it pays. Matching is a record only. It never marks an invoice paid; record the payment on the school as before.' : 'See when each school is invoiced next, and switch automatic billing on or off for a school.'; tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { location.hash = '#/reconcile/' + k; } }, l))); body.replaceChildren(); ({ schedule, bank })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), title, intro, tabs, body));
  draw();
}

function schedule({ h, body, toast }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminBillingScheduleOverview');
      const counts = Object.keys(r.counts).sort().map((k) => (STATE_LABEL[k] || k) + ': ' + r.counts[k]).join('   ');
      out.replaceChildren(h('div', { class: 'rc-card' }, h('b', {}, 'Today ' + r.today), h('div', {}, counts || 'No schools.'), h('div', { class: 'muted' }, r.lastRun ? 'Last nightly run ' + r.lastRun.day + ': ' + r.lastRun.invoices + ' invoices made, ' + r.lastRun.overdue + ' marked overdue, ' + r.lastRun.renewed + ' renewed, ' + r.lastRun.suspended + ' suspended, ' + r.lastRun.failed + ' failed.' : 'No nightly run recorded for today or yesterday.'), r.truncated ? h('div', { class: 'muted' }, 'Only the first 3,000 schools are shown.') : ''),
        table(h, ['School', 'Plan', 'Monthly', 'Covers', 'Renews', 'Next invoices', 'Where it stands', ''], r.items.map((x) => [x.name || x.id, x.plan, rs(x.monthlyPrice), x.cycleMonths === 12 ? 'Yearly: ' + rs(x.monthlyPrice * 12) : x.cycleMonths === 3 ? 'Quarterly: ' + rs(x.monthlyPrice * 3) : 'Monthly', x.renewsOn || '-', x.next.map((n) => n.invoiceOn).join(', ') || '-', (STATE_LABEL[x.state] || x.state) + ': ' + x.why, h('button', { class: 'btn', type: 'button', onclick: () => change(x) }, x.autoBilling ? 'Change' : 'Switch on')]), [2]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function change(x) {
    let autoBilling = true; if (x.autoBilling) autoBilling = !window.confirm('Keep automatic billing ON for ' + (x.name || x.id) + '? Press Cancel to switch it OFF instead.'); const data = { schoolId: x.id, autoBilling };
    if (autoBilling) { const dt = window.prompt('Renewal date (YYYY-MM-DD). Leave as it is to keep the current date.', x.renewsOn || today()); if (dt === null) return; if (dt.trim()) data.renewsOn = dt.trim(); const g = window.prompt('Grace days before suspension (0 to 60). Leave empty to keep the current value.', String(x.graceDays || 0)); if (g === null) return; if (g.trim() !== '') data.graceDays = Number(g); const cy = window.prompt('Months each invoice covers: 1 (monthly), 3 (quarterly) or 12 (yearly). Leave empty to keep the current one.', String(x.cycleMonths || 1)); if (cy === null) return; if (cy.trim() !== '') data.cycleMonths = Number(cy); }
    const reason = ask(toast, autoBilling ? 'Why change the schedule for ' + (x.name || x.id) + '?' : 'Why switch automatic billing off for ' + (x.name || x.id) + '?'); if (!reason) return; data.reason = reason;
    try { await call('adminBillingScheduleSet', data); toast('Saved.'); load(); } catch (e) { toast(failText(e)); }
  }
  body.replaceChildren(out); load();
}

function bank({ h, body, toast }) {
  let status = 'open'; const out = h('div', {}); const stat = h('div', { class: 'rc-row' });
  const file = h('input', { type: 'file', accept: '.csv,text/csv,text/plain' }); const paste = h('textarea', { rows: '5', placeholder: 'Or paste rows here: date, amount, description, reference (one line each, date as YYYY-MM-DD, money received only)' });
  const parse = (txt) => txt.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const c = l.split(','); return { date: (c[0] || '').trim(), amount: (c[1] || '').trim(), description: (c[2] || '').trim(), reference: c.slice(3).join(',').trim() }; }).filter((r) => /^\d{4}-/.test(r.date));
  async function doImport() {
    let t = paste.value; if (file.files && file.files[0]) t = (t ? t + '\n' : '') + await file.files[0].text(); const rows = parse(t); if (!rows.length) { toast('No usable rows found. Each line needs a date as YYYY-MM-DD first.'); return; } if (rows.length > 500) { toast('Import at most 500 rows at a time.'); return; }
    const reason = ask(toast, 'Why are you importing ' + rows.length + ' bank lines?'); if (!reason) return;
    try { const r = await call('adminBankImport', { rows, reason }); toast('Added ' + r.created + ', already there ' + r.duplicates + ', rejected ' + r.rejectedCount + (r.rejected.length ? '. First problem: row ' + r.rejected[0].row + ', ' + r.rejected[0].error : '')); paste.value = ''; file.value = ''; load(); } catch (e) { toast(failText(e)); }
  }
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminBankList', { status });
      stat.replaceChildren(...[['open', 'Open'], ['matched', 'Matched'], ['ignored', 'Ignored']].map(([k, l]) => h('button', { class: 'btn' + (status === k ? ' gold' : ''), type: 'button', onclick: () => { status = k; load(); } }, l + ' (' + r.summary[k].count + ', ' + rsPaise(r.summary[k].paise) + ')')));
      const head = status === 'open' ? ['Date', 'Amount', 'Description', 'Reference', 'Suggested invoice', ''] : status === 'matched' ? ['Date', 'Amount', 'Description', 'School and invoice', 'Payment recorded?', ''] : ['Date', 'Amount', 'Description', 'Why ignored', '', ''];
      out.replaceChildren(r.truncated ? h('div', { class: 'muted' }, 'Showing the newest 300 lines.') : '', table(h, head, r.items.map((x) => {
        const base = [x.date, rsPaise(x.amountPaise), x.description];
        if (status === 'open') return [...base, x.reference, h('div', {}, ...(x.suggestions.length ? x.suggestions.map((s) => h('div', {}, h('button', { class: 'btn', type: 'button', onclick: () => match(x, s) }, 'Match'), ' ' + s.schoolName + ' ' + s.invoiceId + ' (' + rs(s.owing) + ' owing): ' + s.reasons.join(', '))) : [h('span', { class: 'muted' }, 'No suggestion')])), h('button', { class: 'btn', type: 'button', onclick: () => release(x, true) }, 'Ignore')];
        if (status === 'matched') return [...base, x.schoolId + ' / ' + x.invoiceId, x.paymentRecorded ? 'Yes' : 'Not yet: ' + rs(x.invoiceOwing) + ' still owing', h('button', { class: 'btn', type: 'button', onclick: () => release(x, false) }, 'Undo match')];
        return [...base, x.note, '', h('button', { class: 'btn', type: 'button', onclick: () => release(x, false) }, 'Reopen')];
      }), [1]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function match(x, s) { const reason = ask(toast, 'Why does ' + rsPaise(x.amountPaise) + ' belong to ' + s.schoolName + ' ' + s.invoiceId + '?'); if (!reason) return; try { await call('adminBankMatch', { lineId: x.id, schoolId: s.schoolId, invoiceId: s.invoiceId, reason }); toast('Matched. Now record the payment on the school if you have not.'); load(); } catch (e) { toast(failText(e)); } }
  async function release(x, ignore) { const reason = ask(toast, ignore ? 'Why ignore this line?' : 'Why put this line back to open?'); if (!reason) return; try { await call('adminBankRelease', { lineId: x.id, ignore, reason }); toast('Done.'); load(); } catch (e) { toast(failText(e)); } }
  body.replaceChildren(h('div', { class: 'rc-card' }, h('h3', {}, 'Import bank statement lines'), h('p', { class: 'muted' }, 'Money received only. Importing the same lines again adds nothing twice.'), h('div', { class: 'rc-row' }, file), paste, h('div', { class: 'rc-row' }, h('button', { class: 'btn gold', type: 'button', onclick: doImport }, 'Import'))), stat, out);
  load();
}
