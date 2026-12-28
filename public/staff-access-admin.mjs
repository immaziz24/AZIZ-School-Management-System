// Super Admin: Internal staff (Access Control PDF 05, SA-M04, ACC146-ACC153). People and their role presets, invitations with an end date,
// suspend / revoke / restore, individual grants and emergency access, the role catalogue, and the audit search. Everything goes through the
// server function adminStaffAccess; the founder's own actions ask for no reason. Server text is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const fns = getFunctions(app, 'asia-south1');
const call = async (name, data) => (await httpsCallable(fns, name)(data || {})).data;
const failText = (e) => { const m = String((e && e.message) || ''); if (/RECENT_LOGIN/.test(m)) return 'For safety, this needs a sign-in from the last 10 minutes. Sign out, sign in again, and try again.';
  return m && !/^internal$/i.test(m) ? m.replace(/^FirebaseError:\s*/, '') : 'Something went wrong. Try again.'; };
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const STATUS = { active: 'Active', suspended: 'Suspended', revoked: 'Revoked' };
const STYLE = '.sa-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.4rem 0 1rem}.sa-tabs .btn{width:auto}.sa-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}'
  + '.sa-row input,.sa-row select{width:auto}.sa-row input[type=text],.sa-row input[type=search],.sa-row input[type=email]{flex:1 1 18rem;min-width:14rem}.sa-box{border:1px solid var(--line);border-radius:8px;padding:.8rem 1rem;margin:.8rem 0}'
  + '.sa-ok{color:#8fe0ae}.sa-bad{color:#ffb4ad}.sa-mono{font-family:ui-monospace,monospace;font-size:.85em}.sa-wrap{overflow:auto}';

export async function viewStaffAccess({ h, show, lastLogins }) {
  const out = h('div', {}, h('p', { class: 'muted' }, 'Loading.'));
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Internal staff'), h('p', { class: 'muted' }, 'AZIZ employees who help run the platform. Each person has one role with a fixed list of what they may do. Nothing here opens a school\'s own records; support passes are given separately.'), out));
  let C; let L;
  try { [C, L] = await Promise.all([call('adminStaffAccess', { action: 'catalogue' }), call('adminStaffAccess', { action: 'list' })]); } catch (e) { out.replaceChildren(h('p', { class: 'sa-bad', role: 'alert' }, failText(e))); return; }
  const founder = C.you.founder; const roleKeys = Object.keys(C.roles).filter((r) => r !== 'founder');
  const msg = h('p', { role: 'status', class: 'muted' }); const say = (t, ok) => { msg.textContent = t || ''; msg.className = ok === false ? 'sa-bad' : ok ? 'sa-ok' : 'muted'; };
  const table = (label, head, rows) => h('div', { class: 'sa-wrap', tabindex: '0', role: 'region', 'aria-label': label }, h('table', {}, h('thead', {}, h('tr', {}, ...head.map((x) => h('th', {}, x)))), h('tbody', {}, ...rows)));
  const reload = async () => { try { L = await call('adminStaffAccess', { action: 'list' }); } catch (e) { say(failText(e), false); } drawPeople(); fillGrantFor(); };
  const act = async (body, done) => { say('Working.'); try { const r = await call('adminStaffAccess', body); if (r.ok === false) { say('Not allowed: ' + r.errors.map((x) => x.detail).join(' '), false); return null; } say(done, true); await reload(); return r; } catch (e) { say(failText(e), false); return null; } };
  const roleSelect = (label, value) => h('select', { 'aria-label': label }, ...roleKeys.map((k) => h('option', { value: k, selected: k === value }, C.roles[k].label)));
  const opSelect = () => h('select', { 'aria-label': 'Operation' }, h('option', { value: '' }, 'Choose what to allow'),
    ...[...new Set(Object.values(C.ops).map((o) => o.area))].filter((a) => a !== 'Founder only').map((area) => h('optgroup', { label: area }, ...Object.entries(C.ops).filter(([, o]) => o.area === area).map(([k, o]) => h('option', { value: k }, o.label + (o.sensitive ? ' (sensitive: up to 7 days)' : ''))))));

  // ---- People (ACC146, ACC148, ACC149) ---------------------------------------------------------------------------------------------------
  const people = h('div', {});
  function drawPeople() {
    const rows = L.people.map((m) => {
      const ll = lastLogins && lastLogins[m.uid];
      const grants = m.grants.filter((g) => ['active', 'scheduled'].includes(g.state));
      return h('tr', {}, h('td', {}, m.email, h('div', { class: 'muted' }, ll ? 'Last sign-in ' + when(ll.ms) + (ll.mfa === null ? '' : ll.mfa ? ' · second factor on' : ' · no second factor') : 'No sign-in recorded')),
        h('td', {}, founder && m.status === 'active' ? roleSelect('Role for ' + m.email, m.role) : m.roleLabel), h('td', { class: m.status === 'active' ? 'sa-ok' : 'sa-bad' }, STATUS[m.status] || m.status),
        h('td', {}, grants.length ? h('ul', {}, ...grants.map((g) => h('li', {}, (g.emergency ? 'EMERGENCY: ' : '') + g.label + (g.institutionId ? ' for ' + g.institutionId : '') + ' until ' + when(g.endMs) + ' ',
          founder ? h('button', { type: 'button', class: 'btn sm red', onclick: () => act({ action: 'grant-revoke', id: g.id }, 'Grant ended.') }, 'End') : null))) : h('span', { class: 'muted' }, 'None')),
        h('td', {}, ...(founder ? [
          m.status === 'active' ? h('button', { type: 'button', class: 'btn sm', onclick: (ev) => { const sel = ev.target.closest('tr').querySelector('select'); if (sel.value !== m.role) act({ action: 'set-role', staffUid: m.uid, role: sel.value }, 'Role changed.'); else say('Choose a different role first.', false); } }, 'Save role') : null,
          m.status === 'active' ? h('button', { type: 'button', class: 'btn sm', onclick: () => { grantFor.value = m.uid; grantBox.scrollIntoView({ behavior: 'smooth' }); } }, 'Give a grant') : null,
          m.status === 'active' ? h('button', { type: 'button', class: 'btn sm', onclick: () => { if (confirm('Suspend ' + m.email + '? They are signed out at once and can be restored later.')) act({ action: 'set-status', staffUid: m.uid, status: 'suspended' }, 'Suspended and signed out.'); } }, 'Suspend') : null,
          m.status !== 'revoked' ? h('button', { type: 'button', class: 'btn sm red', onclick: () => { if (confirm('Revoke ' + m.email + '? They lose all access at once. Their past actions stay in the audit log.')) act({ action: 'set-status', staffUid: m.uid, status: 'revoked' }, 'Revoked and signed out.'); } }, 'Revoke') : null,
          m.status !== 'active' ? h('button', { type: 'button', class: 'btn sm', onclick: () => act({ action: 'set-status', staffUid: m.uid, status: 'active' }, 'Restored.') }, 'Restore') : null] : [])));
    });
    const email = h('input', { type: 'email', 'aria-label': 'Email address', placeholder: 'Email address (they sign in at /admin with it)' }); const role = roleSelect('Role', 'support');
    const days = h('input', { type: 'number', min: '1', max: '14', value: '7', 'aria-label': 'Days the invitation stays open' });
    const inv = L.invites.map((i) => h('tr', {}, h('td', {}, i.email), h('td', {}, i.roleLabel), h('td', { class: i.status === 'invited' ? '' : 'sa-bad' }, i.status === 'invited' ? 'Open until ' + when(i.expiresMs) : i.status === 'expired' ? 'Expired' : 'Cancelled'),
      h('td', {}, founder && i.status === 'invited' ? h('button', { type: 'button', class: 'btn sm red', onclick: () => act({ action: 'invite-cancel', email: i.email }, 'Invitation cancelled.') }, 'Cancel') : null,
        founder && i.status !== 'invited' ? h('button', { type: 'button', class: 'btn sm', onclick: () => act({ action: 'invite', email: i.email, role: i.role, days: 7 }, 'Invited again for 7 days.') }, 'Invite again') : null)));
    people.replaceChildren(
      founder ? h('div', { class: 'sa-box' }, h('b', {}, 'Invite a staff member'), h('div', { class: 'sa-row' }, email, role, h('label', {}, 'Open for ', days, ' days')),
        h('button', { type: 'button', class: 'btn gold', onclick: () => act({ action: 'invite', email: email.value, role: role.value, days: Number(days.value) }, 'Invitation saved. Ask them to sign in at /admin before it ends.') }, 'Invite')) : null,
      h('h3', {}, 'Staff'), rows.length ? table('Staff', ['Person', 'Role', 'Status', 'Extra grants', ''], rows) : h('p', { class: 'muted' }, 'No staff yet.'),
      h('h3', {}, 'Invitations'), inv.length ? table('Invitations', ['Email', 'Role', 'Status', ''], inv) : h('p', { class: 'muted' }, 'No open invitations.'),
      founder ? grantBox : null, msg);
  }
  const grantFor = h('select', { 'aria-label': 'Staff member' }); const grantOp = opSelect(); const grantInst = h('input', { type: 'text', 'aria-label': 'Only for this school (optional)', placeholder: 'Only for this school or centre ID (optional)' });
  const grantDays = h('input', { type: 'number', min: '1', max: '90', value: '7', 'aria-label': 'Days' }); const grantHours = h('input', { type: 'number', min: '1', max: '4', value: '2', 'aria-label': 'Hours (emergency)' });
  const grantNote = h('input', { type: 'text', maxlength: '200', 'aria-label': 'Note (optional)', placeholder: 'Note (optional)' });
  const grantBox = h('div', { class: 'sa-box' }, h('b', {}, 'Give one person one extra permission'),
    h('p', { class: 'muted' }, 'One operation, for a set time, optionally for one school only. Founder-only work (publishing, approvals, staff, payment keys, the founder account) is never given. Nobody can give themselves anything.'),
    h('div', { class: 'sa-row' }, grantFor, grantOp), h('div', { class: 'sa-row' }, grantInst, h('label', {}, 'Days ', grantDays), grantNote),
    h('div', { class: 'sa-row' }, h('button', { type: 'button', class: 'btn gold', onclick: () => act({ action: 'grant', staffUid: grantFor.value, op: grantOp.value, institutionId: grantInst.value.trim(), days: Number(grantDays.value), note: grantNote.value }, 'Grant given.') }, 'Give grant')),
    h('div', { class: 'sa-row' }, h('label', {}, 'Emergency access for ', grantHours, ' hours'), h('button', { type: 'button', class: 'btn red', onclick: () => { if (confirm('Give emergency access? It ends by itself after the hours chosen, and an alert is raised.')) act({ action: 'break-glass', staffUid: grantFor.value, op: grantOp.value, institutionId: grantInst.value.trim(), hours: Number(grantHours.value), note: grantNote.value }, 'Emergency access given.'); } }, 'Give emergency access')));
  const fillGrantFor = () => grantFor.replaceChildren(h('option', { value: '' }, 'Choose a staff member'), ...L.people.filter((m) => m.status === 'active').map((m) => h('option', { value: m.uid }, m.email + ' (' + m.roleLabel + ')')));

  // ---- Roles (ACC147) ------------------------------------------------------------------------------------------------------------------
  const roles = h('div', {}, h('p', { class: 'muted' }, 'What each role may do. Founder-only work cannot be part of any staff role or grant.'),
    table('Roles and what they may do', ['What', ...Object.keys(C.roles).map((k) => C.roles[k].label)], Object.entries(C.ops).map(([op, o]) => h('tr', {}, h('td', {}, o.label, h('div', { class: 'muted' }, o.area + (o.sensitive ? ' · sensitive' : ''))),
      ...Object.keys(C.roles).map((k) => h('td', { class: C.roles[k].ops.includes(op) ? 'sa-ok' : 'muted' }, C.roles[k].ops.includes(op) ? '✓' : '—'))))));

  // ---- Audit (ACC151, ACC153) ------------------------------------------------------------------------------------------------------------
  const audit = h('div', {}); const canAudit = founder || (C.you.ops || []).includes('audit.view');
  const aAct = h('input', { type: 'search', 'aria-label': 'Action starts with', placeholder: 'Action starts with (staff-, acc-, support-)' }); const aTgt = h('input', { type: 'search', 'aria-label': 'School or centre ID', placeholder: 'School or centre ID' });
  const aFrom = h('input', { type: 'date', 'aria-label': 'From' }); const aTo = h('input', { type: 'date', 'aria-label': 'To' }); const aOut = h('div', {}); const aMsg = h('p', { role: 'status', class: 'muted' });
  const q = () => ({ action: 'audit', actionPrefix: aAct.value.trim(), target: aTgt.value.trim(), fromDate: aFrom.value, toDate: aTo.value, limit: 200 });
  async function search() {
    aMsg.textContent = 'Searching.';
    try { const r = await call('adminStaffAccess', q()); aMsg.textContent = r.items.length + ' entries, newest first' + (founder ? '.' : ' (emails partly hidden).');
      aOut.replaceChildren(table('Audit entries', ['When', 'Action', 'Who', 'Role', 'Target', 'Outcome', 'Detail'], r.items.map((x) => h('tr', {}, h('td', {}, when(x.atMs)), h('td', {}, x.action), h('td', {}, x.actor), h('td', {}, x.actorRole || '—'), h('td', {}, x.target || '—'), h('td', {}, x.outcome),
        h('td', {}, h('details', {}, h('summary', {}, 'Show'), h('div', { class: 'sa-mono' }, x.detail), x.correlationId ? h('div', { class: 'muted' }, 'Correlation ' + x.correlationId) : null, x.reason ? h('div', {}, 'Reason: ' + x.reason) : null))))),
        r.exportOk ? h('button', { type: 'button', class: 'btn', onclick: exportCsv }, 'Export these as CSV') : h('p', { class: 'muted' }, 'You may read the log but not export it.')); }
    catch (e) { aMsg.textContent = failText(e); }
  }
  async function exportCsv() {
    try { const r = await call('adminStaffAccess', { ...q(), export: true }); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv' })); a.download = 'aziz-audit.csv'; a.click(); aMsg.textContent = 'Exported ' + r.rows + ' entries. The export itself is in the log.'; }
    catch (e) { aMsg.textContent = failText(e); }
  }
  audit.replaceChildren(...(canAudit ? [h('p', { class: 'muted' }, 'The audit log is permanent: nobody can change or delete an entry. Searching it changes nothing.'), h('div', { class: 'sa-row' }, aAct, aTgt), h('div', { class: 'sa-row' }, h('label', {}, 'From ', aFrom), h('label', {}, 'To ', aTo), h('button', { type: 'button', class: 'btn', onclick: search }, 'Search')), aMsg, aOut]
    : [h('p', { class: 'muted' }, 'You need the audit permission to read the log.')]));

  // ---- tabs ---------------------------------------------------------------------------------------------------------------------------
  const panes = { people, roles, audit }; const TABS = [['people', 'People'], ['roles', 'Roles'], ['audit', 'Audit log']];
  let tab = 'people'; try { tab = sessionStorage.getItem('aziz-staff-tab') || 'people'; } catch { /* storage blocked */ } if (!panes[tab]) tab = 'people';
  const bar = h('div', { class: 'sa-tabs', role: 'tablist', 'aria-label': 'Staff sections' });
  const pick = (k) => { tab = k; try { sessionStorage.setItem('aziz-staff-tab', k); } catch { /* ok */ } for (const b of bar.children) { const on = b.dataset.k === k; b.setAttribute('aria-selected', String(on)); b.className = 'btn' + (on ? ' gold' : ''); } for (const [pk, n] of Object.entries(panes)) n.hidden = pk !== k; };
  for (const [k, l] of TABS) bar.append(h('button', { type: 'button', class: 'btn', role: 'tab', 'data-k': k, onclick: () => pick(k) }, l));
  fillGrantFor(); drawPeople(); out.replaceChildren(bar, ...Object.values(panes)); pick(tab);
}
