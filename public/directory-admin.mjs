// Super Admin directory (Mark 1, batches B2 and B5): every school, tuition teacher and coaching centre in one list, read a page at a time from the server.
// B5 adds tag filtering, selecting accounts to compare, and a confirmed bulk suspend or activate. The server functions check the platform administrator;
// this file only draws the screen. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const dmy = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-') : '-');
const FAMILY = { school: 'School', tuition: 'Tuition teacher', coaching: 'Coaching centre' };
const TABS = [['all', 'All'], ['school', 'Schools'], ['tuition', 'Tuition teachers'], ['coaching', 'Coaching centres']];
const STATUSES = [['', 'Any status'], ['active', 'Active'], ['trial', 'Trial'], ['suspended', 'Suspended'], ['cancelled', 'Cancelled'], ['archived', 'Archived'], ['no plan', 'No plan']];
const profileLink = (r) => '#/tenant/' + r.family + '/' + encodeURIComponent(r.id);
const manageLink = (r) => (r.family === 'school' ? '#/school/' + encodeURIComponent(r.id) : '#/institutions/' + encodeURIComponent(r.id));
const pillClass = (s) => 'pill ' + (s === 'active' ? 'ok' : s === 'trial' ? 'warn' : ['suspended', 'cancelled', 'archived'].includes(s) ? 'bad' : '');

const STYLE = '.dir-bar{display:grid;grid-template-columns:2fr 1fr 1fr;gap:.6rem;margin:.6rem 0}.dir-tabs,.dir-pick{display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0;align-items:center}'
  + '.dir-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.6rem;margin:.6rem 0}.dir-wrap{overflow-x:auto}.dir-wrap table{width:100%;border-collapse:collapse;min-width:760px}'
  + '.dir-wrap th,.dir-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.dir-more{display:flex;justify-content:center;margin:.8rem 0}.dir-wrap input[type=checkbox]{width:auto}'
  + '.dir-panel .row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.4rem 0}.dir-panel input{flex:1;min-width:180px}'
  + '@media (max-width:640px){.dir-bar{grid-template-columns:1fr}.dir-wrap table{min-width:0}.dir-wrap thead{display:none}.dir-wrap tr{display:block;padding:.5rem 0;border-bottom:1px solid var(--line)}'
  + '.dir-wrap td{display:flex;justify-content:space-between;gap:1rem;border:0;padding:3px 10px}.dir-wrap td::before{content:attr(data-l);color:var(--muted)}}';

export async function viewDirectory({ h, show, toast, sub }) {
  let family = TABS.some(([k]) => k === sub) ? sub : 'all';
  let status = ''; let q = ''; let tag = ''; let cursor = ''; let busy = false; let seq = 0;
  const picked = new Map(); const keyOf = (r) => r.family + ':' + r.id;
  const body = h('tbody', {}); const more = h('div', { class: 'dir-more' }); const note = h('div', { class: 'muted' }, ''); const stats = h('div', { class: 'dir-stats' });
  const search = h('input', { type: 'search', placeholder: 'Search by name or ID', maxlength: '40', 'aria-label': 'Search the directory' });
  const statusSel = h('select', { 'aria-label': 'Filter by status' }, STATUSES.map(([v, t]) => h('option', { value: v }, t)));
  const tagBox = h('input', { type: 'text', placeholder: 'Filter by tag', maxlength: '24', 'aria-label': 'Filter by tag' });
  const tabs = h('div', { class: 'dir-tabs' }); const pickBar = h('div', { class: 'dir-pick' }); const panel = h('div', { class: 'dir-panel' });
  const stat = (label, value) => h('div', { class: 'card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.4rem;font-weight:700' }, value));
  const cell = (label, child) => h('td', { 'data-l': label }, child);
  const drawPick = () => {
    const n = picked.size; const list = [...picked.values()];
    pickBar.replaceChildren(...(n ? [h('b', {}, n + ' selected'),
      h('a', { class: 'btn' + (n >= 2 && n <= 4 ? '' : ' disabled'), href: n >= 2 && n <= 4 ? '#/compare/' + list.map((r) => r.family + ':' + encodeURIComponent(r.id)).join(',') : '#/directory', onclick: (e) => { if (n < 2 || n > 4) { e.preventDefault(); toast('Choose 2 to 4 accounts to compare.'); } } }, 'Compare'),
      h('button', { class: 'btn red', type: 'button', onclick: () => startBulk('suspended') }, 'Suspend selected'), h('button', { class: 'btn', type: 'button', onclick: () => startBulk('active') }, 'Activate selected'),
      h('button', { class: 'btn', type: 'button', onclick: () => { picked.clear(); panel.replaceChildren(); drawPick(); body.querySelectorAll('input[type=checkbox]').forEach((c) => { c.checked = false; }); } }, 'Clear')] : [h('span', { class: 'muted' }, 'Tick accounts to compare them or change their status together.'), h('a', { class: 'btn', href: '#/duplicates' }, 'Duplicate finder')]));
  };
  // Bulk change: first a preview that changes nothing, then the reason and the typed phrase (the word and the exact count) before anything is applied.
  async function startBulk(next) {
    const items = [...picked.values()].map((r) => ({ family: r.family, id: r.id }));
    panel.replaceChildren(h('div', { class: 'muted' }, 'Checking the chosen accounts.'));
    try {
      const prev = await call('adminBulkStatus', { items, status: next, reason: 'Preview only, nothing is changed', dryRun: true });
      const reason = h('input', { type: 'text', maxlength: '300', placeholder: 'Reason (optional)', 'aria-label': 'Reason' });
      const confirm = h('input', { type: 'text', maxlength: '20', placeholder: 'Type ' + prev.phrase + ' to confirm', 'aria-label': 'Type the confirmation words' });
      const apply = h('button', { class: 'btn ' + (next === 'suspended' ? 'red' : 'gold'), type: 'button', onclick: async () => {
        apply.disabled = true;
        try {
          const r = await call('adminBulkStatus', { items, status: next, reason: (reason.value.trim() || 'Super Admin action'), confirm: confirm.value });
          const counts = r.results.reduce((m, x) => { m[x.result] = (m[x.result] || 0) + 1; return m; }, {});
          toast(r.changed + ' changed' + (counts.failed ? ', ' + counts.failed + ' failed' : '') + (counts.unchanged ? ', ' + counts.unchanged + ' already in that state' : '') + '.');
          picked.clear(); panel.replaceChildren(); drawPick(); await load(true);
        } catch (e) { toast(failText(e)); apply.disabled = false; }
      } }, next === 'suspended' ? 'Suspend now' : 'Activate now');
      panel.replaceChildren(h('div', { class: 'card' }, h('h3', {}, (next === 'suspended' ? 'Suspend ' : 'Activate ') + prev.items.length + ' account(s)?'),
        ...prev.items.map((i) => h('div', { class: 'row' }, h('span', {}, i.name || i.id), h('span', { class: 'pill' }, FAMILY[i.family]), h('span', { class: 'muted' }, i.current + (i.willChange ? ' - will change' : ' - no change')))),
        h('div', { class: 'row' }, reason), h('div', { class: 'row' }, confirm), h('div', { class: 'row' }, apply, h('button', { class: 'btn', type: 'button', onclick: () => panel.replaceChildren() }, 'Cancel'))));
    } catch (e) { panel.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  const drawRow = (r) => {
    const box = h('input', { type: 'checkbox', 'aria-label': 'Select ' + (r.name || r.id), checked: picked.has(keyOf(r)), onchange: () => { if (box.checked) picked.set(keyOf(r), r); else picked.delete(keyOf(r)); if (picked.size > 50) { picked.delete(keyOf(r)); box.checked = false; toast('At most 50 at a time.'); } panel.replaceChildren(); drawPick(); } });
    return h('tr', {}, cell('Select', box), cell('Name', h('a', { href: profileLink(r) }, r.name || r.id)), cell('Type', FAMILY[r.family] || r.family), cell('Status', h('span', { class: pillClass(r.status) }, r.status)),
      cell('Plan', r.plan || '-'), cell('Owner', r.ownerEmail || '-'), cell('Place', r.city || '-'), cell('Created', dmy(r.createdMs)), cell('Manage', h('a', { href: manageLink(r) }, 'Open')));
  };
  const drawTabs = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (family === k ? ' gold' : ''), type: 'button', onclick: () => { family = k; location.hash = '#/directory' + (k === 'all' ? '' : '/' + k); load(true); } }, l))); };
  async function load(reset) {
    if (busy && !reset) return;
    const mine = ++seq; busy = true;
    if (reset) { cursor = ''; body.replaceChildren(); more.replaceChildren(); note.textContent = 'Loading...'; drawTabs(); }
    try {
      const r = await call('adminDirectoryList', { family, status, q, tag, cursor, limit: 25 });
      if (mine !== seq) return;
      r.items.forEach((x) => body.append(drawRow(x)));
      cursor = r.nextCursor || '';
      if (r.totals) stats.replaceChildren(stat('All', num(r.totals.all)), stat('Schools', num(r.totals.schools)), stat('Tuition teachers', num(r.totals.tuition)), stat('Coaching centres', num(r.totals.coaching)));
      note.textContent = !body.children.length ? 'Nothing matches.' : r.searched ? 'Showing up to ' + (tag ? 100 : 50) + ' matches. Narrow the search if the one you want is missing.' : 'Showing ' + num(body.children.length) + (cursor ? ' so far.' : '. That is all.');
      more.replaceChildren(...(cursor ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    } catch (e) { if (mine === seq) { note.textContent = failText(e); toast(failText(e)); } } finally { if (mine === seq) busy = false; }
  }
  let timer = 0; const later = () => { clearTimeout(timer); timer = setTimeout(() => { q = search.value.trim(); tag = tagBox.value.trim().toLowerCase(); load(true); }, 350); };
  search.addEventListener('input', later); tagBox.addEventListener('input', later);
  statusSel.addEventListener('change', () => { status = statusSel.value; load(true); });
  drawPick();
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Directory'), h('p', { class: 'muted' }, 'Every school, tuition teacher and coaching centre in one list. Open a name for its 360 profile.'),
    stats, h('div', { class: 'dir-bar' }, search, statusSel, tagBox), tabs, pickBar, panel,
    h('div', { class: 'card dir-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['', 'Name', 'Type', 'Status', 'Plan', 'Owner', 'Place', 'Created', ''].map((x) => h('th', {}, x)))), body)), note, more));
  await load(true);
}
