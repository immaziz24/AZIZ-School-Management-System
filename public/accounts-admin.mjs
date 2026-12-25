// Super Admin: personal AZIZ accounts (Account Centre Mark 05, ACC143-ACC150). Find a person, see the facts needed to help them,
// switch sign-in off or on, sign them out everywhere, send a password reset to their own email, remove a lost authenticator app,
// carry out a deletion request, set AZIZ-wide starting preferences, and read the account audit trail.
// The Super Admin is not asked to explain his own actions (owner's rule); the server records each one. Nothing secret is ever shown.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from './reauth.mjs?v=ra-2';

const fn = httpsCallable(getFunctions(app, 'asia-south1'), 'adminAccounts');
const call = async (data) => (await fn(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const STYLE = '.pa-card{border:1px solid var(--line);border-radius:12px;padding:.9rem 1rem;margin:.7rem 0}.pa-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.45rem 0}'
  + '.pa-item{border:1px solid var(--line);border-radius:10px;padding:.55rem .8rem;margin:.4rem 0;cursor:pointer;display:flex;justify-content:space-between;gap:.6rem;flex-wrap:wrap}.pa-item:hover,.pa-item:focus-visible{border-color:var(--gold,#c9a227)}'
  + '.pa-pill{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:.1rem .55rem;font-size:.8rem}.pa-bad{color:#e07a5f}.pa-ok{color:#5ec27a}.pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:.7rem}'
  + '.pa-grid label{display:flex;flex-direction:column;gap:.25rem;font-size:.9rem}.pa-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0 1rem}';
const KIND = { 'session-start': 'Signed in', 'login-failed': 'Wrong sign-in attempt', 'passkey-login': 'Signed in with a passkey', 'email-code-login': 'Signed in with an email code', 'password-changed': 'Password changed', 'mfa-added': 'Authenticator app on', 'mfa-removed': 'Authenticator app off',
  'signed-out-everywhere': 'Signed out everywhere', 'device-revoked': 'A device signed out', 'account-suspended': 'Sign-in switched off by AZIZ', 'account-reactivated': 'Sign-in switched on by AZIZ', 'account-deactivated': 'Switched off by the person', 'data-export': 'Downloaded their data', 'deletion-requested': 'Asked to delete the account', 'new-device-alert': 'New device notice sent' };
const TABS = [['find', 'Find a person'], ['defaults', 'Starting preferences'], ['audit', 'Account audit trail']];

export async function viewAccounts({ h, show, toast, parts }) {
  const tab = TABS.some((t) => t[0] === parts[1]) ? parts[1] : 'find'; const box = h('div');
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'People accounts'), h('p', { class: 'muted' }, 'Personal AZIZ accounts: the people who sign in. Schools and centres are in Global accounts. Passwords, reset links and secret keys are never shown here.'),
    h('div', { class: 'pa-tabs' }, ...TABS.map(([k, l]) => h('a', { class: 'btn' + (k === tab ? ' gold' : ''), href: '#/people/' + k }, l))), box));
  if (tab === 'defaults') return defaultsTab(h, box, toast);
  if (tab === 'audit') return auditTab(h, box, toast);
  return findTab(h, box, toast);
}

function findTab(h, box, toast) {
  const q = h('input', { type: 'search', placeholder: 'Full email, account number or AZIZ ID (USR..., SCH..., TCH...)', 'aria-label': 'Search people', style: 'min-width:min(420px,100%)' });
  const list = h('div'); const more = h('button', { class: 'btn', type: 'button', hidden: true }, 'Show more'); const detail = h('div'); let next = '';
  const row = (u) => h('div', { class: 'pa-item', tabindex: '0', role: 'button', onclick: () => open(u.uid), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(u.uid); } } },
    h('div', {}, h('b', {}, u.email || '(no email)'), u.name ? h('span', { class: 'muted' }, ' · ' + u.name) : null, h('div', { class: 'muted', style: 'font-size:.85rem' }, 'Created ' + when(u.createdMs) + ' · last sign-in ' + when(u.lastSignInMs))),
    h('div', { class: 'pa-row', style: 'margin:0' }, u.disabled ? h('span', { class: 'pa-pill pa-bad' }, 'Sign-in off') : h('span', { class: 'pa-pill pa-ok' }, 'Active'), u.twoStep ? h('span', { class: 'pa-pill' }, 'Two-step on') : null, u.verified ? null : h('span', { class: 'pa-pill' }, 'Email not confirmed')));
  const load = async (reset) => { try { const r = await call({ action: 'search', q: q.value.trim(), next: reset ? '' : next }); if (reset) list.replaceChildren(); r.items.forEach((u) => list.append(row(u))); if (!r.items.length && reset) list.append(h('p', { class: 'muted' }, 'Nobody found. Search needs the full email address, the account number or an AZIZ ID.')); next = r.next || ''; more.hidden = !next; } catch (e) { toast(failText(e)); } };
  more.addEventListener('click', () => load(false));
  async function open(uid) {
    detail.replaceChildren(h('p', { class: 'muted' }, 'Loading...')); let d;
    try { d = await call({ action: 'detail', uid }); } catch (e) { detail.replaceChildren(h('p', { class: 'pa-bad' }, failText(e))); return; }
    const a = d.account; const act = async (action, extra, done) => { try { await call({ action, uid, ...(extra || {}) }); toast(done); open(uid); } catch (e) { toast(failText(e)); } };
    const note = h('input', { maxlength: '300', placeholder: 'Note for the audit trail (optional)', 'aria-label': 'Note (optional)' });
    const check = h('input', { type: 'checkbox', id: 'pa-check' }); const how = h('input', { maxlength: '200', placeholder: 'How you checked (optional)', 'aria-label': 'How you checked' });
    const delReq = d.requests.find((r) => r.kind === 'deletion' && r.status === 'in-progress');
    const delCheck = h('input', { type: 'checkbox', id: 'pa-del' });
    detail.replaceChildren(h('div', { class: 'pa-card' },
      h('h3', {}, a.email || a.uid), h('div', { class: 'pa-row' }, a.disabled ? h('span', { class: 'pa-pill pa-bad' }, 'Sign-in off') : h('span', { class: 'pa-pill pa-ok' }, 'Active'), h('span', { class: 'pa-pill' }, 'Sign-in: ' + (a.methods.join(', ') || 'none')), a.twoStep ? h('span', { class: 'pa-pill' }, 'Two-step on') : null, d.superAdmin ? h('span', { class: 'pa-pill' }, 'Super Admin') : null),
      h('div', { class: 'muted' }, 'Account number ' + a.uid + ' · created ' + when(a.createdMs) + ' · last sign-in ' + when(a.lastSignInMs) + ' · last change ' + when(a.updatedMs)),
      ...d.alerts.map((x) => h('p', { class: 'pa-bad' }, '⚠ ' + x)),
      h('h4', {}, 'Places'), d.places.length ? h('ul', {}, ...d.places.map((p) => h('li', {}, p.name + ' · ' + (p.role || p.kind)))) : h('p', { class: 'muted' }, 'Not part of any school or centre.'),
      h('h4', {}, 'Switch sign-in off or on'), h('p', { class: 'muted' }, 'Switching off signs the person out everywhere at once. Their places, school records and payments stay exactly as they are.'),
      h('div', { class: 'pa-row' }, note, a.disabled ? h('button', { class: 'btn gold', type: 'button', onclick: () => act('reactivate', { note: note.value }, 'Sign-in switched on.') }, 'Switch sign-in on')
        : h('button', { class: 'btn', type: 'button', onclick: () => act('suspend', { note: note.value }, 'Sign-in switched off and signed out everywhere.') }, 'Switch sign-in off'),
      h('button', { class: 'btn', type: 'button', onclick: () => act('revoke', {}, 'Signed out of every device.') }, 'Sign out of every device')),
      h('p', { class: 'muted' }, 'Firebase ends all of a person\'s sign-ins together; it cannot end just one device.'),
      h('h4', {}, 'Help someone who cannot get in'), h('p', { class: 'muted' }, 'Recovery email: ' + (d.recovery.verified ? 'confirmed (' + d.recovery.email + ')' : 'none') + '. Check it is really them first, for example by a reply from that address.'),
      h('div', { class: 'pa-row' }, h('button', { class: 'btn', type: 'button', onclick: () => act('sendReset', {}, 'A reset link was emailed to the person. You do not see it.') }, 'Email them a password reset link')),
      a.twoStep ? h('div', { class: 'pa-row' }, h('label', { for: 'pa-check', style: 'display:flex;gap:.4rem;align-items:center' }, check, 'I checked it is really them'), how,
        h('button', { class: 'btn', type: 'button', onclick: () => act('removeTwoStep', { checked: check.checked, how: how.value }, 'Authenticator app removed. They can turn it on again after signing in.') }, 'Remove their authenticator app')) : null,
      h('h4', {}, 'Security events'), d.events.length ? h('div', { style: 'max-height:260px;overflow:auto' }, ...d.events.map((e) => h('div', { class: 'pa-row', style: 'margin:.15rem 0;font-size:.9rem' }, h('span', {}, when(e.atMs)), h('b', {}, KIND[e.kind] || e.kind), h('span', { class: 'muted' }, [e.device, e.network].filter(Boolean).join(' · '))))) : h('p', { class: 'muted' }, 'No events recorded.'),
      h('h4', {}, 'Devices'), d.devices.length ? h('ul', {}, ...d.devices.map((x) => h('li', {}, x.label + ' · last used ' + when(x.lastMs) + (x.signedOut ? ' · signed out' : '')))) : h('p', { class: 'muted' }, 'None.'),
      h('h4', {}, 'Privacy requests'), d.requests.length ? h('ul', {}, ...d.requests.map((r) => h('li', {}, r.id + ' · ' + r.kind + ' · ' + r.status + ' · ' + when(r.createdAtMs)))) : h('p', { class: 'muted' }, 'None.'),
      h('p', { class: 'muted' }, 'Requests are handled in Legal and privacy > Privacy.'),
      delReq ? h('div', { class: 'pa-card' }, h('b', {}, 'Delete this personal account (request ' + delReq.id + ')'), d.impact.blockers.length ? h('p', { class: 'pa-bad' }, d.impact.blockers[0]) : h('div', {},
        h('p', { class: 'muted' }, 'Removes: ' + d.impact.removes.join('; ') + '. Keeps: school records, invoices, payments and audit lines.'),
        h('div', { class: 'pa-row' }, h('label', { for: 'pa-del', style: 'display:flex;gap:.4rem;align-items:center' }, delCheck, 'I checked which records must be kept'),
          h('button', { class: 'btn', type: 'button', onclick: async () => { if (!confirm('Delete the personal account ' + (a.email || a.uid) + ' now? This cannot be undone.')) return; try { await call({ action: 'deletePersonal', uid, requestId: delReq.id, checked: delCheck.checked }); toast('Personal account deleted and the request closed.'); detail.replaceChildren(); load(true); } catch (e) { toast(failText(e)); } } }, 'Delete personal account')))) : null));
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') load(true); });
  box.replaceChildren(h('div', { class: 'pa-card' }, h('div', { class: 'pa-row' }, q, h('button', { class: 'btn gold', type: 'button', onclick: () => load(true) }, 'Search'), h('button', { class: 'btn', type: 'button', onclick: () => { q.value = ''; load(true); } }, 'Show everyone')), list, more), detail);
  load(true);
}

async function defaultsTab(h, box, toast) {
  let r; try { r = await call({ action: 'defaultsGet' }); } catch (e) { box.replaceChildren(h('p', { class: 'pa-bad' }, failText(e))); return; }
  const opts = { theme: [['', 'AZIZ default (Royal Dark)'], ['royal-dark', 'Royal Dark'], ['royal-light', 'Royal Light'], ['midnight-blue', 'Midnight Blue'], ['pure-black', 'Pure Black'], ['system', 'Follow the device']],
    lang: [['', 'AZIZ default (English)'], ['en', 'English'], ['hi', 'Hindi'], ['bn', 'Bengali']], dateFormat: [['', 'AZIZ default (DD-MM-YYYY)'], ['DD-MM-YYYY', 'DD-MM-YYYY'], ['DD/MM/YYYY', 'DD/MM/YYYY'], ['YYYY-MM-DD', 'YYYY-MM-DD']],
    clock: [['', 'AZIZ default (12-hour)'], ['12', '12-hour'], ['24', '24-hour']], density: [['', 'AZIZ default (comfortable)'], ['comfortable', 'Comfortable'], ['compact', 'Compact']] };
  const sel = {}; const fields = Object.entries(opts).map(([k, list]) => { sel[k] = h('select', {}, ...list.map(([v, l]) => h('option', { value: v }, l))); sel[k].value = r.values[k] || ''; return h('label', {}, { theme: 'Theme', lang: 'Language', dateFormat: 'Date format', clock: 'Clock', density: 'Spacing' }[k], sel[k]); });
  box.replaceChildren(h('div', { class: 'pa-card' }, h('h3', {}, 'Starting preferences'), h('p', { class: 'muted' }, 'What a person sees until they choose their own in My account. A person\'s own choice always wins. Sign-in methods themselves are switched on or off in the Firebase console.'),
    h('div', { class: 'pa-grid' }, ...fields), h('div', { class: 'pa-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { const values = Object.fromEntries(Object.entries(sel).filter(([, s]) => s.value).map(([k, s]) => [k, s.value])); try { const x = await call({ action: 'defaultsSave', values }); toast('Saved as version ' + x.version + '.'); defaultsTab(h, box, toast); } catch (e) { toast(failText(e)); } } }, 'Save')),
    h('p', { class: 'muted' }, 'Version ' + (r.version || 0) + '.'), r.history.length ? h('div', {}, h('h4', {}, 'Earlier versions'), ...r.history.map((v) => h('div', { class: 'muted' }, 'Version ' + v.version + ' · ' + when(v.atMs) + ' · ' + (v.by || '') + ' · ' + (Object.entries(v.values).map(([k, x]) => k + ' ' + x).join(', ') || 'AZIZ defaults')))) : null));
}

async function auditTab(h, box, toast) {
  let r; try { r = await call({ action: 'auditList' }); } catch (e) { box.replaceChildren(h('p', { class: 'pa-bad' }, failText(e))); return; }
  box.replaceChildren(h('div', { class: 'pa-card' }, h('h3', {}, 'Account audit trail'), h('p', { class: 'muted' }, 'Account actions by the team and by people themselves, newest first. Only the server writes these lines; nobody can change or remove them from a browser. The full trail is in Security > Audit log.'),
    r.items.length ? h('div', {}, ...r.items.map((x) => h('div', { class: 'pa-row', style: 'margin:.2rem 0;font-size:.9rem' }, h('span', {}, when(x.atMs)), h('b', {}, x.action), h('span', { class: 'muted' }, [x.actorEmail, x.target ? 'account ' + x.target.slice(0, 8) + '…' : '', x.schoolId, x.note].filter(Boolean).join(' · '))))) : h('p', { class: 'muted' }, 'Nothing yet.')));
}
