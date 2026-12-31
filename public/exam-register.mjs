// AZIZ Exam Hub registration (Volume 01, Mark 01: W006-W008). /register now creates an Exam Hub profile only.
// The browser collects the form; the server (examHub "register") checks every field again, refuses any school, tuition or coaching
// login, and writes the profile. Passwords go to Firebase Authentication only, never to browser storage or the database.
// Old tuition/coaching links and a half-finished business signup are sent to their own forms and never become an aspirant (W007).
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, signOut }
  from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const BUSINESS_KEY = 'aziz-free-registration'; // written by the tuition/coaching form (register.mjs)
const EXAM_KEY = 'aziz-exam-registration'; // this form's own values (never the password), so a reload during the email code step can finish
const PAGES = { tuition: '/tuition-teacher', coaching: '/coaching-centre' };

// ---- W007: legacy links. Pure, so the tests can check it. ----
// Returns { go: url } to forward at once, { choose: query } for an old campaign link that does not say which form, or null to stay.
export function legacyRoute(search, saved) {
  const q = new URLSearchParams(search || '');
  const type = String(q.get('type') || q.get('for') || '').toLowerCase();
  const keep = new URLSearchParams(q); keep.delete('type'); keep.delete('for');
  const rest = keep.toString() ? '?' + keep.toString() : '';
  if (PAGES[type]) return { go: PAGES[type] + rest };
  if (type === 'school') return { go: '/contact?topic=demo' };
  if (saved && PAGES[saved.type]) return { go: PAGES[saved.type] + rest };
  if (['utm_source', 'utm_medium', 'utm_campaign', 'ref'].some((k) => q.get(k)) && q.get('exam') !== '1') return { choose: q.toString() };
  return null;
}

const readJSON = (store, key) => { try { return JSON.parse(store.getItem(key) || 'null'); } catch { return null; } };
const route = legacyRoute(location.search, readJSON(localStorage, BUSINESS_KEY));
if (route && route.go) location.replace(route.go);

const auth = getAuth(app);
const fns = getFunctions(app, 'asia-south1');
const gateway = httpsCallable(fns, 'institutionApi');
const viaGateway = async (name, data) => (await gateway({ fn: name, args: data || {} })).data;
const hub = async (action, form) => (await httpsCallable(fns, 'examHub')({ action, form })).data;
const root = document.querySelector('#app');
const YEAR = new Date(Date.now() + 19800000).getUTCFullYear();
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const S = { view: route && route.choose ? 'legacy' : 'form', v: { targetExam: 'wb-anm-gnm', examYear: String(YEAR), language: 'en', alertFirstPaper: new URLSearchParams(location.search).get('alerts') === '1' }, errors: {}, note: '', busy: false, cool: 0, profile: null };

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid !== undefined && kid !== null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};

function draw() {
  if (route && route.go) return;
  root.replaceChildren();
  ({ legacy: drawLegacy, form: drawForm, verify: drawVerify, busy: drawBusy, done: drawDone, blocked: drawBlocked, activate: drawActivate })[S.view]();
}

function drawLegacy() {
  const qs = route.choose ? '?' + route.choose : '';
  root.append(h('div', { class: 'card formcard' },
    h('h2', { style: 'font-size:1.6rem' }, 'This link was for the free tuition and coaching tools'),
    h('p', {}, 'The registration page is now for Exam Hub. Choose the form you came for:'),
    h('div', { class: 'actions' }, h('a', { class: 'btn gold-bg', href: '/tuition-teacher' + qs }, 'Tuition Teacher form'), h('a', { class: 'btn gold-bg', href: '/coaching-centre' + qs }, 'Coaching Centre form')),
    h('p', { class: 'help' }, 'Preparing for an exam instead? ', h('a', { href: '/register?exam=1', style: 'text-decoration:underline' }, 'Continue to Exam Hub registration'), '.')));
  root.querySelector('a')?.focus({ preventScroll: true });
}

const field = (key, label, input, { req = true, help = '' } = {}) => {
  const id = 'ex-' + key; input.id = id; if (S.errors[key]) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', id + '-err'); }
  return h('div', {}, h('label', { for: id }, label, req ? h('span', { class: 'req' }, ' *') : h('span', {}, ' (optional)'), input),
    help ? h('p', { class: 'help' }, help) : null, h('p', { class: 'err', id: id + '-err' }, S.errors[key] || ''));
};
const text = (key, type, extra = {}) => h('input', { type, name: key, value: S.v[key] || '', oninput: (e) => { S.v[key] = e.target.value; }, ...extra });
const check = (key, label) => {
  const id = 'ex-' + key;
  return h('div', {}, h('label', { class: 'tick', for: id, style: 'display:flex;gap:.6rem;align-items:flex-start;color:var(--ink)' },
    h('input', { type: 'checkbox', id, checked: S.v[key] === true, onchange: (e) => { S.v[key] = e.target.checked; }, ...(S.errors[key] ? { 'aria-invalid': 'true', 'aria-describedby': id + '-err' } : {}) }), h('span', {}, label)),
    h('p', { class: 'err', id: id + '-err' }, S.errors[key] || ''));
};

function drawForm() {
  const years = [YEAR, YEAR + 1, YEAR + 2];
  const form = h('form', { class: 'card formcard', novalidate: true, onsubmit: (e) => { e.preventDefault(); submit(); } },
    h('h2', { style: 'font-size:1.6rem;margin-top:0' }, 'Create your Exam Hub profile'),
    h('p', { class: 'notice', role: 'note' }, h('b', {}, 'Exam Hub only. '), 'This account is for exam practice. It cannot be used to open a school, tuition or coaching account; use a different email for those.'),
    field('displayName', 'Your name', text('displayName', 'text', { autocomplete: 'name', maxlength: 60 })),
    field('email', 'Email', text('email', 'email', { autocomplete: 'email', inputmode: 'email' })),
    field('password', 'Password', h('input', { type: 'password', name: 'password', autocomplete: 'new-password', minlength: 8, oninput: (e) => { S.password = e.target.value; } }), { help: 'At least 8 characters. If this email already has an Exam Hub login, type that password.' }),
    field('targetExam', 'Target exam', h('select', { name: 'targetExam', onchange: (e) => { S.v.targetExam = e.target.value; } }, h('option', { value: 'wb-anm-gnm', selected: true }, 'WB ANM & GNM'))),
    field('examYear', 'Exam year', h('select', { name: 'examYear', onchange: (e) => { S.v.examYear = e.target.value; } }, years.map((y) => h('option', { value: String(y), selected: String(y) === S.v.examYear }, String(y))))),
    field('district', 'District', text('district', 'text', { autocomplete: 'address-level2', maxlength: 40 }), { req: false }),
    field('mobile', 'Mobile number', text('mobile', 'tel', { autocomplete: 'tel-national', inputmode: 'numeric', maxlength: 10, placeholder: '10 digits' }), { req: false, help: 'India (+91). Leave empty if you prefer.' }),
    check('alertFirstPaper', 'Email me when the first practice paper is published.'),
    check('examOnlyAcknowledged', 'I understand this account is for Exam Hub only.'),
    check('termsAccepted', h('span', {}, 'I accept the ', h('a', { href: '/terms', target: '_blank', style: 'text-decoration:underline' }, 'Terms'), ' and the ', h('a', { href: '/privacy', target: '_blank', style: 'text-decoration:underline' }, 'Privacy policy'), '.')),
    h('p', { class: 'err', role: 'alert', id: 'form-err' }, S.note),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn gold-bg', disabled: S.busy }, S.busy ? 'Please wait…' : 'Create Exam Hub profile')),
    h('p', { class: 'help' }, 'Already registered? ', h('a', { href: '/exam-hub', style: 'text-decoration:underline' }, 'Sign in to Exam Hub'), '.'));
  root.append(form);
}

function localErrors() {
  const e = {}; const v = S.v;
  if (String(v.displayName || '').trim().length < 2) e.displayName = 'Enter your name (at least 2 letters).';
  if (!EMAIL.test(String(v.email || '').trim())) e.email = 'Enter a valid email address.';
  if (String(S.password || '').length < 8) e.password = 'Use at least 8 characters.';
  if (v.mobile && !/^[6-9][0-9]{9}$/.test(String(v.mobile).replace(/\s/g, ''))) e.mobile = 'Enter a 10-digit Indian mobile number, or leave it empty.';
  if (v.examOnlyAcknowledged !== true) e.examOnlyAcknowledged = 'Please confirm that this account is for Exam Hub only.';
  if (v.termsAccepted !== true) e.termsAccepted = 'Accept the Terms and the Privacy policy to continue.';
  return e;
}
const formFor = () => ({ displayName: S.v.displayName, targetExam: S.v.targetExam, examYear: Number(S.v.examYear), language: 'en', district: S.v.district || '',
  mobile: S.v.mobile ? '+91' + String(S.v.mobile).replace(/\s/g, '') : '', alertFirstPaper: S.v.alertFirstPaper === true, examOnlyAcknowledged: S.v.examOnlyAcknowledged === true, termsAccepted: S.v.termsAccepted === true });

const friendly = (error) => {
  const code = String(error?.code || '');
  if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'We could not create a profile with this email and password. If you already have an AZIZ login, sign in at /login.';
  if (code.includes('weak-password')) return 'Choose a stronger password (at least 8 characters).';
  if (code.includes('network')) return 'No connection. Check the internet and try again.';
  if (code.includes('too-many-requests')) return 'Too many attempts. Wait a few minutes and try again.';
  return error?.message && !/internal/i.test(error.message) ? error.message : 'Something went wrong. Please try again.';
};

async function submit() {
  S.errors = localErrors(); S.note = '';
  if (Object.keys(S.errors).length) { S.note = 'Please fix the highlighted fields.'; draw(); root.querySelector('[aria-invalid=true]')?.focus(); return; }
  S.busy = true; draw();
  try {
    const email = String(S.v.email).trim().toLowerCase(); let user;
    try { user = (await createUserWithEmailAndPassword(auth, email, S.password)).user; }
    catch (error) { if (error?.code === 'auth/email-already-in-use') user = (await signInWithEmailAndPassword(auth, email, S.password)).user; else throw error; }
    S.password = '';
    try { await updateProfile(user, { displayName: String(S.v.displayName).trim().slice(0, 60) }); } catch { /* optional */ }
    sessionStorage.setItem(EXAM_KEY, JSON.stringify({ uid: user.uid, v: { ...S.v, email } }));
    S.busy = false; await continueFor(user);
  } catch (error) { S.busy = false; S.note = friendly(error); S.view = 'form'; draw(); }
}

// After sign-in: an existing profile is shown; a business login is stopped; an unverified email gets the code step; then the profile is made.
async function continueFor(user) {
  S.view = 'busy'; draw();
  try {
    const me = await hub('me');
    if (me.profile) { sessionStorage.removeItem(EXAM_KEY); S.profile = me.profile; openDashboard(); return; }
    if (me.canActivate) { sessionStorage.removeItem(EXAM_KEY); S.view = 'activate'; draw(); return; } // W013: tuition-first adds Exam Hub to the same login
    if (me.hasBusinessAccount) { sessionStorage.removeItem(EXAM_KEY); S.view = 'blocked'; draw(); return; }
    await user.reload();
    if (!user.emailVerified) { S.view = 'verify'; draw(); await sendCode(user); return; }
    await user.getIdToken(true);
    const r = await hub('register', formFor());
    sessionStorage.removeItem(EXAM_KEY); S.profile = r.profile; openDashboard();
  } catch (error) {
    const fieldErrors = error?.details && error.details.errors; if (fieldErrors) S.errors = fieldErrors;
    S.note = friendly(error); S.view = /already has an AZIZ school/.test(String(error?.message)) ? 'blocked' : 'form'; draw();
  }
}

async function sendCode(user) {
  S.note = '';
  try {
    const r = await viaGateway('sendInstitutionVerification');
    if (r.status === 'verified') { await continueFor(user); return; }
    S.note = r.status === 'sent' ? 'We emailed a 6-digit code to ' + user.email + '. It works for 10 minutes. Check Spam too.'
      : r.status === 'wait' ? 'A code was just sent to ' + user.email + '. You can ask again in ' + (r.seconds || 60) + ' seconds.'
        : r.status === 'limit' ? 'Too many codes were requested. Please wait an hour.' : 'We could not send the email just now. Press "Send a new code" in a minute.';
    S.cool = r.status === 'sent' ? 60 : Math.min(60, r.seconds || 30);
  } catch (error) { S.note = friendly(error); S.cool = 20; }
  draw();
  const timer = setInterval(() => { S.cool -= 1; const b = document.querySelector('#resend-code'); if (S.cool <= 0 || S.view !== 'verify' || !b) { clearInterval(timer); S.cool = Math.max(0, S.cool); }
    if (b) { b.disabled = S.cool > 0; b.textContent = S.cool > 0 ? 'Send a new code in ' + S.cool + 's' : 'Send a new code'; } }, 1000);
}

function drawVerify() {
  const user = auth.currentUser;
  const code = h('input', { type: 'text', id: 'ex-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '6-digit code', style: 'font-size:1.4rem;letter-spacing:.35em;text-align:center;max-width:14rem' });
  root.append(h('div', { class: 'card formcard' },
    h('h2', { style: 'font-size:1.6rem;margin-top:0' }, 'Enter the code from your email'),
    h('p', {}, 'We sent a 6-digit code to ', h('b', {}, user?.email || 'your email'), '.'),
    S.note ? h('p', { class: 'notice' }, S.note) : null,
    h('form', { onsubmit: async (e) => { e.preventDefault(); const v = code.value.trim(); if (!/^[0-9]{6}$/.test(v)) { S.codeError = 'Enter the 6-digit code.'; draw(); return; }
      S.busy = true; S.codeError = ''; draw();
      try { await viaGateway('verifyInstitutionOtp', { code: v }); await user.reload(); S.busy = false; await continueFor(auth.currentUser); return; } catch (error) { S.codeError = friendly(error); }
      S.busy = false; draw(); } },
    h('label', { for: 'ex-code' }, 'Verification code', code), S.codeError ? h('p', { class: 'err', role: 'alert' }, S.codeError) : null,
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn gold-bg', disabled: S.busy }, S.busy ? 'Checking…' : 'Verify and continue'),
      h('button', { type: 'button', id: 'resend-code', class: 'btn', disabled: S.cool > 0 || S.busy, onclick: () => user && sendCode(user) }, S.cool > 0 ? 'Send a new code in ' + S.cool + 's' : 'Send a new code'),
      h('button', { type: 'button', class: 'btn', onclick: async () => { sessionStorage.removeItem(EXAM_KEY); await signOut(auth); S.view = 'form'; S.note = ''; draw(); } }, 'Cancel')))));
  code.focus({ preventScroll: true });
}

// After the email code: the person is already signed in, so the dashboard opens straight away (no second sign-in).
function openDashboard() { S.view = 'done'; draw(); setTimeout(() => location.replace('/exam-hub#/dashboard'), 900); }

function drawBusy() { root.append(h('div', { class: 'card formcard' }, h('p', { role: 'status' }, 'Setting up your Exam Hub profile…'))); }

function drawDone() {
  const p = S.profile || {};
  root.append(h('div', { class: 'card formcard' },
    h('h2', { style: 'font-size:1.6rem;margin-top:0', tabindex: '-1', id: 'done-title' }, 'Your Exam Hub profile is ready'), h('p', { role: 'status' }, 'Signing you in and opening your dashboard…'),
    h('p', {}, 'Aspirant ID: ', h('b', {}, p.aspirantId || '—'), '. Share this ID, never your password.'),
    h('p', {}, 'Practice papers for WB ANM & GNM are being prepared. ', p.alertFirstPaper ? 'We will email you when the first one is published.' : ''),
    h('div', { class: 'actions' }, h('a', { class: 'btn gold-bg', href: '/exam-hub' }, 'Open my Exam Hub dashboard'), h('a', { class: 'btn', href: '/exams/wb-anm-gnm' }, 'WB ANM & GNM catalogue'))));
  document.getElementById('done-title')?.focus();
}

function drawActivate() {
  root.append(h('div', { class: 'card formcard' },
    h('h2', { style: 'font-size:1.6rem;margin-top:0' }, 'Add Exam Hub to your tuition login'),
    h('p', {}, 'Your account started with Tuition, so Exam Hub can be added to the same login. You keep one email and one password, and switch between Tuition and Exam Hub from Switch workspace.'),
    h('p', { class: 'help' }, 'By adding Exam Hub you accept the ', h('a', { href: '/terms', target: '_blank', style: 'text-decoration:underline' }, 'Terms'), ' and the ', h('a', { href: '/privacy', target: '_blank', style: 'text-decoration:underline' }, 'Privacy policy'), '.'),
    S.note ? h('p', { class: 'err', role: 'alert' }, S.note) : null,
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn gold-bg', disabled: S.busy, onclick: async () => { S.busy = true; S.note = ''; draw();
      try { const r = (await httpsCallable(fns, 'examHub')({ action: 'activateExam', args: { confirm: true, displayName: (auth.currentUser && auth.currentUser.displayName) || '' } })).data; S.profile = r.profile; S.busy = false; openDashboard(); }
      catch (e) { S.busy = false; S.note = friendly(e); draw(); } } }, S.busy ? 'Adding…' : 'Add Exam Hub'),
      h('a', { class: 'btn', href: '/tuition' }, 'Back to my tuition'))));
}

function drawBlocked() {
  root.append(h('div', { class: 'card formcard' },
    h('h2', { style: 'font-size:1.6rem;margin-top:0' }, 'This email already has a business account'),
    h('p', {}, 'It is used for an AZIZ school, tuition or coaching account, so it cannot become an Exam Hub profile. Register Exam Hub with a different email, or open your dashboard.'),
    h('div', { class: 'actions' }, h('a', { class: 'btn gold-bg', href: '/app' }, 'Open my dashboard'),
      h('button', { type: 'button', class: 'btn', onclick: async () => { await signOut(auth); S.view = 'form'; S.note = ''; S.v.email = ''; draw(); } }, 'Use a different email'))));
}

// A returning visitor: finish a registration left at the email-code step, or show the existing profile.
onAuthStateChanged(auth, async (user) => {
  if (!user || S.busy || route) return;
  const saved = readJSON(sessionStorage, EXAM_KEY);
  if (saved && saved.uid === user.uid) { S.v = { ...S.v, ...saved.v }; await continueFor(user); return; }
  try { const me = await hub('me'); if (me.profile) { S.profile = me.profile; openDashboard(); } else if (me.canActivate && S.view === 'form') { S.view = 'activate'; draw(); } else if (me.hasBusinessAccount && S.view === 'form') { S.view = 'blocked'; draw(); } } catch { /* keep the form */ }
});
draw();
