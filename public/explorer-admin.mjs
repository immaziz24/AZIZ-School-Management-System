// Super Admin data explorer (Mark 1, batch B6): masked, paged records of one account at a time. The server checks the platform administrator, a recent
// second factor, a reason and (for a school) an access pass, and records every page in the audit log. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const FAMILY = { school: 'School', tuition: 'Tuition teacher', coaching: 'Coaching centre' };
const KINDS = [['students', 'Students'], ['guardians', 'Guardians'], ['teachers', 'Teachers'], ['staff', 'Non-teaching staff'], ['attendance', 'Attendance'], ['academic', 'Academic'], ['finance', 'Finance'], ['documents', 'Documents']];
const COLS = {
  students: [['ref', 'Ref'], ['name', 'Name'], ['group', 'Class'], ['status', 'Status'], ['guardian', 'Guardian'], ['guardianPhone', 'Guardian phone']],
  guardians: [['ref', 'Student ref'], ['guardian', 'Guardian'], ['phone', 'Phone'], ['email', 'Email'], ['mother', 'Mother']],
  teachers: { school: [['ref', 'Ref'], ['role', 'Role'], ['active', 'Active']], other: [['ref', 'Ref'], ['name', 'Name'], ['email', 'Email'], ['status', 'Status']] },
  staff: [['ref', 'Ref'], ['name', 'Name'], ['position', 'Position'], ['email', 'Email']],
  attendance: [['date', 'Date'], ['group', 'Class or batch'], ['status', 'Status'], ['student', 'Student']],
  academic: { school: [['exam', 'Exam'], ['group', 'Class'], ['subject', 'Subject'], ['student', 'Student'], ['score', 'Score'], ['max', 'Out of']], other: [['exam', 'Exam'], ['group', 'Batch'], ['student', 'Student'], ['score', 'Marks']] },
  finance: [['receipt', 'Receipt'], ['date', 'Date'], ['amountRupees', 'Amount (Rs)'], ['method', 'Method'], ['voided', 'Voided'], ['student', 'Student']],
  documents: [['file', 'File'], ['kind', 'Kind'], ['sizeKb', 'Size (KB)'], ['date', 'Date']],
};
const colsFor = (kind, family) => { const c = COLS[kind]; return Array.isArray(c) ? c : family === 'school' ? c.school : c.other; };
const STYLE = '.ex-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.ex-row input{flex:1;min-width:200px}.ex-wrap{overflow-x:auto}.ex-wrap table{width:100%;border-collapse:collapse;min-width:520px}'
  + '.ex-wrap th,.ex-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.ex-banner{border:1px solid var(--line);border-radius:10px;padding:.6rem .8rem;margin:.6rem 0}'
  + '@media (max-width:640px){.ex-wrap table{min-width:0}.ex-wrap thead{display:none}.ex-wrap tr{display:block;padding:.5rem 0;border-bottom:1px solid var(--line)}.ex-wrap td{display:flex;justify-content:space-between;gap:1rem;border:0;padding:3px 10px}.ex-wrap td::before{content:attr(data-l);color:var(--muted)}}';
const show1 = (v) => (v === true ? 'yes' : v === false ? 'no' : v === '' || v === undefined || v === null ? '-' : String(v));

export async function viewExplorer({ h, show, toast, parts }) {
  const family = parts[1]; const id = decodeURIComponent(parts[2] || '');
  if (!Object.keys(FAMILY).includes(family) || !id) return pickAccount({ h, show, toast });
  let kind = 'students'; let cursor = ''; let reason = ''; let loaded = false;
  const kinds = KINDS.filter(([k]) => family === 'school' || k !== 'staff' && k !== 'documents');
  const reasonBox = h('input', { type: 'text', maxlength: '300', placeholder: 'Why do you need these records? (at least 10 characters)', 'aria-label': 'Reason for opening these records' });
  const body = h('tbody', {}); const head = h('thead', {}); const note = h('div', { class: 'muted' }, ''); const more = h('div', { class: 'ex-row' }); const tabs = h('div', { class: 'ex-row' });
  const drawTabs = () => tabs.replaceChildren(...kinds.map(([k, l]) => h('button', { class: 'btn' + (kind === k ? ' gold' : ''), type: 'button', onclick: () => { kind = k; cursor = ''; loaded = false; body.replaceChildren(); head.replaceChildren(); more.replaceChildren(); note.textContent = 'Press Open records to load this list.'; drawTabs(); } }, l)));
  async function load(first) {
    if (first) { reason = reasonBox.value.trim(); cursor = ''; body.replaceChildren(); }
    if (reason.length < 10) { toast('Write a reason of at least 10 characters.'); return; }
    note.textContent = 'Loading...'; more.replaceChildren();
    try {
      const r = await call('adminExplorerList', { family, id, kind, reason, cursor, limit: 25 });
      const cols = colsFor(kind, family); loaded = true;
      head.replaceChildren(h('tr', {}, cols.map(([, l]) => h('th', {}, l))));
      r.items.forEach((row) => body.append(h('tr', {}, cols.map(([k, l]) => h('td', { 'data-l': l }, show1(row[k]))))));
      cursor = r.nextCursor || '';
      note.textContent = !body.children.length ? 'No records of this kind.' : 'Showing ' + body.children.length + (cursor ? ' so far.' : '. That is all.');
      more.replaceChildren(...(cursor ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    } catch (e) {
      note.textContent = failText(e);
      if (/access pass/i.test(note.textContent) && family === 'school') more.replaceChildren(h('a', { class: 'btn gold', href: '#/school/' + encodeURIComponent(id) }, 'Open the school'));
    }
  }
  drawTabs(); note.textContent = 'Press Open records to load this list.';
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Data explorer'), h('div', { class: 'ex-row' }, h('span', { class: 'pill' }, FAMILY[family]), h('b', {}, id), h('a', { class: 'btn', href: '#/tenant/' + family + '/' + encodeURIComponent(id) }, '360 profile'), h('a', { class: 'btn', href: '#/explorer' }, 'Choose another account')),
    h('div', { class: 'ex-banner' }, 'Names, phone numbers, emails and ids are hidden here. Every page you open is written to the audit log with your reason. Schools need an access pass first.'),
    tabs, h('div', { class: 'ex-row' }, reasonBox, h('button', { class: 'btn gold', type: 'button', onclick: () => load(true) }, 'Open records')),
    h('div', { class: 'card ex-wrap' }, h('table', {}, head, body)), note, more));
}

async function pickAccount({ h, show, toast }) {
  const box = h('input', { type: 'search', placeholder: 'Search an account by name or ID', maxlength: '40', 'aria-label': 'Search an account' }); const out = h('div', {}); let timer = 0; let seq = 0;
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = box.value.trim(); const mine = ++seq; if (q.length < 2) { out.replaceChildren(); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Searching...'));
    try { const r = await call('adminDirectoryList', { q }); if (mine !== seq) return;
      out.replaceChildren(...(r.items.length ? r.items.map((x) => h('div', { class: 'ex-row' }, h('a', { href: '#/explorer/' + x.family + '/' + encodeURIComponent(x.id) }, x.name || x.id), h('span', { class: 'pill' }, FAMILY[x.family]), h('span', { class: 'muted' }, x.status))) : [h('div', { class: 'muted' }, 'No account matches.')]));
    } catch (e) { if (mine === seq) out.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }, 350); });
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Data explorer'), h('p', { class: 'muted' }, 'Look at the records of one school, tuition teacher or coaching centre with the identifying parts hidden. Start by finding the account.'), box, out));
}
