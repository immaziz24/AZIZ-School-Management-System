// Super Admin security alerts (Mark 1, batch B8): failed sign-in detection and suspicious admin activity. A scan runs every half hour on the server; the button here
// runs it now. Alerts move open, acknowledged, resolved, and every change is audited. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STATUS = { open: 'Open', acknowledged: 'Acknowledged', resolved: 'Resolved' };
const SEV = { high: 'High', medium: 'Medium', low: 'Low' };
const KIND = { 'failed-login-burst': 'Failed sign-in burst', 'failed-login-repeat': 'Repeated failed sign-ins', 'failed-login-spray': 'Many accounts failing', 'repeated-denials': 'Repeated refusals', 'bulk-record-reading': 'Bulk record reading', 'off-hours-sensitive': 'Sensitive change at night', 'backup-failed': 'Backup failed', 'backup-missing': 'Nightly backup did not run', 'backup-stale': 'School with no recent backup', 'support-overdue': 'Support ticket past deadline', 'support-unassigned': 'Urgent ticket with nobody assigned', 'error-spike': 'Spike in app errors', 'error-repeat': 'Same error hitting several people', 'health-stale': 'Health check not running', 'health-failing': 'Health check failing' };
const STYLE = '.sa-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.sa-row textarea,.sa-row select{flex:1;min-width:180px}.sa-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.sa-high{color:#b3261e;font-weight:600}.sa-medium{color:#9a6700;font-weight:600}';
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-');

export async function viewAlerts({ h, show, toast }) {
  let status = 'open'; let cursor = ''; const list = h('div', {}); const note = h('div', { class: 'muted' }); const more = h('div', { class: 'sa-row' }); const counts = h('div', { class: 'sa-row' }); const scanNote = h('div', { class: 'muted' }); const loginBox = h('div', { class: 'sa-card' });
  const sel = h('select', { 'aria-label': 'Status' }, ...[['', 'All'], ...Object.entries(STATUS)].map(([k, l]) => h('option', { value: k }, l))); sel.value = status; sel.addEventListener('change', () => { status = sel.value; load(true); });
  function card(a) {
    const form = h('div', {}); const actions = h('div', { class: 'sa-row' });
    const next = a.status === 'open' ? [['acknowledged', 'Acknowledge'], ['resolved', 'Resolve']] : a.status === 'acknowledged' ? [['resolved', 'Resolve']] : [];
    next.forEach(([to, label]) => actions.append(h('button', { class: 'btn' + (to === 'resolved' ? ' gold' : ''), type: 'button', onclick: () => {
      const box = h('textarea', { rows: '2', maxlength: '500', placeholder: to === 'resolved' ? 'What did you find or do? (at least 10 characters)' : 'Optional note', 'aria-label': 'Note' });
      form.replaceChildren(h('div', { class: 'sa-row' }, box), h('div', { class: 'sa-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { try { await call('adminSecurityAlertSet', { alertId: a.id, to, note: box.value.trim() }); toast(label + ': saved.'); load(true); } catch (e) { toast(failText(e)); } } }, 'Confirm: ' + label), h('button', { class: 'btn', type: 'button', onclick: () => form.replaceChildren() }, 'Cancel')));
    } }, label)));
    return h('div', { class: 'sa-card' }, h('div', { class: 'sa-row' }, h('b', {}, KIND[a.kind] || a.kind), h('span', { class: 'pill' }, STATUS[a.status] || a.status), h('span', { class: 'sa-' + a.severity }, (SEV[a.severity] || a.severity) + ' severity')),
      h('div', {}, a.text), h('div', { class: 'muted' }, 'First seen ' + when(a.firstAtMs) + '  |  Last seen ' + when(a.lastAtMs) + '  |  Count ' + a.count + (a.handledBy ? '  |  Handled by ' + a.handledBy : '')), ...(a.note ? [h('div', { class: 'muted' }, 'Note: ' + a.note)] : []), actions, form);
  }
  async function load(first) {
    if (first) { cursor = ''; list.replaceChildren(); } note.textContent = 'Loading...'; more.replaceChildren();
    try {
      const r = await call('adminSecurityAlertList', { status, cursor, limit: 25 }); r.items.forEach((x) => list.append(card(x))); cursor = r.nextCursor || '';
      counts.replaceChildren(...Object.entries(STATUS).map(([k, l]) => h('span', { class: 'pill' }, l + ': ' + (r.counts[k] || 0))));
      const s = r.loginScan; loginBox.replaceChildren(h('b', {}, 'Failed sign-in scan'), h('div', { class: 'muted' }, !s ? 'It has not run yet. It runs every hour once the functions are deployed.' : 'Last run ' + when(s.atMs) + (s.ok ? ': ' + s.failed + ' failed of ' + s.attempts + ' sign-in attempts in the last day.' : ': it could not read the sign-in log. ' + (s.hint || s.error || '')) + (s.note ? ' ' + s.note : '')));
      note.textContent = !list.children.length ? 'No alerts here.' : 'Showing ' + list.children.length + (cursor ? ' so far.' : '. That is all.'); more.replaceChildren(...(cursor ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    } catch (e) { note.textContent = failText(e); }
  }
  const scanBtn = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    scanBtn.disabled = true; scanNote.textContent = 'Scanning...';
    try { const r = await call('adminSecurityScan'); scanNote.textContent = 'Checked ' + r.audit.scanned + ' admin actions: ' + r.audit.found + ' finding(s), ' + r.audit.created + ' new alert(s).' + (r.audit.truncated ? ' Only the newest 3000 were checked.' : '') + (r.login && r.login.ok === false ? ' The sign-in log could not be read: ' + (r.login.hint || r.login.error || '') : ''); load(true); }
    catch (e) { scanNote.textContent = failText(e); } scanBtn.disabled = false; } }, 'Run the scan now');
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Security alerts'), h('p', { class: 'muted' }, 'The server looks every half hour for repeated failed sign-ins, repeated refused attempts, bulk record reading and sensitive changes made at night. Each finding becomes one alert here.'),
    h('div', { class: 'sa-row' }, scanBtn, sel), scanNote, counts, loginBox, list, note, more));
  load(true);
}
