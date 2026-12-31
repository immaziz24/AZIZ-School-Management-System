import { confirmWorkspace } from './session-core.mjs?v=ws3';
// Tuition and coaching dashboard shell (Phase 1). It finds which institution this account may open, shows the right portal and
// the restricted screen for a suspended account. The records themselves are read through server functions only.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, createUserWithEmailAndPassword, updateProfile, signOut } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { googleButton } from './google-signin.mjs?v=gs-1';
import { rememberBox, reasonText } from './session-policy.mjs?v=sp-4';
import { passwordlessButtons } from './passwordless-ui.mjs?v=pk-1';
import { mountTuition } from './tuition-ui.mjs?v=tc-46-b44';
import { mountCoaching, coachingExtras } from './coaching-ui.mjs?v=tc-49-sp';
import { mountIntelligence, PAGES as INTEL_PAGES } from './intelligence-ui.mjs?v=iq-6';
import { mountFees } from './fees-ui.mjs?v=fx-16';
import { icon, NAV_ICONS, obsidianOn } from './obsidian-icons.mjs?v=ob-4';
import { mountAuidCard } from './auid-card.mjs?v=auid-12';
import { loginLock, waitText } from './login-throttle.mjs?v=lt-1';
import { serverLock } from './login-lock-server.mjs?v=ls-1';
import { getFunctions, httpsCallable } from './reauth.mjs?v=ra-1';

const auth = getAuth(app);
const fns = getFunctions(app, 'asia-south1');
// Speed (Batch 120/121). 1) All calls go through one always-awake server function (institutionApi), so no screen waits for a cold start. 2) Read results are kept for 45 seconds, so
// going back to a screen is instant; any save, payment or other change clears the kept results so nothing stale is shown after your own edit.
const READ = /(List|Get|Dashboard|Report|Receipt|History|Home|ByBatch|ByClass|Ledger|Overview|Series|Book|Intelligence)$|^tuition(Fees|Payments)$/;
const kept = new Map(); const KEEP_MS = 45000;
const gateway = httpsCallable(fns, 'institutionApi');
const rawCall = async (name, data) => (await gateway({ fn: name, args: data || {} })).data;
// Access Control Phase 09 (ACC049): when the server says a batch is no longer this teacher's, or a screen was switched off, every kept
// answer is dropped and the teacher's access is read again, so lists from before the change do not stay on screen.
const LOST = /not assigned to you|not in your batch|switched this off|View only/;
let lostAt = 0;
const lost = (e) => { if (!LOST.test(String((e && e.message) || '')) || Date.now() - lostAt < 5000) return; lostAt = Date.now(); kept.clear(); refreshAccess().catch(() => {}); };
const call0 = async (name, data) => {
  if (!READ.test(name)) { kept.clear(); return rawCall(name, data); }
  const key = name + '|' + JSON.stringify(data || {}); const hit = kept.get(key);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.promise;
  const promise = rawCall(name, data); kept.set(key, { at: Date.now(), promise });
  promise.catch(() => kept.delete(key));
  return promise;
};
const call = async (name, data) => { try { return await call0(name, data); } catch (e) { lost(e); throw e; } };
const root = document.querySelector('#root');
const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid !== undefined && kid !== null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};
const NAV = {
  tuition: ['Dashboard', 'Students', 'Batches', 'Fees', 'Online Payments', 'Attendance', 'Reports', 'Settings', 'Notifications'],
  coaching: ['Dashboard', 'Students', 'Teachers', 'Subjects', 'Batches', 'Fees', 'Online Payments', 'Expenses', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Reports', 'Settings', 'Notifications'],
  teacher: ['Dashboard', 'Batches', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Student 360'],
};
const CHECKLIST = {
  tuition: ['Add your first student', 'Create a batch', 'Set monthly fees'],
  coaching: ['Create a batch', 'Add teachers', 'Invite teachers', 'Add students', 'Configure fees'],
};
const pathType = location.pathname.replace(/^\/|\/$/g, '');
// Obsidian Signature Edition: the tuition portal gets its own look (stylesheet scoped to body.t-obs). It starts loading at once so the first screen is already styled.
obsidianOn(pathType === 'tuition');
// The section is kept in the address (for example #Settings), so refreshing the page stays where you were instead of jumping to the dashboard.
let current = (() => { try { return decodeURIComponent(location.hash.slice(1).split('/')[0]) || 'Dashboard'; } catch { return 'Dashboard'; } })();
// Old links such as #Sessions now open the same screen inside Settings.
const MOVED10 = { Sessions: 'sessions', Promotion: 'promotion', 'Fee Centre': 'feecentre', Import: 'import', Analytics: 'analytics', Control: 'control' };
if (MOVED10[current]) { try { history.replaceState(null, '', '#Settings/' + MOVED10[current]); } catch { /* the address stays */ } current = 'Settings'; }
let list = [];
let chosen = 0;
let joining = false;

function signInPanel(note = '') {
  root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Sign in'), h('p', { style: 'color:var(--mut)' }, 'Use the email and password you registered with.'),
    h('form', { onsubmit: async (e) => {
      e.preventDefault(); const f = new FormData(e.target); const msg = e.target.querySelector('.err'); const lock = loginLock.check(); if (lock.locked) { msg.textContent = waitText(lock.seconds); return; }
      const ident = String(f.get('email')).trim().toLowerCase(); const where = 'path:' + pathType; const remote = await serverLock(app, 'check', ident, where); if (remote && remote.locked) { msg.textContent = waitText(remote.seconds); return; } msg.textContent = 'Signing in.';
      try { await signInWithEmailAndPassword(auth, String(f.get('email')).trim(), String(f.get('password'))); loginLock.success(); serverLock(app, 'ok', ident, where); }
      catch (er) { if (er && er.code === 'auth/multi-factor-auth-required') { try { const m = await import('./mfa-step.mjs?v=mf-2'); if (await m.finishSecondStep(auth, er)) { loginLock.success(); serverLock(app, 'ok', ident, where); msg.textContent = ''; } else msg.textContent = 'Sign-in cancelled.'; } catch (e2) { msg.textContent = e2.message; } return; }
        const after = loginLock.fail(); const rem = await serverLock(app, 'fail', ident, where); const lockedFor = Math.max(after.locked ? after.seconds : 0, rem && rem.locked ? rem.seconds : 0); msg.textContent = er && er.code === 'auth/too-many-requests' ? 'Too many tries. Wait a few minutes and try again, or use Forgot password.' : lockedFor ? waitText(lockedFor) : 'That email or password is not right.'; } } },
      h('label', {}, 'Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
      h('label', {}, 'Password', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
      rememberBox(), h('p', { class: 'err', role: 'alert' }, note || reasonText()), h('button', { class: 'gold', type: 'submit' }, 'Sign in'), googleButton(auth, (t) => { const m = root.querySelector('.panel form .err'); if (m) m.textContent = t; }), passwordlessButtons(app, auth, (t) => { const m = root.querySelector('.panel form .err'); if (m) m.textContent = t; })),
    h('p', { style: 'color:var(--mut)' }, h('a', { href: '#', id: 'forgot-password', onclick: async (e) => {
      e.preventDefault(); const form = e.target.closest('.panel').querySelector('form'); const msg = form.querySelector('.err');
      const typed = String(new FormData(form).get('email') || '').trim();
      if (!typed) { msg.textContent = 'Type your email above first, then press Forgot password.'; return; }
      msg.textContent = 'Sending.';
      try { await sendPasswordResetEmail(auth, typed); } catch (error) { if (error && error.code === 'auth/too-many-requests') { msg.textContent = 'Too many tries. Wait a few minutes and try again.'; return; } }
      msg.textContent = 'If ' + typed + ' has an account, a reset link is on its way. Check your inbox and spam folder.'; } }, 'Forgot password?')),
    h('p', { style: 'color:var(--mut)' }, 'New here? ', h('a', { href: '/register' }, 'Register free'), '. School staff sign in on their own school website.'),
    h('p', { style: 'color:var(--mut)' }, 'Teacher of a coaching centre? ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); joinPanel(); } }, 'Create your login'), ' (use the email your centre added).'),
    h('p', {}, h('a', { href: '/' }, '← Back to home'))));
}

// A teacher the coaching owner invited creates a login here: account, email code, then the invite is accepted.
function joinPanel(note = '', view = 'form', email = '') {
  joining = true; const msgFor = (e) => (e?.code === 'auth/weak-password' ? 'Choose a password of at least 6 characters.' : e?.code === 'auth/wrong-password' || e?.code === 'auth/invalid-credential' ? 'Could not sign you in with those details. If you already have a login, use the same password, or go back and use Forgot password.' : e?.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
  const back = h('p', {}, h('a', { href: '#', onclick: async (e) => { e.preventDefault(); joining = false; if (auth.currentUser) await signOut(auth); signInPanel(); } }, '← Back to sign in'));
  if (view === 'form') {
    root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Teacher login'), h('p', { style: 'color:var(--mut)' }, 'Use the same email address your centre added for you. Choose a password for yourself.'),
      h('form', { onsubmit: async (e) => {
        e.preventDefault(); const f = new FormData(e.target); const msg = e.target.querySelector('.err'); msg.textContent = 'Please wait.'; const mail = String(f.get('email')).trim().toLowerCase();
        try {
          let user; try { user = (await createUserWithEmailAndPassword(auth, mail, String(f.get('password')))).user; } catch (er) { if (er?.code === 'auth/email-already-in-use') user = (await signInWithEmailAndPassword(auth, mail, String(f.get('password')))).user; else throw er; }
          try { await updateProfile(user, { displayName: String(f.get('name') || '').slice(0, 80) }); } catch { /* optional */ }
          await user.reload(); if (user.emailVerified) { await finishJoin(); return; }
          joinPanel('', 'verify', mail); await sendCode(true);
        } catch (er) { msg.textContent = msgFor(er); } } },
        h('label', {}, 'Your name', h('input', { name: 'name', type: 'text', maxlength: 80, autocomplete: 'name' })),
        h('label', {}, 'Email', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email' })),
        h('label', {}, 'Password', h('input', { name: 'password', type: 'password', required: true, minlength: 6, autocomplete: 'new-password' })),
        h('p', { class: 'err', role: 'alert' }, note), h('button', { class: 'gold', type: 'submit' }, 'Continue')), back));
    return;
  }
  const code = h('input', { type: 'text', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '6-digit code', 'aria-label': 'Verification code', style: 'font-size:1.4rem;letter-spacing:.35em;text-align:center;max-width:14rem' });
  root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Enter the code from your email'), h('p', {}, 'We sent a 6-digit code to ', h('b', {}, email), '. Check Spam too.'),
    h('form', { onsubmit: async (e) => { e.preventDefault(); const msg = e.target.querySelector('.err'); if (!/^[0-9]{6}$/.test(code.value.trim())) { msg.textContent = 'Enter the 6-digit code.'; return; } msg.textContent = 'Checking.';
      try { await call('verifyInstitutionOtp', { code: code.value.trim() }); await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); await finishJoin(); } catch (er) { msg.textContent = msgFor(er); } } },
      code, h('p', { class: 'err', role: 'alert' }, note), h('div', { class: 'actions' }, h('button', { class: 'gold', type: 'submit' }, 'Verify and continue'), h('button', { type: 'button', onclick: () => sendCode(false) }, 'Send a new code'))), back));
}
async function sendCode(first) {
  try { const r = await call('sendInstitutionVerification'); const msg = root.querySelector('.err');
    if (msg && !first) msg.textContent = r.status === 'sent' ? 'A new code was sent.' : r.status === 'wait' ? 'A code was just sent. You can ask again in ' + (r.seconds || 60) + ' seconds.' : r.status === 'limit' ? 'Too many codes were requested. Please wait an hour.' : 'We could not send the email just now. Try again in a minute.';
    else if (msg && r.status !== 'sent' && r.status !== 'wait') msg.textContent = 'We could not send the email just now. Press "Send a new code" in a minute.';
  } catch { const msg = root.querySelector('.err'); if (msg) msg.textContent = 'We could not send the email just now. Try again in a minute.'; }
}
async function finishJoin() {
  const r = await call('acceptTeacherInvite');
  if (!r.accepted) { joining = false; root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'No invitation found'), h('p', {}, 'This email has not been added as a teacher by any coaching centre. Ask the centre owner to add exactly this email address under Teachers.'), h('button', { onclick: async () => { await signOut(auth); location.reload(); } }, 'Sign out'))); return; }
  location.replace('/coaching');
}

function restricted(inst) {
  root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Account restricted'),
    h('p', {}, (inst.name || 'This account') + ' is currently suspended, so changes are switched off. Your records are safe and nothing has been deleted.'),
    h('p', { style: 'color:var(--mut)' }, 'Write to support@azizschoolmanagementsystem.com to ask about reactivation or to export your data.'),
    h('button', { onclick: () => signOut(auth) }, 'Sign out')));
}

function usageCard(label, used, limit) { return h('div', { class: 'card' }, h('small', {}, label), h('b', {}, used + ' / ' + limit)); }

// Usage counting (Mark 4, batch B5): tells the server which section was opened, so the platform can see which parts of the app are used. Only the section name is sent, the same section is not repeated within 5 minutes, and a failure is never shown.
let lastUse = { key: '', at: 0 };
function reportUse(inst, section) {
  const key = String(inst.tenantId) + '|' + section; const now = Date.now();
  if (lastUse.key === key && now - lastUse.at < 300000) return; lastUse = { key, at: now };
  try { httpsCallable(fns, 'recordFeatureUse')({ tenantId: inst.tenantId, features: [section] }).catch(() => {}); } catch { /* counting only */ }
}
// Browser and device counting (Mark 4, batch B8): once per page load the server is told the screen width; it works out the browser group itself and keeps only counts. A failure is never shown.
let clientSent = false;
let ACC = null; // acc-client.mjs, once it has something to apply (SA-M05)
function reportClient(inst) {
  if (clientSent) return; clientSent = true;
  try { httpsCallable(fns, 'recordClientInfo')({ tenantId: inst.tenantId, w: Math.round(window.innerWidth || 0) }).catch(() => {}); } catch { /* counting only */ }
  // SA-M05 (ACC157): the same background Access Control check as the school app (coaching is a mini school). Off: nothing changes on screen.
  void import('./acc-client.mjs?v=sa09-2').then(async (m) => { await m.accPing(inst.tenantId); if (m.accActive()) { ACC = m; render(); } }).catch(() => {});
}
// ACC049/ACC050: read this workspace's access again (same centre, never another one) and draw the screen with it.
async function refreshAccess() {
  const inst = list[chosen]; if (!inst || inst.role !== 'teacher') return;
  const r = await rawCall('resolveMyInstitutions'); const fresh = (r.institutions || []).find((x) => x.tenantId === inst.tenantId && x.role === 'teacher');
  if (!fresh) { location.reload(); return; }
  list[chosen] = { ...inst, teacherPerms: fresh.teacherPerms, teacherLevels: fresh.teacherLevels }; render();
}
function render(mode) {
  const inst = list[chosen];
  const isTeacher = inst.role === 'teacher';
  // Batch 67: a coaching teacher's menu leaves out what the owner switched off in Teacher permissions (the server refuses it too).
  const PERM_OF = { Attendance: 'attendance', Timetable: 'timetable', Examinations: 'exams', Announcements: 'announcements', 'Student 360': 'viewProfile' };
  // SA-M05: Access Control (emergency blocks at once; the server's answer once enforcement is on) can only take sections away here.
  const nav = (isTeacher ? NAV.teacher.filter((n) => !PERM_OF[n] || !inst.teacherPerms || inst.teacherPerms[PERM_OF[n]] !== false) : NAV[inst.type]).filter((n) => n === 'Dashboard' || !ACC || ACC.accAllows(n));
  // Access Control Phase 07 (ACC038): a link or button to a screen the owner switched off shows why, instead of a silent jump.
  const offWanted = isTeacher && !nav.includes(current) && NAV.teacher.includes(current) ? current : '';
  if (!nav.includes(current)) current = 'Dashboard';
  reportUse(inst, current);
  reportClient(inst);
  try { const seg = decodeURIComponent(location.hash.slice(1).split('/')[0]); if (seg !== current) history.replaceState(null, '', '#' + encodeURIComponent(current)); } catch { /* keep the address */ }
  const obs = inst.type === 'tuition' && !isTeacher; obsidianOn(obs);
  const layout = h('div', { class: 'layout' });
  // Batch 21c: Online Payments is locked for tuition teachers and coaching centres for now. Manual payments (cash, UPI, bank,
  // cheque) stay in Fees & Finance → Payments.
  const LOCKED = new Set(['Online Payments']);
  const label = (n) => (n === 'Fees' && (inst.type === 'coaching' || inst.type === 'tuition') && !isTeacher ? 'Fees & Finance' : LOCKED.has(n) ? n + ' 🔒' : n);
  const side = h('nav', { class: 'side', id: 'side-nav', 'aria-label': 'Sections' }, nav.map((n) => h('button', { type: 'button', ...(n === current ? { 'aria-current': 'page' } : {}), onclick: () => { current = n; render(); } }, obs ? [icon(NAV_ICONS[n] || 'dashboard', 18), h('span', {}, label(n))] : label(n))));
  const body = h('main', {});
  const title = h('h1', {}, current === 'Dashboard' ? inst.name : label(current));
  if (obs) {
    // One page header for every screen: title, then (on the dashboard) the plan line as small badges. The words are the same as before.
    const head = h('div', { class: 'ob-pagehead' }, title); body.append(head);
    if (current === 'Dashboard') head.append(h('div', { class: 'ob-meta' }, h('span', { class: 'ob-plan' }, h('i', { 'aria-hidden': 'true' }), 'Free plan'), h('span', { class: 'ob-subline' }, h('span', {}, 'Tuition'), h('span', { class: 'ob-sep', 'aria-hidden': 'true' }), h('span', {}, 'AZIZ branding on receipts'))));
  } else {
    body.append(title);
    if (current === 'Dashboard') body.append(h('p', { style: 'color:var(--mut)' }, isTeacher ? 'Teacher · ' + inst.name : (inst.type === 'coaching' ? 'Coaching centre' : 'Tuition') + ' · Free plan · AZIZ branding on receipts'));
  }
  if (offWanted) body.append(h('div', { class: 'card perm-off-note', role: 'alert', style: 'margin:0 0 1rem;padding:1rem 1.2rem;border-color:#e8c766' }, h('b', {}, '\u26d4 ' + offWanted + ' is switched off for you.'), h('p', { style: 'margin:.3rem 0 0;color:var(--mut)' }, 'Your centre owner has switched this off. Ask the owner if you need it.')));
  // ACC038: View lets the teacher open the screen; the server refuses saving, and this note says so up front.
  if (isTeacher && inst.teacherLevels && PERM_OF[current] && inst.teacherLevels[PERM_OF[current]] === 'view') body.append(h('p', { class: 'perm-view-note', role: 'note', style: 'margin:0 0 1rem;padding:.6rem .9rem;border:1px solid #e8c766;border-radius:10px' }, 'View only: the owner lets you look at this screen but not save changes here.'));
  const go = (to, mode) => { current = to; render(mode === 'add' ? 'Students+add' : undefined); };
  window.__azizAccount = { inst, go }; // read by the Account menu (session-guard.mjs)
  // AZIZ ID (AZIZ One): owners see it at the top of Settings, coaching teachers on their Dashboard.
  if (!mode && current === (isTeacher ? 'Dashboard' : 'Settings')) mountAuidCard({ inst, call, h, body });
  // Batch 21r/21s: a coaching teacher's own card at this centre: who they are, their place, what the centre added, and quick actions. None of it goes to their main profile.
  if (!mode && isTeacher && inst.type === 'coaching' && current === 'Dashboard') { const hh = (t, a, ...k) => h(t, a, ...k.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== '')); const card = hh('div', { class: 'card', style: 'margin:0 0 1rem;padding:1.1rem 1.3rem' }); body.append(card);
    call('coachingMyTeacherDetails', { tenantId: inst.tenantId }).then((r) => { if (!r || !r.found) { card.remove(); return; }
      const line = (k, v) => (v ? hh('div', { style: 'display:flex;gap:.6rem;padding:.3rem 0;border-bottom:1px solid #1d2638' }, hh('span', { style: 'color:var(--mut);min-width:150px' }, k), hh('b', { style: 'font-weight:500' }, v)) : null);
      const chip = (t, c) => hh('span', { style: 'display:inline-block;margin:.2rem .3rem 0 0;padding:.2rem .6rem;border-radius:99px;font-size:.8rem;border:1px solid ' + c + ';color:' + c }, t);
      const added = [line('Joined on', r.joiningDate), line('Notes', r.notes), ...(r.extra || []).map((x) => line(x.label, x.value))].filter(Boolean);
      const kids = [hh('div', { style: 'display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;align-items:flex-start' },
          hh('div', {}, hh('h3', { style: 'margin:0' }, 'Your place at ' + (r.centre || 'this centre')), hh('div', {}, chip(r.state === 'notice' ? 'Leaving on ' + r.leavingOn : r.state === 'suspended' ? 'Paused by the centre' : 'Active', r.state === 'active' ? '#3ecf8e' : '#e8c766'), r.employmentType ? chip(r.employmentType, '#9fb0c9') : null, chip('Teacher', '#9fb0c9'))),
          hh('div', { style: 'display:flex;gap:.5rem;flex-wrap:wrap' }, hh('button', { type: 'button', class: 'gold', onclick: () => go('Attendance') }, 'Mark attendance'), hh('button', { type: 'button', onclick: () => go('Student 360') }, 'My students'), hh('button', { type: 'button', onclick: () => go('Timetable') }, 'Timetable'))),
        hh('div', { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:1.2rem;margin-top:.9rem' },
          hh('div', {}, hh('h4', { style: 'margin:.2rem 0 .4rem' }, 'What you teach here'), line('Subjects', (r.subjects || []).join(', ') || 'Not set yet'), line('Classes', (r.classes || []).join(', ') || 'Not set yet'), line('Batches', (r.batches || []).map((x) => x.name).join(', ') || 'None yet')),
          hh('div', {}, hh('h4', { style: 'margin:.2rem 0 .4rem' }, 'Added by ' + (r.centre || 'this centre')), ...(added.length ? added : [hh('p', { style: 'color:var(--mut);margin:.3rem 0' }, 'Nothing added yet.')]),
            hh('p', { style: 'color:var(--mut);font-size:.85rem;margin:.6rem 0 0' }, 'Only you and this centre see these. They are not part of your main teacher profile.'))),
        hh('p', { style: 'margin:.9rem 0 0;font-size:.9rem;color:var(--mut)' }, 'Your name, photo and qualifications come from your own teacher profile. ', hh('a', { href: '/teacher' }, 'Edit my teacher profile'), ' · ', hh('a', { href: '/account#workspaces' }, 'Resign from this centre'))];
      card.replaceChildren(...kids); }).catch(() => card.remove());
    // Mark 04 (ATS112): this teacher's own published timetable here, with this week's changes; they can ask to cancel or move a lesson.
    const tt = h('div', { class: 'card', style: 'margin-top:1rem' }); card.after(tt);
    import('./schedule-ui.mjs?v=sp-12').then((m) => m.mountMyTimetable({ box: tt, api: (action, data) => call('coachingMySchedule', { tenantId: inst.tenantId, action, ...(data || {}) }) })).catch(() => tt.remove());
    // Batch 97: the teacher's own payslips here (same payslip design as a school's), from coachingMySalary (own record only).
    const ps = h('div', { class: 'card', style: 'margin-top:1rem' }); tt.after(ps);
    import('./payslip.mjs?v=ps3').then((m) => m.mountMyPayslips({ box: ps, load: () => call('coachingMySalary', { tenantId: inst.tenantId }) })).catch(() => ps.remove()); }
  const args = { section: mode || current, inst, call, h, body, go };
  // The logo block of a coaching centre is shown inside the Settings workspace (Branding & Logo), not below it.
  if (inst.type === 'coaching' && !isTeacher) args.brandingMount = (box) => coachingExtras({ ...args, body: box });
  const finance = !isTeacher && ((inst.type === 'coaching' && (args.section === 'Fees' || args.section === 'Expenses')) || (inst.type === 'tuition' && args.section === 'Fees'));
  // The owner of a coaching centre sees AZIZ Intelligence on the Dashboard; the earlier dashboard stays below it, folded away.
  const intel = inst.type === 'coaching' && !isTeacher && args.section === 'Dashboard' && !mode;
  let handled;
  if (args.section === 'Sessions' && !isTeacher) {
    handled = true; import('./sessions-ui.mjs?v=ss-2').then((m) => m.mountSessions(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Sessions could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (args.section === 'Promotion' && !isTeacher) {
    handled = true; import('./promotion-ui.mjs?v=pm-2').then((m) => m.mountPromotion(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Promotion could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (LOCKED.has(args.section)) {
    handled = true;
    body.append(h('div', { class: 'card', style: 'max-width:640px;padding:1.4rem 1.6rem' }, h('h2', { style: 'margin-top:0' }, '🔒 Online payments are locked'),
      h('p', {}, 'Collecting fees online is not available yet. Your manual payments keep working as before.'),
      h('p', { style: 'color:var(--mut)' }, 'Record cash, UPI, bank transfer and cheque payments in Fees & Finance → Payments. Every payment still gets its receipt.'),
      h('button', { type: 'button', class: 'gold', onclick: () => go('Fees') }, 'Open Fees & Finance')));
  } else if (args.section === 'Online Payments' && !isTeacher) {
    handled = true; import('./fee-online.mjs?v=fo-1').then((m) => m.mountInstitutionOnline(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Online Payments could not open: ' + (e && e.message ? e.message : 'try again'))));
  } else if (args.section === 'Fee Centre' && !isTeacher) {
    handled = true; import('./fee-centre-ui.mjs?v=fc-1').then((m) => m.mountFeeCentre(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Fee Centre could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (args.section === 'Analytics' && !isTeacher) {
    handled = true; import('./analytics-ui.mjs?v=an-1').then((m) => m.mountAnalytics(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Analytics could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (args.section === 'Control' && !isTeacher) {
    handled = true; import('./control-ui.mjs?v=ct-12').then((m) => m.mountControl(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Control Centre could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (args.section === 'Notifications' && !isTeacher) {
    handled = true; import('./notify-ui.mjs?v=nf-1').then((m) => m.mountNotify(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Notifications could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (args.section === 'Import' && !isTeacher) {
    handled = true; import('./import-ui.mjs?v=im-1').then((m) => m.mountImport(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Import could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (args.section === 'Student 360') {
    handled = true; import('./student360-ui.mjs?v=s3-5').then((m) => m.mountStudent360(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Student 360 could not open: ' + (e && e.message ? e.message : 'try again.'))));
  } else if (intel) {
    let sub = ''; try { sub = decodeURIComponent(location.hash.slice(1).split('/')[1] || ''); } catch { sub = ''; }
    mountIntelligence({ ...args, page: INTEL_PAGES.includes(sub) ? sub : undefined });
    const old = h('details', { class: 'iq-old', style: 'margin-top:1rem' }, h('summary', { style: 'cursor:pointer;color:var(--mut)' }, 'Classic dashboard (setup checklist and today)')); const box = h('div', {}); old.append(box); body.append(old);
    const a2 = { ...args, body: box }; handled = (mountCoaching(a2) || mountTuition(a2)); if (handled) coachingExtras(a2);
  } else handled = (finance && mountFees(args)) || (inst.type === 'coaching' && mountCoaching(args)) || mountTuition(args);
  if (ACC) ACC.accApplySection(body, current); // a paused section: its notice, and its forms switched off
  if (!intel && handled && !finance && inst.type === 'coaching' && !isTeacher && args.section !== 'Settings' && args.section !== 'Sessions' && args.section !== 'Promotion' && args.section !== 'Fee Centre' && args.section !== 'Student 360' && args.section !== 'Import' && args.section !== 'Notifications' && args.section !== 'Analytics' && args.section !== 'Control') coachingExtras(args);
  if (!handled) body.append(h('p', { class: 'empty' }, 'This coaching section opens in the next release. Everything you need for students, fees and attendance is already available.'));
  // On a phone the section menu of the tuition portal opens as a drawer from this button; the seven sections are the same.
  const shade = obs ? h('div', { class: 'ob-shade', onclick: () => toggleNav(false) }) : null;
  const toggleNav = (open) => { layout.classList.toggle('nav-open', open); menuBtn?.setAttribute('aria-expanded', open ? 'true' : 'false'); if (open) side.querySelector('button')?.focus(); };
  const menuBtn = obs ? h('button', { type: 'button', class: 'ob-menu', 'aria-label': 'Open menu', 'aria-controls': 'side-nav', 'aria-expanded': 'false', onclick: () => toggleNav(!layout.classList.contains('nav-open')) }, icon('menu', 20)) : null;
  if (obs) layout.addEventListener('keydown', (e) => { if (e.key === 'Escape' && layout.classList.contains('nav-open')) { toggleNav(false); menuBtn.focus(); } });
  const bar = h('header', { class: 'bar' }, h('div', { class: 'brand' }, menuBtn, h('i', {}, 'A'), h('span', { class: 'wordmark' }, 'AZIZ'), h('span', { class: 'tag' }, inst.type)),
    h('div', { class: 'bar-actions', style: 'display:flex;gap:.6rem;align-items:center;flex-wrap:wrap' },
      list.length > 1 ? h('select', { 'aria-label': 'Switch institution', onchange: (e) => { chosen = Number(e.target.value); current = 'Dashboard'; render(); } }, list.map((x, i) => h('option', { value: i, selected: i === chosen ? true : undefined }, x.name))) : null,
      h('a', { class: 'btn', href: '/' }, obs ? icon('home', 16) : null, h('span', {}, 'Home')), h('span', { id: 'acct-anchor' })));
  layout.append(side, body); if (shade) layout.append(shade);
  root.replaceChildren(bar, layout);
  // Account Centre: one account menu (avatar, name, role) with settings and sign out inside.
  import('./account-menu.mjs?v=am2-7').then((m) => m.mountAccountMenu({ user: auth.currentUser, anchor: document.getElementById('acct-anchor'), role: (inst.type === 'coaching' ? 'Coaching centre' : 'Tuition teacher'), place: inst.name || '', signOut: () => signOut(auth) })).catch(() => {});
}

onAuthStateChanged(auth, async (user) => {
  if (joining) return;
  if (!user) { signInPanel(); return; }
  import('./prefs-apply.mjs?v=pa1-2').then((m) => m.startPrefs(app)).catch(() => {});
  root.replaceChildren(h('div', { class: 'panel' }, h('p', {}, 'Loading.')));
  try {
    const r = await call('resolveMyInstitutions');
    list = r.institutions || [];
    if (!list.length && r.emailVerified) { try { const a = await call('acceptTeacherInvite'); if (a.accepted) { location.replace('/coaching'); return; } } catch { /* no invitation */ } }
    if (!list.length) { root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'No account found'), h('p', {}, 'This email has no tuition or coaching account yet.'), h('a', { class: 'btn', href: '/register' }, 'Register free'), ' ', h('button', { onclick: () => signOut(auth) }, 'Sign out'), h('p', {}, h('a', { href: '/' }, '← Back to home')))); return; }
    const match = list.findIndex((x) => x.type === pathType);
    if (match < 0) { location.replace('/' + list[0].type); return; }
    if (auth.currentUser?.uid !== user.uid) return;
    chosen = match;
    if (list[chosen].status !== 'active') { restricted(list[chosen]); return; }
    confirmWorkspace(user.uid, '/' + pathType);
    render();
    // Batch 29: Switch account is for teachers (their own tuition, and the places they teach at). A coaching centre owner does not get it.
    // Mark 02 (W013/W014): a tuition-first owner gets it in their added Coaching Centre too; a coaching-first owner still does not.
    if (pathType === 'tuition' || list[chosen].role === 'teacher' || list.some((x) => x.type === 'tuition' && x.role === 'owner')) import('./workspace-switch.mjs?v=ws1-4').then((w) => w.mountWorkspaceSwitch({ current: { kind: pathType, id: list[chosen].tenantId, name: list[chosen].name || '' }, anchor: root, dock: '.bar-actions' })).catch(() => {}); // Batch 8
  } catch { root.replaceChildren(h('div', { class: 'panel' }, h('h1', {}, 'Could not load'), h('p', {}, 'Check the internet and try again.'), h('button', { onclick: () => location.reload() }, 'Reload'))); }
});
