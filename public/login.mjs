// AZIZ shared sign-in (/login). Website & Database Volume 01, Mark 02 (W009, W010, W013).
// One page for every product: email and password, or Google for a login that already exists. After sign-in the server (accountHome) says
// which places this UID may open, so the page goes to the safe return address or the account's home. Nothing about an email's accounts is
// shown before the person has signed in. With ?choose=1 a signed-in person sees all their places, and a tuition-first login can add one.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, sendPasswordResetEmail, signOut, getMultiFactorResolver, TotpMultiFactorGenerator, GoogleAuthProvider, linkWithPopup }
  from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { googleButton } from './google-signin.mjs?v=gs-1';
import { forgetWorkspace } from './session-core.mjs?v=ws4';

const auth = getAuth(app);
const fns = getFunctions(app, 'asia-south1');
const call = async (name, data) => (await httpsCallable(fns, name)(data || {})).data;
const gateway = async (fn, args) => (await httpsCallable(fns, 'institutionApi')({ fn, args: args || {} })).data;
const root = document.getElementById('app');
const q = new URLSearchParams(location.search);
const NEXT = q.get('next') || ''; const CHOOSE = q.get('choose') === '1' || /^\/workspaces\/?$/.test(location.pathname); // W019: /workspaces is the chooser
const S = { view: 'loading', note: '', err: '', busy: false, home: null, cool: 0 };
let ready = false;

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat(Infinity)) if (kid !== undefined && kid !== null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};
const KIND = { school: 'School', family: 'School (family)', tuition: 'Tuition', coaching: 'Coaching Centre', exam: 'Exam Hub', admin: 'Super Admin', teacher: 'Teacher' };

// W010: the same words whether the email has a login or not.
const friendly = (e) => {
  const c = String((e && e.code) || '');
  if (/invalid-credential|wrong-password|user-not-found|invalid-email|invalid-login/.test(c)) return 'Email or password is not right.';
  if (/too-many-requests/.test(c)) return 'Too many tries. Wait a few minutes and try again.';
  if (/network/.test(c)) return 'No connection. Check the internet and try again.';
  if (/user-disabled/.test(c)) return 'This login is switched off. Contact support@azizschoolmanagementsystem.com.';
  return (e && e.message && !/internal/i.test(e.message)) ? e.message.replace(/^Firebase: /, '') : 'Could not sign in. Try again.';
};

function draw() {
  root.replaceChildren();
  if (!ready || S.view === 'loading') return root.append(h('div', { class: 'card formcard' }, h('p', { role: 'status' }, 'Checking your sign-in…')));
  ({ signin: drawSignIn, verify: drawVerify, choose: drawChoose, none: drawNone, activate: drawActivateNext, blocked: drawBlocked })[S.view]();
}

function drawSignIn() {
  const f = { email: '', pw: '' };
  const say = (t) => { const m = root.querySelector('#li-err'); if (m) m.textContent = t; };
  root.append(h('div', { class: 'card formcard' },
    h('h2', { style: 'margin-top:0;font-size:1.7rem' }, 'Sign in to AZIZ'),
    h('p', { class: 'help' }, 'One sign-in for Tuition, Coaching Centre, Exam Hub and school staff.'),
    h('form', { novalidate: true, onsubmit: async (e) => { e.preventDefault(); say(''); if (!f.email.trim() || !f.pw) { say('Type your email and password.'); return; }
      S.busy = true; e.submitter && (e.submitter.disabled = true);
      try { await signInWithEmailAndPassword(auth, f.email.trim(), f.pw); }
      catch (x) { if (x && x.code === 'auth/multi-factor-auth-required') { await secondFactor(x, say); } else say(friendly(x)); }
      S.busy = false; if (e.submitter) e.submitter.disabled = false; } },
      h('label', { for: 'li-email' }, 'Email', h('input', { id: 'li-email', type: 'email', autocomplete: 'username', required: true, oninput: (e) => { f.email = e.target.value; } })),
      h('label', { for: 'li-pw' }, 'Password', h('input', { id: 'li-pw', type: 'password', autocomplete: 'current-password', required: true, oninput: (e) => { f.pw = e.target.value; } })),
      h('p', { class: 'err', id: 'li-err', role: 'alert' }, S.err || ''),
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn gold-bg' }, 'Sign in'),
        h('button', { type: 'button', class: 'btn', onclick: async () => { if (!f.email.trim()) { say('Type your email first, then press Forgot password.'); return; }
          try { await sendPasswordResetEmail(auth, f.email.trim()); } catch { /* the same answer either way (W010) */ }
          say('If this email has an AZIZ login, a reset link is on its way. Check Spam too.'); } }, 'Forgot password?'))),
    googleButton(auth, say),
    h('p', { class: 'help', style: 'margin-top:1rem' }, 'New here? ', h('a', { href: '/register', style: 'text-decoration:underline' }, 'Exam Hub registration'), ' · ',
      h('a', { href: '/tuition-teacher', style: 'text-decoration:underline' }, 'Tuition Teacher'), ' · ', h('a', { href: '/coaching-centre', style: 'text-decoration:underline' }, 'Coaching Centre'), '. Schools: ', h('a', { href: '/contact?topic=demo', style: 'text-decoration:underline' }, 'book a demo'), '.')));
  root.querySelector('#li-email')?.focus({ preventScroll: true });
}

async function secondFactor(error, say) {
  try {
    const resolver = getMultiFactorResolver(auth, error);
    const hint = resolver.hints.find((x) => x.factorId === TotpMultiFactorGenerator.FACTOR_ID);
    if (!hint) { say('This login has a second step this page cannot ask for. Sign in at /app instead.'); return; }
    const code = prompt('Enter the 6-digit code from your authenticator app.');
    if (!code) { say('Sign-in cancelled.'); return; }
    await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code.trim()));
  } catch { say('That code was not right. Try again.'); }
}

// W009: a login whose email is not confirmed yet confirms it here with the 6-digit code, then carries on.
async function sendCode() {
  try {
    const r = await gateway('sendInstitutionVerification');
    if (r.status === 'verified') { await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); return route(); }
    S.note = r.status === 'sent' ? 'We emailed a 6-digit code to ' + auth.currentUser.email + '. Check Spam too.' : r.status === 'wait' ? 'A code was just sent. You can ask again in ' + (r.seconds || 60) + ' seconds.' : 'We could not send the code just now. Try again in a minute.';
  } catch (e) { S.note = friendly(e); }
  draw();
}
function drawVerify() {
  const code = h('input', { id: 'li-code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, placeholder: '6-digit code', style: 'font-size:1.4rem;letter-spacing:.35em;text-align:center;max-width:14rem' });
  root.append(h('div', { class: 'card formcard' }, h('h2', { style: 'margin-top:0;font-size:1.6rem' }, 'Confirm your email'),
    h('p', {}, 'Your email ', h('b', {}, auth.currentUser?.email || ''), ' is not confirmed yet.'), S.note ? h('p', { class: 'notice' }, S.note) : null,
    h('form', { onsubmit: async (e) => { e.preventDefault(); const v = code.value.trim(); const m = root.querySelector('#li-cerr'); if (!/^[0-9]{6}$/.test(v)) { m.textContent = 'Enter the 6-digit code.'; return; }
      try { await gateway('verifyInstitutionOtp', { code: v }); await auth.currentUser.reload(); await auth.currentUser.getIdToken(true); route(); } catch (x) { m.textContent = friendly(x); } } },
      h('label', { for: 'li-code' }, 'Verification code', code), h('p', { class: 'err', id: 'li-cerr', role: 'alert' }),
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn gold-bg' }, 'Verify and continue'), h('button', { type: 'button', class: 'btn', onclick: sendCode }, 'Send a code'),
        h('button', { type: 'button', class: 'btn', onclick: out }, 'Sign out')))));
  code.focus();
}

// After sign-in: the server lists this UID's own places. Go to the safe return address or the home place; show a chooser when asked.
async function route() {
  S.view = 'loading'; draw();
  const u = auth.currentUser; if (!u) { S.view = 'signin'; draw(); return; }
  try {
    const home = await call('accountHome', { next: NEXT }); if (auth.currentUser !== u) return; S.home = home;
    for (const a of document.querySelectorAll('header a[href="/register"]')) a.style.display = 'none'; // signed in: no Registration button in the bar
    if (!home.verified) { S.view = 'verify'; draw(); sendCode(); return; }
    // W018: a return link the login cannot open yet (activation) or at all (blocked) is explained, never silently dropped.
    if (home.next && home.next.status === 'activate') { S.view = 'activate'; draw(); return; }
    if (home.next && home.next.status === 'blocked') { S.view = 'blocked'; draw(); return; }
    // W017: a signup left half way on this device continues on its own form.
    if (!home.items.length) { const resume = unfinished(u.uid); if (resume) { location.replace(resume); return; } }
    if (!home.items.length && !home.adds.length) { S.view = 'none'; draw(); return; }
    if (CHOOSE || (!home.home && home.items.length)) { S.view = 'choose'; draw(); return; }
    if (home.home) { location.replace(home.home); return; }
    S.view = 'none'; draw();
  } catch (e) { S.err = friendly(e); S.view = 'signin'; await signOut(auth).catch(() => {}); }
}

function unfinished(uid) {
  try { const b = JSON.parse(localStorage.getItem('aziz-free-registration') || 'null'); if (b && b.uid === uid && ['tuition', 'coaching'].includes(b.type)) return b.type === 'coaching' ? '/coaching-centre' : '/tuition-teacher'; } catch { /* none */ }
  try { const e = JSON.parse(sessionStorage.getItem('aziz-exam-registration') || 'null'); if (e && e.uid === uid) return '/register'; } catch { /* none */ }
  return '';
}

function homeOf(H) { return H.items.length === 1 ? H.items[0].url : ''; }
function drawActivateNext() {
  const H = S.home; const url = H.next.url;
  root.append(h('div', { class: 'card formcard' }, h('h2', { style: 'margin-top:0;font-size:1.6rem' }, 'This link opens Exam Hub'),
    h('p', {}, 'Your login does not have Exam Hub yet. Your account started with Tuition, so you can add it to the same login:'),
    h('ul', { class: 'help', style: 'line-height:1.8' }, h('li', {}, 'Free basic access, no card.'), h('li', {}, 'WB ANM & GNM practice: 100 questions, 115 marks, 90 minutes.'), h('li', {}, 'Same email and password; switch between Tuition and Exam Hub any time.')),
    h('p', { class: 'help' }, 'By adding Exam Hub you accept the ', h('a', { href: '/terms', target: '_blank', style: 'text-decoration:underline' }, 'Terms'), ' and the ', h('a', { href: '/privacy', target: '_blank', style: 'text-decoration:underline' }, 'Privacy policy'), '.'),
    h('p', { class: 'err', id: 'li-add', role: 'alert' }),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn gold-bg', onclick: async (e) => { const m = root.querySelector('#li-add'); e.target.disabled = true; m.textContent = 'Adding Exam Hub…';
      try { await httpsCallable(fns, 'examHub')({ action: 'activateExam', args: { confirm: true, displayName: auth.currentUser.displayName || '' } }); location.assign(url); } catch (x) { m.textContent = friendly(x); e.target.disabled = false; } } }, 'Add Exam Hub and continue'),
      h('button', { type: 'button', class: 'btn', onclick: () => { const u = homeOf(H); if (u) location.assign(u); else { S.view = 'choose'; draw(); } } }, 'Not now, go to my home'))));
}
function drawBlocked() {
  const H = S.home;
  root.append(h('div', { class: 'card formcard' }, h('h2', { style: 'margin-top:0;font-size:1.6rem' }, 'This link cannot open on this login'),
    h('p', {}, H.next.message), h('p', { class: 'help' }, 'Signed in as ', h('b', {}, auth.currentUser?.email || ''), '.'),
    h('div', { class: 'actions' }, H.items.length ? h('button', { type: 'button', class: 'btn gold-bg', onclick: () => { const u = homeOf(H); if (u) location.assign(u); else { S.view = 'choose'; draw(); } } }, 'Go to my home') : null,
      h('button', { type: 'button', class: 'btn', onclick: out }, 'Sign out and use another email'))));
}

function drawChoose() {
  const H = S.home || { items: [], adds: [] };
  root.append(h('div', { class: 'card formcard' }, h('h2', { style: 'margin-top:0;font-size:1.6rem' }, 'Choose where to go'),
    h('p', { class: 'help' }, 'Signed in as ', h('b', {}, auth.currentUser?.email || ''), '. Switch between your places here without signing in again.'),
    h('ul', { class: 'ws-list', style: 'list-style:none;padding:0;margin:1rem 0' }, H.items.map((w) => h('li', { style: 'margin:.5rem 0' },
      h('a', { class: 'btn', style: 'width:100%;justify-content:space-between', href: w.url, onclick: async (e) => { // W019 Remember choice
        if (!root.querySelector('#li-remember')?.checked || H.remembered === w.key) return; e.preventDefault(); try { await call('accountHome', { remember: w.key }); } catch { /* still go */ } location.assign(w.url); } }, h('span', {}, w.name + (H.remembered === w.key ? ' ★' : '')), h('small', { style: 'opacity:.75' }, [KIND[w.kind] || '', w.role && w.role !== KIND[w.kind] ? w.role : ''].filter(Boolean).join(' · ')))))),
    H.items.length > 1 ? h('p', {}, h('label', { style: 'display:flex;gap:.6rem;align-items:center' }, h('input', { type: 'checkbox', id: 'li-remember', style: 'width:auto;margin:0' }), 'Remember my choice: open it straight away next time'),
      H.remembered ? h('button', { type: 'button', class: 'btn', style: 'margin-top:.5rem', onclick: async () => { try { await call('accountHome', { remember: '' }); H.remembered = ''; draw(); } catch { /* keep */ } } }, 'Forget my remembered place (★)') : null) : null,
    H.adds.length ? [h('h3', {}, 'Add workspace'), h('p', { class: 'help' }, 'Your account started with Tuition, so you can add these to the same login:'),
      h('div', { class: 'actions' }, H.adds.map((a) => a.url ? h('a', { class: 'btn gold-bg', href: a.url }, a.name)
        : h('button', { type: 'button', class: 'btn gold-bg', onclick: (e) => addExam(e.target) }, a.name))), h('p', { class: 'err', id: 'li-add', role: 'alert' })] : null,
    h('div', { class: 'actions', style: 'margin-top:1rem' }, h('button', { type: 'button', class: 'btn', onclick: linkGoogle }, 'Link Google sign-in to this login'), h('button', { type: 'button', class: 'btn', onclick: out }, 'Sign out')),
    h('p', { class: 'help', id: 'li-link', role: 'status' })));
}

async function addExam(btn) {
  const m = root.querySelector('#li-add');
  if (!confirm('Add Exam Hub to this login? You can practise for WB ANM & GNM with the same email and password. By adding it you accept the Exam Hub Terms and Privacy policy.')) return;
  btn.disabled = true; m.textContent = 'Adding Exam Hub…';
  try { await httpsCallable(fns, 'examHub')({ action: 'activateExam', args: { confirm: true, displayName: auth.currentUser.displayName || '' } }); location.assign('/exam-hub#/dashboard'); }
  catch (e) { m.textContent = friendly(e); btn.disabled = false; }
}

// W010: a second sign-in method is linked only while the owner is signed in (proof of ownership).
async function linkGoogle() {
  const m = root.querySelector('#li-link');
  try { await linkWithPopup(auth.currentUser, new GoogleAuthProvider()); m.textContent = 'Google is now linked. Next time you can press Continue with Google.'; }
  catch (e) { const c = String((e && e.code) || ''); m.textContent = /provider-already-linked/.test(c) ? 'Google is already linked to this login.' : /credential-already-in-use|email-already-in-use/.test(c) ? 'That Google account belongs to another AZIZ login, so it was not linked.' : /requires-recent-login/.test(c) ? 'For safety, sign out, sign in again, then link Google.' : /popup/.test(c) ? 'The Google window was closed or blocked.' : 'Could not link Google. Try again.'; }
}

function drawNone() {
  root.append(h('div', { class: 'card formcard' }, h('h2', { style: 'margin-top:0;font-size:1.6rem' }, 'Nothing to open yet'),
    h('p', {}, 'This login has no active tuition, coaching, Exam Hub or school place. If you had one, it may be paused or closed: write to ', h('a', { href: 'mailto:support@azizschoolmanagementsystem.com' }, 'support@azizschoolmanagementsystem.com'), ' or call +91 9242298694. Nothing else is added to your login by itself.'),
    h('div', { class: 'actions' }, h('a', { class: 'btn gold-bg', href: '/register' }, 'Exam Hub registration'), h('a', { class: 'btn', href: '/tuition-teacher' }, 'Tuition Teacher'), h('a', { class: 'btn', href: '/coaching-centre' }, 'Coaching Centre'), h('button', { type: 'button', class: 'btn', onclick: out }, 'Sign out'))));
}

async function out() { for (const a of document.querySelectorAll('header a[href="/register"]')) a.style.display = ''; forgetWorkspace(); S.home = null; S.view = 'signin'; S.err = ''; await signOut(auth).catch(() => {}); draw(); }

onAuthStateChanged(auth, (user) => { ready = true; if (user) route(); else { S.view = 'signin'; draw(); } });
draw();
