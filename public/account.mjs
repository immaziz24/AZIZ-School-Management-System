// AZIZ Account Centre page (/account), Mark 01: Personal profile (ACC001-ACC012), General (ACC013-ACC022) and Personalization
// (ACC023-ACC032) for every role. All saves go through the accountCentre server function; email changes use Firebase's own
// verified flow (the person types their own password to confirm). Later marks fill the other sections; until then they say so
// plainly and link to what already exists.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, signOut, sendEmailVerification, verifyBeforeUpdateEmail, reauthenticateWithCredential, reauthenticateWithPopup, EmailAuthProvider, GoogleAuthProvider,
  updatePassword, sendPasswordResetEmail, validatePassword, multiFactor, TotpMultiFactorGenerator, linkWithPopup, unlink } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { httpsCallable as reauthCallable } from './reauth.mjs?v=ra-2';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { adopt, readPrefs, startPrefs, formatDate, formatTime, THEME_VARS } from './prefs-apply.mjs?v=pa1-2';
import { mountAccountMenu } from './account-menu.mjs?v=am2-7';
import { startSessionPolicy, openDevices } from './session-policy.mjs?v=sp-4';

const auth = getAuth(app);
const api = httpsCallable(getFunctions(app, 'asia-south1'), 'accountCentre');
const call = async (data) => (await api(data)).data;
const fns = getFunctions(app, 'asia-south1');
const secPlain = httpsCallable(fns, 'accountSecurity'); const secSafe = reauthCallable(fns, 'accountSecurity'); // the second asks you to confirm it is you when the server needs a fresh sign-in
const sec = async (data) => (await secPlain(data)).data; const secSensitive = async (data) => (await secSafe(data)).data;
const plain = (name) => async (data) => (await httpsCallable(fns, name)(data || {})).data;
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false && c !== '') n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const say = (e) => String((e && e.message) || 'Something went wrong. Please try again.').replace(/^functions\//, '').replace(/^Firebase: /, '').replace(/ \(auth\/[a-z-]+\)\.?$/, '.');
const msg = () => el('p', { class: 'msg', role: 'status', 'aria-live': 'polite' });
const ok = (m, t) => { m.className = 'msg ok'; m.setAttribute('role', 'status'); m.textContent = t; };
const fail = (m, t) => { m.className = 'msg err'; m.setAttribute('role', 'alert'); m.textContent = t; };

// The thirteen sections (design rule). Mark 01 fills the first three; the rest say which mark builds them.
export const SECTIONS = [
  ['profile', 'Personal profile', 1], ['general', 'General', 1], ['personalization', 'Personalization', 1], ['security', 'Security', 2], ['devices', 'Devices and sessions', 2],
  ['notifications', 'Notifications', 3], ['workspaces', 'Workspaces', 2], ['subscription', 'Subscription', 3], ['billing', 'Billing history', 3], ['data', 'Data controls', 4],
  ['privacy', 'Privacy and legal', 4], ['aziz-one', 'AZIZ One', 4], ['help', 'Help and support', 5]];
const LANG_NAME = { en: 'English', hi: 'हिन्दी (Hindi)', bn: 'বাংলা (Bengali)' };
const THEME_NAME = { system: ['System', 'Follows your device: light or dark'], 'royal-dark': ['Royal Dark', 'Obsidian and champagne gold (default)'], 'royal-light': ['Royal Light', 'Ivory and white with gold'], 'midnight-blue': ['Midnight Blue', 'Deep navy and blue'], 'pure-black': ['Pure Black', 'True black with gold lines'] };
const SWATCH = { system: ['#090c16', '#f7f3ea', '#d7b66c'], 'royal-dark': ['#090c16', '#131b29', '#d7b66c'], 'royal-light': ['#f7f3ea', '#ffffff', '#b48a38'], 'midnight-blue': ['#07122b', '#0b1d42', '#c9a24a'], 'pure-black': ['#000000', '#0a0a0a', '#d7b66c'] };
const LANDING = [['', 'Module list (home)'], ['attention', 'Needs attention'], ['profile360', 'Student profiles'], ['people-teachers', 'Teacher profiles'], ['student-roster', 'Students'], ['fees', 'Fees'], ['notices', 'Notices'], ['calendar', 'School calendar'], ['plan-section', 'Plan and billing']];

let data = null; let dirty = false; let current = 'profile';
const setDirty = (v) => { dirty = v; };
addEventListener('beforeunload', (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

const BUILT = new Set(['profile', 'general', 'personalization', 'security', 'devices', 'workspaces', 'subscription', 'billing', 'notifications', 'data', 'privacy', 'aziz-one', 'help']);
const SHOWN = BUILT;
function nav() {
  const box = $('#cats');
  box.replaceChildren(...SECTIONS.filter(([id]) => SHOWN.has(id)).map(([id, label]) => el('a', { href: '#' + id, 'aria-current': id === current ? 'page' : null }, label)));
}
function go(id) {
  if (!SECTIONS.some((s) => s[0] === id)) id = 'profile';
  if (dirty && id !== current && !confirm('You have changes that are not saved. Leave without saving?')) { history.replaceState(null, '', '#' + current); return; }
  setDirty(false); current = id; nav(); $('#wrap').classList.add('detail'); render(); $('#main').focus({ preventScroll: true }); scrollTo({ top: 0 });
}
addEventListener('hashchange', () => go(location.hash.slice(1)));

function render() {
  const main = $('#main'); const title = SECTIONS.find((s) => s[0] === current);
  const head = [el('button', { type: 'button', class: 'mob-back', onclick: () => { $('#wrap').classList.remove('detail'); history.replaceState(null, '', '/account'); } }, '← All settings'), el('h2', {}, title[1])];
  if (['security', 'devices', 'workspaces', 'subscription', 'billing', 'notifications', 'data', 'privacy', 'aziz-one', 'help'].includes(current)) { main.replaceChildren(...head, el('div', { class: 'card' }, el('div', { class: 'skel' }), el('div', { class: 'skel', style: 'width:70%' }))); const want = current;
    const view = current === 'workspaces' ? workspacesView() : current === 'subscription' ? subscriptionView() : current === 'billing' ? billingView() : current === 'notifications' ? notificationsView() : current === 'data' ? dataView() : current === 'privacy' ? privacyView() : current === 'aziz-one' ? azizOneView() : current === 'help' ? helpView() : securityView(want);
    view.then((b) => { if (current === want) main.replaceChildren(...head, ...[b].flat().filter(Boolean)); }).catch((e) => { if (current === want) main.replaceChildren(...head, el('div', { class: 'card' }, el('p', {}, 'This could not be loaded. ' + say(e)), el('button', { type: 'button', onclick: () => render() }, 'Try again'))); }); return; }
  const body = current === 'profile' ? profile() : current === 'general' ? general() : current === 'personalization' ? personalization() : later(current);
  main.replaceChildren(...head, ...[body].flat());
}

// ---------- Personal profile (ACC001-ACC012) ----------
function profile() {
  const p = data.profile; const c = data.completion; const out = [];
  out.push(el('p', { class: 'lead' }, 'Your own account. It is the same for every school, centre and role you use. Changing it never changes a school record or another person.'));
  // ACC012 completion
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Profile completion · ' + c.percent + '%'), el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(c.percent), 'aria-label': 'Profile completion' }, el('i', { style: 'width:' + c.percent + '%' })),
    el('ul', { class: 'checks' }, ...c.items.map((x) => el('li', { class: x.done ? 'done' : '' }, (x.done ? '✓ ' : '○ ') + x.label)))));
  out.push(photoCard(p), namesCard(p), emailCard(p), mobileCard(p), idCard(p), roleCard(p));
  // ACC011
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Account dates'), el('div', { class: 'grid' },
    el('div', {}, el('label', {}, 'Account created'), el('div', {}, p.createdAt ? formatDate(p.createdAt) + ' · ' + formatTime(p.createdAt) : 'Not recorded')),
    el('div', {}, el('label', {}, 'Last sign-in'), el('div', {}, p.lastSignIn ? formatDate(p.lastSignIn) + ' · ' + formatTime(p.lastSignIn) : 'Not recorded'))), el('p', { class: 'hint' }, 'These dates come from the sign-in system and cannot be edited.')));
  return out;
}
function avatar(src, name) { return el('span', { class: 'av', 'aria-hidden': 'true' }, src ? el('img', { src, alt: '' }) : (String(name || '?').trim()[0] || '?').toUpperCase()); }
// ACC001: choose, crop to a square, preview, and upload a fresh drawing of the picture (the browser re-draws it, so camera and
// location details in the file are left behind; the server also removes them from JPEG files).
function photoCard(p) {
  const m = msg(); const file = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Choose a profile photo' });
  const canvas = el('canvas', { width: '512', height: '512', 'aria-label': 'Photo preview' }); const crop = el('div', { class: 'crop' });
  const zoom = el('input', { type: 'range', min: '100', max: '300', value: '100', 'aria-label': 'Zoom' }); const px = el('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Move left or right' }); const py = el('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Move up or down' });
  let img = null;
  const draw = () => { if (!img) return; const ctx = canvas.getContext('2d'); const s = Math.min(img.width, img.height) / (Number(zoom.value) / 100); const x = (img.width - s) * (Number(px.value) / 100); const y = (img.height - s) * (Number(py.value) / 100); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 512, 512); ctx.drawImage(img, x, y, s, s, 0, 0, 512, 512); };
  for (const r of [zoom, px, py]) r.addEventListener('input', draw);
  file.addEventListener('change', () => {
    const f = file.files && file.files[0]; m.textContent = ''; if (!f) return;
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { fail(m, 'Choose a PNG, JPG or WEBP picture.'); return; }
    if (f.size > 8 * 1024 * 1024) { fail(m, 'That picture is larger than 8 MB. Choose a smaller one.'); return; }
    const url = URL.createObjectURL(f); const im = new Image(); im.onload = () => { img = im; crop.classList.add('on'); draw(); URL.revokeObjectURL(url); setDirty(true); }; im.onerror = () => fail(m, 'That file could not be opened as a picture.'); im.src = url;
  });
  const save = el('button', { type: 'button', class: 'gold', onclick: async () => {
    if (!img) return; save.disabled = true; m.className = 'msg'; m.textContent = 'Saving the photo.';
    try { const dataUrl = canvas.toDataURL('image/jpeg', 0.86); await call({ action: 'savePhoto', dataUrl }); cacheAvatar(dataUrl); setDirty(false); ok(m, 'Photo saved.'); await reload(); }
    catch (e) { fail(m, say(e)); } finally { save.disabled = false; } } }, 'Save photo');
  const cancel = el('button', { type: 'button', onclick: () => { img = null; crop.classList.remove('on'); file.value = ''; setDirty(false); m.textContent = ''; } }, 'Cancel');
  const remove = p.hasPhoto ? el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!confirm('Remove your profile photo?')) return; try { await call({ action: 'savePhoto', remove: true }); cacheAvatar(''); ok(m, 'Photo removed.'); await reload(); } catch (e) { fail(m, say(e)); } } }, 'Remove photo') : null;
  crop.append(canvas, el('div', { style: 'flex:1;min-width:200px' }, el('label', {}, 'Zoom'), zoom, el('label', {}, 'Left and right'), px, el('label', {}, 'Up and down'), py, el('div', { class: 'row', style: 'margin-top:10px' }, save, cancel)));
  return el('div', { class: 'card' }, el('h3', {}, 'Profile photo'), el('div', { class: 'row' }, avatar(p.photo, p.displayName || p.fullName || p.email),
    el('div', {}, el('label', {}, 'Choose a picture (PNG, JPG or WEBP)'), file, el('p', { class: 'hint' }, 'Only you and the people your schools allow can see it. It is stored privately.'), remove)), crop, m);
}
function cacheAvatar(dataUrl) { try { if (!dataUrl) { localStorage.removeItem('aziz.avatar'); return; } const c = document.createElement('canvas'); c.width = c.height = 96; const im = new Image(); im.onload = () => { c.getContext('2d').drawImage(im, 0, 0, 96, 96); try { localStorage.setItem('aziz.avatar', c.toDataURL('image/jpeg', 0.8)); } catch { /* full */ } }; im.src = dataUrl; } catch { /* ignore */ } }

function field(label, input, hint) { return el('div', {}, el('label', {}, label), input, hint ? el('p', { class: 'hint' }, hint) : null); }
// ACC002, ACC003, ACC010 (editable professional line)
function namesCard(p) {
  const m = msg();
  const full = el('input', { value: p.fullName, maxlength: '80', autocomplete: 'name', readonly: p.nameLocked ? true : null, 'aria-describedby': 'full-hint' });
  const disp = el('input', { value: p.displayName, maxlength: '80', autocomplete: 'nickname', placeholder: initialsOf(p.fullName) || 'For example Munna' });
  const bio = el('input', { value: p.bio, maxlength: '160', placeholder: 'For example Senior Mathematics Teacher' });
  for (const i of [full, disp, bio]) i.addEventListener('input', () => setDirty(true));
  const save = el('button', { type: 'button', class: 'gold', onclick: async () => {
    save.disabled = true; m.className = 'msg'; m.textContent = 'Saving.';
    try { const d = { action: 'saveProfile', displayName: disp.value, bio: bio.value, baseRev: data.profile.rev }; if (!p.nameLocked) d.fullName = full.value; await call(d); setDirty(false); ok(m, 'Saved.'); await reload(); await auth.currentUser?.reload(); }
    catch (e) { fail(m, say(e)); } finally { save.disabled = false; } } }, 'Save');
  const cancel = el('button', { type: 'button', onclick: () => { full.value = p.fullName; disp.value = p.displayName; bio.value = p.bio; setDirty(false); m.textContent = ''; } }, 'Cancel');
  return el('div', { class: 'card' }, el('h3', {}, 'Name'), el('div', { class: 'grid' },
    field('Full name', full, p.nameLocked ? 'Your name is kept by your school. Ask the school office to correct it.' : 'Your legal or usual full name.'),
    field('Display name', disp, 'Shown in menus and greetings. Leave it empty to use your full name.'),
    field('Professional line (optional)', bio, 'A short line about your work. Your role at each school is shown separately below.')), el('div', { class: 'row' }, save, cancel), m);
}
const initialsOf = (n) => String(n || '').split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join('').slice(0, 3);

// ACC004, ACC005: email through Firebase's own verified flow. The UID, and so every membership, stays the same.
function emailCard(p) {
  const m = msg(); const user = auth.currentUser; const pwd = (p.providers || []).includes('password'); const google = (p.providers || []).includes('google.com');
  const verify = !p.emailVerified ? el('button', { type: 'button', onclick: async () => { verify.disabled = true; try { await sendEmailVerification(user, { url: location.origin + '/account#profile' }); ok(m, 'Verification email sent to ' + p.email + '. Open the link in it, then press "I have verified".'); } catch (e) { fail(m, e && e.code === 'auth/too-many-requests' ? 'Too many emails were sent. Wait a few minutes and try again.' : say(e)); } finally { verify.disabled = false; } } }, 'Send verification email') : null;
  const check = !p.emailVerified ? el('button', { type: 'button', onclick: async () => { try { await user.reload(); await user.getIdToken(true); if (auth.currentUser.emailVerified) { ok(m, 'Your email is verified.'); await reload(); } else fail(m, 'Not verified yet. Open the link in the email first. Links stop working after a while; send a new one if needed.'); } catch (e) { fail(m, say(e)); } } }, 'I have verified') : null;
  const neu = el('input', { type: 'email', maxlength: '120', autocomplete: 'email', placeholder: 'new@example.com', 'aria-label': 'New email address' });
  const pass = pwd ? el('input', { type: 'password', autocomplete: 'current-password', 'aria-label': 'Your current password' }) : null;
  const change = el('button', { type: 'button', onclick: async () => {
    const to = neu.value.trim().toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { fail(m, 'Type the full new email address.'); return; }
    if (to === String(p.email).toLowerCase()) { fail(m, 'That is already your email.'); return; }
    change.disabled = true; m.className = 'msg'; m.textContent = 'Checking it is you.';
    try {
      if (pwd) { if (!pass.value) { fail(m, 'Type your current password to confirm it is you.'); change.disabled = false; return; } await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pass.value)); }
      else if (google) await reauthenticateWithPopup(user, new GoogleAuthProvider());
      await verifyBeforeUpdateEmail(user, to, { url: location.origin + '/account#profile' });
      pass && (pass.value = ''); neu.value = '';
      ok(m, 'A confirmation link was sent to ' + to + '. Your email changes only after you open that link. Until then you keep signing in with ' + p.email + '.');
    } catch (e) { fail(m, e && (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') ? 'That password is not right.' : e && e.code === 'auth/requires-recent-login' ? 'Please sign out, sign in again, and repeat this.' : say(e)); }
    finally { change.disabled = false; } } }, 'Send confirmation link');
  return el('div', { class: 'card' }, el('h3', {}, 'Email address'), el('div', { class: 'row' }, el('b', {}, p.email || 'No email'), el('span', { class: 'chip ' + (p.emailVerified ? 'ok' : 'warn') }, p.emailVerified ? '✓ Verified' : 'Not verified')),
    el('div', { class: 'row', style: 'margin-top:8px' }, verify, check),
    el('h3', {}, 'Change email'), el('div', { class: 'grid' }, field('New email address', neu), pwd ? field('Your current password', pass, 'Needed to confirm it is you. It is checked by the sign-in system and never stored by AZIZ.') : el('p', { class: 'hint' }, google ? 'You will confirm with your Google account.' : 'You will confirm it is you.')),
    el('div', { class: 'row' }, change), el('p', { class: 'hint' }, 'Your account, schools and roles stay exactly the same after the change.'), m);
}
// ACC006, ACC007
function mobileCard(p) {
  const m = msg(); const mob = el('input', { type: 'tel', value: p.mobile, maxlength: '20', autocomplete: 'tel', placeholder: '98765 43210' });
  mob.addEventListener('input', () => setDirty(true));
  const save = el('button', { type: 'button', class: 'gold', onclick: async () => { save.disabled = true; try { await call({ action: 'saveProfile', mobile: mob.value, baseRev: data.profile.rev }); setDirty(false); ok(m, 'Saved.'); await reload(); } catch (e) { fail(m, say(e)); } finally { save.disabled = false; } } }, 'Save mobile');
  return el('div', { class: 'card' }, el('h3', {}, 'Mobile number'), el('div', { class: 'grid' }, field('Contact mobile', mob, 'A contact number only. It is not used to sign in. Indian numbers get +91 added.')),
    el('div', { class: 'row' }, save, el('span', { class: 'chip' }, 'Mobile verification: not available yet')), el('p', { class: 'hint' }, 'Checking a mobile number by SMS code needs a paid SMS service that AZIZ has not switched on.'), m);
}
// ACC008, ACC009: copy or share only the ID (never a password or the full profile)
function idCard(p) {
  const m = msg(); const ids = [...(p.personalId ? [{ auid: p.personalId, type: 'person' }] : []), ...(p.otherIds || [])];
  const label = { person: 'Personal AZIZ ID', teacher: 'Teacher ID', school: 'School ID', coaching: 'Coaching centre ID' };
  return el('div', { class: 'card' }, el('h3', {}, 'AZIZ ID'), ids.length ? el('div', { class: 'list' }, ...ids.map((x) => el('div', { class: 'li' }, el('div', {}, el('div', { class: 'hint', style: 'margin:0' }, label[x.type] || x.type), el('div', { class: 'id' }, x.auid)),
    el('div', { class: 'row' }, el('button', { type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(x.auid); ok(m, 'Copied ' + x.auid + '.'); } catch { fail(m, 'Could not copy. Select the ID and copy it.'); } } }, 'Copy'),
      navigator.share ? el('button', { type: 'button', onclick: () => navigator.share({ text: 'My AZIZ ' + (label[x.type] || 'ID') + ': ' + x.auid }).catch(() => {}) }, 'Share') : null)))) : el('p', { class: 'hint' }, 'Your ID is being made. Reload in a moment.'),
    el('p', { class: 'hint' }, 'An AZIZ ID is not a password. Sharing it gives nobody access to your account.'), m);
}
// ACC010: the role each workspace gave you (verified by that workspace), apart from your own professional line
function roleCard(p) {
  const ws = data.workspaces || [];
  return el('div', { class: 'card' }, el('h3', {}, 'Your roles'), ws.length ? el('div', { class: 'list' }, ...ws.map((w) => el('div', { class: 'li' }, el('div', {}, el('b', {}, w.roleName || ''), el('div', { class: 'hint', style: 'margin:0' }, w.name)), el('span', { class: 'chip ok' }, 'Set by ' + (w.kind === 'admin' ? 'AZIZ' : 'the workspace')))))
    : el('p', { class: 'hint' }, 'You are not part of a school, centre or tuition yet.'), p.bio ? el('p', { class: 'hint' }, 'Your professional line: ' + p.bio) : null);
}

// ---------- General (ACC013-ACC022) ----------
function prefSaver(m) {
  return async (patch) => {
    m.className = 'msg'; m.textContent = 'Saving.';
    try {
      const base = readPrefs().rev || 0; let r = await call({ action: 'savePrefs', prefs: patch, baseRev: base });
      if (!r.ok && r.conflict) { adopt(r.prefs); r = await call({ action: 'savePrefs', prefs: patch, baseRev: r.prefs.rev }); }
      if (r.ok) { adopt(r.prefs); data.prefs = r.prefs; ok(m, 'Saved to your account (version ' + r.prefs.rev + '). Your other signed-in browsers pick it up when you open them.'); if (patch.lang) { try { localStorage.setItem('aziz-lang', patch.lang); } catch { /* ignore */ } setTimeout(() => location.reload(), 600); } render(); setTimeout(() => { const n = document.querySelector('#main .msg.save-status'); if (n) ok(n, 'Saved (version ' + r.prefs.rev + ').'); }, 0); }
      else fail(m, 'Could not save. Try again.');
    } catch (e) { fail(m, say(e)); }
  };
}
function select(label, value, options, onChange, hint) {
  const s = el('select', {}, ...options.map(([v, l]) => el('option', { value: v, selected: String(v) === String(value) ? true : null }, l)));
  s.addEventListener('change', () => onChange(s.value)); return field(label, s, hint);
}
function general() {
  const p = data.prefs; const m = el('p', { class: 'msg save-status', role: 'status', 'aria-live': 'polite' }); const save = prefSaver(m);
  let zones = ['Asia/Kolkata']; try { zones = Intl.supportedValuesOf('timeZone'); } catch { /* old browser: India only */ }
  if (!zones.includes(p.timeZone)) zones.unshift(p.timeZone);
  const now = new Date();
  return [el('p', { class: 'lead' }, 'How AZIZ looks and opens for you. These change only your own screens, never a school or centre setting.'),
    el('div', { class: 'card' }, el('h3', {}, 'Language'), el('div', { class: 'opts', role: 'radiogroup', 'aria-label': 'Language' }, ...data.options.langs.map((l) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(p.lang === l), onclick: () => save({ lang: l }) }, LANG_NAME[l] || l))),
      el('p', { class: 'hint' }, 'Menus, buttons and common labels change. Anything without a translation stays in English.')),
    el('div', { class: 'card' }, el('h3', {}, 'Time and date'), el('div', { class: 'grid' },
      select('Time zone', p.timeZone, zones.map((z) => [z, z.replace(/_/g, ' ')]), (v) => save({ timeZone: v }), 'Times are shown in this zone. What was recorded is never changed.'),
      select('Date format', p.dateFormat, data.options.dateFormats.map((f) => [f, f + '  (' + formatDate(now, { ...p, dateFormat: f }) + ')']), (v) => save({ dateFormat: v })),
      select('Clock', p.clock, [['12', '12-hour (' + formatTime(new Date('2026-01-01T12:30:00Z'), { ...p, clock: '12', timeZone: 'UTC' }) + ')'], ['24', '24-hour (' + formatTime(new Date('2026-01-01T12:30:00Z'), { ...p, clock: '24', timeZone: 'UTC' }) + ')']], (v) => save({ clock: v })),
      select('Region (numbers and dates)', p.region, data.options.regions.map((r) => [r, r + ' · ' + new Intl.NumberFormat(r).format(1234567.5)]), (v) => save({ region: v }), 'Changes how numbers look only. Fees and bills stay in rupees.')),
      el('p', { class: 'hint' }, 'Right now: ' + formatDate(now) + ' · ' + formatTime(now) + ' (' + p.timeZone.replace(/_/g, ' ') + ')')),
    el('div', { class: 'card' }, el('h3', {}, 'Where AZIZ opens'), el('div', { class: 'grid' },
      select('Default workspace', p.defaultWorkspace, [['', 'The usual one'], ...(data.workspaces || []).filter((w) => w.kind === 'school' || w.kind === 'family').map((w) => [w.key, w.name + ' · ' + (w.roleName || '')])], (v) => save({ defaultWorkspace: v }), 'Opens first when you go to the school app. Only places you belong to are listed.'),
      select('Default landing page', p.landing, [...LANDING, ...((p.landing && !LANDING.some((x) => x[0] === p.landing)) ? [[p.landing, p.landing]] : [])], (v) => save({ landing: v }), 'The module that opens after sign-in. If it is not open to you, the module list shows instead.'))),
    el('div', { class: 'card' }, el('h3', {}, 'Saved across your devices'), el('p', {}, 'Your preferences are saved to your account (version ' + (p.rev || 0) + ').'), el('p', { class: 'hint' }, 'Another browser where you are signed in takes the newest version when it opens or comes back into focus. If two windows save at once, the newer save is kept and the other window is told.')), m];
}

// ---------- Personalization (ACC023-ACC032) ----------
function personalization() {
  const p = data.prefs; const m = el('p', { class: 'msg save-status', role: 'status', 'aria-live': 'polite' }); const save = prefSaver(m);
  const opt = (label, list, value, key) => el('div', {}, el('label', {}, label), el('div', { class: 'opts', role: 'radiogroup', 'aria-label': label }, ...list.map(([v, l]) => el('button', { type: 'button', role: 'radio', 'aria-checked': String(String(value) === String(v)), onclick: () => save({ [key]: v }) }, l))));
  const favs = p.favourites || {}; const favList = Object.entries(favs).flatMap(([dash, ids]) => ids.map((id) => [dash, id]));
  return [el('p', { class: 'lead' }, 'Make AZIZ comfortable to use. These apply on every page you open with this account.'),
    el('div', { class: 'card' }, el('h3', {}, 'Theme'), el('div', { class: 'themes', role: 'radiogroup', 'aria-label': 'Theme' }, ...data.options.themes.map((t) => el('button', { type: 'button', role: 'radio', class: 'theme', 'aria-checked': String(p.theme === t), onclick: () => save({ theme: t }) },
      el('span', { class: 'sw', 'aria-hidden': 'true' }, ...SWATCH[t].map((c) => el('i', { style: 'background:' + c }))), el('b', {}, THEME_NAME[t][0]), el('span', { class: 'hint', style: 'margin:0' }, THEME_NAME[t][1])))),
      el('p', { class: 'hint' }, 'Gold stays the AZIZ colour in every theme. Paid, due and other status colours always come with words.')),
    el('div', { class: 'card' }, el('h3', {}, 'Reading and layout'), el('div', { class: 'grid' },
      opt('Text size', [[90, 'Small'], [100, 'Normal'], [112, 'Large'], [125, 'Larger']], p.fontScale, 'fontScale'),
      opt('Dashboard spacing', [['comfortable', 'Comfortable'], ['compact', 'Compact']], p.density, 'density'),
      opt('Animation', [['system', 'Follow my device'], ['reduce', 'Reduce'], ['full', 'Full']], p.motion, 'motion')),
      el('p', { class: 'hint' }, 'Compact spacing never makes buttons smaller than a finger can tap.')),
    el('div', { class: 'card' }, el('h3', {}, 'Favourite modules'), favList.length ? el('div', { class: 'list' }, ...favList.map(([dash, id]) => el('div', { class: 'li' }, el('span', {}, '★ ' + id.replace(/-/g, ' ')), el('button', { type: 'button', onclick: () => save({ favourites: { ...favs, [dash]: (favs[dash] || []).filter((x) => x !== id) } }) }, 'Remove')))) : el('p', { class: 'hint' }, 'No favourites yet.'),
      el('p', { class: 'hint' }, 'To add one, open a module and press "☆ Add to favourites" next to its name. Favourites show first on the module screen. A module that is no longer open to you is taken off the list by itself.')), m];
}

// ---------- Sections built in later marks ----------
function later(id) {
  const box = [el('div', { class: 'card' }, ...(['privacy', 'help'].includes(id) ? [] : [el('p', {}, 'This part of your account is coming soon.'), el('p', { class: 'hint' }, 'Until then, here is what already works:')]))];
  const links = { devices: [el('button', { type: 'button', onclick: () => openDevices() }, 'Open devices and sessions')],
    workspaces: [(data.workspaces || []).length ? el('div', { class: 'list' }, ...data.workspaces.map((w) => el('div', { class: 'li' }, el('div', {}, el('b', {}, w.name), el('div', { class: 'hint', style: 'margin:0' }, w.roleName || '')), el('a', { href: w.url }, 'Open')))) : el('p', { class: 'hint' }, 'No workspaces yet.')],
    privacy: [el('div', { class: 'list' }, ...[['/privacy-policy', 'Privacy Policy'], ['/terms', 'Terms and Conditions'], ['/refund-policy', 'Refund and Cancellation Policy'], ['/delivery-policy', 'Digital Service Delivery Policy']].map(([h, l]) => el('a', { class: 'li', href: h }, l)))],
    help: [el('p', {}, 'Email ', el('a', { href: 'mailto:support@azizschoolmanagementsystem.com' }, 'support@azizschoolmanagementsystem.com'), ' or call ', el('a', { href: 'tel:+919242298694' }, '+91 92422 98694'), '.')],
    subscription: [el('p', { class: 'hint' }, 'A school owner sees the plan in the Account menu of the school app ("Upgrade plan"). Tuition and coaching plans are in their own Settings.')],
    billing: [el('p', { class: 'hint' }, 'School owners: Plan and billing in the school app shows invoices and payments.')] };
  box[0].append(...(links[id] || [el('p', { class: 'hint' }, 'Nothing here yet.')]));
  return box;
}


// ---------- Mark 02: shared helpers ----------
const when = (ms) => (ms ? formatDate(ms) + ' · ' + formatTime(ms) : '');
const EVENT = { 'session-start': 'Signed in', 'passkey-login': 'Signed in with a passkey', 'email-code-login': 'Signed in with an email code', 'login-failed': 'Wrong sign-in attempt', 'passkey-added': 'Passkey added', 'passkey-removed': 'Passkey removed',
  'device-revoked': 'A device was signed out', 'signed-out-everywhere': 'Signed out everywhere', 'password-changed': 'Password changed', 'mfa-added': 'Authenticator app turned on', 'mfa-removed': 'Authenticator app turned off',
  'provider-linked': 'Google account linked', 'provider-unlinked': 'Google account unlinked', 'recovery-email-set': 'Recovery email confirmed', 'recovery-email-removed': 'Recovery email removed', 'account-recovery': 'Account secured (all devices signed out)',
  'new-device-alert': 'New device notice sent', 'profile-save': 'Profile changed', 'photo-save': 'Photo changed', 'photo-remove': 'Photo removed', 'workspace-left': 'Left a workspace', 'invite-declined': 'Declined an invitation' };
function askSecret(text, type) {
  return new Promise((resolve) => {
    const input = el('input', { type: type || 'password', autocomplete: type === 'password' || !type ? 'current-password' : 'one-time-code', 'aria-label': text });
    const box = el('dialog', { style: 'max-width:420px;width:92vw;border-radius:14px;padding:18px;background:var(--card);color:var(--ink);border:1px solid var(--line)' });
    const back = document.activeElement; const done = (v) => { box.close(); box.remove(); if (back && back.focus) back.focus(); resolve(v); };
    box.append(el('p', {}, text), input, el('div', { class: 'row', style: 'margin-top:10px' }, el('button', { type: 'button', class: 'gold', onclick: () => done(input.value) }, 'Confirm'), el('button', { type: 'button', onclick: () => done('') }, 'Cancel')));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); }); box.addEventListener('cancel', () => done(''));
    document.body.append(box); box.showModal(); input.focus();
  });
}
// ACC046: confirm it is you (password, Google, then the authenticator code if the account has one) before a sensitive change.
async function confirmIt() {
  const user = auth.currentUser; const ids = (user.providerData || []).map((p) => p.providerId);
  const step = async (fn) => { try { await fn(); } catch (e) { if (e && e.code === 'auth/multi-factor-auth-required') { const m = await import('./mfa-step.mjs?v=mf-2'); if (!(await m.finishSecondStep(auth, e))) throw new Error('Not confirmed. Nothing was changed.'); } else throw e; } };
  if (ids.includes('password')) { const pw = await askSecret('For your safety, type your current password.'); if (!pw) throw new Error('Not confirmed. Nothing was changed.'); await step(() => reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw))); }
  else if (ids.includes('google.com')) await step(() => reauthenticateWithPopup(user, new GoogleAuthProvider()));
  else throw new Error('Sign out and sign in again, then try once more.');
}
const authSay = (e) => (e && (e.code === 'auth/wrong-password' || e.code === 'auth/invalid-credential') ? 'That password is not right.' : e && e.code === 'auth/too-many-requests' ? 'Too many tries. Wait a few minutes.' : e && e.code === 'auth/requires-recent-login' ? 'Please confirm it is you and try again.' : say(e));

async function securityView(which) {
  const s = await sec({ action: 'security' });
  return which === 'devices' ? devicesBody(s) : securityBody(s);
}

// ---------- Security (ACC033-ACC047) ----------
function securityBody(s) {
  const user = auth.currentUser; const pwd = s.providers.includes('password'); const out = [el('p', { class: 'lead' }, 'Protect your account. Every change here needs you to confirm it is you first.')];
  // ACC045
  const done = s.checklist.filter((c) => c.done).length;
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Your security checklist · ' + done + ' of ' + s.checklist.length), el('ul', { class: 'checks' }, ...s.checklist.map((c) => el('li', { class: c.done ? 'done' : '' }, (c.done ? '✓ ' : '○ ') + c.label))),
    el('p', { class: 'hint' }, 'This list shows what is switched on. It is not a score and cannot promise an account is safe.')));
  // ACC033-ACC035
  if (pwd) {
    const m = msg(); const cur = el('input', { type: 'password', autocomplete: 'current-password' }); const neu = el('input', { type: 'password', autocomplete: 'new-password', 'aria-describedby': 'pw-rules' }); const again = el('input', { type: 'password', autocomplete: 'new-password' });
    const rules = el('ul', { class: 'checks', id: 'pw-rules', 'aria-live': 'polite' });
    const check = async () => { if (!neu.value) { rules.replaceChildren(); return null; } let v; try { v = await validatePassword(auth, neu.value); } catch { v = null; }
      const items = v ? [['At least ' + ((v.passwordPolicy && v.passwordPolicy.customStrengthOptions && v.passwordPolicy.customStrengthOptions.minPasswordLength) || 6) + ' characters', v.meetsMinPasswordLength !== false], ...(v.containsLowercaseLetter !== undefined ? [['A small letter', v.containsLowercaseLetter]] : []), ...(v.containsUppercaseLetter !== undefined ? [['A capital letter', v.containsUppercaseLetter]] : []), ...(v.containsNumericCharacter !== undefined ? [['A number', v.containsNumericCharacter]] : []), ...(v.containsNonAlphanumericCharacter !== undefined ? [['A symbol', v.containsNonAlphanumericCharacter]] : [])] : [['At least 6 characters', neu.value.length >= 6]];
      rules.replaceChildren(...items.map(([l, ok]) => el('li', { class: ok ? 'done' : '' }, (ok ? '✓ ' : '○ ') + l))); return v ? v.isValid : neu.value.length >= 6; };
    neu.addEventListener('input', check);
    const go = el('button', { type: 'button', class: 'gold', onclick: async () => {
      if (neu.value !== again.value) { fail(m, 'The two new passwords are not the same.'); return; } if (!(await check())) { fail(m, 'The new password does not meet the rules above.'); return; }
      go.disabled = true; m.className = 'msg'; m.textContent = 'Changing your password.';
      try { const step = async (fn) => { try { await fn(); } catch (e) { if (e && e.code === 'auth/multi-factor-auth-required') { const x = await import('./mfa-step.mjs?v=mf-2'); if (!(await x.finishSecondStep(auth, e))) throw new Error('Not confirmed. Nothing was changed.'); } else throw e; } };
        await step(() => reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, cur.value))); await updatePassword(auth.currentUser, neu.value);
        cur.value = neu.value = again.value = ''; rules.replaceChildren(); await sec({ action: 'confirmChange', kind: 'password-changed' }).catch(() => null); ok(m, 'Password changed. Your other devices will ask you to sign in again.'); }
      catch (e) { fail(m, authSay(e)); } finally { go.disabled = false; } } }, 'Change password');
    const reset = el('button', { type: 'button', onclick: async () => { try { await sendPasswordResetEmail(auth, user.email); } catch { /* the same answer either way */ } ok(m, 'If this email has a password, a reset link is on its way. Links stop working after a while.'); } }, 'Email me a reset link instead');
    out.push(el('div', { class: 'card' }, el('h3', {}, 'Password'), el('div', { class: 'grid' }, field('Current password', cur), field('New password', neu), field('New password again', again)), rules,
      el('p', { class: 'hint' }, 'The rules come from the sign-in system itself. AZIZ never sees or stores your password.'), el('div', { class: 'row' }, go, reset), m));
  } else out.push(el('div', { class: 'card' }, el('h3', {}, 'Password'), el('p', {}, 'You sign in with ' + (s.providers.includes('google.com') ? 'Google' : 'a passkey or email code') + ', so this account has no AZIZ password to change.')));
  out.push(mfaCard(s), passkeyCard(s), googleCard(s), recoveryCard(s));
  // ACC041
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Recovery codes'), el('span', { class: 'chip' }, 'Not available'), el('p', { class: 'hint' }, 'The sign-in system AZIZ uses (Firebase) has no recovery codes for authenticator apps. If you lose your phone, sign in with a passkey, or use your confirmed recovery email to reach AZIZ support, who will check it is you before removing the app. AZIZ never hands out a way round the second step.')));
  // ACC042, ACC043
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Recent sign-ins'), s.signIns.length ? el('div', { class: 'list' }, ...s.signIns.map((e) => el('div', { class: 'li' }, el('div', {}, el('b', {}, EVENT[e.kind] || e.kind), el('div', { class: 'hint', style: 'margin:0' }, [e.device, e.ip ? 'network ' + e.ip : ''].filter(Boolean).join(' · '))), el('span', { class: 'hint', style: 'margin:0' }, when(e.at)))))
    : el('p', { class: 'hint' }, 'No sign-ins recorded yet. Older sign-ins from before this record began are not shown.'),
    el('p', { class: 'hint' }, 'When a device this account has never used signs in, AZIZ emails you (at most once in 6 hours). A new browser or cleared cookies also count as new, so a notice is not proof of misuse.')));
  // ACC044
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Security activity'), s.activity.length ? el('div', { class: 'list' }, ...s.activity.map((e) => el('div', { class: 'li' }, el('span', {}, EVENT[e.kind] || e.kind), el('span', { class: 'hint', style: 'margin:0' }, when(e.at))))) : el('p', { class: 'hint' }, 'Nothing yet.')));
  // ACC047
  const rm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Think someone else used your account?'), el('ol', {}, el('li', {}, pwd ? 'Change your password above.' : 'Check your Google account is safe.'), el('li', {}, 'Press the button: every device, this one too, is signed out.'), el('li', {}, 'Sign in again and check the places listed below.')),
    el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!confirm('Sign out every device now, including this one?')) return; try { const r = await secSensitive({ action: 'recover' }); rm.className = 'msg ok'; rm.replaceChildren(document.createTextNode(r.devices + ' device(s) signed out. Check these places for changes you did not make: '), ...r.review.map((w) => el('div', {}, '• ' + w.name + ' (' + w.roleName + ')')), el('div', {}, 'You will now be signed out.')); setTimeout(async () => { await signOut(auth); location.href = '/app'; }, 6000); } catch (e) { fail(rm, say(e)); } } }, 'Secure my account now'),
    el('p', { class: 'hint' }, 'Nobody at AZIZ can see or reset your password for you. If you cannot sign in at all, write to support@azizschoolmanagementsystem.com from your sign-in or recovery email.'), rm));
  return out;
}
// ACC036, ACC037
function mfaCard(s) {
  const m = msg(); const box = el('div', {});
  const start = el('button', { type: 'button', class: 'gold', onclick: async () => {
    m.textContent = ''; let secret;
    try { await confirmIt(); secret = await TotpMultiFactorGenerator.generateSecret(await multiFactor(auth.currentUser).getSession()); }
    catch (e) { fail(m, e && e.code === 'auth/operation-not-allowed' ? 'Authenticator apps are not switched on for AZIZ yet.' : authSay(e)); return; }
    const canvas = el('canvas', { 'aria-label': 'QR code to scan with your authenticator app' }); try { const { drawQr } = await import('./qr.mjs?v=batch-64'); drawQr(canvas, secret.generateQrCodeUrl(auth.currentUser.email || 'AZIZ account', 'AZIZ'), 200); } catch { /* the key below still works */ }
    const code = el('input', { inputmode: 'numeric', maxlength: '6', autocomplete: 'one-time-code', 'aria-label': '6-digit code from the app' });
    box.replaceChildren(el('p', {}, 'Scan this with Google Authenticator, Microsoft Authenticator or a similar app. Or type the key by hand.'), canvas, el('p', { class: 'hint', style: 'word-break:break-all' }, 'Key: ' + secret.secretKey),
      field('Then type the 6-digit code the app shows', code), el('button', { type: 'button', class: 'gold', onclick: async () => {
        try { await multiFactor(auth.currentUser).enroll(TotpMultiFactorGenerator.assertionForEnrollment(secret, code.value.trim()), 'Authenticator app'); await sec({ action: 'confirmChange', kind: 'mfa-added' }).catch(() => null); ok(m, 'Two-step sign-in is on. Sign-in now asks for the app code.'); setTimeout(render, 1200); }
        catch { fail(m, 'That code did not work. Wait for a new code and try again.'); } } }, 'Confirm and turn on'));
  } }, 'Turn on two-step sign-in');
  const rows = s.factors.map((f) => el('div', { class: 'li' }, el('div', {}, el('b', {}, f.name), el('div', { class: 'hint', style: 'margin:0' }, f.enrolledAt ? 'Added ' + formatDate(f.enrolledAt) : '')),
    el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!confirm('Turn off two-step sign-in? Your account will be less safe.')) return; try { await confirmIt(); await multiFactor(auth.currentUser).unenroll(f.uid); await sec({ action: 'confirmChange', kind: 'mfa-removed' }).catch(() => null); ok(m, 'Turned off.'); setTimeout(render, 800); } catch (e) { fail(m, authSay(e)); } } }, 'Turn off')));
  return el('div', { class: 'card' }, el('h3', {}, 'Two-step sign-in (authenticator app)'), el('span', { class: 'chip ' + (s.factors.length ? 'ok' : 'warn') }, s.factors.length ? '✓ On' : 'Off'),
    el('p', { class: 'hint' }, 'After your password, sign-in asks for a 6-digit code from an app on your phone. The secret key stays in the app; AZIZ cannot see it again after setup.'),
    s.factors.length ? el('div', { class: 'list' }, ...rows) : el('div', { class: 'row' }, start), box, m);
}
// ACC038
function passkeyCard(s) {
  const m = msg();
  return el('div', { class: 'card' }, el('h3', {}, 'Passkeys'), el('p', { class: 'hint' }, 'Sign in with your fingerprint, face or screen lock on a device you own, instead of a password.'),
    s.passkeys.length ? el('div', { class: 'list' }, ...s.passkeys.map((k) => el('div', { class: 'li' }, el('div', {}, el('b', {}, k.label), el('div', { class: 'hint', style: 'margin:0' }, k.createdAt ? 'Added ' + formatDate(k.createdAt) : '')),
      el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!confirm('Remove this passkey?')) return; try { await reauthCallable(fns, 'authPasskeyRemove')({ id: k.id }); ok(m, 'Removed.'); setTimeout(render, 600); } catch (e) { fail(m, say(e)); } } }, 'Remove')))) : el('p', {}, 'No passkeys yet.'),
    el('button', { type: 'button', onclick: async () => { try { const x = await import('./passwordless-ui.mjs?v=pk-1'); await x.openPasskeys(app, auth); render(); } catch (e) { fail(m, say(e)); } } }, 'Add or manage passkeys'), m);
}
// ACC039: linking keeps one account (one UID); a Google account already used by another AZIZ account is refused, never merged.
function googleCard(s) {
  const m = msg(); const linked = s.providers.includes('google.com'); const canUnlink = linked && s.providers.length > 1;
  return el('div', { class: 'card' }, el('h3', {}, 'Google account'), el('span', { class: 'chip ' + (linked ? 'ok' : '') }, linked ? '✓ Linked' : 'Not linked'),
    el('p', { class: 'hint' }, linked ? 'You can sign in with Google as well.' : 'Link Google to sign in with it as well. Your account, schools and roles stay the same.'),
    !linked ? el('button', { type: 'button', onclick: async () => { try { await confirmIt(); await linkWithPopup(auth.currentUser, new GoogleAuthProvider()); await sec({ action: 'confirmChange', kind: 'provider-linked' }).catch(() => null); ok(m, 'Google linked.'); setTimeout(render, 800); }
      catch (e) { fail(m, e && (e.code === 'auth/credential-already-in-use' || e.code === 'auth/email-already-in-use') ? 'That Google account already belongs to another AZIZ account. Nothing was merged or changed.' : e && e.code === 'auth/popup-closed-by-user' ? 'The Google window was closed.' : authSay(e)); } } }, 'Link Google')
      : canUnlink ? el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!confirm('Unlink Google? You will sign in with your password.')) return; try { await confirmIt(); await unlink(auth.currentUser, 'google.com'); await sec({ action: 'confirmChange', kind: 'provider-unlinked' }).catch(() => null); ok(m, 'Unlinked.'); setTimeout(render, 800); } catch (e) { fail(m, authSay(e)); } } }, 'Unlink Google')
        : el('p', { class: 'hint' }, 'Google is your only way to sign in, so it cannot be unlinked.'), m);
}
// ACC040
function recoveryCard(s) {
  const m = msg(); const email = el('input', { type: 'email', maxlength: '120', placeholder: 'another@example.com', 'aria-label': 'Recovery email' }); const code = el('input', { inputmode: 'numeric', maxlength: '6', 'aria-label': '6-digit code' });
  const send = el('button', { type: 'button', onclick: async () => { send.disabled = true; try { const r = await secSensitive({ action: 'recoverySend', email: email.value }); ok(m, 'A 6-digit code was sent to ' + r.email + '. Type it below.'); codeRow.hidden = false; } catch (e) { fail(m, say(e)); } finally { send.disabled = false; } } }, 'Send code');
  const codeRow = el('div', { class: 'row', hidden: s.pendingRecovery ? null : true }, code, el('button', { type: 'button', class: 'gold', onclick: async () => { try { await sec({ action: 'recoveryVerify', code: code.value }); ok(m, 'Recovery email confirmed.'); setTimeout(render, 800); } catch (e) { fail(m, say(e)); } } }, 'Confirm'));
  return el('div', { class: 'card' }, el('h3', {}, 'Recovery email'), s.recoveryEmail ? el('div', { class: 'row' }, el('b', {}, s.recoveryEmail), el('span', { class: 'chip ok' }, '✓ Confirmed'),
    el('button', { type: 'button', class: 'ruby', onclick: async () => { try { await secSensitive({ action: 'recoveryRemove' }); ok(m, 'Removed.'); setTimeout(render, 600); } catch (e) { fail(m, say(e)); } } }, 'Remove')) : null,
    el('p', { class: 'hint' }, 'A second address AZIZ support can use to check it is really you if you lose access. It is not a way to sign in and never skips two-step sign-in.'),
    el('div', { class: 'row' }, email, send), codeRow, s.pendingRecovery ? el('p', { class: 'hint' }, 'Waiting for the code sent to ' + s.pendingRecovery + '.') : null, m);
}

// ---------- Devices and sessions (ACC048-ACC055) ----------
function devicesBody(s) {
  let mine = ''; try { mine = localStorage.getItem('aziz.deviceId') || ''; } catch { /* storage off */ }
  const m = msg();
  const rows = s.devices.map((d) => el('div', { class: 'li' }, el('div', {}, el('b', {}, d.label + (d.deviceId === mine ? ' · this device' : '')), el('div', { class: 'hint', style: 'margin:0' }, 'Last active ' + when(d.last) + ' (' + (data.prefs.timeZone || 'Asia/Kolkata').replace(/_/g, ' ') + ') · first seen ' + formatDate(d.first))),
    d.revoked ? el('span', { class: 'chip off' }, 'Signed out') : d.deviceId === mine ? el('span', { class: 'chip ok' }, 'You are here') : el('button', { type: 'button', onclick: async () => { try { await plain('authSessionRevoke')({ deviceId: d.deviceId }); ok(m, 'That device will be signed out the next time it opens AZIZ.'); setTimeout(render, 800); } catch (e) { fail(m, say(e)); } } }, 'Sign out this device')));
  return [el('p', { class: 'lead' }, 'Browsers and phones where your account is signed in.'),
    el('div', { class: 'card' }, el('h3', {}, 'Your devices · ' + s.liveDevices + ' signed in'), rows.length ? el('div', { class: 'list' }, ...rows) : el('p', { class: 'hint' }, 'No devices recorded yet.'),
      el('p', { class: 'hint' }, 'Device names come from the browser, so they are a best guess. "This device" is matched by a private number kept in this browser, not by its name.'), m),
    el('div', { class: 'card' }, el('h3', {}, 'Sign out everywhere'), el('p', {}, 'Signs out every device, this one too. Use it if a device is lost or you think someone else used your account.'),
      el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!confirm('Sign out every device, including this one?')) return; try { await plain('authSignOutEverywhere')({}); await signOut(auth); location.href = '/app'; } catch (e) { fail(m, say(e)); } } }, 'Sign out everywhere'),
      el('p', { class: 'hint' }, 'How it works: "Sign out everywhere" ends every sign-in at once in the sign-in system. Signing out one device asks that browser to sign itself out the next time it opens AZIZ; a browser that never opens AZIZ again stays listed until then.')),
    el('div', { class: 'card' }, el('h3', {}, 'Staying signed in'), el('p', {}, 'Your school or centre owner decided that nobody is signed out automatically. You stay signed in until you press Sign out or use the buttons above.'),
      el('p', { class: 'hint' }, 'Trusted devices (skipping two-step sign-in on a known device) are not offered: the sign-in system AZIZ uses has no safe way to do it.'))];
}

// ---------- Workspaces and roles (ACC056-ACC067) ----------
async function workspacesView() {
  const w = await sec({ action: 'workspaces' }); const m = msg(); const out = [el('p', { class: 'lead' }, 'Every school, centre and tuition you belong to, read from AZIZ records. Opening one loads it fresh, so nothing from another place is carried over.')];
  const KIND = { school: 'School', family: 'School (student or parent)', tuition: 'Tuition', coaching: 'Coaching centre', admin: 'AZIZ Super Admin' };
  // Batch 21l: how many teaching places are used (1 school and up to 3 coaching centres at a time).
  if (w.places) { const u = w.places.usage, l = w.places.limits; const full = u.schoolTeaching >= l.schoolTeaching || u.coaching >= l.coaching;
    out.push(el('div', { class: 'card' }, el('h3', {}, 'Your teaching places'), el('p', {}, 'School: ' + u.schoolTeaching + ' of ' + l.schoolTeaching + '  ·  Coaching centres: ' + u.coaching + ' of ' + l.coaching),
      el('p', { class: 'hint' }, full ? 'A place is full. To join another school or coaching centre, press Resign on one below. When they accept and your last day has passed, the place is free.' : 'You can teach at 1 school and up to 3 coaching centres at the same time. To leave one, press Resign on it below.'))); }
  // Academic Scheduling ATS067: the teacher decides whether their places may see the TIMES they teach elsewhere (never where or what).
  if (w.hasTeacherProfile) { const bm = msg(); const box = el('input', { type: 'checkbox', id: 'busy-share', checked: w.shareBusyFree ? true : null, onchange: async (e) => { try { await sec({ action: 'busyShare', on: e.target.checked }); ok(bm, e.target.checked ? 'On. Your places see only the times you are busy elsewhere.' : 'Off.'); } catch (er) { e.target.checked = !e.target.checked; fail(bm, say(er)); } } });
    out.push(el('div', { class: 'card' }, el('h3', {}, 'Timetables at your places'), el('label', { for: 'busy-share', style: 'display:flex;gap:8px;align-items:center;color:var(--ink)' }, box, 'Let my schools and coaching centres see when I am already teaching somewhere else'),
      el('p', { class: 'hint' }, 'They see only the times (for example Monday 09:00–09:45 busy), from published timetables. They never see the other place\'s name, class or subject. This stops them planning you at two places at once.'), bm)); }
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Your workspaces · ' + w.workspaces.length), w.workspaces.length ? el('div', { class: 'list' }, ...w.workspaces.map((x) => el('div', { class: 'li' },
    el('div', {}, el('b', {}, x.name), el('div', { class: 'hint', style: 'margin:0' }, KIND[x.kind] || x.kind), el('div', { class: 'row', style: 'margin-top:4px' }, ...x.roles.map((r) => el('span', { class: 'chip ok' }, r)))),
    el('div', { class: 'row' }, el('a', { href: x.url, class: 'chip' }, 'Open'), x.canLeave ? el('button', { type: 'button', class: 'ruby', onclick: () => leaveFlow(x, m) }, 'Leave') : null, ...resignBits(x, m))))) : el('p', { class: 'hint' }, 'You are not part of any workspace yet.'),
    el('p', { class: 'hint' }, 'Your role in each place is set by that place and checked by the server on every action. Where you hold more than one role, the place shows all of them; you work with the permissions they give.'), m));
  // ACC062-ACC064
  const pm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Invitations waiting for you · ' + w.pending.length), w.pending.length ? el('div', { class: 'list' }, ...w.pending.map((i) => el('div', { class: 'li' },
    el('div', {}, el('b', {}, i.place), el('div', { class: 'hint', style: 'margin:0' }, 'Role: ' + i.role + (i.expiresAtMs ? ' · reply by ' + formatDate(i.expiresAtMs) : '') + (i.expired ? ' · expired' : ''))),
    el('div', { class: 'row' }, i.kind === 'school' ? el('a', { href: i.url, class: 'chip ok' }, 'Open to accept') : i.expired ? null : el('button', { type: 'button', class: 'gold', onclick: () => acceptTeacher(i, pm) }, 'View and accept'),
      i.expired ? null : el('button', { type: 'button', onclick: async () => { if (!confirm('Decline the invitation from ' + i.place + '?')) return; try { if (i.kind === 'school') await sec({ action: 'declineSchoolInvite', inviteId: i.id }); else await plain('teacherInviteRespond')({ inviteId: i.id, decision: 'decline' }); ok(pm, 'Declined.'); setTimeout(render, 700); } catch (e) { fail(pm, say(e)); } } }, 'Decline'))))) : el('p', { class: 'hint' }, 'No invitations right now.'), pm));
  // ACC066
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Membership history'), w.history.length ? el('div', { class: 'list' }, ...w.history.map((h) => el('div', { class: 'li' }, el('span', {}, h.what), el('span', { class: 'hint', style: 'margin:0' }, h.at ? formatDate(h.at) : '')))) : el('p', { class: 'hint' }, 'Nothing recorded yet. Places you joined before this history began show above but not here.')));
  return out;
}
async function acceptTeacher(i, m) {
  let d; try { d = await plain('teacherInviteGet')({ inviteId: i.id }); } catch (e) { fail(m, say(e)); return; }
  const tick = el('input', { type: 'checkbox', id: 'acc-terms' }); const box = el('dialog', { style: 'max-width:560px;width:94vw;border-radius:14px;padding:18px;background:var(--card);color:var(--ink);border:1px solid var(--line)' });
  const close = () => { box.close(); box.remove(); };
  // Batch 21n: Accept just accepts. If this account has no teacher profile yet, the server makes a basic one from the account.
  const dm = msg();
  const accept = async () => {
    if (!tick.checked) { tick.focus(); return; }
    try { const r = await plain('teacherInviteRespond')({ inviteId: i.id, decision: 'accept', confirmed: true }); close(); ok(m, r.status === 'expired' ? 'This invitation had expired.' : 'Accepted. The place now shows in your workspaces.'); setTimeout(render, 900); }
    catch (e) { fail(dm, say(e)); }
  };
  box.append(el('h3', {}, 'Invitation from ' + (d.scopeName || i.place)), el('p', {}, 'Role: ' + d.role + ' · ' + (d.employmentType || '')), d.subjects && d.subjects.length ? el('p', {}, 'Subjects: ' + d.subjects.join(', ')) : null, d.terms ? el('p', { style: 'white-space:pre-wrap' }, d.terms) : null,
    el('label', { for: 'acc-terms', style: 'display:flex;gap:8px;align-items:center;color:var(--ink)' }, tick, 'I have read these terms and I accept them'),
    el('div', { class: 'row', style: 'margin-top:10px' }, el('button', { type: 'button', class: 'gold', onclick: accept }, 'Accept'), el('button', { type: 'button', onclick: close }, 'Close')), dm);
  document.body.append(box); box.showModal();
}
// Batch 21l: a teaching place is left by resigning. The school or centre accepts it; you work until your last day, then the place is free.
function resignBits(x, m) {
  const t = x.teach; if (!t) return [];
  if (t.state === 'notice') return [el('span', { class: 'chip' }, 'Leaving on ' + formatDate(t.noticeEndsMs - 1))];
  if (t.pending) return [el('span', { class: 'hint', style: 'margin:0' }, 'Resignation sent · last day ' + t.pending.lastDay + ' · waiting for their answer'),
    el('button', { type: 'button', onclick: async () => { try { await plain('teacherSeparationWithdraw')({ id: t.pending.id }); ok(m, 'Resignation withdrawn.'); setTimeout(render, 700); } catch (e) { fail(m, say(e)); } } }, 'Withdraw resignation')];
  if (t.state !== 'active') return [];
  return [el('button', { type: 'button', class: 'ruby', onclick: () => resignFlow(x, m) }, 'Resign')];
}
function resignFlow(x, m) {
  const day = el('input', { type: 'date', id: 'rs-day' }); const note = el('textarea', { rows: '3', maxlength: '500', id: 'rs-note', placeholder: 'For example: moving to another town' });
  const box = el('dialog', { style: 'max-width:540px;width:94vw;border-radius:14px;padding:18px;background:var(--card);color:var(--ink);border:1px solid var(--line)' }); const dm = msg();
  const close = () => { box.close(); box.remove(); };
  box.append(el('h3', {}, 'Resign from ' + x.name + '?'), el('p', {}, 'Your resignation goes to ' + x.name + '. When they accept it, you keep working until your last day. After that the place is free and you can join another school or coaching centre. Everything you did there stays with them.'),
    el('label', { for: 'rs-day' }, 'Last working day (within 90 days; leave empty for 30 days from today)'), day, el('label', { for: 'rs-note', style: 'margin-top:8px;display:block' }, 'Reason (optional)'), note,
    el('div', { class: 'row', style: 'margin-top:10px' }, el('button', { type: 'button', class: 'ruby', onclick: async () => { try { await plain('teacherSeparationRequest')({ scopeId: x.teach.scopeId, lastDay: day.value || undefined, note: note.value }); close(); ok(m, 'Resignation sent to ' + x.name + '. You will see their answer here.'); setTimeout(render, 900); } catch (e) { fail(dm, say(e)); } } }, 'Send resignation'), el('button', { type: 'button', onclick: close }, 'Cancel')), dm);
  document.body.append(box); box.showModal();
}
// ACC065
function leaveFlow(x, m) {
  const tick = el('input', { type: 'checkbox', id: 'acc-leave' }); const box = el('dialog', { style: 'max-width:520px;width:94vw;border-radius:14px;padding:18px;background:var(--card);color:var(--ink);border:1px solid var(--line)' });
  const close = () => { box.close(); box.remove(); };
  box.append(el('h3', {}, 'Leave ' + x.name + '?'), el('p', {}, 'You will no longer be able to open it. Everything you did there (attendance, marks, payments, records) stays with ' + x.name + '. Your own account is not deleted.'),
    el('label', { for: 'acc-leave', style: 'display:flex;gap:8px;align-items:center;color:var(--ink)' }, tick, 'I understand and want to leave'),
    el('div', { class: 'row', style: 'margin-top:10px' }, el('button', { type: 'button', class: 'ruby', onclick: async () => { if (!tick.checked) { tick.focus(); return; } try { await secSensitive({ action: 'leave', key: x.key, confirmed: true }); close(); ok(m, 'You left ' + x.name + '.'); setTimeout(render, 900); } catch (e) { close(); fail(m, say(e)); } } }, 'Leave'), el('button', { type: 'button', onclick: close }, 'Cancel')));
  document.body.append(box); box.showModal();
}

async function reload() { data = await call({ action: 'get' }); adopt(data.prefs); render(); }

onAuthStateChanged(auth, async (user) => {
  if (!user) { $('#cats').replaceChildren(); $('#main').replaceChildren(el('div', { class: 'card' }, el('h2', {}, 'Sign in first'), el('p', {}, 'Your account page opens after you sign in.'), el('a', { href: '/app' }, 'Go to sign in'))); return; }
  startPrefs(app);
  try { startSessionPolicy({ app, auth, kindFn: () => 'standard' }); } catch { /* the devices list still opens */ }
  mountAccountMenu({ user, anchor: $('#acct-anchor'), role: 'My account', signOut: async () => { await signOut(auth); location.href = '/app'; }, openDevices });
  const first = location.hash.slice(1); current = SECTIONS.some((s) => s[0] === first) ? first : 'profile';
  if (first) $('#wrap').classList.add('detail');
  nav();
  try { data = await call({ action: 'get' }); adopt(data.prefs); render(); }
  catch (e) { $('#main').replaceChildren(el('div', { class: 'card' }, el('p', {}, 'Your account could not be loaded. ' + say(e)), el('button', { type: 'button', onclick: () => location.reload() }, 'Try again'))); }
});


// ---------- Mark 03: shared ----------
const billPlain = httpsCallable(fns, 'accountBilling'); const billSafe = reauthCallable(fns, 'accountBilling');
const bill = async (data) => (await billPlain(data)).data; const billSensitive = async (data) => (await billSafe(data)).data;
const rs = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const dmy = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) ? formatDate(Date.parse(d + 'T12:00:00+05:30')) : '');
let billKey = '';
function placePicker(places) {
  if (!places || places.length < 2) return null;
  const sel = el('select', { 'aria-label': 'Choose the place', onchange: () => { billKey = sel.value; render(); } }, ...places.map((p) => el('option', { value: p.key, selected: p.key === billKey ? true : null }, p.name + (p.kind === 'school' ? '' : p.kind === 'coaching' ? ' (coaching)' : ' (tuition)'))));
  return el('div', { class: 'card' }, field('Show the plan of', sel));
}
const download = (r) => { const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0)); const a = el('a', { href: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), download: r.fileName }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
function confirmBox(text, tick) {
  return new Promise((resolve) => {
    const box = el('dialog', { style: 'max-width:520px;width:94vw;border-radius:14px;padding:18px;background:var(--card);color:var(--ink);border:1px solid var(--line)' });
    const t = el('input', { type: 'checkbox', id: 'cb-ok' }); const go = el('button', { type: 'button', class: 'gold', disabled: true, onclick: () => done(true) }, 'Confirm');
    t.addEventListener('change', () => { go.disabled = !t.checked; });
    const back = document.activeElement; const done = (v) => { box.close(); box.remove(); if (back && back.focus) back.focus(); resolve(v); };
    box.setAttribute('aria-label', String([text].flat()[0] || 'Confirm'));
    box.append(...[text].flat().map((x) => (typeof x === 'string' ? el('p', {}, x) : x)), el('label', { for: 'cb-ok', style: 'display:flex;gap:8px;align-items:flex-start;margin:10px 0' }, t, tick), el('div', { class: 'row' }, go, el('button', { type: 'button', onclick: () => done(false) }, 'Cancel')));
    box.addEventListener('cancel', () => done(false)); document.body.append(box); box.showModal();
  });
}

// ---------- Subscription (ACC068-ACC079) ----------
function meter(c) {
  const val = c.unlimited ? c.used + (c.unit ? ' ' + c.unit : '') + ' · no limit' : c.used + ' of ' + c.limit + (c.unit ? ' ' + c.unit : '') + ' (' + c.pct + '%)';
  return el('div', { class: 'li', style: 'display:block' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, c.what), el('span', { class: c.over ? 'chip off' : 'chip' }, val)),
    c.unlimited ? null : el('div', { class: 'bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(Math.min(100, c.pct)), 'aria-label': c.what }, el('i', { style: 'width:' + Math.min(100, c.pct) + '%' + (c.pct >= 90 ? ';background:#d9534f' : '') })),
    c.method ? el('p', { class: 'hint', style: 'margin:4px 0 0' }, c.method + (c.measuredOn ? ' · last counted ' + dmy(c.measuredOn) : '')) : null);
}
async function subscriptionView() {
  const r = await bill({ action: 'subscription', key: billKey });
  if (!r.current) return [el('p', { class: 'lead' }, 'The plan of a school, tuition or coaching centre you own shows here.'), el('div', { class: 'card' }, el('p', {}, 'You do not own a school or centre, so there is no plan to show.'), el('p', { class: 'hint' }, 'Your school pays for AZIZ. Students, parents and staff never pay AZIZ and never see its bills.'))];
  const c = r.current; billKey = c.key; const m = msg(); const out = [el('p', { class: 'lead' }, 'Your plan, what it opens and how much of it you use, read from AZIZ billing records.'), placePicker(r.places)];
  const tone = { active: 'ok', trial: 'ok', free: 'ok', past_due: 'off', grace: 'off', suspended: 'off', 'trial-ended': 'off', cancelled: 'off' }[c.status] || '';
  const per = c.period || {};
  const left = per.daysLeft === null || per.daysLeft === undefined ? '' : per.what === 'trial' ? per.daysLeft + ' days of the trial left (ends ' + dmy(per.endsOn) + ')' : per.what === 'access-ends' ? 'Renewal stopped: the plan works for ' + per.daysLeft + ' more days, until ' + dmy(per.endsOn) : per.daysLeft + ' days left in this period';
  const how = { autopay: 'Card AutoPay renews it.', invoice: 'AZIZ makes the renewal bill 7 days before; you pay it.', manual: 'You renew by paying the bill.', none: '' }[c.renewal.how] || '';
  out.push(el('div', { class: 'card' }, el('h3', {}, c.planName), el('div', { class: 'row' }, el('span', { class: 'chip ' + tone }, c.statusText), c.renewal.cycleText ? el('span', { class: 'chip' }, c.renewal.cycleText) : null),
    el('div', { class: 'grid', style: 'margin-top:10px' }, el('div', {}, el('label', {}, 'Renews on'), el('div', {}, c.renewal.on ? dmy(c.renewal.on) : c.cancelOn ? 'Does not renew' : '—')),
      el('div', {}, el('label', {}, 'Time left'), el('div', {}, left || '—')),
      el('div', {}, el('label', {}, 'Next renewal amount'), el('div', {}, c.renewal.quote ? rs(c.renewal.quote.gst ? c.renewal.quote.gst.total : c.renewal.quote.amount) + (c.renewal.quote.gst ? ' incl. GST ' + c.renewal.quote.gst.ratePct + '%' : '') + ' (estimate)' : '—'))),
    how ? el('p', { class: 'hint' }, how) : null,
    c.status === 'past_due' || c.status === 'grace' ? el('p', { class: 'msg err' }, 'A bill is unpaid. Pay it in Billing history so the school does not become read-only.') : null,
    c.status === 'trial-ended' || c.status === 'suspended' ? el('p', { class: 'msg err' }, 'The school can be read but not changed. Start or pay the plan to open it again. Nothing was deleted.') : null,
    c.pendingUpgrade ? el('p', { class: 'hint' }, 'An upgrade is waiting for its bill ' + c.pendingUpgrade.invoiceId + ' to be paid. It opens as soon as the payment is confirmed.') : null,
    c.pendingDowngrade ? el('div', { class: 'row' }, el('span', {}, 'Moving to ' + c.pendingDowngrade.planName + ' on ' + dmy(c.pendingDowngrade.effectiveOn) + '.'), el('button', { type: 'button', onclick: async () => { try { await bill({ action: 'downgradeUndo', key: c.key }); render(); } catch (e) { fail(m, say(e)); } } }, 'Keep my current plan')) : null, m));
  // ACC073-ACC075
  out.push(el('div', { class: 'card' }, el('h3', {}, 'What you use'), el('div', { class: 'list' }, ...c.capacity.map(meter)), el('p', { class: 'hint' }, 'Students and staff are counted by AZIZ as they are added or removed. Nothing is deleted when you reach a limit; only adding more is stopped.')));
  // ACC072
  if (c.kind === 'school') {
    const list = el('div', { class: 'list', hidden: true }, ...c.features.names.map((n) => el('div', { class: 'li' }, '✓ ' + n)));
    out.push(el('div', { class: 'card' }, el('h3', {}, 'What your plan opens · ' + (c.status === 'trial' ? 'everything (trial)' : c.features.count + ' features')),
      c.features.names.length ? el('button', { type: 'button', onclick: (e) => { list.hidden = !list.hidden; e.target.textContent = list.hidden ? 'Show the list' : 'Hide the list'; } }, 'Show the list') : null, list,
      c.features.overrides.length ? el('div', {}, el('p', { class: 'hint' }, 'Changed for your school by AZIZ:'), el('div', { class: 'list' }, ...c.features.overrides.map((o) => el('div', { class: 'li' }, (o.mode === 'on' ? '✓ Switched on: ' : '✕ Switched off: ') + o.name)))) : null,
      el('p', { class: 'hint' }, 'The server checks the plan on every action, so a feature the plan does not open stays closed whatever this page shows.')));
  } else out.push(el('div', { class: 'card' }, el('h3', {}, 'What your plan opens'), el('p', {}, c.features.count ? c.features.count + ' features of AZIZ for ' + c.kind + '.' : 'The AZIZ features for ' + c.kind + '.'), el('p', { class: 'hint' }, 'This plan is free. There is no bigger plan to move to yet.')));
  // ACC076-ACC077
  if (c.compare.length) {
    const CY = { monthly: 'month', quarterly: '3 months', halfyearly: '6 months', yearly: 'year' };
    out.push(el('div', { class: 'card' }, el('h3', {}, 'Compare plans'), el('div', { class: 'list' }, ...c.compare.map((p) => el('div', { class: 'li', style: 'display:block' + (p.current ? ';box-shadow:inset 3px 0 0 var(--gold)' : '') },
      el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, p.name + (p.current ? ' · your plan' : '')), el('span', { class: 'hint', style: 'margin:0' }, (p.studentLimit ? p.studentLimit + ' students' : 'Any number of students') + ' · ' + (p.staffLimit ? p.staffLimit + ' staff' : 'any staff') + ' · ' + (p.storageMb ? Math.round(p.storageMb / 1024 * 10) / 10 + ' GB' : 'storage as needed'))),
      el('div', { class: 'hint', style: 'margin:4px 0 0' }, p.cycles.map((x) => rs(x.price) + ' / ' + (CY[x.cycle] || x.months + ' months')).join(' · ') + (p.setupFee ? ' · one-time setup ' + rs(p.setupFee) : ''))))),
      el('p', { class: 'hint' }, 'These are your school\'s prices. ' + (c.gst ? 'GST of ' + c.gst.ratePct + '% is added on the bill.' : 'GST is not charged at present; if that changes, the bill shows it.') + ' The setup fee is paid once, with the first bill.'),
      c.canUpgrade ? el('div', { class: 'row' }, el('a', { class: 'chip ok', href: '/app?school=' + encodeURIComponent(c.key.split(':')[1]) + '#m=plan-section' }, 'Upgrade on the plan page')) : null,
      el('p', { class: 'hint' }, 'Upgrading shows the exact amount first. You pay only the difference for the rest of this period; the bigger plan opens once Razorpay confirms the payment.')));
  }
  // ACC078
  if (c.canDowngrade && !c.pendingDowngrade) {
    const cur = c.compare.find((p) => p.current); const smaller = c.compare.slice(0, Math.max(0, c.compare.findIndex((p) => p.current)));
    if (cur && smaller.length) {
      const sel = el('select', { 'aria-label': 'Smaller plan' }, ...smaller.map((p) => el('option', { value: p.id }, p.name))); const dm = msg(); const out2 = el('div');
      out.push(el('div', { class: 'card' }, el('h3', {}, 'Move to a smaller plan'), el('p', { class: 'hint' }, 'The change happens on your renewal date, never in the middle of a paid period.'), field('Plan', sel),
        el('button', { type: 'button', onclick: async () => { dm.textContent = 'Checking what would change.'; try {
          const pv = await bill({ action: 'downgradePreview', key: c.key, planId: sel.value }); dm.textContent = '';
          out2.replaceChildren(el('p', {}, 'On ' + dmy(pv.effectiveOn) + ' your school moves to ' + pv.planName + '. ' + pv.lostCount + ' features stop opening.'),
            pv.lost.length ? el('details', {}, el('summary', {}, 'Which features'), el('div', { class: 'list' }, ...pv.lost.map((x) => el('div', { class: 'li' }, '✕ ' + x)))) : null,
            pv.over.length ? el('p', { class: 'msg err' }, 'You use more than ' + pv.planName + ' allows: ' + pv.over.map((o) => o.what + ' ' + o.used + ' of ' + o.limit).join(', ') + '. Archive or remove records first, or keep your plan. AZIZ never deletes anything for you.') : null,
            el('p', { class: 'hint' }, pv.note),
            pv.blocked || !pv.monthly ? (pv.monthly ? null : el('p', { class: 'hint' }, 'Your plan is paid for several months, so AZIZ support makes this change to settle the money correctly.')) : el('button', { type: 'button', class: 'gold', onclick: async () => {
              if (!(await confirmBox(['Move to ' + pv.planName + ' on ' + dmy(pv.effectiveOn) + '?', pv.lostCount + ' features stop opening then. Your records stay.'], 'I understand what changes and want this.'))) return;
              try { const r2 = await billSensitive({ action: 'downgrade', key: c.key, planId: pv.planId, confirmed: true }); ok(dm, 'Done. Your school moves to ' + r2.planName + ' on ' + dmy(r2.effectiveOn) + '. You can undo it until then.'); setTimeout(render, 1200); } catch (e) { fail(dm, say(e)); } } }, 'Move to ' + pv.planName));
        } catch (e) { fail(dm, say(e)); } } }, 'See what would change'), out2, dm));
    }
  }
  // ACC079
  if (c.kind === 'school' && (c.canStop || c.cancelOn)) {
    const sm = msg();
    out.push(el('div', { class: 'card' }, el('h3', {}, 'Renewal'), c.cancelOn
      ? [el('p', {}, 'Renewal is stopped. The plan works until ' + dmy(c.cancelOn) + '; after that the school can be read but not changed. Nothing is deleted.'), el('button', { type: 'button', class: 'gold', onclick: async () => { try { await bill({ action: 'renewalResume', key: c.key }); ok(sm, 'Renewal is back on.'); setTimeout(render, 900); } catch (e) { fail(sm, say(e)); } } }, 'Keep renewing')]
      : [el('p', { class: 'hint' }, 'You can stop the plan from renewing. It keeps working until ' + dmy(c.renewal.on) + '.'), el('button', { type: 'button', class: 'ruby', onclick: async () => {
        const why = el('select', { 'aria-label': 'Reason' }, ...['Not using it', 'Too expensive', 'Moved to another product', 'Closed the school', 'Payment problem', 'Other'].map((x) => el('option', { value: x }, x)));
        if (!(await confirmBox(['Stop the plan of ' + c.name + ' from renewing?', 'It works until ' + dmy(c.renewal.on) + '. After that everyone can still read the school\'s records, but nothing can be added or changed until a plan is paid again.', 'No data is deleted and no refund is started by this. ' + (c.renewal.how === 'autopay' ? 'Card AutoPay is stopped too.' : ''), field('Reason (helps AZIZ improve)', why)], 'I understand and want to stop renewal.'))) return;
        try { const r2 = await billSensitive({ action: 'renewalStop', key: c.key, confirmed: true, reason: why.value }); ok(sm, r2.note); setTimeout(render, 1500); } catch (e) { fail(sm, say(e)); } } }, 'Stop renewal')], sm));
  }
  return out;
}

// ---------- Billing history (ACC080-ACC091) ----------
async function payBill(schoolId, invoiceId, m) {
  m.className = 'msg'; m.textContent = 'Opening the secure Razorpay payment window.';
  try {
    const r = await plain('planPayBegin')({ schoolId, invoiceId });
    if (r.alreadyPaid) { ok(m, 'This bill was already paid. It is now recorded. Nothing more to pay.'); setTimeout(render, 1200); return; }
    if (!window.Razorpay) await new Promise((res, rej) => { const sc = el('script', { src: 'https://checkout.razorpay.com/v1/checkout.js' }); sc.onload = res; sc.onerror = () => rej(new Error('The payment window could not load. Check the internet and try again.')); document.head.append(sc); });
    const box = new window.Razorpay({ key: r.keyId, order_id: r.orderId, amount: r.amountInr * 100, currency: 'INR', name: 'AZIZ School Management System', description: r.description, prefill: { email: r.email }, notes: { invoiceId: r.invoiceId },
      handler: async (resp) => { m.textContent = 'Payment done. Confirming with Razorpay.'; try { await plain('planPayConfirm')({ schoolId, orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature }); ok(m, 'Paid. Thank you. The receipt is below.'); } catch (e) { fail(m, 'The payment was made but is not confirmed yet. It shows as paid within 30 minutes.'); } setTimeout(render, 1500); },
      modal: { ondismiss: () => { if (/Opening/.test(m.textContent)) m.textContent = 'Payment window closed. Nothing was charged.'; } } });
    box.on && box.on('payment.failed', (resp) => fail(m, 'The payment failed: ' + ((resp && resp.error && resp.error.description) || 'try another way') + '. Nothing was charged. You can try again.'));
    // LC-026 and LC-039: the final amount from AZIZ's server, how long it holds, and the policies that apply, before Razorpay opens.
    m.textContent = 'You are paying Rs ' + Number(r.amountInr).toLocaleString('en-IN') + (r.expiresAtMs ? ', the amount AZIZ\'s server fixed until ' + new Date(r.expiresAtMs).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '') + '. The Terms (azizschoolmanagementsystem.com/terms) and the Refund and Cancellation Policy (/refund-policy) apply. AZIZ never asks for your OTP, CVV or UPI PIN.';
    box.open();
  } catch (e) { fail(m, say(e)); }
}
async function billingView() {
  const sub = await bill({ action: 'subscription', key: billKey });
  const schools = (sub.places || []).filter((p) => p.kind === 'school');
  if (!schools.length) return [el('p', { class: 'lead' }, 'Bills from AZIZ to the schools you own show here.'), el('div', { class: 'card' }, el('p', {}, (sub.places || []).length ? 'Your tuition or coaching plan is free, so there are no bills.' : 'You do not own a school, so there are no bills from AZIZ to show.'), el('p', { class: 'hint' }, 'School fees that parents pay to a school are kept in that school\'s Fees module, never here.'))];
  if (!schools.some((p) => p.key === billKey)) billKey = schools[0].key;
  const b = await bill({ action: 'billing', key: billKey }); const schoolId = billKey.split(':')[1]; const m = msg();
  const out = [el('p', { class: 'lead' }, 'What your school paid AZIZ for its plan. School fees from parents are kept separately in the school\'s Fees module.'), placePicker(schools)];
  // ACC084 and ACC089
  out.push(el('div', { class: 'card' }, el('h3', {}, 'To pay'), b.due.length ? el('div', { class: 'list' }, ...b.due.map((d) => el('div', { class: 'li' }, el('div', {}, el('b', {}, rs(d.amount)), el('div', { class: 'hint', style: 'margin:0' }, 'Bill ' + d.invoiceId + ' · due ' + dmy(d.dueOn) + (d.overdue ? ' · late' : ''))),
    el('button', { type: 'button', class: 'gold', onclick: () => payBill(schoolId, d.invoiceId, m) }, 'Pay now')))) : el('p', {}, 'Nothing to pay right now.'),
    b.next ? el('p', { class: 'hint' }, 'Next renewal on ' + dmy(b.next.on) + ': about ' + rs(b.next.amount) + (b.next.gst ? ' including GST ' + b.next.gst.ratePct + '%' : '') + '. This is an estimate; the bill AZIZ makes 7 days before shows the exact amount.') : null,
    el('p', { class: 'hint' }, 'Pressing Pay again for the same bill never charges twice: AZIZ first checks with Razorpay whether the money was already taken.'), m));
  // ACC085 and ACC088
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Billing cycle'), el('div', { class: 'grid' }, el('div', {}, el('label', {}, 'How often'), el('div', {}, b.cycle.text)), el('div', {}, el('label', {}, 'This period'), el('div', {}, b.cycle.periodStart ? dmy(b.cycle.periodStart) + ' to ' + dmy(b.cycle.periodEnd) : '—')), el('div', {}, el('label', {}, 'Status'), el('div', {}, b.cycle.statusText))),
    el('p', { class: 'hint' }, b.cycle.renewal + ' If a bill stays unpaid, the school has ' + b.cycle.graceDays + ' days of grace before it becomes read-only.'), el('p', { class: 'hint' }, b.mandate.note)));
  // ACC080-ACC082
  const rm = msg(); const refundBox = el('div');
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Bills and receipts'), b.invoices.length ? el('div', { class: 'list' }, ...b.invoices.map((i) => el('div', { class: 'li', style: 'display:block' },
    el('div', { class: 'row', style: 'justify-content:space-between' }, el('div', {}, el('b', {}, i.id), el('div', { class: 'hint', style: 'margin:0' }, (i.note || i.kind) + ' · ' + (i.period || dmy(i.dueOn)))),
      el('div', { class: 'row' }, el('span', { class: 'chip ' + (i.status === 'paid' ? 'ok' : i.status === 'overdue' ? 'off' : '') }, i.status === 'paid' ? 'Paid' : i.status === 'overdue' ? 'Late' : i.status === 'due' ? 'Due' : i.status), el('b', {}, rs(i.amount)))),
    i.gst ? el('div', { class: 'hint', style: 'margin:2px 0 0' }, 'Includes GST ' + i.gst.ratePct + '%: ' + rs(i.gst.tax) + ' on ' + rs(i.gst.taxable)) : null,
    i.refunded ? el('div', { class: 'hint', style: 'margin:2px 0 0' }, 'Refunded: ' + rs(i.refunded)) : null,
    el('div', { class: 'row', style: 'margin-top:6px' }, el('button', { type: 'button', onclick: async () => { try { download(await plain('planInvoicePdf')({ schoolId, invoiceId: i.id })); } catch (e) { fail(m, say(e)); } } }, 'Invoice PDF'),
      ...i.receipts.map((r) => el('button', { type: 'button', onclick: async () => { try { download(await bill({ action: 'receipt', key: billKey, invoiceId: i.id, paymentId: r.id })); } catch (e) { fail(m, say(e)); } } }, 'Receipt ' + rs(r.amount) + (r.on ? ' · ' + dmy(r.on) : ''))),
      i.refundable > 0 ? el('button', { type: 'button', onclick: () => refundForm(i, refundBox, rm) }, 'Ask for a refund') : null)))) : el('p', {}, 'No bills yet.'),
    el('p', { class: 'hint' }, 'An invoice keeps the billing details it was issued with. A receipt exists only for a payment AZIZ checked with Razorpay or recorded by hand.'), refundBox, rm));
  // ACC083
  if (b.setup.length) out.push(el('div', { class: 'card' }, el('h3', {}, 'One-time setup fee'), el('div', { class: 'list' }, ...b.setup.map((x) => el('div', { class: 'li' }, el('span', {}, (x.waived ? 'Waived: ' : '') + rs(x.amount) + ' · bill ' + x.invoiceId), el('span', { class: 'hint', style: 'margin:0' }, dmy(x.on) + ' · ' + (x.waived ? 'not charged' : x.status === 'paid' ? 'paid' : 'unpaid'))))), el('p', { class: 'hint' }, 'The setup fee is charged once, with the first bill. Renewals never include it.')));
  // ACC090-ACC091
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Refunds'), b.refunds.length ? el('div', { class: 'list' }, ...b.refunds.map((r) => el('div', { class: 'li' }, el('div', {}, el('b', {}, rs(r.amount) + ' · bill ' + r.invoiceId), el('div', { class: 'hint', style: 'margin:0' }, 'Asked ' + dmy(r.createdOn) + (r.completedOn ? ' · paid ' + dmy(r.completedOn) : '') + (r.error ? ' · ' + r.error : ''))),
    el('span', { class: 'chip ' + (r.status === 'completed' ? 'ok' : ['rejected', 'failed', 'cancelled'].includes(r.status) ? 'off' : '') }, { requested: 'Waiting for AZIZ', approved: 'Approved, being paid', processing: 'Being paid', completed: 'Refunded', rejected: 'Not approved', failed: 'Failed', cancelled: 'Cancelled' }[r.status] || r.status)))) : el('p', { class: 'hint' }, 'No refunds asked for.'),
    el('p', { class: 'hint' }, 'AZIZ checks every request against the Refund and Cancellation Policy. Money goes back the way it came, or to your bank by transfer.'), el('a', { href: '/refund-policy' }, 'Read the Refund and Cancellation Policy')));
  // ACC086-ACC087
  const p = b.profile; const v = {}; const inp = (k, label, attrs) => { v[k] = el(attrs && attrs.tag === 'select' ? 'select' : 'input', { value: p[k] || '', ...(attrs || {}), tag: null }, ...(attrs && attrs.tag === 'select' ? [el('option', { value: '' }, 'Choose'), ...b.states.map((x) => el('option', { value: x, selected: x === p.state ? true : null }, x))] : [])); return field(label, v[k]); };
  const pm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Billing details'), p.fromSchool ? el('p', { class: 'hint' }, 'Until you save these, invoices use the school\'s name and address' + (p.address ? ' (' + p.address + ')' : '') + '.') : null,
    el('div', { class: 'grid' }, inp('legalName', 'Name on invoices', { maxlength: '120' }), inp('email', 'Billing email', { type: 'email', maxlength: '254' }), inp('street', 'Street and building', { maxlength: '160' }), inp('town', 'Town or city', { maxlength: '80' }), inp('district', 'District', { maxlength: '80' }), inp('state', 'State', { tag: 'select' }), inp('pin', 'PIN code', { inputmode: 'numeric', maxlength: '6' }), inp('gstin', 'GSTIN (only if the school is GST registered)', { maxlength: '15', style: 'text-transform:uppercase' })),
    el('p', { class: 'hint' }, 'Saving changes the details on invoices issued from now on. Invoices already issued keep their old details. AZIZ never makes up a GSTIN and never changes an old invoice.'),
    el('button', { type: 'button', class: 'gold', onclick: async () => { const prof = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.value])); try { const r = await billSensitive({ action: 'profileSave', key: billKey, profile: prof }); ok(pm, 'Saved.' + (r.kept ? ' ' + r.kept + ' earlier invoices keep their old details.' : '')); } catch (e) { fail(pm, say(e)); } } }, 'Save billing details'), pm));
  return out;
}
function refundForm(i, box, m) {
  const type = el('select', { 'aria-label': 'How much' }, el('option', { value: 'full' }, 'All that can be refunded (' + rs(i.refundable) + ')'), el('option', { value: 'partial' }, 'Part of it'));
  const amount = el('input', { type: 'number', min: '1', max: String(i.refundable), step: '1', hidden: true, 'aria-label': 'Amount in rupees' }); type.addEventListener('change', () => { amount.hidden = type.value !== 'partial'; });
  const why = el('textarea', { rows: '3', maxlength: '300', 'aria-label': 'Why' }); const key = Math.random().toString(36).slice(2, 12);
  box.replaceChildren(el('div', { class: 'card', style: 'margin-top:10px' }, el('h3', {}, 'Ask for a refund · bill ' + i.id), field('How much', type), amount, field('Why', why, 'At least 10 letters. AZIZ reads every request.'),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'gold', onclick: async () => {
      if (!(await confirmBox(['Send this refund request to AZIZ?', 'AZIZ checks it against the Refund and Cancellation Policy and answers here. Asking does not stop or change your plan.'], 'The details are right.'))) return;
      try { const r = await billSensitive({ action: 'refundRequest', key: billKey, invoiceId: i.id, type: type.value, amount: Number(amount.value) || 0, reason: why.value, confirmed: true, requestKey: key }); ok(m, 'Sent. Its status shows under Refunds.'); box.replaceChildren(); setTimeout(render, 1200); } catch (e) { fail(m, say(e)); } } }, 'Send request'),
      el('button', { type: 'button', onclick: () => box.replaceChildren() }, 'Cancel'))));
  box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

// ---------- Notifications (ACC092-ACC101) ----------
async function notificationsView() {
  const [n, w] = await Promise.all([bill({ action: 'notifications' }), sec({ action: 'workspaces' }).catch(() => null)]); const out = [el('p', { class: 'lead' }, 'Messages for you, and how you want to hear about things.')];
  // Batch 21l: invitations from schools and coaching centres show here too.
  const inv = ((w && w.pending) || []).filter((i) => !i.expired); const vm = msg();
  out.push(el('div', { class: 'card', style: inv.length ? 'box-shadow:inset 3px 0 0 var(--gold)' : '' }, el('h3', {}, 'Invitations · ' + inv.length), inv.length ? el('div', { class: 'list' }, ...inv.map((i) => el('div', { class: 'li' },
    el('div', {}, el('b', {}, i.place + ' invited you'), el('div', { class: 'hint', style: 'margin:0' }, 'Role: ' + i.role + (i.expiresAtMs ? ' · reply by ' + formatDate(i.expiresAtMs) : ''))),
    el('div', { class: 'row' }, i.kind === 'school' ? el('a', { href: i.url, class: 'chip ok' }, 'Open to accept') : el('button', { type: 'button', class: 'gold', onclick: () => acceptTeacher(i, vm) }, 'View and accept'),
      el('button', { type: 'button', onclick: async () => { if (!confirm('Decline the invitation from ' + i.place + '?')) return; try { if (i.kind === 'school') await sec({ action: 'declineSchoolInvite', inviteId: i.id }); else await plain('teacherInviteRespond')({ inviteId: i.id, decision: 'decline' }); ok(vm, 'Declined.'); setTimeout(render, 700); } catch (e) { fail(vm, say(e)); } } }, 'Decline'))))) : el('p', { class: 'hint' }, 'No invitations right now. When a school or coaching centre invites you to teach, it shows here and in Workspaces.'), vm));
  // Batch 24 (ATS081): one line for each newly published timetable at a place where you teach.
  const td = (w && w.timetableDays) || []; // Mark 04: one notice per place and date, changes combined; "I have seen this" records only that it was seen (ATS115)
  if (td.length) out.push(el('div', { class: 'card', style: td.some((x) => !x.ackAt) ? 'box-shadow:inset 3px 0 0 var(--gold)' : '' }, el('h3', {}, 'Timetable changes · ' + td.filter((x) => !x.ackAt).length + ' not seen'), el('div', { class: 'list' }, ...td.map((x) => { const b = el('div', { class: 'row' });
    const paint = () => b.replaceChildren(x.ackAt ? el('span', { class: 'chip ok' }, 'Seen ' + when(x.ackAt)) : el('button', { type: 'button', class: 'gold', onclick: async () => { try { const r = await sec({ action: 'noticeAck', id: x.id }); x.ackAt = r.ackAt; paint(); } catch (e) { b.append(el('span', { class: 'hint' }, 'Could not save. Try again.')); } } }, 'I have seen this')); paint();
    return el('div', { class: 'li', style: 'display:block' }, el('b', {}, (x.place || 'A place where you teach') + ' · ' + x.date), el('ul', { style: 'margin:.3rem 0' }, ...x.lines.map((l) => el('li', {}, l))), b); }))));
  const tn = (w && w.timetableNotices) || [];
  if (tn.length) out.push(el('div', { class: 'card' }, el('h3', {}, 'Timetable updates · ' + tn.length), el('div', { class: 'list' }, ...tn.map((x) => el('div', { class: 'li' }, el('div', {}, el('b', {}, (x.place || 'A place where you teach') + ' published timetable version ' + x.version),
    el('div', { class: 'hint', style: 'margin:0' }, (x.effectiveFrom ? 'From ' + x.effectiveFrom + ' · ' : '') + (x.atMs ? when(x.atMs) : '') + ' · switch to that place to see your periods')))))));
  // ACC092
  const im = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Messages from AZIZ · ' + n.unread + ' unread'), n.items.length ? el('div', { class: 'list' }, ...n.items.map((x) => el('div', { class: 'li', style: 'display:block' + (x.read ? '' : ';box-shadow:inset 3px 0 0 var(--gold)') },
    el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, x.title), el('span', { class: 'hint', style: 'margin:0' }, (x.atMs ? when(x.atMs) : '') + (n.items.some((y) => y.place !== x.place) ? ' · ' + x.place : ''))),
    el('p', { style: 'margin:4px 0;white-space:pre-wrap' }, x.body),
    x.read ? null : el('button', { type: 'button', onclick: async () => { try { await bill({ action: 'notifyRead', key: x.key, id: x.id }); render(); } catch (e) { fail(im, say(e)); } } }, 'Mark as read')))) : el('p', { class: 'hint' }, 'No messages. School owners get plan, payment and service messages from AZIZ here. Messages from a school (notices, homework, fee reminders) stay in that school\'s app.'), im));
  // ACC093-ACC101
  const p = JSON.parse(JSON.stringify(n.prefs)); const pm = msg();
  const rows = Object.entries(n.cats).map(([k, c]) => el('div', { class: 'li', style: 'display:block' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('div', {}, el('b', {}, c.name), el('div', { class: 'hint', style: 'margin:0' }, c.who + (c.required ? ' · always on: security alerts cannot be switched off' : c.optIn ? ' · only if you want them' : ''))),
    el('div', { class: 'row' }, ...['push', 'email'].map((ch) => { const id = 'n-' + k + '-' + ch; const box = el('input', { type: 'checkbox', id, checked: p.cats[k][ch] ? true : null, disabled: c.required && ch === 'email' ? true : null, onchange: (e) => { p.cats[k][ch] = e.target.checked; setDirty(true); } });
      return el('label', { for: id, style: 'display:flex;gap:6px;align-items:center;white-space:nowrap' }, box, ch === 'push' ? 'Phone' : 'Email'); })))));
  const qOn = el('input', { type: 'checkbox', id: 'q-on', checked: p.quiet.on ? true : null, onchange: (e) => { p.quiet.on = e.target.checked; setDirty(true); } });
  const qFrom = el('input', { type: 'time', value: p.quiet.from, 'aria-label': 'Quiet from', onchange: (e) => { p.quiet.from = e.target.value; setDirty(true); } }); const qTo = el('input', { type: 'time', value: p.quiet.to, 'aria-label': 'Quiet until', onchange: (e) => { p.quiet.to = e.target.value; setDirty(true); } });
  out.push(el('div', { class: 'card' }, el('h3', {}, 'How you hear about things'), el('div', { class: 'list' }, ...rows),
    el('div', { class: 'row', style: 'margin-top:10px;align-items:center' }, el('label', { for: 'q-on', style: 'display:flex;gap:6px;align-items:center' }, qOn, 'Quiet hours: no phone notifications from'), qFrom, el('span', {}, 'to'), qTo),
    el('p', { class: 'hint' }, 'Messages stay in the app during quiet hours; only the phone stays silent. Security alerts still come. Times are India time.'),
    el('p', { class: 'hint' }, 'Phone notifications work on a phone where you switched them on in the school app (' + (n.phones ? n.phones + ' phone address on record' : 'none on record now') + '). Turning every phone box off removes your phone address, and signing out on that phone does too.'),
    el('p', { class: 'hint' }, 'Today AZIZ sends email only for security alerts. Fee and attendance messages for parents come from each school, which decides how it sends them. More email choices come later; your choices here are kept for them.'),
    el('button', { type: 'button', class: 'gold', onclick: async () => { try { const r = await bill({ action: 'notifyPrefsSave', prefs: p, baseRev: n.rev }); if (!r.ok && r.conflict) { fail(pm, 'These were changed on another device. The page now shows the latest; check and save again.'); setDirty(false); setTimeout(render, 1500); return; } setDirty(false); ok(pm, 'Saved.' + (r.removedPhones ? ' Your phone address was removed, so no phone notifications are sent.' : '')); n.rev = r.rev; } catch (e) { fail(pm, say(e)); } } }, 'Save'), pm));
  return out;
}


// ---------- Mark 04: shared ----------
const dataPlain = httpsCallable(fns, 'accountData'); const dataSafe = reauthCallable(fns, 'accountData');
const acd = async (data) => (await dataPlain(data)).data; const acdSensitive = async (data) => (await dataSafe(data)).data;
const downloadAny = (r, type) => { const bytes = Uint8Array.from(atob(r.base64), (c) => c.charCodeAt(0)); const a = el('a', { href: URL.createObjectURL(new Blob([bytes], { type })), download: r.fileName }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
const REQ_KIND = { access: 'Copy of my data', correction: 'Correct a detail', deletion: 'Delete my account', deactivation: 'Account switched off', grievance: 'Privacy complaint' };
const REQ_STATUS = { received: 'Received', verified: 'Checked it is you', 'in-progress': 'Being done', completed: 'Done', rejected: 'Closed' };
function placeSelect(ws, withPersonal) {
  return el('select', { 'aria-label': 'Which place' }, ...(withPersonal ? [el('option', { value: '' }, 'My personal AZIZ account')] : []), ...ws.filter((w) => w.kind !== 'admin').map((w) => el('option', { value: w.key }, w.name + (w.roleName ? ' (' + w.roleName + ')' : ''))));
}

// ---------- Data controls (ACC102-ACC111) ----------
async function dataView() {
  const o = await acd({ action: 'overview' }); const out = [el('p', { class: 'lead' }, 'See, download and correct what AZIZ keeps about you, choose what is optional, and close your account if you want to.')];
  // ACC102-ACC103
  const dm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Download your data'), el('p', { class: 'hint' }, 'One file with your profile, settings, choices, AZIZ IDs, places, devices and sign-in history. It is made when you press the button and comes straight to you; AZIZ does not keep a copy or a link.'),
    el('div', { class: 'row' }, el('button', { type: 'button', class: 'gold', onclick: async () => { dm.className = 'msg'; dm.textContent = 'Preparing your file.'; try { downloadAny(await acdSensitive({ action: 'exportMine' }), 'application/json'); ok(dm, 'Downloaded.'); } catch (e) { fail(dm, say(e)); } } }, 'Download my data'),
      el('button', { type: 'button', onclick: async () => { try { const r = await acd({ action: 'activityCsv' }); downloadAny(r, 'text/csv'); ok(dm, r.rows + ' events downloaded.'); } catch (e) { fail(dm, say(e)); } } }, 'Download my sign-in activity')),
    el('p', { class: 'hint' }, 'School records (attendance, marks, fees, certificates) belong to each school. Ask the school office for those.'), dm));
  // ACC104
  const cm = msg(); const csel = placeSelect(o.workspaces, true); const what = el('input', { maxlength: '120', placeholder: 'For example: date of birth' }); const wanted = el('input', { maxlength: '300', placeholder: 'What it should say' });
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Correct a detail'), el('p', { class: 'hint' }, 'Your name, photo, mobile and short bio you change yourself in ', el('a', { href: '#profile' }, 'Personal profile'), '. A detail a school keeps (class, date of birth, marks, fee records) is checked by that school before it changes.'),
    el('div', { class: 'grid' }, field('Where', csel), field('Which detail', what), field('What it should be', wanted)),
    el('button', { type: 'button', onclick: async () => { try { await acd({ action: 'correction', key: csel.value, what: what.value, wanted: wanted.value }); ok(cm, 'Sent. Its progress shows under Your requests.'); what.value = wanted.value = ''; setTimeout(render, 1200); } catch (e) { fail(cm, say(e)); } } }, 'Send correction request'), cm));
  // LC-012: a parent or guardian asks for their child (copy, correction, deletion or complaint). AZIZ checks the school's parent link,
  // and the request is handled together with the school, which keeps the child's records.
  const kids = o.workspaces.filter((w) => w.kind === 'family' && w.role !== 'student');
  if (kids.length) {
    const km = msg(); const ksel = el('select', { 'aria-label': 'Your child\'s school' }, ...kids.map((w) => el('option', { value: w.key }, w.name)));
    const kkind = el('select', { 'aria-label': 'What you need' }, el('option', { value: 'access' }, 'A copy of my child\'s data'), el('option', { value: 'correction' }, 'Correct a detail about my child'), el('option', { value: 'deletion' }, 'Delete my child\'s data'), el('option', { value: 'grievance' }, 'A privacy complaint about my child\'s data'));
    const ktext = el('textarea', { rows: 3, maxlength: '400', placeholder: 'What you need, for example: the date of birth is wrong, it should be 12-03-2015' });
    const kok = el('input', { type: 'checkbox', id: 'k-ok' });
    out.push(el('div', { class: 'card' }, el('h3', {}, 'For my child (parents and guardians)'),
      el('p', { class: 'hint' }, 'Ask for a copy, a correction or deletion of your child\'s data, or make a complaint. AZIZ checks that your parent access to this child is active, and handles it together with the school, because the school keeps your child\'s records. You get an answer within 30 days. Fee and attendance records the law says must be kept are not deleted.'),
      el('div', { class: 'grid' }, field('School', ksel), field('What you need', kkind)), field('Details', ktext),
      el('label', { for: 'k-ok', class: 'li', style: 'justify-content:flex-start;gap:10px' }, kok, el('span', {}, 'I am this child\'s parent or legal guardian.')),
      el('button', { type: 'button', onclick: async () => { try { await acd({ action: 'childRequest', key: ksel.value, kind: kkind.value, details: ktext.value, guardianConfirm: kok.checked }); ok(km, 'Sent. The school has been told. Its progress shows under Your requests.'); ktext.value = ''; kok.checked = false; setTimeout(render, 1200); } catch (e) { fail(km, say(e)); } } }, 'Send request for my child'), km));
  }
  // ACC108-ACC109
  const om = msg(); const mk = el('input', { type: 'checkbox', id: 'c-mk', checked: o.consents.marketing ? true : null }); const ea = el('input', { type: 'checkbox', id: 'c-ea', checked: o.consents.earlyAccess ? true : null });
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Optional choices'), el('p', { class: 'hint' }, 'These are only what you choose. They are separate from the terms a school owner accepts to use AZIZ, which are shown in Privacy and legal.'),
    el('div', { class: 'list' }, el('label', { for: 'c-mk', class: 'li', style: 'justify-content:flex-start;gap:10px' }, mk, el('span', {}, el('b', {}, 'AZIZ news and offers'), el('div', { class: 'hint', style: 'margin:0' }, 'Messages about new features. Saying no stops them in the app, on the phone and by email.'))),
      el('label', { for: 'c-ea', class: 'li', style: 'justify-content:flex-start;gap:10px' }, ea, el('span', {}, el('b', {}, 'Tell me first when AZIZ One opens'), el('div', { class: 'hint', style: 'margin:0' }, 'Early access to the AZIZ One Android app.')))),
    el('p', { class: 'hint' }, o.consents.atMs ? 'Last changed ' + when(o.consents.atMs) + ' · wording version ' + o.consents.version : 'You have not made these choices yet; both are off.'),
    el('button', { type: 'button', class: 'gold', onclick: async () => { try { await acd({ action: 'consentSave', consents: { marketing: mk.checked, earlyAccess: ea.checked } }); ok(om, 'Saved.'); } catch (e) { fail(om, say(e)); } } }, 'Save choices'), om));
  // ACC110
  const r = o.retention;
  out.push(el('div', { class: 'card' }, el('h3', {}, 'How long AZIZ keeps things'), el('div', { class: 'list' }, ...r.rows.map((x) => el('div', { class: 'li' }, el('span', {}, x.what), el('b', {}, x.days >= 365 && x.days % 365 === 0 ? (x.days / 365) + (x.days === 365 ? ' year' : ' years') : x.days + ' days')))),
    el('p', { class: 'hint' }, r.keptByLaw), el('p', { class: 'hint' }, r.published ? 'This is the schedule AZIZ has set.' : 'These are AZIZ\'s standard periods; no other schedule has been set.'), el('p', { class: 'hint' }, 'Questions: ', el('a', { href: 'mailto:support@azizschoolmanagementsystem.com' }, 'support@azizschoolmanagementsystem.com'))));
  // ACC111
  for (const w of o.workspaces.filter((x) => x.kind === 'school' && x.role === 'owner')) {
    const box = el('div'); const em = msg(); out.push(el('div', { class: 'card' }, el('h3', {}, 'Export ' + w.name + ' data'), el('p', { class: 'hint' }, 'For the school owner only: chosen parts of the school, from last night\'s copy, for a reason you give. The file comes straight to you and is not kept.'), box, em));
    acd({ action: 'orgExportInfo', key: w.key }).then((inf) => {
      if (inf.held) { box.replaceChildren(el('p', { class: 'msg err' }, 'Exports are paused: this school is under a legal hold.')); return; }
      if (!inf.backupDate) { box.replaceChildren(el('p', { class: 'hint' }, 'There is no nightly copy of the school yet. Try again tomorrow.')); return; }
      const ticks = inf.areas.map((a) => { const t = el('input', { type: 'checkbox', id: 'ex-' + w.key + a.id, value: a.id }); return [t, el('label', { for: 'ex-' + w.key + a.id, style: 'display:flex;gap:8px;align-items:center' }, t, a.name)]; });
      const why = el('input', { maxlength: '300', placeholder: 'For example: moving records to the new office computer' });
      box.replaceChildren(el('p', { class: 'hint' }, 'Copy of ' + dmy(inf.backupDate) + '.'), el('div', { class: 'grid' }, ...ticks.map((t) => t[1])), field('What is it for', why),
        el('button', { type: 'button', onclick: async () => { const areas = ticks.filter((t) => t[0].checked).map((t) => t[0].value); if (!areas.length) { fail(em, 'Choose at least one area.'); return; }
          if (!(await confirmBox(['Download ' + areas.length + ' area(s) of ' + w.name + '?', 'The file holds personal details of students, parents or staff. Keep it safe and delete it when you no longer need it. The export is recorded.'], 'I need this for the reason I gave and will keep it safe.'))) return;
          em.className = 'msg'; em.textContent = 'Preparing the file.'; try { downloadAny(await acdSensitive({ action: 'orgExport', key: w.key, areas, purpose: why.value, confirmed: true }), 'application/json'); ok(em, 'Downloaded.'); } catch (e) { fail(em, say(e)); } } }, 'Export'));
    }).catch((e) => box.replaceChildren(el('p', { class: 'hint' }, say(e))));
  }
  // ACC107
  const rm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Your requests'), o.requests.length ? el('div', { class: 'list' }, ...o.requests.map((q) => el('div', { class: 'li', style: 'display:block' },
    el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, (REQ_KIND[q.kind] || q.kind) + ' · ' + q.id), el('span', { class: 'chip ' + (q.status === 'completed' ? 'ok' : q.status === 'rejected' ? 'off' : '') }, REQ_STATUS[q.status] || q.status)),
    el('div', { class: 'hint', style: 'margin:2px 0' }, 'Sent ' + when(q.createdAtMs) + (q.forChild ? ' · for your child' : '') + (q.route === 'with-school' ? ' · handled with the school' : '') + (['received', 'verified', 'in-progress'].includes(q.status) ? ' · AZIZ answers by ' + formatDate(q.dueAtMs) + (q.overdue ? ' (late: AZIZ will tell you why)' : '') : '')),
    ...q.events.filter((e) => e.note).map((e) => el('div', { class: 'hint', style: 'margin:0' }, (REQ_STATUS[e.status] || e.status) + ' ' + when(e.atMs) + ': ' + e.note)),
    q.canWithdraw ? el('button', { type: 'button', onclick: async () => { if (!confirm('Withdraw this request?')) return; try { await acd({ action: 'withdraw', id: q.id }); render(); } catch (e) { fail(rm, say(e)); } } }, 'Withdraw') : null))) : el('p', { class: 'hint' }, 'No requests yet.'), rm));
  // ACC105-ACC106
  const im = o.impact; const xm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Close your account'),
    el('p', {}, 'What goes:'), el('ul', { class: 'checks', style: 'display:block' }, ...im.removes.map((x) => el('li', {}, '✕ ' + x))),
    el('p', {}, 'What stays (it belongs to the school or is needed by law):'), el('ul', { class: 'checks', style: 'display:block' }, ...[...im.keeps, 'Invoices, payments and audit records, as the law needs.'].map((x) => el('li', {}, '• ' + x))),
    im.blockers.length ? el('div', {}, ...im.blockers.map((b) => el('p', { class: 'msg err' }, b))) : el('div', { class: 'row' },
      el('button', { type: 'button', class: 'ruby', onclick: async () => {
        const why = el('input', { maxlength: '200', 'aria-label': 'Reason' });
        if (!(await confirmBox(['Ask AZIZ to delete your account?', 'AZIZ checks it is you and which records the law needs kept, then deletes your personal account within 30 days. You can withdraw the request until AZIZ starts.', field('Why (optional)', why)], 'I understand what goes and what stays.'))) return;
        try { await acdSensitive({ action: 'deletionRequest', confirmed: true, reason: why.value }); ok(xm, 'Sent. Its progress shows under Your requests.'); setTimeout(render, 1200); } catch (e) { fail(xm, say(e)); } } }, 'Ask to delete my account'),
      el('button', { type: 'button', onclick: async () => {
        if (!(await confirmBox(['Switch your account off now?', 'You are signed out everywhere at once and cannot sign in. Nothing is deleted. To come back, write to AZIZ support from your sign-in email; support checks it is you first.'], 'I want to switch my account off now.'))) return;
        try { await acdSensitive({ action: 'deactivate', confirmed: true }); ok(xm, 'Your account is switched off. Signing you out.'); setTimeout(() => signOut(auth).finally(() => location.assign('/')), 1800); } catch (e) { fail(xm, say(e)); } } }, 'Switch my account off')), xm));
  return out;
}

// ---------- Privacy and legal (ACC112-ACC119) ----------
async function privacyView() {
  const [l, o] = await Promise.all([acd({ action: 'legal' }), acd({ action: 'overview' })]); const out = [el('p', { class: 'lead' }, 'The policies AZIZ works by, what you accepted, and how to raise a privacy problem.')];
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Policies'), el('div', { class: 'list' }, ...l.policies.map((p) => el('div', { class: 'li', style: 'display:block' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('a', { href: p.url, target: '_blank', rel: 'noopener' }, p.name), el('span', { class: 'hint', style: 'margin:0' }, (p.version ? 'Version ' + p.version + ' · ' : '') + 'updated ' + p.updated)), p.note ? el('div', { class: 'hint', style: 'margin:2px 0 0' }, p.note) : null))),
    el('p', { class: 'hint' }, l.language)));
  // ACC116-ACC117: only acceptances AZIZ recorded; anything not accepted yet (or an older version) can be accepted here, after reading.
  const acceptRow = (a) => {
    const t1 = el('input', { type: 'checkbox' }); const t2 = el('input', { type: 'checkbox' }); const am = msg();
    const btn = el('button', { type: 'button', class: 'gold', disabled: true, onclick: async () => {
      btn.disabled = true; try {
        if (a.personal) await acd({ action: 'acceptPolicies', terms: true, privacy: true, termsVersion: l.versions.terms, privacyVersion: l.versions.privacy });
        else await plain('acceptSchoolConsent')({ schoolId: a.schoolId, terms: true, privacy: true, termsVersion: l.versions.terms, privacyVersion: l.versions.privacy });
        ok(am, 'Accepted. Thank you.'); setTimeout(render, 1000); } catch (e) { btn.disabled = false; fail(am, say(e)); } } }, 'Accept');
    const upd = () => { btn.disabled = !(t1.checked && t2.checked); }; t1.addEventListener('change', upd); t2.addEventListener('change', upd);
    return el('div', { style: 'margin-top:8px' }, el('label', { style: 'display:flex;gap:8px;align-items:center;margin:4px 0' }, t1, el('span', {}, 'I have read and accept the ', el('a', { href: '/terms', target: '_blank', rel: 'noopener' }, 'Terms and Conditions'), ' (version ' + l.versions.terms + ')')),
      el('label', { style: 'display:flex;gap:8px;align-items:center;margin:4px 0' }, t2, el('span', {}, 'I have read and accept the ', el('a', { href: '/privacy-policy', target: '_blank', rel: 'noopener' }, 'Privacy Policy'), ' (version ' + l.versions.privacy + ')')),
      a.personal ? null : el('p', { class: 'hint', style: 'margin:2px 0' }, 'As owner, you accept for ' + a.place + '.'), btn, am);
  };
  out.push(el('div', { class: 'card' }, el('h3', {}, 'What you accepted'), el('div', { class: 'list' }, ...l.accepted.map((a) => el('div', { class: 'li', style: 'display:block' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, a.place + ' · ' + a.scope), el('span', { class: 'chip ' + (a.current ? 'ok' : 'off') }, a.pending ? 'Not accepted yet' : a.current ? 'Accepted' : 'A newer version is out')),
    a.pending ? null : el('div', { class: 'hint', style: 'margin:2px 0 0' }, 'Terms ' + (a.terms || '—') + ' · Privacy ' + (a.privacy || '—') + (a.atMs ? ' · accepted ' + when(a.atMs) : '')),
    a.student ? el('div', { class: 'hint', style: 'margin:2px 0 0' }, a.note) : a.current ? null : (a.personal || a.canAccept ? acceptRow(a) : null)))),
    el('p', { class: 'hint' }, 'Only acceptances AZIZ recorded are shown, with the version and time. Current versions: terms ' + l.versions.terms + ', privacy ' + l.versions.privacy + '. When AZIZ updates them, you are asked to accept again here.')));
  // LC-035: an important change that is coming is announced here until it takes effect.
  for (const n of (l.notices || [])) out.splice(1, 0, el('div', { class: 'card', style: 'border-color:var(--gold,#c9a24a)' }, el('h3', {}, 'Coming on ' + new Date(n.effectiveAtMs).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) + ': a new ' + n.name),
    el('p', {}, 'Version ' + n.version + ' changes rights or duties, so you will be asked to accept it from that date. '), el('a', { href: n.type === 'terms' ? '/terms?version=next' : '/' + (n.type === 'refund' ? 'refund-policy' : n.type === 'delivery' ? 'delivery-policy' : 'privacy-policy') + '?version=next', target: '_blank', rel: 'noopener' }, 'Read it now')));
  // LC-018 and LC-019: what each place still needs from this person. Nothing is ticked for them; a student sees nothing here.
  const needRow = (w, it) => {
    const tick = el('input', { type: 'checkbox' }); const nm = msg();
    const label = it.type === 'guardian' ? 'I am this child\'s parent or legal guardian, and I authorise ' + w.name + ' to give my child an AZIZ account and use it for school work.'
      : 'I have read and accept the ' + it.name + ' for ' + w.name + ' (version ' + it.acceptanceKey + ').';
    const btn = el('button', { type: 'button', class: 'gold', disabled: true, onclick: async () => { btn.disabled = true;
      try { const r = await acd({ action: 'policyAccept', key: w.key, type: it.type, ticked: true, acceptanceKey: it.acceptanceKey, source: 'web' }); ok(nm, r.already ? 'This was already recorded.' : 'Recorded. Thank you.'); setTimeout(render, 1000); }
      catch (e) { btn.disabled = false; fail(nm, say(e)); } } }, it.type === 'guardian' ? 'Authorise' : 'Accept');
    tick.addEventListener('change', () => { btn.disabled = !tick.checked; });
    return el('div', { class: 'li', style: 'display:block' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, w.name + ' · ' + it.name), el('span', { class: 'chip ' + (it.done ? 'ok' : 'off') }, it.done ? (it.type === 'guardian' ? 'Authorised' : 'Accepted') + (it.atMs ? ' ' + when(it.atMs) : '') : 'Needed')),
      it.done ? null : el('div', { style: 'margin-top:8px' }, it.url ? el('p', { class: 'hint', style: 'margin:2px 0' }, el('a', { href: it.url, target: '_blank', rel: 'noopener' }, 'Read the ' + it.name)) : null,
        el('label', { style: 'display:flex;gap:8px;align-items:flex-start;margin:4px 0' }, tick, el('span', {}, label)), btn, nm));
  };
  if ((l.needs || []).length) out.push(el('div', { class: 'card' }, el('h3', {}, 'For your places'), el('p', { class: 'hint' }, 'An owner accepts for the institution; a parent authorises for their child. Each is recorded with the version and the time.'),
    el('div', { class: 'list' }, ...l.needs.flatMap((w) => w.items.map((it) => needRow(w, it))))));
  // ACC118
  const gm = msg(); const gsel = placeSelect(o.workspaces, true); const gtext = el('textarea', { rows: '4', maxlength: '500', 'aria-label': 'The problem' }); const gok = el('input', { type: 'checkbox', id: 'g-ok' });
  const student = (o.workspaces || []).some((w) => w.kind === 'family' && w.role === 'student');
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Privacy complaint'), el('p', { class: 'hint' }, 'Something about your personal data does not look right? This goes only to the people at AZIZ who handle privacy. They answer within ' + l.grievanceDays + ' days.'),
    field('About', gsel), field('What happened', gtext), student ? el('label', { for: 'g-ok', style: 'display:flex;gap:8px;align-items:center' }, gok, 'My parent or guardian knows about this complaint') : null,
    el('button', { type: 'button', onclick: async () => { try { await acd({ action: 'grievance', key: gsel.value, summary: gtext.value, guardianAware: gok.checked }); ok(gm, 'Sent. Its progress shows in Data controls under Your requests.'); gtext.value = ''; } catch (e) { fail(gm, say(e)); } } }, 'Send complaint'),
    el('p', { class: 'hint' }, 'You can also write to ', el('a', { href: 'mailto:' + l.support }, l.support), '.'), gm));
  // ACC119
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Cookies and tracking'), el('p', {}, 'AZIZ uses no advertising, analytics or tracking cookies, so there is nothing optional to switch off.'),
    el('p', { class: 'hint' }, 'What AZIZ keeps in this browser, only so it works: your sign-in, a private number for this device (for Devices and sessions), your theme and language, and the phone-notification address if you switched those on.'),
    el('p', { class: 'hint' }, 'If AZIZ ever adds optional tracking, it stays off until you agree here.')));
  return out;
}

// ---------- AZIZ One (ACC120-ACC129, website side) ----------
async function azizOneView() {
  const [a, o] = await Promise.all([acd({ action: 'app' }), acd({ action: 'overview' })]); const out = [el('p', { class: 'lead' }, a.name + ' is the AZIZ Android app for owners, staff, parents and students.')];
  const roles = (o.workspaces || []).map((w) => w.kind === 'family' ? (w.role === 'student' ? 'student' : 'parent') : w.kind === 'school' ? w.role : w.kind);
  const roleLine = roles.includes('owner') ? 'Run your school from your phone: attendance, fees and notices in one place.' : roles.includes('teacher') ? 'Take attendance and post homework from your phone.' : roles.includes('parent') ? 'See your child\'s attendance, homework, results and fees on your phone.' : roles.includes('student') ? 'See your homework, timetable and results on your phone.' : 'Your schools and centres on your phone.';
  const STATUS = { 'coming-soon': 'Coming soon', beta: 'In testing', available: 'Available' };
  const left = el('b', { 'aria-live': 'off' }); const offset = a.serverNowMs - Date.now();
  // ACC121: one date set by AZIZ; the page counts down locally from it and never asks the server every second.
  const tick = () => { const ms = a.launchMs - (Date.now() + offset); if (!left.isConnected && tick.started) { clearInterval(tick.t); return; } tick.started = true; if (ms <= 0) { left.textContent = a.status === 'available' ? '' : 'The launch time has passed. The download appears here once AZIZ releases the app.'; clearInterval(tick.t); return; } const d = Math.floor(ms / 86400000); const h = Math.floor(ms / 3600000) % 24; const m = Math.floor(ms / 60000) % 60; const s = Math.floor(ms / 1000) % 60; left.textContent = d + ' days ' + h + ' h ' + m + ' min ' + s + ' s'; };
  out.push(el('div', { class: 'card' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('h3', {}, a.name), el('span', { class: 'chip ' + (a.status === 'available' ? 'ok' : '') }, STATUS[a.status])), el('p', {}, roleLine),
    a.launchMs && a.status !== 'available' ? el('p', {}, 'Opens on ' + formatDate(a.launchMs) + ' · ' + formatTime(a.launchMs) + ': ', left) : a.status !== 'available' ? el('p', { class: 'hint' }, 'The launch date has not been announced yet.') : null,
    a.url ? el('a', { class: 'chip ok', href: a.url, target: '_blank', rel: 'noopener' }, 'Get it on Google Play') : el('p', { class: 'hint' }, 'The download link appears here only when AZIZ releases the app on Google Play.'),
    el('p', { class: 'hint' }, 'A preview of the app with made-up data will be shown here when AZIZ publishes one.'),
    a.admin && !a.launchMs ? el('p', { class: 'msg' }, 'You are the Super Admin: set the countdown in Super Admin → Legal and privacy → Legal & Compliance → business details, field "AZIZ One launch date and time", then publish. ', el('a', { href: '/admin#/legal' }, 'Open it')) : null));
  if (a.launchMs && a.status !== 'available') { tick(); tick.t = setInterval(tick, 1000); }
  // ACC123
  const em = msg(); const ea = el('input', { type: 'checkbox', id: 'one-ea', checked: o.consents.earlyAccess ? true : null });
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Early access'), el('label', { for: 'one-ea', style: 'display:flex;gap:8px;align-items:center' }, ea, 'Tell me first when ' + a.name + ' opens'),
    el('p', { class: 'hint' }, 'Only your choice is kept, with your account. Nothing about children is asked or stored.'),
    el('button', { type: 'button', onclick: async () => { try { await acd({ action: 'consentSave', consents: { marketing: o.consents.marketing, earlyAccess: ea.checked } }); o.consents.earlyAccess = ea.checked; ok(em, 'Saved.'); } catch (e) { fail(em, say(e)); } } }, 'Save'), em));
  // ACC124 and ACC128
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Phones with ' + a.name), a.mobiles.length ? el('div', { class: 'list' }, ...a.mobiles.map((m) => el('div', { class: 'li' }, el('span', {}, m.label), el('span', { class: 'hint', style: 'margin:0' }, (m.version ? 'App ' + m.version + ' (reported by the phone' + (m.versionAtMs ? ', ' + formatDate(m.versionAtMs) : '') + ') · ' : '') + 'last used ' + when(m.lastMs))))) : el('p', { class: 'hint' }, 'No phone has signed in with ' + a.name + ' yet.'),
    el('p', { class: 'hint' }, 'To sign a phone out, use ', el('a', { href: '#devices' }, 'Devices and sessions'), '.')));
  // ACC125-ACC127
  out.push(el('div', { class: 'card' }, el('h3', {}, 'App PIN and fingerprint'), el('p', {}, 'In the app you can set a short app PIN and use your fingerprint or face to open it.'),
    el('ul', { class: 'checks', style: 'display:block' }, el('li', {}, '• The app PIN is set, changed and reset only on the phone, after you sign in again with your password. It never comes to this website and AZIZ never stores it.'),
      el('li', {}, '• Fingerprint and face are checked by Android itself. AZIZ never receives or stores a fingerprint or face picture; the phone only tells the app yes or no.'),
      el('li', {}, '• If your phone has no fingerprint or face unlock, use the app PIN or your password.')),
    el('p', { class: 'hint' }, 'Your theme, language, date and time format and notification choices are kept with your account, so the app can use the same ones. Settings that protect one phone (app PIN, fingerprint) stay on that phone.')));
  return out;
}


// ---------- Help and support (ACC130-ACC137) ----------
const supPlain = httpsCallable(fns, 'accountSupport'); const sup = async (data) => (await supPlain(data)).data;
const TICKET_STATUS = { open: 'Waiting for AZIZ', assigned: 'AZIZ is working on it', waiting: 'AZIZ replied: waiting for you', resolved: 'Solved', closed: 'Closed' };
function diagnostics() {
  const ua = navigator.userAgent || ''; const b = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return { browser: b + (os ? ' on ' + os : ''), screen: screen.width + 'x' + screen.height, page: location.pathname + location.hash, language: navigator.language || '', timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || '', online: navigator.onLine !== false };
}
// A quiet live count, so the limit is visible before it is reached (not read out on every key).
function counter(box, max) { const c = el('p', { class: 'hint', style: 'margin:2px 0 8px;text-align:right' }, '0 / ' + max); box.addEventListener('input', () => { c.textContent = box.value.length + ' / ' + max; }); return c; }
async function helpView() {
  const r = await sup({ action: 'mine' }); const ws = (data && data.workspaces) || [];
  const roles = new Set(ws.map((w) => (w.kind === 'family' ? (w.relation === 'student' ? 'student' : 'parent') : w.kind === 'school' ? (w.role === 'owner' ? 'owner' : 'staff') : w.kind)));
  const out = [el('p', { class: 'lead' }, 'Answers to common questions, and a direct line to the AZIZ team that you can follow here.')];
  // ACC130: help by topic, for the roles this person has.
  const topics = [
    ['Your account', [['#profile', 'Change your name, photo or mobile'], ['#security', 'Change your password or turn on two-step sign-in'], ['#devices', 'See and sign out devices'], ['#notifications', 'Choose what you hear about'], ['#data', 'Download your data or close your account']]],
    ...(roles.has('owner') ? [['Running your school', [['#subscription', 'Your plan, limits and renewal'], ['#billing', 'Pay a bill, download invoices and receipts'], ['/features', 'What each part of AZIZ does'], ['/pricing', 'Plans and prices']]]] : []),
    ...(roles.has('parent') || roles.has('student') ? [['Parents and students', [['#workspaces', 'Open your school'], ['#notifications', 'Phone notifications for notices and fees'], ['/privacy-policy', 'How your data is protected']]]] : []),
    ...(roles.has('tuition') || roles.has('coaching') ? [['Tuition and coaching', [['#subscription', 'What your free plan includes'], ['/features', 'What AZIZ does for tuition and coaching']]]] : []),
    ['Policies', [['/terms', 'Terms and Conditions'], ['/privacy-policy', 'Privacy Policy'], ['/refund-policy', 'Refund and Cancellation Policy'], ['/security', 'How AZIZ keeps data safe']]]];
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Help centre'), el('div', { class: 'grid' }, ...topics.map(([t, links]) => el('div', {}, el('b', {}, t), el('ul', { class: 'checks', style: 'display:block' }, ...links.map(([h, l]) => el('li', {}, el('a', h.startsWith('#') ? { href: h } : { href: h, target: '_blank', rel: 'noopener' }, l))))))),
    el('p', { class: 'hint' }, 'Help is in English for now.')));
  // ACC131, ACC134-ACC137
  const m = msg(); const cat = el('select', { 'aria-label': 'What it is about' }, ...r.categories.map(([k, l]) => el('option', { value: k }, l)));
  const place = el('select', { 'aria-label': 'Which place' }, el('option', { value: '' }, 'Not about one place'), ...ws.filter((w) => w.kind !== 'admin').map((w) => el('option', { value: w.key }, w.name)));
  const subj = el('input', { maxlength: '120' }); const body = el('textarea', { rows: '5', maxlength: '3000' }); const ref = el('input', { maxlength: '60', placeholder: 'INV-... or pay_...' });
  const share = el('input', { type: 'checkbox', id: 'h-diag' }); const refBox = field('Bill number or Razorpay payment id (optional)', ref, 'Never type a card number, PIN, OTP or password. AZIZ never needs them.');
  const diagBox = el('label', { for: 'h-diag', style: 'display:flex;gap:8px;align-items:center' }, share, 'Share basic facts about this browser to help fix it (browser, screen size, page, language, time zone)');
  const sync = () => { refBox.hidden = !['billing', 'refund'].includes(cat.value); diagBox.hidden = cat.value !== 'technical'; }; cat.addEventListener('change', sync); sync();
  // One click sends once: a new one-time key per press, so a retried request is never saved twice.
  const go = el('button', { type: 'button', class: 'gold' }, 'Send');
  go.addEventListener('click', async () => {
    go.disabled = true; const key = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(36).slice(2)).replace(/[^A-Za-z0-9-]/g, '');
    try { const x = await sup({ action: 'submit', category: cat.value, place: place.value, key, subject: subj.value, message: body.value, reference: refBox.hidden ? '' : ref.value, shareDiagnostics: !diagBox.hidden && share.checked, diagnostics: diagnostics() });
      ok(m, 'Sent. Your reference is ' + x.ref + '. A copy is on its way to your email.'); subj.value = body.value = ref.value = ''; setTimeout(render, 1500); } catch (e) { fail(m, say(e)); } finally { go.disabled = false; } });
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Ask AZIZ'), el('p', { class: 'hint' }, 'For a problem, a bill question, a demonstration or an idea. The team replies here and by email.'),
    el('div', { class: 'grid' }, field('What it is about', cat), field('Which place', place)), field('Subject', subj), field('Your message', body), counter(body, 3000), refBox, diagBox, go, m));
  // ACC132-ACC133
  const rm = msg();
  out.push(el('div', { class: 'card' }, el('h3', {}, 'My requests'), r.items.length ? el('div', { class: 'list' }, ...r.items.map((t) => {
    const reply = el('textarea', { rows: '3', maxlength: '3000', 'aria-label': 'Add a message to ' + t.ref }); const send = el('button', { type: 'button', onclick: async () => { try { await sup({ action: 'reply', ref: t.ref, text: reply.value }); ok(rm, 'Added to ' + t.ref + '.'); setTimeout(render, 900); } catch (e) { fail(rm, say(e)); } } }, 'Add message');
    return el('details', { class: 'li', style: 'display:block' }, el('summary', { style: 'cursor:pointer' }, el('b', {}, t.ref + ' · ' + t.subject), ' ', el('span', { class: 'chip ' + (t.status === 'resolved' || t.status === 'closed' ? 'ok' : t.status === 'waiting' ? 'off' : '') }, TICKET_STATUS[t.status] || t.status)),
      el('div', { class: 'hint', style: 'margin:4px 0' }, t.categoryLabel + ' · sent ' + when(t.createdAtMs) + (t.reference ? ' · ' + t.reference : '')),
      el('ol', { style: 'margin:6px 0;padding-left:18px' }, ...t.events.map((e) => el('li', { style: 'margin:4px 0' }, el('span', { class: 'hint', style: 'margin:0' }, when(e.atMs) + ' · '), e.type === 'status' ? 'Status: ' + (TICKET_STATUS[e.status] || e.status) : e.type === 'created' ? 'Request received' : el('span', {}, el('b', {}, e.byCustomer ? 'You: ' : 'AZIZ: '), el('span', { style: 'white-space:pre-wrap' }, e.text))))),
      t.status === 'closed' ? el('p', { class: 'hint' }, 'Closed. Send a new request if you need more help and mention ' + t.ref + '.') : el('div', {}, reply, counter(reply, 3000), send));
  })) : el('p', { class: 'hint' }, 'No requests yet.'), rm));
  out.push(el('div', { class: 'card' }, el('h3', {}, 'Other ways to reach AZIZ'), el('p', {}, 'Email ', el('a', { href: 'mailto:support@azizschoolmanagementsystem.com' }, 'support@azizschoolmanagementsystem.com'), ' or call ', el('a', { href: 'tel:+919242298694' }, '+91 92422 98694'), '.'),
    el('p', { class: 'hint' }, 'AZIZ never asks for your password, OTP, card PIN, CVV or UPI PIN, by phone, email or here.')));
  return out;
}
