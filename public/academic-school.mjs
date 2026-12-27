// Batch 38: the school's Academic Setup, laid out like the coaching centre's (Settings → Academic Setup).
// Count tiles on top, then cards; each card opens one part with "← Academic Setup" to go back.
// The forms and lists are the school's own (sign-in.mjs saves them); this file only arranges them and adds quick picks.
// Everything is built with createElement: no markup is parsed from text.

const SVG_NS = 'http://www.w3.org/2000/svg';
const PATHS = {
  cal: [['rect', { x: 3, y: 5, width: 18, height: 16, rx: 2 }], ['path', { d: 'M3 10h18M8 3v4M16 3v4' }]],
  cap: [['path', { d: 'M2 9l10-5 10 5-10 5z' }], ['path', { d: 'M6 11v5c0 1.5 3 3 6 3s6-1.5 6-3v-5' }]],
  split: [['rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }], ['path', { d: 'M12 4v16M3 12h18' }]],
  book: [['path', { d: 'M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z' }], ['path', { d: 'M4 19V5' }]],
  grid: [['rect', { x: 3, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 3, width: 7, height: 7, rx: 1 }], ['rect', { x: 3, y: 14, width: 7, height: 7, rx: 1 }], ['rect', { x: 14, y: 14, width: 7, height: 7, rx: 1 }]],
  layers: [['path', { d: 'M12 3l9 5-9 5-9-5z' }], ['path', { d: 'M3 13l9 5 9-5' }]],
  sliders: [['path', { d: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12' }], ['circle', { cx: 16, cy: 6, r: 2 }], ['circle', { cx: 10, cy: 12, r: 2 }], ['circle', { cx: 18, cy: 18, r: 2 }]],
  arrow: [['path', { d: 'M9 6l6 6-6 6' }]],
};
const icon = (name) => {
  const span = document.createElement('span'); span.className = 'as-ico'; span.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS(SVG_NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: '20', height: '20', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) svg.setAttribute(k, v);
  for (const [tag, attrs] of PATHS[name] || []) { const e = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); svg.append(e); }
  span.append(svg); return span;
};
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v === true ? '' : String(v)); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) n.append(c);
  return n;
};
// The same class list as the coaching centre (academic-ui.mjs), with the school's usual names first.
export const SCHOOL_CLASSES = ['Nursery', 'LKG', 'UKG', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12'];
// The coaching centre's full subject list (academic-ui.mjs ALL_SUBJECTS), plus Physical Education for schools.
export const COMMON_SUBJECTS = ['English', 'Bengali', 'Hindi', 'Sanskrit', 'Mathematics', 'Science', 'Physical Science', 'Life Science', 'Environmental Studies', 'Social Science', 'History', 'Geography', 'Civics', 'Physics', 'Chemistry', 'Biology', 'Computer Science', 'Accountancy', 'Commerce', 'Economics', 'Reasoning', 'General Knowledge', 'Spoken English', 'Handwriting', 'Drawing', 'Art', 'Music', 'Dance', 'Physical Education'];
// The same ids sign-in.mjs gives when it saves (slug of the name).
export const slugOf = (text, max) => String(text || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
// What the lists already hold (sign-in.mjs writes them): "1. Class 8", "Class 8 - Section A", "English (ENG)", "Class 8 - English", "2026-27 (2026-04-01 to 2027-03-31) - active".
const itemsOf = (ul) => [...ul.children].map((li) => (li.firstChild && li.firstChild.nodeType === 3 ? li.firstChild.textContent : li.textContent).trim()).filter(Boolean);
export function countsFrom({ years, classes, sections, subjects, mappings }) {
  const classNames = classes.map((t) => t.replace(/^\d+\.\s*/, ''));
  const mapped = new Set(mappings.map((t) => t.split(' - ')[0]));
  const active = years.find((t) => / - active\b/.test(t));
  return { years: years.length, active: active ? active.split(' (')[0] : '', classes: classNames.length, classNames, sections: sections.length, subjects: subjects.length, usedIn: (name) => mappings.filter((t) => same(t.split(' - ').slice(1).join(' - '), name)).length,
    subjectNames: subjects.map((t) => t.replace(/\s*\([^)]*\)\s*$/, '')), configured: classNames.filter((c) => mapped.has(c)).length };
}
// The display order for a tapped class: Class 6 → 6; Nursery, LKG and UKG come first.
// Batch 43: the same order as Classes offered: Nursery 1, LKG 2, UKG 3, Class 1 = 4 … Class 12 = 15; any other class after them.
// Batch 60: KG 1 / Jr KG sit where LKG does, KG 2 / Sr KG where UKG does (same as the server).
const CLASS_ALIAS = { 'kg 1': 'lkg', 'kg1': 'lkg', 'kg-1': 'lkg', 'jr kg': 'lkg', 'junior kg': 'lkg', 'lower kg': 'lkg', 'kg 2': 'ukg', 'kg2': 'ukg', 'kg-2': 'ukg', 'sr kg': 'ukg', 'senior kg': 'ukg', 'upper kg': 'ukg' };
const classKey = (name) => { const k = String(name || '').trim().toLowerCase().replace(/\s+/g, ' '); return CLASS_ALIAS[k] || k; };
export const orderOf = (name, count) => { const i = SCHOOL_CLASSES.findIndex((x) => x.toLowerCase() === classKey(name)); return i >= 0 ? i + 1 : Math.min(100, Math.max(16, count + 1)); };
// Sort classes the way Classes offered shows them (known names first in their natural order, then the rest by their own order).
export const byNatural = (a, b) => { const ia = orderOf(a.name, 99); const ib = orderOf(b.name, 99); const ka = ia <= 15 ? ia : 100 + (Number(a.order) || 99); const kb = ib <= 15 ? ib : 100 + (Number(b.order) || 99); return ka - kb || String(a.name).localeCompare(String(b.name)); };

export function enhanceAcademic({ remove, apply, call, reload } = {}) {
  const section = document.getElementById('academic-setup'); if (!section || section.dataset.asReady) return; section.dataset.asReady = '1';
  if (!document.getElementById('as-style')) document.head.append(el('style', { id: 'as-style' }, CSS + MAPPING_CSS));
  const lists = { years: '#year-list', classes: '#class-list', sections: '#section-list', subjects: '#subject-list', mappings: '#mapping-list' };
  for (const k of Object.keys(lists)) lists[k] = section.querySelector(lists[k]);
  const forms = { years: '#year-form', classes: '#class-form', sections: '#section-form', subjects: '#subject-form', mappings: '#mapping-form' };
  for (const k of Object.keys(forms)) forms[k] = section.querySelector(forms[k]);
  if (Object.values(lists).some((x) => !x) || Object.values(forms).some((x) => !x)) return;
  const title = section.querySelector('#academic-title'); const status = section.querySelector('#academic-status');
  const read = () => countsFrom(Object.fromEntries(Object.entries(lists).map(([k, ul]) => [k, itemsOf(ul)])));

  // The parts: each holds its old heading's list and form.
  const PARTS = [
    ['years', 'Academic years', 'Add the school year and make it active.', 'cal', 'Academic years'],
    ['classes', 'Classes offered', 'Choose the classes your school teaches.', 'cap', 'Classes offered'],
    ['sections', 'Sections', 'Divide a class into sections, for example A and B.', 'split', 'Sections'],
    ['subjects', 'Subject library', 'One list of subjects for your school.', 'book', 'Subject library'],
    ['mappings', 'Class-subject mapping', 'Set the subjects taught in each class.', 'grid', 'Class-subject mapping'],
  ];
  // Batch 40: Curriculum templates and Admission preferences open here, inside Academic Setup (their screens are moved in).
  const ADOPT = [['templates', 'setup-curriculum', 'Curriculum templates', 'Save a subject combination and reuse it.', 'layers'], ['prefs', 'setup-admission', 'Admission preferences', 'How the new-student form behaves.', 'sliders']];
  const panes = {};
  for (const [k, , hint, , heading] of PARTS) {
    const old = forms[k].previousElementSibling && forms[k].previousElementSibling.previousElementSibling; // the old <h4>
    if (old && old.tagName === 'H4') old.remove();
    panes[k] = el('div', { class: 'as-pane', hidden: true, 'data-part': k }, el('div', { class: 'as-head' }, el('h4', {}, heading), el('p', { class: 'as-hint' }, hint)));
    panes[k].append(el('div', { class: 'as-card' }, forms[k]), el('div', { class: 'as-card as-listcard' }, el('h5', {}, 'Saved'), lists[k], el('p', { class: 'as-empty' }, 'Nothing saved yet.')));
  }
  // Quick picks, like the coaching centre's tiles: tap a class or subject to add it (the school's own form saves it).
  const classTiles = el('div', { class: 'as-subjtiles', 'aria-label': 'Classes' });
  const note = el('p', { class: 'as-note', role: 'status' }); let busy = false;
  const say = (t, ok) => { note.textContent = t || ''; note.className = 'as-note' + (t ? (ok ? ' ok' : ' bad') : ''); };
  const untick = async (kind, id, label) => {
    if (!remove) { say('Removing is not available here.'); return; } if (busy) return; busy = true; say('Removing ' + label + '…', true);
    try { const r = await remove(kind, id); say(label + ' removed' + (r && (r.sections || r.subjects) ? ' (with ' + [r.sections ? r.sections + ' section(s)' : '', r.subjects ? r.subjects + ' subject link(s)' : ''].filter(Boolean).join(' and ') + ')' : '') + '.', true); }
    catch (e) { say(String((e && e.message) || 'Could not remove. Try again.').replace(/^.*?: /, '')); } finally { busy = false; }
  };
  const subjectTiles = el('div', { class: 'as-subjtiles', 'aria-label': 'Subjects' });
  // Batch 41: like the coaching centre, ticking only changes a draft; Save applies all the changes at once (Cancel puts the boxes back).
  const draft = { class: null, subject: null }; // null = same as saved
  const savedSet = (kind, c) => new Set((kind === 'class' ? c.classNames : c.subjectNames).map((x) => x.toLowerCase()));
  const pending = (kind) => { const c = read(); const saved = savedSet(kind, c); const d = draft[kind]; if (!d) return { add: [], drop: [] };
    const names = kind === 'class' ? c.classNames : c.subjectNames;
    return { add: [...d].filter((n) => !saved.has(n.toLowerCase())), drop: names.filter((n) => ![...d].some((x) => same(x, n))) }; };
  const toggle = (kind, name) => { const c = read(); if (!draft[kind]) draft[kind] = new Set(kind === 'class' ? c.classNames : c.subjectNames);
    const d = draft[kind]; const hit = [...d].find((x) => same(x, name)); if (hit) d.delete(hit); else d.add(name); const p = pending(kind); if (!p.add.length && !p.drop.length) draft[kind] = null; say(''); draw(); };
  // Batch 43: classes saved before had Nursery, LKG and UKG on the same order number as Class 1; Save classes puts them right.
  const needsTidy = () => itemsOf(lists.classes).some((t) => { const m = /^(\d+)\.\s*(.+)$/.exec(t); if (!m) return false; const o = orderOf(m[2], 99); return o <= 15 && o !== Number(m[1]); });
  const bars = {}; const saveBar = (kind, label) => { const count = el('span', { class: 'as-pend' });
    const save = el('button', { type: 'button', class: 'as-save', onclick: () => commit(kind) }, 'Save ' + label); const cancel = el('button', { type: 'button', class: 'as-cancel', onclick: () => { draft[kind] = null; say(''); draw(); } }, 'Cancel');
    bars[kind] = { count, save, cancel }; return el('div', { class: 'as-bar' }, count, el('span', { class: 'as-bar-btns' }, cancel, save)); };
  async function commit(kind) {
    const p = pending(kind); if (!p.add.length && !p.drop.length && !(kind === 'class' && needsTidy())) { say('Nothing to save: no box was changed.', true); return; }
    if (!apply) { say('Saving is not available here.'); return; } if (busy) return; busy = true; const b = bars[kind]; b.save.disabled = true; say('Saving…', true);
    const c = read(); const add = p.add.map((n) => (kind === 'class' ? { name: n, order: orderOf(n, c.classes) } : { name: n, code: '' }));
    const remove = p.drop.map((n) => slugOf(n, kind === 'class' ? 20 : 30));
    try { const r = await apply(kind, add, remove); draft[kind] = null;
      const parts = []; if (r.added) parts.push(r.added + ' added'); if (r.removed) parts.push(r.removed + ' removed');
      if (!p.add.length && !p.drop.length) { say('Saved. The classes are now in order: Nursery, LKG, UKG, Class 1 and up.', true); return; }
      if (r.kept && r.kept.length) say('Saved' + (parts.length ? ' (' + parts.join(', ') + ')' : '') + '. Not removed: ' + r.kept.join(' '), false); else say('Saved. ' + (parts.join(', ') || 'No changes') + '.', true);
    } catch (e) { say(String((e && e.message) || 'Could not save. Try again.').replace(/^.*?: /, '')); } finally { busy = false; b.save.disabled = false; draw(); }
  }
  panes.classes.insertBefore(el('div', { class: 'as-card' }, el('h5', {}, 'Tick the classes you teach'), el('p', { class: 'as-hint' }, 'Tick the classes you teach and untick the ones you do not, then press Save classes. A class with students, fee amounts, exams or a timetable cannot be removed. For any other name, use the form below.'), classTiles, saveBar('class', 'classes')), panes.classes.children[1]);
  panes.subjects.insertBefore(el('div', { class: 'as-card' }, el('h5', {}, 'Subjects (' + COMMON_SUBJECTS.length + ')'), el('p', { class: 'as-hint' }, 'The same subjects as the coaching centre. Tick and untick, then press Save subjects. A subject still used by a class cannot be removed. For any other subject or a subject code, use the form below.'), subjectTiles, saveBar('subject', 'subjects')), panes.subjects.children[1]);
  // Batch 42: the coaching-style mapping screen replaces the old add-one-pair form (the old list stays hidden, for the counts).
  let mapper = null;
  if (call) { const host = el('div', { class: 'mp-host' }); for (const card of [...panes.mappings.querySelectorAll(':scope > .as-card')]) card.hidden = true; panes.mappings.append(host);
    panes.mappings.querySelector('.as-head .as-hint').textContent = 'Pick a class on the left, tick its subjects on the right. New students in that class get them automatically.';
    mapper = mountMapping(host, { call, reload: reload || (async () => {}), gotoLibrary: (k) => show(k) }); }
  panes.years.querySelector('.as-card').prepend(el('p', { class: 'as-hint' }, 'Add the year, then press Activate next to it in the list. Only one year can be active; close it at the end of the year.'));

  const stats = el('div', { class: 'as-stats' }); const cards = el('div', { class: 'as-cards' });
  const overview = el('div', { class: 'as-overview' }, el('p', { class: 'as-hint as-lead' }, 'Configure once. New students then get the right classes and subjects automatically.'), stats, cards);
  const crumb = el('div', { class: 'as-crumb', hidden: true }, el('button', { type: 'button', class: 'as-back', onclick: () => show('') }, '← Academic Setup'), el('span', {}));
  for (const [k, , title2, hint2] of ADOPT) panes[k] = el('div', { class: 'as-pane', hidden: true, 'data-part': k }, el('div', { class: 'as-head' }, el('h4', {}, title2), el('p', { class: 'as-hint' }, hint2)), el('p', { class: 'as-hint as-wait' }, 'Loading.'));
  status.after(crumb, note, overview, ...Object.values(panes));
  if (title) title.textContent = 'Academic Setup';

  const open = (k) => () => show(k);
  const CARDS = [...PARTS.map(([k, t, d, ic]) => [t, d, ic, open(k)]), ...ADOPT.map(([k, , t, d, ic]) => [t, d, ic, open(k)])];
  // Move the two screens in as soon as they exist (school-setup.mjs fills them when they are opened).
  const adopt = () => { let all = true; for (const [k, secId] of ADOPT) { const sec = document.getElementById(secId); if (!sec) { all = false; continue; }
    if (sec.parentNode !== panes[k]) { panes[k].querySelector('.as-wait')?.remove(); sec.querySelector(':scope > h3')?.setAttribute('hidden', ''); sec.classList.remove('mod', 'su-on'); sec.classList.add('as-adopted'); panes[k].append(sec); } } return all; };
  if (!adopt()) { let tries = 0; const t = setInterval(() => { if (adopt() || ++tries > 60) clearInterval(t); }, 500); }
  cards.append(...CARDS.map(([t, d, ic, go]) => el('button', { type: 'button', class: 'as-navcard', onclick: go }, icon(ic), el('span', { class: 'as-nct' }, el('b', {}, t), el('small', {}, d)), icon('arrow'))));

  let current = '';
  function show(k) {
    const open2 = current === 'classes' ? 'class' : current === 'subjects' ? 'subject' : '';
    if (open2 && draft[open2] && k !== current) { if (typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; draft[open2] = null; }
    if (current === 'mappings' && mapper && mapper.isDirty() && k !== current) { if (typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; mapper.discard(); }
    current = k; overview.hidden = !!k; crumb.hidden = !k;
    for (const [pk, p] of Object.entries(panes)) p.hidden = pk !== k;
    const part = PARTS.find((x) => x[0] === k) || ADOPT.find((x) => x[0] === k); crumb.lastChild.textContent = part ? (part[4] && ADOPT.includes(part) ? part[2] : part[1]) : ''; say('');
    const adopted = ADOPT.find((x) => x[0] === k); if (adopted) { adopt(); const sec = document.getElementById(adopted[1]); if (sec) { sec.hidden = false; sec.dispatchEvent(new CustomEvent('mod-open', { bubbles: false })); } }
    if (k === 'classes' && !forms.classes.elements.namedItem('order').value) forms.classes.elements.namedItem('order').value = String(read().classes + 1);
    if (k === 'mappings' && mapper) mapper.load();
    if (k) section.scrollIntoView({ block: 'start' });
  }
  function draw() {
    const c = read();
    const stat = (label, value) => el('div', { class: 'as-stat' }, el('small', {}, label), el('b', {}, String(value)));
    stats.replaceChildren(stat('Active year', c.active || 'None'), stat('Classes', c.classes), stat('Sections', c.sections), stat('Subject library', c.subjects), stat('Configured classes', c.configured + '/' + c.classes));
    const box = (on, label, onclick) => el('button', { type: 'button', role: 'checkbox', class: 'as-tile as-check' + (on ? ' on' : ''), 'aria-checked': String(on), onclick }, el('span', { class: 'as-sq', 'aria-hidden': 'true' }, on ? '✓' : ''), label);
    const isOn = (kind, n) => (draft[kind] ? [...draft[kind]] : kind === 'class' ? c.classNames : c.subjectNames).some((x) => same(x, n));
    const wasOn = (kind, n) => (kind === 'class' ? c.classNames : c.subjectNames).some((x) => same(x, n));
    const mark = (kind, n) => (isOn(kind, n) === wasOn(kind, n) ? null : el('span', { class: 'as-chg' }, isOn(kind, n) ? 'will be added' : 'will be removed'));
    classTiles.replaceChildren(...[...SCHOOL_CLASSES, ...c.classNames.filter((n) => !SCHOOL_CLASSES.some((s) => same(s, n)))].map((n) => {
      const b = box(isOn('class', n), n, () => toggle('class', n)); const m = mark('class', n); if (m) b.append(m); return b; }));
    subjectTiles.replaceChildren(...[...COMMON_SUBJECTS, ...c.subjectNames.filter((n) => !COMMON_SUBJECTS.some((s) => same(s, n)))].map((n) => { const was = wasOn('subject', n);
      const used = was ? c.usedIn(n) : 0; /* like the coaching centre: how many classes use it */
      const b = box(isOn('subject', n), n, () => toggle('subject', n)); const m = mark('subject', n); if (m) b.append(m);
      return el('div', { class: 'as-subj' }, b, el('small', {}, was ? (used ? 'Used in ' + used + ' class' + (used === 1 ? '' : 'es') : 'Not used yet') : 'Not added')); }));
    for (const kind of ['class', 'subject']) { const b = bars[kind]; if (!b) continue; const p = pending(kind); const n = p.add.length + p.drop.length;
      b.count.textContent = n ? n + ' change' + (n === 1 ? '' : 's') + ' not saved' + (p.add.length ? ' · ' + p.add.length + ' to add' : '') + (p.drop.length ? ' · ' + p.drop.length + ' to remove' : '') : 'No changes';
      if (kind === 'class' && !n && needsTidy()) b.count.textContent = 'Press Save classes once to put the classes in order (Nursery, LKG, UKG, Class 1 and up).';
      b.count.classList.toggle('on', !!n || (kind === 'class' && needsTidy())); b.cancel.disabled = !n; b.save.disabled = busy; }
    for (const [k, ul] of Object.entries(lists)) { const e = panes[k].querySelector('.as-empty'); if (e) e.hidden = ul.children.length > 0; }
    for (const li of lists.mappings.children) { if (li.querySelector('.as-x')) continue; const t = (li.firstChild && li.firstChild.textContent || '').trim(); const [cn, ...rest] = t.split(' - '); const sn = rest.join(' - '); if (!cn || !sn) continue;
      li.append(' ', el('button', { type: 'button', class: 'as-x', 'aria-label': 'Remove ' + sn + ' from ' + cn, onclick: () => untick('mapping', slugOf(cn, 20) + '_' + slugOf(sn, 30), sn + ' from ' + cn) }, 'Remove')); }
  }
  const mo = new MutationObserver(draw); for (const ul of Object.values(lists)) mo.observe(ul, { childList: true, subtree: true, characterData: true }); // the lists only: draw changes the tiles
  // Opening the module again shows the overview.
  section.addEventListener('mod-open', () => show(''));
  draw(); show('');
  return { show, draw, get current() { return current; } };
}

const CSS = '#academic-setup .as-lead{margin:-4px 0 16px}#academic-setup .as-hint{color:var(--mut,#9fa8bd);font-size:.92rem;margin:.2rem 0 .7rem}'
  + '#academic-setup .as-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin:0 0 18px}#academic-setup .as-stat{border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:14px 18px;background:rgba(12,19,38,.6)}'
  + '#academic-setup .as-stat small{display:block;color:var(--mut,#9fa8bd);font-size:.85rem;margin-bottom:6px}#academic-setup .as-stat b{display:block;font-size:1.45rem;color:var(--gold2,#ecd592);font-variant-numeric:tabular-nums}'
  + '#academic-setup .as-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:14px}'
  + '#academic-setup .as-navcard{display:flex;align-items:center;gap:14px;width:100%;text-align:left;padding:18px;border:1px solid rgba(201,162,74,.25);border-radius:16px;background:rgba(12,19,38,.6);color:var(--ink,#f4efe3);cursor:pointer;font:inherit}'
  + '#academic-setup .as-navcard:hover,#academic-setup .as-navcard:focus-visible{border-color:var(--gold,#c9a24a)}#academic-setup .as-navcard>.as-ico:first-child{display:grid;place-items:center;width:42px;height:42px;flex:0 0 42px;border-radius:12px;background:rgba(201,162,74,.14);color:var(--gold,#c9a24a)}'
  + '#academic-setup .as-navcard>.as-ico:last-child{margin-left:auto;color:var(--mut,#9fa8bd)}#academic-setup .as-nct b{display:block;font-size:1.05rem;margin-bottom:3px}#academic-setup .as-nct small{display:block;color:var(--mut,#9fa8bd);font-size:.88rem}'
  + '#academic-setup .as-crumb{display:flex;align-items:center;gap:12px;margin:0 0 12px}#academic-setup .as-crumb span{color:var(--mut,#9fa8bd)}#academic-setup .as-back{width:auto}'
  + '#academic-setup .as-head h4{margin:0 0 2px;font-size:1.3rem}#academic-setup .as-card{border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:16px 18px;margin:12px 0;background:rgba(12,19,38,.55)}#academic-setup .as-card h5{margin:0 0 6px;font-size:1rem}'
  + '#academic-setup .as-listcard ul{margin:0;padding-left:1.1rem}#academic-setup .as-listcard li{margin:.35rem 0}#academic-setup .as-empty{color:var(--mut,#9fa8bd);margin:0}'
  + '#academic-setup .as-tiles{display:flex;flex-wrap:wrap;gap:8px}#academic-setup .as-tile{width:auto;min-height:40px;padding:8px 14px;border-radius:12px;border:1px solid rgba(201,162,74,.3);background:rgba(8,13,28,.6);color:var(--ink,#f4efe3);cursor:pointer;font:inherit}'
  + '#academic-setup .as-tile:hover:not([disabled]){border-color:var(--gold,#c9a24a)}#academic-setup .as-tile.on{background:rgba(201,162,74,.18);border-color:var(--gold,#c9a24a);color:var(--gold2,#ecd592);cursor:default;opacity:1}'
  + '#academic-setup .as-check{display:flex;align-items:center;gap:10px;width:100%;text-align:left}#academic-setup .as-sq{display:grid;place-items:center;width:20px;height:20px;flex:0 0 20px;border-radius:5px;border:1.5px solid rgba(201,162,74,.6);font-size:.8rem;line-height:1}'
  + '#academic-setup .as-check.on .as-sq{background:var(--gold,#c9a24a);border-color:var(--gold,#c9a24a);color:#120d02;font-weight:700}#academic-setup .as-tile.on{cursor:pointer}'
  + '#academic-setup .as-note{margin:0 0 10px;min-height:1.2em}#academic-setup .as-note.ok{color:#8fe0a5}#academic-setup .as-note.bad{color:#ffb4b6}#academic-setup .as-x{width:auto;padding:2px 10px;font-size:.82rem;margin-left:8px}'
  + '#academic-setup .as-bar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:14px;padding-top:14px;border-top:1px solid rgba(201,162,74,.2)}#academic-setup .as-bar-btns{display:flex;gap:8px}'
  + '#academic-setup .as-pend{color:var(--mut,#9fa8bd)}#academic-setup .as-pend.on{color:var(--gold2,#ecd592);font-weight:600}#academic-setup .as-cancel,#academic-setup .as-save{width:auto}'
  + '#academic-setup .as-save{background:linear-gradient(120deg,#b88a2e,#f3dfa2 50%,#c9a24a);color:#120d02;border:0;font-weight:600}#academic-setup .as-chg{margin-left:auto;font-size:.75rem;color:var(--gold2,#ecd592);font-style:italic}'
  + '#academic-setup .as-adopted{display:block;border:0;padding:0;background:none;box-shadow:none}'
  + '#academic-setup .as-subjtiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:10px}#academic-setup .as-subj{display:flex;flex-direction:column;gap:4px}#academic-setup .as-subj small{color:var(--mut,#9fa8bd);font-size:.8rem;padding-left:4px}#academic-setup .as-subj .as-tile{width:100%;text-align:left}';

// Batch 42: Class-subject mapping copied from the coaching centre (academic-ui.mjs acMapping): classes on the left, the subjects of the
// chosen class as tick boxes on the right, with search, Select all, Clear, Apply template, Save changes, Copy to classes and Save as template.
// Data comes from the school's own schoolSetup server step (get: classes, subjects, classSubjects, templates; mappingSet; templatesSave).
export const MAX_SUBJECTS = 25;
export function mountMapping(root, { call, reload, gotoLibrary }) {
  let D = null; let cls = ''; let working = new Set(); let query = ''; let dirty = false; let copying = null;
  const msg = el('p', { class: 'as-note', role: 'status' }); const say = (t, ok) => { msg.textContent = t || ''; msg.className = 'as-note' + (t ? (ok ? ' ok' : ' bad') : ''); };
  const left = el('div', { class: 'mp-list', role: 'tablist', 'aria-label': 'Classes' }); const right = el('div', { class: 'mp-panel' });
  const nameOf = (id) => (D.subjects.find((x) => x.id === id) || { name: id }).name; const className = (id) => (D.classes.find((x) => x.id === id) || { name: id }).name;
  const mapOf = (c) => D.classSubjects[c] || [];
  const guard = (fn) => { if (dirty && typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; dirty = false; fn(); };
  async function load(keep) {
    root.replaceChildren(el('p', { class: 'as-hint' }, 'Loading.'));
    try { D = await call('get'); } catch (e) { root.replaceChildren(el('p', { class: 'as-note bad' }, String((e && e.message) || 'Could not load. Try again.').replace(/^.*?: /, '')), el('button', { type: 'button', onclick: () => load() }, 'Retry')); return; }
    D.classes.sort(byNatural); // Batch 43: Nursery, LKG, UKG, Class 1 … like Classes offered
    if (!D.classes.length) { root.replaceChildren(el('p', { class: 'as-hint' }, 'Choose your classes first.'), el('button', { type: 'button', onclick: () => gotoLibrary('classes') }, 'Choose classes')); return; }
    if (!keep || !D.classes.some((c) => c.id === cls)) cls = D.classes[0].id;
    working = new Set(mapOf(cls)); dirty = false; copying = null;
    root.replaceChildren(el('div', { class: 'mp-grid' }, left, right)); paintLeft(); paintRight();
  }
  const status = (c) => { const n = mapOf(c).length; return n ? n + ' subject' + (n > 1 ? 's' : '') : 'Not configured'; };
  function paintLeft() {
    left.replaceChildren(...D.classes.map((c) => el('button', { type: 'button', role: 'tab', class: 'mp-item' + (c.id === cls ? ' on' : ''), 'aria-selected': String(c.id === cls),
      onclick: () => { if (c.id === cls) return; guard(() => { cls = c.id; working = new Set(mapOf(cls)); query = ''; copying = null; say(''); paintLeft(); paintRight(); }); } },
    el('i', { class: 'mp-dot ' + (mapOf(c.id).length ? 'good' : 'warn'), 'aria-hidden': 'true' }), el('span', { class: 'mp-cn' }, c.name), el('small', {}, status(c.id)))));
  }
  const options = () => { const ids = new Set([...D.subjects.map((x) => x.id), ...mapOf(cls), ...working]); return [...ids].sort((a, b) => nameOf(a).localeCompare(nameOf(b))); };
  function paintRight() {
    const cnt = el('span', { class: 'mp-pill' }); const grid = el('div', { class: 'as-subjtiles' });
    const shown = () => options().filter((id) => !query || nameOf(id).toLowerCase().includes(query));
    const paintTiles = () => { cnt.textContent = working.size + ' selected'; const opts = shown();
      grid.replaceChildren(...(opts.length ? opts.map((id) => { const on = working.has(id);
        return el('button', { type: 'button', role: 'checkbox', class: 'as-tile as-check' + (on ? ' on' : ''), 'aria-checked': String(on), onclick: () => {
          if (working.has(id)) working.delete(id); else if (working.size >= MAX_SUBJECTS) { say('A class can have up to ' + MAX_SUBJECTS + ' subjects.'); return; } else working.add(id); dirty = true; paintTiles(); } },
        el('span', { class: 'as-sq', 'aria-hidden': 'true' }, on ? '✓' : ''), nameOf(id)); })
        : [el('p', { class: 'as-hint' }, D.subjects.length ? 'No subject matches your search.' : 'Your subject library is empty.')])); };
    const search = el('input', { type: 'search', placeholder: 'Search subjects', 'aria-label': 'Search subjects', value: query, oninput: (e) => { query = e.target.value.trim().toLowerCase(); paintTiles(); } });
    const tpl = el('select', { 'aria-label': 'Apply curriculum template', onchange: (e) => { const t = D.templates.find((x) => x.id === e.target.value); e.target.value = ''; if (!t) return;
      if (working.size && typeof confirm === 'function' && !confirm('Replace the ticked subjects with the template "' + t.name + '"? You can still change them before saving.')) return;
      working = new Set(t.subjects.filter((id) => D.subjects.some((x) => x.id === id)).slice(0, MAX_SUBJECTS)); dirty = true; paintTiles(); } },
    el('option', { value: '' }, D.templates.length ? 'Apply template…' : 'No templates yet'), ...D.templates.map((t) => el('option', { value: t.id }, t.name)));
    const save = async () => { say('Saving.', true);
      try { const r = await call('mappingSet', { classIds: [cls], subjectIds: [...working], mode: 'replace' }); await reload(); const keepCls = cls; await load(true); cls = keepCls;
        say('Saved. New students in ' + className(cls) + ' will get these subjects. Existing students are not changed.' + (r.kept && r.kept.length ? ' Kept because of exams: ' + r.kept.join(', ') + '.' : ''), !(r.kept && r.kept.length)); } catch (e) { say(String((e && e.message) || 'Could not save.').replace(/^.*?: /, '')); } };
    const saveTpl = async () => { if (!working.size) { say('Tick at least one subject first.'); return; }
      const name = String((typeof prompt === 'function' && prompt('Template name', className(cls) + ' subjects')) || '').trim().replace(/\s+/g, ' '); if (!name) return;
      if (D.templates.length >= 30) { say('You can keep up to 30 templates.'); return; } if (D.templates.some((t) => t.name.toLowerCase() === name.toLowerCase())) { say('A template with that name already exists.'); return; }
      say('Saving.', true); try { const r = await call('templatesSave', { templates: [...D.templates, { name: name.slice(0, 60), subjects: [...working] }] }); D.templates = r.templates; paintRight(); say('Saved as a template.', true); } catch (e) { say(String((e && e.message) || 'Could not save.').replace(/^.*?: /, '')); } };
    const copyBox = el('div', { class: 'mp-copy', hidden: true });
    const openCopy = () => { if (!working.size) { say('Tick at least one subject first.'); return; } copying = { chosen: new Set(), mode: 'merge' }; paintCopy(); };
    function paintCopy() {
      if (!copying) { copyBox.hidden = true; return; } copyBox.hidden = false;
      const targets = D.classes.filter((c) => c.id !== cls); const subjects = [...working];
      const result = (c) => (copying.mode === 'replace' ? subjects : [...new Set([...mapOf(c), ...subjects])]);
      const picked = targets.filter((c) => copying.chosen.has(c.id));
      const radio = (v, label) => el('label', { class: 'mp-radio' }, el('input', { type: 'radio', name: 'mp-mode', value: v, checked: copying.mode === v, onchange: () => { copying.mode = v; paintCopy(); } }), ' ' + label);
      const apply = el('button', { type: 'button', class: 'as-save', disabled: !picked.length, onclick: async () => {
        if (copying.mode === 'replace' && picked.some((c) => mapOf(c.id).length) && typeof confirm === 'function' && !confirm('Replace the existing subjects of the selected classes?')) return;
        say('Saving.', true); try { const r = await call('mappingSet', { classIds: picked.map((c) => c.id), subjectIds: subjects, mode: copying.mode }); await reload(); const keepCls = cls; const keepWorking = new Set(working); const wasDirty = dirty;
          await load(true); cls = keepCls; working = keepWorking; dirty = wasDirty; paintLeft(); paintRight(); say('Copied to ' + picked.map((c) => c.name).join(', ') + '.' + (r.kept && r.kept.length ? ' Kept because of exams: ' + r.kept.join(', ') + '.' : ''), true); } catch (e) { say(String((e && e.message) || 'Could not copy.').replace(/^.*?: /, '')); } } }, 'Apply');
      copyBox.replaceChildren(el('h5', {}, 'Copy subjects to classes'), el('p', { class: 'as-hint' }, 'Subjects: ' + subjects.map(nameOf).join(', ')),
        el('div', { class: 'mp-tools' }, el('b', {}, 'Target classes'), el('span', {}, el('button', { type: 'button', onclick: () => { targets.forEach((c) => copying.chosen.add(c.id)); paintCopy(); } }, 'Select all'), ' ',
          el('button', { type: 'button', onclick: () => { copying.chosen.clear(); paintCopy(); } }, 'Clear'))),
        el('div', { class: 'as-subjtiles' }, ...(targets.length ? targets.map((c) => { const on = copying.chosen.has(c.id);
          return el('button', { type: 'button', role: 'checkbox', class: 'as-tile as-check' + (on ? ' on' : ''), 'aria-checked': String(on), onclick: () => { if (on) copying.chosen.delete(c.id); else copying.chosen.add(c.id); paintCopy(); } },
            el('span', { class: 'as-sq', 'aria-hidden': 'true' }, on ? '✓' : ''), c.name); }) : [el('p', { class: 'as-hint' }, 'There are no other classes. Add classes first.')])),
        el('div', { class: 'mp-radios' }, radio('merge', 'Add to their subjects'), radio('replace', 'Replace their subjects')),
        el('div', { class: 'mp-preview' }, ...(picked.length ? picked.map((c) => { const before = mapOf(c.id).length; const after = result(c.id).length; const warn = copying.mode === 'replace' && before > 0;
          return el('p', { class: warn ? 'warn' : '' }, el('b', {}, c.name + ': '), before + ' → ' + after + ' subjects' + (warn ? ' (replaces ' + before + ' existing)' : '')); }) : [el('p', { class: 'as-hint' }, targets.length ? 'Choose the classes to change.' : '')])),
        el('div', { class: 'mp-bar' }, el('button', { type: 'button', onclick: () => { copying = null; paintCopy(); } }, 'Cancel'), apply));
    }
    right.replaceChildren(el('div', { class: 'mp-head' }, el('h3', {}, className(cls)), cnt),
      el('div', { class: 'mp-tools' }, search, el('button', { type: 'button', onclick: () => { for (const id of shown()) { if (working.size >= MAX_SUBJECTS) break; working.add(id); } dirty = true; paintTiles(); } }, 'Select all'),
        el('button', { type: 'button', onclick: () => { working = new Set(); dirty = true; paintTiles(); } }, 'Clear'), tpl),
      grid, el('p', { class: 'as-hint' }, 'Missing a subject? ', el('a', { href: '#', onclick: (e) => { e.preventDefault(); guard(() => gotoLibrary('subjects')); } }, 'Add it to the subject library'), '.'), msg,
      el('div', { class: 'mp-bar' }, el('button', { type: 'button', class: 'as-save', onclick: save }, 'Save changes'), el('button', { type: 'button', onclick: openCopy }, 'Copy to classes'), el('button', { type: 'button', onclick: saveTpl }, 'Save as template')), copyBox);
    paintTiles(); paintCopy();
  }
  return { load, isDirty: () => dirty, discard: () => { dirty = false; } };
}
export const MAPPING_CSS = '#academic-setup .mp-grid{display:grid;grid-template-columns:minmax(170px,260px) minmax(0,1fr);gap:16px;align-items:start}#academic-setup .mp-panel,#academic-setup .mp-list{min-width:0}@media (max-width:900px){#academic-setup .mp-grid{grid-template-columns:1fr}}#academic-setup .mp-host{container-type:inline-size}@container (max-width:720px){.mp-grid{grid-template-columns:1fr !important}}'
  + '#academic-setup .mp-list{display:flex;flex-direction:column;gap:6px;border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:8px;background:rgba(12,19,38,.55)}'
  + '#academic-setup .mp-item{display:grid;grid-template-columns:14px 1fr;column-gap:10px;text-align:left;width:100%;padding:10px 12px;border:0;border-left:3px solid transparent;border-radius:10px;background:none;color:var(--ink,#f4efe3);cursor:pointer;font:inherit}'
  + '#academic-setup .mp-item.on{background:rgba(201,162,74,.12);border-left-color:var(--gold,#c9a24a)}#academic-setup .mp-item small{grid-column:2;color:var(--mut,#9fa8bd);font-size:.85rem}'
  + '#academic-setup .mp-dot{width:9px;height:9px;border-radius:50%;align-self:center;grid-row:1/3}#academic-setup .mp-dot.good{background:#3fb37f}#academic-setup .mp-dot.warn{background:#d9a03f}'
  + '#academic-setup .mp-panel{border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:18px;background:rgba(12,19,38,.55)}#academic-setup .mp-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}'
  + '#academic-setup .mp-head h3{margin:0}#academic-setup .mp-pill{border:1px solid rgba(201,162,74,.4);border-radius:99px;padding:3px 12px;font-size:.88rem}'
  + '#academic-setup .mp-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 12px}#academic-setup .mp-tools input{flex:1 1 220px;width:auto}#academic-setup .mp-tools button,#academic-setup .mp-tools select{width:auto}'
  + '#academic-setup .mp-bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}#academic-setup .mp-bar button{width:auto}#academic-setup .mp-copy{margin-top:16px;padding-top:14px;border-top:1px solid rgba(201,162,74,.2)}'
  + '#academic-setup .mp-radios{display:flex;gap:18px;flex-wrap:wrap;margin:12px 0}#academic-setup .mp-radio{display:flex;align-items:center;gap:6px;width:auto}#academic-setup .mp-preview p{margin:.3rem 0}#academic-setup .mp-preview p.warn{color:#ffcf8a}';
