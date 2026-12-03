// Super Admin site monitoring (Mark 4, batch B8): a check of the public pages every 3 hours (is each page up, how fast), the database read time, and a coarse report of the browsers and devices people use.
// Nothing here is a visitor tracker: the browser report counts signed-in owners and teachers once a day as groups only. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.mo-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.mo-wrap{overflow-x:auto}.mo-wrap table{width:100%;border-collapse:collapse}.mo-wrap th,.mo-wrap td{text-align:left;padding:.4rem .6rem;border-bottom:1px solid var(--line)}.mo-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.mo-big{font-size:1.6rem;font-weight:700}.mo-bad{color:#b3261e;font-weight:700}.mo-warn{color:#8a5a00;font-weight:700}';
const TABS = [['routes', 'Pages and speed'], ['devices', 'Browsers and devices']];
const STATE = { ok: 'Working', slow: 'Slow', failing: 'Failed last check', broken: 'Broken' }; const NAMES = { ie: 'Internet Explorer', under600: 'Under 600 px (phones)', w600: '600 to 1023 px', w1024: '1024 to 1439 px', w1440: '1440 px and wider', macos: 'macOS', ios: 'iOS', chromeos: 'ChromeOS' };
const nice = (n) => NAMES[n] || (n ? n.charAt(0).toUpperCase() + n.slice(1) : n);
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' IST' : 'Never');
const table = (h, head, rows) => h('div', { class: 'mo-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const stat = (h, l, v) => h('div', { class: 'mo-card' }, h('div', { class: 'muted' }, l), h('div', { class: 'mo-big' }, String(v)));
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));

export async function viewSiteMonitor({ h, show, toast, parts }) {
  let tab = parts[1] || 'routes'; if (!TABS.some(([k]) => k === tab)) tab = 'routes'; const body = h('div', {}); const tabs = h('div', { class: 'mo-row' });
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); load(); };
  async function load() {
    body.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const o = await call('adminMonitorOverview'); const s = o.stats;
      if (tab === 'routes') {
        const now = h('button', { class: 'btn gold', type: 'button' }, 'Check now'); now.onclick = async () => { now.disabled = true; try { const r = await call('adminRouteCheckNow'); toast(r.failed ? r.failed + ' of ' + r.checked + ' pages failed.' : 'All ' + r.checked + ' pages answered.'); load(); } catch (e) { toast(failText(e)); now.disabled = false; } };
        body.replaceChildren(
          h('div', { class: 'mo-row' }, stat(h, 'Pages watched', o.watched), stat(h, 'Working over 7 days', s.checks ? s.uptimePct + '%' : 'No checks yet'), stat(h, 'Database read (middle / slowest 1 in 20)', s.db.samples ? s.db.p50 + ' / ' + s.db.p95 + ' ms' : 'No checks yet')),
          h('div', { class: 'muted' }, 'Last check: ' + when(s.lastCheckMs) + '. The pages on ' + o.site + ' are visited every 3 hours. A page counts as slow when 1 visit in 20 takes over ' + (o.slowMs / 1000) + ' seconds. Only the public pages are checked, not the apps behind sign-in.'),
          s.broken.length ? h('div', { class: 'mo-bad' }, 'Needs attention: ' + s.broken.join(', ')) : null, s.slow.length ? h('div', { class: 'mo-warn' }, 'Slow: ' + s.slow.join(', ')) : null, h('div', { class: 'mo-row' }, now),
          h('div', { class: 'mo-card' }, table(h, ['Page', 'State', 'Working', 'Middle time', 'Slowest 1 in 20', 'Last answer'], s.routes.map((r) => [r.path, h('span', { class: r.state === 'ok' ? '' : r.state === 'slow' ? 'mo-warn' : 'mo-bad' }, STATE[r.state] || r.state), r.uptimePct + '% of ' + r.checks, r.p50 + ' ms', r.p95 + ' ms', r.lastStatus ? String(r.lastStatus) + ', ' + r.lastMs + ' ms' : 'No answer']))));
      } else {
        const c = o.compat; const group = (t, rows) => h('div', { class: 'mo-card' }, h('b', {}, t), table(h, ['Group', 'People', 'Share'], rows.map((x) => [nice(x.name), String(x.n), x.pct + '%'])));
        body.replaceChildren(
          h('div', { class: 'mo-row' }, stat(h, 'People counted (30 days)', c.people), stat(h, 'On an out-of-date browser', c.people ? c.old + ' (' + c.oldPct + '%)' : 'No data yet')),
          h('div', { class: 'muted' }, 'A signed-in owner or teacher is counted once a day, as a group only (browser, system, phone or computer, screen size). No names, accounts or browser details are kept. Visitors who are not signed in, and school accounts, are not counted. Out of date means older than about 2021 releases or Internet Explorer.'),
          group('Browsers', c.browser), group('Systems', c.os), group('Device type', c.device), group('Screen width', c.screen));
      }
    } catch (e) { failed(h, body, e, load); }
  }
  const style = h('style', {}); style.textContent = STYLE;
  show(h('div', {}, style, h('h2', {}, 'Site monitoring'), h('div', { class: 'muted' }, 'Are the public pages up and fast, and which browsers and devices do people use.'), tabs, body)); draw();
}
