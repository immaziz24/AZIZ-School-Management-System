// Super Admin business expenses and profit and loss (Mark 2, batch B3): the AZIZ expense ledger, recurring costs and a cash-basis profit and loss report.
// Server text is always shown as plain text. An expense is never edited: a wrong one is voided with a reason and entered again.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (n) => (Number(n) < 0 ? '-₹' : '₹') + Math.abs(Number(n) || 0).toLocaleString('en-IN');
const pct = (n) => (n === null || n === undefined ? 'n/a' : n + '%');
const STYLE = '.ex-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.ex-row input,.ex-row select{flex:1;min-width:140px}.ex-wrap{overflow-x:auto}.ex-wrap table{width:100%;border-collapse:collapse}'
  + '.ex-wrap th,.ex-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.ex-num{text-align:right!important;white-space:nowrap}.ex-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.ex-void{opacity:.55;text-decoration:line-through}'
  + '@media print{nav.side,.ex-row,.ex-noprint,header{display:none!important}}';
const TABS = [['ledger', 'Expense ledger'], ['recurring', 'Recurring costs'], ['pl', 'Profit and loss']];
const PRODUCTS = [['', 'Shared (no product)'], ['schools', 'Schools'], ['tuition', 'Tuition teachers'], ['coaching', 'Coaching centres']];
const table = (h, head, rows, numCols = []) => h('div', { class: 'ex-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'ex-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', { class: r.cls || '' }, (r.cells || r).map((c, i) => h('td', { class: numCols.includes(i) ? 'ex-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const field = (h, label, el) => h('label', { class: 'ex-row' }, h('span', { style: 'min-width:140px' }, label), el);
const thisMonth = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 7);
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const options = (h, list, value) => list.map(([k, l]) => h('option', { value: k, ...(k === value ? { selected: 'selected' } : {}) }, l));
const ask = (toast, q) => 'Super Admin action: ' + String(q).replace(/\?$/, '').slice(0, 180);

export async function viewExpenses({ h, show, toast, parts }) {
  let tab = parts[1] || 'ledger'; if (!TABS.some(([k]) => k === tab)) tab = 'ledger';
  const body = h('div', {}); const tabs = h('div', { class: 'ex-row ex-noprint' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); body.replaceChildren(); ({ ledger, recurring, pl })[tab]({ h, body, toast }); };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Business expenses'), h('p', { class: 'muted ex-noprint' }, 'What it costs to run AZIZ, and what is left after costs. Figures are in whole rupees on a cash basis. An entry is never edited: void it with a reason and enter it again.'), tabs, body));
  draw();
}

function ledger({ h, body, toast }) {
  const month = h('input', { type: 'month', value: thisMonth(), 'aria-label': 'Month' }); const cat = h('select', { 'aria-label': 'Category' }); const out = h('div', {}); let cats = [];
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminExpenseList', { month: month.value, category: cat.value }); cats = r.categories;
      if (cat.options.length <= 1) cat.replaceChildren(...options(h, [['', 'All categories'], ...cats.map((c) => [c.key, c.label])], ''));
      out.replaceChildren(h('div', { class: 'ex-card' }, h('b', {}, rs(r.total)), ' across ', String(r.count), ' entries in ', month.value),
        table(h, ['Date', 'Category', 'Paid to', 'Product', 'Note', 'Amount', ''], r.items.map((x) => ({ cls: x.voided ? 'ex-void' : '', cells: [x.date, (cats.find((c) => c.key === x.category) || {}).label || x.category, x.vendor, x.product || 'shared', x.recurringId ? 'Recurring' : x.note + (x.ratePct ? ' (' + x.ratePct + '% of ' + rs(x.basis) + ')' : ''), rs(x.amount),
          x.voided ? 'Voided: ' + x.voidReason : h('button', { class: 'btn', type: 'button', onclick: () => voidOne(x) }, 'Void')] })), [5]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function voidOne(x) { if (!window.confirm('Void this expense of ' + rs(x.amount) + ' paid to ' + x.vendor + '? It stays in the history but is no longer counted.')) return; const reason = ask(toast, 'Why void ' + rs(x.amount) + ' paid to ' + x.vendor + '?'); if (!reason) return; try { await call('adminExpenseVoid', { id: x.id, reason }); toast('Voided.'); load(); } catch (e) { toast(failText(e)); } }
  const f = { date: h('input', { type: 'date', value: today(), max: today() }), category: h('select', {}), vendor: h('input', { maxlength: '80', placeholder: 'Who was paid' }), amount: h('input', { type: 'number', min: '1', step: '1', placeholder: 'Whole rupees' }),
    product: h('select', {}, ...options(h, PRODUCTS, '')), note: h('input', { maxlength: '200', placeholder: 'Optional note' }), basis: h('input', { type: 'number', min: '1', step: '1', placeholder: 'Sales amount (commission only)' }), rate: h('input', { type: 'number', min: '0.1', max: '100', step: '0.1', placeholder: 'Rate % (commission only)' }), school: h('input', { maxlength: '40', placeholder: 'School id (commission only)' }) };
  f.category.replaceChildren(...options(h, [['hosting', 'Hosting'], ['domain', 'Domain names'], ['firebase', 'Firebase and cloud'], ['payroll', 'Employee salaries'], ['contractor', 'Contractors'], ['marketing', 'Marketing'], ['commission', 'Sales commissions'], ['tools', 'Software and tools'], ['legal', 'Legal and accounting'], ['other', 'Other']], 'hosting'));
  const save = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    const amount = Number(f.amount.value); const data = { date: f.date.value, category: f.category.value, vendor: f.vendor.value, amount, product: f.product.value, note: f.note.value };
    if (f.category.value === 'commission' && f.rate.value) { data.ratePct = Number(f.rate.value); data.basis = Number(f.basis.value); data.schoolId = f.school.value; }
    const reason = ask(toast, 'Why are you adding this expense?'); if (!reason) return; data.reason = reason; save.disabled = true;
    try { await call('adminExpenseSave', data); toast('Saved.'); f.amount.value = ''; f.vendor.value = ''; f.note.value = ''; month.value = data.date.slice(0, 7); load(); } catch (e) { toast(failText(e)); } finally { save.disabled = false; } } }, 'Add expense');
  month.addEventListener('change', load); cat.addEventListener('change', load);
  body.replaceChildren(h('div', { class: 'ex-card ex-noprint' }, h('h3', {}, 'Add an expense'), field(h, 'Date', f.date), field(h, 'Category', f.category), field(h, 'Paid to', f.vendor), field(h, 'Amount (₹)', f.amount), field(h, 'Product', f.product), field(h, 'Note', f.note),
    h('p', { class: 'muted' }, 'For a sales commission you can give the rate and the sales amount; the amount must then equal the rate times the sales.'), field(h, 'Sales amount', f.basis), field(h, 'Rate %', f.rate), field(h, 'School', f.school), save),
    h('div', { class: 'ex-row ex-noprint' }, month, cat), out);
  load();
}

function recurring({ h, body, toast }) {
  const out = h('div', {});
  const f = { category: h('select', {}), vendor: h('input', { maxlength: '80', placeholder: 'Who is paid' }), amount: h('input', { type: 'number', min: '1', step: '1' }), day: h('input', { type: 'number', min: '1', max: '28', step: '1', value: '1' }),
    start: h('input', { type: 'month', value: thisMonth() }), end: h('input', { type: 'month' }), product: h('select', {}, ...options(h, PRODUCTS, '')) };
  f.category.replaceChildren(...options(h, [['hosting', 'Hosting'], ['domain', 'Domain names'], ['firebase', 'Firebase and cloud'], ['payroll', 'Employee salaries'], ['contractor', 'Contractors'], ['marketing', 'Marketing'], ['commission', 'Sales commissions'], ['tools', 'Software and tools'], ['legal', 'Legal and accounting'], ['other', 'Other']], 'hosting'));
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminRecurringList', {});
      out.replaceChildren(table(h, ['Category', 'Paid to', 'Amount', 'Day', 'From', 'Until', 'Status', ''], r.items.map((x) => [x.category, x.vendor, rs(x.amount), String(x.dayOfMonth), x.startMonth, x.endMonth || 'no end', x.active ? 'Active' : 'Off',
        h('button', { class: 'btn', type: 'button', onclick: () => toggle(x) }, x.active ? 'Switch off' : 'Switch on')]), [2]));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  async function toggle(x) { const reason = ask(toast, (x.active ? 'Why switch off ' : 'Why switch on ') + x.vendor + '?'); if (!reason) return;
    try { await call('adminRecurringSave', { id: x.id, reason, category: x.category, vendor: x.vendor, amount: x.amount, dayOfMonth: x.dayOfMonth, startMonth: x.startMonth, endMonth: x.endMonth || '', product: x.product || '', active: !x.active }); toast('Saved.'); load(); } catch (e) { toast(failText(e)); } }
  const add = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    const reason = ask(toast, 'Why add this recurring cost?'); if (!reason) return; add.disabled = true;
    try { await call('adminRecurringSave', { reason, category: f.category.value, vendor: f.vendor.value, amount: Number(f.amount.value), dayOfMonth: Number(f.day.value), startMonth: f.start.value, endMonth: f.end.value, product: f.product.value }); toast('Saved.'); f.vendor.value = ''; f.amount.value = ''; load(); } catch (e) { toast(failText(e)); } finally { add.disabled = false; } } }, 'Add recurring cost');
  const runMonth = h('input', { type: 'month', value: thisMonth(), 'aria-label': 'Month to run' });
  const run = h('button', { class: 'btn', type: 'button', onclick: async () => { const reason = ask(toast, 'Why run the recurring costs now?'); if (!reason) return;
    try { const r = await call('adminRecurringRun', { month: runMonth.value, reason }); toast(r.created + ' created, ' + r.existing + ' already there.'); } catch (e) { toast(failText(e)); } } }, 'Make this month\'s entries now');
  body.replaceChildren(h('p', { class: 'muted' }, 'Entries are made automatically each night when their day arrives. Running a month twice never doubles an entry.'),
    h('div', { class: 'ex-card ex-noprint' }, h('h3', {}, 'Add a recurring cost'), field(h, 'Category', f.category), field(h, 'Paid to', f.vendor), field(h, 'Amount (₹)', f.amount), field(h, 'Day of month (1-28)', f.day), field(h, 'First month', f.start), field(h, 'Last month (optional)', f.end), field(h, 'Product', f.product), add),
    h('div', { class: 'ex-row ex-noprint' }, runMonth, run), out);
  load();
}

function pl({ h, body, toast }) {
  const to = h('input', { type: 'month', value: thisMonth(), 'aria-label': 'To' }); const from = h('input', { type: 'month', value: thisMonth().slice(0, 4) + '-01', 'aria-label': 'From' }); const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminProfitLoss', { from: from.value, to: to.value }); const t = r.totals;
      out.replaceChildren(
        h('div', { class: 'ex-card' }, h('div', {}, 'Revenue ', h('b', {}, rs(t.revenue)), '  |  Direct costs ', h('b', {}, rs(t.direct)), '  |  Gross profit ', h('b', {}, rs(t.gross)), ' (', pct(t.grossMarginPct), ')'),
          h('div', {}, 'Operating costs ', h('b', {}, rs(t.operating)), '  |  Net profit ', h('b', {}, rs(t.net)), ' (', pct(t.operatingMarginPct), ')')),
        (r.truncated || r.incompleteSchools) ? h('div', { class: 'ex-card' }, 'Some data could not be read, so these figures may be low. Try again.') : '',
        h('h3', {}, 'By month'), table(h, ['Month', 'Revenue', 'Direct costs', 'Gross profit', 'Operating costs', 'Net profit'], r.months.map((m) => [m.month, rs(m.revenue), rs(m.direct), rs(m.gross), rs(m.operating), rs(m.net)]), [1, 2, 3, 4, 5]),
        h('h3', {}, 'By cost category'), table(h, ['Category', 'Type', 'Amount'], r.categories.filter((c) => c.amount > 0).map((c) => [c.label, c.group === 'direct' ? 'Direct' : 'Operating', rs(c.amount)]), [2]),
        h('h3', {}, 'By product'), table(h, ['Product', 'Revenue', 'Costs tagged to it', 'Profit'], r.products.map((p) => [p.label, rs(p.revenue), rs(p.expenses), rs(p.profit)]), [1, 2, 3]), h('p', { class: 'muted' }, 'Shared costs not tagged to a product: ' + rs(r.sharedExpenses) + '. They are not split between products.'),
        h('h3', {}, 'Revenue by plan'), table(h, ['Plan', 'Revenue'], r.plans.map((p) => [p.plan, rs(p.revenue)]), [1]), h('p', { class: 'muted' }, r.basis), h('button', { class: 'btn ex-noprint', type: 'button', onclick: () => window.print() }, 'Print'));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  from.addEventListener('change', load); to.addEventListener('change', load);
  body.replaceChildren(h('div', { class: 'ex-row ex-noprint' }, h('span', {}, 'From'), from, h('span', {}, 'to'), to), out); load();
}
