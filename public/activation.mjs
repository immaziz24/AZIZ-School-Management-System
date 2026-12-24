// Batch 2 (24 Dec 2026): the school owner's side after registration.
// 1. A banner while the school is not active yet (it can use everything except adding people; the locks are in the rules and on the server).
// 2. "School profile": the old registration questions, filled by the owner inside the school, one section at a time.
// The field list, rules and options come from onboarding.mjs, so the two never disagree. Everything is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'schoolActivation', { timeout: 30000 })(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
// Sections the owner fills (the plan, login, verification and domain parts stay with the AZIZ team).
const OWNER_SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
const SKIP_TYPES = ['upload', 'file', 'gallery', 'calc', 'plan', 'consent', 'button', 'submit', 'subdomain'];
const SKIP_KEYS = ['ownerEmail', 'domainPreference', 'preferredSubdomain', 'customDomain'];
const STYLE = '#act-banner{margin:12px 0;padding:14px 16px;border:1px solid #c9a227;border-radius:14px;background:rgba(201,162,39,.12);color:#f3e2a8}#act-banner b{color:#e8c766}#act-banner .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}#act-banner button{width:auto}'
  + '#act-profile{position:fixed;inset:0;z-index:9999;background:#070b14;color:#e9e4d6;overflow:auto}#act-profile .wrap{max-width:1000px;margin:0 auto;padding:18px}#act-profile .top{display:flex;align-items:center;gap:10px;justify-content:space-between;position:sticky;top:0;background:#070b14;padding:10px 0;z-index:2;border-bottom:1px solid #1f2a40}'
  + '#act-profile .tabs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0}#act-profile .tabs button{width:auto;padding:6px 10px;font-size:.85rem}#act-profile .tabs button.on{background:#c9a227;color:#111}#act-profile .tabs button.done::after{content:" ✓"}'
  + '#act-profile .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 16px}#act-profile label{display:flex;flex-direction:column;gap:4px;font-size:.92rem}#act-profile .wide{grid-column:1/-1}#act-profile .help{font-size:.8rem;opacity:.75}'
  + '#act-profile .err{color:#ffb4b6;font-size:.84rem;font-weight:600}#act-profile .bad{outline:2px solid #e5484d}#act-profile .multi{display:flex;flex-wrap:wrap;gap:6px 14px}#act-profile .multi label,#act-profile label.tog{flex-direction:row;align-items:center;gap:6px}#act-profile .multi input,#act-profile label.tog input{width:auto}'
  + '#act-profile .foot{display:flex;gap:8px;justify-content:flex-end;margin:18px 0 40px}#act-profile .foot button{width:auto}';

let fieldsP = null;
const fieldsOf = () => (fieldsP = fieldsP || import('./onboarding.mjs?v=batch-141-t10').then((m) => ({ FIELDS: m.FIELDS, CATEGORIES: m.CATEGORIES, fieldProblem: m.fieldProblem })));
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v !== undefined && v !== null) n.setAttribute(k, v === true ? '' : v); } n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return n; };

// The banner for a school that has not paid yet. Called by platform.mjs for the owner after the plan section loads.
export async function mountActivation({ schoolId, billingStatus, openPlan }) {
  if (!document.getElementById('act-style')) document.head.append(el('style', { id: 'act-style' }, STYLE));
  let old = document.getElementById('act-banner'); if (old) old.remove();
  // The owner can always open the profile from the plan section.
  const planSec = document.getElementById('plan-section');
  if (planSec && !document.getElementById('act-profile-open')) planSec.querySelector('h2')?.after(el('p', {}, el('button', { type: 'button', id: 'act-profile-open', onclick: () => openProfile(schoolId) }, 'School profile')));
  if (billingStatus !== 'pending') return;
  let st = null; try { st = await call({ action: 'status', schoolId }); } catch { st = { profile: { done: 0, total: OWNER_SECTIONS.length } }; }
  if (st && st.pending === false) return;
  const banner = el('div', { id: 'act-banner', role: 'status' },
    el('b', {}, 'Your school is not active yet.'),
    el('div', {}, 'You can explore every module and set up your school. To add teachers, students, the principal or staff, choose a plan and pay the plan with the one-time setup fee.'),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: () => openProfile(schoolId) }, 'Complete school profile (' + (st.profile ? st.profile.done : 0) + '/' + (st.profile ? st.profile.total : OWNER_SECTIONS.length) + ')'),
      el('button', { type: 'button', onclick: () => openPlan() }, 'Choose plan and pay')));
  const anchor = document.getElementById('admission-desk') || document.querySelector('main > *:not(#sign-in)');
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(banner, anchor); else document.querySelector('main')?.prepend(banner);
}

// The profile: one section on screen at a time, saved to the school's registration record.
export async function openProfile(schoolId, startAt) {
  if (!document.getElementById('act-style')) document.head.append(el('style', { id: 'act-style' }, STYLE));
  document.getElementById('act-profile')?.remove();
  const root = el('div', { id: 'act-profile', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'School profile' }); const wrap = el('div', { class: 'wrap' }, 'Loading…'); root.append(wrap);
  document.body.append(root); document.body.style.overflow = 'hidden';
  const close = () => { root.remove(); document.body.style.overflow = ''; };
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  let F; let data;
  try { [F, data] = await Promise.all([fieldsOf(), call({ action: 'profileGet', schoolId })]); } catch (e) { wrap.replaceChildren(el('p', {}, failText(e)), el('button', { type: 'button', onclick: close }, 'Close')); return; }
  const v = { ...data.values }; let progress = data.progress; let cat = OWNER_SECTIONS.includes(startAt) ? startAt : (progress.sections.find((s) => !s.done) || progress.sections[0]).id;
  const usable = (f) => f.cat === cat && !SKIP_TYPES.includes(f.type) && !SKIP_KEYS.includes(f.key);
  const title = (id) => (F.CATEGORIES.find((c) => c.id === id) || { title: id }).title;
  let fieldsBox; let saveLine;
  draw();

  function input(f) {
    const type = f.dynamicType ? f.dynamicType(v) : f.type; const id = 'act-' + f.key; const cur = v[f.key] ?? '';
    const set = (val) => { if (val === '' || val === undefined) delete v[f.key]; else v[f.key] = val; if (f.redraw) drawFields(); };
    if (type === 'toggle' || type === 'checkbox') { const b = el('input', { type: 'checkbox', id }); b.checked = cur === 'yes'; b.addEventListener('change', () => set(b.checked ? 'yes' : '')); return el('label', { class: 'tog' }, b, f.label); }
    if (type === 'select') {
      const s = el('select', { id }, el('option', { value: '' }, 'Choose'), ...(f.options || []).map(([val, lab]) => el('option', { value: val }, lab))); s.value = cur; s.addEventListener('change', () => set(s.value)); return s;
    }
    if (type === 'multi') {
      const list = f.optionsFn ? f.optionsFn(v) : (f.options || []); const chosen = String(cur).split(',').map((x) => x.trim()).filter(Boolean);
      const box = el('div', { class: 'multi', id });
      for (const [val, lab] of list) { const c = el('input', { type: 'checkbox', value: val }); c.checked = chosen.includes(val); c.addEventListener('change', () => set([...box.querySelectorAll('input:checked')].map((x) => x.value).join(', '))); box.append(el('label', {}, c, lab)); }
      return box;
    }
    if (['textarea', 'sections', 'subjects'].includes(type)) { const t = el('textarea', { id, rows: '3', maxlength: String(f.max || 1000) }); t.value = cur; t.addEventListener('input', () => set(t.value)); return t; }
    const html = type === 'phone' ? 'tel' : type === 'email' ? 'email' : type === 'url' ? 'url' : type === 'time' ? 'time' : (type === 'colour' || type === 'color') ? 'text' : 'text';
    const i = el('input', { id, type: html, maxlength: String(f.max || 200), ...(['int', 'number', 'money'].includes(type) ? { inputmode: type === 'money' ? 'decimal' : 'numeric' } : {}) });
    i.value = cur; i.addEventListener('input', () => set(i.value)); return i;
  }
  function drawFields() {
    fieldsBox.replaceChildren(...F.FIELDS.filter(usable).filter((f) => !f.showIf || f.showIf(v)).map((f) => {
      const control = input(f); const isTog = control.tagName === 'LABEL';
      return isTog ? el('div', { class: f.wide ? 'wide' : '' }, control, el('span', { class: 'err', 'data-err': f.key }))
        : el('label', { class: f.wide ? 'wide' : '', for: control.id }, f.label + ((f.req || (f.reqIf && f.reqIf(v))) ? ' *' : ''), control, f.help ? el('span', { class: 'help' }, f.help) : null, el('span', { class: 'err', 'data-err': f.key }));
    }));
  }
  function draw() {
    fieldsBox = el('div', { class: 'grid' }); saveLine = el('p', { role: 'status' });
    const tabs = el('div', { class: 'tabs', role: 'tablist' }, ...OWNER_SECTIONS.map((id) => el('button', { type: 'button', class: (id === cat ? 'on ' : '') + (progress.sections.find((s) => s.id === id)?.done ? 'done' : ''), onclick: () => { cat = id; draw(); } }, id + '. ' + title(id))));
    const idx = OWNER_SECTIONS.indexOf(cat);
    wrap.replaceChildren(
      el('div', { class: 'top' }, el('h2', { style: 'margin:0' }, 'School profile'), el('span', {}, progress.done + ' of ' + progress.total + ' sections done'), el('button', { type: 'button', style: 'width:auto', onclick: close }, 'Close')),
      el('p', { class: 'help' }, 'Fill what you know now; you can come back any time. Login: ' + (data.loginEmail || '-') + ' (only the AZIZ team changes the login email).'),
      tabs, el('h3', {}, cat + '. ' + title(cat)), fieldsBox, saveLine,
      el('div', { class: 'foot' },
        idx > 0 ? el('button', { type: 'button', onclick: () => { cat = OWNER_SECTIONS[idx - 1]; draw(); } }, 'Back') : null,
        el('button', { type: 'button', onclick: () => save(false) }, 'Save'),
        el('button', { type: 'button', class: 'gold', onclick: () => save(true) }, idx < OWNER_SECTIONS.length - 1 ? 'Save and continue' : 'Save and finish')));
    drawFields(); root.querySelector('h3')?.scrollIntoView?.({ block: 'start' });
  }
  async function save(next) {
    for (const e of root.querySelectorAll('.err')) e.textContent = ''; for (const b of root.querySelectorAll('.bad')) b.classList.remove('bad');
    const own = F.FIELDS.filter(usable);
    const problems = own.map((f) => ({ f, m: F.fieldProblem(f, v) })).filter((p) => p.m);
    if (problems.length) {
      for (const { f, m } of problems) { const e = root.querySelector('[data-err="' + f.key + '"]'); if (e) e.textContent = m; document.getElementById('act-' + f.key)?.classList.add('bad'); }
      saveLine.textContent = 'Please fix the fields in red. (' + problems.length + ')'; document.getElementById('act-' + problems[0].f.key)?.focus(); return;
    }
    const values = {}; for (const f of own) values[f.key] = String(v[f.key] ?? '');
    saveLine.textContent = 'Saving…';
    try {
      const r = await call({ action: 'profileSave', schoolId, section: cat, values }); progress = r.progress; Object.assign(v, r.values);
      saveLine.textContent = 'Saved.';
      const idx = OWNER_SECTIONS.indexOf(cat);
      if (next && idx < OWNER_SECTIONS.length - 1) { cat = OWNER_SECTIONS[idx + 1]; draw(); } else if (next) { close(); } else draw();
      const b = document.querySelector('#act-banner button'); if (b) b.textContent = 'Complete school profile (' + progress.done + '/' + progress.total + ')';
    } catch (e) { saveLine.textContent = failText(e); }
  }
}

// The plan choice for this school, at its own prices (the Super Admin's offer, or the published prices). Used by platform.mjs.
export async function planChoices(schoolId) { return call({ action: 'planOptions', schoolId }); }
export async function choosePlan(schoolId, planId, cycle) { return call({ action: 'planChoose', schoolId, planId, cycle }); }
