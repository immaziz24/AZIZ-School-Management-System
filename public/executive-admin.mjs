// Super Admin executive view (Mark 5, batch C1, SA-291 to SA-300): a scorecard against the targets you set, this month against last month, the three kinds of account side by side,
// a trend line, a growth what-if, a saved layout and saved weekly or monthly reports. The suggestions and the question box are fixed rules and keywords, not an AI model.
// All figures come from the server; text from the server is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.ex-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.ex-wrap{overflow-x:auto}.ex-wrap table{width:100%;border-collapse:collapse}.ex-wrap th,.ex-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}'
  + '.ex-num{text-align:right!important;white-space:nowrap}.ex-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.ex-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.6rem}'
  + '.ex-ok{color:#2e9e5b}.ex-near{color:#c98a00}.ex-bad{color:#d14b4b}.ex-form label{display:block;margin:.4rem 0 .15rem}.ex-form input,.ex-form select{max-width:260px}';
const BLOCKS = { scorecard: 'Scorecard', periods: 'This month and last month', products: 'Schools, tuition and coaching', projections: 'Trend', recommendations: 'What to look at' };
const STATUS = { 'on-track': ['On track', 'ex-ok'], near: ['Close', 'ex-near'], behind: ['Behind', 'ex-bad'], 'no-target': ['No target set', ''] };
const rs = (n) => (n === null || n === undefined ? '-' : 'Rs ' + Math.round(Number(n) || 0).toLocaleString('en-IN'));
const pct = (n) => (n === null || n === undefined ? 'new' : (n > 0 ? '+' : '') + n + '%');
const table = (h, head, rows, numCols = []) => h('div', { class: 'ex-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'ex-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'ex-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const card = (h, title, ...kids) => h('div', { class: 'ex-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value) => h('div', { class: 'ex-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, String(value)));

export async function viewExecutive({ h, show, toast }) {
  const body = h('div', {}); let data = null; let answer = ''; let sim = null;
  const reload = async () => { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { data = await call('adminExecutive', {}); draw(); } catch (e) { body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: reload }, 'Try again')); } };
  const save = async (kind, extra, done) => { try { await call('adminExecutiveSet', { kind, ...extra }); toast(done); await reload(); } catch (e) { toast(failText(e)); } };

  const blockScorecard = () => card(h, 'Scorecard', h('div', { class: 'muted' }, 'Each figure against the target you set below. Close means within 10% of the target.'),
    table(h, ['Measure', 'Now', 'Target', 'Status'], data.scorecard.map((s) => { const st = STATUS[s.status]; return [s.label, String(s.value), s.target === null ? '-' : String(s.target), h('span', { class: st[1] }, st[0] + (s.pctOfTarget !== null ? ' (' + s.pctOfTarget + '% of target)' : ''))]; }), [1, 2]));
  const blockPeriods = () => { const p = data.periods; const c = p.changes;
    return card(h, BLOCKS.periods, c ? h('div', { class: 'ex-grid' }, tile(h, 'Collected this month', rs(p.thisMonth.collected) + ' (' + pct(c.collectedPct) + ')'), tile(h, 'Expenses this month', rs(p.thisMonth.expenses) + ' (' + pct(c.expensesPct) + ')'), tile(h, 'New paying schools', p.thisMonth.newSubscriptions + ' (' + (c.newSubscriptions >= 0 ? '+' : '') + c.newSubscriptions + ')')) : '',
      p.threeMonths ? h('div', { class: 'muted' }, 'Last 3 months collected ' + rs(p.threeMonths.recent) + ' against ' + rs(p.threeMonths.before) + ' in the 3 months before (' + pct(p.threeMonths.changePct) + ').') : '',
      table(h, ['Month', 'Collected', 'Expenses', 'Collected minus expenses', 'New paying schools'], p.months.map((m) => [m.month, rs(m.collected), rs(m.expenses), rs(m.net), String(m.newSubscriptions)]), [1, 2, 3, 4])); };
  const blockProducts = () => card(h, BLOCKS.products, h('div', { class: 'muted' }, 'Tuition and coaching accounts are not billed through school invoices yet, so no money is shown for them.'),
    table(h, ['Kind', 'Accounts', 'Paying', 'On a trial', 'Monthly recurring revenue'], data.products.map((x) => [x.kind, String(x.accounts), String(x.paying), String(x.trials), x.mrr === null ? 'not billed here' : rs(x.mrr)]), [1, 2, 3, 4]));
  const blockProjections = () => { const r = data.projections.revenue; const e = data.projections.expenses; const lastMonth = data.periods.months.length ? data.periods.months[data.periods.months.length - 1].month : '';
    const next = (k) => { const [y, m] = lastMonth.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
    return card(h, BLOCKS.projections, r.ok ? h('div', { class: 'muted' }, r.note) : h('div', { class: 'muted' }, r.note),
      r.ok ? table(h, ['Month', 'Money collected (trend)', 'Expenses (trend)'], r.points.map((v, i) => [next(i + 1), rs(v), e.ok ? rs(e.points[i]) : '-']), [1, 2]) : ''); };
  const blockRecs = () => card(h, BLOCKS.recommendations, h('div', { class: 'muted' }, 'These come from fixed rules on your own figures. They are not an AI model.'),
    h('ul', {}, data.recommendations.map((x) => h('li', {}, h('span', { class: x.level === 'act' ? 'ex-bad' : x.level === 'ok' ? 'ex-ok' : 'ex-near' }, x.level === 'act' ? 'Act: ' : x.level === 'ok' ? '' : 'Watch: '), x.text))));
  const FN = { scorecard: blockScorecard, periods: blockPeriods, products: blockProducts, projections: blockProjections, recommendations: blockRecs };

  const input = (id, val, type = 'number') => { const el = h('input', { id, type, value: val === null || val === undefined ? '' : String(val) }); return el; };
  const simCard = () => {
    const k = data.kpis; const f = { mrr: input('ex-s-mrr', k.mrr), payingSchools: input('ex-s-paying', k.payingSchools), newPerMonth: input('ex-s-new', 1), churnPct: input('ex-s-churn', k.churnRatePct), priceChangePct: input('ex-s-price', 0), months: input('ex-s-months', 12) };
    const out = h('div', {});
    const draw2 = () => out.replaceChildren(sim ? h('div', {}, h('div', { class: 'ex-grid' }, tile(h, 'After ' + sim.points.length + ' months', rs(sim.endMrr)), tile(h, 'Change', (sim.change >= 0 ? '+' : '') + rs(sim.change)), tile(h, 'Paying schools', sim.endSchools)), h('div', { class: 'muted' }, sim.note), table(h, ['Month', 'Paying schools', 'Monthly recurring revenue'], sim.points.map((p) => [String(p.month), String(p.schools), rs(p.mrr)]), [0, 1, 2])) : '');
    const run = async () => { try { sim = await call('adminExecutiveSimulate', Object.fromEntries(Object.entries(f).map(([a, el]) => [a, el.value]))); draw2(); } catch (e) { toast(failText(e)); } };
    draw2();
    return card(h, 'Growth what-if', h('div', { class: 'muted' }, 'Change the numbers to see what recurring revenue could look like. It is a what-if, not a forecast.'),
      h('div', { class: 'ex-form' }, h('label', {}, 'Monthly recurring revenue now (Rs)'), f.mrr, h('label', {}, 'Paying schools now'), f.payingSchools, h('label', {}, 'New paying schools each month'), f.newPerMonth, h('label', {}, 'Churn each month (%)'), f.churnPct, h('label', {}, 'Price change (%)'), f.priceChangePct, h('label', {}, 'Months ahead (1 to 36)'), f.months),
      h('div', { class: 'ex-row' }, h('button', { class: 'btn gold', type: 'button', onclick: run }, 'Run what-if')), out);
  };
  const askCard = () => {
    const q = h('input', { type: 'text', placeholder: 'For example: what is my MRR', style: 'min-width:260px' }); const out = h('div', { class: 'muted' }, answer);
    const go = async () => { try { const r = await call('adminExecutiveAsk', { question: q.value }); answer = r.text; out.replaceChildren(answer); } catch (e) { toast(failText(e)); } };
    return card(h, 'Ask a question', h('div', { class: 'muted' }, 'This looks for words such as MRR, churn, overdue or trial and answers with your own figures. It does not understand sentences and is not an AI model.'), h('div', { class: 'ex-row' }, q, h('button', { class: 'btn', type: 'button', onclick: go }, 'Ask')), out);
  };
  const targetsCard = () => {
    const f = {}; const inputs = data.scorecard.map((s) => { f[s.id] = input('ex-t-' + s.id, s.target); return [h('label', {}, s.label), f[s.id]]; });
    return card(h, 'Targets', h('div', { class: 'muted' }, 'Leave a box empty for no target. "Lower is better" measures: churn and money owed.'), h('div', { class: 'ex-form' }, inputs.flat()),
      h('div', { class: 'ex-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save('targets', { targets: Object.fromEntries(Object.entries(f).map(([a, el]) => [a, el.value])) }, 'Targets saved.') }, 'Save targets')));
  };
  const layoutCard = () => {
    const checks = Object.entries(BLOCKS).map(([k, l]) => { const c = h('input', { type: 'checkbox' }); c.checked = data.layout.widgets.includes(k); return [k, c, h('label', {}, c, ' ' + l)]; });
    const freq = h('select', {}, ['off', 'weekly', 'monthly'].map((v) => h('option', { value: v }, v === 'off' ? 'Do not save reports automatically' : v === 'weekly' ? 'Save a report every Monday' : 'Save a report on the 1st of each month'))); freq.value = data.layout.frequency;
    const order = [...data.layout.widgets, ...Object.keys(BLOCKS).filter((k) => !data.layout.widgets.includes(k))];
    return card(h, 'Page layout and saved reports', h('div', { class: 'muted' }, 'Choose which blocks to show. Reports are saved here inside the app; nothing is emailed.'),
      h('div', { class: 'ex-form' }, order.map((k) => { const c = checks.find((x) => x[0] === k); return h('div', {}, c[2]); }), h('label', {}, 'Saved reports'), freq),
      h('div', { class: 'ex-row' }, h('button', { class: 'btn gold', type: 'button', onclick: () => save('layout', { layout: { widgets: order.filter((k) => checks.find((x) => x[0] === k)[1].checked), frequency: freq.value } }, 'Layout saved.') }, 'Save layout'),
        h('button', { class: 'btn', type: 'button', onclick: () => save('reportNow', {}, 'Report saved below.') }, 'Save a report now')),
      table(h, ['Day', 'Kind', 'Collected this month', 'Paying schools', 'Saved by'], data.reports.map((r) => [r.day, r.kind, rs(r.kpis && r.kpis.collectedThisMonth), String((r.kpis && r.kpis.payingSchools) || 0), r.by || '']), [2, 3]));
  };
  function draw() {
    body.replaceChildren(...data.layout.widgets.filter((k) => FN[k]).map((k) => FN[k]()), simCard(), askCard(), targetsCard(), layoutCard(),
      data.truncated ? h('div', { class: 'muted' }, 'There is more data than one page can show, so some figures are cut short.') : '');
  }
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Executive view'), h('p', { class: 'muted' }, 'One page of the figures that matter, worked out from your own records. Nothing here changes a school.'), h('div', { class: 'ex-row' }, h('button', { class: 'btn', type: 'button', onclick: reload }, 'Refresh')), body));
  await reload();
}
