// Batch 2 (24 Dec 2026): the school owner's side after registration.
// 1. A banner while the school is not active yet (it can use everything except adding people; the locks are in the rules and on the server).
// 2. "School profile": the old registration questions, filled by the owner inside the school, one section at a time.
// The field list, rules and options come from onboarding.mjs, so the two never disagree. Everything is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const callOwner = async (data) => call(data); const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'schoolActivation', { timeout: 30000 })(data || {})).data;
const adminCall = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminSchoolActivation', { timeout: 30000 })(data || {})).data; // Batch 36: Super Admin
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
// Sections the owner fills (the plan, login, verification and domain parts stay with the AZIZ team).
const OWNER_SECTIONS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
const SKIP_TYPES = ['upload', 'file', 'gallery', 'calc', 'plan', 'consent', 'button', 'submit', 'subdomain'];
const SKIP_KEYS = ['ownerEmail', 'domainPreference', 'preferredSubdomain', 'customDomain'];
const STYLE = '#act-banner{margin:12px 0;padding:14px 16px;border:1px solid #c9a227;border-radius:14px;background:rgba(201,162,39,.12);color:#f3e2a8}#act-banner b{color:#e8c766}#act-banner .row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}#act-banner button{width:auto}'
  + '#act-profile{position:fixed;inset:0;z-index:9999;background:#070b14;color:#e9e4d6;overflow:auto}#act-profile .wrap{max-width:1000px;margin:0 auto;padding:18px}#act-profile .top{display:flex;align-items:center;gap:10px;justify-content:space-between;position:sticky;top:0;background:#070b14;padding:10px 0;z-index:2;border-bottom:1px solid #1f2a40}'
  + '#act-profile .tabs{display:flex;gap:6px;flex-wrap:wrap;margin:14px 0}#act-profile button{font:inherit;cursor:pointer;background:#111a2e;color:#f3ead2;border:1px solid rgba(201,162,39,.6);border-radius:10px;padding:8px 14px}#act-profile button:hover{border-color:#e8c766;color:#fff}#act-profile button:focus-visible{outline:2px solid #e8c766;outline-offset:2px}#act-profile button.gold{background:#c9a227;color:#111;border-color:#c9a227;font-weight:600}#act-profile .tabs button{width:auto;padding:6px 10px;font-size:.85rem}#act-profile .tabs button.done{border-color:#3fb37f;color:#bff0d6}#act-profile .tabs button.on{background:#c9a227;color:#111}#act-profile .tabs button.done::after{content:" ✓"}'
  + '#act-profile .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px 16px}#act-profile label{display:flex;flex-direction:column;gap:4px;font-size:.92rem}#act-profile .wide{grid-column:1/-1}#act-profile .help{font-size:.8rem;opacity:.75}'
  + '#act-profile .err{color:#ffb4b6;font-size:.84rem;font-weight:600}#act-profile .bad{outline:2px solid #e5484d}#act-profile .multi{display:flex;flex-wrap:wrap;gap:6px 14px}#act-profile .multi label,#act-profile label.tog{flex-direction:row;align-items:center;gap:6px}#act-profile .multi input,#act-profile label.tog input{width:auto}'
  + '#act-profile-card{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:6px 0 18px;padding:16px 18px;border:1px solid rgba(201,162,39,.55);border-radius:16px;background:rgba(201,162,39,.08)}#act-profile-card .ttl{font-size:1.15rem;color:#e8c766}#act-profile-card p{margin:.3rem 0;color:#cfc8b6}#act-profile-card button{width:auto}'
  + '#act-profile .foot{display:flex;gap:8px;justify-content:flex-end;margin:18px 0 40px}#act-profile .foot button{width:auto}';

let fieldsP = null;
const fieldsOf = () => (fieldsP = fieldsP || import('./onboarding.mjs?v=batch-141-t10').then((m) => ({ FIELDS: m.FIELDS, CATEGORIES: m.CATEGORIES, fieldProblem: m.fieldProblem })));
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== false && v !== undefined && v !== null) n.setAttribute(k, v === true ? '' : v); } n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false)); return n; };

// Batch 3: where the school stands, worked out the same way as on the server (stageOf in school-activation.js).
export function stageOf(b, nowMs = Date.now()) {
  const st = String((b && b.status) || ''); const ends = b && b.trialEnds && typeof b.trialEnds.toMillis === 'function' ? b.trialEnds.toMillis() : 0;
  if (st === 'trial') {
    if (ends && nowMs > ends + (Number(b.graceDays) || 0) * 86400000) return { stage: 'trial-ended', readOnly: true };
    return { stage: 'trial', readOnly: false, daysLeft: ends ? Math.max(0, Math.ceil((ends - nowMs) / 86400000)) : null };
  }
  if (st === 'pending') return { stage: 'pending', readOnly: false };
  if (st === 'suspended' || st === 'cancelled') return { stage: st, readOnly: true };
  return { stage: st || 'none', readOnly: false };
}

// The banner at the top of the app. Owner: with buttons. Everyone else: a short notice when the school is read-only or not active.
// Called by platform.mjs after sign-in (billing is the school's billing/main record, or null).
export async function mountActivation({ schoolId, billing, role = 'owner', openPlan }) {
  if (!document.getElementById('act-style')) document.head.append(el('style', { id: 'act-style' }, STYLE));
  document.getElementById('act-banner')?.remove();
  const owner = role === 'owner';
  const planSec = document.getElementById('plan-section');
  if (owner && planSec && !document.getElementById('act-profile-open')) planSec.querySelector('h2')?.after(el('p', {}, el('button', { type: 'button', id: 'act-profile-open', onclick: () => openProfile(schoolId) }, 'School profile')));
  // Batch 36: after registration the full school profile is always reachable, whatever the stage: a card at the top of School profile.
  if (owner) profileCard(schoolId);
  const g = stageOf(billing);
  // The Account menu (top right) shows the plan and its Upgrade button, so the plan is not a bar on the page any more.
  window.__azizPlan = { stage: g.stage, daysLeft: g.daysLeft, plan: billing && billing.plan, renewsOn: billing && billing.renewsOn, owner, role };
  try { document.dispatchEvent(new CustomEvent('aziz-plan-info')); } catch { /* old browser */ }
  let title = ''; let text = ''; let red = false;
  if (g.stage === 'pending') { title = 'Your school is not active yet.'; text = owner ? 'You can explore every module and set up your school. To add teachers, students, the principal or staff, choose a plan and pay the plan with the one-time setup fee.' : 'The school owner has not started a plan yet.'; }
  else if (g.stage === 'trial') { title = 'Free trial: ' + (g.daysLeft === null ? 'running' : g.daysLeft + ' day' + (g.daysLeft === 1 ? '' : 's') + ' left') + '.'; text = owner ? 'Everything in AZIZ is open. Choose a plan before the trial ends; after that the school becomes read-only (nothing is deleted).' : 'Everything is open during the trial.'; if (!owner && g.daysLeft > 7) return; }
  else if (g.readOnly) { red = true; title = g.stage === 'trial-ended' ? 'The free trial has ended. The school is read-only.' : 'This school is read-only.'; text = owner ? 'Everyone can still sign in and see the records, but nothing can be added or changed. Nothing is deleted. ' + (g.stage === 'trial-ended' ? 'Choose a plan and pay to switch everything back on.' : 'Pay the open bill in Plan, billing and support, or contact AZIZ.') : 'You can sign in and see the records, but nothing can be added or changed until the school owner renews. Nothing is deleted.'; }
  else if (g.stage === 'active') return; // shown in the Account menu instead
  else return;
  let prog = null;
  if (owner && ['pending', 'trial'].includes(g.stage)) { try { prog = (await call({ action: 'status', schoolId })).profile; } catch { prog = null; } }
  const buttons = owner ? el('div', { class: 'row' },
    ['pending', 'trial'].includes(g.stage) ? el('button', { type: 'button', onclick: () => openProfile(schoolId) }, 'Complete school profile' + (prog ? ' (' + prog.done + '/' + prog.total + ')' : '')) : null,
    el('button', { type: 'button', onclick: () => openPlan && openPlan() }, g.stage === 'suspended' || g.stage === 'cancelled' ? 'Open Plan and billing' : 'Choose plan and pay')) : null;
  const banner = el('div', { id: 'act-banner', role: red ? 'alert' : 'status', 'data-stage': g.stage, ...(red ? { style: 'border-color:#e5484d;background:rgba(229,72,77,.14);color:#ffd6d7' } : {}) }, el('b', {}, title), el('div', {}, text), buttons);
  const anchor = document.getElementById('admission-desk') || document.querySelector('main > *:not(#sign-in)');
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(banner, anchor); else document.querySelector('main')?.prepend(banner);
}

// Batch 36: the card inside "School profile" (Set up your school). It shows how many sections are done and opens the full profile.
async function profileCard(schoolId) {
  const form = document.getElementById('school-profile'); if (!form || document.getElementById('act-profile-card')) return;
  const count = el('b', {}, '…'); const card = el('div', { id: 'act-profile-card' },
    el('div', {}, el('b', { class: 'ttl' }, 'Full school profile'), el('p', {}, 'The details asked at registration: basic information, recognition and board, address and contact, principal and management, facilities and more. Fill them after registration; you can come back any time.'), el('p', {}, 'Sections done: ', count)),
    el('button', { type: 'button', class: 'gold', onclick: () => openProfile(schoolId, null, { onSaved: (p) => { count.textContent = p.done + ' of ' + p.total; } }) }, 'Open full school profile'));
  form.before(card);
  try { const s = await call({ action: 'status', schoolId }); if (s.profile) count.textContent = s.profile.done + ' of ' + s.profile.total; } catch { count.textContent = '-'; }
}

// The profile: one section on screen at a time, saved to the school's registration record.
export async function openProfile(schoolId, startAt, opts = {}) {
  const call = opts.admin ? adminCall : callOwner; const onSaved = opts.onSaved || (() => {});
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
      el('p', { class: 'help' }, opts.admin ? 'Super Admin: you are editing this school\'s profile. Every save is recorded in the audit log. Owner login: ' + (data.loginEmail || '-') + '.' : 'Fill what you know now; you can come back any time. Login: ' + (data.loginEmail || '-') + ' (only the AZIZ team changes the login email).'),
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
      saveLine.textContent = 'Saved.'; onSaved(progress);
      const idx = OWNER_SECTIONS.indexOf(cat);
      if (next && idx < OWNER_SECTIONS.length - 1) { cat = OWNER_SECTIONS[idx + 1]; draw(); } else if (next) { close(); } else draw();
      const b = document.querySelector('#act-banner button'); if (b) b.textContent = 'Complete school profile (' + progress.done + '/' + progress.total + ')';
    } catch (e) { saveLine.textContent = failText(e); }
  }
}

// The plan choice for this school, at its own prices (the Super Admin's offer, or the published prices). Used by platform.mjs.
// Batch 4: the plan board inside the school, for the owner. payInvoice(invoiceId) opens the online payment; onChanged() reloads the plan section.
export async function mountPlanBoard({ schoolId, container, payInvoice, onChanged }) {
  if (!container) return;
  container.replaceChildren(el('p', {}, 'Loading plans.'));
  let data; try { data = await call({ action: 'planOptions', schoolId }); } catch (e) { container.replaceChildren(el('p', {}, failText(e))); return; }
  if (!data.plans || !data.plans.length) { container.replaceChildren(el('p', {}, 'No plans are published yet. Contact AZIZ.')); return; }
  const { planBoard } = await import('./plan-board.mjs?v=pb1-4');
  const msg = el('p', { role: 'status', id: 'pb-msg' }); const panel = el('div', { id: 'pb-panel' });
  const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
  const say = (t, bad) => { msg.textContent = t; msg.style.color = bad ? '#ffb4b6' : ''; };
  const readOnlyView = ['suspended', 'cancelled'].includes(data.stage);
  const board = planBoard({ data, mode: 'owner', readOnlyView,
    onChoose: async (planId, cycle) => {
      say('Saving your plan.');
      try { const r = await call({ action: 'planChoose', schoolId, planId, cycle }); say('Plan chosen: ' + r.planName + ' (' + r.cycle + '). First payment ' + inr(r.total) + ' (plan ' + inr(r.amount) + ' + one-time setup ' + inr(r.setupFee) + '). Pay below to start.'); if (onChanged) await onChanged(); }
      catch (e) { say(failText(e), true); }
    },
    onUpgrade: async (planId) => {
      say('Working out the upgrade price.'); panel.replaceChildren();
      try {
        const q = await call({ action: 'upgradeQuote', schoolId, planId });
        const go = el('button', { type: 'button', class: 'gold', style: 'width:auto' }, q.payNow > 0 ? 'Pay ' + inr(q.payNow) + ' and upgrade' : 'Upgrade now');
        const cancel = el('button', { type: 'button', style: 'width:auto', onclick: () => { panel.replaceChildren(); say(''); } }, 'Cancel');
        go.addEventListener('click', async () => {
          go.disabled = true; say('Preparing the upgrade.');
          try {
            const r = await call({ action: 'upgrade', schoolId, planId });
            if (r.waiting) { say('Upgrade bill ' + r.invoiceId + ' for ' + inr(r.amount) + ' is ready. Your new plan opens as soon as it is paid.'); panel.replaceChildren(); if (payInvoice) await payInvoice(r.invoiceId); if (onChanged) await onChanged(); }
            else { say('Upgraded to ' + r.planName + '.'); panel.replaceChildren(); if (onChanged) await onChanged(); }
          } catch (e) { say(failText(e), true); go.disabled = false; }
        });
        panel.replaceChildren(el('div', { style: 'border:1px solid #c9a227;border-radius:12px;padding:12px;margin:10px 0' },
          el('b', {}, 'Upgrade to ' + q.planName + ' (' + q.cycle + ')'),
          el('p', {}, q.payNow > 0 ? 'Pay ' + inr(q.payNow) + ' now: the difference for the rest of this period (until ' + q.renewsOn + ').' : 'Nothing extra to pay for this period.'),
          el('p', {}, 'After that: ' + inr(q.renewal) + ' every ' + q.cycle.toLowerCase().replace('ly', '').replace('half-year', 'half year') + '. Your records stay as they are.'), el('div', { class: 'row' }, go, cancel)));
        say(''); panel.scrollIntoView?.({ block: 'center' });
      } catch (e) { say(failText(e), true); }
    },
    onAddon: (a) => {
      const qty = el('input', { type: 'text', inputmode: 'numeric', value: '1', 'aria-label': 'Quantity', style: 'width:70px' });
      const note = el('input', { type: 'text', maxlength: '300', placeholder: 'Anything AZIZ should know (optional)', 'aria-label': 'Note' });
      const send = el('button', { type: 'button', class: 'gold', style: 'width:auto' }, 'Send request');
      send.addEventListener('click', async () => { send.disabled = true; try { const r = await call({ action: 'addonRequest', schoolId, key: a.key, qty: qty.value, note: note.value }); say('Request sent for ' + r.name + ' (' + r.requestId + '). AZIZ will confirm the price and switch it on.'); panel.replaceChildren(); } catch (e) { say(failText(e), true); send.disabled = false; } });
      panel.replaceChildren(el('div', { style: 'border:1px solid #c9a227;border-radius:12px;padding:12px;margin:10px 0' }, el('b', {}, 'Ask for: ' + a.name),
        el('div', { class: 'row', style: 'display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:8px' }, a.type === 'monthly' ? el('label', {}, 'How many ', qty) : null, note, send, el('button', { type: 'button', style: 'width:auto', onclick: () => panel.replaceChildren() }, 'Cancel'))));
      panel.scrollIntoView?.({ block: 'center' });
    } });
  container.replaceChildren(el('h3', {}, data.stage === 'active' ? 'Plans and upgrade' : 'Choose your plan'), board, panel, msg);
}

export async function planChoices(schoolId) { return call({ action: 'planOptions', schoolId }); }
export async function choosePlan(schoolId, planId, cycle) { return call({ action: 'planChoose', schoolId, planId, cycle }); }
