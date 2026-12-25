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
    // 25 Dec 2026: the teacher search lives in People › Teacher profiles, not on the home page.
    const peopleTile = document.getElementById('people-teachers');
    const box = el('div', { id: 'teacher-find' });
    if (peopleTile) { document.getElementById('teacher-find')?.remove(); (peopleTile.querySelector('h3') || peopleTile.firstChild)?.after(box); } else root.append(box);
    mountTeacherLookup({ h: el, root: box, lookup: async (query) => (await find({ schoolId, query })).data,
      invite: async (d) => (await fn('schoolTeacherInvite')({ schoolId, ...d })).data,
      listInvites: async () => (await fn('schoolInviteList')({ schoolId })).data,
      cancelInvite: async (inviteId) => (await fn('schoolInviteCancel')({ schoolId, inviteId })).data });
    // Batch 21h: teachers' resignations. Accept (they work until the last day they chose) or decline with a reason.
    const rbox = el('div', { class: 'card', style: 'margin-top:14px' }); box.after(rbox);
    const loadResign = async () => {
      let r; try { r = (await fn('schoolEmploymentList')({ schoolId })).data; } catch (e) { rbox.replaceChildren(el('h4', {}, 'Teacher resignations'), el('p', { class: 'hint' }, 'Could not load resignations just now. Refresh the page to try again.')); return; }
      const open = (r.requests || []).filter((q) => q.status === 'requested'); const names = Object.fromEntries((r.members || []).map((m) => [m.auid, m.name]));
      const msg = el('p', { class: 'hint', role: 'status' });
      const act = async (q, decision, reason) => { msg.textContent = 'Saving.'; try { await fn('schoolSeparationRespond')({ schoolId, id: q.id, decision, ...(reason ? { reason } : {}) }); await loadResign(); } catch (e) { msg.textContent = e && e.message ? String(e.message).replace(/^.*?: /, '') : 'Could not save. Try again.'; } };
      rbox.replaceChildren(el('h4', {}, 'Teacher resignations'), open.length ? el('div', {}, ...open.map((q) => { const why = el('input', { maxlength: 500, placeholder: 'Reason, if you decline (at least 5 letters)', 'aria-label': 'Reason for declining' });
        return el('div', { style: 'border-top:1px solid var(--line);padding:10px 0' }, el('p', {}, el('b', {}, names[q.teacherAuid] || q.teacherAuid || 'A teacher'), ' (' + (q.teacherAuid || '') + ') wants to leave. Last day: ' + q.lastDay.split('-').reverse().join('-') + (q.note ? '. Reason: ' + q.note : '.')),
          el('div', { style: 'display:flex;gap:10px;flex-wrap:wrap;align-items:center' }, (() => { const b = el('button', { type: 'button', class: 'gold' }, 'Accept'); b.addEventListener('click', () => act(q, 'accept')); return b; })(), why, (() => { const b = el('button', { type: 'button' }, 'Decline'); b.addEventListener('click', () => act(q, 'decline', why.value)); return b; })())); })) : el('p', { class: 'hint' }, 'No resignations waiting. When a teacher presses Resign on their AZIZ teacher page, it appears here to accept or decline.'), msg);
    };
    loadResign();
  }
}
