// School app: People and profiles. Tabs for Students, Teachers, Principal and staff, and Parents; search and filters; click a card
// to open the full profile with its own tabs. Everything comes from the schoolPeople server function, which decides what each role may see.
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false && c !== '') n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const rs = (v) => '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dmy = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s)) ? String(s).split('-').reverse().join('-') : String(s || ''));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const mLabel = (m) => { const x = /^(\d{4})-(\d{2})$/.exec(String(m || '')); return x ? MONTHS[Number(x[2]) - 1] + ' ' + x[1] : String(m || ''); };
const say = (e) => String((e && e.message) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const initial = (s) => (String(s || '?').trim()[0] || '?').toUpperCase();
const STYLE_360 = '.ph-pay-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.7rem;margin:.2rem 0 1rem}.ph-pay-cards div{padding:.9rem 1rem;border:1px solid #2A3550;border-radius:14px;background:#111a2e;display:flex;flex-direction:column;gap:.15rem}.ph-pay-cards div.hero{background:linear-gradient(135deg,#1a2442,#2a2414);border-color:rgba(216,180,95,.55)}.ph-pay-cards span{color:#C6A45D;font-size:.72rem;letter-spacing:.12em;text-transform:uppercase}.ph-pay-cards b{font-size:1.45rem;color:#F4F0E6;font-variant-numeric:tabular-nums}.ph-pay-cards .hero b{color:#EACB80;font-size:1.7rem}.ph-pay-cards b.warn{color:#f0c76a}.ph-pay-cards b.ok{color:#7ee0ad}.ph-pay-cards small{color:#9ca7c0}.ph-btns{display:inline-flex;gap:.45rem;flex-wrap:wrap}.ph-pay-bar{display:flex;justify-content:space-between;align-items:center;gap:.6rem;flex-wrap:wrap;margin:.2rem 0 .3rem}.ph-slips{display:grid;gap:.55rem}.ph-slip{display:grid;grid-template-columns:minmax(120px,1fr) 2.2fr minmax(110px,.9fr) auto;gap:.8rem;align-items:center;padding:.75rem 1rem;border:1px solid #2A3550;border-radius:12px;background:#0f1729}.ph-slip .m b{display:block;margin-bottom:.25rem}.ph-slip .f{display:flex;gap:1.1rem;flex-wrap:wrap;color:#9ca7c0;font-size:.85rem}.ph-slip .f b{display:block;color:#F4F0E6;font-weight:500;font-variant-numeric:tabular-nums}.ph-slip .n span{display:block;color:#9ca7c0;font-size:.75rem}.ph-slip .n b{color:#EACB80;font-size:1.15rem;font-variant-numeric:tabular-nums}@media(max-width:640px){.ph-slip{grid-template-columns:1fr 1fr}.ph-slip .f{grid-column:1/-1;order:3}}@media print{.ph-pay-cards div,.ph-slip{background:#fff!important;border-color:#999!important}}.ph-st{width:100%;border-collapse:collapse}.ph-st th{text-align:left;color:#C6A45D;font-weight:600;padding:.7rem .6rem;border-bottom:1px solid #2A3550}.ph-st td{padding:.75rem .6rem;border-bottom:1px solid #2A3550;vertical-align:top}.ph-st .s{color:#9ca7c0;font-size:.88em}.ph-tablewrap{overflow-x:auto;border:1px solid rgba(216,180,95,.22);border-radius:16px;padding:.2rem .6rem}.ph-acts{display:flex;gap:.45rem;flex-wrap:wrap;justify-content:flex-end}.ph-acts button,.ph-360acts button{width:auto;margin:0;border-radius:99px;padding:.45rem 1rem}.ph-360t{margin:.4rem 0 1rem;font-size:2rem}.ph-360name{display:flex;align-items:baseline;gap:.8rem;flex-wrap:wrap}.ph-360name h3{margin:0;font-size:1.8rem}.ph-360name span{color:#9ca7c0}.ph-360acts{display:flex;gap:.5rem;flex-wrap:wrap;margin:.8rem 0}.ph-360acts .gold,.ph-acts .gold{background:linear-gradient(135deg,#D8B45F,#B38A3A);color:#0B101C;border-color:#D8B45F}.ph-tiles{display:flex;gap:.8rem;flex-wrap:wrap;margin:.2rem 0 1rem}.ph-tile{border:1px solid #2A3550;border-radius:12px;padding:.8rem 1rem;min-width:150px}.ph-tile small{display:block;color:#9ca7c0}.ph-tile b{font-size:1.35rem}@media print{body.ph-printall .ph-sec{display:block!important}body.ph-printall .ph-sec h4.ph-noprint{display:block!important;margin-top:1rem}body.printing .ph-veil{position:static!important;padding:0;background:none!important}body.printing .ph-pop{max-height:none!important;overflow:visible!important;border:0!important;box-shadow:none!important;width:100%}body.printing .ph-tile,body.printing .ph-st td,body.printing .ph-st th{border-color:#999!important}body.printing .ph-chip{border:1px solid #999!important}body.printing .ph-sec{break-inside:auto}body.ph-printing .ph-veil{display:block!important}body.ph-printing .print-target{margin:0!important;padding:0!important}body.ph-printing .ph-head{margin-top:0!important}body.ph-printing .print-target input,body.ph-printing .print-target textarea,body.ph-printing .print-target button,body.ph-printing .ph-edit{display:none!important}body.ph-printing .ph-printonly{display:block!important}body.ph-printing .ph-pay-cards div{border:1px solid #999!important}}';
const STYLE_POP = '.ph-veil{position:fixed;inset:0;z-index:75;background:rgba(3,6,14,.75);display:grid;place-items:center;padding:16px}.ph-pop{width:min(1100px,100%);max-height:92vh;overflow:auto;background:#0F1626;border:1px solid rgba(216,180,95,.5);border-radius:20px;padding:1.2rem 1.4rem;box-shadow:0 30px 80px rgba(0,0,0,.6);color:#F4F0E6}@media print{.ph-veil{position:static;background:none;padding:0}.ph-pop{max-height:none;overflow:visible;border:0;box-shadow:none}}';
const STYLE = '.ph{margin-top:.6rem}.ph-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.4rem 0 1rem}'
  + '.ph-tabs button{width:auto;margin:0;padding:.55rem 1rem;border-radius:99px;display:flex;gap:.5rem;align-items:center}.ph-tabs button.on{background:var(--gold,#c9a24a);color:#0a0f1d;font-weight:600}'
  + '.ph-tabs .n{font-size:.78rem;padding:.05rem .5rem;border-radius:99px;background:#ffffff18}.ph-tabs button.on .n{background:#0a0f1d33}'
  + '.ph-bar{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin-bottom:.9rem}.ph-bar input,.ph-bar select{width:auto;min-width:12rem;margin:0}.ph-count{color:#9ca7c0;font-size:.9rem}'
  + '.ph-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:.8rem}'
  + '.ph-card{display:flex;gap:.8rem;align-items:center;text-align:left;width:100%;margin:0;padding:.85rem;border:1px solid var(--line,#2a3556);border-radius:16px;background:var(--card,#0e1730);color:inherit;cursor:pointer}'
  + '.ph-card:hover,.ph-card:focus-visible{border-color:var(--gold,#c9a24a)}.ph-card .t{font-weight:600}.ph-card .s{font-size:.82rem;color:#9ca7c0}'
  + '.ph-av{display:grid;place-items:center;flex:none;width:46px;height:46px;border-radius:50%;background:conic-gradient(from 200deg,#8a6a22,#f3dfa2,#c9a24a,#8a6a22);color:#0a0f1d;font-weight:700;font-size:1.1rem;overflow:hidden}'
  + '.ph-av img{width:100%;height:100%;object-fit:cover}.ph-av.big{width:96px;height:96px;font-size:2.2rem;border:2px solid var(--gold,#c9a24a)}'
  + '.ph-head{display:flex;gap:1.1rem;align-items:center;flex-wrap:wrap;padding:1rem;border:1px solid var(--line,#2a3556);border-radius:18px;background:var(--card,#0e1730);margin:.6rem 0 1rem}'
  + '.ph-head h3{margin:0}.ph-chips{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.4rem}.ph-chip{font-size:.8rem;padding:.2rem .6rem;border-radius:99px;border:1px solid var(--line,#2a3556)}'
  + '.ph-chip.ok{border-color:#3fbf7f;color:#7ee0ad}.ph-chip.warn{border-color:#d4a03a;color:#f0c76a}.ph-chip.off{border-color:#c05555;color:#f1a3a3}'
  + '.ph-kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:.6rem}.ph-kv div{padding:.7rem .8rem;border:1px solid var(--line,#2a3556);border-radius:12px}.ph-kv b{display:block;font-size:.78rem;color:#9ca7c0;font-weight:500;margin-bottom:.2rem}'
  + '.ph-stats{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:.6rem;margin-bottom:.8rem}.ph-stats div{padding:.8rem;border:1px solid var(--line,#2a3556);border-radius:12px}.ph-stats b{display:block;font-size:1.4rem;color:var(--gold2,#d4af37)}'
  + '.ph table{display:table!important;width:100%!important;border-collapse:collapse;font-size:.92rem}.ph th,.ph td{text-align:left;padding:.5rem .6rem;border-bottom:1px solid var(--line,#2a3556)}.ph th{color:#9ca7c0;font-weight:500}'
  + '.ph-lock{padding:1.2rem;border:1px dashed var(--gold,#c9a24a);border-radius:14px;color:#f0c76a}.ph-empty{color:#9ca7c0;padding:.6rem 0}'
  + '@media print{.ph-tabs,.ph-bar,.ph-noprint{display:none!important}.ph-ptabs{display:none!important}.ph-sec{display:block!important;page-break-inside:avoid;margin-bottom:1rem}}';

export function filterPeople(items, q, extra) {
  const s = String(q || '').trim().toLowerCase();
  return items.filter((x) => (!extra || extra(x)) && (!s || [x.name, x.email, x.admissionNo, x.auid, x.className, x.roleName].some((v) => String(v || '').toLowerCase().includes(s))));
}
export const splitStaff = (items) => ({ teachers: items.filter((x) => x.role === 'teacher'), others: items.filter((x) => x.role !== 'teacher') });

// The People group on the module screen has one tile per kind of person. Each tile shows only its own people.
export const PEOPLE_TILES = [['profile360', 'students', 'Student profiles'], ['people-teachers', 'teachers', 'Teacher profiles'], ['people-staff', 'staff', 'Principal and staff profiles'], ['people-parents', 'parents', 'Parent profiles']];

export function mountPeopleHub({ app, schoolId }) {
  if (!document.getElementById('ph-style')) document.head.append(el('style', { id: 'ph-style' }, STYLE + STYLE_POP + STYLE_360));
  let fnCall = null;
  const call = async (data) => { if (!fnCall) { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); fnCall = httpsCallable(getFunctions(app, 'asia-south1'), 'schoolPeople'); } return (await fnCall({ schoolId, ...data })).data; };
  const lists = {}; // one request per list, shared by the tiles
  const load = (kind) => { if (!lists[kind]) lists[kind] = call({ action: 'list', tab: kind }).catch((e) => { delete lists[kind]; throw e; }); return lists[kind]; };
  for (const [id, kind, title] of PEOPLE_TILES) { const sec = document.getElementById(id); if (sec && !sec.dataset.phDone) { sec.dataset.phDone = '1'; tile(sec, kind, title, call, load); } }
}

// Batch 55: Student 360 of one student in a large popup (the full profile with its tabs), for Fees & Finance and the Students list.
export function openStudentPopup({ app, schoolId, studentId }) {
  if (!document.getElementById('ph-style')) document.head.append(el('style', { id: 'ph-style' }, STYLE + STYLE_POP + STYLE_360));
  let fnCall = null;
  const call = async (data) => { if (!fnCall) { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); fnCall = httpsCallable(getFunctions(app, 'asia-south1'), 'schoolPeople'); } return (await fnCall({ schoolId, ...data })).data; };
  const opener = document.activeElement;
  const close = () => { veil.remove(); document.removeEventListener('keydown', esc); try { if (opener) opener.focus(); } catch { /* gone */ } };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  const sec = el('section', { class: 'ph-popsec' }); const panel = el('div', { class: 'ph-pop', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Student 360' }, sec);
  const veil = el('div', { class: 'ph-veil', onclick: (e) => { if (e.target === veil) close(); } }, panel);
  document.body.append(veil); document.addEventListener('keydown', esc);
  let api = null; tile(sec, 'students', 'Student 360', call, (kind) => call({ action: 'list', tab: kind }), { onBack: close, backLabel: '\u2715 Close', expose: (x) => { api = x; } });
  api.student(studentId);
  return close;
}

function tile(sec, tab, title, call, loadList, opts = {}) {
  const h3 = sec.querySelector('h3'); if (h3) h3.textContent = title;
  for (const old of sec.querySelectorAll(':scope > p, :scope > ul')) old.hidden = true; // the old one-line student profile is replaced by this screen
  const box = el('div', { class: 'ph' }); sec.append(box);
  let role = ''; let full = true;
  async function load(kind) { const r = await loadList(kind); role = r.role; full = r.full; return r; }
  async function list() {
    box.replaceChildren(el('p', { class: 'ph-empty' }, 'Loading people.'));
    let st; let staff = { items: [] }; let par = { items: [] };
    try {
      if (tab === 'students') st = await load('students');
      else if (tab === 'parents') par = await load('parents');
      else staff = await load('staff');
    } catch (e) { box.replaceChildren(el('p', { class: 'ph-empty' }, say(e))); return; }
    st = st || { items: [], classes: [] };
    const sp = splitStaff(staff.items || []);
    const q = el('input', { type: 'search', placeholder: 'Search by name, ID, email or class', 'aria-label': 'Search people' });
    const filt = el('select', { 'aria-label': tab === 'students' ? 'Class' : 'Filter' });
    // Batch 59: Student profiles also filter by section and roll number, next to Class; the search box stays as it is.
    const secF = el('select', { 'aria-label': 'Section' }); const rollF = el('input', { type: 'search', inputmode: 'numeric', placeholder: 'Roll no', 'aria-label': 'Roll number', style: 'max-width:9rem' });
    const count = el('span', { class: 'ph-count' }); const grid = el('div', { class: 'ph-grid' });
    const opts = tab === 'students' ? [['', 'All classes'], ...st.classes.map((c) => [c.id, c.name]), ['__left', 'Left or archived'], ['__all', 'Everyone']]
      : tab === 'parents' ? [['', 'All parents'], ['on', 'Login on'], ['off', 'Login off']] : [['', 'Everyone'], ['on', 'Active'], ['off', 'Not active']];
    filt.append(...opts.map(([v, l]) => el('option', { value: v }, l)));
    const data = tab === 'students' ? st.items : tab === 'teachers' ? sp.teachers : tab === 'staff' ? sp.others : par.items;
    const draw = () => {
      const f = filt.value; const sv = secF.value; const rv = rollF.value.trim();
      const shown = filterPeople(data, q.value, (x) => (tab === 'students' ? (f === '__all' ? true : f === '__left' ? x.status !== 'active' : (!f || x.classId === f) && x.status === 'active') && (!sv || x.section === sv) && (!rv || String(x.rollNo) === rv) : !f || (f === 'on' ? x.active : !x.active)));
      count.textContent = shown.length + ' of ' + data.length;
      if (tab === 'students') { grid.className = 'ph-tablewrap'; grid.replaceChildren(shown.length ? studentTable(shown) : el('p', { class: 'ph-empty' }, data.length ? 'No one matches.' : 'No students yet. Add them in Students.')); return; } // Batch 56
      grid.replaceChildren(...(shown.length ? shown.map(card) : [el('p', { class: 'ph-empty' }, data.length ? 'No one matches.' : tab === 'students' ? 'No students yet. Add them in Students.' : tab === 'parents' ? 'No parent logins yet. Give them in Family Access.' : 'No one here yet. Invite them in People and roles.')]));
    };
    const fillSec = () => { const was = secF.value; const f = filt.value; const names = [...new Set(data.filter((x) => !f || f.startsWith('__') || x.classId === f).map((x) => x.section).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      secF.replaceChildren(el('option', { value: '' }, 'All sections'), ...names.map((n) => el('option', { value: n }, 'Section ' + n))); secF.value = names.includes(was) ? was : ''; secF.disabled = !names.length; };
    q.addEventListener('input', draw); filt.addEventListener('change', () => { if (tab === 'students') fillSec(); draw(); }); secF.addEventListener('change', draw); rollF.addEventListener('input', draw);
    if (tab === 'students') fillSec();
    box.replaceChildren(el('div', { class: 'ph-bar' }, q, filt, tab === 'students' ? secF : null, tab === 'students' ? rollF : null, count, st.year && tab === 'students' ? el('span', { class: 'ph-count' }, 'Session ' + st.year) : null), grid);
    draw();
  }
  // Batch 56: the Students list in the coaching style: one row per student with Student 360 and Edit (no fee buttons here).
  function studentTable(rows) {
    const canEdit = ['owner', 'principal', 'office'].includes(role);
    const cls = (x) => (x.className ? x.className + (x.section ? ' ' + x.section : '') : 'No class yet');
    return el('table', { class: 'ph-st' }, el('thead', {}, el('tr', {}, ...['Student', 'Class', ...(full ? ['Guardian'] : []), 'Admission no', 'Status', 'Actions'].map((t) => el('th', {}, t)))),
      el('tbody', {}, ...rows.map((x) => el('tr', {},
        el('td', {}, el('b', {}, x.name || '-'), el('div', { class: 's' }, [x.rollNo ? 'Roll ' + x.rollNo : '', x.gender].filter(Boolean).join(' \u00b7 '))),
        el('td', {}, cls(x)), ...(full ? [el('td', {}, x.guardianName || '-', x.guardianPhone ? el('div', { class: 's' }, x.guardianPhone) : null)] : []),
        el('td', {}, x.admissionNo || ''), el('td', {}, el('span', { class: 'ph-chip ' + (x.status === 'active' ? 'ok' : 'off') }, x.status)),
        el('td', {}, el('div', { class: 'ph-acts' }, el('button', { type: 'button', 'aria-label': 'Student 360 of ' + x.name, onclick: () => student(x.id) }, 'Student 360'),
          canEdit ? el('button', { type: 'button', 'aria-label': 'Edit ' + x.name, onclick: () => document.dispatchEvent(new CustomEvent('aziz-edit-student', { detail: { studentId: x.id } })) }, 'Edit') : null))))));
  }
  function card(x) {
    const sub = tab === 'students' ? [x.admissionNo, x.className ? (/^class\b/i.test(x.className) ? '' : 'Class ') + x.className + (x.section ? ' ' + x.section : '') : 'No class yet', x.rollNo ? 'Roll ' + x.rollNo : '', x.status !== 'active' ? x.status : ''].filter(Boolean).join(' · ')
      : tab === 'parents' ? [x.relation, x.children.map((c) => c.name).join(', ')].filter(Boolean).join(' · ') + (x.active ? '' : ' · login off')
        : [x.roleName, x.auid, x.active ? '' : 'not active'].filter(Boolean).join(' · ');
    const open = tab === 'students' ? () => student(x.id) : tab === 'parents' ? (x.children[0] ? () => student(x.children[0].id) : null) : () => person(x.uid);
    return el('button', { type: 'button', class: 'ph-card', onclick: open || (() => {}), title: tab === 'parents' ? 'Open the child\'s profile' : 'Open profile' },
      el('span', { class: 'ph-av' }, initial(x.name || x.email)), el('span', {}, el('div', { class: 't' }, x.name || x.email || x.admissionNo || '-'),
        el('div', { class: 's' }, sub), tab !== 'students' && x.email && x.name ? el('div', { class: 's' }, x.email) : null, x.verified ? el('div', { class: 's', style: 'color:#7ee0ad' }, '✓ Verified by AZIZ') : null));
  }
  const av = (photo, name) => el('span', { class: 'ph-av big' }, photo ? el('img', { src: photo, alt: '' }) : initial(name));
  const kv = (pairs) => el('div', { class: 'ph-kv' }, ...pairs.filter(([, v]) => v !== '' && v != null && !(Array.isArray(v) && !v.length)).map(([k, v]) => el('div', {}, el('b', {}, k), Array.isArray(v) ? v.join(', ') : String(v))));
  const table = (head, body, empty) => (body.length ? el('table', {}, el('thead', {}, el('tr', {}, ...head.map((x) => el('th', {}, x)))), el('tbody', {}, ...body.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c == null ? '' : String(c))))))) : el('p', { class: 'ph-empty' }, empty));
  const stats = (pairs) => el('div', { class: 'ph-stats' }, ...pairs.map(([k, v]) => el('div', {}, el('b', {}, v == null ? '—' : String(v)), k)));
  const lock = (x) => el('div', { class: 'ph-lock' }, '🔒 This part comes with the ' + (x.locked === 'elite' ? 'Elite' : x.locked) + ' plan. ',
    role === 'owner' ? el('button', { type: 'button', style: 'width:auto;margin-left:.6rem', onclick: () => document.dispatchEvent(new CustomEvent('aziz-open-plan')) }, 'See plans') : null);

  // Batch 58: printing uses the app's plain-white print mode, so the dark page does not print as white text on white paper.
  // Batch 97: the PDF is named after the person automatically (Chrome and Edge use the page title as the file name), for example
  // "Arjun Nair - Teacher profile - ABCD School". The edit boxes and buttons never print.
  let printName = '';
  const orgName = () => String((document.querySelector('#school-name') || {}).textContent || '').trim();
  const safeName = (t) => String(t || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  function printNow(all) {
    const target = box.closest('.ph-pop') || box; target.classList.add('print-target'); document.body.classList.add('printing'); document.body.classList.add('ph-printing'); if (all) document.body.classList.add('ph-printall');
    const before = document.title; if (printName) document.title = safeName([printName, orgName()].filter(Boolean).join(' - '));
    // The profile moves to the top of the page while printing (so no blank space above it) and goes back afterwards.
    const home = target.parentNode; const next = target.nextSibling; if (home && home !== document.body) document.body.prepend(target);
    const done = () => { if (home && target.parentNode === document.body && home !== document.body) home.insertBefore(target, next && next.parentNode === home ? next : null); document.title = before; target.classList.remove('print-target'); document.body.classList.remove('printing', 'ph-printing', 'ph-printall'); removeEventListener('afterprint', done); };
    addEventListener('afterprint', done); window.print(); setTimeout(done, 1500);
  }
  // Batch 98: Download PDF saves the file straight to Downloads with its name set; no print window, no typing.
  function saveNow(all, btn) {
    const target = box.closest('.ph-pop') || box; const label = btn ? btn.textContent : ''; if (btn) { btn.disabled = true; btn.textContent = 'Preparing…'; }
    const name = safeName([printName || 'Profile', orgName()].filter(Boolean).join(' - '));
    return import('./pdf-save.mjs?v=pd2').then((m) => m.elementToPdf(target, name, { all, heading: [orgName(), printName, new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })].filter(Boolean).join(' - ') })).catch((e) => window.alert(say(e)))
      .finally(() => { if (btn) { btn.disabled = false; btn.textContent = label; } });
  }
  function shell(head, parts, sopts = {}) {
    let cur = parts[0][0]; const body = el('div', {});
    const bar = el('div', { class: 'ph-tabs ph-ptabs no-print', role: 'tablist' });
    const draw = () => { bar.replaceChildren(...parts.map(([k, l]) => el('button', { type: 'button', role: 'tab', class: k === cur ? 'on' : '', 'aria-selected': String(k === cur), onclick: () => { cur = k; draw(); } }, l)));
      body.replaceChildren(...parts.map(([k, l, fn]) => { const s = el('section', { class: 'ph-sec', style: k === cur ? '' : 'display:none' }, el('h4', { class: 'ph-noprint', style: 'display:none' }, l), fn()); return s; })); };
    draw();
    box.replaceChildren(el('div', { class: 'ph-bar ph-noprint no-print' }, el('button', { type: 'button', style: 'width:auto;margin:0', onclick: () => (opts.onBack ? opts.onBack() : list()) }, opts.backLabel || sopts.back || '← Back to the list'),
      el('button', { type: 'button', class: 'gold', style: 'width:auto;margin:0', onclick: (e) => saveNow(true, e.currentTarget) }, '⬇ Download PDF'),
      el('button', { type: 'button', style: 'width:auto;margin:0', onclick: () => printNow(true) }, '🖨 Print')), head, bar, body);
    if (opts.onBack) return; // Batch 55: in a popup the page itself does not scroll
    try { box.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* ignore */ }
  }
  if (opts.expose) opts.expose({ student });

  async function student(id) {
    box.replaceChildren(el('p', { class: 'ph-empty' }, 'Opening the profile.'));
    let r; try { r = await call({ action: 'student', studentId: id }); } catch (e) { box.replaceChildren(el('p', { class: 'ph-empty' }, say(e)), el('button', { type: 'button', style: 'width:auto', onclick: () => (opts.onBack ? opts.onBack() : list()) }, opts.onBack ? 'Close' : '← Back to the list')); return; }
    const p = r.profile; const o = p.overview; const a = p.attendance; printName = (o.name || 'Student') + ' - Student profile';
    // Batch 56: Student 360 in the coaching style: back button, name line, actions, tabs, and on Overview four tiles and a Detail / Value table.
    const cls = o.className ? o.className + (o.section ? ' ' + o.section : '') : '';
    const due = p.fees && p.fees.years[0] ? p.fees.years[0].due : null;
    const tile = (k, v) => el('div', { class: 'ph-tile' }, el('small', {}, k), el('b', {}, v));
    const rowsKV = (pairs) => el('table', { class: 'ph-st' }, el('thead', {}, el('tr', {}, el('th', {}, 'Detail'), el('th', {}, 'Value'))),
      el('tbody', {}, ...pairs.filter(([, v]) => v !== '' && v != null).map(([k, v]) => el('tr', {}, el('td', {}, k), el('td', {}, String(v))))));
    const canEdit = ['owner', 'principal', 'office'].includes(role);
    const head = el('div', { class: 'ph-360head' }, el('h2', { class: 'ph-360t' }, 'Student 360'),
      el('div', { class: 'ph-360name' }, el('h3', {}, o.name), el('span', {}, [o.admissionNo, cls, o.rollNo ? 'Roll ' + o.rollNo : '', o.year, o.status].filter(Boolean).join(' \u00b7 '))),
      el('div', { class: 'ph-360acts ph-noprint no-print' }, canEdit ? el('button', { type: 'button', class: 'gold', onclick: () => document.dispatchEvent(new CustomEvent('aziz-edit-student', { detail: { studentId: id } })) }, 'Edit') : null));
    const reports = () => el('div', {}, el('p', {}, 'Print this student\u2019s whole profile, or save it as a PDF to share with the family.'),
      el('div', { class: 'ph-360acts' }, el('button', { type: 'button', class: 'gold', onclick: (e) => saveNow(true, e.currentTarget) }, '⬇ Download PDF'),
        el('button', { type: 'button', onclick: () => printNow(true) }, '🖨 Print the full profile'),
        el('button', { type: 'button', onclick: () => printNow(false) }, '🖨 Print this tab')));
    const parts = [
      ['overview', 'Overview', () => el('div', {}, el('div', { class: 'ph-tiles' }, tile('Attendance', a.percent == null ? 'No data yet' : a.percent + '%'), tile('Exam average', p.academics.average == null ? 'No exams yet' : p.academics.average + '%'),
        ...(p.fees ? [tile('Paid so far', rs(p.fees.paidTotal)), tile('Outstanding', due == null ? rs(0) : rs(due))] : [])),
        rowsKV([['Name', o.name], ['Admission number', o.admissionNo], ['AZIZ ID', o.auid], ['Class', o.className], ['Section', o.section], ['Roll number', o.rollNo], ['Session', o.year], ['Status', o.status], ['Gender', o.gender], ['Date of birth', dmy(o.dob)],
          ...(p.guardian ? [['Guardian', p.guardian.name], ['Phone', p.guardian.phone], ['Address', p.guardian.address]] : [])]))],
      ['academics', 'Academics', () => el('div', {}, stats([['Exam average', p.academics.average == null ? null : p.academics.average + '%'], ['Marks entered', p.academics.marks.length]]),
        table(['Exam', 'Subject', 'Session', 'Score', 'Percent'], p.academics.marks.map((m) => [m.exam, m.subject, m.year, m.score + ' / ' + m.max, m.percent == null ? '' : m.percent + '%']), 'No marks yet.'),
        el('h4', {}, 'Homework'), table(['Homework', 'Subject', 'Due', 'Handed in', 'Feedback'], p.homework.map((h) => [h.title, h.subject, dmy(h.due), h.submitted ? 'Yes ' + dmy(h.submittedOn) : 'No', h.feedback]), 'No homework for this class yet.'))],
      ...(p.fees ? [['fees', 'Fees', () => el('div', {}, stats([['Paid in total', rs(p.fees.paidTotal)], ['Receipts', p.fees.payments.length], ['Due now', due == null ? null : rs(due)]]),
        table(['Session', 'Billed', 'Paid', 'Due', 'Overdue'], p.fees.years.map((y) => [y.year, rs(y.billed), rs(y.paid), rs(y.due), rs(y.overdue)]), 'No fee bills yet.'),
        el('h4', {}, 'Payments'), table(['Date', 'Receipt', 'Amount', 'Method'], p.fees.payments.map((x) => [dmy(x.date), x.receipt, rs(x.amount), x.method]), 'No payments yet.'))]] : []),
      ['attendance', 'Attendance', () => el('div', {}, stats([['Present', a.present], ['Absent', a.absent], ['Late', a.late], ['Leave', a.excused], ['Attendance', a.percent == null ? null : a.percent + '%']]),
        table(['Month', 'Present', 'Absent', 'Late', 'Leave'], a.months.map((m) => [m.month, m.present, m.absent, m.late, m.excused]), 'No attendance marked yet.'))],
      ['history', 'History', () => el('div', {}, table(['When', 'What'], p.history.map((x) => [dmy(x.date), x.what]), 'Nothing recorded yet.'),
        el('h4', {}, 'Behaviour'), table(['Date', 'Kind', 'Note'], p.behaviour.map((b) => [dmy(b.date), b.kind === 'positive' ? 'Positive' : 'Concern', b.note]), 'No behaviour notes.'),
        el('h4', {}, 'Achievements'), table(['Achievement', 'Level', 'Date'], p.achievements.map((x) => [x.title, x.level, dmy(x.date)]), 'No achievements yet.'))],
      ...(p.documents ? [['documents', 'Documents', () => el('div', {}, kv([['Documents received', p.documents.received], ['Previous school', p.documents.previousSchool], ['TC number', p.documents.tcNo]]),
        el('h4', {}, 'Certificates issued'), table(['Certificate', 'Issued on'], p.documents.certificates.map((c) => [c.type, dmy(c.issuedOn)]), 'No certificates issued yet.'))]] : []),
      ...(p.guardian ? [['guardian', 'Guardian', () => el('div', {}, kv([['Guardian', p.guardian.name], ['Phone', p.guardian.phone], ['Email', p.guardian.email], ['Mother', p.guardian.mother], ['Emergency phone', p.guardian.emergency], ['Address', p.guardian.address]]),
        el('h4', {}, 'Parent logins'), table(['Name', 'Email', 'Relation', 'Login'], p.guardian.logins.map((x) => [x.name, x.email, x.relation, x.active ? 'On' : 'Off']), 'No parent login yet.'),
        el('h4', {}, 'Pickup people'), table(['Name', 'Relation', 'Phone'], p.guardian.pickup.map((x) => [x.name, x.relation, x.phone]), 'No pickup people added.'))]] : []),
      ['reports', 'Reports', reports],
    ];
    shell(head, parts, { back: '\u2190 Back to students' });
  }

  function placeBox(uid, pn) {
    const wrap = el('div', {}); const rows = el('div', {}); const msg = el('p', { class: 'ph-empty', role: 'status' });
    const add = (it) => { const r = el('div', { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:6px 0' },
      el('input', { type: 'text', 'data-k': 'label', value: (it && it.label) || '', maxlength: '40', placeholder: 'Detail, for example Room', 'aria-label': 'Detail name', style: 'flex:1;min-width:140px' }),
      el('input', { type: 'text', 'data-k': 'value', value: (it && it.value) || '', maxlength: '300', placeholder: 'What it says', 'aria-label': 'Detail value', style: 'flex:2;min-width:180px' }),
      el('button', { type: 'button', style: 'width:auto', onclick: () => r.remove() }, 'Delete')); r.dataset.id = (it && it.id) || ''; rows.append(r); };
    wrap.append(el('p', { class: 'ph-empty', style: 'text-align:left' }, (pn.ownProfile ? 'This teacher joined with an AZIZ ID: their name, photo, qualifications and contact details belong to them and only they can change them. ' : '') + 'Details added here stay with this school. Only this school and the person (when they open this school) see them; they never go to the teacher\'s main profile or to any other school or centre.'));
    if (!pn.canEdit) { wrap.append(pn.extra.length ? kv(pn.extra.map((x) => [x.label, x.value])) : el('p', { class: 'ph-empty' }, 'Nothing added yet.')); return wrap; }
    pn.extra.forEach(add); if (!pn.extra.length) add(null);
    wrap.append(el('div', { class: 'ph-printonly', style: 'display:none' }, pn.extra.length ? kv(pn.extra.map((x) => [x.label, x.value])) : el('p', { class: 'ph-empty' }, 'Nothing added yet.')));
    rows.classList.add('ph-edit'); wrap.append(rows, el('div', { style: 'display:flex;gap:8px;margin-top:8px' }, el('button', { type: 'button', style: 'width:auto', onclick: () => add(null) }, '＋ Add a detail'),
      el('button', { type: 'button', class: 'gold', style: 'width:auto', onclick: async () => { msg.textContent = 'Saving.'; try { const r = await call({ action: 'staffNotesSave', uid, extra: [...rows.children].map((x) => ({ id: x.dataset.id || undefined, label: x.querySelector('[data-k=label]').value, value: x.querySelector('[data-k=value]').value })) }); pn.extra = r.extra; msg.textContent = 'Saved.'; } catch (e) { msg.textContent = say(e); } } }, 'Save')), msg);
    return wrap;
  }
  // Batch 97: a premium Payroll tab. Summary cards, month-wise slips with Paid or Pending, and a payslip PDF per month or all of them at once.
  function payrollBox(o, rows) {
    const list = rows.slice().sort((a, b) => (a.month < b.month ? 1 : -1)); if (!list.length) return el('p', { class: 'ph-empty' }, 'No salary records yet. Add them in Payroll.');
    const year = String(new Date().getFullYear()); const paid = list.filter((x) => x.paidOn); const pending = list.filter((x) => !x.paidOn);
    const person = { name: o.name || o.email || 'Staff', role: o.roleName || 'Staff', id: o.auid || '' };
    const slip = (x) => ({ month: x.month, earnings: [['Basic pay', x.basic], ['Allowances', x.allowances]], deductions: [['Deductions', x.deductions]], paidOn: x.paidOn || '' });
    const msg = el('p', { class: 'ph-empty', role: 'status', style: 'text-align:left;margin:.4rem 0' });
    const org = () => ({ name: orgName() || 'School', kind: 'School', logo: (document.querySelector('#school-logo img, img#school-logo, img.school-logo') || {}).src || '' });
    const dl = (items, btn) => { const label = btn.textContent; btn.disabled = true; btn.textContent = 'Preparing…';
      import('./payslip.mjs?v=ps3').then((m) => m.downloadPayslips({ org: org(), person, slips: items.map(slip) })).then((t) => { msg.textContent = t ? 'Saved to your Downloads as "' + t + '".' : ''; })
        .catch((e) => { msg.textContent = say(e); }).finally(() => { btn.disabled = false; btn.textContent = label; }); };
    const pr = (items) => import('./payslip.mjs?v=ps3').then((m) => { const t = m.printPayslips({ org: org(), person, slips: items.map(slip) }); msg.textContent = t ? 'In the print window set Destination to "Save as PDF" (not Microsoft Print to PDF): the name "' + t + '" then fills itself. Or use Download.' : ''; }).catch(() => { msg.textContent = 'The payslip could not open. Please try again.'; });
    const chip = (x) => el('span', { class: 'ph-chip ' + (x.paidOn ? 'ok' : 'warn') }, x.paidOn ? 'Paid ' + dmy(x.paidOn) : 'Pending');
    const L = list[0]; const sum = (a, k) => a.reduce((t, x) => t + (Number(x[k]) || 0), 0);
    return el('div', { class: 'ph-pay' },
      el('div', { class: 'ph-pay-cards' },
        el('div', { class: 'hero' }, el('span', {}, 'Latest net pay'), el('b', {}, rs(L.net)), el('small', {}, mLabel(L.month) + ' · ' + (L.paidOn ? 'Paid' : 'Pending'))),
        el('div', {}, el('span', {}, 'Paid in ' + year), el('b', {}, rs(sum(paid.filter((x) => String(x.paidOn).startsWith(year)), 'net'))), el('small', {}, paid.length + ' month' + (paid.length === 1 ? '' : 's') + ' paid in all')),
        el('div', {}, el('span', {}, 'Pending'), el('b', { class: pending.length ? 'warn' : 'ok' }, pending.length ? rs(sum(pending, 'net')) : 'Nothing'), el('small', {}, pending.length ? pending.length + ' month' + (pending.length === 1 ? '' : 's') + ' not paid yet' : 'All months paid')),
        el('div', {}, el('span', {}, 'Monthly gross'), el('b', {}, rs((Number(L.basic) || 0) + (Number(L.allowances) || 0))), el('small', {}, 'Basic ' + rs(L.basic) + ' + allowances ' + rs(L.allowances)))),
      el('div', { class: 'ph-pay-bar no-print' }, el('h4', { style: 'margin:0' }, 'Payslips'),
        el('span', { class: 'ph-btns' }, el('button', { type: 'button', class: 'gold', style: 'width:auto;margin:0', onclick: (e) => dl(list, e.currentTarget) }, '⬇ Download all payslips (' + list.length + ')'),
          el('button', { type: 'button', style: 'width:auto;margin:0', onclick: () => pr(list) }, '🖨 Print all'))), msg,
      el('div', { class: 'ph-slips' }, ...list.map((x) => el('div', { class: 'ph-slip' },
        el('div', { class: 'm' }, el('b', {}, mLabel(x.month)), chip(x)),
        el('div', { class: 'f' }, el('span', {}, 'Basic', el('b', {}, rs(x.basic))), el('span', {}, 'Allowances', el('b', {}, '+' + rs(x.allowances))), el('span', {}, 'Deductions', el('b', {}, '−' + rs(x.deductions)))),
        el('div', { class: 'n' }, el('span', {}, 'Net pay'), el('b', {}, rs(x.net))),
        el('span', { class: 'ph-btns no-print' }, el('button', { type: 'button', style: 'width:auto;margin:0', 'aria-label': 'Download the payslip for ' + mLabel(x.month), onclick: (e) => dl([x], e.currentTarget) }, '⬇ Download'),
          el('button', { type: 'button', style: 'width:auto;margin:0', 'aria-label': 'Print the payslip for ' + mLabel(x.month), onclick: () => pr([x]) }, '🖨 Print'))))));
  }
  async function person(uid) {
    box.replaceChildren(el('p', { class: 'ph-empty' }, 'Opening the profile.'));
    let r; try { r = await call({ action: 'staff', uid }); } catch (e) { box.replaceChildren(el('p', { class: 'ph-empty' }, say(e)), el('button', { type: 'button', style: 'width:auto', onclick: () => list() }, '← Back to the list')); return; }
    const p = r.profile; const o = p.overview; const a = p.attendance; printName = (o.name || o.email || 'Staff') + ' - ' + (o.roleName || 'Staff') + ' profile';
    const head = el('div', { class: 'ph-head' }, av(o.photo, o.name || o.email), el('div', {}, el('h3', {}, o.name || o.email),
      el('div', { class: 's', style: 'color:#9ca7c0' }, [o.roleName, o.auid, o.email].filter(Boolean).join(' · ')),
      el('div', { class: 'ph-chips' }, el('span', { class: 'ph-chip ' + (o.active ? 'ok' : 'off') }, o.active ? 'Active' : 'Not active'), o.verified ? el('span', { class: 'ph-chip ok' }, '✓ Verified by AZIZ') : o.auid ? el('span', { class: 'ph-chip' }, 'Not verified yet') : null,
        a.percent != null ? el('span', { class: 'ph-chip ' + (a.percent >= 90 ? 'ok' : 'warn') }, 'Attendance ' + a.percent + '%') : null)));
    const locked = (x) => x && !Array.isArray(x) && x.locked;
    const parts = [
      ['overview', 'Overview', () => kv([['Name', o.name], ['Role', o.roleName], ['Email', o.email], ['AZIZ ID', o.auid], ['Phone', o.phone], ['Address', o.address], ['Emergency contact', o.emergency], ['Qualification', o.qualification], ['Subjects', o.subjects], ['Experience (years)', o.experience], ['Joined through', o.via === 'aziz-id' ? 'AZIZ ID invitation' : 'Email invitation']])],
      ['classes', 'Classes and subjects', () => el('div', {}, kv([['Class teacher of', p.classes.classTeacherOf], ['Teaches in', p.classes.teaches]]),
        el('h4', {}, 'Subjects'), table(['Class', 'Subject'], p.classes.subjects.map((s) => [s.className, s.subject]), 'No subjects assigned yet. Use Teacher Assignment.'))],
      ['attendance', 'Attendance and leave', () => el('div', {}, stats([['Present', a.present], ['Absent', a.absent], ['Late', a.late], ['On leave', a.leave], ['Attendance', a.percent == null ? null : a.percent + '%']]),
        table(['Month', 'Present', 'Absent', 'Late', 'Leave'], a.months.map((m) => [m.month, m.present, m.absent, m.late, m.leave]), 'No staff attendance marked yet.'),
        el('h4', {}, 'Leave requests'), table(['From', 'To', 'Reason', 'Status'], p.leave.map((l) => [dmy(l.from), dmy(l.to), l.reason, l.status]), 'No leave requests.'))],
      ['payroll', 'Payroll', () => (locked(p.payroll) ? lock(p.payroll) : payrollBox(o, p.payroll))],
      ['documents', 'Documents', () => (locked(p.documents) ? lock(p.documents) : table(['Document', 'Kind', 'Uploaded', 'Expires'], p.documents.map((d) => [d.title, d.kind, dmy(d.uploadedOn), dmy(d.expiryOn)]), 'No documents in the staff vault yet.'))],
      ['checkins', 'Check-ins', () => (locked(p.checkins) ? lock(p.checkins) : table(['Date', 'In or out', 'Status'], p.checkins.map((c) => [dmy(c.date), c.kind, c.status]), 'No check-ins yet.'))],
      // Batch 21r: details this school adds about the person (add, change, delete). Only this school and the person, inside this school, see them.
      ...(p.placeNotes ? [['added', 'Added by this school', () => placeBox(uid, p.placeNotes)]] : []),
    ];
    shell(head, parts);
  }

  // Load only when the section is opened (it is hidden until then), so the dashboard stays fast.
  let started = false;
  const go = () => { if (started || sec.hidden || !sec.getClientRects().length) return; started = true; list(); };
  new MutationObserver(go).observe(sec, { attributes: true, attributeFilter: ['hidden', 'class', 'style'] });
  if (typeof IntersectionObserver === 'function') new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) go(); }).observe(box);
  addEventListener('hashchange', () => setTimeout(go, 50));
  go();
}
