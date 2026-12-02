// Super Admin user activity (Mark 3, batch B3): daily, weekly and monthly active users, people online now, sessions and last activity by role.
// Read-only. Figures are estimates built from app opens since recording began. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.ac-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.ac-row input,.ac-row select,.ac-row textarea{flex:1;min-width:140px}.ac-wrap{overflow-x:auto}.ac-wrap table{width:100%;border-collapse:collapse}'
  + '.ac-wrap th,.ac-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.ac-num{text-align:right!important;white-space:nowrap}.ac-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const table = (h, head, rows, numCols = []) => h('div', { class: 'ac-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'ac-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'ac-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
const card = (h, title, ...kids) => h('div', { class: 'ac-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value, note) => h('div', { class: 'ac-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.6rem;font-weight:700' }, String(value)), note ? h('div', { class: 'muted' }, note) : '');
const ago = (ms, now) => { if (!ms) return 'Never'; const m = Math.max(0, Math.round((now - ms) / 60000)); if (m < 60) return m + ' min ago'; if (m < 2880) return Math.round(m / 60) + ' hours ago'; return Math.round(m / 1440) + ' days ago'; };

export async function viewActivity({ h, show, toast, parts }) {
  const id = h('input', { placeholder: 'One account only (ins-...)? Leave empty for all', maxlength: '40' }); const out = h('div', {});
  async function load() {
    const tenantId = id.value.trim(); out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminActivityReport', tenantId ? { tenantId } : {});
      const peak = Math.max(1, ...r.daily.map((d) => d.activeUsers));
      out.replaceChildren(
        h('div', { class: 'ac-grid' }, tile(h, 'Active today', r.dau, 'people who opened the app today'), tile(h, 'Active this week', r.wau, 'last 7 days'), tile(h, 'Active this month', r.mau, 'last 30 days'), tile(h, 'Online now (estimate)', r.activeNow, 'opened the app in the last 30 minutes'), tile(h, 'Sessions today (estimate)', r.sessionsToday, r.sessionsPerUserToday + ' per active person')),
        card(h, 'Stickiness ' + r.stickinessPct + '%', h('div', { class: 'muted' }, 'Active today divided by active this month. ' + r.centresToday + ' accounts active today, ' + r.centresWeek + ' this week, ' + r.centresMonth + ' this month.' + (r.firstDay ? ' Recording began on ' + r.firstDay + ' at the earliest in this window.' : ' Nothing has been recorded yet: people appear here after they next open the app.') + (r.truncated ? ' Very busy: only the first 20000 records were read.' : ''))),
        card(h, 'Last activity by role', table(h, ['Role', 'Today', 'This week', 'This month', 'Last seen'], r.byRole.map((x) => [x.role, String(x.today), String(x.week), String(x.month), ago(x.lastMs, r.now)]), [1, 2, 3])),
        card(h, 'By kind of account', table(h, ['Kind', 'Today', 'This week', 'This month'], r.byType.map((x) => [x.type, String(x.today), String(x.week), String(x.month)]), [1, 2, 3])),
        card(h, 'Last 30 days', table(h, ['Day', 'Active people', '', 'Sessions', 'Accounts'], r.daily.slice().reverse().map((d) => [d.day, String(d.activeUsers), '\u2588'.repeat(Math.round((d.activeUsers / peak) * 20)), String(d.sessions), String(d.centres)]), [1, 3, 4])));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  id.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') load(); });
  show(h('div', {}, h('style', {}, STYLE + '.ac-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.6rem}'), h('h2', {}, 'User activity'), h('p', { class: 'muted' }, 'Read-only. Counts people who opened the tuition or coaching app, once each. These are estimates from app opens, not a stopwatch, and they start from the day recording began.'),
    h('div', { class: 'ac-row' }, id, h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show')), out));
  load();
}
