// Super Admin Legal & Compliance Centre (Legal & Compliance roadmap V2). Phase 01: the business identity that every public page shows.
// Publishing makes a new numbered version; old versions are kept. The owner's checks (Razorpay KYC match, mailbox code, test call)
// are recorded on the server. Server text is always shown as plain text. The Super Admin is not asked to explain his own changes.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const callFn = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const call = (data) => callFn('adminBusinessIdentity', data);
const desk = (data) => callFn('adminEnquiries', data);
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const STYLE = '.lc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:.8rem}.lc-grid label{display:flex;flex-direction:column;gap:.3rem;font-size:.9rem}'
  + '.lc-card{border:1px solid var(--line);border-radius:12px;padding:.9rem 1rem;margin:.7rem 0}.lc-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}'
  + '.lc-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.6rem 0 1rem}.lc-item{border:1px solid var(--line);border-radius:10px;padding:.6rem .8rem;margin:.45rem 0;cursor:pointer}.lc-item:hover,.lc-item:focus{border-color:var(--gold,#c9a227);outline:0}.lc-msg{white-space:pre-wrap;background:rgba(255,255,255,.03);border-radius:8px;padding:.7rem;margin:.5rem 0}.lc-ev{border-left:2px solid var(--line);padding:.2rem .7rem;margin:.35rem 0}.lc-ev.pub{border-color:#5ec27a}.lc-pill{display:inline-block;border:1px solid var(--line);border-radius:999px;padding:.05rem .55rem;font-size:.8rem;margin-left:.3rem}textarea.lc-text{width:100%;min-height:90px}'
  + '.lc-ok{color:#5ec27a}.lc-bad{color:#e0a040}.lc-check{display:flex;gap:.6rem;align-items:flex-start;padding:.45rem 0;border-bottom:1px solid var(--line)}.lc-check:last-child{border-bottom:0}';

export const FORM = [
  ['displayName', 'Business name shown on the website'], ['legalName', 'Legal name exactly as in your Razorpay KYC'], ['proprietor', 'Proprietor'],
  ['businessType', 'Type of business'], ['addressLine', 'Address (village, area, street)'], ['district', 'District or city'], ['state', 'State'], ['pin', 'PIN code'], ['country', 'Country'],
  ['phone', 'Customer support phone'], ['supportEmail', 'Support email (one address for every page)'], ['website', 'Website address'],
  ['businessModel', 'What the business sells'], ['gateway', 'Payment gateway'], ['currency', 'Currency'],
  ['appName', 'Android app name'], ['appStatus', 'Android app status'], ['appUrl', 'Google Play link (https://play.google.com/..., only when available)'], ['appLaunchAt', 'AZIZ One launch date and time, India time (for the countdown; leave empty if not announced)'],
];
const APP = [['coming-soon', 'Coming soon'], ['beta', 'Beta testing'], ['available', 'Available on Play Store']];

const TABS = [['overview', 'Command centre'], ['identity', 'Business identity'], ['enquiries', 'Enquiries'], ['targets', 'Response targets'], ['policies', 'Policies & versions'], ['acceptance', 'Acceptance records'], ['permissions', 'Permissions']];
export async function viewLegal({ h, show, toast, parts = [] }) {
  const tab = TABS.some((t) => t[0] === parts[1]) ? parts[1] : 'overview';
  const box = h('div', {});
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Legal & Compliance'),
    h('p', { class: 'muted' }, 'Business details, website enquiries and policies in one place. Every change is recorded.'),
    h('div', { class: 'lc-tabs' }, ...TABS.map(([k, l]) => h('a', { class: 'btn' + (k === tab ? ' gold' : ''), href: '#/legal/' + k }, l))), box));
  if (tab === 'enquiries') return enquiriesTab({ h, box, toast });
  if (tab === 'targets') return targetsTab({ h, box, toast });
  // Mark 02 Phases 05 and 06 (LC-014 to LC-020): drafts, numbered versions, rollback and the acceptance ledger.
  // Mark 04 (LC-034, LC-036, LC-037): the command centre and the separate permissions.
  if (tab === 'overview') { const m = await import('./compliance-admin.mjs?v=cc1'); return m.overviewTab({ h, box }); }
  if (tab === 'permissions') { const m = await import('./compliance-admin.mjs?v=cc1'); return m.permissionsTab({ h, box }); }
  if (tab === 'policies') { const m = await import('./policy-admin.mjs?v=pl3'); return m.policiesTab({ h, box, toast, parts }); }
  if (tab === 'acceptance') { const m = await import('./policy-admin.mjs?v=pl3'); return m.acceptanceTab({ h, box, toast }); }
  let s;
  try { box.replaceChildren(h('div', { class: 'muted' }, 'Loading...')); s = await call({ action: 'get' }); } catch (e) { box.replaceChildren(h('div', { class: 'lc-bad' }, failText(e))); return; }
  draw();

  function draw() {
    const inputs = {};
    const fields = FORM.map(([k, label]) => {
      const el = k === 'appStatus' ? h('select', {}, ...APP.map(([v, t]) => h('option', { value: v }, t))) : h('input', { type: k === 'supportEmail' ? 'email' : k === 'appLaunchAt' ? 'datetime-local' : 'text', maxlength: '200', autocomplete: 'off' });
      el.value = s.draft[k] ?? ''; if (k === 'currency' || k === 'country') el.readOnly = true; inputs[k] = el;
      return h('label', {}, label, el);
    });
    const pub = s.published;
    const publishBtn = h('button', { class: 'btn gold', type: 'button', onclick: async () => {
      publishBtn.disabled = true;
      try { const r = await call({ action: 'publish', values: Object.fromEntries(Object.entries(inputs).map(([k, el]) => [k, el.value])) });
        toast(r.unchanged ? 'Nothing changed, so no new version was made.' : 'Published as version ' + r.version + '.'); s = r; draw(); }
      catch (e) { toast(failText(e)); publishBtn.disabled = false; } } }, pub ? 'Publish a new version' : 'Publish version 1');

    const checks = h('div', { class: 'lc-card' }, h('h3', {}, 'Before these details go on policy pages'),
      ...s.readiness.items.map((it) => h('div', { class: 'lc-check' }, h('b', { class: it.ok ? 'lc-ok' : 'lc-bad' }, it.ok ? '✓' : '•'), h('div', {}, h('div', {}, it.label), checkTools(it.key)))),
      h('p', { class: s.readiness.ready ? 'lc-ok' : 'muted' }, s.readiness.ready ? 'All checks passed.' : 'Some checks are still open. The public pages keep working; these checks are the release gate for the legal pages.'));

    function checkTools(key) {
      if (!pub) return h('div', { class: 'muted' }, 'Publish the details first.');
      const okNow = (k) => s.readiness.items.some((i) => i.key === k && i.ok);
      if (key === 'kyc' && okNow('kyc') && !s.recheckKyc) return h('div', {}, h('div', { class: 'muted' }, 'Confirmed' + (s.kyc && s.kyc.atMs ? ' on ' + when(s.kyc.atMs) : '') + ' for version ' + pub.version + '.'), h('button', { class: 'btn', type: 'button', onclick: () => { s.recheckKyc = true; draw(); } }, 'Check again'));
      if (key === 'phone' && okNow('phone') && !s.recheckPhone) return h('div', {}, h('div', { class: 'muted' }, 'Confirmed' + (s.phone && s.phone.confirmedAtMs ? ' on ' + when(s.phone.confirmedAtMs) : '') + ' for ' + pub.phoneDisplay + '.'), h('button', { class: 'btn', type: 'button', onclick: () => { s.recheckPhone = true; draw(); } }, 'Check again'));
      if (key === 'kyc') {
        const tick = h('input', { type: 'checkbox' });
        return h('div', {}, h('div', { class: 'muted' }, 'Open Razorpay > Account & Settings > Business details. Compare the legal name, proprietor, business type and address with version ' + pub.version + '.'),
          h('label', { class: 'lc-row' }, tick, 'They match my Razorpay KYC'), h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { s = await call({ action: 'kycConfirm', version: pub.version, confirmed: tick.checked }); toast('KYC match recorded.'); draw(); } catch (e) { toast(failText(e)); } } }, 'Save'));
      }
      if (key === 'mailbox' && s.mailbox && s.mailbox.verifiedAtMs && s.mailbox.address === pub.supportEmail && !s.recheckMail) {
        return h('div', {}, h('div', { class: 'muted' }, 'Confirmed on ' + when(s.mailbox.verifiedAtMs) + ' for ' + pub.supportEmail + '.'),
          h('button', { class: 'btn', type: 'button', onclick: () => { s.recheckMail = true; draw(); } }, 'Check again'));
      }
      if (key === 'mailbox') {
        const code = h('input', { type: 'text', inputmode: 'numeric', maxlength: '6', placeholder: '6-digit code', style: 'max-width:140px' });
        return h('div', {}, h('div', { class: 'muted' }, 'We email a code to ' + pub.supportEmail + '. Open that mailbox and type the code here.' + (s.mailbox && s.mailbox.sentAtMs ? ' Last code sent ' + when(s.mailbox.sentAtMs) + '.' : '')),
          h('div', { class: 'lc-row' }, h('button', { class: 'btn', type: 'button', onclick: async () => { try { const r = await call({ action: 'mailboxSend' }); toast('Code sent to ' + r.to + '.'); } catch (e) { toast(failText(e)); } } }, 'Send code'),
            code, h('button', { class: 'btn', type: 'button', onclick: async () => { try { s = await call({ action: 'mailboxVerify', code: code.value.trim() }); toast('Mailbox confirmed.'); draw(); } catch (e) { toast(failText(e)); } } }, 'Check code')));
      }
      if (key === 'phone') {
        const tick = h('input', { type: 'checkbox' });
        return h('div', {}, h('div', { class: 'muted' }, 'Call ' + pub.phoneDisplay + ' from another phone and make sure it rings and is answered.'),
          h('label', { class: 'lc-row' }, tick, 'A test call reached the support phone'), h('button', { class: 'btn', type: 'button', onclick: async () => {
            try { s = await call({ action: 'phoneConfirm', confirmed: tick.checked }); toast('Phone check recorded.'); draw(); } catch (e) { toast(failText(e)); } } }, 'Save'));
      }
      return h('div', { class: 'muted' }, pub ? 'Version ' + pub.version + ', live since ' + when(pub.publishedAt) + '.' : '');
    }

    const history = h('div', { class: 'lc-card' }, h('h3', {}, 'Version history'), s.history.length
      ? h('div', {}, ...s.history.map((v) => h('div', { class: 'lc-check' }, h('b', {}, 'v' + v.version), h('div', {}, when(v.publishedAtMs) + (v.by ? ' by ' + v.by : ''), h('div', { class: 'muted' }, v.changed.length ? 'Changed: ' + v.changed.join(', ') : 'First version')))))
      : h('div', { class: 'muted' }, 'Nothing published yet. Until then the pages show the details printed in them.'));

    box.replaceChildren(h('div', { class: 'lc-card' }, h('h3', {}, 'Business identity'),
      h('p', { class: 'muted' }, pub ? 'Live: version ' + pub.version + ' since ' + when(pub.publishedAt) + '.' : 'Not published yet.'),
      h('div', { class: 'lc-grid' }, ...fields), h('div', { class: 'lc-row' }, publishBtn)), checks, history);
  }
}

const VERIFY = [['signed-in', 'Asked while signed in to the matching account'], ['email-match', 'Replied from the email on the account'], ['phone-call', 'Called back on the phone on the account'], ['school-confirmed', 'The school confirmed the person']];
const STATUS_LABEL = { open: 'Open', assigned: 'Assigned', waiting: 'Waiting for customer', resolved: 'Resolved', closed: 'Closed' };
const MOVE_LABEL = { open: 'Reopen', assigned: 'Mark assigned', waiting: 'Waiting for customer', resolved: 'Mark resolved', closed: 'Close' };

async function enquiriesTab({ h, box, toast }) {
  let status = ''; let category = ''; let words = ''; let people = [];
  const list = h('div', {}); const detail = h('div', {}); const counts = h('div', { class: 'lc-tabs' });
  const catSel = h('select', { 'aria-label': 'Topic' }, h('option', { value: '' }, 'All topics'));
  const search = h('input', { type: 'search', placeholder: 'Search reference, name, subject', maxlength: '60', 'aria-label': 'Search enquiries' });
  const from = h('input', { type: 'date', 'aria-label': 'Export from', style: 'width:auto;max-width:190px' }); const to = h('input', { type: 'date', 'aria-label': 'Export to', style: 'width:auto;max-width:190px' });
  const exportBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    try { const r = await desk({ action: 'export', fromMs: from.value ? Date.parse(from.value + 'T00:00:00+05:30') : 0, toMs: to.value ? Date.parse(to.value + 'T23:59:59+05:30') : Date.now() });
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + r.csv], { type: 'text/csv' })); a.download = 'aziz-enquiries-redacted.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      toast(r.count + ' enquiries exported without messages or full emails.'); } catch (e) { toast(failText(e)); } } }, 'Download redacted CSV');
  let timer = 0; search.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => { words = search.value.trim(); load(); }, 350); });
  catSel.addEventListener('change', () => { category = catSel.value; load(); });
  // LC-043: counts, reply and resolution times and backlog for the dates chosen (India time). No names, emails or messages.
  const rep = h('div', {}); const repBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    rep.replaceChildren(h('div', { class: 'muted' }, 'Counting...'));
    try { const r = await desk({ action: 'report', from: from.value, to: to.value }); const hrs = (x) => (x === null || x === undefined ? '-' : x + ' h');
      const dl = h('button', { class: 'btn', type: 'button', onclick: () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + r.csv], { type: 'text/csv' })); a.download = 'aziz-support-report-' + r.from + '-to-' + r.to + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } }, 'Download report CSV');
      rep.replaceChildren(h('div', { class: 'lc-card' }, h('h4', {}, 'Support report ' + r.from + ' to ' + r.to + ' (' + r.timezone + ')'),
        h('div', {}, r.received + ' received · first reply median ' + hrs(r.firstReplyHours.median) + ', average ' + hrs(r.firstReplyHours.average) + ' · resolved median ' + hrs(r.resolveHours.median) + ', average ' + hrs(r.resolveHours.average)),
        h('div', {}, 'By topic: ' + (Object.entries(r.byCategory).map(([k, v]) => k + ' ' + v).join(' · ') || 'none')),
        h('div', {}, 'Open now by age: ' + Object.entries(r.backlog).map(([k, v]) => k + ' ' + v).join(' · ') + ' (' + r.openNow + ' open)'),
        h('div', { class: 'muted' }, 'Counts only, from the tickets you are allowed to see' + (r.seesPrivacy ? '' : ' (privacy tickets not included)') + (r.seesPayments ? '' : ' (payment tickets not included)') + '.'), dl)); }
    catch (e) { rep.replaceChildren(h('div', { class: 'lc-bad' }, failText(e))); } } }, 'Show report');
  box.replaceChildren(h('div', { class: 'lc-card' }, h('h3', {}, 'Website enquiries'), counts, h('div', { class: 'lc-row' }, catSel, search),
    h('div', { class: 'lc-row' }, h('span', { class: 'muted' }, 'From'), from, h('span', { class: 'muted' }, 'to'), to, exportBtn, repBtn), rep, list), detail);
  try { people = (await desk({ action: 'staff' })).people; } catch { people = []; }
  async function load() {
    list.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try {
      const r = await desk({ action: 'list', status, category, q: words });
      if (catSel.options.length === 1) r.categories.forEach(([k, l]) => catSel.append(h('option', { value: k }, l)));
      counts.replaceChildren(...[['', 'All'], ...r.statuses.map((x) => [x, STATUS_LABEL[x]])].map(([k, l]) => h('button', { class: 'btn' + (k === status ? ' gold' : ''), type: 'button', onclick: () => { status = k; load(); } }, l + (k ? ' (' + (r.counts[k] || 0) + ')' : ''))));
      list.replaceChildren(...(r.items.length ? r.items.map((it) => h('div', { class: 'lc-item', tabindex: '0', role: 'button', onclick: () => open(it.ref), onkeydown: (e) => { if (e.key === 'Enter') open(it.ref); } },
        h('div', {}, h('b', {}, it.ref), h('span', { class: 'lc-pill' }, STATUS_LABEL[it.status]), h('span', { class: 'lc-pill' }, it.categoryLabel), ...(it.overdue ? [h('span', { class: 'lc-pill lc-bad' }, 'Overdue')] : []), ...(it.hasAttachment ? [h('span', { class: 'lc-pill' }, 'File')] : [])),
        h('div', {}, it.subject), h('div', { class: 'muted' }, it.name + (it.institution ? ' · ' + it.institution : '') + ' · ' + when(it.createdAtMs) + (it.assignedEmail ? ' · ' + it.assignedEmail : ''))))
        : [h('div', { class: 'muted' }, 'No enquiries here.')]));
    } catch (e) { list.replaceChildren(h('div', { class: 'lc-bad' }, failText(e))); }
  }
  async function open(ref, data) {
    let e = data;
    if (!e) { detail.replaceChildren(h('div', { class: 'muted' }, 'Opening ' + ref + '...')); try { e = await desk({ action: 'get', ref }); } catch (err) { detail.replaceChildren(h('div', { class: 'lc-bad' }, failText(err))); return; } }
    const act = async (payload, done) => { try { const r = await desk({ ref, ...payload }); toast(done); open(ref, r); load(); return r; } catch (err) { toast(failText(err)); return null; } };
    const who = h('select', { 'aria-label': 'Assign to' }, h('option', { value: '' }, 'Nobody'), ...people.map((p) => h('option', { value: p.uid }, p.email)));
    const cur = people.find((p) => p.email === e.assignedEmail); if (cur) who.value = cur.uid;
    const note = h('textarea', { class: 'lc-text', maxlength: '2000', placeholder: 'Internal note (the customer never sees this) · up to 2000 letters', 'aria-label': 'Internal note' });
    const reply = h('textarea', { class: 'lc-text', maxlength: '4000', placeholder: 'Reply to the customer (emailed to ' + e.email + ') · any length up to 4000 letters', 'aria-label': 'Reply to the customer' });
    const then = h('select', { 'aria-label': 'After replying' }, h('option', { value: 'waiting' }, 'then wait for the customer'), h('option', { value: 'resolved' }, 'then mark resolved'));
    const fileBtn = e.attachment ? h('button', { class: 'btn', type: 'button', onclick: async () => {
      try { const f = await desk({ action: 'attachment', ref }); const bin = Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0));
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bin], { type: f.type })); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); } catch (err) { toast(failText(err)); } } }, 'Download ' + e.attachment.name + ' (' + Math.ceil(e.attachment.size / 1024) + ' KB)') : null;
    detail.replaceChildren(h('div', { class: 'lc-card' },
      h('h3', {}, e.ref + ' · ' + e.subject), h('div', {}, h('span', { class: 'lc-pill' }, STATUS_LABEL[e.status]), h('span', { class: 'lc-pill' }, e.categoryLabel), ...(e.overdue ? [h('span', { class: 'lc-pill lc-bad' }, 'Overdue')] : [])),
      h('div', { class: 'muted' }, e.name + ' · ' + e.email + (e.mobile ? ' · ' + e.mobile : '') + ' · ' + e.role + (e.institution ? ' · ' + e.institution : '')),
      h('div', { class: 'muted' }, 'Received ' + when(e.createdAtMs) + ' · first reply target ' + when(e.dueFirstAtMs) + ' · resolve target ' + when(e.dueResolveAtMs)),
      h('div', { class: 'lc-msg' }, e.message), ...(e.reference ? [h('div', { class: 'muted' }, 'Bill or payment reference: ' + e.reference)] : []), ...(e.diagnostics ? [h('div', { class: 'muted' }, 'Device (shared by the person): ' + [e.diagnostics.browser, e.diagnostics.screen, e.diagnostics.language, e.diagnostics.timeZone, e.diagnostics.page].filter(Boolean).join(' · '))] : []), ...(e.source === 'account' ? [h('div', { class: 'muted' }, 'Sent from the Account Centre by a signed-in person; the reply also shows in their account.')] : []), ...(fileBtn ? [h('div', { class: 'lc-row' }, fileBtn, h('span', { class: 'muted' }, e.attachment.screen))] : []),
      h('div', { class: 'lc-row' }, h('span', {}, 'Assigned to'), who, h('button', { class: 'btn', type: 'button', onclick: () => act({ action: 'assign', to: who.value }, 'Assignment saved.') }, 'Save')),
      h('div', { class: 'lc-row' }, ...e.next.map((n) => h('button', { class: 'btn', type: 'button', onclick: () => act({ action: 'status', to: n }, STATUS_LABEL[n] + '.') }, MOVE_LABEL[n]))),
      ...(e.category === 'privacy' ? (() => { // LC-042: identity check first, then the ticket becomes a tracked data request
        const how = h('select', { 'aria-label': 'How the identity was checked' }, h('option', { value: '' }, 'How was the identity checked?'), ...VERIFY.map(([k, l]) => h('option', { value: k }, l)));
        const vnote = h('input', { type: 'text', maxlength: '200', placeholder: 'Short note (optional)', 'aria-label': 'Identity check note' });
        const kind = h('select', { 'aria-label': 'Kind of data request' }, h('option', { value: '' }, 'Kind of request'), h('option', { value: 'access' }, 'A copy of their data'), h('option', { value: 'correction' }, 'A correction'), h('option', { value: 'deletion' }, 'Deletion'), h('option', { value: 'grievance' }, 'A privacy complaint'));
        return [h('h4', {}, 'Privacy ticket'), h('div', { class: 'muted' }, e.verifiedAtMs ? 'Identity checked ' + when(e.verifiedAtMs) + ' by ' + e.verifiedBy : 'Identity not checked yet. Never ask for an OTP, PIN or password to check it.'),
          e.verifiedAtMs ? '' : h('div', { class: 'lc-row' }, how, vnote, h('button', { class: 'btn', type: 'button', onclick: () => act({ action: 'verify', method: how.value, note: vnote.value }, 'Identity check recorded.') }, 'Record identity check')),
          e.privacyRequestId ? h('div', {}, 'Data request ', h('a', { href: '#/privacy/requests' }, e.privacyRequestId), ' tracks this, with its deadlines.') : h('div', { class: 'lc-row' }, kind, h('button', { class: 'btn gold', type: 'button', onclick: () => act({ action: 'toPrivacy', kind: kind.value }, 'Moved to data requests.') }, 'Move to data requests'))]; })() : []),
      h('h4', {}, 'Reply to the customer'), reply, h('div', { class: 'lc-row' }, then, h('button', { class: 'btn gold', type: 'button', onclick: async () => {
        const r = await act({ action: 'reply', text: reply.value, then: then.value }, 'Reply saved.'); if (r && r.mailStatus && r.mailStatus !== 'sent') toast('Reply saved, but the email did not go yet. It will be retried automatically.'); } }, 'Send reply')),
      h('h4', {}, 'Internal note'), note, h('div', { class: 'lc-row' }, h('button', { class: 'btn', type: 'button', onclick: () => act({ action: 'note', text: note.value }, 'Note added.') }, 'Add note')),
      h('h4', {}, 'Timeline'), ...e.events.map((ev) => h('div', { class: 'lc-ev' + (ev.internal ? '' : ' pub') }, h('div', { class: 'muted' }, when(ev.atMs) + ' · ' + ev.by + ' · ' + (ev.internal ? 'internal' : 'customer sees this')), h('div', { style: 'white-space:pre-wrap' }, ev.text)))));
    detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  load();
}

async function targetsTab({ h, box, toast }) {
  let s; try { s = await desk({ action: 'slaGet' }); } catch (e) { box.replaceChildren(h('div', { class: 'lc-bad' }, failText(e))); return; }
  const num = (v, lab) => { const el = h('input', { type: 'number', min: '1', max: '2160', step: '1', value: v ? String(v) : '', style: 'max-width:110px', 'aria-label': lab }); return el; };
  const f1 = num(s.firstResponseHours, 'First reply hours'); const r1 = num(s.resolveHours, 'Resolve hours');
  const rows = s.categories.map(([k, l]) => { const c = s.byCategory[k] || {}; return { k, l, f: num(c.firstResponseHours, l + ' first reply hours'), r: num(c.resolveHours, l + ' resolve hours') }; });
  box.replaceChildren(h('div', { class: 'lc-card' }, h('h3', {}, 'Internal response targets'),
    h('p', { class: 'muted' }, 'These set the due times and the Overdue marks in Enquiries. They are for the team only and are not promised on the website.'),
    h('div', { class: 'lc-row' }, 'Default: first reply within', f1, 'hours, resolved within', r1, 'hours'),
    h('h4', {}, 'Different targets for a topic (leave empty to use the default)'),
    ...rows.map((x) => h('div', { class: 'lc-row' }, h('span', { style: 'min-width:210px' }, x.l), x.f, 'h first reply', x.r, 'h resolved')),
    h('div', { class: 'lc-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => {
      const byCategory = {}; rows.forEach((x) => { if (x.f.value && x.r.value) byCategory[x.k] = { firstResponseHours: Number(x.f.value), resolveHours: Number(x.r.value) }; });
      try { s = await desk({ action: 'slaSave', firstResponseHours: Number(f1.value), resolveHours: Number(r1.value), byCategory }); toast('Targets saved. New enquiries use them.'); } catch (e) { toast(failText(e)); } } }, 'Save targets'))));
}
