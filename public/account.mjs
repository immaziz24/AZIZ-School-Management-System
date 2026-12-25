// AZIZ Account Centre page (/account), Mark 01: Personal profile (ACC001-ACC012), General (ACC013-ACC022) and Personalization
// (ACC023-ACC032) for every role. All saves go through the accountCentre server function; email changes use Firebase's own
// verified flow (the person types their own password to confirm). Later marks fill the other sections; until then they say so
// plainly and link to what already exists.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, signOut, sendEmailVerification, verifyBeforeUpdateEmail, reauthenticateWithCredential, reauthenticateWithPopup, EmailAuthProvider, GoogleAuthProvider } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { adopt, readPrefs, startPrefs, formatDate, formatTime, THEME_VARS } from './prefs-apply.mjs?v=pa1-1';
import { mountAccountMenu } from './account-menu.mjs?v=am2-1';
import { startSessionPolicy, openDevices } from './session-policy.mjs?v=sp-3';

const auth = getAuth(app);
const api = httpsCallable(getFunctions(app, 'asia-south1'), 'accountCentre');
const call = async (data) => (await api(data)).data;
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false && c !== '') n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const say = (e) => String((e && e.message) || 'Something went wrong. Please try again.').replace(/^functions\//, '').replace(/^Firebase: /, '').replace(/ \(auth\/[a-z-]+\)\.?$/, '.');
const msg = () => el('p', { class: 'msg', role: 'status', 'aria-live': 'polite' });
const ok = (m, t) => { m.className = 'msg ok'; m.textContent = t; };
const fail = (m, t) => { m.className = 'msg err'; m.textContent = t; };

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

function nav() {
  const box = $('#cats');
  box.replaceChildren(...SECTIONS.map(([id, label, mark]) => el('a', { href: '#' + id, 'aria-current': id === current ? 'page' : null }, label, mark > 1 ? el('span', { class: 'm' }, 'Mark 0' + mark) : null)));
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
  const mark = SECTIONS.find((s) => s[0] === id)[2]; const box = [el('div', { class: 'card' }, el('p', {}, 'This section is built in Mark 0' + mark + ' of the Account Centre.'), el('p', { class: 'hint' }, 'Until then, here is what already works:'))];
  const links = { devices: [el('button', { type: 'button', onclick: () => openDevices() }, 'Open devices and sessions')],
    workspaces: [(data.workspaces || []).length ? el('div', { class: 'list' }, ...data.workspaces.map((w) => el('div', { class: 'li' }, el('div', {}, el('b', {}, w.name), el('div', { class: 'hint', style: 'margin:0' }, w.roleName || '')), el('a', { href: w.url }, 'Open')))) : el('p', { class: 'hint' }, 'No workspaces yet.')],
    privacy: [el('div', { class: 'list' }, ...[['/privacy-policy', 'Privacy Policy'], ['/terms', 'Terms and Conditions'], ['/refund-policy', 'Refund and Cancellation Policy'], ['/delivery-policy', 'Digital Service Delivery Policy']].map(([h, l]) => el('a', { class: 'li', href: h }, l)))],
    help: [el('p', {}, 'Email ', el('a', { href: 'mailto:support@azizschoolmanagementsystem.com' }, 'support@azizschoolmanagementsystem.com'), ' or call ', el('a', { href: 'tel:+919242298694' }, '+91 92422 98694'), '.')],
    subscription: [el('p', { class: 'hint' }, 'A school owner sees the plan in the Account menu of the school app ("Upgrade plan"). Tuition and coaching plans are in their own Settings.')],
    billing: [el('p', { class: 'hint' }, 'School owners: Plan and billing in the school app shows invoices and payments.')] };
  box[0].append(...(links[id] || [el('p', { class: 'hint' }, 'Nothing here yet.')]));
  return box;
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
