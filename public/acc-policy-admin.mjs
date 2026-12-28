// Super Admin: Draft and publish, Role eligibility and History tabs of the Feature catalogue (Access Control PDF 05, SA-M02, ACC126-ACC135).
// Publishing records an approved, versioned policy. It does not change what live schools can open yet: that is switched on in a later release,
// after the owner's approval (PDF 05: never change actual plan availability during the initial build). Server text is shown as plain text.
const PLANS = ['light', 'starter', 'elite', 'growth']; const PLAN_NAME = { light: 'Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const WHO = { 'school-owner': 'in the school owner\'s panel', 'school-teacher': 'in the school teacher\'s panel', 'school-portal': 'in the student and parent portal' };
const ROLE_NAME = { owner: 'School owner', principal: 'Principal', teacher: 'Teacher', accountant: 'Fee office', office: 'Admission office', staff: 'Staff', student: 'Student', parent: 'Parent', admission: 'Admission office' };
const OFFER = { on: 'On by default', view: 'Look only by default', off: 'Off by default (owner can switch on)', none: 'Not offered on any school' };
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export function policyTabs({ h, c, call, failText }) {
  const byId = new Map(c.entries.map((e) => [e.id, e]));
  const nameOf = (id) => { const e = byId.get(id); return e ? e.label + (WHO[e.surface] ? ' (' + WHO[e.surface] + ')' : '') : id; };
  const panes = { draft: h('div', {}), roles: h('div', {}), history: h('div', {}) };
  let P = null; let draft = null; let busy = false;
  const msgs = { draft: h('p', { role: 'status', class: 'muted' }), roles: h('p', { role: 'status', class: 'muted' }), history: h('p', { role: 'status', class: 'muted' }) };
  const say = (t, ok) => { for (const m of Object.values(msgs)) { m.textContent = t || ''; m.className = ok === false ? 'ac-bad' : ok ? 'ac-ok' : 'muted'; } };
  const table = (head, rows) => h('div', { class: 'ac-wrap', tabindex: '0', role: 'region', 'aria-label': 'Table' }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows)));
  async function load() { try { P = await call('adminAccPolicy', { action: 'get' }); draft = { features: { ...P.draft.features }, templates: JSON.parse(JSON.stringify(P.draft.templates || {})) }; } catch (e) { P = null; say(failText(e), false); } drawAll(); }
  const changed = () => P && JSON.stringify(draft) !== JSON.stringify({ features: P.draft.features, templates: P.draft.templates || {} });
  async function save() {
    if (busy) return; busy = true; say('Saving the draft.');
    try { const r = await call('adminAccPolicy', { action: 'draft-save', features: draft.features, templates: draft.templates, draftRevision: P.draft.draftRevision });
      if (r.saved === false) { say('Not saved: ' + r.check.errors.map((x) => nameOf(x.feature) + ': ' + x.detail).join('; '), false); } else { P = r; draft = { features: { ...P.draft.features }, templates: JSON.parse(JSON.stringify(P.draft.templates || {})) }; say('Draft saved (draft version ' + P.draft.draftRevision + '). Nothing is published.', true); } }
    catch (e) { say(failText(e), false); if (/aborted/.test(String(e.code))) await load(); }
    busy = false; drawAll();
  }
  // ---- Draft and publish (ACC126-ACC130) ---------------------------------------------------------------------------------------------------
  const preview = h('div', {});
  async function check() {
    preview.replaceChildren(h('p', { class: 'muted' }, 'Checking against the real schools.'));
    try {
      const r = await call('adminAccPolicy', { action: 'preview', features: draft.features, templates: draft.templates });
      if (!r.check.ok) { preview.replaceChildren(h('p', { class: 'ac-bad' }, '✗ This draft cannot be published:'), h('ul', {}, ...r.check.errors.map((x) => h('li', {}, nameOf(x.feature) + ': ' + x.detail)))); return; }
      const im = r.impact; const co = r.counts;
      preview.replaceChildren(h('p', { class: 'ac-ok' }, '✓ The draft passes every check. Nothing was saved.'),
        h('h4', {}, 'Screens a role can be given, by plan'), table(['Role', ...PLANS.map((p) => PLAN_NAME[p])], ['owner', 'principal', 'teacher', 'student', 'parent'].map((rl) => h('tr', {}, h('td', {}, ROLE_NAME[rl]), ...PLANS.map((p) => { const a = co.before[rl][p]; const b = co.after[rl][p]; return h('td', {}, a === b ? String(a) : a + ' → ' + b); })))),
        h('h4', {}, 'Schools (' + im.schools.length + (im.complete ? '' : ' of more: only the first ' + im.limit + ' were read') + '): ' + im.affected + ' would change'),
        table(['School', 'Plan', 'Would open', 'Would close', 'Owner\'s own switches for these', 'Note'], im.schools.map((s) => h('tr', {}, h('td', {}, s.name), h('td', {}, s.plan + (s.gate === 'no plan lock' ? ' (no plan lock)' : '')),
          h('td', {}, s.gains.map(nameOf).join(', ') || '—'), h('td', { class: s.loses.length ? 'ac-bad' : '' }, s.loses.map(nameOf).join(', ') || '—'), h('td', {}, s.grants.join(', ') || '—'), h('td', {}, s.grandfathered || '')))),
        im.grandfathered.length ? h('p', { class: 'muted' }, 'Not moved by plan changes today (no plan lock or their own contract): ' + im.grandfathered.map((g) => g.name + ' — ' + g.why).join('; ') + '.') : null);
    } catch (e) { preview.replaceChildren(h('p', { class: 'ac-bad' }, failText(e))); }
  }
  const movable = c.entries.filter((e) => e.model === 'plan').sort((a, b) => a.label.localeCompare(b.label));
  const schoolFeats = c.entries.filter((e) => e.institutions.includes('school')).sort((a, b) => a.label.localeCompare(b.label));
  const grouped = (list, label) => h('select', { 'aria-label': label }, h('option', { value: '' }, 'Choose a feature'),
    ...Object.keys(WHO).map((sf) => h('optgroup', { label: 'Features ' + WHO[sf] }, ...list.filter((e) => e.surface === sf).map((e) => h('option', { value: e.id }, e.label + ' — ' + WHO[sf] + (e.minPlan ? ' (today: ' + PLAN_NAME[e.minPlan] + ' and above)' : ''))))));
  function drawDraft() {
    const pane = panes.draft;
    if (!P) { pane.replaceChildren(msgs.draft, h('button', { type: 'button', class: 'btn', onclick: load }, 'Try again')); return; }
    const fSel = grouped(movable, 'Feature to move'); const pSel = h('select', { 'aria-label': 'New minimum plan' }, h('option', { value: '' }, 'Choose the new plan'), ...PLANS.map((p) => h('option', { value: p }, 'From ' + PLAN_NAME[p] + ' and above')));
    const rFeat = grouped(schoolFeats.filter((e) => !e.protected), 'Feature for a role offer'); const rRole = h('select', { 'aria-label': 'Role' }, h('option', { value: '' }, 'Choose a feature first')); const rVal = h('select', { 'aria-label': 'Offer' }, ...Object.entries(OFFER).map(([v, l]) => h('option', { value: v }, l)));
    rFeat.addEventListener('change', () => { const e = byId.get(rFeat.value); rRole.replaceChildren(h('option', { value: '' }, e ? 'Choose a role' : 'Choose a feature first'), ...(e ? Object.keys(e.roles).filter((r) => r !== 'owner') : []).map((r) => h('option', { value: r }, ROLE_NAME[r] || r))); });
    const rows = Object.entries(draft.features).map(([id, ch]) => { const e = byId.get(id) || { roles: {} };
      const parts = []; if ('minPlan' in ch) parts.push('plan ' + (PLAN_NAME[e.minPlan] || 'always open') + ' → ' + (PLAN_NAME[ch.minPlan] || 'always open'));
      if (ch.roles) for (const [r, v] of Object.entries(ch.roles)) if (v !== e.roles[r]) parts.push((ROLE_NAME[r] || r) + ': ' + OFFER[v]);
      return h('li', {}, nameOf(id) + ': ' + (parts.join('; ') || 'no change') + ' ', h('button', { type: 'button', class: 'btn sm red', onclick: () => { delete draft.features[id]; drawDraft(); } }, 'Remove')); });
    const tRows = Object.entries(draft.templates || {}).flatMap(([role, m]) => Object.entries(m || {}).map(([k, v]) => h('li', {}, 'New schools, ' + (ROLE_NAME[role] || role) + ': ' + k + ' → ' + (v === true ? 'On' : v === false ? 'Off' : 'Look only') + ' ',
      h('button', { type: 'button', class: 'btn sm red', onclick: () => { delete draft.templates[role][k]; if (!Object.keys(draft.templates[role]).length) delete draft.templates[role]; drawDraft(); } }, 'Remove'))));
    const eff = h('input', { type: 'date', 'aria-label': 'Start date', value: today(), min: today() });
    const tr = h('select', { 'aria-label': 'Existing customers' }, h('option', { value: 'renewal' }, 'Schools already paying keep their current access until they renew'), h('option', { value: 'immediate' }, 'Everyone follows it from the start date'));
    const note = h('input', { type: 'text', maxlength: '300', placeholder: 'Note for the history (optional)', 'aria-label': 'Note (optional)' });
    const publish = async () => {
      if (changed()) { say('Save the draft first, then publish.', false); return; }
      if (!confirm('Publish version ' + (P.latestRevision + 1) + '? It is recorded and versioned, and you can go back to an earlier version at any time. It does not change what live schools can open yet.')) return;
      busy = true; say('Publishing.');
      try { P = await call('adminAccPolicy', { action: 'publish', revision: P.latestRevision, draftRevision: P.draft.draftRevision, effectiveDate: eff.value, transition: tr.value, reason: note.value });
        draft = { features: { ...P.draft.features }, templates: JSON.parse(JSON.stringify(P.draft.templates || {})) }; say('Published version ' + P.latestRevision + '. In force now: version ' + P.inForce.revision + '.', true); }
      catch (e) { say(/RECENT_LOGIN/.test(String(e.message)) ? 'For safety, publishing needs a sign-in from the last 10 minutes. Sign out, sign in again, and publish.' : failText(e), false); if (/aborted/.test(String(e.code))) await load(); }
      busy = false; drawAll();
    };
    pane.replaceChildren(
      h('div', { class: 'ac-box' }, h('b', {}, 'What publishing does'), h('p', {}, 'Publishing records an approved, numbered version of which plan includes which feature and which roles may be offered it. ',
        h('b', {}, 'It does not change what any school can open yet.'), ' That is switched on in a later release, after your approval. You can always go back to an earlier version.'),
        h('p', { class: 'muted' }, 'Published: version ' + P.latestRevision + ' · in force now: version ' + P.inForce.revision + (P.inForce.effectiveAtMs ? ' (since ' + when(P.inForce.effectiveAtMs) + ')' : ' (the registry as audited)') + ' · draft ' + (P.draft.unpublished || changed() ? 'has changes not published' : 'is the same as the published version') + '.')),
      h('h4', {}, 'Move a feature to another plan'), h('div', { class: 'ac-row' }, fSel, pSel, h('button', { type: 'button', class: 'btn', onclick: () => { if (!fSel.value || !pSel.value) { say('Choose a feature and the new plan first.', false); return; } draft.features[fSel.value] = { ...(draft.features[fSel.value] || {}), minPlan: pSel.value }; drawDraft(); } }, 'Add to draft')),
      h('h4', {}, 'Change what a role is offered (on every school)'), h('div', { class: 'ac-row' }, rFeat, rRole, rVal, h('button', { type: 'button', class: 'btn', onclick: () => { const e = byId.get(rFeat.value); if (!e || !rRole.value) return;
        const cur = draft.features[e.id] || {}; draft.features[e.id] = { ...cur, roles: { ...(cur.roles || e.roles), [rRole.value]: rVal.value } }; drawDraft(); } }, 'Add to draft')),
      h('p', { class: 'muted' }, '"Not offered" removes a role from a feature on every school; it can never add a role the code does not support. Each school owner still chooses per role and per person in Role permissions.'),
      h('h4', {}, 'The draft'), rows.length || tRows.length ? h('ul', { style: 'line-height:2.2' }, ...rows, ...tRows) : h('p', { class: 'muted' }, 'No changes in the draft.'),
      h('div', { class: 'ac-row' }, h('button', { type: 'button', class: 'btn', onclick: check }, 'Check against the real schools'), P.you.canDraft ? h('button', { type: 'button', class: 'btn gold', disabled: busy, onclick: save }, 'Save draft') : null,
        P.you.canDraft ? h('button', { type: 'button', class: 'btn', disabled: busy, onclick: async () => { if (!confirm('Throw away the draft and go back to the published version?')) return; busy = true; try { P = await call('adminAccPolicy', { action: 'discard', draftRevision: P.draft.draftRevision }); draft = { features: { ...P.draft.features }, templates: JSON.parse(JSON.stringify(P.draft.templates || {})) }; say('Draft reset to the published version.', true); } catch (e) { say(failText(e), false); } busy = false; drawAll(); } }, 'Discard draft') : null),
      msgs.draft, preview,
      P.you.founder ? h('div', { class: 'ac-box' }, h('b', {}, 'Publish the saved draft'), h('div', { class: 'ac-row' }, h('label', {}, 'Start date ', eff), tr), h('div', { class: 'ac-row' }, note), h('button', { type: 'button', class: 'btn gold', disabled: busy, onclick: publish }, 'Publish version ' + (P.latestRevision + 1)))
        : h('p', { class: 'muted' }, 'Only the founder can publish.'));
  }
  // ---- Role eligibility (ACC131, ACC132, ACC134) -----------------------------------------------------------------------------------------
  let rq = ''; let rsf = '';
  function drawRoles() {
    const pane = panes.roles; if (!P) { pane.replaceChildren(msgs.roles); return; }
    const offered = (e, r) => { const ch = draft.features[e.id]; return ch && ch.roles && ch.roles[r] ? ch.roles[r] : e.roles[r]; };
    const roleCols = ['owner', 'principal', 'teacher', 'accountant', 'student', 'parent'];
    const list = schoolFeats.filter((e) => (!rq || (e.label + ' ' + e.id).toLowerCase().includes(rq.toLowerCase())) && (!rsf || e.surface === rsf));
    const cell = (e, r) => { if (!(r in e.roles)) return h('td', { class: 'muted' }, '—'); const v = offered(e, r); const ch = v !== e.roles[r]; return h('td', { class: ch ? 'ac-ok' : '' }, (v === 'none' ? 'not offered' : v) + (ch ? ' (draft)' : '') + (e.protected && r === 'owner' ? ' · owner only' : '')); };
    const tpl = (role, keys) => h('details', {}, h('summary', {}, (ROLE_NAME[role] || role) + ': ' + keys.length + ' switches'),
      table(['Switch', 'New schools start with'], keys.map((k) => { const cur = (draft.templates[role] || {})[k]; const base = P.defaults[role][k]; const v = cur === undefined ? base : cur;
        const sel = h('select', { 'aria-label': role + ' ' + k, onchange: (ev) => { const x = ev.target.value === 'true' ? true : ev.target.value === 'false' ? false : 'view'; draft.templates[role] = { ...(draft.templates[role] || {}), [k]: x }; drawRoles(); } },
          ...[[true, 'On'], ['view', 'Look only'], [false, 'Off']].map(([val, l]) => h('option', { value: String(val), selected: String(v) === String(val) }, l)));
        return h('tr', {}, h('td', {}, k), h('td', {}, sel, cur !== undefined ? h('span', { class: 'ac-ok' }, ' (draft)') : null)); })));
    pane.replaceChildren(
      h('p', { class: 'muted' }, 'Which roles each feature can be offered to, on every school. The school owner still decides per role and per person in Role permissions; a global offer is only the ceiling. Change an offer in the Draft and publish tab.'),
      h('div', { class: 'ac-row' }, h('input', { type: 'search', placeholder: 'Search features', 'aria-label': 'Search features', value: rq, oninput: (ev) => { rq = ev.target.value; drawRoles(); pane.querySelector('input[type=search]').focus(); } }),
        h('select', { 'aria-label': 'Where', onchange: (ev) => { rsf = ev.target.value; drawRoles(); } }, h('option', { value: '' }, 'All screens'), ...Object.entries(WHO).map(([k, l]) => h('option', { value: k, selected: rsf === k }, l)))),
      table(['Feature', ...roleCols.map((r) => ROLE_NAME[r])], list.map((e) => h('tr', {}, h('td', {}, nameOf(e.id)), ...roleCols.map((r) => cell(e, r))))),
      h('div', { class: 'ac-box' }, h('b', {}, 'Coaching centres (their own model, not school plans)'), h('p', {}, 'Teacher menus (' + c.coaching.menus.length + '): ' + c.coaching.menus.join(', ') + '.'),
        h('p', {}, 'Individual controls for one teacher (' + c.coaching.controls.length + '): ' + c.coaching.controls.join(', ') + '.'), h('p', { class: 'muted' }, 'Tuition teachers run their own account, so there is nothing to switch.')),
      h('h4', {}, 'Role templates: what a NEW school starts with'), h('p', { class: 'muted' }, 'Schools that already exist keep the settings they have. A change here goes into the draft and is published with it.'),
      ...['principal', 'teacher', 'student', 'parent', 'accountant', 'admission'].map((r) => tpl(r, Object.keys(P.defaults[r]))),
      h('div', { class: 'ac-row' }, P.you.canDraft ? h('button', { type: 'button', class: 'btn gold', disabled: busy, onclick: save }, 'Save draft') : null), msgs.roles);
  }
  // ---- History (ACC129, ACC130) --------------------------------------------------------------------------------------------------------
  function drawHistory() {
    const pane = panes.history; if (!P) { pane.replaceChildren(msgs.history); return; }
    const back = async (n) => { if (!confirm('Go back to version ' + n + '? This publishes it again as a new version ' + (P.latestRevision + 1) + '; nothing is deleted.')) return; busy = true;
      try { P = await call('adminAccPolicy', { action: 'rollback', revision: P.latestRevision, toRevision: n }); draft = { features: { ...P.draft.features }, templates: JSON.parse(JSON.stringify(P.draft.templates || {})) }; say('Published version ' + P.latestRevision + ' (a copy of version ' + n + ').', true); }
      catch (e) { say(/RECENT_LOGIN/.test(String(e.message)) ? 'For safety, this needs a sign-in from the last 10 minutes. Sign out, sign in again, and try again.' : failText(e), false); }
      busy = false; drawAll(); };
    const rows = P.history.map((r) => h('tr', {}, h('td', {}, 'Version ' + r.revision + (r.revision === P.inForce.revision ? ' · in force' : r.effectiveAtMs > Date.now() ? ' · starts later' : '')), h('td', {}, when(r.publishedAtMs)), h('td', {}, when(r.effectiveAtMs)), h('td', {}, r.by),
      h('td', {}, r.changes + (r.changes === 1 ? ' feature change' : ' feature changes') + (r.templateRoles.length ? ', templates: ' + r.templateRoles.join(', ') : '')), h('td', {}, r.transition === 'immediate' ? 'everyone from the start date' : 'paying schools at renewal'),
      h('td', {}, r.rollbackOf != null ? 'copy of version ' + r.rollbackOf : (r.reason || '')), h('td', {}, P.you.founder && r.revision !== P.latestRevision ? h('button', { type: 'button', class: 'btn sm', onclick: () => back(r.revision) }, 'Go back to this') : '')));
    pane.replaceChildren(h('p', { class: 'muted' }, 'Every published version is kept and never edited. Going back publishes an earlier version again as a new number.'),
      rows.length ? table(['Version', 'Published', 'Starts', 'By', 'What', 'Existing customers', 'Note', ''], rows) : h('p', { class: 'muted' }, 'Nothing published yet. In force: the registry as audited (version 0).'),
      P.you.founder && P.latestRevision ? h('div', { class: 'ac-row' }, h('button', { type: 'button', class: 'btn', onclick: () => back(0) }, 'Go back to the registry as audited (version 0)')) : null, msgs.history);
  }
  function drawAll() { drawDraft(); drawRoles(); drawHistory(); }
  load();
  return panes;
}
