// Super Admin account money and coaching growth (Mark 3, batch B2): class-wise students, fee ageing and collections, salary and expense summaries for one account, and growth of coaching centres.
// Everything here is read-only. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rsPaise = (p) => '\u20b9' + ((Number(p) || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STYLE = '.am-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.am-row input,.am-row select,.am-row textarea{flex:1;min-width:140px}.am-wrap{overflow-x:auto}.am-wrap table{width:100%;border-collapse:collapse}'
  + '.am-wrap th,.am-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.am-num{text-align:right!important;white-space:nowrap}.am-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const TABS = [['account', 'Account money'], ['growth', 'Coaching growth']];
const table = (h, head, rows, numCols = []) => h('div', { class: 'am-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'am-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'am-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
const card = (h, title, ...kids) => h('div', { class: 'am-card' }, h('b', {}, title), ...kids);

export async function viewAccountMoney({ h, show, toast, parts }) {
  let tab = parts[1] || 'account'; if (!TABS.some(([k]) => k === tab)) tab = 'account';
  const body = h('div', {}); const tabs = h('div', { class: 'am-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ account, growth })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Account money and growth'), h('p', { class: 'muted' }, 'Read-only: students per class, fees owed and collected, salaries and expenses for one tuition or coaching account, and how fast coaching centres are joining.'), tabs, body));
  draw();
}

function account({ h, body }) {
  const out = h('div', {}); const id = h('input', { placeholder: 'Account id (ins-...)', maxlength: '40' });
  async function load() {
    const tenantId = id.value.trim(); if (!tenantId) { out.replaceChildren(h('div', { class: 'muted' }, 'Type the account id (it starts with ins-) and press Show. You can copy it from the Institutions list.')); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminAccountMoneyReport', { tenantId }); const f = r.fees; const m = r.money; const ag = f.ageing;
      const salaryMap = new Map(m.rows.map((x) => [x.month, x])); const colMap = new Map(f.collectedByMonth.map((x) => [x.month, x.paise]));
      out.replaceChildren(
        card(h, (r.name || r.tenantId) + '  (' + r.type + ', ' + r.status + ')', h('div', { class: 'muted' }, 'As of ' + r.today + (r.truncated ? '. Very large account: figures are for the first records only.' : ''))),
        card(h, 'Students by class (' + r.activeStudents + ' active)', table(h, ['Class', 'Students', 'Share'], r.classes.map((c) => [c.className, String(c.count), c.pct + '%']), [1, 2])),
        card(h, 'Fees', h('div', {}, 'Still owed: ' + rsPaise(f.outstandingPaise) + ' by ' + f.debtors + ' students. Overdue: ' + rsPaise(f.overduePaise) + ' by ' + f.overdueDebtors + '.'), h('div', {}, 'Collected in the last 30 days: ' + rsPaise(f.collected30Paise) + '. Receipts waiting to be confirmed: ' + f.pendingReceipts + '.'),
          table(h, ['Not due yet', '1-30 days late', '31-60 days late', '61-90 days late', 'Over 90 days late'], [[rsPaise(ag.notDue), rsPaise(ag.d30), rsPaise(ag.d60), rsPaise(ag.d90), rsPaise(ag.d90p)]], [0, 1, 2, 3, 4])),
        card(h, 'Money in and out, last 6 months', table(h, ['Month', 'Fees collected', 'Salaries paid', 'Expenses'], r.months.map((mo) => [mo, rsPaise(colMap.get(mo)), rsPaise((salaryMap.get(mo) || {}).salariesPaise), rsPaise((salaryMap.get(mo) || {}).expensesPaise)]), [1, 2, 3]),
          h('div', {}, 'Total out: ' + rsPaise(m.outPaise) + ' (salaries ' + rsPaise(m.salariesPaise) + ', expenses ' + rsPaise(m.expensesPaise) + ')')),
        card(h, 'Expenses by category', table(h, ['Category', 'Entries', 'Amount'], m.byCategory.map((c) => [c.category, String(c.count), rsPaise(c.paise)]), [1, 2])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  id.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') load(); });
  body.replaceChildren(h('div', { class: 'am-row' }, id, h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show')), out); load();
}

function growth({ h, body }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const g = await call('adminCoachingGrowth');
      out.replaceChildren(card(h, g.total + ' coaching centres', h('div', {}, g.live + ' live, ' + g.suspended + ' suspended or closed. ' + g.activeNow + ' used the app in the last 30 days, ' + g.quiet + ' did not. ' + g.students + ' active students in all.' + (g.undated ? ' ' + g.undated + ' have no join date.' : '') + (g.truncated ? ' (First 2000 only.)' : ''))),
        card(h, 'Joined each month', table(h, ['Month', 'New centres', 'Total centres'], g.rows.map((x) => [x.month, String(x.newCentres), String(x.totalCentres)]), [1, 2])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  body.replaceChildren(out); load();
}
