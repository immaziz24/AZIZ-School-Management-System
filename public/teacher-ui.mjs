// AZIZ One: free independent teacher registration and professional profile (ECO031 to ECO045). All saving goes through the server; this file only shows forms.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const auth = getAuth(app); const fns = getFunctions(app, 'asia-south1');
const call = async (n, d) => (await httpsCallable(fns, n)(d || {})).data;
const root = document.querySelector('#root');
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid !== undefined && kid !== null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};
const say = (box, text, good) => { box.textContent = text; box.className = good ? 'ok' : 'err'; };
const oops = (e) => String((e && e.message) || 'Something went wrong. Try again.').replace(/^.*?:\s*/, '');
const field = (label, input, hint) => h('label', {}, label, input, hint ? h('small', { class: 'hint' }, hint) : null);

function entry() {
  const msg = h('p', { class: 'err', role: 'status' });
  const form = h('form', { onsubmit: async (e) => {
    e.preventDefault(); const f = new FormData(e.target); const mode = e.submitter && e.submitter.value; say(msg, 'Please wait.', true);
    const email = String(f.get('email')).trim(); const pw = String(f.get('password'));
    try { if (mode === 'new') await createUserWithEmailAndPassword(auth, email, pw); else await signInWithEmailAndPassword(auth, email, pw); }
    catch (error) { if (error && error.code === 'auth/multi-factor-auth-required') { try { const m = await import('./mfa-step.mjs?v=mf-2'); say(msg, (await m.finishSecondStep(auth, error)) ? 'Signed in.' : 'Sign-in cancelled.'); } catch (e2) { say(msg, e2.message); } return; }
      say(msg, mode === 'new' ? 'Could not create the account. If this email is already registered, sign in instead.' : 'That email or password is not right.'); }
  } },
    field('Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
    field('Password', h('input', { name: 'password', type: 'password', required: true, minlength: 8, autocomplete: 'current-password' }), 'At least 8 characters.'),
    h('button', { class: 'gold', type: 'submit', value: 'new' }, 'Create free account'), h('button', { type: 'submit', value: 'in' }, 'Sign in'),
    h('button', { type: 'button', onclick: async () => { const em = form.querySelector('[name=email]').value.trim(); if (!em) return say(msg, 'Type your email first.'); try { await sendPasswordResetEmail(auth, em); say(msg, 'If that email has an account, a reset link is on its way.', true); } catch { say(msg, 'Could not send the link.'); } } }, 'Forgot password'),
    msg);
  root.replaceChildren(h('h1', {}, 'AZIZ One for teachers'), h('p', { class: 'hint' }, 'Free. One professional profile and one AZIZ ID that stays yours when you change centres.'), h('div', { class: 'panel' }, form));
}

function verifyEmail() {
  const msg = h('p', { class: 'err', role: 'status' });
  const send = async () => { try { const r = await call('sendInstitutionVerification'); if (r.status === 'verified') return start(); say(msg, r.status === 'sent' ? 'A 6-digit code was sent to your email.' : r.status === 'wait' ? 'Wait ' + r.seconds + ' seconds before asking again.' : 'Could not send the code now.', r.status === 'sent'); } catch (e) { say(msg, oops(e)); } };
  root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Verify your email'), h('p', { class: 'hint' }, 'We send a 6-digit code to ' + auth.currentUser.email + '. This proves the email is yours.'),
    h('button', { class: 'gold', onclick: send }, 'Send code'),
    h('form', { onsubmit: async (e) => { e.preventDefault(); try { await call('verifyInstitutionOtp', { code: new FormData(e.target).get('code') }); await auth.currentUser.getIdToken(true); start(); } catch (er) { say(msg, oops(er)); } } },
      field('Code from the email', h('input', { name: 'code', inputmode: 'numeric', maxlength: 6, pattern: '[0-9]{6}', required: true })), h('button', { type: 'submit' }, 'Verify')), msg,
    h('button', { onclick: () => signOut(auth) }, 'Sign out')));
}

async function register() {
  const msg = h('p', { class: 'err', role: 'status' }); const link = h('p', { class: 'hint' });
  const mobile = h('input', { name: 'mobile', required: true, inputmode: 'tel', autocomplete: 'tel' });
  mobile.addEventListener('blur', async () => { // ECO044: tell the person early if this mobile already belongs to an AZIZ teacher account
    if (!mobile.value.trim()) return; try { const r = await call('teacherLinkCheck', { mobile: mobile.value }); link.textContent = r.existing ? 'An AZIZ teacher account already uses this contact. Sign in to that account instead of creating a new one.' : ''; } catch { link.textContent = ''; } });
  root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Register as a teacher'),
    h('form', { onsubmit: async (e) => { e.preventDefault(); const f = new FormData(e.target); say(msg, 'Creating your profile.', true);
      try { await call('teacherRegister', { values: { fullName: f.get('fullName'), mobile: f.get('mobile') } }); start(); } catch (er) { say(msg, oops(er)); } } },
      field('Full name', h('input', { name: 'fullName', required: true, autocomplete: 'name' })), field('Mobile number', mobile, 'With or without +91. Your mobile stays "self-declared" until AZIZ confirms it.'), link,
      h('button', { class: 'gold', type: 'submit' }, 'Create my teacher profile'), msg), h('button', { onclick: () => signOut(auth) }, 'Sign out')));
}

const TEXT = [['highestQualification', 'Highest qualification'], ['university', 'University or institution'], ['teachingQualifications', 'Teaching qualifications (B.Ed, D.El.Ed, TET)'], ['specialization', 'Teaching specialization'],
  ['biography', 'Professional biography'], ['previousEmployment', 'Previous employment'], ['affiliations', 'Current affiliations'], ['achievements', 'Achievements'], ['training', 'Training and certifications'], ['address', 'Address']];
const SHARE = [['subjects', 'Subjects'], ['classes', 'Classes'], ['highestQualification', 'Highest qualification'], ['experienceYears', 'Experience'], ['languages', 'Languages'], ['biography', 'Biography'], ['location', 'Location'], ['availability', 'Availability'], ['photo', 'Photo']];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pill = (s) => h('span', { class: 'tagv ' + (s === 'verified' ? 'verified' : '') }, s === 'verified' ? 'verified' : 'self-declared');

// ECO033: prove the mobile number is yours with a 6-digit code sent to it.
function mobileBox(p, st) {
  if (st.mobile === 'verified') return h('p', { class: 'ok' }, 'Your mobile number is verified.');
  const msg = h('p', { class: 'err', role: 'status' }); const code = h('input', { inputmode: 'numeric', maxlength: 6, placeholder: '6-digit code' });
  return h('div', { class: 'panel' }, h('b', {}, 'Verify your mobile number'), h('p', { class: 'hint' }, 'We send a code to ' + p.mobile + '. Save the profile first if you changed the number.'),
    h('button', { type: 'button', onclick: async () => { try { const r = await call('teacherMobileSend'); say(msg, r.status === 'sent' ? 'Code sent.' : r.status === 'wait' ? 'Wait ' + r.seconds + ' seconds.' : r.status === 'limit' ? 'Too many codes. Try later.' : r.status === 'not-configured' ? 'Mobile codes are not switched on yet. Your mobile stays self-declared for now.' : 'Could not send the code.', r.status === 'sent'); } catch (e) { say(msg, oops(e)); } } }, 'Send code'),
    code, h('button', { type: 'button', onclick: async () => { try { await call('teacherMobileVerify', { code: code.value }); profile(); } catch (e) { say(msg, oops(e)); } } }, 'Verify'), msg);
}

// Phase 06 (ECO082, ECO084, ECO085): invitations from institutions. The teacher reads the terms and must tick the box to accept.
function invitesBox() {
  const box = h('div', { class: 'panel' }, h('h2', {}, 'Invitations'), h('p', { class: 'hint' }, 'Loading.')); const msg = h('p', { class: 'err', role: 'status' });
  const when = (ms) => new Date(ms).toLocaleDateString();
  const open = async (id) => {
    try {
      const d = await call('teacherInviteGet', { inviteId: id }); const ok = h('input', { type: 'checkbox' });
      const lines = [['From', d.scopeName || 'An institution'], ['Role', d.role], ['Employment', d.employmentType], ['Subjects', d.subjects.join(', ')], ['Classes', d.classes.join(', ') || '-'], ['Batches', d.batches.join(', ') || '-'], ['Start date', d.startDate], ['Reply by', when(d.expiresAtMs)], ['Status', d.status]];
      const reply = async (decision) => { try { const r = await call('teacherInviteRespond', { inviteId: id, decision, confirmed: ok.checked }); say(msg, r.status === 'accepted' ? 'You accepted. The institution now appears under Your institutions.' : r.status === 'declined' ? 'You declined.' : 'This invitation has expired.', r.status === 'accepted'); refresh(); } catch (e) { say(msg, oops(e)); } };
      box.replaceChildren(h('h2', {}, 'Invitation'), lines.map(([k, v]) => h('p', {}, h('small', { class: 'hint' }, k + ': '), v)), h('p', {}, h('small', { class: 'hint' }, 'Terms: '), d.terms),
        d.status === 'pending' ? h('div', {}, h('label', {}, ok, ' I have read and accept these terms'), h('button', { class: 'gold', type: 'button', onclick: () => reply('accept') }, 'Accept'), h('button', { type: 'button', onclick: () => reply('decline') }, 'Decline')) : h('p', { class: 'hint' }, 'This invitation is ' + d.status + '.'),
        h('button', { type: 'button', onclick: refresh }, 'Back'), msg);
    } catch (e) { say(msg, oops(e)); }
  };
  // Phase 08 (ECO109, ECO111, ECO113): the state of each place, a request to leave, and a way to report a problem. An ended place is not listed.
  const stateText = (w) => (w.state === 'notice' ? 'leaving on ' + when(w.noticeEndsMs - 1) : w.state === 'suspended' ? 'access paused by the institution' : 'active');
  const place = (w) => {
    const line = h('p', {}, (w.name || w.scopeId) + ' · ' + w.role + (w.employmentType ? ' · ' + w.employmentType : '') + ' · ' + stateText(w) + ' ');
    // Batch 8: open the school or centre from here (the school login is switched on for this teacher).
    if (['active', 'notice'].includes(w.state || 'active')) line.append(h('button', { class: 'gold', type: 'button', onclick: async () => { try { if (w.scope === 'school') { const r = await call('teacherWorkspaceOpen', { scopeId: w.scopeId }); location.assign(r.url); } else location.assign('/coaching'); } catch (e) { say(msg, oops(e)); } } }, 'Open ' + (w.scope === 'school' ? 'school' : 'centre')), ' ');
    const form = (title, fields, send) => { const m = h('p', { class: 'err', role: 'status' }); box.replaceChildren(h('h2', {}, title), fields.map(([l, el]) => field(l, el)), h('button', { class: 'gold', type: 'button', onclick: async () => { try { await send(); say(m, 'Sent.', true); setTimeout(refresh, 800); } catch (e) { say(m, oops(e)); } } }, 'Send'), h('button', { type: 'button', onclick: refresh }, 'Back'), m); };
    // Batch 21h: Resign. The institution accepts; you work until your last day, then the place is free and you can join another school or coaching centre.
    const pend = (w.requests || []).find((q) => q.status === 'requested');
    if (w.state === 'active' && !pend) line.append(h('button', { type: 'button', class: 'danger', onclick: () => { const day = h('input', { type: 'date' }); const note = h('textarea', { rows: 3, maxlength: 500, placeholder: 'For example: moving to another town' });
      form('Resign from ' + (w.name || 'this institution'), [['', h('p', { class: 'hint' }, 'Your resignation goes to ' + (w.name || 'the institution') + '. When they accept it, you keep working until your last day. After that the place is free, and you can join another school or coaching centre.')], ['Last working day (within 90 days; empty means 30 days from today)', day], ['Reason (optional)', note]],
        () => call('teacherSeparationRequest', { scopeId: w.scopeId, lastDay: day.value || undefined, note: note.value })); } }, 'Resign'));
    if (pend) line.append(h('span', { class: 'hint' }, ' Resignation sent · last day ' + pend.lastDay + ' · waiting for their answer '), h('button', { type: 'button', onclick: async () => { try { await call('teacherSeparationWithdraw', { id: pend.id }); refresh(); } catch (e) { say(msg, oops(e)); } } }, 'Withdraw resignation'));
    line.append(h('button', { type: 'button', onclick: () => { const note = h('textarea', { rows: 4, maxlength: 1000 }); form('Report a problem with ' + (w.name || 'this institution'), [['What happened? The platform team will look at it.', note]], () => call('teacherDisputeRaise', { scopeId: w.scopeId, note: note.value })); } }, 'Report a problem'));
    return line;
  };
  const refresh = async () => {
    try {
      const [inv, ws, lim] = await Promise.all([call('teacherInviteList'), call('teacherWorkspaces'), call('teacherMembershipLimits').catch(() => null)]);
      // Batch 21h: an open resignation is shown on its place.
      await Promise.all(ws.items.filter((w) => w.state === 'active').map(async (w) => { try { w.requests = (await call('teacherEmploymentHistory', { scopeId: w.scopeId })).requests || []; } catch { w.requests = []; } }));
      // Batch 21j: the places card is always shown (counted here if the limits cannot be read just now).
      const cnt = (fn) => ws.items.filter(fn).length;
      const L = lim || { usage: { schoolTeaching: cnt((w) => w.scope === 'school'), coaching: cnt((w) => w.scope !== 'school') }, limits: { schoolTeaching: 1, coaching: 3 } };
      const places = L ? h('div', { class: 'card', style: 'margin:.4rem 0 1rem' }, h('b', {}, 'Your places'),
        h('p', {}, 'School: ' + L.usage.schoolTeaching + ' of ' + L.limits.schoolTeaching + '  ·  Coaching centres: ' + L.usage.coaching + ' of ' + L.limits.coaching),
        h('p', { class: 'hint' }, 'You can teach at 1 school and up to 3 coaching centres at the same time. To join another when your places are full, press Resign on one of them below.'),
        L.usage.schoolTeaching >= L.limits.schoolTeaching || L.usage.coaching >= L.limits.coaching ? h('p', { class: 'hint' }, (L.usage.schoolTeaching >= L.limits.schoolTeaching ? 'Your school place is full. ' : '') + (L.usage.coaching >= L.limits.coaching ? 'Your coaching places are full. ' : '') + 'To join another, press Resign on one below. Once your last day has passed, the place is free.') : null) : null;
      // Batch 21j: your schools and coaching centres (with Resign) come first, then the invitations.
      box.replaceChildren(h('h2', {}, 'Your schools and coaching centres'), places, ws.items.length ? ws.items.map((w) => place(w)) : h('p', { class: 'hint' }, 'You have not joined a school or coaching centre yet. When you accept an invitation, it appears here with a Resign button.'),
        h('h2', {}, 'Invitations'),
        inv.items.length ? inv.items.map((i) => h('p', {}, (i.scopeName || 'An institution') + ' · ' + i.role + ' · ' + i.employmentType + ' · ' + i.status + (i.status === 'pending' ? ' · reply by ' + when(i.expiresAtMs) : '') + ' ', h('button', { type: 'button', onclick: () => open(i.id) }, i.status === 'pending' ? 'Read and reply' : 'View'))) : h('p', { class: 'hint' }, 'No invitations yet. A centre can invite you with your AZIZ ID.'),
        msg);
    } catch (e) { box.replaceChildren(h('h2', {}, 'Invitations'), h('p', { class: 'err' }, 'Could not load invitations. Try again in a minute.')); }
  };
  refresh(); return box;
}

async function profile() {
  const r = await call('teacherProfileGet'); if (!r.registered) return register();
  const p = r.profile; const st = r.status; const msg = h('p', { class: 'err', role: 'status' });
  const v = p.visibility || {}; const loc = p.location || {};
  const val = (k) => p[k] == null ? '' : Array.isArray(p[k]) ? p[k].join(', ') : p[k];
  const slots = (p.availability || []).map((s) => s.day + ' ' + s.from + '-' + s.to).join('; ');
  const form = h('form', { onsubmit: async (e) => { e.preventDefault(); const f = new FormData(e.target); say(msg, 'Saving.', true);
    const values = { fullName: f.get('fullName'), mobile: f.get('mobile'), dateOfBirth: f.get('dateOfBirth'), gender: f.get('gender'), subjects: f.get('subjects'), classes: f.get('classes'), languages: f.get('languages'),
      experienceYears: f.get('experienceYears'), modePreference: f.get('modePreference'), privateTuition: f.get('privateTuition') === 'on', location: { state: f.get('state'), district: f.get('district'), locality: f.get('locality') },
      emergencyContact: { name: f.get('emName'), mobile: f.get('emMobile') }, visibility: Object.fromEntries(SHARE.map(([k]) => [k, f.get('vis_' + k) === 'on'])) };
    for (const [k] of TEXT) values[k] = f.get(k);
    values.availability = String(f.get('availability') || '').split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const m = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([0-9]{2}:[0-9]{2})\s*-\s*([0-9]{2}:[0-9]{2})$/.exec(x); return m ? { day: m[1], from: m[2], to: m[3] } : { day: '?' }; });
    try { await call('teacherProfileSave', { values }); say(msg, 'Saved.', true); profile(); } catch (er) { say(msg, oops(er)); } } },
    mobileBox(p, st),
    h('div', { class: 'row' }, field(['Full name', pill(st.fullName)], h('input', { name: 'fullName', value: val('fullName'), required: true })), field(['Mobile', pill(st.mobile)], h('input', { name: 'mobile', value: val('mobile'), required: true }))),
    h('div', { class: 'row' }, field('Date of birth (private)', h('input', { name: 'dateOfBirth', type: 'date', value: val('dateOfBirth') })), field('Gender (optional)', h('select', { name: 'gender' }, ['', 'female', 'male', 'other'].map((g) => h('option', { value: g, selected: p.gender === g }, g || 'Not shown'))))),
    h('div', { class: 'row' }, field('State', h('input', { name: 'state', value: loc.state || '' })), field('District', h('input', { name: 'district', value: loc.district || '' }))), field('Locality', h('input', { name: 'locality', value: loc.locality || '' })),
    TEXT.map(([k, l]) => field([l, pill(st[k] || 'self-declared')], k === 'biography' || k === 'previousEmployment' || k === 'achievements' ? h('textarea', { name: k, rows: 3 }, val(k)) : h('input', { name: k, value: val(k) }))),
    h('div', { class: 'row' }, field(['Subjects taught', pill(st.subjects)], h('input', { name: 'subjects', value: val('subjects'), required: true }), 'Separate with commas.'), field(['Classes taught', pill(st.classes)], h('input', { name: 'classes', value: val('classes'), required: true }))),
    h('div', { class: 'row' }, field('Languages', h('input', { name: 'languages', value: val('languages') })), field('Years of experience', h('input', { name: 'experienceYears', type: 'number', min: 0, max: 60, value: val('experienceYears') }))),
    field('Availability', h('input', { name: 'availability', value: slots, placeholder: 'Mon 16:00-19:00; Sat 10:00-13:00' }), 'Day, then start and end time (24 hour). Separate slots with ;'),
    h('div', { class: 'row' }, field('Online or offline', h('select', { name: 'modePreference' }, ['', 'offline', 'online', 'both'].map((m) => h('option', { value: m, selected: p.modePreference === m }, m || 'Not set')))),
      h('label', {}, 'Private tuition', h('input', { name: 'privateTuition', type: 'checkbox', checked: p.privateTuition === true }), ' available for private tuition')),
    h('h2', {}, 'Emergency contact (always private)'), h('div', { class: 'row' }, field('Name', h('input', { name: 'emName', value: (p.emergencyContact || {}).name || '' })), field('Mobile', h('input', { name: 'emMobile', value: (p.emergencyContact || {}).mobile || '' }))),
    h('h2', {}, 'What a centre can see'), h('p', { class: 'hint' }, 'A centre that looks up your AZIZ ID always sees your name, ID and verification status. Tick anything else you want it to see. Nothing is shown unless you tick it. Date of birth, address, mobile, email and emergency contact are never shown.'),
    SHARE.map(([k, l]) => h('label', {}, h('input', { name: 'vis_' + k, type: 'checkbox', checked: v[k] === true }), ' ' + l)),
    h('button', { class: 'gold', type: 'submit' }, 'Save profile'), msg);
  const certMsg = h('p', { class: 'err', role: 'status' });
  const kind = h('select', {}, ['qualification', 'experience', 'training'].map((k) => h('option', { value: k }, k)));
  const title = h('input', { placeholder: 'Title, for example B.Ed certificate' }); const file = h('input', { type: 'file', accept: 'application/pdf,image/jpeg,image/png' });
  const read = (f) => new Promise((ok, no) => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.onerror = no; fr.readAsDataURL(f); });
  const certs = h('div', { class: 'panel' }, h('h2', {}, 'Certificates (private)'), h('p', { class: 'hint' }, 'PDF, JPG or PNG up to 2 MB. Only you can open them. AZIZ marks one "verified" after checking it.'),
    r.certificates.map((c) => h('p', {}, c.title + ' · ' + c.kind + ' ', pill(c.status === 'verified' ? 'verified' : 'self-declared'), h('button', { onclick: async () => { try { await call('teacherCertificateRemove', { id: c.id }); profile(); } catch (e) { say(certMsg, oops(e)); } } }, 'Remove'))),
    kind, title, file, h('button', { onclick: async () => { if (!file.files[0]) return say(certMsg, 'Choose a file first.'); try { say(certMsg, 'Uploading.', true); await call('teacherCertificateAdd', { kind: kind.value, title: title.value, file: await read(file.files[0]) }); profile(); } catch (e) { say(certMsg, oops(e)); } } }, 'Upload certificate'), certMsg);
  const photoMsg = h('p', { class: 'err', role: 'status' }); const photo = h('input', { type: 'file', accept: 'image/png,image/jpeg' });
  root.replaceChildren(h('h1', {}, p.fullName), h('div', { class: 'panel' }, h('small', { class: 'hint' }, 'Your AZIZ teacher ID'), h('div', { class: 'id' }, p.auid || 'Reserving.'), h('p', { class: 'hint' }, 'You can share this ID. It is not a password and gives nobody access to your account. Status: ' + (p.verificationStatus || 'unverified') + '.'),
    h('div', { class: 'bar', role: 'progressbar', 'aria-valuenow': r.completion.percent, 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i', { style: 'width:' + r.completion.percent + '%' })),
    h('p', { class: 'hint' }, 'Profile ' + r.completion.percent + '% complete. ' + (r.completion.ready ? 'You can now accept invitations from centres.' : 'Add: ' + r.completion.missingRequired.join(', ') + ' to be ready for invitations.'))),
    invitesBox(),
    h('div', { class: 'panel' }, h('h2', {}, 'Profile photo'), photo, h('button', { onclick: async () => { if (!photo.files[0]) return say(photoMsg, 'Choose a picture first.'); try { await call('teacherPhotoSet', { file: await read(photo.files[0]) }); say(photoMsg, 'Photo saved.', true); } catch (e) { say(photoMsg, oops(e)); } } }, 'Upload photo'), photoMsg),
    calendarBox(), h('div', { class: 'panel' }, form), certs, h('button', { onclick: () => signOut(auth) }, 'Sign out'));
}

// Mark 4 Phase 13 (ECO181 to ECO195): the teacher's own calendar. Built on the server from the timetables of every place the teacher works. Nothing is typed here except two settings.
function calendarBox() {
  const box = h('div', { class: 'panel' }, h('h2', {}, 'My calendar'), h('p', { class: 'hint' }, 'Loading.')); const msg = h('p', { class: 'err', role: 'status' });
  const load = async () => {
    try {
      const r = await call('teacherCalendar'); const days = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
      const week = [1, 2, 3, 4, 5, 6, 7].map((d) => { const list = r.events.filter((e) => e.day === d); return list.length ? h('div', {}, h('b', {}, days[d]), list.map((e) => h('p', {}, e.start + ' to ' + e.end + '  ' + e.title + ' (' + (e.scopeName || 'your account') + ')'))) : null; });
      const bad = r.conflicts.map((c) => h('p', { class: 'err' }, c.type === 'overlap' ? 'Clash on ' + c.dayName + ': ' + c.aTitle + ' (' + c.aScope + ') and ' + c.bTitle + ' (' + c.bScope + ') overlap by ' + c.minutes + ' minutes.' : 'Tight change on ' + c.dayName + ': only ' + c.gapMinutes + ' minutes between ' + c.aTitle + ' (' + c.aScope + ') and ' + c.bTitle + ' (' + c.bScope + '). You asked for ' + c.neededMinutes + '.'));
      const hours = (m) => Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
      const share = h('input', { type: 'checkbox', ...(r.settings.shareAvailability ? { checked: 'checked' } : {}) }); const buffer = h('input', { type: 'number', min: '0', max: '120', value: String(r.settings.travelBufferMinutes) });
      const save = async () => { try { await call('teacherCalendarSettingsSet', { shareAvailability: share.checked, travelBufferMinutes: Number(buffer.value) }); say(msg, 'Saved.', true); load(); } catch (e) { say(msg, oops(e)); } };
      box.replaceChildren(h('h2', {}, 'My calendar'), h('p', { class: 'hint' }, 'Times are India time. Only places where you are an active member are shown.'),
        r.events.length ? week : h('p', { class: 'hint' }, 'No classes yet. They appear here when an institution adds you to a timetable.'),
        bad.length ? h('div', {}, h('h3', {}, 'Clashes and tight changes'), bad) : h('p', { class: 'ok' }, 'No clashes.'),
        h('h3', {}, 'Weekly teaching time'), h('p', {}, 'Total: ' + hours(r.workload.totalMinutes)), r.workload.perScope.map((p) => h('p', {}, (p.scopeName || 'Your account') + ': ' + hours(p.minutes) + ' in ' + p.sessions + ' classes')),
        h('h3', {}, 'Sharing'), h('label', {}, share, ' Let the institutions I work for see when I am busy or free (never what or where).'), h('label', {}, 'Minimum travel time between two places (minutes) ', buffer),
        h('button', { class: 'gold', type: 'button', onclick: save }, 'Save'), msg);
    } catch (e) { box.replaceChildren(h('h2', {}, 'My calendar'), h('p', { class: 'err' }, oops(e))); }
  };
  load(); return box;
}

async function start() {
  const u = auth.currentUser; if (!u) return entry();
  await u.reload().catch(() => {}); await u.getIdToken(true).catch(() => {});
  if (!u.emailVerified) return verifyEmail();
  try { await profile(); import('./workspace-switch.mjs?v=ws1-3').then((w) => w.mountWorkspaceSwitch({ current: { kind: 'teacher' }, anchor: root, dock: 'beside-account' })).catch(() => {}); } catch (e) { root.replaceChildren(h('div', { class: 'panel' }, h('p', { class: 'err' }, 'Could not load your profile. Open this page again in a minute.'))); }
}
onAuthStateChanged(auth, (user) => {
  start();
  // Account Centre: the same account menu and saved preferences as every other page.
  if (user) { import('./prefs-apply.mjs?v=pa1-2').then((m) => m.startPrefs(app)).catch(() => {}); import('./account-menu.mjs?v=am2-7').then((m) => m.mountAccountMenu({ user, role: 'Teacher', signOut: () => signOut(auth) })).catch(() => {}); }
  else import('./account-menu.mjs?v=am2-7').then((m) => m.mountAccountMenu({ user: null })).catch(() => {});
});
