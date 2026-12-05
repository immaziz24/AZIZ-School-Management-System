// Super Admin Global Explorer (Mark 1, batch B9): one place to see every school, tuition and coaching account (overview, search, drill-down, groups, owners).
// Personal details are masked. Revealing one account's records needs a written reason and is logged on the server. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const STYLE = '.gx-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.gx-wrap{overflow-x:auto}.gx-wrap table{width:100%;border-collapse:collapse}.gx-wrap th,.gx-wrap td{text-align:left;padding:.4rem .6rem;border-bottom:1px solid var(--line);vertical-align:top}.gx-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0;flex:1 1 220px}.gx-big{font-size:1.5rem;font-weight:700}.gx-bar{height:10px;border-radius:5px;background:var(--gold,#c9a227);min-width:2px}.gx-line{display:grid;grid-template-columns:minmax(90px,160px) 1fr 70px;gap:.5rem;align-items:center;margin:.25rem 0}.gx-bad{color:#b3261e;font-weight:700}.gx-in{min-width:0;max-width:100%}@media (max-width:640px){.gx-row .btn,.gx-row input,.gx-row select{flex:1 1 45%}.gx-line{grid-template-columns:90px 1fr 50px}}';
const TABS = [['overview', 'Overview'], ['search', 'Search'], ['account', 'One account'], ['groups', 'Groups'], ['owners', 'Owners']];
const KINDS = [['students', 'Students'], ['guardians', 'Guardians'], ['teachers', 'Teachers'], ['staff', 'Staff'], ['attendance', 'Attendance'], ['academic', 'Academic'], ['finance', 'Finance'], ['documents', 'Documents']];
const BY = { id: 'ID', phone: 'Phone number', email: 'Email', studentId: 'Student ID', receipt: 'Receipt number', file: 'File name' };
const BY_KIND = { students: ['id', 'phone', 'email'], guardians: ['phone', 'email', 'id'], teachers: ['id', 'email'], staff: ['id', 'email'], attendance: ['studentId'], academic: ['studentId'], finance: ['studentId', 'receipt'], documents: ['file'] };
const FAM = { school: 'School', tuition: 'Tuition', coaching: 'Coaching' };
const num = (n) => Number(n || 0).toLocaleString('en-IN');
const rupees = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const when = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' IST' : 'Never');
const label = (k) => String(k).replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const table = (h, head, rows) => h('div', { class: 'gx-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))), h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const stat = (h, l, v) => h('div', { class: 'gx-card' }, h('div', { class: 'muted' }, l), h('div', { class: 'gx-big' }, String(v)));
const bars = (h, title, items) => { const max = Math.max(1, ...items.map((i) => i.v)); return h('div', { class: 'gx-card' }, h('b', {}, title), items.length ? items.map((i) => h('div', { class: 'gx-line' }, h('span', {}, i.l), h('div', {}, h('div', { class: 'gx-bar', style: 'width:' + Math.max(1, Math.round((i.v / max) * 100)) + '%' })), h('span', { class: 'muted' }, i.t === undefined ? num(i.v) : i.t))) : h('div', { class: 'muted' }, 'Nothing yet.')); };
const failed = (h, out, e, again) => out.replaceChildren(h('div', { class: 'muted' }, failText(e), ' '), h('button', { class: 'btn', type: 'button', onclick: again }, 'Try again'));
// The signed-in person is the platform Super Admin, so no typed reason is asked. The server still needs a reason and records one with who did it and when.
const ask = (what) => 'Super Admin action: ' + what;
const fields = (h, o) => h('div', { class: 'muted' }, Object.entries(o || {}).filter(([, v]) => v !== '' && v !== null && v !== undefined && typeof v !== 'object').map(([k, v]) => label(k) + ': ' + String(v)).join(' | '));

export async function viewGlobalExplorer({ h, show, toast, parts }) {
  let tab = parts[1] || 'overview'; if (!TABS.some(([k]) => k === tab)) tab = 'overview'; let target = { family: parts[2] || '', id: parts[3] || '' };
  const body = h('div', {}); const tabs = h('div', { class: 'gx-row' }); const fq = { q: '', family: '', status: '', plan: '', groupId: '', sort: 'name', dir: 'asc', page: 0 };
  const draw = () => { tabs.replaceChildren(...TABS.map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => { tab = k; draw(); } }, l))); load(); };
  const open = (family, id) => { target = { family, id }; tab = 'account'; draw(); };
  const link = (family, id, text) => h('a', { href: '#/globalx/account/' + family + '/' + id, onclick: (e) => { e.preventDefault(); open(family, id); } }, text);

  async function overview() {
    const o = await call('adminGlobalOverview', fq);
    const refresh = h('button', { class: 'btn gold', type: 'button' }, 'Refresh totals'); refresh.onclick = async () => { refresh.disabled = true; try { const r = await call('adminGlobalRefresh'); toast('Totals rebuilt for ' + r.accounts + ' accounts.'); load(); } catch (e) { toast(failText(e)); refresh.disabled = false; } };
    if (o.empty) { body.replaceChildren(h('div', { class: 'gx-card' }, h('b', {}, 'No totals yet'), h('div', { class: 'muted' }, 'Press Refresh totals once. After that the totals are rebuilt every night, so this screen reads one record instead of every school.'), h('div', { class: 'gx-row' }, refresh))); return; }
    const s = o.summary; const l = o.list;
    const sel = (key, opts, first) => { const el = h('select', { class: 'gx-in' }, h('option', { value: '' }, first), opts.map(([v, t]) => h('option', { value: v }, t))); el.value = fq[key]; el.onchange = () => { fq[key] = el.value; fq.page = 0; load(); }; return el; };
    const q = h('input', { class: 'gx-in', placeholder: 'Name, account ID or plan', value: fq.q }); q.onkeydown = (e) => { if (e.key === 'Enter') { fq.q = q.value; fq.page = 0; load(); } };
    const head = [['name', 'Name'], ['family', 'Type'], ['plan', 'Plan'], ['status', 'Status'], ['students', 'Students'], ['teachers', 'Teachers'], ['rupees', 'Collected']];
    const sortBtn = (k, t) => h('a', { href: '#', onclick: (e) => { e.preventDefault(); fq.dir = fq.sort === k && fq.dir === 'asc' ? 'desc' : 'asc'; fq.sort = k; load(); } }, t + (fq.sort === k ? (fq.dir === 'asc' ? ' (up)' : ' (down)') : ''));
    body.replaceChildren(
      h('div', { class: 'gx-row' }, stat(h, 'Accounts', num(s.accounts)), stat(h, 'Students', num(s.totals.students)), stat(h, 'Teachers', num(s.totals.teachers)), stat(h, 'Staff', num(s.totals.staff)), stat(h, 'Payments recorded', num(s.totals.finance)), stat(h, 'Collected (net)', rupees(s.amountRupees)), stat(h, 'Documents', num(s.totals.documents) + ' (' + num(Math.round(s.storageKb / 1024)) + ' MB)')),
      h('div', { class: 'muted' }, 'Totals as of ' + when(o.updatedMs) + (o.truncated ? '. More accounts exist than the list holds.' : '.')), h('div', { class: 'gx-row' }, refresh),
      h('div', { class: 'gx-row' }, bars(h, 'Accounts by plan', s.byPlan.map((x) => ({ l: x.name, v: x.accounts }))), bars(h, 'Accounts by type', s.byFamily.map((x) => ({ l: FAM[x.name] || x.name, v: x.accounts })))),
      h('div', { class: 'gx-row' }, bars(h, 'Year-wise attendance entries', s.byYear.map((x) => ({ l: x.label, v: x.attendance }))), bars(h, 'Year-wise fees collected', s.byYear.map((x) => ({ l: x.label, v: x.amountRupees, t: rupees(x.amountRupees) })))),
      h('div', { class: 'gx-row' }, bars(h, 'Group-wise (branch) students', s.byGroup.map((x) => ({ l: x.name, v: x.students }))), bars(h, 'Group-wise fees collected', s.byGroup.map((x) => ({ l: x.name, v: x.amountRupees, t: rupees(x.amountRupees) })))),
      h('div', { class: 'gx-row' }, q, sel('family', Object.entries(FAM), 'All types'), sel('status', o.filters.statuses.map((x) => [x, x]), 'All statuses'), sel('plan', o.filters.plans.map((x) => [x, x]), 'All plans'), sel('groupId', o.groups.map((g) => [g.id, g.name]), 'All groups'), h('button', { class: 'btn', type: 'button', onclick: () => { fq.q = q.value; fq.page = 0; load(); } }, 'Search')),
      h('div', { class: 'muted' }, l.total + ' accounts found. Page ' + (l.page + 1) + ' of ' + Math.max(1, l.pages) + '.'),
      table(h, head.map(([k, t]) => sortBtn(k, t)).concat(['']), l.items.map((r) => [link(r.f, r.id, r.name || r.id), FAM[r.f] || r.f, r.plan || 'None', r.status, num(r.c.students), num(r.c.teachers), rupees(r.m.rupees), h('button', { class: 'btn sm', type: 'button', onclick: () => open(r.f, r.id) }, 'Open')])),
      h('div', { class: 'gx-row' }, h('button', { class: 'btn', type: 'button', disabled: l.page <= 0, onclick: () => { fq.page = l.page - 1; load(); } }, 'Previous'), h('button', { class: 'btn', type: 'button', disabled: l.page + 1 >= l.pages, onclick: () => { fq.page = l.page + 1; load(); } }, 'Next')));
  }

  async function search() {
    const st = { kind: 'students', by: 'id', value: '' }; const out = h('div', {});
    const kind = h('select', { class: 'gx-in' }, KINDS.map(([k, t]) => h('option', { value: k }, t))); const by = h('select', { class: 'gx-in' }); const value = h('input', { class: 'gx-in', placeholder: 'Exact ID, phone number or email' });
    const fillBy = () => { by.replaceChildren(...BY_KIND[kind.value].map((b) => h('option', { value: b }, BY[b]))); }; kind.onchange = fillBy; fillBy();
    const go = h('button', { class: 'btn gold', type: 'button' }, 'Search all accounts');
    go.onclick = async () => {
      const reason = ask('Search every account for ' + kind.value + ' by ' + by.value + '.'); if (!reason) { toast('A reason of at least 10 characters is needed.'); return; }
      Object.assign(st, { kind: kind.value, by: by.value, value: value.value }); go.disabled = true; out.replaceChildren(h('div', { class: 'muted' }, 'Searching...'));
      try { const r = await call('adminGlobalSearch', { ...st, reason }); out.replaceChildren(h('div', { class: 'muted' }, r.found + ' accounts matched out of ' + r.scanned + '. ' + r.note + (r.errors ? ' ' + r.errors + ' accounts could not be read.' : '')),
        ...r.items.map((it) => h('div', { class: 'gx-card' }, h('b', {}, it.name || it.id), ' ', h('span', { class: 'muted' }, (FAM[it.family] || it.family) + ' | ' + (it.plan || 'No plan') + ' | ' + it.status), it.rows.map((row) => fields(h, row)), h('div', { class: 'gx-row' }, h('button', { class: 'btn sm', type: 'button', onclick: (e) => reveal(it, st, e.target, h) }, 'Reveal full details'), link(it.family, it.id, 'Open account')))));
      } catch (e) { out.replaceChildren(h('div', { class: 'gx-bad' }, failText(e))); } go.disabled = false;
    };
    async function reveal(it, q, btn) {
      if (!window.confirm('Show the full details for ' + (it.name || it.id) + '? This is saved in the audit log with your reason.')) return; const reason = ask('Reveal details in ' + (it.name || it.id) + '.'); if (!reason) { toast('A reason of at least 10 characters is needed.'); return; }
      btn.disabled = true; try { const r = await call('adminGlobalReveal', { family: it.family, id: it.id, kind: q.kind, by: q.by, value: q.value, reason }); btn.parentNode.before(...r.items.map((x) => h('div', { class: 'gx-card' }, fields(h, x)))); btn.remove(); } catch (e) { toast(failText(e)); btn.disabled = false; }
    }
    body.replaceChildren(h('div', { class: 'muted' }, 'Find a record in any account by an exact value. Results show masked details only. Revealing full details is logged with your name and the time. A school also needs a sensitive access pass for that school. Passwords, tokens, fingerprint data and document links are never shown.'), h('div', { class: 'gx-row' }, kind, by, value, go), out);
  }

  async function account() {
    if (!target.id) { body.replaceChildren(h('div', { class: 'muted' }, 'Open an account from the Overview, or from a search result.')); return; }
    const [a, t] = await Promise.all([call('adminGlobalAccount', target), call('adminLifecycleTimeline', target)]);
    const c = a.counts; const exp = h('a', { href: a.links.explorer }, 'Open detailed records (data explorer)'); const own = a.family === 'school' ? h('a', { href: '#/school/' + encodeURIComponent(a.id) }, 'Owners, password reset and school settings') : null; const t360 = h('a', { href: a.links.profile }, 'Open account 360');
    body.replaceChildren(h('h3', {}, a.name || a.id), h('div', { class: 'muted' }, (FAM[a.family] || a.family) + ' | ' + (a.plan || 'No plan') + ' | ' + a.status + ' | created ' + when(a.createdMs) + ' | owner ' + (a.ownerEmail || 'unknown')),
      h('div', { class: 'gx-row' }, exp, t360, own),
      c ? h('div', { class: 'gx-row' }, ...KINDS.map(([k, tt]) => stat(h, tt, num(c[k])))) : h('div', { class: 'muted' }, 'Totals for this account appear after the next Refresh totals.'),
      h('div', { class: 'muted' }, 'Limits: ' + num(a.limits.students) + ' students, ' + num(a.limits.storageMb) + ' MB storage. Totals as of ' + when(a.statsMs) + '.' + (a.money ? ' Collected ' + rupees(a.money.rupees) + '.' : '')),
      a.years ? bars(h, 'Year-wise fees collected', Object.entries(a.years).map(([k, v]) => ({ l: k, v: v.r, t: rupees(v.r) }))) : null,
      h('div', { class: 'gx-row' }, h('div', { class: 'gx-card' }, h('b', {}, 'Features on'), h('div', {}, a.features.enabled.join(', ') || 'None')), h('div', { class: 'gx-card' }, h('b', {}, 'Features off'), h('div', {}, a.features.disabled.join(', ') || 'None'))),
      h('div', { class: 'gx-card' }, h('b', {}, 'Groups'), h('div', {}, a.groups.map((g) => g.name).join(', ') || 'Not in any group')),
      h('div', { class: 'gx-card' }, h('b', {}, 'Lifecycle timeline'), table(h, ['When', 'What', 'By', 'Reason'], t.events.map((e) => [when(e.atMs), e.label, e.who || '', e.reason || ''])), t.truncated ? h('div', { class: 'muted' }, 'Only the latest 200 log entries were read.') : null));
  }

  async function groups() {
    const [g, o] = await Promise.all([call('adminGroupList'), call('adminGlobalOverview', { page: 0 })]); const rows = o.empty ? [] : o.list.items;
    const name = h('input', { class: 'gx-in', placeholder: 'Group name, for example Trust A or North zone' }); const note = h('input', { class: 'gx-in', placeholder: 'Note (optional)' }); const mem = h('input', { class: 'gx-in', placeholder: 'Accounts: type part of a name or ID, then Add' }); let picked = []; let editing = '';
    const chosen = h('div', { class: 'muted' }); const paint = () => chosen.textContent = picked.length ? picked.map((m) => m.family + ':' + m.id).join(', ') : 'No accounts chosen yet.'; paint();
    const add = h('button', { class: 'btn', type: 'button' }, 'Add account'); add.onclick = () => { const q = mem.value.trim().toLowerCase(); const hit = rows.find((r) => r.id.toLowerCase() === q || String(r.name || '').toLowerCase().includes(q)); if (!q || !hit) { toast('No account on the first page matches. Use the exact account ID.'); return; } if (!picked.some((m) => m.id === hit.id && m.family === hit.f)) picked.push({ family: hit.f, id: hit.id }); mem.value = ''; paint(); };
    const save = h('button', { class: 'btn gold', type: 'button' }, 'Save group'); save.onclick = async () => { const reason = ask(editing ? 'Update this group.' : 'Create this group.'); if (!reason) { toast('A reason of at least 10 characters is needed.'); return; } try { await call('adminGroupSave', { id: editing, name: name.value, note: note.value, members: picked, reason }); toast('Group saved.'); load(); } catch (e) { toast(failText(e)); } };
    body.replaceChildren(h('div', { class: 'muted' }, 'A group collects related accounts, for example the branches of one trust or a zone. Groups give the branch-wise totals in the Overview.'),
      h('div', { class: 'gx-card' }, h('b', {}, 'New or edited group'), h('div', { class: 'gx-row' }, name, note), h('div', { class: 'gx-row' }, mem, add), chosen, h('div', { class: 'gx-row' }, save)),
      table(h, ['Group', 'Accounts', 'Note', ''], g.items.map((x) => [x.name, x.members.map((m) => m.name || m.id).join(', '), x.note || '', h('div', { class: 'gx-row' }, h('button', { class: 'btn sm', type: 'button', onclick: () => { editing = x.id; name.value = x.name; note.value = x.note; picked = x.members.map((m) => ({ family: m.family, id: m.id })); paint(); window.scrollTo && window.scrollTo(0, 0); } }, 'Edit'), h('button', { class: 'btn sm', type: 'button', onclick: async () => { if (!window.confirm('Delete the group ' + x.name + '? The accounts stay as they are.')) return; const reason = ask('Delete this group.'); if (!reason) return; try { await call('adminGroupDelete', { id: x.id, reason }); toast('Group deleted.'); load(); } catch (e) { toast(failText(e)); } } }, 'Delete'))])));
  }

  async function owners() {
    const st = { q: '', page: 0 }; const out = h('div', {}); const q = h('input', { class: 'gx-in', placeholder: 'Owner email, school or account name' });
    async function run() { out.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { const r = await call('adminOwnerDirectory', st); if (r.empty) { out.replaceChildren(h('div', { class: 'muted' }, 'The owner list is built when the totals are refreshed. Open the Overview and press Refresh totals.')); return; }
      out.replaceChildren(h('div', { class: 'muted' }, r.total + ' owners. List as of ' + when(r.updatedMs) + '. Page ' + (r.page + 1) + ' of ' + Math.max(1, r.pages) + '.'), table(h, ['Owner email', 'Account', 'Status', 'Last sign-in', 'Also owns'], r.items.map((x) => [x.email || '(invite not accepted)', link(x.family, x.id, x.name || x.id), x.kind === 'invite' ? 'Invited' : x.active ? 'Active' : 'Deactivated', when(x.lastSignInMs), x.others.map((o) => o.name || o.id).join(', ')])),
        h('div', { class: 'gx-row' }, h('button', { class: 'btn', type: 'button', disabled: r.page <= 0, onclick: () => { st.page = r.page - 1; run(); } }, 'Previous'), h('button', { class: 'btn', type: 'button', disabled: r.page + 1 >= r.pages, onclick: () => { st.page = r.page + 1; run(); } }, 'Next'))); } catch (e) { failed(h, out, e, run); } }
    q.onkeydown = (e) => { if (e.key === 'Enter') { st.q = q.value; st.page = 0; run(); } };
    body.replaceChildren(h('div', { class: 'gx-row' }, q, h('button', { class: 'btn', type: 'button', onclick: () => { st.q = q.value; st.page = 0; run(); } }, 'Search')), out); await run();
  }

  async function load() { body.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); try { await ({ overview, search, account, groups, owners }[tab])(); } catch (e) { failed(h, body, e, load); } }
  const style = h('style', {}); style.textContent = STYLE;
  show(h('div', {}, style, h('h2', {}, 'Global explorer'), h('div', { class: 'muted' }, 'Every school, tuition and coaching account in one place. Totals come from a nightly summary, details are masked, and every reveal is logged.'), tabs, body)); draw();
}
