// Super Admin cost per account (Mark 3, batch B4): an estimate of each tuition and coaching account's share of Firestore reads, writes and deletes, Cloud Functions and sign-in cost.
// Google reports these only for the whole project, so each account is given a share by how much it is used. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const STYLE = '.cs-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.cs-row input,.cs-row select,.cs-row textarea{flex:1;min-width:140px}.cs-wrap{overflow-x:auto}.cs-wrap table{width:100%;border-collapse:collapse}'
  + '.cs-wrap th,.cs-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.cs-num{text-align:right!important;white-space:nowrap}.cs-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const table = (h, head, rows, numCols = []) => h('div', { class: 'cs-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'cs-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'cs-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
const card = (h, title, ...kids) => h('div', { class: 'cs-card' }, h('b', {}, title), ...kids);

export async function viewCostAttribution({ h, show, toast, parts }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminCostAttribution'); const cur = r.currency ? r.currency + ' ' : ''; const money = (v) => cur + (Number(v) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      const notes = [];
      if (!r.haveUsage) notes.push('No Firestore counts yet. ' + (r.usageHint || 'They come from Google monitoring each night.'));
      if (!r.haveCost) notes.push('No cost figures yet. ' + (r.costHint || 'They need the Google billing export to be switched on.'));
      if (r.basis === 'records') notes.push('Nobody has opened the app since activity recording began, so shares use stored record counts for now.');
      if (!r.tcPctSet) notes.push('The share of the project that belongs to tuition and coaching is not set, so 100% is assumed. Figures are the most they could be.');
      const setShare = () => { const v = window.prompt('What percent of ALL Firestore, Functions and sign-in use belongs to tuition and coaching accounts (the rest is schools and the platform)? Whole number 1 to 100.', String(r.tcPct)); if (v === null) return; const why = window.prompt('Reason (at least 5 characters)', ''); if (why === null) return;
        call('adminCostAttributionSet', { tuitionCoachingPct: Number(v), reason: why }).then(() => { toast('Saved.'); load(); }).catch((e) => toast(failText(e))); };
      out.replaceChildren(
        card(h, 'Whole project, last 30 days', h('div', {}, 'Reads ' + num(r.project.reads) + ', writes ' + num(r.project.writes) + ', deletes ' + num(r.project.deletes) + '. Firestore ' + money(r.project.firestoreCost) + ', Cloud Functions ' + money(r.project.functionsCost) + ', sign-in ' + money(r.project.authCost) + ' this month.'),
          h('div', {}, 'Tuition and coaching share assumed: ' + r.tcPct + '%.  ', h('button', { class: 'btn', type: 'button', onclick: setShare }, 'Change')), ...notes.map((t) => h('div', { class: 'muted' }, t)),
          h('div', { class: 'muted' }, 'Every figure below is an estimate. It is not a bill. The real charges are only in Google Cloud Billing.' + (r.truncated ? ' Very large: only part of the records were read.' : ''))),
        card(h, 'Allocated to the ' + r.accounts + ' accounts', h('div', {}, 'Reads ' + num(r.allocated.reads) + ', writes ' + num(r.allocated.writes) + ', deletes ' + num(r.allocated.deletes) + ', cost ' + money(r.allocated.cost) + '. Shares follow ' + (r.basis === 'activity' ? 'app opens in the last 30 days' : 'stored record counts') + '.')),
        card(h, 'Per account (top ' + r.rows.length + ')', table(h, ['Account', 'Kind', 'Share', 'Reads', 'Writes', 'Deletes', 'Firestore', 'Functions', 'Sign-in', 'Total'],
          r.rows.map((x) => [x.name || x.tenantId, x.type, x.sharePct + '%', num(x.reads), num(x.writes), num(x.deletes), money(x.readCost + x.writeCost + x.deleteCost), money(x.functionsCost), money(x.authCost), money(x.totalCost)]), [2, 3, 4, 5, 6, 7, 8, 9])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Cost per account'), h('p', { class: 'muted' }, 'An estimate of how much of the project\'s database, server and sign-in use and cost each tuition and coaching account causes.'), out));
  load();
}
