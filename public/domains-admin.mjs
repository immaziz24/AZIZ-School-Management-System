// Super Admin domain health (Mark 3, batch B6): the server checks each school's custom address for real DNS and a valid HTTPS certificate, and lists what needs attention.
// Read-only: checking never changes a school, a request or the address map. Publishing still happens on the Domains and website screen. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.dh-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.dh-row input,.dh-row select,.dh-row textarea{flex:1;min-width:140px}.dh-wrap{overflow-x:auto}.dh-wrap table{width:100%;border-collapse:collapse}'
  + '.dh-wrap th,.dh-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.dh-num{text-align:right!important;white-space:nowrap}.dh-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}';
const LABEL = { healthy: 'Healthy', 'dns-missing': 'No DNS record', 'dns-wrong': 'DNS points elsewhere', 'tls-expiring': 'Certificate ending soon', 'tls-expired': 'Certificate expired', 'tls-invalid': 'Certificate not valid', 'tls-unreachable': 'Secure connection failed', 'not-checked': 'Not checked yet' };
const table = (h, head, rows) => h('div', { class: 'dh-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing here.'))])));
const card = (h, title, ...kids) => h('div', { class: 'dh-card' }, h('b', {}, title), ...kids);
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().replace('T', ' ').slice(0, 16) + ' IST' : 'Never');

export async function viewDomainHealth({ h, show, toast, parts }) {
  const out = h('div', {});
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminDomainOverview');
      const check = async (x, btn) => { btn.disabled = true; btn.textContent = 'Checking...'; try { const c = await call('adminDomainCheck', { schoolId: x.schoolId, requestId: x.requestId }); toast(x.domain + ': ' + (LABEL[c.status] || c.status) + '. ' + c.detail); } catch (e) { toast(failText(e)); } load(); };
      out.replaceChildren(
        card(h, r.counts.total + ' addresses: ' + r.counts.healthy + ' healthy, ' + r.counts.problems + ' need attention, ' + r.counts.expiring + ' with a certificate ending soon', h('div', { class: 'muted' }, 'Published addresses are re-checked from the server every night (40 per night, oldest check first). A check reads DNS and the HTTPS certificate only. ' + (r.truncated ? 'Very many schools: only the first 500 were read.' : ''))),
        table(h, ['Address', 'School', 'Request', 'Published', 'Server check', 'Certificate', 'Last checked', 'Problems', ''], r.rows.map((x) => { const btn = h('button', { class: 'btn sm', type: 'button' }, 'Check now'); btn.onclick = () => check(x, btn);
          return [x.domain, x.schoolName || x.schoolId, x.requestStatus, x.published ? 'Yes' : 'No', LABEL[x.state] || x.state, x.daysLeft === null ? '' : x.daysLeft + ' days left', when(x.checkedMs), x.problems.join(' '), btn]; })),
        r.orphans.length ? card(h, 'Published addresses with no request', h('div', { class: 'muted' }, 'These are in the address map but no school has a request for them. Remove them on the Domains and website screen if they are not needed.'), table(h, ['Address', 'School'], r.orphans.map((x) => [x.domain, x.schoolId]))) : '');
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: load }, 'Try again')); }
  }
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Domain health'), h('p', { class: 'muted' }, 'Real DNS and certificate checks from the server. Publishing and unpublishing are still done on the Domains and website screen.'), out)); load();
}
