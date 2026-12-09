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
export function mountTeacherLookup({ h, root, lookup }) {
  const msg = h('p', { class: 'hint', role: 'status' }, ''); const result = h('div', {});
  const input = h('input', { maxlength: 12, placeholder: 'TCH7K2M9QXA', autocomplete: 'off', style: 'text-transform:uppercase;font-family:monospace' });
  const form = h('form', { onsubmit: async (e) => { e.preventDefault(); msg.textContent = 'Checking.'; result.replaceChildren();
    try { const r = await lookup(input.value); msg.textContent = '';
      if (!r.found) { result.append(h('p', {}, 'No teacher found for that ID. Check the ID with the teacher.')); return; }
      const p = r.preview; result.append(h('div', { class: 'card' }, h('b', {}, p.fullName), h('div', { style: 'font-family:monospace' }, p.auid), h('small', {}, 'Verification: ' + p.verificationStatus),
        Object.keys(p).filter((k) => LABELS[k]).map((k) => h('div', {}, h('small', {}, LABELS[k] + ': '), showValue(p[k]))), h('p', { class: 'hint' }, 'This is all the teacher has chosen to share.')));
    } catch (er) { msg.textContent = (er && er.message ? String(er.message).replace(/^.*?: /, '') : 'Could not check just now.'); } } },
    h('label', {}, 'Find a teacher by AZIZ ID', input), h('button', { type: 'submit' }, 'Find teacher'), msg, result);
  root.append(h('div', { class: 'card', style: 'margin-bottom:1rem;max-width:760px' }, form));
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
  if (root.id === 'school-auid-owner') { const box = el('div', {}); root.append(box); mountTeacherLookup({ h: el, root: box, lookup: async (auid) => (await find({ schoolId, auid })).data }); }
}
