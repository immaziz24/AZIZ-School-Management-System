// Super Admin product usage (Mark 4, batch B5): which sections of the tuition and coaching apps are opened most and least, how much of each kind of account and each plan uses them, and how that changes week by week.
// Read-only. It counts section opens only, never people, students or fees. Counting started when the update went live, so early numbers are small. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.us-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.us-wrap{overflow-x:auto}.us-wrap table{width:100%;border-collapse:collapse}.us-wrap th,.us-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.us-num{text-align:right!important;white-space:nowrap}.us-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.us-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.6rem}.us-up{color:#1b6b3a}.us-down{color:#b3261e}';
const TABS = [['overview', 'Most and least used'], ['adoption', 'Adoption'], ['trends', 'Trends']];
const KIND = { tuition: 'Tuition', coaching: 'Coaching centre' };
const table = (h, head, rows, numCols = []) => h('div', { class: 'us-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'us-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'us-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const card = (h, title, ...kids) => h('div', { class: 'us-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value, note) => h('div', { class: 'us-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.6rem;font-weight:700' }, String(value)), note ? h('div', { class: 'muted' }, note) : '');
const change = (h, x) => (x.changePct === null ? h('span', { class: 'muted' }, 'new') : h('span', { class: x.changePct >= 0 ? 'us-up' : 'us-down' }, (x.changePct > 0 ? '+' : '') + x.changePct + '%'));
const bar = (n, max) => '█'.repeat(Math.round((n / Math.max(1, max)) * 20));
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));

export async function viewUsageAnalytics({ h, show, toast, parts }) {
  let tab = parts[1] || 'overview'; if (!TABS.some(([k]) => k === tab)) tab = 'overview';
  const body = h('div', {}); const tabs = h('div', { class: 'us-row' }); let data = null;
  const pct = (x) => x.pct + '% (' + x.accounts + ')';
  const drawBody = () => {
    const r = data; if (!r) return;
    if (tab === 'overview') {
      const peak = Math.max(1, ...r.most.map((x) => x.opens));
      body.replaceChildren(
        h('div', { class: 'us-grid' }, tile(h, 'Accounts', r.accounts, 'tuition and coaching accounts'), tile(h, 'Using the app', r.accountsUsing, 'opened a section in the last 30 days'), tile(h, 'Section opens', r.opens, 'last 30 days')),
        card(h, 'Most used sections (last 30 days)', table(h, ['Section', 'Opens', '', 'Accounts using it', 'Change vs the 30 days before'], r.most.map((x) => [x.feature, String(x.opens), bar(x.opens, peak), String(x.accounts), change(h, x)]), [1, 3])),
        card(h, 'Least used sections (last 30 days)', h('div', { class: 'muted' }, 'The dashboard is left out because everyone sees it. A section with 0 opens may be unknown to users or not needed.'), table(h, ['Section', 'Opens', 'Accounts using it', 'Change vs the 30 days before'], r.least.map((x) => [x.feature, String(x.opens), String(x.accounts), change(h, x)]), [1, 2])),
        r.truncated ? h('div', { class: 'muted' }, 'There is more data than one page can show, so these figures are cut short.') : '', r.firstDay ? h('div', { class: 'muted' }, 'Counting started on ' + r.firstDay + '.') : h('div', { class: 'muted' }, 'No section opens recorded yet. Counting starts once the updated app is live.'));
    } else if (tab === 'adoption') {
      body.replaceChildren(
        ...r.byType.map((t) => card(h, (KIND[t.type] || t.type) + ' (' + t.accounts + ' accounts)', h('div', { class: 'muted' }, 'Share of these accounts that opened each section in the last 30 days.'), table(h, ['Section', 'Share (accounts)'], t.features.map((x) => [x.feature, pct(x)]), [1]))),
        ...r.byPlan.map((p) => card(h, 'Plan: ' + (p.planId === 'none' ? 'no plan set' : p.planId) + ' (' + p.accounts + ' accounts)', table(h, ['Section', 'Share (accounts)'], p.features.filter((x) => x.accounts > 0).map((x) => [x.feature, pct(x)]), [1]))));
    } else {
      const peak = Math.max(1, ...r.weeks.map((w) => w.opens));
      body.replaceChildren(
        card(h, 'Week by week (oldest first)', table(h, ['Week starting', 'Section opens', '', 'Accounts using', 'Share of all accounts'], r.weeks.map((w) => [w.from, String(w.opens), bar(w.opens, peak), String(w.accounts), w.adoptionPct + '%']), [1, 3, 4])),
        card(h, 'Rising and falling sections', h('div', { class: 'muted' }, 'Last 30 days compared with the 30 days before. "new" means the section had no opens before.'), table(h, ['Section', 'Last 30 days', 'Before', 'Change'], r.features.filter((x) => x.opens > 0 || x.before > 0).sort((a, b) => (b.changePct === null ? 1e9 : b.changePct) - (a.changePct === null ? 1e9 : a.changePct) || a.feature.localeCompare(b.feature)).map((x) => [x.feature, String(x.opens), String(x.before), change(h, x)]), [1, 2])));
    }
  };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); drawBody(); };
  async function load() {
    body.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try { data = await call('adminUsageAnalytics', {}); draw(); } catch (e) { failed(h, body, e, load); }
  }
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Product usage'), h('p', { class: 'muted' }, 'Which sections of the tuition and coaching apps people open. Only section opens are counted: no names, students or fees. School accounts are not included yet.'), tabs, body,
    h('div', { class: 'us-row' }, h('button', { class: 'btn', type: 'button', onclick: load }, 'Refresh'))));
  await load();
}
