// Super Admin privacy workflows (Mark 1, batch B7): a data inventory, a consent console and tracked access, correction and deletion requests.
// Nothing here erases or edits records; it tracks the work. Server text is always shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const FAMILY = { school: 'School', tuition: 'Tuition teacher', coaching: 'Coaching centre', person: 'Personal AZIZ account' };
const KIND = { access: 'Access request', correction: 'Correction request', deletion: 'Deletion request', deactivation: 'Account deactivated (by the person)', grievance: 'Privacy complaint' };
const STATUS = { received: 'Received', verified: 'Identity verified', 'in-progress': 'In progress', completed: 'Completed', rejected: 'Rejected' };
const NEXT = { received: [['verified', 'Mark identity verified'], ['rejected', 'Reject']], verified: [['in-progress', 'Start the work'], ['rejected', 'Reject']], 'in-progress': [['completed', 'Mark completed'], ['rejected', 'Reject']], completed: [], rejected: [] };
const CONSENT = { current: 'Current', outdated: 'Out of date', pending: 'Not accepted yet', 'not-required': 'Not required' };
const STYLE = '.pv-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.pv-row input,.pv-row select,.pv-row textarea{flex:1;min-width:180px}.pv-wrap{overflow-x:auto}.pv-wrap table{width:100%;border-collapse:collapse;min-width:520px}'
  + '.pv-wrap th,.pv-wrap td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top}.pv-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}.pv-bad{color:#b3261e;font-weight:600}'
  + '@media (max-width:640px){.pv-wrap table{min-width:0}.pv-wrap thead{display:none}.pv-wrap tr{display:block;padding:.5rem 0;border-bottom:1px solid var(--line)}.pv-wrap td{display:flex;justify-content:space-between;gap:1rem;border:0;padding:3px 0}.pv-wrap td::before{content:attr(data-l);color:var(--muted)}}';
const when = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '-');

function picker({ h, onPick }) {
  const box = h('input', { type: 'search', placeholder: 'Search an account by name or ID', maxlength: '40', 'aria-label': 'Search an account' }); const out = h('div', {}); let timer = 0; let seq = 0;
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = box.value.trim(); const mine = ++seq; if (q.length < 2) { out.replaceChildren(); return; }
    out.replaceChildren(h('div', { class: 'muted' }, 'Searching...'));
    try { const r = await call('adminDirectoryList', { q }); if (mine !== seq) return;
      out.replaceChildren(...(r.items.length ? r.items.map((x) => h('div', { class: 'pv-row' }, h('button', { class: 'btn', type: 'button', onclick: () => { out.replaceChildren(); box.value = ''; onPick(x); } }, x.name || x.id), h('span', { class: 'pill' }, FAMILY[x.family]))) : [h('div', { class: 'muted' }, 'No account found.')]));
    } catch (e) { if (mine === seq) out.replaceChildren(h('div', { class: 'muted' }, failText(e))); } }, 350); });
  return h('div', {}, box, out);
}

export async function viewPrivacy({ h, show, toast, parts }) {
  let tab = parts[1] || 'requests'; if (!['requests', 'new', 'inventory', 'consents'].includes(tab)) tab = 'requests';
  const body = h('div', {}); const tabs = h('div', { class: 'pv-row' });
  const go = (t) => { tab = t; draw(); };
  const drawTabs = () => tabs.replaceChildren(...[['requests', 'Requests'], ['new', 'Log a request'], ['inventory', 'Data inventory'], ['consents', 'Consent records']].map(([k, l]) => h('button', { class: 'btn' + (tab === k ? ' gold' : ''), type: 'button', onclick: () => go(k) }, l)));
  function draw() { drawTabs(); body.replaceChildren(); ({ requests: requestsTab, new: newTab, inventory: inventoryTab, consents: consentsTab })[tab]({ h, body, toast, go }); }
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Privacy'), h('p', { class: 'muted' }, 'Track access, correction and deletion requests, see what personal data the system holds, and check consent. This tracks the work; it does not erase or change any record by itself.'), tabs, body));
  draw();
}

function requestsTab({ h, body, toast }) {
  let status = ''; /* every status: a request moved from Enquiries is already identity-checked */ let kind = ''; let cursor = ''; const list = h('div', {}); const note = h('div', { class: 'muted' }); const more = h('div', { class: 'pv-row' }); const counts = h('div', { class: 'pv-row' });
  const statusSel = h('select', { 'aria-label': 'Status' }, ...[['', 'All statuses'], ...Object.entries(STATUS)].map(([k, l]) => h('option', { value: k }, l))); statusSel.value = status;
  const kindSel = h('select', { 'aria-label': 'Request type' }, ...[['', 'All types'], ...Object.entries(KIND)].map(([k, l]) => h('option', { value: k }, l)));
  statusSel.addEventListener('change', () => { status = statusSel.value; load(true); }); kindSel.addEventListener('change', () => { kind = kindSel.value; load(true); });
  function card(r) {
    const hist = h('div', { class: 'muted' }, r.events.map((e) => STATUS[e.status] + ' ' + when(e.atMs) + (e.note ? ': ' + e.note : '')).join('  |  '));
    const actions = h('div', { class: 'pv-row' }); const form = h('div', {});
    (NEXT[r.status] || []).forEach(([to, label]) => actions.append(h('button', { class: 'btn' + (to === 'rejected' ? '' : ' gold'), type: 'button', onclick: () => ask(to, label) }, label)));
    function ask(to, label) {
      const noteBox = h('textarea', { rows: '2', maxlength: '500', placeholder: to === 'completed' ? 'What was done? (at least 20 characters)' : to === 'rejected' ? 'Why is it rejected? (at least 10 characters)' : 'Optional note', 'aria-label': 'Note' });
      const keep = h('input', { type: 'checkbox', 'aria-label': 'Retention checked' }); const needKeep = to === 'completed' && r.kind === 'deletion';
      form.replaceChildren(h('div', { class: 'pv-row' }, noteBox), ...(needKeep ? [h('label', { class: 'pv-row' }, keep, ' I checked which records must be kept (fees, audit trail) before closing this deletion.')] : []),
        h('div', { class: 'pv-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { try { await call('adminPrivacyRequestUpdate', { requestId: r.id, to, note: noteBox.value.trim(), retentionChecked: keep.checked }); toast(label + ': saved.'); load(true); } catch (e) { toast(failText(e)); } } }, 'Confirm: ' + label), h('button', { class: 'btn', type: 'button', onclick: () => form.replaceChildren() }, 'Cancel')));
    }
    return h('div', { class: 'pv-card' }, h('div', { class: 'pv-row' }, h('b', {}, KIND[r.kind]), h('span', { class: 'pill' }, STATUS[r.status]), h('span', { class: 'pill' }, FAMILY[r.family] || r.family),
        ...(r.overdue ? [h('span', { class: 'pv-bad' }, 'Overdue')] : r.daysLeft !== null ? [h('span', { class: 'muted' }, r.daysLeft + ' days left')] : []),
        ...(r.ackLate ? [h('span', { class: 'pv-bad' }, 'Not acknowledged in 48 hours')] : []), ...(r.legalOverdue ? [h('span', { class: 'pv-bad' }, 'Past the 90-day legal limit')] : []),
        ...(r.route === 'with-school' ? [h('span', { class: 'pill' }, r.schoolTold ? 'With the school (told ' + when(r.schoolTold) + ')' : 'With the school')] : [h('span', { class: 'pill' }, 'AZIZ account data')]),
        ...(r.onBehalfOf === 'child' ? [h('span', { class: 'pill' }, r.guardianVerified ? 'For a child: parent link checked' : 'For a child')] : [])),
      h('div', {}, r.summary), h('div', { class: 'muted' }, 'Account ' + r.tenantId + '  |  Person ref ' + r.subjectRef + '  |  ' + r.requesterType + '  |  Logged ' + when(r.createdAtMs) + '  |  Acknowledge by ' + when(r.ackDueAtMs) + '  |  AZIZ target ' + when(r.dueAtMs) + '  |  Legal limit ' + when(r.legalDueAtMs)), hist, actions, form);
  }
  async function load(first) {
    if (first) { cursor = ''; list.replaceChildren(); } note.textContent = 'Loading...'; more.replaceChildren();
    try {
      const r = await call('adminPrivacyRequestList', { status, kind, cursor, limit: 25 }); r.items.forEach((x) => list.append(card(x))); cursor = r.nextCursor || '';
      counts.replaceChildren(...Object.entries(STATUS).map(([k, l]) => h('span', { class: 'pill' }, l + ': ' + (r.counts[k] || 0))));
      note.textContent = !list.children.length ? 'No requests here.' : 'Showing ' + list.children.length + (cursor ? ' so far.' : '. That is all.') + ' Each request is due ' + r.dueDays + ' days after it is logged.';
      more.replaceChildren(...(cursor ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    } catch (e) { note.textContent = failText(e); }
  }
  body.append(counts, h('div', { class: 'pv-row' }, statusSel, kindSel), list, note, more); load(true);
}

function newTab({ h, body, toast, go }) {
  let acct = null; const chosen = h('div', { class: 'muted' }, 'No account chosen yet.');
  const kind = h('select', { 'aria-label': 'Request type' }, ...Object.entries(KIND).map(([k, l]) => h('option', { value: k }, l)));
  const who = h('select', { 'aria-label': 'Who is asking' }, ...[['guardian', 'Parent or guardian'], ['student', 'Student'], ['staff', 'Staff member'], ['owner', 'School owner'], ['other', 'Someone else']].map(([k, l]) => h('option', { value: k }, l)));
  const ref = h('input', { type: 'text', maxlength: '120', placeholder: 'Person reference (admission number or staff id, not a full name)', 'aria-label': 'Person reference' });
  const sum = h('textarea', { rows: '3', maxlength: '500', placeholder: 'What is being asked? (at least 10 characters)', 'aria-label': 'What is being asked' });
  const pick = picker({ h, onPick: (x) => { acct = x; chosen.textContent = 'Account: ' + (x.name || x.id) + ' (' + FAMILY[x.family] + ')'; } });
  body.append(h('div', { class: 'pv-card' }, h('p', { class: 'muted' }, 'Log a request the person made to the school or teacher. Check who they are first; you can mark the identity verified on the next screen.'), pick, chosen, h('div', { class: 'pv-row' }, kind, who), h('div', { class: 'pv-row' }, ref), h('div', { class: 'pv-row' }, sum),
    h('div', { class: 'pv-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => {
      if (!acct) { toast('Choose the account first.'); return; }
      try { const r = await call('adminPrivacyRequestCreate', { kind: kind.value, family: acct.family, id: acct.id, requesterType: who.value, subjectRef: ref.value.trim(), summary: sum.value.trim() }); toast('Logged. Due ' + when(r.dueAtMs) + '.'); go('requests'); } catch (e) { toast(failText(e)); } } }, 'Log the request'))));
}

function inventoryTab({ h, body, toast }) {
  let acct = null; const out = h('div', {}); const chosen = h('div', { class: 'pv-row' });
  async function load() {
    out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await call('adminPrivacyInventory', acct ? { family: acct.family, id: acct.id } : {});
      chosen.replaceChildren(h('span', { class: 'pill' }, acct ? 'Counts for ' + (acct.name || acct.id) : 'All accounts (no counts)'), ...(acct ? [h('button', { class: 'btn', type: 'button', onclick: () => { acct = null; load(); } }, 'Clear')] : []));
      // LC-010: every kind of data with its purpose, source, who receives it, how long it is kept, who can see it and how it is deleted.
      const where = (x) => (x.counts ? x.counts.map((c) => c.collection + ': ' + (c.count === null ? 'n/a' : c.count)).join(', ') : x.collections.join(', ')) || 'AZIZ platform';
      const COLS = [['Data', (x) => x.label], ['What it holds', (x) => x.holds], ['Why (purpose)', (x) => x.purpose], ['Comes from', (x) => x.source], ['Who receives it', (x) => x.recipients], ['Kept for', (x) => x.retention],
        ['Who can see it', (x) => x.access], ['How it is deleted', (x) => x.deletion], ['Child data', (x) => (x.minors ? 'Yes' : 'No')], ['Decided by', (x) => (x.owner === 'school' ? 'The school' : 'AZIZ')], ['Type', (x) => x.sensitivity], ['Platform view', (x) => x.platformView], ['Where', where]];
      const csv = () => { const q = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"'; const lines = [COLS.map((c) => q(c[0])).join(','), ...r.items.map((x) => COLS.map((c) => q(c[1](x))).join(','))];
        const a = h('a', { href: URL.createObjectURL(new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv' })), download: 'AZIZ data inventory' + (acct ? ' - ' + (acct.name || acct.id) : '') + '.csv' }); document.body.append(a); a.click(); a.remove(); };
      out.replaceChildren(h('p', { class: 'muted' }, r.note + (r.reviewedOn ? ' Reviewed ' + r.reviewedOn + '.' : '')), h('div', { class: 'pv-row' }, h('button', { class: 'btn', type: 'button', onclick: csv }, 'Download as CSV')),
        h('div', { class: 'card pv-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, COLS.map((c) => h('th', {}, c[0])))),
        h('tbody', {}, r.items.map((x) => h('tr', {}, ...COLS.map((c) => h('td', { 'data-l': c[0] }, c[1](x)))))))));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  }
  body.append(h('p', { class: 'muted' }, 'Where personal data is kept. Pick an account to see how many records of each kind it has (counts only, never content).'), picker({ h, onPick: (x) => { acct = x; load(); } }), chosen, out); load();
}

function consentsTab({ h, body }) {
  let family = 'school'; let cursor = ''; const tb = h('tbody', {}); const note = h('div', { class: 'muted' }); const more = h('div', { class: 'pv-row' }); const tabs = h('div', { class: 'pv-row' });
  const drawTabs = () => tabs.replaceChildren(...Object.entries(FAMILY).map(([k, l]) => h('button', { class: 'btn' + (family === k ? ' gold' : ''), type: 'button', onclick: () => { family = k; load(true); drawTabs(); } }, l + 's')));
  async function load(first) {
    if (first) { cursor = ''; tb.replaceChildren(); } note.textContent = 'Loading...'; more.replaceChildren();
    try {
      const r = await call('adminConsentList', { family, cursor, limit: 50 });
      r.items.forEach((x) => tb.append(h('tr', {}, h('td', { 'data-l': 'Account' }, h('a', { href: '#/tenant/' + x.family + '/' + encodeURIComponent(x.id) }, x.name)), h('td', { 'data-l': 'Status' }, CONSENT[x.status] || x.status), h('td', { 'data-l': 'Terms' }, x.termsVersion || '-'), h('td', { 'data-l': 'Privacy' }, x.privacyVersion || '-'), h('td', { 'data-l': 'Accepted' }, when(x.acceptedAtMs)), h('td', { 'data-l': 'By' }, x.acceptedBy || '-'))));
      cursor = r.nextCursor || ''; note.textContent = (!tb.children.length ? 'No accounts of this type.' : 'Showing ' + tb.children.length + (cursor ? ' so far.' : '. That is all.')) + ' Current versions: terms ' + r.current.terms + ', privacy ' + r.current.privacy + '.';
      more.replaceChildren(...(cursor ? [h('button', { class: 'btn', type: 'button', onclick: () => load(false) }, 'Load more')] : []));
    } catch (e) { note.textContent = failText(e); }
  }
  body.append(tabs, h('div', { class: 'card pv-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['Account', 'Status', 'Terms', 'Privacy', 'Accepted', 'By'].map((t) => h('th', {}, t)))), tb)), note, more); drawTabs(); load(true);
}
