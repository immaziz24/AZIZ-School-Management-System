// "Set up your school" (Batch 21): the three new parts of the Settings page (curriculum templates, admission preferences,
// fee settings and receipt design) and the admission preferences applied to the new-student form.
// Every save goes through the schoolSetup server call; this file only draws screens.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { mountReceiptSettings } from './receipt.mjs?v=rx-4';

const fns = getFunctions(app, 'asia-south1');
const FIELDS = [['dob', 'Date of birth'], ['address', 'Address'], ['gender', 'Gender'], ['motherName', "Mother's name"], ['previousSchool', 'Previous school'], ['emergencyPhone', 'Emergency phone'], ['guardianEmail', 'Guardian email'], ['tcNo', 'Transfer certificate number'], ['docs', 'Documents received'], ['photo', 'Photo']];
const REQUIRABLE = ['guardianPhone', 'dob', 'address', 'gender', 'motherName', 'guardianEmail'];
const errText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and try again.');
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (['value', 'checked', 'selected', 'disabled', 'hidden', 'type', 'name'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const say = (el, text, ok) => { el.textContent = text; el.className = 'msg ' + (ok ? 'ok' : text ? 'err' : ''); };

let state = null;
export async function initSchoolSetup({ schoolId, role }) {
  const call = async (action, data) => (await httpsCallable(fns, 'schoolSetup', { timeout: 60000 })({ schoolId, action, ...(data || {}) })).data;
  css();
  state = { schoolId, role, call, data: null };
  const reload = async () => { try { state.data = await call('get'); } catch { state.data = null; } applyAdmission(); return state.data; };
  await reload();
  if (role !== 'owner') return;
  const parts = { 'setup-curriculum': curriculum, 'setup-admission': admission, 'setup-receipt': receipts };
  for (const [id, fn] of Object.entries(parts)) {
    const sec = document.getElementById(id); if (!sec) continue; sec.hidden = false;
    const box = sec.querySelector('.su-box'); let drawn = false;
    sec.addEventListener('mod-open', async (e) => { if (e.target !== sec) return; if (!drawn || id !== 'setup-receipt') { drawn = true; await reload(); fn(box); } });
  }
  state.reload = reload;
}

// ---------- Curriculum templates ----------
function curriculum(box) {
  const d = state.data; if (!d) { box.replaceChildren(h('p', { class: 'msg err' }, 'Could not load. Check the internet and open this again.')); return; }
  const subjectName = (id) => (d.subjects.find((s) => s.id === id) || { name: id }).name;
  let list = d.templates.map((t) => ({ ...t, subjects: [...t.subjects] }));
  const msg = h('p', { class: 'msg', role: 'status' });
  const save = async (next, done) => { say(msg, 'Saving.'); try { const r = await state.call('templatesSave', { templates: next }); list = r.templates; state.data.templates = r.templates; say(msg, done, true); draw(); } catch (e) { say(msg, errText(e)); } };
  const editor = (t) => {
    const name = h('input', { type: 'text', maxlength: '60', value: t ? t.name : '', placeholder: 'For example Primary (Class 1 to 5)' });
    const picked = new Set(t ? t.subjects : []);
    const fromCls = h('select', { onchange: () => { const ids = (d.classSubjects || {})[fromCls.value] || []; ids.forEach((x) => picked.add(x)); boxes.querySelectorAll('input').forEach((c) => { c.checked = picked.has(c.value); }); fromCls.value = ''; } },
      h('option', { value: '' }, 'Copy the subjects of a class…'), d.classes.map((c) => h('option', { value: c.id }, c.name)));
    const boxes = h('div', { class: 'su-checks' }, d.subjects.map((s) => h('label', {}, h('input', { type: 'checkbox', value: s.id, checked: picked.has(s.id), onchange: (e) => { if (e.target.checked) picked.add(s.id); else picked.delete(s.id); } }), ' ' + s.name)));
    const ok = async () => {
      const item = { id: t ? t.id : '', name: name.value.trim(), subjects: d.subjects.map((s) => s.id).filter((x) => picked.has(x)) };
      await save(t ? list.map((x) => (x.id === t.id ? item : x)) : [...list, item], t ? 'Template saved.' : 'Template added.');
    };
    return h('div', { class: 'su-card' }, h('h4', {}, t ? 'Edit template' : 'New template'), h('label', {}, 'Template name', name),
      d.subjects.length ? [h('p', { class: 'hint' }, 'Tick the subjects in this template.'), d.classes.length ? fromCls : null, boxes] : h('p', { class: 'hint' }, 'Add subjects in Academic setup first.'),
      h('div', { class: 'su-row' }, h('button', { type: 'button', class: 'gold', onclick: ok }, t ? 'Save template' : 'Add template'), h('button', { type: 'button', onclick: draw }, 'Cancel')));
  };
  const applier = (t) => {
    const picked = new Set(); const amsg = h('p', { class: 'msg', role: 'status' });
    const go = async (btn) => { if (!picked.size) { say(amsg, 'Choose at least one class.'); return; } btn.disabled = true; say(amsg, 'Adding the subjects.');
      try { const r = await state.call('templateApply', { templateId: t.id, classIds: [...picked] }); say(amsg, r.added + ' subject(s) added' + (r.already ? ', ' + r.already + ' were already there' : '') + '. Reload the page to see them in Academic setup.', true); }
      catch (e) { say(amsg, errText(e)); } finally { btn.disabled = false; } };
    return h('div', { class: 'su-card' }, h('h4', {}, 'Apply "' + t.name + '" to classes'), h('p', { class: 'hint' }, 'Each chosen class gets every subject of the template. Subjects a class already has stay as they are, and nothing is removed.'),
      h('div', { class: 'su-checks' }, d.classes.map((c) => h('label', {}, h('input', { type: 'checkbox', value: c.id, onchange: (e) => { if (e.target.checked) picked.add(c.id); else picked.delete(c.id); } }), ' ' + c.name))),
      h('div', { class: 'su-row' }, h('button', { type: 'button', class: 'gold', onclick: (e) => go(e.currentTarget) }, 'Add these subjects'), h('button', { type: 'button', onclick: draw }, 'Close')), amsg);
  };
  function draw(view) {
    const cards = list.map((t) => h('div', { class: 'su-card' }, h('div', { class: 'su-row', style: 'justify-content:space-between' }, h('b', { class: 'su-name' }, t.name), h('span', { class: 'hint' }, t.subjects.length + ' subject(s)')),
      h('div', { class: 'su-chips' }, t.subjects.map((x) => h('span', { class: 'su-chip' }, subjectName(x)))),
      h('div', { class: 'su-row' }, h('button', { type: 'button', class: 'gold', onclick: () => draw(applier(t)) }, 'Apply to classes'), h('button', { type: 'button', onclick: () => draw(editor(t)) }, 'Edit'),
        h('button', { type: 'button', onclick: () => save(list.filter((x) => x.id !== t.id), 'Template deleted.') }, 'Delete'))));
    box.replaceChildren(h('p', { class: 'hint' }, 'Save a set of subjects once (for example the subjects of the primary classes) and add them to many classes in one step.'),
      view instanceof Node ? view : h('button', { type: 'button', class: 'gold', onclick: () => draw(editor(null)) }, '+ New template'), msg, ...(cards.length ? cards : [h('p', { class: 'hint' }, 'No templates yet.')]));
  }
  draw();
}

// ---------- Admission preferences ----------
function admission(box) {
  const d = state.data; if (!d) { box.replaceChildren(h('p', { class: 'msg err' }, 'Could not load. Check the internet and open this again.')); return; }
  const a = JSON.parse(JSON.stringify(d.admission)); const msg = h('p', { class: 'msg', role: 'status' });
  const show = (key, label) => h('label', { class: 'su-tog' }, h('input', { type: 'checkbox', checked: a.show[key] !== false, onchange: (e) => { a.show[key] = e.target.checked; if (!e.target.checked && a.required[key]) { a.required[key] = false; draw(); } } }), ' ' + label);
  const req = (key, label) => h('label', { class: 'su-tog' }, h('input', { type: 'checkbox', checked: !!a.required[key], onchange: (e) => { a.required[key] = e.target.checked; if (e.target.checked && a.show[key] === false) { a.show[key] = true; draw(); } } }), ' ' + label);
  const labelOf = (k) => (k === 'guardianPhone' ? 'Guardian phone' : (FIELDS.find((f) => f[0] === k) || [k, k])[1]);
  const sample = () => (a.admissionPrefix ? a.admissionPrefix + '1'.padStart(a.numberDigits || 4, '0') : '');
  function draw() {
    const prefix = h('input', { type: 'text', maxlength: '12', value: a.admissionPrefix || '', placeholder: 'For example ADM-2026-', oninput: (e) => { a.admissionPrefix = e.target.value.toUpperCase(); ex.textContent = sample() ? 'New numbers read like ' + sample() + '.' : ''; } });
    const digits = h('select', { onchange: (e) => { a.numberDigits = Number(e.target.value); ex.textContent = sample() ? 'New numbers read like ' + sample() + '.' : ''; } }, [1, 2, 3, 4, 5, 6].map((n) => h('option', { value: String(n), selected: n === (a.numberDigits || 4) }, n + ' digit' + (n > 1 ? 's' : ''))));
    const ex = h('p', { class: 'hint' }, sample() ? 'New numbers read like ' + sample() + '.' : '');
    const cls = h('select', { onchange: (e) => { a.defaultClassId = e.target.value; } }, h('option', { value: '' }, 'No default'), d.classes.map((c) => h('option', { value: c.id, selected: c.id === a.defaultClassId }, c.name)));
    const note = h('input', { type: 'text', maxlength: '200', value: a.note || '', placeholder: 'For example: Bring the birth certificate on the first day.', oninput: (e) => { a.note = e.target.value; } });
    const saveBtn = h('button', { type: 'button', class: 'gold', onclick: async () => { say(msg, 'Saving.'); try { const r = await state.call('admissionSave', { values: a }); state.data.admission = r.admission; await state.reload(); say(msg, 'Saved. The Students screen uses these preferences now.', true); } catch (e) { say(msg, errText(e)); } } }, 'Save admission preferences');
    box.replaceChildren(
      h('p', { class: 'hint' }, 'Choose what the new-student form in Students asks for. Student name, admission number and guardian name are always asked.'),
      h('div', { class: 'su-card' }, h('h4', {}, 'Fields on the form'), h('div', { class: 'su-checks' }, FIELDS.map(([k, l]) => show(k, l)))),
      h('div', { class: 'su-card' }, h('h4', {}, 'Must be filled in'), h('div', { class: 'su-checks' }, REQUIRABLE.map((k) => req(k, labelOf(k))))),
      h('div', { class: 'su-card' }, h('h4', {}, 'Admission numbers'), h('div', { class: 'su-two' }, h('label', {}, 'Prefix', prefix), h('label', {}, 'Number length', digits)), ex,
        h('label', { class: 'su-tog' }, h('input', { type: 'checkbox', checked: !!a.autoNumber, onchange: (e) => { a.autoNumber = e.target.checked; } }), ' Fill in the next number automatically for a new student'),
        d.nextAdmissionNo ? h('p', { class: 'hint' }, 'Next number: ' + d.nextAdmissionNo) : null),
      h('div', { class: 'su-card' }, h('h4', {}, 'Placing a new student'), h('label', {}, 'Default class when placing a student', cls), h('label', {}, 'Note shown above the form (optional)', note)),
      h('div', { class: 'su-row' }, saveBtn), msg);
  }
  draw();
}

// ---------- Fee settings and receipts ----------
function receipts(box) {
  const host = h('div', { class: 'su-rx' });
  box.replaceChildren(
    h('div', { class: 'su-card' }, h('h4', {}, 'Fee amounts and the Financial Centre'), h('p', { class: 'hint' }, 'Fee amounts, fee structures, late fees and payments are kept in Fees & Finance, so there is one place for money.'),
      h('div', { class: 'su-row' }, h('button', { type: 'button', class: 'gold', onclick: () => document.querySelector('#owner-dashboard')?.dispatchEvent(new CustomEvent('ui-open', { detail: 'fees' })) }, 'Open Fees & Finance'))),
    h('h4', { class: 'su-sub' }, 'Receipt design'), h('p', { class: 'hint' }, 'Used for receipts from the Financial Centre. Receipts already issued keep how they were.'), host);
  mountReceiptSettings(host, { h, api: (name, data) => state.call(name, data), say: (el, text, ok) => { el.textContent = text; el.style.color = ok ? '#34D399' : ''; }, failText: errText, names: { get: 'receiptGet', save: 'receiptSave' }, school: true });
}

// ---------- The new-student form follows the admission preferences ----------
let watched = false;
function applyAdmission() {
  const a = state && state.data && state.data.admission; const form = document.getElementById('student-form'); if (!a || !form) return;
  const rowOf = (name) => { if (name === 'docs') return form.querySelector('[name="docs"]')?.closest('fieldset'); if (name === 'photo') return document.getElementById('student-photo')?.closest('p'); return form.elements.namedItem(name)?.closest('p'); };
  for (const [k] of FIELDS) { const row = rowOf(k); if (row) row.hidden = a.show[k] === false; }
  for (const k of REQUIRABLE) { const el = form.elements.namedItem(k); if (!el) continue; el.required = !!a.required[k]; const lab = el.closest('label'); const t = lab && lab.firstChild; if (t && t.nodeType === 3) { if (lab.dataset.orig == null) lab.dataset.orig = t.textContent; t.textContent = a.required[k] ? lab.dataset.orig.replace(' (optional)', '') : lab.dataset.orig; } }
  let noteEl = document.getElementById('su-adm-note'); if (!noteEl) { noteEl = h('p', { id: 'su-adm-note', class: 'hint' }); form.before(noteEl); } noteEl.textContent = a.note || ''; noteEl.hidden = !a.note;
  const fill = () => { const no = form.elements.namedItem('admissionNo'); const editing = !form.querySelector('[type="reset"]')?.hidden; if (a.autoNumber && state.data.nextAdmissionNo && no && !no.value && !editing) no.value = state.data.nextAdmissionNo; };
  fill();
  const place = document.getElementById('placement-form'); const sel = place && place.elements.namedItem('sectionId');
  const pick = () => { if (!sel || !a.defaultClassId || sel.dataset.touched) return; const opt = [...sel.options].find((o) => o.value.startsWith(a.defaultClassId + '-')); if (opt && sel.value !== opt.value) sel.value = opt.value; };
  pick();
  if (watched) return; watched = true;
  form.addEventListener('reset', () => setTimeout(fill, 0));
  form.addEventListener('submit', () => setTimeout(async () => { if (state.reload) await state.reload(); else { try { state.data = await state.call('get'); } catch { /* keep */ } } fill(); }, 2500));
  document.getElementById('student-roster')?.addEventListener('mod-open', () => { fill(); pick(); });
  if (sel) { sel.addEventListener('change', () => { sel.dataset.touched = '1'; }); new MutationObserver(pick).observe(sel, { childList: true }); place.addEventListener('reset', () => { delete sel.dataset.touched; setTimeout(pick, 0); }); }
}

function css() {
  if (document.getElementById('su-parts-css')) return;
  const st = document.createElement('style'); st.id = 'su-parts-css';
  st.textContent = '.su-box .hint{color:var(--mut);font-size:.9rem}.su-card{border:1px solid var(--line);border-radius:18px;padding:16px 18px;margin:14px 0;background:rgba(8,13,28,.45)}.su-card h4{margin:0 0 10px;color:var(--gold2)}'
    + '.su-row{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-top:10px}.su-row button,.su-box .actions button{width:auto}.su-box button.gold{background:linear-gradient(135deg,#d7b66c,#eacb80);color:#120d02;font-weight:700;border-color:#d7b66c}'
    + '.su-checks{display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px 14px;margin:8px 0}.su-checks label,.su-tog{display:flex;align-items:center;gap:8px;font-size:.95rem}.su-checks input,.su-tog input{width:auto;margin:0}'
    + '.su-chips{display:flex;flex-wrap:wrap;gap:6px;margin:8px 0}.su-chip{padding:3px 10px;border-radius:99px;border:1px solid var(--line);font-size:.85rem}.su-name{font-size:1.15rem;color:var(--gold2)}'
    + '.su-two,.su-box .two{display:grid;grid-template-columns:1fr 1fr;gap:12px}.su-box label{display:block;margin:8px 0}.su-sub{margin:22px 0 4px;color:var(--gold2)}.su-box .msg.ok{color:#34D399}.su-box .msg.err{color:#F87171}'
    + '.su-box .scard{border:1px solid var(--line);border-radius:18px;padding:16px 18px;background:rgba(8,13,28,.45)}.su-box .fsec{font-size:1.05rem;margin:16px 0 6px;color:var(--gold2)}.su-box .ferr{display:block;color:#F87171;font-size:.85rem}'
    + '.su-box .rx-check{display:flex;align-items:center;gap:8px}.su-box .rx-check input{width:auto}.su-box .actions{margin-top:12px}'
    + '@media(max-width:760px){.su-two,.su-box .two{grid-template-columns:1fr}.su-box .rx-set{grid-template-columns:1fr}}';
  document.head.append(st);
}
