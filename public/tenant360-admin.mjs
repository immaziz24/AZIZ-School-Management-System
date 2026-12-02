// Super Admin Institution 360 (Mark 1, batch B5): one account's profile, health, tags, notes and relationships; side-by-side comparison; duplicate finder.
// Everything is read and written through server functions that check the platform administrator. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const num = (n) => (Number(n) || 0).toLocaleString('en-IN');
const money = (n) => '₹' + (Number(n) || 0).toLocaleString('en-IN');
const dmy = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10).split('-').reverse().join('-') : '-');
const dt = (ms) => (ms ? dmy(ms) + ' ' + new Date(ms + 330 * 60000).toISOString().slice(11, 16) : '-');
const FAMILY = { school: 'School', tuition: 'Tuition teacher', coaching: 'Coaching centre' };
const FAMILIES = ['school', 'tuition', 'coaching'];
const manageLink = (family, id) => (family === 'school' ? '#/school/' + encodeURIComponent(id) : '#/institutions/' + encodeURIComponent(id));
const pillClass = (s) => 'pill ' + (s === 'active' ? 'ok' : s === 'trial' ? 'warn' : ['suspended', 'cancelled', 'archived'].includes(s) ? 'bad' : '');
const bandClass = (b) => 'pill ' + (b === 'Healthy' ? 'ok' : b === 'Watch' ? 'warn' : 'bad');
const STYLE = '.t360-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.6rem;margin:.6rem 0}.t360-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}'
  + '.t360-row input,.t360-row textarea{flex:1;min-width:180px}.t360-score{font-size:2.2rem;font-weight:700}.t360-note{border-top:1px solid var(--line);padding:.5rem 0}.t360-wrap{overflow-x:auto}'
  + '.t360-wrap table{border-collapse:collapse;min-width:100%}.t360-wrap th,.t360-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}';
const fact = (h, label, value) => h('div', { class: 'card' }, h('div', { class: 'muted' }, label), h('div', { style: 'font-size:1.15rem;font-weight:600;overflow-wrap:anywhere' }, value));
const mb = (v) => (Number(v) || 0).toFixed(Number(v) < 10 ? 2 : 0) + ' MB';

export async function viewTenant360({ h, show, toast, parts }) {
  const family = parts[1]; const id = decodeURIComponent(parts[2] || '');
  if (!FAMILIES.includes(family) || !id) { show(h('div', { class: 'empty' }, 'Unknown account. Open it from the Directory.')); return; }
  show(h('div', { class: 'empty' }, 'Loading the account.'));
  let p;
  try { p = await call('adminTenantProfile', { family, id }); } catch (e) { show(h('div', { class: 'empty' }, failText(e)), h('a', { class: 'btn', href: '#/directory' }, 'Back to the Directory')); return; }
  const tagBox = h('input', { type: 'text', value: (p.tags || []).join(', '), maxlength: '300', placeholder: 'vip, follow-up', 'aria-label': 'Tags, separated by commas' });
  const noteBox = h('textarea', { rows: '3', maxlength: '1000', placeholder: 'A private note for the team. Never shown to the account.', 'aria-label': 'New note' });
  const notes = h('div', {}); const drawNotes = () => notes.replaceChildren(...(p.notes.length ? p.notes.map((n) => h('div', { class: 't360-note' }, h('div', {}, n.text), h('div', { class: 'muted', style: 'font-size:.8rem' }, n.by + ' | ' + dt(n.atMs)))) : [h('div', { class: 'muted' }, 'No notes yet.')]));
  drawNotes();
  const saveTags = h('button', { class: 'btn', type: 'button', onclick: async () => {
    try { const r = await call('adminTenantTagsSet', { family, id, tags: tagBox.value.split(',').map((t) => t.trim()).filter(Boolean) }); tagBox.value = r.tags.join(', '); toast('Tags saved.'); } catch (e) { toast(failText(e)); } } }, 'Save tags');
  const addNote = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
    const text = noteBox.value.trim(); if (text.length < 3) { toast('Write a note of at least 3 characters.'); return; }
    try { await call('adminTenantNoteAdd', { family, id, text }); p.notes.unshift({ text, by: 'You', atMs: Date.now() }); noteBox.value = ''; drawNotes(); toast('Note added.'); } catch (e) { toast(failText(e)); } } }, 'Add note');
  show(h('div', {}, h('style', {}, STYLE),
    h('div', { class: 't360-row' }, h('h2', { style: 'flex:1;margin:0' }, p.name || p.id), h('span', { class: 'pill' }, FAMILY[family]), h('span', { class: pillClass(p.status) }, p.status)),
    h('div', { class: 't360-row' }, h('a', { class: 'btn', href: manageLink(family, id) }, 'Open full management'), h('a', { class: 'btn', href: '#/compare/' + family + ':' + encodeURIComponent(id) }, 'Compare'), h('a', { class: 'btn', href: '#/directory' }, 'Back to the Directory')),
    h('div', { class: 'card' }, h('div', { class: 't360-row' }, h('div', { class: 't360-score' }, String(p.health.score)), h('span', { class: bandClass(p.health.band) }, p.health.band), h('span', { class: 'muted' }, 'Health score out of 100. A plain rule list, not a prediction.')),
      p.health.reasons.length ? h('ul', {}, p.health.reasons.map((r) => h('li', {}, r))) : h('div', { class: 'muted' }, 'No warning signs.')),
    h('div', { class: 't360-grid' }, fact(h, 'Plan', p.plan || '-'), fact(h, 'Owner email', p.ownerEmail || '-'), fact(h, 'Place', p.city || '-'), fact(h, 'Created', dmy(p.createdMs)),
      fact(h, 'Students', num(p.students) + (p.studentLimit ? ' of ' + num(p.studentLimit) : '')), fact(h, family === 'school' ? 'Staff' : 'Extra teachers', num(p.staff)),
      fact(h, 'Storage', mb(p.storageMb) + (p.storageLimitMb ? ' of ' + mb(p.storageLimitMb) : '')), fact(h, family === 'school' ? 'Outstanding' : 'Last sign-in', family === 'school' ? money(p.outstanding) + (p.overdueCount ? ' (' + p.overdueCount + ' overdue)' : '') : dt(p.lastSeenMs))),
    h('div', { class: 'card' }, h('h3', {}, 'Tags'), h('div', { class: 't360-row' }, tagBox, saveTags), h('div', { class: 'muted' }, 'Up to 10 short labels. Filter the Directory by a tag to find every account that has it.')),
    h('div', { class: 'card' }, h('h3', {}, 'Related accounts'), p.related.length ? p.related.map((r) => h('div', { class: 't360-row' }, h('a', { href: '#/tenant/' + r.family + '/' + encodeURIComponent(r.id) }, r.name || r.id), h('span', { class: 'pill' }, FAMILY[r.family]), h('span', { class: 'muted' }, r.why.join(', ')))) : h('div', { class: 'muted' }, 'No other account shares this owner.')),
    h('div', { class: 'card' }, h('h3', {}, 'Internal notes'), h('div', { class: 't360-row' }, noteBox, addNote), notes)));
}

export async function viewCompare({ h, show, toast, parts }) {
  const items = String(parts[1] || '').split(',').map((x) => { const [family, ...rest] = x.split(':'); return { family, id: decodeURIComponent(rest.join(':')) }; }).filter((x) => FAMILIES.includes(x.family) && x.id).slice(0, 4);
  if (items.length < 2) { show(h('div', { class: 'card' }, h('h2', {}, 'Compare accounts'), h('p', { class: 'muted' }, 'Tick 2 to 4 accounts in the Directory and press Compare.' + (items.length ? ' You have chosen 1 so far.' : '')), h('a', { class: 'btn gold', href: '#/directory' }, 'Open the Directory'))); return; }
  show(h('div', { class: 'empty' }, 'Comparing.'));
  let r; try { r = await call('adminTenantCompare', { items }); } catch (e) { show(h('div', { class: 'empty' }, failText(e)), h('a', { class: 'btn', href: '#/directory' }, 'Back to the Directory')); return; }
  const rows = [['Type', (x) => FAMILY[x.family]], ['Status', (x) => h('span', { class: pillClass(x.status) }, x.status)], ['Health', (x) => h('span', {}, h('b', {}, String(x.health.score)), ' ', h('span', { class: bandClass(x.health.band) }, x.health.band))],
    ['Plan', (x) => x.plan || '-'], ['Students', (x) => num(x.students) + (x.studentLimit ? ' / ' + num(x.studentLimit) : '')], ['Staff or extra teachers', (x) => num(x.staff)], ['Storage', (x) => mb(x.storageMb)],
    ['Outstanding', (x) => (x.family === 'school' ? money(x.outstanding) : '-')], ['Overdue invoices', (x) => (x.family === 'school' ? num(x.overdueCount) : '-')], ['Owner', (x) => x.ownerEmail || '-'], ['Place', (x) => x.city || '-'], ['Created', (x) => dmy(x.createdMs)], ['Tags', (x) => (x.tags || []).join(', ') || '-']];
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Compare accounts'), h('a', { class: 'btn', href: '#/directory' }, 'Back to the Directory'),
    h('div', { class: 'card t360-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, ''), r.items.map((x) => h('th', {}, x.missing ? x.id + ' (not found)' : h('a', { href: '#/tenant/' + x.family + '/' + encodeURIComponent(x.id) }, x.name || x.id))))),
      h('tbody', {}, rows.map(([label, f]) => h('tr', {}, h('th', {}, label), r.items.map((x) => h('td', {}, x.missing ? '-' : f(x))))))))));
}

export async function viewDuplicates({ h, show, toast }) {
  const out = h('div', {}); const KIND = { name: 'Same name', 'owner-email': 'Same owner email', phone: 'Same phone ending' };
  const scan = async () => {
    out.replaceChildren(h('div', { class: 'empty' }, 'Scanning every account.'));
    try {
      const r = await call('adminDuplicateScan', {});
      out.replaceChildren(h('p', { class: 'muted' }, 'Checked ' + num(r.scanned) + ' accounts.' + (r.truncated ? ' The list is very large, so only the first accounts were checked.' : '')),
        ...(r.groups.length ? r.groups.map((g) => h('div', { class: 'card' }, h('div', { class: 't360-row' }, h('b', {}, KIND[g.kind] || g.kind), h('span', { class: 'muted' }, g.key), h('span', { class: 'pill' }, g.size + ' accounts')),
          g.members.map((m) => h('div', { class: 't360-row' }, h('a', { href: '#/tenant/' + m.family + '/' + encodeURIComponent(m.id) }, m.name || m.id), h('span', { class: 'pill' }, FAMILY[m.family]))))) : [h('div', { class: 'empty' }, 'No duplicates found.')]));
    } catch (e) { out.replaceChildren(h('div', { class: 'empty' }, failText(e))); }
  };
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Duplicate finder'), h('p', { class: 'muted' }, 'Finds schools, tuition teachers and coaching centres that share a name, an owner email or a phone number. A match is a hint to look, never proof.'),
    h('button', { class: 'btn gold', type: 'button', onclick: scan }, 'Scan now'), out));
}
