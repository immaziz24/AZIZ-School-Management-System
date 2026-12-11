// Super Admin: Access control (Phase 08). Shows the entitlement mode, what it would block, alerts, and runs the quota check. Plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const NAMES = { off: 'Off (no check)', shadow: 'Watch only (counts, blocks nothing)', enforce: 'Enforce (blocks)' };
export async function viewAccess({ h, show, toast }) {
  const out = h('div', {}); show(h('h2', {}, 'Access control'), out);
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => (x && x.nodeType ? h('td', {}, x) : h('td', {}, String(x)))))))));
  const wrap = async (fn, ok) => { try { await fn(); if (ok) toast(ok); await draw(); } catch (e) { toast(failText(e)); } };
  async function draw() {
    const [rep, al] = await Promise.all([call('adminEntitlementReport'), call('adminEntitlementAlerts')]);
    const setMode = (m) => wrap(async () => { if (m === 'enforce' && !confirm('Turn ON blocking? Anyone the check refuses will be stopped. Only do this after the watch-only counts look clean.')) return; await call('adminEntitlementMode', { mode: m }); }, 'Mode saved.');
    const days = rep.days.map((d) => [d.day, d.total || 0, d['code_not-a-member'] || 0, Object.keys(d).filter((k) => /^code_state-/.test(k)).reduce((t, k) => t + d[k], 0), (d['code_not-in-plan'] || 0) + (d['code_feature-off'] || 0), d['code_quota'] || 0, d['mode_shadow'] || 0, d['mode_enforce'] || 0]);
    const rows = al.items.map((a) => [a.kind, a.schoolId, a.detail, String(a.count || 1), a.at ? new Date(a.at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST' : '', h('button', { class: 'btn', type: 'button', onclick: () => wrap(async () => { await call('adminEntitlementAlertClose', { id: a.id }); }, 'Closed.') }, 'Close')]);
    out.replaceChildren(
      h('p', {}, 'Current mode: ' + (NAMES[rep.mode] || rep.mode)),
      h('div', { class: 'row' }, ['shadow', 'enforce', 'off'].map((m) => h('button', { class: m === 'enforce' ? 'btn gold' : 'btn', type: 'button', onclick: () => setMode(m) }, NAMES[m]))),
      h('h3', {}, 'What the check refused or would refuse (last 14 days)'),
      table(['Day', 'Total', 'Not a member', 'Read-only school', 'Not in plan / switched off', 'Over limit', 'Watch-only', 'Blocked'], days),
      h('h3', {}, 'Open alerts'), al.items.length ? table(['Alert', 'School', 'Detail', 'Times', 'Last seen', ''], rows) : h('p', {}, 'No open alerts.'),
      h('h3', {}, 'Quota check'), h('p', {}, 'Compares student and staff counters with the real records, fixes the counters and raises an alert if a school is over its limit. Runs every night at 3:30 AM IST. Nothing is deleted or blocked.'),
      h('button', { class: 'btn', type: 'button', onclick: () => wrap(async () => { const r = await call('adminQuotaDriftRun'); toast('Checked ' + r.checked + ' schools, ' + r.found + ' problems.'); }) }, 'Run quota check now'));
  }
  await wrap(async () => {});
}
