// AZIZ One: the "My AZIZ ID" card (ECO025). The server decides which ID this account holds; this file only shows and copies it.
export function mountAuidCard({ inst, call, h, body, load, quiet = ['unimplemented'] }) {
  const value = h('b', { style: 'display:block;font-family:monospace;letter-spacing:.08em;user-select:all' }, 'Loading.');
  const label = h('small', { style: 'display:block' }, 'AZIZ ID');
  const note = h('p', { class: 'hint', role: 'status' }, '');
  const copy = h('button', { type: 'button', disabled: true, onclick: async () => {
    try { await navigator.clipboard.writeText(value.textContent); note.textContent = 'Copied.'; }
    catch { window.getSelection().selectAllChildren(value); note.textContent = 'Press Ctrl+C, or long-press the ID, to copy it.'; }
  } }, 'Copy ID');
  const card = h('div', { class: 'card', style: 'margin-bottom:1rem;max-width:760px' }, label, value, h('div', { class: 'actions' }, copy), note);
  body.append(card);
  (load ? load() : call('institutionAuidGet', { tenantId: inst.tenantId })).then((r) => {
    label.textContent = 'AZIZ ID · ' + r.label; value.textContent = r.auid; copy.disabled = false;
    note.textContent = 'You can share this ID. It is not a password and gives nobody access to your account.';
  }).catch((error) => {
    // The server part may not be published yet: then show nothing rather than an error.
    if (quiet.some((code) => String(error && error.code).endsWith(code))) { card.remove(); return; }
    value.textContent = 'Not available'; note.textContent = 'Could not load your ID. Open this page again in a minute.';
  });
}

// Phase 05 (Mark 2): a school owner looks up one teacher by exact AZIZ ID. Only what the teacher chose to share comes back; there is no search by name.
const LABELS = { photo: 'Photo', gender: 'Gender', location: 'Location', highestQualification: 'Highest qualification', university: 'University', teachingQualifications: 'Teaching qualifications', subjects: 'Subjects', classes: 'Classes', experienceYears: 'Experience (years)', languages: 'Languages', specialization: 'Specialization', biography: 'Biography', affiliations: 'Affiliations', achievements: 'Achievements', training: 'Training', availability: 'Availability', modePreference: 'Online or offline', privateTuition: 'Private tuition' };
const showValue = (v) => (Array.isArray(v) ? v.map((x) => (x && typeof x === 'object' ? (x.day ? x.day + ' ' + x.from + '-' + x.to : '') : x)).join(', ') : v && typeof v === 'object' ? [v.locality, v.district, v.state].filter(Boolean).join(', ') : v === true ? 'Yes' : v === false ? 'No' : String(v));
// Several search results: one small card each, with a round photo (or the first letter), the name, the ID and the green tick.
export const goodPhoto = (u) => typeof u === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u);
export function teacherCards(h, list, pick) {
  const cards = list.map((p) => {
    const pic = goodPhoto(p.photoUrl) ? (() => { const im = h('img', { alt: '', width: '48', height: '48', style: 'width:48px;height:48px;object-fit:cover;border-radius:50%;border:2px solid #c9a24a;flex:none' }); im.src = p.photoUrl; return im; })()
      : h('span', { 'aria-hidden': 'true', style: 'width:48px;height:48px;flex:none;border-radius:50%;border:2px solid #c9a24a;display:flex;align-items:center;justify-content:center;font-weight:700;color:#e8c766;background:rgba(201,162,74,.12)' }, String(p.fullName || '?').trim().charAt(0).toUpperCase());
    return h('button', { type: 'button', onclick: () => pick(p), style: 'display:flex;gap:12px;align-items:center;text-align:left;width:100%;margin:0;padding:10px 12px;border-radius:14px;border:1px solid rgba(201,162,74,.35);background:rgba(255,255,255,.03);color:inherit;cursor:pointer' },
      pic, h('span', {}, h('b', { style: 'display:block' }, p.fullName || '-'), h('span', { style: 'font-family:monospace;font-size:.85em;opacity:.8' }, p.auid || ''),
        p.verificationStatus === 'verified' ? h('span', { style: 'display:block;color:#3ecf8e;font-size:.85em;font-weight:600' }, '✓ Verified by AZIZ') : null));
  });
  return h('div', {}, h('p', { class: 'hint' }, list.length + (list.length >= 20 ? '+ ' : ' ') + 'teachers found. Click one to see their profile and invite them.'),
    h('div', { style: 'display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px' }, ...cards));
}

export function mountTeacherLookup({ h, root, lookup, invite, listInvites, cancelInvite }) {
  const msg = h('p', { class: 'hint', role: 'status' }, ''); const result = h('div', {});
  const input = h('input', { maxlength: 80, placeholder: 'AZIZ ID, name, mobile or email', autocomplete: 'off', 'aria-label': 'Teacher AZIZ ID, name, mobile or email', style: 'max-width:380px' });
  // 25 Dec 2026: search by AZIZ ID, name, full mobile number or full email. Several matches show as small cards with a photo; click one to open it.
  const show = (p) => {
      result.replaceChildren();
      // Batch 9d: the teacher's picture next to the name (only a real image data link is used).
      const pic = typeof p.photoUrl === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(p.photoUrl) ? (() => { const im = h('img', { alt: 'Photo of ' + p.fullName, width: '88', height: '88', style: 'width:88px;height:88px;object-fit:cover;border-radius:50%;border:2px solid #c9a24a;float:left;margin:0 16px 8px 0' }); im.src = p.photoUrl; return im; })()
        : h('div', { 'aria-hidden': 'true', style: 'width:88px;height:88px;border-radius:50%;border:2px solid #c9a24a;float:left;margin:0 16px 8px 0;display:flex;align-items:center;justify-content:center;font-size:2rem;font-weight:700;color:#e8c766;background:rgba(201,162,74,.12)' }, String(p.fullName || '?').trim().charAt(0).toUpperCase());
      result.append(h('div', { class: 'card', style: 'overflow:hidden' }, pic, h('b', {}, p.fullName), h('div', { style: 'font-family:monospace' }, p.auid), (p.verificationStatus === 'verified' ? h('span', { style: 'display:inline-block;margin:4px 0;padding:3px 10px;border-radius:999px;background:rgba(62,207,142,.15);border:1px solid #3ecf8e;color:#3ecf8e;font-weight:700;font-size:.85rem' }, '✓ Verified by AZIZ') : h('small', {}, 'Verification: ' + (p.verificationStatus === 'pending' ? 'being checked by AZIZ' : 'not verified yet'))),
        Object.keys(p).filter((k) => LABELS[k] && k !== 'photo').map((k) => h('div', {}, h('small', {}, LABELS[k] + ': '), showValue(p[k]))), h('p', { class: 'hint' }, 'This is all the teacher has chosen to share.')));
      if (invite) result.append(inviteForm(h, p, invite, () => refreshSent(), { listInvites, cancelInvite }));
  };
  const form = h('form', { onsubmit: async (e) => { e.preventDefault(); msg.textContent = 'Searching.'; result.replaceChildren();
    try { const r = await lookup(input.value); msg.textContent = '';
      const list = Array.isArray(r.results) ? r.results : r.found && r.preview ? [r.preview] : [];
      if (!list.length) { result.append(h('p', {}, 'No teacher found. Check the ID, the spelling of the name, or the full mobile number or email.')); return; }
      if (list.length === 1) { show(list[0]); return; }
      result.append(teacherCards(h, list, (p) => { show(p); const back = h('button', { type: 'button', style: 'width:auto;margin-bottom:10px', onclick: () => form.requestSubmit() }, '← Back to the ' + list.length + ' results'); result.prepend(back); }));
    } catch (er) { msg.textContent = (er && er.message ? String(er.message).replace(/^.*?: /, '') : 'Could not check just now.'); } } },
    h('label', { style: 'grid-column:1/-1;display:flex;flex-direction:column;gap:6px' }, 'Find a teacher by AZIZ ID, name, mobile or email', h('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, input, h('button', { type: 'submit', style: 'width:auto' }, 'Find teacher'))));
  // Batch 9: the invitations this school has sent, with their state; a pending one can be withdrawn.
  const sent = h('div', {});
  async function refreshSent() {
    if (!listInvites) return;
    try {
      const items = (await listInvites()).items || [];
      sent.replaceChildren(...(items.length ? [h('h4', {}, 'Invitations sent'), ...items.slice(0, 20).map((i) => {
        const row = h('p', {}, (i.teacherAuid || '') + ' · ' + i.role + ' · ' + (Array.isArray(i.subjects) ? i.subjects.join(', ') : '') + ' · ' + i.status + ' ');
        if (i.status === 'pending' && cancelInvite) row.append(h('button', { type: 'button', onclick: async () => { try { await cancelInvite(i.id); refreshSent(); } catch (er) { msg.textContent = (er && er.message ? String(er.message).replace(/^.*?: /, '') : 'Could not withdraw.'); } } }, 'Withdraw'));
        return row; })] : []));
    } catch { sent.replaceChildren(); }
  }
  root.append(h('div', { class: 'card', style: 'margin-bottom:1rem;max-width:1100px' }, form, msg, result, sent));
  const wrap = root.closest && root.closest('.hd'); if (wrap) wrap.style.maxWidth = '1100px'; // the invite form needs room for its columns // the result sits outside the form so its grid can use the full width
  refreshSent();
}

// Batch 9 (layout v2): invite the teacher found above. Fields sit side by side in a grid; the terms are separate boxes
// (pay, hours, days, probation, notice, leave, other) and are joined into the one terms text the server keeps (at most 1000 characters).
// The teacher accepts at /teacher (after the short teacher profile, if not filled yet).
const ROLES = [['teacher', 'Teacher'], ['head-teacher', 'Head teacher'], ['coordinator', 'Coordinator']];
const EMPLOYMENT = [['full-time', 'Full-time'], ['part-time', 'Part-time'], ['visiting', 'Visiting'], ['contract', 'Contract']];
const PAY_PER = [['month', 'per month'], ['hour', 'per hour'], ['class', 'per class'], ['day', 'per day']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const GRID = 'display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px 14px;align-items:start';
export function termsText(t) {
  const parts = [];
  if (t.pay) parts.push('Pay: Rs ' + Number(t.pay).toLocaleString('en-IN') + ' ' + (PAY_PER.find((x) => x[0] === t.per) || PAY_PER[0])[1]);
  if (t.from && t.to) parts.push('Hours: ' + t.from + ' to ' + t.to);
  if (t.days && t.days.length) parts.push('Days: ' + t.days.join(', '));
  if (t.probation) parts.push('Probation: ' + t.probation + ' month' + (Number(t.probation) === 1 ? '' : 's'));
  if (t.notice) parts.push('Notice period: ' + t.notice + ' days');
  if (t.leave) parts.push('Paid leave: ' + t.leave + ' days a year');
  if (t.other) parts.push('Other: ' + String(t.other).trim());
  return parts.join(' | ').slice(0, 1000);
}
// Batch 21g: also used by coaching centres (with Batches), so the invite looks the same for a school and a coaching centre.
export function inviteForm(h, p, invite, done, opts = {}) {
  const sel = (opts, label) => { const s = h('select', { 'aria-label': label }); for (const [v, l] of opts) { const o = h('option', { value: v }); o.textContent = l; s.append(o); } return s; };
  const num = (label, ph, max) => h('input', { type: 'text', inputmode: 'numeric', maxlength: String(max), placeholder: ph, 'aria-label': label });
  const role = sel(ROLES, 'Role'); const emp = sel(EMPLOYMENT, 'Employment');
  const subjects = h('input', { maxlength: 300, placeholder: 'Maths, Physics', 'aria-label': 'Subjects' });
  const classes = h('input', { maxlength: 300, placeholder: 'Class 8, Class 9', 'aria-label': 'Classes' });
  const batches = opts.batches ? h('input', { maxlength: 300, placeholder: 'Morning batch, Evening batch', 'aria-label': 'Batches' }) : null;
  const start = h('input', { type: 'date', 'aria-label': 'Start date' }); start.value = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const pay = num('Pay amount', '15000', 7); const per = sel(PAY_PER, 'Pay per');
  const from = h('input', { type: 'time', value: '09:00', 'aria-label': 'Starts at' }); const to = h('input', { type: 'time', value: '15:00', 'aria-label': 'Ends at' });
  const probation = num('Probation months', '3', 2); const notice = num('Notice days', '30', 3); const leave = num('Paid leave days', '12', 3);
  const dayBoxes = DAYS.map((d, i) => { const c = h('input', { type: 'checkbox', value: d, 'aria-label': d }); c.checked = i < 6; return c; });
  const days = h('div', { style: 'display:flex;flex-wrap:wrap;gap:6px 12px' }, ...dayBoxes.map((c) => h('label', { style: 'display:flex;gap:4px;align-items:center;width:auto' }, c, c.value)));
  const other = h('textarea', { rows: 2, maxlength: 400, placeholder: 'Anything else: duties, documents to bring, transport', 'aria-label': 'Other conditions', style: 'width:100%;box-sizing:border-box;background:rgba(8,13,28,.85);color:inherit;border:1px solid rgba(216,180,95,.3);border-radius:12px;padding:12px 14px;font:inherit;resize:vertical' });
  const out = h('p', { class: 'hint', role: 'status' }, '');
  const split = (v) => String(v || '').split(',').map((x) => x.trim()).filter(Boolean);
  const cell = (label, input, wide) => h('label', { style: 'display:flex;flex-direction:column;gap:4px;margin:0' + (wide ? ';grid-column:1/-1' : '') }, label, input);
  const bad = (input, text) => { out.textContent = text; input.style.outline = '2px solid #e5484d'; input.focus(); };
  const go = h('button', { type: 'button', class: 'gold' }, 'Send invitation');
  go.addEventListener('click', async () => {
    for (const x of [subjects, pay, probation, notice, leave]) x.style.outline = '';
    if (!split(subjects.value).length) return bad(subjects, 'Add at least one subject.');
    for (const [x, name] of [[pay, 'Pay'], [probation, 'Probation'], [notice, 'Notice period'], [leave, 'Paid leave']]) if (x.value.trim() && !/^\d+$/.test(x.value.trim())) return bad(x, name + ': whole numbers only.');
    if (!pay.value.trim()) return bad(pay, 'Enter the pay.');
    const terms = termsText({ pay: pay.value.trim(), per: per.value, from: from.value, to: to.value, days: dayBoxes.filter((c) => c.checked).map((c) => c.value), probation: probation.value.trim(), notice: notice.value.trim(), leave: leave.value.trim(), other: other.value });
    go.disabled = true; out.textContent = 'Sending.';
    try {
      await invite({ auid: p.auid, role: role.value, employmentType: emp.value, subjects: split(subjects.value), classes: split(classes.value), batches: batches ? split(batches.value) : [], startDate: start.value, terms });
      // Batch 21i: the form closes and a clear confirmation takes its place.
      card.replaceChildren(sentPanel({ fullName: p.fullName, profilePending: p.profilePending, atMs: Date.now() }));
      if (done) done();
    } catch (er) { out.textContent = (er && er.message ? String(er.message).replace(/^.*?: /, '') : 'Could not send. Try again.'); go.disabled = false; }
  });
  const sec = (title) => h('h5', { style: 'grid-column:1/-1;margin:8px 0 0;font-size:.95rem;opacity:.85' }, title);
  const fmt = (ms) => { const d = new Date(Number(ms) + 330 * 60000).toISOString(); return d.slice(8, 10) + '-' + d.slice(5, 7) + '-' + d.slice(0, 4); };
  // A sent invitation: what was sent, when, and until when the teacher can reply. A pending one can be cancelled, which brings the form back.
  function sentPanel(i) {
    const msg2 = h('p', { class: 'hint', role: 'status' }, '');
    const cancel = i.id && opts.cancelInvite ? h('button', { type: 'button' }, 'Cancel invitation') : null;
    if (cancel) cancel.addEventListener('click', async () => { cancel.disabled = true; msg2.textContent = 'Cancelling.'; try { await opts.cancelInvite(i.id); card.replaceChildren(...formKids); if (done) done(); } catch (er) { cancel.disabled = false; msg2.textContent = er && er.message ? String(er.message).replace(/^.*?: /, '') : 'Could not cancel. Try again.'; } });
    return h('div', { role: 'status', style: 'display:flex;gap:14px;align-items:flex-start' },
      h('div', { 'aria-hidden': 'true', style: 'flex:0 0 auto;width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.5rem;font-weight:700;color:#0b1b12;background:#34D399' }, '✓'),
      h('div', {}, h('h4', { style: 'margin:0 0 4px;color:#34D399' }, i.already ? 'Invitation already sent' : 'Invitation sent successfully'),
        h('p', { style: 'margin:0 0 4px' }, 'To ' + i.fullName + (i.atMs ? ' on ' + fmt(i.atMs) : '') + (i.expiresAtMs ? ' · they can reply until ' + fmt(i.expiresAtMs) : '') + '.'),
        h('p', { class: 'hint', style: 'margin:0 0 8px' }, i.profilePending ? 'They first fill the short teacher profile at /teacher, then accept there. They join your team only after they accept.' : 'They accept it at /teacher. They join your team only after they accept.'),
        ...(cancel ? [cancel] : []), msg2));
  }
  const card = h('div', { class: 'card', style: 'margin-top:12px' });
  const formKids = [h('h4', {}, 'Invite ' + p.fullName + ' to teach here'),
    h('div', { style: GRID },
      sec('The job'), cell('Role', role), cell('Employment', emp), cell('Start date', start), cell('Subjects *', subjects), cell('Classes', classes), ...(batches ? [cell('Batches', batches)] : []),
      sec('Pay and time'), cell('Pay (Rs) *', pay), cell('Pay is', per), cell('Starts at', from), cell('Ends at', to), cell('Working days', days, true),
      sec('Conditions'), cell('Probation (months)', probation), cell('Notice period (days)', notice), cell('Paid leave (days a year)', leave), cell('Other conditions', other, true)),
    h('div', { style: 'display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin-top:12px' }, go, out)];
  card.append(...formKids);
  // Searching the same teacher again shows the invitation already sent (still waiting for a reply) instead of an empty form.
  if (opts.listInvites) opts.listInvites().then((r) => { const pend = ((r && r.items) || []).find((x) => x.status === 'pending' && x.teacherAuid === p.auid);
    if (pend) card.replaceChildren(sentPanel({ id: pend.id, fullName: p.fullName, profilePending: p.profilePending, atMs: pend.createdAtMs || pend.sentAtMs || 0, expiresAtMs: pend.expiresAtMs, already: true })); }).catch(() => {});
  return card;
}

const el = (tag, attrs = {}, ...kids) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === false || v === undefined) continue; if (k.startsWith('on')) node.addEventListener(k.slice(2), v); else node.setAttribute(k, v === true ? '' : v); }
  node.append(...kids);
  return node;
};

// The school app (owner and teacher panels). If the server part is not published yet, nothing is shown.
export async function mountSchoolAuidCard({ app, schoolId, root }) {
  if (!root) return;
  const token = String(Math.random());
  root.dataset.token = token;
  const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
  if (root.dataset.token !== token) return; // signed out or switched account meanwhile
  const get = httpsCallable(getFunctions(app, 'asia-south1'), 'schoolAuidGet');
  const find = httpsCallable(getFunctions(app, 'asia-south1'), 'schoolTeacherLookup');
  root.replaceChildren();
  mountAuidCard({ h: el, body: root, load: async () => (await get({ schoolId })).data, quiet: ['unimplemented', 'not-found', 'internal'] });
  if (root.id === 'school-auid-owner') {
    const fn = (name) => httpsCallable(getFunctions(app, 'asia-south1'), name);
    // Batch 102: People › Teacher profiles has the same tabs as a coaching centre's Teachers: Teachers, Assign to classes,
    // Class teachers, Find a teacher, Invitations, Team & resignations. Assign to classes and Class teachers are the school's own
    // screens, moved into the tab while it is open and put back afterwards (nothing is copied).
    const peopleTile = document.getElementById('people-teachers');
    if (peopleTile) mountTeacherTabs({ sec: peopleTile, fn, schoolId, find });
    else { const box = el('div', { id: 'teacher-find' }); root.append(box); mountTeacherLookup({ h: el, root: box, lookup: async (query) => (await find({ schoolId, query })).data }); }
  }
}

// ---------- Batch 102: the school's Teachers tabs ----------
const TT_CSS = '#people-teachers .tt-tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:.4rem 0 1rem}#people-teachers .tt-tabs button{width:auto;margin:0;border-radius:99px;padding:.55rem 1.1rem}'
  + '#people-teachers .tt-tabs button[aria-current]{background:linear-gradient(135deg,#e9c977,#b98d3c);color:#15110a;border-color:transparent}'
  + '#people-teachers[data-ttab]:not([data-ttab="teachers"])>.ph{display:none!important}#people-teachers .tt-panel>.mod,#people-teachers .tt-panel>section{display:block!important}'
  + '#people-teachers .tt-table{width:100%;border-collapse:collapse}#people-teachers .tt-table th{text-align:left;color:#C6A45D;padding:.55rem;border-bottom:1px solid #2A3550}#people-teachers .tt-table td{padding:.55rem;border-bottom:1px solid #1d2638;vertical-align:top}'
  + '#people-teachers .sp .tabs2 button.on,#people-teachers .sp .sp-quick.on{background:linear-gradient(135deg,#e9c977,#b98d3c)!important;color:#15110a!important;border-color:transparent!important;font-weight:700;box-shadow:0 0 0 2px rgba(233,201,119,.35),0 0 18px rgba(233,201,119,.45)!important}#people-teachers .sp .tabs2 button.on::before,#people-teachers .sp .sp-quick.on::before{content:"● ";font-size:.7em;vertical-align:middle}'
  + '#people-teachers .sp button.on:not(.sp-quick),#people-teachers .sp button[aria-pressed="true"],#people-teachers .sp button[aria-current]{box-shadow:0 0 0 2px rgba(233,201,119,.35),0 0 16px rgba(233,201,119,.35)!important;border-color:#e9c977!important}#people-teachers .tt-tabs button[aria-current]{box-shadow:0 0 0 2px rgba(233,201,119,.35),0 0 18px rgba(233,201,119,.45)}'
  + '#people-teachers .tt-acts{display:flex;gap:.4rem;flex-wrap:wrap}#people-teachers .tt-acts button,#people-teachers .tt-row button{width:auto;margin:0}#people-teachers .tt-row{display:flex;gap:.6rem;flex-wrap:wrap;align-items:center;margin:.4rem 0}';
const ERR = (e) => (e && e.message ? String(e.message).replace(/^.*?: /, '') : 'Something went wrong. Try again.');
const loadingP = () => el('p', { class: 'hint' }, 'Loading.');
function ttTable(head, rows, empty) {
  if (!rows.length) return el('p', { class: 'hint' }, empty);
  return el('table', { class: 'tt-table' }, el('thead', {}, el('tr', {}, ...head.map((x) => el('th', {}, x)))), el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c) => el('td', {}, c == null ? '' : c))))));
}
const btn = (label, onclick, cls) => { const b = el('button', { type: 'button', ...(cls ? { class: cls } : {}) }, label); b.addEventListener('click', onclick); return b; };
// The school's own module (a direct section of the dashboard) found by its id or by its heading.
function moduleOf(idOrTitle) {
  const byId = document.getElementById(idOrTitle); if (byId) return byId;
  const want = idOrTitle.toLowerCase(); const dash = document.getElementById('people-teachers')?.parentElement;
  return [...(dash ? dash.children : [])].find((m) => m.tagName === 'SECTION' && !m.id && (m.querySelector('h1,h2,h3')?.textContent || '').trim().toLowerCase() === want) || null;
}
export function mountTeacherTabs({ sec, fn, schoolId, find }) {
  if (sec.dataset.ttDone) return; sec.dataset.ttDone = '1';
  if (!document.getElementById('tt-style')) { const st = document.createElement('style'); st.id = 'tt-style'; st.textContent = TT_CSS; document.head.append(st); }
  const TABS = [['teachers', 'Teachers'], ['classes', 'Assign to classes'], ['classteachers', 'Class teachers'], ['find', 'Find a teacher'], ['invites', 'Invitations'], ['team', 'Team & resignations']];
  const bar = el('div', { class: 'tt-tabs', role: 'tablist', 'aria-label': 'Teachers' }); const panel = el('div', { class: 'tt-panel' });
  (sec.querySelector('h3') || sec.firstChild)?.after(bar, panel);
  let borrowed = null; // { el, mark }
  const giveBack = () => { if (!borrowed) return; const { el: m, mark, wasHidden } = borrowed; borrowed = null; m.hidden = wasHidden; if (mark.isConnected) mark.replaceWith(m); };
  const borrow = (key, emptyText, into = panel) => {
    giveBack(); const m = moduleOf(key);
    if (!m || m.hasAttribute('data-off')) return el('p', { class: 'hint' }, emptyText);
    if (m.hasAttribute('data-plan-lock')) return el('p', { class: 'hint' }, '🔒 This part is not in your plan.');
    const mark = document.createComment('tt-' + key); m.before(mark); borrowed = { el: m, mark, wasHidden: m.hidden }; m.hidden = false; into.append(m);
    m.dispatchEvent(new CustomEvent('mod-open', { bubbles: true })); return null;
  };
  // Leaving Teacher profiles (another module, All modules, Back) puts a moved screen back where it was.
  new MutationObserver(() => { if (!sec.classList.contains('mod-open')) giveBack(); }).observe(sec, { attributes: true, attributeFilter: ['class', 'hidden'] });
  const TAB_KEYS = TABS.map(([k]) => k).concat('add');
  const fromAddress = () => { const m = /[#&]tt=([a-z]+)/.exec(location.hash); return m && TAB_KEYS.includes(m[1]) ? m[1] : 'teachers'; };
  const keepAddress = (key) => { try { const h = location.hash.replace(/&tt=[a-z]+/, ''); if (/[#&]m=people-teachers(&|$)/.test(h)) history.replaceState(history.state, '', location.pathname + location.search + h + (key === 'teachers' ? '' : '&tt=' + key)); } catch { /* the address stays */ } };
  const show = (key) => {
    keepAddress(key); giveBack(); sec.dataset.ttab = key === 'add' ? 'add' : key;
    bar.replaceChildren(...TABS.map(([k, l]) => { const b = btn(l, () => show(k)); b.setAttribute('role', 'tab'); const on = k === key || (key === 'add' && k === 'teachers'); if (on) b.setAttribute('aria-current', 'true'); b.setAttribute('aria-selected', String(on)); return b; }));
    panel.replaceChildren();
    if (key === 'teachers') { panel.append(el('div', { class: 'tt-row' }, btn('＋ Add teacher', () => show('add'), 'gold'))); return; } // the profile cards (People hub) show below
    if (key === 'add') { panel.append(addTeacher()); return; }
    // Batch 104: Assign to classes is the same timetable planner as a coaching centre's (Planner, Weekly view, Calendar, Smart assign,
    // Conflicts, Workload, Substitutes, Publish checklist, Reports, Progress, Scenarios, History, Import & bulk, Period setup, Teacher subjects),
    // on the school's own timetable (schoolSchedule). Quick access holds the school's older Teacher Assignment screen (routine builder, quick add).
    if (key === 'classes') { const holder = el('div', {}); panel.append(holder);
      import('./schedule-ui.mjs?v=sp-10').then((m) => m.mountSchedulePlanner({ box: holder, title: 'Assign to classes', api: async (action, data) => (await fn('schoolSchedule')({ schoolId, action, ...(data || {}) })).data,
        quick: (hb) => { hb.append(el('p', { class: 'hint' }, 'Quick access: the older Teacher Assignment screen. Build one teacher\'s day, or add one class and subject without periods. It decides which classes and subjects a teacher can work in; the timetable above never changes that.'));
          const n = borrow('Teacher Assignment', 'Teacher Assignment is not available for this account.', hb); if (n) hb.append(n); } }))
        .catch(() => { holder.append(el('p', { class: 'hint' }, 'The planner could not open. Check the internet and try again.')); const n = borrow('Teacher Assignment', 'Teacher Assignment is not available for this account.'); if (n) panel.append(n); });
      return; }
    if (key === 'classteachers') { const n = borrow('class-teachers', 'Class teachers is not available for this account.'); if (n) panel.append(n); return; }
    if (key === 'find') { const box = el('div', {}); panel.append(el('p', { class: 'hint' }, 'Search by the teacher\'s AZIZ ID (it starts with TCH), their name, or their full mobile number or email. You see only what they share, and you can invite them from the result.'), box);
      mountTeacherLookup({ h: el, root: box, lookup: async (query) => (await find({ schoolId, query })).data, invite: async (d) => (await fn('schoolTeacherInvite')({ schoolId, ...d })).data,
        listInvites: async () => (await fn('schoolInviteList')({ schoolId })).data, cancelInvite: async (inviteId) => (await fn('schoolInviteCancel')({ schoolId, inviteId })).data }); return; }
    if (key === 'invites') { panel.append(invitations()); return; }
    if (key === 'team') panel.append(team());
  };
  // Batch 103: Add teacher, like a coaching centre's: by AZIZ ID (the teacher accepts the invitation), or by email (they sign in with it and accept).
  const addTeacher = () => {
    const box = el('div', {});
    const idBox = el('div', {});
    mountTeacherLookup({ h: el, root: idBox, lookup: async (query) => (await find({ schoolId, query })).data, invite: async (d) => (await fn('schoolTeacherInvite')({ schoolId, ...d })).data,
      listInvites: async () => (await fn('schoolInviteList')({ schoolId })).data, cancelInvite: async (inviteId) => (await fn('schoolInviteCancel')({ schoolId, inviteId })).data });
    const email = el('input', { type: 'email', maxlength: 120, placeholder: 'teacher@example.com', 'aria-label': 'Teacher email', autocomplete: 'off', style: 'max-width:360px' });
    const msg = el('p', { class: 'hint', role: 'status' });
    const send = () => {
      const v = email.value.trim(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { msg.textContent = 'Type the teacher\'s full email address.'; return; }
      const form = document.getElementById('invite-form'); if (!form) { msg.textContent = 'Invitations by email are not available for this account.'; return; }
      form.elements.namedItem('email').value = v; form.elements.namedItem('role').value = 'teacher';
      const status = document.getElementById('plan-status'); // the People and roles screen reports there
      const before = status ? status.textContent : ''; msg.textContent = 'Sending.';
      if (status) { const ob = new MutationObserver(() => { if (status.textContent && status.textContent !== before) { msg.textContent = status.textContent; ob.disconnect(); } }); ob.observe(status, { childList: true, characterData: true, subtree: true }); setTimeout(() => ob.disconnect(), 15000); }
      form.requestSubmit(); email.value = '';
      setTimeout(() => { if (msg.textContent === 'Sending.') msg.textContent = 'Invitation saved. Ask the teacher to sign in with that email on this page and press Accept.'; }, 4000);
    };
    box.append(el('div', { class: 'tt-row' }, btn('← Back to Teachers', () => show('teachers'))),
      el('h3', {}, 'Add teacher'),
      el('div', { class: 'card', style: 'margin:.6rem 0' }, el('h4', { style: 'margin-top:0' }, '1. The teacher has an AZIZ ID (recommended)'),
        el('p', { class: 'hint' }, 'Find them by AZIZ ID (it starts with TCH), name, mobile or email, then fill in the invitation. They join your school when they accept. Their name, photo and qualifications then come from their own AZIZ profile.'), idBox),
      el('div', { class: 'card', style: 'margin:.6rem 0' }, el('h4', { style: 'margin-top:0' }, '2. No AZIZ ID yet? Invite by email'),
        el('p', { class: 'hint' }, 'Type their email and press Send invitation. They sign in on this page with that same email and press Accept. You can give them a class and subject in Assign to classes.'),
        el('div', { class: 'tt-row' }, email, btn('Send invitation', send, 'gold')), msg));
    return box;
  };
  const invitations = () => {
    const box = el('div', {}, loadingP()); const m = el('p', { class: 'hint', role: 'status' });
    const load = async () => { try { const r = (await fn('schoolInviteList')({ schoolId })).data; const items = r.items || [];
      box.replaceChildren(m, ttTable(['Teacher ID', 'Role', 'Employment', 'Subjects', 'Status', 'Reply by', ''], items.map((i) => [i.teacherAuid || '', i.role || '', i.employmentType || '', Array.isArray(i.subjects) ? i.subjects.join(', ') : '', i.status || '',
        i.expiresAtMs ? new Date(i.expiresAtMs).toLocaleDateString('en-IN') : '', i.status === 'pending' ? btn('Cancel', async () => { m.textContent = 'Cancelling.'; try { await fn('schoolInviteCancel')({ schoolId, inviteId: i.id }); m.textContent = ''; load(); } catch (e) { m.textContent = ERR(e); } }) : '']),
        'No invitations yet. Use Find a teacher, then invite.')); } catch (e) { box.replaceChildren(el('p', { class: 'hint' }, ERR(e))); } };
    load(); return box;
  };
  const team = () => {
    const box = el('div', {}, loadingP()); const m = el('p', { class: 'hint', role: 'status' });
    const reason = el('input', { maxlength: 500, placeholder: 'Reason (needed for notice, suspend, end and decline)', 'aria-label': 'Reason', style: 'width:100%;max-width:640px' });
    const archived = el('input', { type: 'checkbox', 'aria-label': 'Show archived' });
    const when = (ms) => (ms ? new Date(ms - 1).toLocaleDateString('en-IN') : '');
    const act = async (call, extra) => { m.textContent = 'Saving.'; try { await fn(call)({ schoolId, ...extra }); m.textContent = 'Saved.'; load(); } catch (e) { m.textContent = ERR(e); } };
    const moves = { active: [['notice', 'Give notice'], ['suspend', 'Suspend'], ['end', 'End']], notice: [['withdraw-notice', 'Withdraw notice'], ['suspend', 'Suspend'], ['end', 'End']], suspended: [['reactivate', 'Reactivate'], ['end', 'End']], ended: [['archive', 'Archive']], archived: [] };
    // Hours worked here, and (only if the teacher agreed) when they are free.
    const peek = () => { const out = el('div', {}); const mm = el('p', { class: 'hint', role: 'status' }); const id = el('input', { placeholder: 'TCH7K2M9QXA', maxlength: 12, 'aria-label': 'Teacher AZIZ ID', style: 'text-transform:uppercase;font-family:monospace;max-width:220px' });
      const hours = (x) => Math.floor(x / 60) + ' h ' + (x % 60) + ' min';
      const run = async (call) => { out.replaceChildren(); mm.textContent = 'Checking.'; try { const r = (await fn(call)({ schoolId, auid: id.value })).data; mm.textContent = '';
        if (call === 'schoolTeacherWorkload') out.append(el('p', {}, 'Weekly teaching time here: ' + hours(r.totalMinutes || 0)));
        else if (!r.shared) out.append(el('p', { class: 'hint' }, 'This teacher has not shared their free time.'));
        else out.append(el('p', { class: 'hint' }, 'Busy times (India time). Everything else is free.'), ...(r.days || []).map((d) => el('p', {}, d.dayName + ': ' + (d.busy.length ? d.busy.map((b) => b.start + '-' + b.end).join(', ') : 'free all day')))); } catch (e) { mm.textContent = ERR(e); } };
      return el('div', { class: 'card', style: 'margin:.6rem 0' }, el('b', {}, 'Hours and free time'), el('div', { class: 'tt-row' }, id, btn('Hours here', () => run('schoolTeacherWorkload')), btn('Free time', () => run('schoolTeacherAvailability'))), mm, out); };
    const load = async () => { try { const r = (await fn('schoolEmploymentList')({ schoolId, includeArchived: archived.checked })).data; const names = Object.fromEntries((r.members || []).map((x) => [x.auid, x.name]));
      const open = (r.requests || []).filter((q) => q.status === 'requested');
      box.replaceChildren(m, peek(), el('label', { style: 'display:block;margin:.4rem 0' }, reason), el('div', { class: 'tt-row' }, el('label', {}, archived, ' Show archived'), btn('Refresh', load)),
        ttTable(['Teacher', 'AZIZ ID', 'Role', 'Employment', 'State', ''], (r.members || []).map((x) => [x.name || '', x.auid || '', (x.roles || []).join(', '), x.employmentType || '-',
          (x.state || '') + (x.state === 'notice' ? ' until ' + when(x.noticeEndsMs) : '') + (x.endReason ? ' (' + x.endReason + ')' : ''),
          el('span', { class: 'tt-acts' }, ...(moves[x.state] || []).map(([a, l]) => btn(l, () => act('schoolEmploymentSet', { auid: x.auid, action: a, reason: reason.value }))))]),
          'Nobody has joined with an AZIZ ID yet. Invite a teacher from Find a teacher.'),
        el('h4', { style: 'margin-top:1.2rem' }, 'Teacher resignations'),
        open.length ? el('div', {}, ...open.map((q) => { const why = el('input', { maxlength: 500, placeholder: 'Reason, if you decline (at least 5 letters)', 'aria-label': 'Reason for declining' });
          return el('div', { style: 'border-top:1px solid var(--line);padding:10px 0' }, el('p', {}, el('b', {}, names[q.teacherAuid] || q.teacherAuid || 'A teacher'), ' (' + (q.teacherAuid || '') + ') wants to leave. Last day: ' + String(q.lastDay || '').split('-').reverse().join('-') + (q.note ? '. Reason: ' + q.note : '.')),
            el('div', { class: 'tt-row' }, btn('Accept', () => act('schoolSeparationRespond', { id: q.id, decision: 'accept' }), 'gold'), why, btn('Decline', () => act('schoolSeparationRespond', { id: q.id, decision: 'decline', reason: why.value })))); }))
          : el('p', { class: 'hint' }, 'No resignations waiting. When a teacher presses Resign on their AZIZ teacher page, it appears here to accept or decline.'));
    } catch (e) { box.replaceChildren(el('p', { class: 'hint' }, ERR(e))); } };
    load(); return box;
  };
  show(fromAddress());
  // Opening Teacher profiles again (from the module list) starts where the address says.
  sec.addEventListener('mod-open', (e) => { if (e.target === sec) { const k = fromAddress(); if (k !== sec.dataset.ttab) show(k); } });
}
