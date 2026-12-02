// Super Admin directory (Mark 1, batch B2): every school, tuition teacher and coaching centre in one list, read a page at a time from the server.
// The server function checks the platform administrator; this file only draws the screen. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const dmy = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-') : '-');
const FAMILY = { school: 'School', tuition: 'Tuition teacher', coaching: 'Coaching centre' };
const TABS = [['all', 'All'], ['school', 'Schools'], ['tuition', 'Tuition teachers'], ['coaching', 'Coaching centres']];
const STATUSES = [['', 'Any status'], ['active', 'Active'], ['trial', 'Trial'], ['suspended', 'Suspended'], ['cancelled', 'Cancelled'], ['archived', 'Archived'], ['no plan', 'No plan']];
const linkFor = (r) => (r.family === 'school' ? '#/school/' + encodeURIComponent(r.id) : '#/institutions/' + encodeURIComponent(r.id));
const pillClass = (s) => 'pill ' + (s === 'active' ? 'ok' : s === 'trial' ? 'warn' : ['suspended', 'cancelled', 'archived'].includes(s) ? 'bad' : '');

const STYLE = '.dir-bar{display:grid;grid-template-columns:2fr 1fr;gap:.6rem;margin:.6rem 0}.dir-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0}'
  + '.dir-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.6rem;margin:.6rem 0}.dir-wrap{overflow-x:auto}.dir-wrap table{width:100%;border-collapse:collapse;min-width:640px}'
  + '.dir-wrap th,.dir-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.dir-more{display:flex;justify-content:center;margin:.8rem 0}'
  + '@media (max-width:640px){.dir-bar{grid-template-columns:1fr}.dir-wrap table{min-width:0}.dir-wrap thead{display:none}.dir-wrap tr{display:block;padding:.5rem 0;border-bottom:1px solid var(--line)}'
  + '.dir-wrap td{display:flex;justify-content:space-between;gap:1rem;border:0;padding:3px 10px}.dir-wrap td::before{content:attr(data-l);color:var(--muted)}}';

export async function viewDirectory({ h, show, toast, sub }) {
  let family = TABS.some(([k]) => k === sub) ? sub : 'all';
  let status = ''; let q = ''; let cursor = ''; let busy = false; let seq = 0;
  const body = h('tbody', {}); const more = h('div', { class: 'dir-more' }); const note = h('div', { class: 'muted' }, ''); const stats = h('div', { class: 'dir-stats' });
  const search = h('input', { type: 'search', placeholder: 'Search by name or ID', maxlength: '40', 'aria-label': 'Search the directory' });
  const statusSel = h('select', { 'aria-label': 'Filter by status' }, STATUSES.map(([v, t]) => h('option', { value: v }, t)));
  const tabs = h('div', { class: 'dir-tabs' });
  const stat = (label, value) => h('div', { class: 'card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.4rem;font-weight:700' }, value));
  const cell = (label, child) => h('td', { 'data-l': label }, child);
  const drawRow = (r) => h('tr', {}, cell('Name', h('a', { href: linkFor(r) }, r.name || r.id)), cell('Type', FAMILY[r.family] || r.family), cell('Status', h('span', { class: pillClass(r.status) }, r.status)),
    cell('Plan', r.plan || '-'), cell('Owner', r.ownerEmail || '-'), cell('Place', r.city || '-'), cell('Created', dmy(r.createdMs)));
  const drawTabs = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (family === k ? ' gold' : ''), type: 'button', onclick: () => { family = k; location.hash = '#/directory' + (k === 'all' ? '' : '/' + k); load(true); } }, l))); };
  async function load(reset) {
    if (busy && !reset) return;
    const mine = ++seq; busy = true;
    if (reset) { cursor = ''; body.replaceChildren(); more.replaceChildren(); note.textContent = 'Loading...'; drawTabs(); }
    try {
      const r = await call('adminDirectoryList', { family, status, q, cursor, limit: 25 });
      if (mine !== seq) return;
      r.items.forEach((x) => body.append(drawRow(x)));
      cursor = r.nextCursor || '';
      if (r.totals) stats.replaceChildren(stat('All', num(r.totals.all)), stat('Schools', num(r.totals.schools)), stat('Tuition teachers', num(r.totals.tuition)), stat('Coaching centres', num(r.totals.coaching)));
      note.textContent = !body.children.length ? 'Nothing matches.' : r.searched ? 'Showing up to 50 matches. Narrow the search if the one you want is missing.' : 'Showing ' + num(body.children.length) + (cursor ? ' so far.' : '. That is all.');
      more.replaceChildren(...(cursor ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    } catch (e) { if (mine === seq) { note.textContent = failText(e); toast(failText(e)); } } finally { if (mine === seq) busy = false; }
  }
  let timer = 0;
  search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { q = search.value.trim(); load(true); }, 350); });
  statusSel.addEventListener('change', () => { status = statusSel.value; load(true); });
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Directory'), h('p', { class: 'muted' }, 'Every school, tuition teacher and coaching centre in one list. Open a name to manage it.'),
    stats, h('div', { class: 'dir-bar' }, search, statusSel), tabs,
    h('div', { class: 'card dir-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Name', 'Type', 'Status', 'Plan', 'Owner', 'Place', 'Created'].map((x) => h('th', {}, x)))), body)), note, more));
  await load(true);
}
