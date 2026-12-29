// Super Admin: Feature catalogue (Access Control PDF 05, SA-02, ACC121-ACC125). Inside Plans and pricing. READ ONLY: it shows the shared
// registry exactly as the code has it, and lets you check a proposed change (nothing is saved or published; publishing is SA-03).
// Every number is counted from the server's list; nothing is typed in here. Server text is shown as plain text only.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { policyTabs } from './acc-policy-admin.mjs?v=sa03-3';
import { lifecycleTabs } from './acc-lifecycle-admin.mjs?v=sa05-2';
import { releaseTabs } from './acc-release-admin.mjs?v=sa09-1';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const PLANS = ['light', 'starter', 'elite', 'growth']; const PLAN_NAME = { light: 'Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const SURFACE = { 'school-owner': 'School owner\'s panel', 'school-teacher': 'School teacher\'s panel', 'school-portal': 'Student and parent portal', 'coaching-teacher': 'Coaching teacher' };
const MODEL = { plan: 'Plan-controlled', 'always-open': 'Always open', 'coaching-entitlement': 'Coaching (own entitlements)' };
const STYLE = '.ac-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:.6rem;margin:.8rem 0}.ac-card{border:1px solid var(--line);border-radius:8px;padding:.7rem}.ac-card b{display:block;font-size:1.35rem}'
  + '.ac-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.6rem 0}.ac-row input,.ac-row select{width:auto;min-width:150px;flex:0 1 auto}.ac-row input[type=search]{flex:1 1 260px}.ac-row select[aria-label="Feature to move"]{flex:1 1 320px}.ac-row button{width:auto}.ac-wrap{overflow-x:auto}.ac-wrap table{width:100%;border-collapse:collapse;font-size:.92rem}'
  + '.ac-wrap th,.ac-wrap td{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}.ac-tag{display:inline-block;padding:1px 7px;border-radius:999px;border:1px solid var(--line);font-size:.78rem;margin:0 3px 3px 0}'
  + '.ac-tag{color:var(--ivory,#f4eedc)}.ac-tag.p{border-color:#e65f5f;color:#ffb4ad}.ac-tag.s{border-color:#c9a24a;color:#e8c766}.ac-ok{color:#8fe0ae}.ac-bad{color:#ffb4ad}.ac-mono{font-family:ui-monospace,monospace;font-size:.82rem;word-break:break-all}'
  + '.ac-box{border:1px solid var(--line);border-radius:8px;padding:.8rem 1rem;margin:.8rem 0}.ac-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.4rem 0 1rem}.ac-tabs .btn{width:auto}.ac-row input[type=text],.ac-row input[type=search]{flex:1 1 22rem;min-width:16rem}details summary{cursor:pointer;margin:.5rem 0}';

export async function viewAccCatalogue({ h, show }) {
  const out = h('div', {}, h('p', { class: 'muted' }, 'Loading the feature catalogue.'));
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Feature catalogue'),
    h('p', { class: 'muted' }, 'Every feature the code has, with its plan, roles and protections. Plan and role changes are drafted, checked against the real schools and published as numbered versions. Publishing does not change what any school can open yet; that is switched on in a later release, after your approval.'), out));
  let c;
  try { c = await call('adminAccCatalogue'); } catch (e) { out.replaceChildren(h('p', { class: 'ac-bad', role: 'alert' }, failText(e))); return; }
  if (!c.ok) { out.replaceChildren(h('p', { class: 'ac-bad', role: 'alert' }, 'The registry has errors, so everything is refused until it is fixed: ' + (c.errors || []).join('; '))); return; }
  let q = ''; let surface = ''; let plan = ''; let role = ''; let flag = '';
  const roles = [...new Set(c.entries.flatMap((e) => Object.keys(e.roles)))].sort();
  const t = c.totals; const card = (label, value, note) => h('div', { class: 'ac-card' }, h('span', { class: 'muted' }, label), h('b', {}, String(value)), note ? h('span', { class: 'muted' }, note) : null);
  const health = h('div', { class: 'ac-box' },
    h('b', {}, 'Registry health'),
    h('p', {}, 'Registry version ', h('span', { class: 'ac-mono' }, c.registryVersion), ' · policy contract ', h('span', { class: 'ac-mono' }, c.contract.name + ' v' + c.contract.schema), ' · published revision ' + c.contract.publishedRevision + ' (the registry as audited; nothing published yet).'),
    h('p', { class: c.baseline.ok ? 'ac-ok' : 'ac-bad' }, c.baseline.ok ? '✓ The unchanged registry passes every check.' : '✗ The unchanged registry fails: ' + c.baseline.errors.map((x) => x.feature + ' ' + x.reason).join('; ')),
    h('p', { class: c.fixtures.failed.length ? 'ac-bad' : 'ac-ok' }, c.fixtures.failed.length ? '✗ ' + c.fixtures.failed.length + ' of ' + c.fixtures.total + ' decision checks disagree: ' + c.fixtures.failed.join('; ') : '✓ All ' + c.fixtures.total + ' shared decision checks give the expected answer.'),
    h('p', { class: c.unmapped.length ? 'ac-bad' : 'ac-ok' }, c.unmapped.length ? '✗ Features with no role or action: ' + c.unmapped.join(', ') : '✓ No feature without a role or an action.'),
    h('p', { class: 'muted' }, 'Never a commercial switch: ' + c.systemRoutes.join(', ') + '.'));
  const counts = h('div', { class: 'ac-wrap', tabindex: '0', role: 'region', 'aria-label': 'Table' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Screens a role can be given'), ...PLANS.map((p) => h('th', {}, PLAN_NAME[p])))),
    h('tbody', {}, ...['owner', 'principal', 'teacher', 'student', 'parent'].map((r) => h('tr', {}, h('td', {}, r[0].toUpperCase() + r.slice(1)), ...PLANS.map((p) => h('td', {}, String(c.counts[r][p]))))))));
  const list = h('div', {}); const shown = h('p', { class: 'muted', role: 'status' });
  const tag = (txt, cls) => h('span', { class: 'ac-tag' + (cls ? ' ' + cls : '') }, txt);
  const draw = () => {
    const ql = q.trim().toLowerCase();
    const rows = c.entries.filter((e) => (!ql || (e.label + ' ' + e.id + ' ' + e.group + ' ' + e.key).toLowerCase().includes(ql)) && (!surface || e.surface === surface) && (!plan || (plan === 'none' ? !e.minPlan : e.minPlan === plan))
      && (!role || role in e.roles) && (!flag || (flag === 'protected' ? e.protected : flag === 'mandatory' ? e.mandatory : e.sensitivity === flag)));
    shown.textContent = rows.length + ' of ' + c.entries.length + ' features shown.';
    list.replaceChildren(h('div', { class: 'ac-wrap', tabindex: '0', role: 'region', 'aria-label': 'Table' }, h('table', {}, h('thead', {}, h('tr', {}, ...['Feature', 'ID', 'Where', 'Minimum plan', 'Roles (default)', 'Actions', 'Notes'].map((x) => h('th', {}, x)))),
      h('tbody', {}, ...rows.map((e) => h('tr', {}, h('td', {}, e.label, e.group ? h('div', { class: 'muted' }, e.group) : null), h('td', { class: 'ac-mono' }, e.id),
        h('td', {}, SURFACE[e.surface] || e.surface, h('div', { class: 'muted' }, e.institutions.join(', '))), h('td', {}, e.minPlan ? PLAN_NAME[e.minPlan] : MODEL[e.model]),
        h('td', {}, ...Object.entries(e.roles).map(([r, v]) => tag(r + ': ' + v))), h('td', {}, e.actions.join(', ')),
        h('td', {}, e.protected ? tag('owner only, never delegable', 'p') : null, e.mandatory ? tag('always on', 's') : null, e.sensitivity !== 'normal' ? tag(e.sensitivity + ' data', 's') : null,
          e.requires.length ? tag('part of ' + e.requires.join(', ')) : null, e.ownerOnlyActions.length ? tag('owner-only actions: ' + e.ownerOnlyActions.join(', '), 'p') : null)))))));
  };
  const sel = (label, opts, set) => h('select', { 'aria-label': label, onchange: (ev) => { set(ev.target.value); draw(); } }, h('option', { value: '' }, label), ...opts.map(([v, l]) => h('option', { value: v }, l)));
  // ACC123: check a proposed change. The server checks it against the fixed rules and shows what it would move. Nothing is saved.
  const changes = new Map(); // feature id -> new minimum plan
  const movable = c.entries.filter((e) => e.model === 'plan').sort((a, b) => a.label.localeCompare(b.label));
  // The same name can be on different screens (Homework for the teacher and Homework in the student and parent portal are two features),
  // so the list is grouped by screen and each option says whose screen it is.
  const WHO = { 'school-owner': 'in the school owner\'s panel', 'school-teacher': 'in the school teacher\'s panel', 'school-portal': 'in the student and parent portal' };
  const nameOf = (e) => e.label + ' (' + (WHO[e.surface] || e.surface) + ')';
  const fSel = h('select', { 'aria-label': 'Feature to move' }, h('option', { value: '' }, 'Choose a feature'),
    ...Object.keys(WHO).map((sf) => h('optgroup', { label: SURFACE[sf] }, ...movable.filter((e) => e.surface === sf).map((e) => h('option', { value: e.id }, e.label + ' — ' + WHO[sf] + ' (today: ' + PLAN_NAME[e.minPlan] + ' and above)')))));
  const pSel = h('select', { 'aria-label': 'New minimum plan' }, h('option', { value: '' }, 'Choose the new plan'), ...PLANS.map((p) => h('option', { value: p }, 'From ' + PLAN_NAME[p] + ' and above')));
  const chosen = h('ul', { style: 'margin:.4rem 0;padding-left:1.2rem;line-height:2.2' });
  const drawChosen = () => chosen.replaceChildren(...[...changes].map(([id, p]) => h('li', {}, nameOf(movable.find((e) => e.id === id) || { label: id }) + ': ' + PLAN_NAME[(movable.find((e) => e.id === id) || {}).minPlan] + ' → ' + PLAN_NAME[p] + ' ',
    h('button', { type: 'button', class: 'btn sm red', onclick: () => { changes.delete(id); drawChosen(); } }, 'Remove'))));
  const add = () => { if (!fSel.value || !pSel.value) return; changes.set(fSel.value, pSel.value); drawChosen(); result.replaceChildren(); };
  const result = h('div', { role: 'status' });
  const check = async () => {
    if (!changes.size) { result.replaceChildren(h('p', { class: 'muted' }, 'Choose at least one feature and its new plan, then press Add.')); return; }
    const draft = { features: Object.fromEntries([...changes].map(([id, p]) => [id, { minPlan: p }])) };
    result.replaceChildren(h('p', { class: 'muted' }, 'Checking.'));
    try {
      const r = (await call('adminAccCatalogue', { draft })).check;
      if (!r.ok) { result.replaceChildren(h('p', { class: 'ac-bad' }, '✗ This change cannot be published:'), h('ul', {}, ...r.errors.map((x) => h('li', {}, h('span', { class: 'ac-mono' }, x.feature || '(draft)'), ': ' + x.detail)))); return; }
      const im = r.impact;
      result.replaceChildren(h('p', { class: 'ac-ok' }, '✓ The change passes every check. Nothing was saved.'),
        h('p', {}, im.moved.length + (im.moved.length === 1 ? ' feature moves: ' : ' features move: ') + im.moved.map((m) => nameOf(movable.find((e) => e.id === m.id) || { label: m.label }) + ' (' + (PLAN_NAME[m.before.minPlan] || 'always open') + ' → ' + (PLAN_NAME[m.after.minPlan] || 'always open') + ')').join(', ')),
        h('div', { class: 'ac-wrap', tabindex: '0', role: 'region', 'aria-label': 'Table' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Role'), ...PLANS.map((p) => h('th', {}, PLAN_NAME[p])))),
          h('tbody', {}, ...['owner', 'principal', 'teacher', 'student', 'parent'].map((rl) => h('tr', {}, h('td', {}, rl), ...PLANS.map((p) => { const a = im.before[rl][p]; const b = im.after[rl][p]; return h('td', {}, a === b ? String(a) : a + ' → ' + b); })))))));
    } catch (e) { result.replaceChildren(h('p', { class: 'ac-bad', role: 'alert' }, failText(e))); }
  };
  out.replaceChildren(
    h('div', { class: 'ac-cards' }, card('Features in the code', t.features), card('Plan-controlled (school)', t.planControlled), card('Always open (school)', t.alwaysOpen, 'never locked by a plan'),
      card('Coaching', t.coaching, 'own entitlements, not school plans'), card('Owner only', t.protected, 'never delegable'), card('Actions', t.distinctActions, 'kinds of action, counted apart')),
    health, h('h3', {}, 'Counts by plan'), counts,
    h('h3', {}, 'All features'),
    h('div', { class: 'ac-row' }, h('input', { type: 'search', placeholder: 'Search by name, ID or group', 'aria-label': 'Search features', oninput: (ev) => { q = ev.target.value; draw(); } }),
      sel('Where', Object.entries(SURFACE), (v) => { surface = v; }), sel('Minimum plan', [...PLANS.map((p) => [p, PLAN_NAME[p]]), ['none', 'No plan (always open or coaching)']], (v) => { plan = v; }),
      sel('Role', roles.map((r) => [r, r]), (v) => { role = v; }), sel('Notes', [['protected', 'Owner only'], ['mandatory', 'Always on'], ['financial', 'Financial data'], ['personal', 'Personal data'], ['health', 'Health data'], ['biometric', 'Biometric data'], ['security', 'Security']], (v) => { flag = v; })),
    shown, list,
    h('div', { class: 'ac-box' }, h('b', {}, 'Check a plan change (nothing is saved)'), h('p', { class: 'muted' }, 'Choose a feature and the plan it would move to. The server checks the fixed rules (no student or parent portal on Light, owner-only screens stay owner only, always-open screens stay open, coaching keeps its own model, a screen never opens before the screen it is part of) and shows the counts before and after. Nothing is saved or published.'),
      h('div', { class: 'ac-row' }, fSel, pSel, h('button', { type: 'button', class: 'btn', onclick: add }, 'Add')), chosen, h('div', { class: 'ac-row' }, h('button', { type: 'button', class: 'btn gold', onclick: check }, 'Check these changes'), h('button', { type: 'button', class: 'btn', onclick: () => { changes.clear(); drawChosen(); result.replaceChildren(); } }, 'Clear')), result));
  draw();
  // SA-M02: the same screen gets three more tabs: Draft and publish, Role eligibility, History.
  const cat = h('div', {}, ...out.childNodes); const panes = { catalogue: cat, ...policyTabs({ h, c, call, failText }), ...lifecycleTabs({ h, c, call, failText }), ...releaseTabs({ h, call, failText }) };
  const TABS = [['catalogue', 'Catalogue'], ['draft', 'Draft and publish'], ['roles', 'Role eligibility'], ['history', 'History'], ['exceptions', 'Exceptions'], ['states', 'Feature states'], ['release', 'Release']];
  let tab = 'catalogue'; try { tab = sessionStorage.getItem('aziz-acc-tab') || 'catalogue'; } catch { /* storage may be blocked */ } if (!panes[tab]) tab = 'catalogue';
  const bar = h('div', { class: 'ac-tabs', role: 'tablist', 'aria-label': 'Feature catalogue sections' });
  const pick = (k) => { tab = k; try { sessionStorage.setItem('aziz-acc-tab', k); } catch { /* ok */ }
    for (const b of bar.children) { const on = b.dataset.k === k; b.setAttribute('aria-selected', String(on)); b.className = 'btn' + (on ? ' gold' : ''); b.tabIndex = on ? 0 : -1; }
    for (const [pk, node] of Object.entries(panes)) node.hidden = pk !== k; };
  for (const [k, l] of TABS) bar.append(h('button', { type: 'button', class: 'btn', role: 'tab', 'data-k': k, onclick: () => pick(k) }, l));
  out.replaceChildren(bar, ...Object.values(panes)); pick(tab);
}
