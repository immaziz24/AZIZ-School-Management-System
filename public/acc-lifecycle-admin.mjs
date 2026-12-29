// Super Admin: Exceptions and Feature states tabs of the Feature catalogue (Access Control PDF 05, SA-M03, ACC136-ACC145).
// Everything here is recorded, versioned and audited. It does not change what a live school can open yet, and it never changes a price,
// an invoice or a school's own switches. Server text is shown as plain text only.
const WHO = { 'school-owner': 'in the school owner\'s panel', 'school-teacher': 'in the school teacher\'s panel', 'school-portal': 'in the student and parent portal', 'coaching-teacher': 'in the coaching teacher\'s panel' };
const PLAN_NAME = { light: 'Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const ROLE_NAME = { owner: 'School owner', principal: 'Principal', teacher: 'Teacher', accountant: 'Fee office', student: 'Student', parent: 'Parent', admission: 'Admission office', staff: 'Staff' };
const STATUS = { requested: 'Waiting for approval', scheduled: 'Approved, starts later', active: 'Active', expired: 'Ended', revoked: 'Revoked', rejected: 'Rejected' };
const STATE = { active: 'On for everyone', beta: 'Early access (named schools)', trial: 'Trial (named schools)', maintenance: 'Maintenance: look only, no changes', disabled: 'Switched off', retired: 'Retired (records kept)' };
const LIMIT = { studentLimit: 'Students', staffLimit: 'Staff', storageMb: 'Storage (MB)' };
const day = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export function lifecycleTabs({ h, c, call, failText }) {
  const byId = new Map(c.entries.map((e) => [e.id, e]));
  const nameOf = (id) => { const e = byId.get(id); return e ? e.label + (WHO[e.surface] ? ' (' + WHO[e.surface] + ')' : '') : id; };
  const panes = { exceptions: h('div', {}), states: h('div', {}) };
  const table = (label, head, rows) => h('div', { class: 'ac-wrap', tabindex: '0', role: 'region', 'aria-label': label }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows)));
  const status = () => h('p', { role: 'status', class: 'muted' });
  const say = (node, t, ok) => { node.textContent = t || ''; node.className = ok === false ? 'ac-bad' : ok ? 'ac-ok' : 'muted'; };
  const lift = (e) => (/RECENT_LOGIN/.test(String(e && e.message)) ? 'For safety, this needs a sign-in from the last 10 minutes. Sign out, sign in again, and try again.' : failText(e));
  let you = { founder: false, canRequest: false };

  // ---- Exceptions (ACC136-ACC140) --------------------------------------------------------------------------------------------------------
  let inst = null; let list = { items: [], counts: {}, total: 0 }; let fStatus = ''; const exMsg = status();
  const detailBox = h('div', {}); const formBox = h('div', {}); const listBox = h('div', {}); const results = h('div', { class: 'ac-row' });
  async function find(q) {
    say(exMsg, 'Searching.');
    try { const r = await call('adminAccLifecycle', { action: 'search', q }); you = r.you; say(exMsg, r.results.length ? '' : 'No school or coaching centre found. Use its ID or the start of its name.', r.results.length ? undefined : false);
      results.replaceChildren(...r.results.map((x) => h('button', { type: 'button', class: 'btn sm', onclick: () => open(x.id) }, x.name + ' · ' + x.type + ' · ' + x.id))); }
    catch (e) { say(exMsg, failText(e), false); }
  }
  async function open(id) {
    say(exMsg, 'Opening.');
    try { const r = await call('adminAccLifecycle', { action: 'institution', id }); you = r.you; inst = r.institution; say(exMsg, ''); drawDetail(); drawForm(); await loadList(); }
    catch (e) { say(exMsg, failText(e), false); }
  }
  function drawDetail() {
    if (!inst) { detailBox.replaceChildren(); return; }
    const i = inst; const rows = [];
    if (i.type === 'school') {
      const roles = Object.keys(i.open);
      rows.push(table('Screens each role can open', ['Role', 'Today', 'With approved exceptions'], roles.map((r) => h('tr', {}, h('td', {}, ROLE_NAME[r] || r), h('td', {}, String(i.open[r])), h('td', {}, i.openWithExceptions[r] === i.open[r] ? String(i.open[r]) : i.open[r] + ' → ' + i.openWithExceptions[r])))));
      const lim = i.limits || {}; const use = i.usage || {};
      rows.push(h('p', {}, 'Students: ' + (use.students ?? '?') + (lim.studentLimit != null ? ' of ' + lim.studentLimit : '') + ' · active members: ' + (use.activeMembers ?? '?') + (lim.staffLimit != null ? ' (staff limit ' + lim.staffLimit + ')' : '') + (lim.storageMb != null ? ' · storage ' + lim.storageMb + ' MB' : '')));
      const op = i.ownerPolicy || {};
      rows.push(h('p', { class: 'muted' }, 'The school owner\'s own choices (shown apart; they are not global rights): principal settings ' + (op.principalSaved ? 'saved, ' + op.principalOff + ' switched off' : 'not changed') + ' · family portal ' + (op.familySaved ? 'saved' : 'not changed') + ' · role permissions ' + (op.rolePermissionsSaved ? 'saved' : 'not changed') + '.'));
    } else rows.push(h('p', { class: 'muted' }, i.note || ''));
    detailBox.replaceChildren(h('div', { class: 'ac-box' }, h('b', {}, i.name + ' '), h('span', { class: 'ac-mono' }, i.id),
      h('p', {}, (i.type === 'school' ? 'School' : 'Coaching or tuition') + ' · plan ' + (i.plan || 'none') + (i.type === 'school' ? (i.gate ? ' (counts as ' + PLAN_NAME[i.gate] + ')' : ' (no plan lock: trial, pending or older plan)') : '') + ' · billing ' + i.billingStatus + ' · plan policy version ' + i.contractRevision),
      ...rows));
  }
  function drawForm() {
    if (!inst) { formBox.replaceChildren(); return; }
    if (!you.canRequest) { formBox.replaceChildren(h('p', { class: 'muted' }, 'You can look, but only the founder or operations staff can ask for an exception.')); return; }
    const school = inst.type === 'school';
    const feats = c.entries.filter((e) => (school ? e.institutions.includes('school') && e.model === 'plan' && !e.protected : e.model === 'coaching-entitlement')).sort((a, b) => a.label.localeCompare(b.label));
    const type = h('select', { 'aria-label': 'Kind of exception' }, h('option', { value: 'feature' }, 'Open one feature'), school ? h('option', { value: 'limit' }, 'Raise one limit') : null);
    const fSel = h('select', { 'aria-label': 'Feature' }, h('option', { value: '' }, 'Choose a feature'), ...[...new Set(feats.map((e) => e.surface))].map((sf) => h('optgroup', { label: 'Features ' + (WHO[sf] || sf) },
      ...feats.filter((e) => e.surface === sf).map((e) => h('option', { value: e.id }, e.label + (e.minPlan ? ' (today: ' + PLAN_NAME[e.minPlan] + ' and above)' : ''))))));
    const rSel = h('select', { 'aria-label': 'Roles' }, h('option', { value: '' }, 'Every role of this feature'));
    fSel.addEventListener('change', () => { const e = byId.get(fSel.value); rSel.replaceChildren(h('option', { value: '' }, 'Every role of this feature'), ...(e ? Object.keys(e.roles) : []).map((r) => h('option', { value: r }, 'Only ' + (ROLE_NAME[r] || r)))); });
    const lSel = h('select', { 'aria-label': 'Limit' }, ...Object.entries(LIMIT).map(([k, l]) => h('option', { value: k }, l))); const lVal = h('input', { type: 'number', min: '1', step: '1', 'aria-label': 'New limit', placeholder: 'New limit' });
    const kind = h('select', { 'aria-label': 'Type' }, ...[['trial', 'Trial (up to 90 days)'], ['promotion', 'Promotion (up to 90 days)'], ['support', 'Support (up to 30 days)'], ['contract', 'Contract (up to 365 days)']].map(([v, l]) => h('option', { value: v }, l)));
    const start = h('input', { type: 'date', value: today(), min: today(), 'aria-label': 'Start date' }); const days = h('input', { type: 'number', min: '1', max: '365', value: '30', 'aria-label': 'Days' });
    const purpose = h('input', { type: 'text', maxlength: '300', 'aria-label': 'Purpose', placeholder: you.founder ? 'Purpose (optional)' : 'Purpose (needed)' });
    const featRow = h('div', { class: 'ac-row' }, fSel, rSel); const limRow = h('div', { class: 'ac-row', hidden: true }, lSel, lVal);
    type.addEventListener('change', () => { featRow.hidden = type.value !== 'feature'; limRow.hidden = type.value !== 'limit'; });
    const out = h('div', {}); const fMsg = status();
    const body = () => ({ institutionId: inst.id, type: type.value, feature: fSel.value, roles: rSel.value ? [rSel.value] : [], limit: lSel.value, value: Number(lVal.value), kind: kind.value, startDate: start.value, days: Number(days.value), purpose: purpose.value });
    const show = (r) => {
      if (!r.ok) { out.replaceChildren(h('p', { class: 'ac-bad' }, '✗ Not allowed:'), h('ul', {}, ...r.errors.map((e) => h('li', {}, e.detail)))); return; }
      const d = r.diff || {}; out.replaceChildren(h('p', { class: 'ac-ok' }, '✓ Allowed. Price and invoices stay the same.'),
        d.limit ? h('p', {}, LIMIT[d.limit] + ' limit would become ' + d.after + '.') : table('Before and after', ['Role', 'Today', 'With this exception', ''], Object.entries(d).map(([r, x]) => h('tr', {}, h('td', {}, ROLE_NAME[r] || r), h('td', {}, x.before ? 'Opens' : 'Closed'), h('td', {}, x.after ? 'Opens' : 'Closed'), h('td', { class: 'muted' }, x.needsOwnerSwitch ? 'The school owner still switches it on for this role' : '')))));
    };
    const go = async (action, extra) => { say(fMsg, 'Working.'); try { const r = await call('adminAccLifecycle', { action, ...body(), ...(extra || {}) }); show(r); say(fMsg, r.id ? (r.item.status === 'requested' ? 'Saved as a request, waiting for the founder.' : 'Saved: ' + STATUS[r.item.status] + '.') : '', !!r.id); if (r.id) { await open(inst.id); } } catch (e) { say(fMsg, lift(e), false); } };
    formBox.replaceChildren(h('div', { class: 'ac-box' }, h('b', {}, 'New exception for ' + inst.name), h('div', { class: 'ac-row' }, type, kind), featRow, limRow,
      h('div', { class: 'ac-row' }, h('label', {}, 'Start ', start), h('label', {}, 'Days ', days), purpose),
      h('div', { class: 'ac-row' }, h('button', { type: 'button', class: 'btn', onclick: () => go('check') }, 'Check'),
        you.founder ? h('button', { type: 'button', class: 'btn gold', onclick: () => { if (confirm('Approve this exception now? It is recorded; live access does not change yet.')) go('request', { approveNow: true }); } }, 'Approve now') : null,
        h('button', { type: 'button', class: 'btn', onclick: () => go('request') }, you.founder ? 'Save as a request' : 'Ask for approval')), fMsg, out));
  }
  async function loadList() {
    try { list = await call('adminAccLifecycle', { action: 'exceptions', institutionId: inst ? inst.id : '', status: fStatus }); you = list.you; } catch (e) { say(exMsg, failText(e), false); }
    drawList();
  }
  function drawList() {
    const act = async (action, x) => { try { await call('adminAccLifecycle', { action, id: x.id, ...(action === 'copy' ? { institutionId: inst ? inst.id : x.institutionId, startDate: today() } : {}) }); say(exMsg, 'Done.', true); if (inst) await open(inst.id); else await loadList(); } catch (e) { say(exMsg, lift(e), false); } };
    const rows = list.items.map((x) => h('tr', {}, h('td', {}, x.institutionName), h('td', {}, x.type === 'limit' ? LIMIT[x.limit] + ' → ' + x.value : nameOf(x.feature) + (x.roles.length ? ' · ' + x.roles.map((r) => ROLE_NAME[r] || r).join(', ') : '')),
      h('td', {}, x.kind), h('td', {}, day(x.startMs) + ' – ' + day(x.endMs)), h('td', { class: x.status === 'active' ? 'ac-ok' : '' }, STATUS[x.status] || x.status), h('td', {}, x.requestedByName + (x.copiedFrom ? ' (copy)' : '')), h('td', {}, x.purpose),
      h('td', {}, you.founder && x.status === 'requested' ? h('button', { type: 'button', class: 'btn sm gold', onclick: () => act('approve', x) }, 'Approve') : null,
        you.founder && x.status === 'requested' ? h('button', { type: 'button', class: 'btn sm', onclick: () => act('reject', x) }, 'Reject') : null,
        (you.canRevoke ?? you.canRequest) && ['requested', 'scheduled', 'active'].includes(x.status) ? h('button', { type: 'button', class: 'btn sm red', onclick: () => { if (confirm('Revoke it now? The school keeps its records.')) act('revoke', x); } }, 'Revoke') : null,
        you.canRequest && inst ? h('button', { type: 'button', class: 'btn sm', onclick: () => act('copy', x) }, 'Copy as new request') : null)));
    const filter = h('select', { 'aria-label': 'Status', onchange: (ev) => { fStatus = ev.target.value; loadList(); } }, h('option', { value: '' }, 'Every status'), ...Object.entries(STATUS).map(([k, l]) => h('option', { value: k, selected: fStatus === k }, l + (list.counts[k] ? ' (' + list.counts[k] + ')' : ''))));
    listBox.replaceChildren(h('h4', {}, inst ? 'Exceptions for ' + inst.name : 'All exceptions'), h('div', { class: 'ac-row' }, filter, inst ? h('button', { type: 'button', class: 'btn sm', onclick: () => { inst = null; drawDetail(); drawForm(); loadList(); } }, 'Show every school') : null),
      rows.length ? table('Exceptions', ['School', 'What', 'Type', 'Dates', 'Status', 'Asked by', 'Purpose', ''], rows) : h('p', { class: 'muted' }, 'No exceptions.'));
  }
  const q = h('input', { type: 'search', 'aria-label': 'School or coaching centre', placeholder: 'School ID (abcd-school), coaching ID (ins-…) or the start of the name' });
  panes.exceptions.replaceChildren(
    h('div', { class: 'ac-box' }, h('b', {}, 'What an exception is'), h('p', {}, 'One feature or one limit for one school or coaching centre, for a set number of days. It never changes the price or the invoices, and the school owner still switches it on for their staff. ',
      h('b', {}, 'It is recorded and checked, but it does not change what the school can open yet.'), ' That is switched on in a later release, after your approval.')),
    h('div', { class: 'ac-row' }, q, h('button', { type: 'button', class: 'btn', onclick: () => find(q.value) }, 'Find')), results, exMsg, detailBox, formBox, listBox);
  q.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') find(q.value); });
  loadList();

  // ---- Feature states (ACC141-ACC145) --------------------------------------------------------------------------------------------------
  let S = null; const stMsg = status();
  const allSorted = [...c.entries].sort((a, b) => a.label.localeCompare(b.label));
  const featSelect = (label, list2) => h('select', { 'aria-label': label }, h('option', { value: '' }, 'Choose a feature'), ...Object.keys(WHO).map((sf) => h('optgroup', { label: 'Features ' + WHO[sf] }, ...list2.filter((e) => e.surface === sf).map((e) => h('option', { value: e.id }, e.label)))));
  const ids = (t) => String(t || '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);
  async function loadStates() { try { S = await call('adminAccLifecycle', { action: 'states' }); you = S.you; } catch (e) { say(stMsg, failText(e), false); } drawStates(); }
  const run = async (body, done) => { say(stMsg, 'Publishing.'); try { S = await call('adminAccLifecycle', body); you = S.you; say(stMsg, done + ' (version ' + S.latestRevision + ').', true); } catch (e) { say(stMsg, lift(e), false); } drawStates(); };
  function drawStates() {
    const pane = panes.states; if (!S) { pane.replaceChildren(stMsg); return; }
    const nm = (id) => (S.names[id] || id);
    const rows = Object.entries(S.states).map(([id, s]) => h('tr', {}, h('td', {}, nameOf(id)), h('td', { class: s.security ? 'ac-bad' : '' }, STATE[s.state] + (s.security ? ' · emergency block' : '')),
      h('td', {}, s.tenants.map(nm).join(', ') || '—'), h('td', {}, s.stages.length ? s.stages.map((st, i) => 'Step ' + (i + 1) + (st.status === 'done' ? ' ✓' : '') + ': ' + st.tenants.map(nm).join(', ')).join(' · ') + (s.halted ? ' · STOPPED' : '') : '—'),
      h('td', {}, S.notices[id] || ''), h('td', {}, you.founder && s.stages.some((st) => st.status !== 'done') && !s.halted ? h('button', { type: 'button', class: 'btn sm', onclick: () => run({ action: 'rollout-advance', feature: id }, 'Next step added') }, 'Next step') : null,
        you.founder && s.stages.length && !s.halted ? h('button', { type: 'button', class: 'btn sm red', onclick: () => run({ action: 'rollout-halt', feature: id }, 'Rollout stopped') }, 'Stop rollout') : null,
        you.founder ? h('button', { type: 'button', class: 'btn sm', onclick: () => { if (confirm('Put ' + byId.get(id).label + ' back on for everyone?')) run(s.security ? { action: 'unblock', feature: id } : { action: 'state-set', feature: id, state: 'active' }, 'Back on for everyone'); } }, s.security ? 'Lift block' : 'Back on for everyone') : null)));
    // block
    const bF = featSelect('Feature to block', allSorted.filter((e) => !e.mandatory)); const bMode = h('select', { 'aria-label': 'Block' }, h('option', { value: 'writes' }, 'Pause changes (reading allowed)'), h('option', { value: 'all' }, 'Switch it off'));
    const bNote = h('input', { type: 'text', maxlength: '200', 'aria-label': 'Message for users (optional)', placeholder: 'Message for users (optional, no incident details)' });
    // set state
    const sF = featSelect('Feature', allSorted); const sState = h('select', { 'aria-label': 'State' }, ...Object.entries(STATE).map(([k, l]) => h('option', { value: k }, l)));
    const sTen = h('input', { type: 'text', 'aria-label': 'Schools now (IDs)', placeholder: 'Schools now: IDs, separated by commas' }); const sSteps = h('textarea', { rows: '3', 'aria-label': 'Rollout steps', placeholder: 'Later steps (optional): one line per step, IDs separated by commas' });
    const sNote = h('input', { type: 'text', maxlength: '200', 'aria-label': 'Message for users (optional)', placeholder: 'Message for users (optional)' });
    const hist = S.history.map((r) => h('tr', {}, h('td', {}, 'Version ' + r.revision + (r.revision === S.latestRevision ? ' · now' : '')), h('td', {}, when(r.publishedAtMs)), h('td', {}, r.action + (r.rollbackOf != null ? ' (back to ' + r.rollbackOf + ')' : '')), h('td', {}, r.count + ' not fully on'),
      h('td', {}, you.founder && r.revision !== S.latestRevision ? h('button', { type: 'button', class: 'btn sm', onclick: () => { if (confirm('Go back to version ' + r.revision + '? Emergency blocks in force now are kept.')) run({ action: 'states-rollback', toRevision: r.revision }, 'Back to version ' + r.revision); } }, 'Go back to this') : '')));
    pane.replaceChildren(
      h('div', { class: 'ac-box' }, h('b', {}, 'Feature states'), h('p', {}, 'Every feature is On for everyone unless it is listed below. Early access and trial need named schools, and their plan and the owner\'s switch still apply. Maintenance lets people look but not change. Retired keeps every record. ',
        h('b', {}, 'Changes are recorded as numbered versions; they do not change live screens yet.'), ' Account, recovery and navigation screens are never switched.')),
      rows.length ? table('Features not fully on', ['Feature', 'State', 'Schools', 'Rollout steps', 'What users are told', ''], rows) : h('p', { class: 'muted' }, 'Every feature is on for everyone.'),
      S.frozen && S.frozen.collections.length ? h('p', { class: 'ac-bad' }, 'Frozen in the database now: ' + S.frozen.collections.join(', ') + ' (' + (S.frozen.schoolsChanged + S.frozen.schoolsAlready) + ' schools; ' + S.frozen.schoolsWithoutBilling + ' without a billing record are not frozen).') : null,
      you.founder ? h('div', { class: 'ac-box' }, h('b', {}, 'Emergency block'), h('div', { class: 'ac-row' }, bF, bMode), h('div', { class: 'ac-row' }, bNote),
        h('p', { class: 'muted' }, 'Screens show the message and stop changes at once. For features with their own records, the database itself also refuses every change to those records, from any screen or app; reading always stays.'),
        h('button', { type: 'button', class: 'btn red', onclick: () => { if (!bF.value) { say(stMsg, 'Choose a feature first.', false); return; } const cols = (S.collectionsOf || {})[bF.value] || [];
          if (confirm('Block ' + byId.get(bF.value).label + ' now? An alert is raised and every school is told.\n\n' + (cols.length ? 'The database will refuse changes to: ' + cols.join(', ') + ' (in every school, whichever screen uses them).' : 'This feature has no records of its own, so the block works on the screens only.'))) run({ action: 'block', feature: bF.value, mode: bMode.value, notice: bNote.value }, 'Blocked'); } }, 'Block now')) : null,
      you.founder ? h('div', { class: 'ac-box' }, h('b', {}, 'Early access, trial, maintenance or retire'), h('div', { class: 'ac-row' }, sF, sState), h('div', { class: 'ac-row' }, sTen), sSteps, h('div', { class: 'ac-row' }, sNote),
        h('button', { type: 'button', class: 'btn gold', onclick: () => { if (!sF.value) { say(stMsg, 'Choose a feature first.', false); return; }
          run({ action: 'state-set', feature: sF.value, state: sState.value, tenants: ids(sTen.value), stages: String(sSteps.value).split('\n').map(ids).filter((x) => x.length).map((t) => ({ tenants: t })), notice: sNote.value }, 'Published'); } }, 'Publish')) : h('p', { class: 'muted' }, 'Only the founder changes feature states. Operations staff can stop a rollout.'),
      stMsg, h('h4', {}, 'History'), hist.length ? table('Feature state history', ['Version', 'Published', 'What', 'Features', ''], hist) : h('p', { class: 'muted' }, 'Nothing published yet.'));
  }
  loadStates();
  return panes;
}
