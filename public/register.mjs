// Free Tuition & Coaching registration (Phase 1). The browser only collects and sends the form; the server checks everything, picks
// the plan and role, and writes the records. Passwords go to Firebase Authentication only: they are never saved in the browser
// storage or in the database.
import { app } from './firebase-client.mjs';
import { getAuth, onAuthStateChanged, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile, signOut }
  from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const auth = getAuth(app);
const gateway = httpsCallable(getFunctions(app, 'asia-south1'), 'institutionApi');
const call = async (name, data) => (await gateway({ fn: name, args: data || {} })).data;
const root = document.querySelector('#app');
const STORE = 'aziz-free-registration';
// Exam Hub Mark 01 (W003/W004): /tuition-teacher and /coaching-centre each open their own form straight away (body data-reg-type);
// the account-type chooser is never shown there, and "the other type" is a link to the other page.
const FIXED = ['tuition', 'coaching'].includes(document.body.dataset.regType) ? document.body.dataset.regType : '';
// Mark 02 (W013): /coaching-centre?activate=1 lets a signed-in tuition-first owner add their one Coaching Centre to the same login,
// with no new email or password. The server decides whether this login may (coaching-first and exam-first logins are refused).
const ACTIVATE = FIXED === 'coaching' && new URLSearchParams(location.search).get('activate') === '1';
const stepsOf = (type) => (ACTIVATE && auth.currentUser ? FIELDS[type].map((st) => ({ ...st, fields: st.fields.filter((f) => f.key !== 'email' && f.key !== 'password') })) : FIELDS[type]);
const OTHER = { tuition: ['/coaching-centre', 'Running a centre with staff? Coaching Centre form'], coaching: ['/tuition-teacher', 'Teaching on your own? Tuition Teacher form'] };
const CLASSES = ['Nursery', 'KG 1', 'KG 2', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12', 'College / Other'];
const SUBJECTS = ['English', 'Bengali', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'Accountancy', 'Commerce', 'Economics', 'Reasoning', 'General Knowledge'];
const STATES = ['Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal'].map((x) => [x, x]);
const MODES = [['offline', 'Offline'], ['online', 'Online'], ['hybrid', 'Hybrid']];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9][0-9 -]{6,17}$/;

const h = (tag, attrs = {}, ...kids) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === undefined || v === null || v === false) continue; if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v); }
  for (const kid of kids.flat()) if (kid !== undefined && kid !== null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  return el;
};

// Field lists. Each step is a list of fields; the server repeats every check.
const FIELDS = {
  // Tuition uses its own one-page form (drawTuition below). The Coaching Centre steps stay exactly as they were.
  coaching: [
    { title: 'Account details', fields: [
      { key: 'centreName', label: 'Coaching centre name', type: 'text', req: true, min: 2 },
      { key: 'ownerName', label: 'Owner name', type: 'text', req: true, min: 2 },
      { key: 'email', label: 'Email address', type: 'email', req: true, help: 'We send a link to confirm it.' },
      { key: 'mobile', label: 'Mobile number', type: 'tel', req: true, help: 'With country code, for example +91 98300 12345.' },
      { key: 'password', label: 'Password', type: 'password', req: true },
    ] },
    { title: 'Centre profile', fields: [
      { key: 'addr1', label: 'Address line 1', type: 'text', req: true, min: 4, max: 90, ac: 'address-line1', help: 'Shop, building or house number and street.' },
      { key: 'addr2', label: 'Address line 2', type: 'text', max: 60, ac: 'address-line2', help: 'Area, locality or landmark. Optional.' },
      { key: 'city', label: 'Town / City', type: 'text', req: true, min: 2, max: 40, ac: 'address-level2' },
      { key: 'state', label: 'State', type: 'select', options: STATES, req: true },
      { key: 'pin', label: 'PIN code', type: 'text', req: true, ac: 'postal-code', pattern: /^[1-9][0-9]{5}$/, msg: 'Enter a six-digit PIN code.' },
      { key: 'establishmentYear', label: 'Establishment year', type: 'number', help: 'Optional.' },
      { key: 'teacherEstimate', label: 'Number of teachers', type: 'number', help: 'Optional estimate. It does not change your limits.' },
      { key: 'studentEstimate', label: 'Number of students', type: 'number', help: 'Optional estimate. It does not change your limits.' },
    ] },
    { title: 'Academic setup', fields: [
      { key: 'classes', label: 'Classes offered', type: 'multi', options: CLASSES, req: true },
      { key: 'subjects', label: 'Subjects offered', type: 'multi', options: SUBJECTS, custom: true, req: true },
      { key: 'teachingMode', label: 'Teaching mode', type: 'select', options: MODES, req: true },
      { key: 'termsAccepted', label: 'I accept the Terms and the Privacy policy', type: 'terms', req: true },
    ] },
  ],
};
// Free plan numbers. The defaults below are replaced by the live numbers the Super Admin set, as soon as the page loads them.
const PLAN = { tuition: { features: 20, activeStudents: 25, batches: 10, extraTeachers: 0, storageMb: 10 }, coaching: { features: 30, activeStudents: 150, batches: 20, extraTeachers: 5, storageMb: 50 } };
const PLAN_NOTE = {
  get tuition() { const p = PLAN.tuition; return 'Free plan: ' + p.features + ' features, up to ' + p.activeStudents + ' active students, ' + p.batches + ' batches, ' + p.storageMb + ' MB of files, AZIZ branding on receipts.'; },
  get coaching() { const p = PLAN.coaching; return 'Free plan: ' + p.features + ' features, up to ' + p.activeStudents + ' active students, ' + p.extraTeachers + ' extra teachers, ' + p.batches + ' batches, ' + p.storageMb + ' MB of files, AZIZ branding on receipts.'; },
};

const S = { view: 'choose', type: '', step: 0, values: {}, password: '', errors: {}, busy: false, note: '', cool: 0 };

const saveValues = (uid) => { try { const v = { ...S.values }; delete v.password; localStorage.setItem(STORE, JSON.stringify({ uid, type: S.type, values: v })); } catch { /* storage may be blocked */ } };
const loadValues = (uid) => { try { const d = JSON.parse(localStorage.getItem(STORE) || 'null'); return d && d.uid === uid && ['tuition', 'coaching'].includes(d.type) ? d : null; } catch { return null; } };
const clearValues = () => { try { localStorage.removeItem(STORE); } catch { /* ignore */ } };

function fieldError(f, v) {
  const val = v[f.key];
  if (f.type === 'terms') return val === true ? '' : 'Accept the terms and privacy policy to continue.';
  if (f.type === 'multi') return (Array.isArray(val) && val.length) ? '' : 'Choose at least one.';
  const t = typeof val === 'string' ? val.trim() : (val ?? '');
  if (f.req && t === '') return f.label + ' is required.';
  if (t === '') return '';
  if (f.key === 'email' && !EMAIL.test(t)) return 'Enter a valid email address.';
  if (f.key === 'mobile' && !PHONE.test(t)) return 'Enter a mobile number with country code.';
  if (f.key === 'password' && String(t).length < 8) return 'Use at least 8 characters.';
  if (f.min && String(t).length < f.min) return f.label + ' is too short.';
  if (f.max && String(t).length > f.max) return f.label + ' is too long.';
  if (f.pattern && !f.pattern.test(String(t))) return f.msg || 'Check this value.';
  if (f.type === 'number' && (!Number.isInteger(Number(t)) || Number(t) < 0)) return 'Enter a whole number.';
  return '';
}

function draw() {
  root.replaceChildren();
  if (FIXED && S.view === 'choose') { S.type = FIXED; S.step = 0; S.view = FIXED === 'tuition' ? 'tform' : 'form'; }
  if (ACTIVATE && !auth.currentUser) { root.append(h('div', { class: 'card formcard' }, h('h3', {}, 'Add a Coaching Centre to your tuition account'),
    h('p', {}, 'Sign in with your tuition login first. Your Coaching Centre is added to the same login, with no new email or password.'),
    h('div', { class: 'actions' }, h('a', { class: 'btn gold-bg', href: '/login?next=' + encodeURIComponent('/coaching-centre?activate=1') }, 'Sign in to continue')))); return; }
  if (ACTIVATE && S.view === 'form' && S.step === 0 && !S.values.ownerName && auth.currentUser) S.values.ownerName = auth.currentUser.displayName || '';
  document.body.classList.toggle('tuition-mode', S.type === 'tuition' && S.view !== 'choose');
  if (S.type === 'tuition' && S.lastView !== S.view) { try { window.scrollTo({ top: 0 }); } catch { /* ignore */ } } S.lastView = S.view;
  if (S.view === 'choose') return drawChoose();
  if (S.view === 'tform') return drawTuition();
  if (S.view === 'form') return drawForm();
  if (S.view === 'verify') return drawVerify();
  if (S.view === 'progress') return drawProgress();
}

function drawChoose() {
  const card = (type, tag, title, lines) => h('button', { type: 'button', class: 'card', onclick: () => { S.type = type; S.step = 0; S.values = { ...S.values }; S.errors = {}; S.note = ''; S.view = type === 'tuition' ? 'tform' : 'form'; draw(); window.scrollTo({ top: 0 }); } },
    h('span', { class: 'tag' }, tag), h('h3', {}, title), h('p', {}, lines[0]), h('ul', {}, lines.slice(1).map((x) => h('li', {}, x))));
  root.append(
    h('p', {}, h('a', { href: '/', style: 'text-decoration:underline' }, '← Back to home')),
    h('p', { class: 'notice' }, 'Already registered? ', h('a', { href: '/app', style: 'text-decoration:underline' }, 'Sign in'), ' with your email. Schools should use ', h('a', { href: '/app#signup', style: 'text-decoration:underline' }, 'Start free trial'), '.'),
    h('div', { class: 'pick' },
      card('tuition', 'Free · ' + PLAN.tuition.features + ' features', 'Tuition Teacher', ['For a teacher who runs their own tuition.', 'Students, batches and monthly fees', 'Partial payments and receipts', 'Attendance and monthly income summary']),
      card('coaching', 'Free · ' + PLAN.coaching.features + ' features', 'Coaching Centre', ['Everything in Tuition, plus a team.', 'Teachers with their own logins', 'Batch-wise fees, timetable and attendance', 'Exams, marks and announcements'])));
}

function drawForm() {
  const steps = stepsOf(S.type);
  const step = steps[S.step];
  const last = S.step === steps.length - 1;
  const form = h('form', { class: 'card formcard', novalidate: true, onsubmit: (e) => { e.preventDefault(); next(); } });
  form.append(h('ol', { class: 'steps-ind' }, steps.map((s, i) => h('li', { class: i === S.step ? 'on' : '', ...(i === S.step ? { 'aria-current': 'step' } : {}) }, (i + 1) + '. ' + s.title))));
  form.append(h('h3', {}, step.title));
  if (S.step === 0) form.append(h('p', { class: 'help' }, PLAN_NOTE[S.type]));
  for (const f of step.fields) form.append(fieldEl(f));
  form.append(h('p', { class: 'err', role: 'alert', id: 'form-err' }, S.note));
  form.append(h('div', { class: 'actions' },
    FIXED && S.step === 0 ? h('a', { class: 'btn', href: OTHER[FIXED][0] + location.search }, OTHER[FIXED][1]) : h('button', { type: 'button', class: 'btn', onclick: back }, 'Back'),
    h('button', { type: 'submit', class: 'btn gold-bg', disabled: S.busy }, S.busy ? 'Please wait.' : (last ? 'Create free account' : 'Continue'))));
  root.append(form);
  form.querySelector('input,select')?.focus({ preventScroll: true });
}

// ---------- Tuition Teacher: one-page sign-up ----------
// Only name, email, mobile, password and the terms. Classes, subjects, fees and branding are set up later from the dashboard checklist.
const DIAL = [['+91', 'India'], ['+880', 'Bangladesh'], ['+977', 'Nepal'], ['+975', 'Bhutan'], ['+94', 'Sri Lanka'], ['+971', 'UAE'], ['+966', 'Saudi Arabia'], ['+974', 'Qatar'],
  ['+965', 'Kuwait'], ['+968', 'Oman'], ['+973', 'Bahrain'], ['+65', 'Singapore'], ['+60', 'Malaysia'], ['+44', 'United Kingdom'], ['+1', 'USA / Canada'], ['+61', 'Australia']];
const TUITION_BENEFITS = () => ['Up to ' + PLAN.tuition.activeStudents + ' active students and ' + PLAN.tuition.batches + ' batches', 'Monthly fees, partial payments and receipts', 'Attendance and monthly income summary', 'Profile card, posters and receipt branding', 'Free forever. No card, no trial expiry'];
// Mobile number in one international form: +<country code><number>, digits only. India needs 10 digits starting 6 to 9.
export function intlNumber(dial, local) {
  const d = String(local || '').replace(/[\s()-]/g, '').replace(/^0+/, '');
  if (!/^[0-9]+$/.test(d)) return { error: 'Use digits only.' };
  if (dial === '+91') return /^[6-9][0-9]{9}$/.test(d) ? { value: '+91' + d } : { error: 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.' };
  return d.length >= 6 && d.length <= 14 ? { value: dial + d } : { error: 'Enter a valid mobile number.' };
}
export function passwordStrength(pw) {
  const p = String(pw || ''); if (!p) return { score: 0, label: '' };
  let n = 0; if (p.length >= 8) n += 1; if (p.length >= 12) n += 1; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n += 1; if (/[0-9]/.test(p)) n += 1; if (/[^A-Za-z0-9]/.test(p)) n += 1;
  if (p.length < 8) return { score: 1, label: 'Too short' };
  return n <= 2 ? { score: 2, label: 'Fair' } : n <= 3 ? { score: 3, label: 'Good' } : { score: 4, label: 'Strong' };
}
function drawTuition() {
  const v = S.values; if (!v.dial) v.dial = '+91';
  const err = (k) => h('p', { class: 'err', id: 't-' + k + '-err', role: 'alert' }, S.errors[k] || '');
  const described = (k) => (S.errors[k] ? 't-' + k + '-err' : undefined);
  const text = (k, label, type, opts = {}) => { const input = h('input', { type, id: 't-' + k, value: v[k] ?? '', autocomplete: opts.ac || 'off', maxlength: opts.max || undefined, placeholder: opts.ph || undefined,
    'aria-invalid': S.errors[k] ? 'true' : undefined, 'aria-describedby': described(k), oninput: () => { v[k] = input.value; } });
    return h('div', { class: 'tf' }, h('label', { for: 't-' + k }, label, opts.req ? h('span', { class: 'req' }, ' *') : h('span', { class: 'opt' }, ' (optional)')), input, opts.help ? h('p', { class: 'help' }, opts.help) : null, err(k)); };
  const dial = h('select', { id: 't-dial', 'aria-label': 'Country code', onchange: () => { v.dial = dial.value; } }, DIAL.map(([c, n]) => h('option', { value: c, selected: v.dial === c ? true : undefined }, c + ' ' + n)));
  const phone = h('input', { type: 'tel', id: 't-mobile', inputmode: 'tel', autocomplete: 'tel-national', value: v.mobileLocal ?? '', maxlength: 16, placeholder: '98300 12345',
    'aria-invalid': S.errors.mobile ? 'true' : undefined, 'aria-describedby': described('mobile'), oninput: () => { v.mobileLocal = phone.value; } });
  const pw = h('input', { type: 'password', id: 't-password', autocomplete: 'new-password', value: S.password, minlength: 8, 'aria-invalid': S.errors.password ? 'true' : undefined, 'aria-describedby': 't-pw-meter' + (S.errors.password ? ' t-password-err' : '') });
  const meter = h('div', { class: 'meter', id: 't-pw-meter', 'aria-live': 'polite' }, h('i'), h('i'), h('i'), h('i'), h('span'));
  const paint = () => { const st = passwordStrength(pw.value); meter.dataset.score = String(st.score); meter.querySelector('span').textContent = st.label ? 'Strength: ' + st.label : 'At least 8 characters'; };
  pw.addEventListener('input', () => { S.password = pw.value; paint(); }); paint();
  const eye = h('button', { type: 'button', class: 'eye', 'aria-label': 'Show password', 'aria-pressed': 'false', onclick: () => { const show = pw.type === 'password'; pw.type = show ? 'text' : 'password'; eye.textContent = show ? 'Hide' : 'Show'; eye.setAttribute('aria-pressed', String(show)); eye.setAttribute('aria-label', show ? 'Hide password' : 'Show password'); } }, 'Show');
  const terms = h('input', { type: 'checkbox', id: 't-terms', checked: v.termsAccepted === true ? true : undefined, onchange: () => { v.termsAccepted = terms.checked; } });
  const form = h('form', { class: 'tcard', novalidate: true, onsubmit: (e) => { e.preventDefault(); submitTuition(); } },
    h('h2', {}, 'Create your free tuition account'), h('p', { class: 'help', style: 'margin:0 0 1rem' }, 'Takes a minute. Set up classes, subjects and fees later from your dashboard.'),
    h('div', { class: 'tgrid' },
      text('fullName', 'Full name', 'text', { req: true, ac: 'name', max: 80 }),
      text('tuitionName', 'Tuition name', 'text', { ac: 'organization', max: 80, help: 'Leave empty to use your name. You can change it later in Centre Profile.' })),
    text('email', 'Email address', 'email', { req: true, ac: 'email', max: 120, help: 'We send a 6-digit code to confirm it.' }),
    h('div', { class: 'tf' }, h('label', { for: 't-mobile' }, 'Mobile number', h('span', { class: 'req' }, ' *')), h('div', { class: 'phone' }, dial, phone), err('mobile')),
    h('div', { class: 'tf' }, h('label', { for: 't-password' }, 'Password', h('span', { class: 'req' }, ' *')), h('div', { class: 'pw' }, pw, eye), meter, err('password')),
    h('div', { class: 'tf' }, h('label', { for: 't-terms', class: 'tterms' }, terms, h('span', {}, 'I accept the ', h('a', { href: '/terms', target: '_blank', rel: 'noopener' }, 'Terms'), ' and the ', h('a', { href: '/privacy', target: '_blank', rel: 'noopener' }, 'Privacy policy'), '.')), err('termsAccepted')),
    h('p', { class: 'err', role: 'alert', id: 'form-err' }, S.note),
    h('button', { type: 'submit', class: 'btn gold-bg tsubmit', disabled: S.busy, 'aria-busy': S.busy ? 'true' : undefined }, S.busy ? 'Creating your account…' : 'Create Free Account'),
    h('p', { class: 'tsign' }, 'Already have an account? ', h('a', { href: '/app' }, 'Sign in')));
  root.append(h('div', { class: 'treg' },
    h('aside', { class: 'tbrand' },
      FIXED ? h('a', { class: 'tback', href: OTHER.tuition[0] + location.search }, OTHER.tuition[1] + ' →')
        : h('button', { type: 'button', class: 'tback', onclick: () => { S.view = 'choose'; S.errors = {}; S.note = ''; S.type = ''; draw(); } }, '← Choose another account type'),
      h('span', { class: 'eyebrow' }, 'AZIZ Tuition'), h('h1', {}, 'Run your tuition ', h('span', { class: 'gold' }, 'like a pro')),
      h('p', { class: 'lead' }, 'Students, fees, receipts and attendance in one place. Built for teachers who run their own tuition.'),
      h('ul', { class: 'tben' }, TUITION_BENEFITS().map((x) => h('li', {}, x))),
      h('p', { class: 'help' }, PLAN_NOTE.tuition)),
    form));
  if (S.errors && Object.keys(S.errors).length) root.querySelector('[aria-invalid="true"]')?.focus({ preventScroll: false });
}
async function submitTuition() {
  if (S.busy) return;
  const v = S.values; const e = {};
  const name = String(v.fullName || '').trim().replace(/\s+/g, ' '); if (name.length < 2) e.fullName = 'Full name is required.'; else if (name.length > 80) e.fullName = 'Full name is too long.';
  const tname = String(v.tuitionName || '').trim().replace(/\s+/g, ' '); if (tname.length > 80) e.tuitionName = 'Tuition name is too long.';
  const email = String(v.email || '').trim().toLowerCase(); if (!EMAIL.test(email) || email.length > 120) e.email = 'Enter a valid email address.';
  const mob = intlNumber(v.dial || '+91', v.mobileLocal); if (!String(v.mobileLocal || '').trim()) e.mobile = 'Mobile number is required.'; else if (mob.error) e.mobile = mob.error;
  if (String(S.password).length < 8) e.password = 'Use at least 8 characters.';
  if (v.termsAccepted !== true) e.termsAccepted = 'Accept the terms and privacy policy to continue.';
  S.errors = e; S.note = '';
  if (Object.keys(e).length) { S.note = 'Please fix the highlighted fields.'; draw(); return; }
  // Only what the server needs. The password goes to Firebase sign-in only, never to storage or the database.
  S.values = { fullName: name, tuitionName: tname, email, mobile: mob.value, termsAccepted: true, dial: v.dial, mobileLocal: v.mobileLocal };
  S.busy = true; draw();
  try { await createAccount(); } catch (error) { S.note = friendly(error); } finally { S.busy = false; }
  if (S.view === 'tform' || S.view === 'verify') draw();
}

function fieldEl(f) {
  const id = 'f-' + f.key;
  const err = h('p', { class: 'err', id: id + '-err', role: 'alert' }, S.errors[f.key] || '');
  const mark = f.req ? h('span', { class: 'req' }, ' *') : null;
  const help = f.help ? h('p', { class: 'help' }, f.help) : null;
  if (f.type === 'terms') {
    const box = h('input', { type: 'checkbox', id, checked: S.values[f.key] === true ? true : undefined, onchange: () => { S.values[f.key] = box.checked; } });
    return h('div', {}, h('label', { for: id, style: 'display:flex;gap:.6rem;align-items:flex-start;color:var(--ink)' }, box, h('span', {}, 'I accept the ', h('a', { href: '/terms', target: '_blank', rel: 'noopener', style: 'text-decoration:underline' }, 'Terms'), ' and the ', h('a', { href: '/privacy', target: '_blank', rel: 'noopener', style: 'text-decoration:underline' }, 'Privacy policy'), '.')), err);
  }
  if (f.type === 'multi') {
    const chosen = new Set(Array.isArray(S.values[f.key]) ? S.values[f.key] : []);
    const sync = () => { S.values[f.key] = [...chosen]; };
    const boxes = f.options.map((o) => { const c = h('input', { type: 'checkbox', value: o, checked: chosen.has(o) ? true : undefined, onchange: () => { c.checked ? chosen.add(o) : chosen.delete(o); sync(); } }); return h('label', {}, c, o); });
    const extras = [...chosen].filter((x) => !f.options.includes(x));
    const other = f.custom ? h('input', { type: 'text', id: id + '-other', placeholder: 'Other subjects, separated by commas', value: extras.join(', '), 'aria-label': 'Other subjects', oninput: () => {
      for (const x of [...chosen]) if (!f.options.includes(x)) chosen.delete(x);
      other.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 10).forEach((x) => chosen.add(x.slice(0, 40))); sync(); } }) : null;
    return h('div', { role: 'group', 'aria-labelledby': id + '-l' }, h('label', { id: id + '-l' }, f.label, mark), h('div', { class: 'checks' }, boxes), other, err);
  }
  if (f.type === 'select') {
    const sel = h('select', { id, onchange: () => { S.values[f.key] = sel.value; } }, h('option', { value: '' }, 'Choose'), f.options.map(([v, l]) => h('option', { value: v, selected: S.values[f.key] === v ? true : undefined }, l)));
    return h('div', {}, h('label', { for: id }, f.label, mark, sel), err);
  }
  if (f.type === 'password') {
    const input = h('input', { type: 'password', id, autocomplete: 'new-password', value: S.password, oninput: () => { S.password = input.value; } });
    const toggle = h('button', { type: 'button', class: 'btn', 'aria-label': 'Show or hide the password', onclick: () => { input.type = input.type === 'password' ? 'text' : 'password'; toggle.textContent = input.type === 'password' ? 'Show' : 'Hide'; } }, 'Show');
    return h('div', {}, h('label', { for: id }, f.label, mark), h('div', { class: 'pwrow' }, input, toggle), h('p', { class: 'help' }, 'At least 8 characters. It is kept only by Firebase sign-in, never by AZIZ.'), err);
  }
  const input = h('input', { type: f.type === 'number' ? 'number' : f.type, id, value: S.values[f.key] ?? '', inputmode: f.type === 'number' ? 'numeric' : undefined, autocomplete: f.ac || (f.key === 'email' ? 'email' : f.key === 'mobile' ? 'tel' : 'off'), maxlength: f.max || undefined,
    oninput: () => { S.values[f.key] = input.value; } });
  return h('div', {}, h('label', { for: id }, f.label, mark, input), help, err);
}

function back() {
  S.note = ''; S.errors = {};
  if (S.step > 0) S.step -= 1; else { S.view = 'choose'; }
  draw();
}

async function next() {
  const steps = stepsOf(S.type);
  const step = steps[S.step];
  S.errors = {}; S.note = '';
  for (const f of step.fields) { const m = f.key === 'password' ? fieldError(f, { password: S.password }) : fieldError(f, S.values); if (m) S.errors[f.key] = m; }
  if (Object.keys(S.errors).length) { S.note = 'Please fix the highlighted fields.'; draw(); root.querySelector('.err:not(:empty)')?.scrollIntoView({ block: 'center' }); return; }
  if (S.type === 'coaching' && S.values.addr1) S.values.address = [S.values.addr1, S.values.addr2, S.values.city, S.values.state].map((x) => String(x || '').trim()).filter(Boolean).join(', ');
  if (S.step < steps.length - 1) { S.step += 1; draw(); return; }
  if (ACTIVATE && auth.currentUser) { const u = auth.currentUser; S.values.email = u.email; saveValues(u.uid); await provision(u); return; }
  S.busy = true; draw();
  try { await createAccount(); } catch (error) { S.note = friendly(error); } finally { S.busy = false; }
  if (S.view === 'form' || S.view === 'tform' || S.view === 'verify') draw();
}

const friendly = (error) => {
  const code = String(error?.code || '');
  if (code.includes('wrong-password') || code.includes('invalid-credential')) return 'We could not create an account with this email and password. If you already have an AZIZ login, sign in at /login.';
  if (code.includes('weak-password')) return 'Choose a stronger password (at least 8 characters).';
  if (code.includes('network')) return 'No connection. Check the internet and try again.';
  if (code.includes('too-many-requests')) return 'Too many attempts. Wait a few minutes and try again.';
  if (code.includes('already-exists') || code.includes('failed-precondition') || code.includes('invalid-argument')) return error.message || 'Please check the form and try again.';
  return error?.message && !/internal/i.test(error.message) ? error.message : 'Something went wrong. Please try again.';
};

async function createAccount() {
  const email = String(S.values.email).trim().toLowerCase();
  let user;
  try { user = (await createUserWithEmailAndPassword(auth, email, S.password)).user; }
  catch (error) {
    if (error?.code === 'auth/email-already-in-use') user = (await signInWithEmailAndPassword(auth, email, S.password)).user;
    else throw error;
  }
  try { await updateProfile(user, { displayName: String(S.values.fullName || S.values.ownerName || '').slice(0, 80) }); } catch { /* the name is optional */ }
  S.password = '';
  saveValues(user.uid);
  await user.reload();
  if (user.emailVerified) { await provision(user); return; }
  S.busy = false; S.view = 'verify'; draw();
  await sendVerification(user);
}

async function sendVerification(user) {
  S.note = ''; S.codeError = '';
  try {
    const r = await call('sendInstitutionVerification');
    if (r.status === 'verified') { await provision(user); return; }
    if (r.status === 'sent') S.note = 'We emailed a 6-digit code to ' + user.email + '. It works for 10 minutes. Check Spam too.';
    else if (r.status === 'wait') S.note = 'A code was just sent to ' + user.email + '. Please check your inbox and Spam. You can ask again in ' + (r.seconds || 60) + ' seconds.';
    else if (r.status === 'limit') S.note = 'Too many codes were requested. Please wait an hour, or write to support@azizschoolmanagementsystem.com.';
    else S.note = 'We could not send the email just now. Press "Send a new code" in a minute. If it keeps failing, write to support@azizschoolmanagementsystem.com.';
    S.cool = r.status === 'sent' ? 60 : Math.min(60, r.seconds || 30);
  } catch (error) { S.note = friendly(error); S.cool = 20; }
  draw();
  const timer = setInterval(() => { S.cool -= 1; if (S.cool <= 0) { clearInterval(timer); S.cool = 0; } const b = document.querySelector('#resend-code'); if (S.view !== 'verify' || !b) { clearInterval(timer); return; } b.disabled = S.cool > 0; b.textContent = S.cool > 0 ? 'Send a new code in ' + S.cool + 's' : 'Send a new code'; }, 1000);
}

async function checkCode(user, code) {
  S.busy = true; S.codeError = ''; draw();
  try {
    await Promise.race([call('verifyInstitutionOtp', { code }), new Promise((_, no) => setTimeout(() => no(new Error('This is taking too long. Check the internet and press Verify again.')), 30000))]);
    await user.reload(); await user.getIdToken(true);
    S.busy = false; await provision(auth.currentUser); return;
  } catch (error) { S.codeError = friendly(error); }
  S.busy = false; draw();
}

function drawVerify() {
  const user = auth.currentUser;
  const code = h('input', { type: 'text', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 6, pattern: '[0-9]{6}', placeholder: '6-digit code', 'aria-label': 'Verification code', style: 'font-size:1.4rem;letter-spacing:.35em;text-align:center;max-width:14rem' });
  root.append(h('div', { class: 'card formcard' },
    h('h3', {}, 'Enter the code from your email'),
    h('p', {}, 'We sent a 6-digit code to ', h('b', {}, user?.email || 'your email address'), '. Type it here to confirm your email.'),
    S.note ? h('p', { class: 'notice' }, S.note) : null,
    h('form', { onsubmit: (e) => { e.preventDefault(); const v = code.value.trim(); if (!/^[0-9]{6}$/.test(v)) { S.codeError = 'Enter the 6-digit code.'; draw(); return; } checkCode(user, v); } },
      code, S.codeError ? h('p', { class: 'err', role: 'alert' }, S.codeError) : null,
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', disabled: S.busy, onclick: () => { S.view = S.type === 'tuition' ? 'tform' : 'form'; S.step = S.type === 'tuition' ? 0 : FIELDS[S.type].length - 1; S.note = ''; S.errors = {}; S.codeError = ''; draw(); } }, 'Back'),
        h('button', { type: 'submit', class: 'btn gold-bg', disabled: S.busy }, S.busy ? 'Checking.' : 'Verify and continue'),
        h('button', { type: 'button', id: 'resend-code', class: 'btn', disabled: S.cool > 0 || S.busy, onclick: () => user && sendVerification(user) }, S.cool > 0 ? 'Send a new code in ' + S.cool + 's' : 'Send a new code'),
        h('button', { type: 'button', class: 'btn', onclick: async () => { await signOut(auth); clearValues(); S.view = 'choose'; S.values = {}; draw(); } }, 'Cancel registration')))));
}

// Marketing source (Mark 4, B7): remember where the visitor came from (the link's utm_ and ref tags), and after the account exists tell the server once. Nothing here can stop or change a signup.
const ATTR_KEY = 'aziz-attribution';
(function captureSource() {
  try {
    const q = new URLSearchParams(location.search); const v = { utm_source: q.get('utm_source') || '', utm_medium: q.get('utm_medium') || '', utm_campaign: q.get('utm_campaign') || '', ref: q.get('ref') || '' };
    if (!(v.utm_source || v.utm_medium || v.utm_campaign || v.ref)) return;
    const old = JSON.parse(localStorage.getItem(ATTR_KEY) || 'null'); if (old && old.at && Date.now() - old.at < 30 * 86400000) return;
    localStorage.setItem(ATTR_KEY, JSON.stringify({ ...v, at: Date.now() }));
  } catch (e) { /* storage may be blocked; signup carries on */ }
})();
async function sendSource(tenantId) {
  try {
    const v = JSON.parse(localStorage.getItem(ATTR_KEY) || 'null'); if (!v) return;
    const send = httpsCallable(getFunctions(app, 'asia-south1'), 'recordSignupSource')({ tenantId, utm_source: v.utm_source, utm_medium: v.utm_medium, utm_campaign: v.utm_campaign, ref: v.ref });
    await Promise.race([send, new Promise((res) => setTimeout(res, 2500))]); localStorage.removeItem(ATTR_KEY);
  } catch (e) { /* attribution is optional */ }
}

async function provision(user) {
  const saved = loadValues(user.uid);
  if (!saved) { S.view = 'choose'; S.note = ''; draw(); return; }
  S.type = saved.type; S.values = saved.values; S.view = 'progress'; S.note = ''; draw();
  try {
    await user.getIdToken(true);
    const r = await call('registerInstitution', { type: saved.type, values: saved.values, ...(ACTIVATE ? { activate: true } : {}) });
    clearValues();
    if (r.created && r.tenantId) await sendSource(r.tenantId);
    S.view = 'progress'; S.note = 'done'; S.done = r.type; draw();
    setTimeout(() => { location.href = '/' + r.type; }, 900);
  } catch (error) {
    S.view = 'progress'; S.note = friendly(error); S.failed = true; draw();
  }
}

function drawProgress() {
  const done = S.note === 'done';
  root.append(h('div', { class: 'card formcard' },
    h('h3', {}, done ? 'Your free account is ready' : S.failed ? 'We could not finish setting up' : 'Setting up your account'),
    h('ul', { class: 'prog' }, h('li', { class: 'done' }, 'Email confirmed'), h('li', { class: done ? 'done' : S.failed ? '' : 'now' }, 'Creating your free account'), h('li', { class: done ? 'now' : '' }, 'Opening your dashboard')),
    S.failed ? h('p', { class: 'err', role: 'alert' }, S.note) : null,
    S.failed ? h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn gold-bg', onclick: () => { S.failed = false; provision(auth.currentUser); } }, 'Try again')) : null));
}

// Returning visitors: finish a half-done registration, or go straight to the dashboard.
onAuthStateChanged(auth, async (user) => {
  if (!user || S.busy || S.view === 'progress') { if (!user && S.view !== 'form' && S.view !== 'tform') draw(); return; }
  try {
    await user.reload();
    const saved = loadValues(user.uid);
    if (user.emailVerified && saved) { await provision(user); return; }
    if (!user.emailVerified && saved) { S.type = saved.type; S.values = saved.values; S.view = 'verify'; draw(); sendVerification(user); return; }
    if (ACTIVATE) { draw(); return; } // adding a Coaching Centre to this login: stay on the form
    const mine = await call('resolveMyInstitutions');
    if (mine.institutions?.length) { location.replace('/' + mine.institutions[0].type); return; }
  } catch { /* stay on the first screen */ }
});
// Live free plan numbers from the server; if they cannot be loaded, the defaults above stay.
(async () => { try { const r = await call('institutionPlanSummary'); for (const t of ['tuition', 'coaching']) if (r && r[t]) for (const k of Object.keys(PLAN[t])) if (Number.isFinite(r[t][k])) PLAN[t][k] = r[t][k];
  if (['choose', 'tform', 'form'].includes(S.view) && !S.busy) { const a = document.activeElement && document.activeElement.id; draw(); if (a) document.getElementById(a)?.focus(); } } catch { /* keep the defaults */ } })();
draw();
