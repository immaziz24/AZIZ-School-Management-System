// Super Admin user behaviour screen (Mark 5, batch C4, SA-196 to SA-200): devices and browsers, time active, how often people come back, retention by week of first use,
// and accounts that went quiet or returned. People are counted, never named. Time active is an estimate from the moments people open the app or one of its sections.
// All figures come from the server; text from the server is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.ub-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.ub-wrap{overflow-x:auto}.ub-wrap table{width:100%;border-collapse:collapse}.ub-wrap th,.ub-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line)}'
  + '.ub-num{text-align:right!important;white-space:nowrap}.ub-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.ub-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.6rem}';
const pc = (n) => (n === null || n === undefined ? '-' : n + '%');
const mins = (n) => (n === null || n === undefined ? '-' : n + ' min');
const pts = (n) => (n === null || n === undefined ? '-' : (n > 0 ? '+' : '') + n + ' pts');
const table = (h, head, rows, numCols = []) => h('div', { class: 'ub-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t, i) => h('th', { class: numCols.includes(i) ? 'ub-num' : '' }, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: numCols.includes(i) ? 'ub-num' : '' }, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here yet.'))])));
const card = (h, title, ...kids) => h('div', { class: 'ub-card' }, h('b', {}, title), ...kids);
const tile = (h, label, value) => h('div', { class: 'ub-card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.5rem;font-weight:700' }, String(value)));

export async function viewBehaviour({ h, show, toast }) {
  const body = h('div', {}); let data = null;
  const reload = async () => { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { data = await call('adminUserBehaviour', {}); draw(); } catch (e) { body.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: reload }, 'Try again')); } };
  const rank = (h2, list) => table(h2, ['Name', 'Share', 'Change since the 30 days before'], list.map((x) => [x.name, pc(x.pct), pts(x.changePoints)]), [1, 2]);

  const deviceCard = () => { const d = data.devices;
    return card(h, 'Device and browser (last 30 days)', h('div', { class: 'muted' }, 'Counts people who opened the tuition or coaching app, once per person per day. ' + d.people + ' in the last 30 days, ' + d.previousPeople + ' in the 30 days before. ' + (d.oldBrowserPct === null ? '' : pc(d.oldBrowserPct) + ' used an old browser.')),
      h('b', {}, 'Device'), rank(h, d.device), h('b', {}, 'Browser'), rank(h, d.browser), h('b', {}, 'System'), rank(h, d.os), h('b', {}, 'Screen width'), rank(h, d.screen),
      h('b', {}, 'Device mix, week by week'), table(h, ['Week starting', 'People', 'Phone', 'Tablet', 'Computer'], d.weeks.map((w) => [w.from, String(w.people), pc(w.mobilePct), pc(w.tabletPct), pc(w.desktopPct)]), [1, 2, 3, 4])); };
  const durationCard = () => { const d = data.duration;
    return card(h, 'Time active', h('div', { class: 'muted' }, 'An estimate, not a stopwatch. Time between two opens of the app or a section counts as active only when the gap is under 30 minutes. Days with a single open, and days recorded before this was kept, are left out. Figures fill in over the days after this was switched on.'),
      h('div', { class: 'ub-grid' }, tile(h, 'Average per person per day', mins(d.avgMinutes)), tile(h, 'Typical (median)', mins(d.medianMinutes)), tile(h, 'Visits per person per day', d.sessionsPerDay === null ? '-' : d.sessionsPerDay), tile(h, 'Days measured', d.measuredDays + ' of ' + d.userDays)),
      table(h, ['Time active in a day', 'Days', 'Share'], d.buckets.map((b) => [b.label, String(b.days), pc(b.pct)]), [1, 2]), table(h, ['Role', 'Days measured', 'Average'], d.byRole.map((r) => [r.role, String(r.days), mins(r.avgMinutes)]), [1, 2])); };
  const freqCard = () => { const f = data.frequency;
    return card(h, 'Login frequency (last 30 days)', h('div', { class: 'ub-grid' }, tile(h, 'People who opened the app', f.users), tile(h, 'Average days opened', f.avgDays === null ? '-' : f.avgDays)),
      table(h, ['Days opened out of 30', 'People', 'Share'], f.buckets.map((b) => [b.label, String(b.users), pc(b.pct)]), [1, 2]), table(h, ['Role', 'People', 'Average days opened'], f.byRole.map((r) => [r.role, String(r.users), String(r.avgDays)]), [1, 2])); };
  const cohortCard = () => { const c = data.cohorts;
    return card(h, 'Retention by week of first use', h('div', { class: 'muted' }, 'Each row is the people who first opened the app in that week (Monday start). The columns show what share opened it again in each later week. Records start on ' + (data.firstDay || 'the day recording began') + ' and are kept ' + data.keepDays + ' days, so early rows are small and later columns fill in as time passes.' + (c.olderUsers ? ' ' + c.olderUsers + ' people were already using the app before the oldest record kept and cannot be placed in a week.' : '')),
      table(h, ['Week starting', 'People', 'Week 0', 'Week 1', 'Week 2', 'Week 3', 'Week 4', 'Week 5', 'Week 6', 'Week 7'], c.cohorts.map((x) => [x.weekStart, String(x.size), ...x.retained.map(pc)]), [1, 2, 3, 4, 5, 6, 7, 8, 9])); };
  const reCard = () => { const r = data.reactivation; const s = r.segments;
    return card(h, 'Reactivation', h('div', { class: 'muted' }, 'Counted from the activity records. Someone returning after 14 days or more away is reactivated. Accounts are grouped by how long since anyone there opened the app.'),
      h('div', { class: 'ub-grid' }, tile(h, 'People who came back (last 30 days)', r.reactivatedUsers), tile(h, 'Accounts that came back', r.reactivatedAccounts), tile(h, 'Active (within 7 days)', s.active), tile(h, 'Cooling (8 to 13 days)', s.cooling), tile(h, 'At risk (14 to 29 days)', s.atRisk), tile(h, 'Dormant (30 days or more)', s.dormant)),
      h('b', {}, 'Accounts gone quiet, most recent first'), table(h, ['Account', 'Kind', 'Last opened', 'Days quiet', 'People seen'], r.quiet.map((q) => [q.name, q.type, q.lastDay, String(q.daysQuiet), String(q.people)]), [3, 4])); };
  const draw = () => body.replaceChildren(...(data.truncated ? [h('div', { class: 'muted' }, 'There are more records than one page can use, so some figures are cut short.')] : []), deviceCard(), durationCard(), freqCard(), cohortCard(), reCard());

  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'User behaviour'), h('div', { class: 'muted' }, 'How people use the tuition and coaching apps over time. People are counted, never named.'), h('div', { class: 'ub-row' }, h('button', { class: 'btn', type: 'button', onclick: reload }, 'Refresh')), body));
  await reload();
}
