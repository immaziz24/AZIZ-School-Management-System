// Batch 67: Role permissions screen, shared by schools (Set up your school → Role permissions) and coaching centres (Settings →
// Teacher permissions). Laid out like Class-subject mapping: "All teachers" and each teacher on the left, the features as tick tiles
// on the right. The default is every feature ON (today's access). A teacher's own ticks are exceptions to the setting for all teachers.
// A switch never adds a class, a subject or a batch: those still come only from Teacher Assignment or the batch.
// load(): { teacherFeatures: [{ key, name, group, rules }], teacher: { key: bool }, teachers: [{ uid, name, email, perms: { key: { on, from } }, on, exceptions }] }
// save({ scope: 'role' | 'person', personId, perms, reset, explicit }) returns the same shape plus receipt. lockOf(key) returns a plan name when the plan locks it.
// Access Control PDF 02 Phase 08: one teacher's screen has "Same as all teachers" (inherit), Off, View and Manage; preview(payload) asks
// the server what the teacher would get without saving; scope shows the classes, subjects or batches the teacher is assigned to.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const CSS = '.rpx .rpx-lv{cursor:default;justify-content:space-between;flex-wrap:wrap}.rpx .rpx-seg{display:inline-flex;border:1px solid rgba(201,162,74,.45);border-radius:999px;overflow:hidden;flex:none}.rpx .rpx-seg button{background:none;border:0;color:inherit;font:inherit;font-size:.82rem;padding:5px 11px;cursor:pointer;min-height:32px}.rpx .rpx-seg button.sel{background:#C9A24A;color:#0B101C;font-weight:700}.rpx .rpx-seg button:focus-visible{outline:2px solid #E8C766;outline-offset:-2px}.rpx .rpx-plan{font-size:.9rem;opacity:.85;margin:6px 0 10px}.rpx{color:inherit}.rpx .rpx-grid{display:grid;grid-template-columns:minmax(190px,270px) minmax(0,1fr);gap:16px;align-items:start}@media(max-width:900px){.rpx .rpx-grid{grid-template-columns:1fr}}'
  + '.rpx .rpx-sw-tile{display:flex;flex-direction:column;gap:8px;padding:14px 16px;border-radius:14px;border:1px solid rgba(201,162,74,.35);background:rgba(18,26,48,.8);text-align:left}.rpx .rpx-sw-tile.is-off{background:rgba(60,22,28,.55);border-color:rgba(230,95,95,.6)}.rpx .rpx-sw-tile.changed{box-shadow:0 0 0 2px #E8C766}.rpx .rpx-sw-top{display:flex;justify-content:space-between;align-items:center;gap:10px}.rpx .rpx-sw-top b{font-weight:600}.rpx .rpx-sw{position:relative;width:78px;height:34px;border-radius:999px;border:0;cursor:pointer;font:inherit;font-weight:800;font-size:.8rem;flex:none;background:#4a4f5c;color:#e6e8ee;padding:0 12px 0 36px;text-align:left;margin:0}.rpx .rpx-sw::before{content:"";position:absolute;top:4px;left:4px;width:26px;height:26px;border-radius:50%;background:#fff;transition:left .15s}.rpx .rpx-sw[aria-checked=true]{background:#2e9e5b;color:#fff;padding:0 36px 0 12px}.rpx .rpx-sw[aria-checked=true]::before{left:48px}.rpx .rpx-sw:disabled{opacity:.65;cursor:not-allowed}.rpx .rpx-sw:focus-visible{outline:3px solid #E8C766;outline-offset:2px}.rpx .rpx-st{font-size:.88rem;margin:0}.rpx .is-on .rpx-st{color:#86dba6}.rpx .is-off .rpx-st{color:#ff9d9d}.rpx .rpx-st small{display:block;color:#aab0bd;font-size:.8rem}.rpx .rpx-mg{display:flex;align-items:center;gap:8px;font-size:.9rem;cursor:pointer}.rpx .rpx-mg input{width:18px;height:18px;accent-color:#C9A24A}.rpx .rpx-chg{font-size:.75rem;background:#E8C766;color:#0B101C;border-radius:6px;padding:2px 7px;align-self:flex-start;font-weight:800}.rpx .rpx-bar.sticky{position:sticky;bottom:0;background:rgba(11,16,28,.97);padding:12px 10px;border-top:1px solid rgba(201,162,74,.35);z-index:5;align-items:center;flex-wrap:wrap}.rpx .rpx-unsaved{color:#E8C766;font-weight:700;margin:0 8px}.rpx .rpx-tools .sel{background:#C9A24A;color:#0B101C}'
  + '.rpx .rpx-list{display:flex;flex-direction:column;gap:6px;border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:8px;background:rgba(12,19,38,.55);max-height:70vh;overflow:auto}'
  + '.rpx .rpx-item{display:grid;grid-template-columns:14px 1fr;column-gap:10px;text-align:left;width:100%;padding:10px 12px;border:0;border-left:3px solid transparent;border-radius:10px;background:none;color:inherit;cursor:pointer;font:inherit;margin:0}'
  + '.rpx .rpx-item.on{background:rgba(201,162,74,.12);border-left-color:var(--gold,#c9a24a)}.rpx .rpx-item small{grid-column:2;opacity:.9;font-size:.85rem}.rpx .rpx-item b{font-weight:600}'
  + '.rpx .rpx-dot{width:9px;height:9px;border-radius:50%;align-self:center;grid-row:1/3;background:#3fb37f}.rpx .rpx-dot.warn{background:#d9a03f}.rpx .rpx-sep{font-size:.8rem;opacity:.7;margin:.6rem .4rem .2rem}'
  + '.rpx .rpx-panel{border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:18px;background:rgba(12,19,38,.55);min-width:0}.rpx .rpx-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;margin-bottom:8px}'
  + '.rpx .rpx-head h3{margin:0;font-family:Georgia,"Cormorant Garamond",serif;font-size:1.8rem;font-weight:500}.rpx .rpx-pill{border:1px solid rgba(201,162,74,.45);border-radius:99px;padding:4px 14px;font-size:.9rem;white-space:nowrap}'
  + '.rpx .rpx-tools{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}.rpx .rpx-tools button,.rpx .rpx-bar button{width:auto;margin:0}.rpx h4{margin:14px 0 8px;font-size:.95rem;opacity:.85}'
  + '.rpx .rpx-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.rpx .rpx-tile{display:flex;align-items:center;gap:10px;text-align:left;padding:10px 12px;border:1px solid rgba(201,162,74,.3);border-radius:12px;background:none;color:inherit;cursor:pointer;font:inherit;margin:0;width:100%}'
  + '.rpx .rpx-tile.on{background:rgba(201,162,74,.15);border-color:var(--gold,#c9a24a)}.rpx .rpx-tile[disabled]{opacity:.5;cursor:not-allowed}.rpx .rpx-sq{flex:0 0 auto;display:inline-grid;place-items:center;width:20px;height:20px;border:1px solid currentColor;border-radius:5px;font-size:13px}'
  + '.rpx .rpx-tile small{display:block;opacity:.85;font-size:.8rem}.rpx .rpx-tile .rpx-ex{color:#f0cf7f;opacity:1}.rpx .rpx-bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.rpx .rpx-msg{margin:.6rem 0 0}.rpx .rpx-msg.ok{color:#3fb37f}.rpx .rpx-msg.bad{color:#ff8a8a}'
  + '.rpx .rpx-find{width:100%;margin:0 0 6px;padding:8px 10px;border-radius:10px;border:1px solid rgba(201,162,74,.35);background:rgba(12,19,38,.6);color:inherit;font:inherit}.rpx .rpx-scope{margin:6px 0 10px;padding:8px 12px;border-left:3px solid rgba(201,162,74,.6);background:rgba(201,162,74,.06);border-radius:8px;font-size:.88rem}.rpx .rpx-scope p{margin:.15rem 0}.rpx .rpx-now{display:block;opacity:.8;font-size:.78rem}.rpx .rpx-pv{margin-top:12px;border:1px dashed rgba(201,162,74,.5);border-radius:12px;padding:10px 14px}.rpx .rpx-pv ul{margin:.3rem 0 0;padding-left:1.1rem;columns:2 220px}.rpx .rpx-pv li{margin:.1rem 0}.rpx .rpx-receipt{margin:.4rem 0 0;font-size:.88rem;opacity:.95}.rpx .rpx-linkbtn{background:none;border:0;color:#f0cf7f;text-decoration:underline;cursor:pointer;padding:0;font:inherit;width:auto;margin:0}';

export function mountRolePerms(root, { load, save, preview = null, lockOf: lockOf0 = () => '', title = 'Role permissions', intro = '', roleName = 'All teachers', where = 'class or subject', scopeLink = null, single = false, resetDefault = false, segments = false }) {
  if (!document.getElementById('rpx-css')) document.head.append(el('style', { id: 'rpx-css' }, CSS));
  let V = null; let who = 'role'; let work = {}; let dirty = false; let find = ''; let receipt = null; let pv = null; let lostDraft = null; let onlyOff = false;
  const box = el('div', { class: 'rpx' }); root.replaceChildren(box);
  const msg = el('p', { class: 'rpx-msg', role: 'status' }); const say = (t, ok) => { msg.textContent = t || ''; msg.className = 'rpx-msg' + (t ? (ok ? ' ok' : ' bad') : ''); };
  const errText = (e) => String((e && e.message) || 'That did not save. Try again.').replace(/^.*?: /, '');
  const keys = () => V.teacherFeatures.map((f) => f.key);
  const lockOf = (k) => { const f = V && V.teacherFeatures.find((x) => x.key === k); return (f && f.lock) || lockOf0(k); };
  // Mark 03: a screen that only opens to look (a principal's View) is 'on' at 'view' instead of true.
  const onVal = (f) => (f && f.onValue !== undefined ? f.onValue : true);
  const nameOf = (k) => (V.teacherFeatures.find((f) => f.key === k) || { name: k }).name;
  const person = () => V.teachers.find((t) => t.uid === who);
  // Access Control PDF 02 Phase 06 (ACC032): a value is true (Manage), 'view' (open, save nothing) or false (Off).
  // Phase 08 (ACC042): for one teacher a value may also be 'inherit', which follows "All teachers" (nothing is stored for it).
  const INHERIT = 'inherit';
  const baseOf = () => (who === 'role' ? { ...V.teacher } : Object.fromEntries(keys().map((k) => { const e = person().perms[k]; return [k, e.from === 'person' ? (e.level ?? e.on) : INHERIT]; })));
  const LEVELS = [[false, 'Off'], ['view', 'View'], [true, 'Manage']];
  const levelName = (v, f) => (v === true && f && f.manageLabel ? f.manageLabel : v === INHERIT ? 'Same as all teachers' : f && !f.levels ? (v === false ? 'Off' : v === 'view' ? 'View' : 'On') : (LEVELS.find(([x]) => x === v) || [, 'Manage'])[1]);
  const roleVal = (k) => (V.teacher[k] === undefined ? true : V.teacher[k]);
  const resolved = (k) => (who !== 'role' && work[k] === INHERIT ? roleVal(k) : work[k] === undefined ? true : work[k]);
  const guard = (fn) => { if (dirty && typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; dirty = false; fn(); };
  const pick = (id) => guard(() => { who = id; work = baseOf(); receipt = null; pv = null; lostDraft = null; say(''); paint(); });
  async function start() {
    box.replaceChildren(el('p', {}, 'Loading.'));
    try { V = await load(); } catch (e) { box.replaceChildren(el('p', { class: 'rpx-msg bad' }, errText(e)), el('button', { type: 'button', onclick: start }, 'Retry')); return; }
    if (who !== 'role' && !person()) who = 'role';
    work = baseOf(); dirty = false; paint();
  }
  const payload = () => { const p = who === 'role' ? null : person(); if (!p) return { scope: 'role', perms: { ...work } };
    return { scope: 'person', personId: p.uid, explicit: true, perms: Object.fromEntries(Object.entries(work).filter(([, v]) => v !== INHERIT)) }; };
  const scopeBox = (t) => { const sc = t.scope || {}; const lines = [];
    if (sc.teaches) lines.push(el('p', {}, el('b', {}, 'Teaches: '), sc.teaches.length ? sc.teaches.join('; ') : 'nothing assigned yet'));
    if (sc.classTeacherOf) lines.push(el('p', {}, el('b', {}, 'Class teacher of: '), sc.classTeacherOf.length ? sc.classTeacherOf.join(', ') : 'none'));
    if (sc.batches) lines.push(el('p', {}, el('b', {}, 'Batches: '), sc.batches.length ? sc.batches.join(', ') : 'none yet, so this teacher sees no students'));
    if (V.scopeNote) lines.push(el('p', { style: 'opacity:.8' }, V.scopeNote, scopeLink ? [' ', el('button', { type: 'button', class: 'rpx-linkbtn', onclick: () => guard(() => scopeLink.open(t)) }, scopeLink.label)] : null));
    return lines.length ? el('div', { class: 'rpx-scope', 'aria-label': 'Assigned to' }, ...lines) : null; };
  function paint() {
    const total = keys().length; const roleOn = keys().filter((k) => V.teacher[k] !== false).length;
    const q = find.trim().toLowerCase(); const shown = V.teachers.filter((t) => !q || (t.name + ' ' + t.email).toLowerCase().includes(q));
    const search = V.teachers.length > 1 ? el('input', { type: 'search', class: 'rpx-find', placeholder: 'Find a teacher', 'aria-label': 'Find a teacher', value: find,
      oninput: (e) => { find = e.target.value; const at = e.target.selectionStart; paint(); const n = box.querySelector('.rpx-find'); if (n) { n.focus(); try { n.setSelectionRange(at, at); } catch { /* ok */ } } } }) : null;
    // The list of who is being edited: tabs only inside each tablist (the search box and the heading sit between them).
    const left = el('div', { class: 'rpx-list' }, el('div', { role: 'tablist', 'aria-label': 'All teachers', style: 'display:contents' },
      el('button', { type: 'button', role: 'tab', class: 'rpx-item' + (who === 'role' ? ' on' : ''), 'aria-selected': String(who === 'role'), onclick: () => { if (who !== 'role') pick('role'); } },
        el('i', { class: 'rpx-dot' + (roleOn < total ? ' warn' : ''), 'aria-hidden': 'true' }), el('b', {}, roleName), el('small', {}, roleOn + '/' + total + ' on'))),
      el('p', { class: 'rpx-sep' }, V.teachers.length ? 'Exceptions for one teacher' : 'No teachers have joined yet.'), search,
      el('div', { role: 'tablist', 'aria-label': 'One teacher', style: 'display:contents' }, ...shown.map((t) => el('button', { type: 'button', role: 'tab', class: 'rpx-item' + (who === t.uid ? ' on' : ''), 'aria-selected': String(who === t.uid), onclick: () => { if (who !== t.uid) pick(t.uid); } },
        el('i', { class: 'rpx-dot' + (t.on < total ? ' warn' : ''), 'aria-hidden': 'true' }), el('b', {}, t.name || t.email || 'Teacher'), el('small', {}, t.on + '/' + total + ' on' + (t.exceptions ? ' \u00b7 ' + t.exceptions + ' exception' + (t.exceptions === 1 ? '' : 's') : ''))))),
      q && !shown.length ? el('p', { class: 'rpx-sep' }, 'No teacher matches "' + find + '".') : null);
    const unsaved = segments && who === 'role' ? keys().filter((k) => (work[k] === undefined ? true : work[k]) !== (V.teacher[k] === undefined ? true : V.teacher[k])).length : 0;
    const onCount = keys().filter((k) => resolved(k) !== false).length; // counted like the list on the left (the server's count)
    const pill = el('span', { class: 'rpx-pill' }, onCount + '/' + total + ' on');
    const p = who === 'role' ? null : person();
    const groups = [...new Set([...(V.mandatory || []), ...V.teacherFeatures].map((f) => f.group))];
    const tile = (f) => { const lock = lockOf(f.key); const v = work[f.key] === undefined ? (p ? INHERIT : true) : work[f.key]; const r = resolved(f.key); const on = r !== false;
      // ACC042/ACC043: for one teacher, the tile says what the teacher gets now and why, next to the all-teachers value.
      const why = p ? (v === INHERIT ? 'from ' + roleName : 'set for this teacher only') : '';
      const note = lock ? el('small', {}, 'Locked: ' + lock + ' plan') : p ? el('small', { class: v === INHERIT ? 'rpx-now' : 'rpx-ex' }, 'Gets: ' + levelName(r, f) + ' \u00b7 ' + why + ' \u00b7 ' + roleName + ': ' + levelName(roleVal(f.key), f)) : null;
      if (lock) return el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile', 'aria-checked': 'false', disabled: true, title: 'Opens on the ' + lock + ' plan' }, el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, '\ud83d\udd12'), el('span', {}, f.name, note));
      const opts = [...(p ? [[INHERIT, 'Same']] : []), ...(f.levels ? LEVELS : [[false, 'Off'], [onVal(f), onVal(f) === 'view' ? 'View' : 'On']])];
      if (segments && !p) { // Batch 80: a clear ON / OFF switch, the result in plain words, and "Not saved yet" until it is saved
        const was = V.teacher[f.key] === undefined ? true : V.teacher[f.key]; const changed = v !== was; const look = onVal(f) === 'view' || f.levels;
        const st = !on ? 'Hidden from the ' + where : v === true && f.levels ? 'The ' + where + ' can open it and make changes' : 'The ' + where + ' can open it' + (look ? ' (look only, cannot change anything)' : '');
        return el('div', { class: 'rpx-sw-tile ' + (on ? 'is-on' : 'is-off') + (changed ? ' changed' : ''), role: 'group', 'aria-label': f.name },
          el('div', { class: 'rpx-sw-top' }, el('b', {}, f.name), el('button', { type: 'button', role: 'switch', class: 'rpx-sw', 'aria-checked': String(on), 'aria-label': f.name + (on ? ' is on' : ' is off'),
            onclick: () => { work[f.key] = on ? false : was !== false ? was : onVal(f); dirty = true; pv = null; paint(); } }, on ? 'ON' : 'OFF')),
          el('p', { class: 'rpx-st' }, st, f.note ? el('small', { title: f.noteLong || '' }, f.note) : null),
          on && f.levels ? el('label', { class: 'rpx-mg' }, el('input', { type: 'checkbox', checked: v === true, onchange: (e) => { work[f.key] = e.target.checked ? true : 'view'; dirty = true; pv = null; paint(); } }), f.manageLabel || 'Can make changes') : null,
          changed ? el('span', { class: 'rpx-chg' }, 'Not saved yet') : null);
      }
      if (f.levels || p || segments) { // Batch 80: segments = every tile is Off / View / Manage (or Off / On) buttons, never a tick box
        return el('div', { class: 'rpx-tile rpx-lv' + (on ? ' on' : ''), role: 'group', 'aria-label': f.name },
          el('span', {}, f.name, f.note && !lock ? el('small', {}, f.note) : null, note), el('span', { class: 'rpx-seg' }, ...opts.map(([val, label0]) => { const label = val === true && f.manageLabel ? f.manageLabel : label0; return el('button', { type: 'button', 'aria-pressed': String(v === val), class: v === val ? 'sel' : '', title: val === INHERIT ? 'Same as ' + roleName : null,
            onclick: () => { work[f.key] = val; dirty = true; pv = null; paint(); } }, label); })));
      }
      return el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile' + (on ? ' on' : ''), 'aria-checked': String(on),
        onclick: () => { work[f.key] = on ? false : onVal(f); dirty = true; pv = null; paint(); } },
      el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, on ? '\u2713' : ''), el('span', {}, f.name, f.note ? el('small', {}, f.note) : null, note)); };
    const fixed = (f) => segments && !p ? el('div', { class: 'rpx-sw-tile is-on', role: 'group', 'aria-label': f.name },
      el('div', { class: 'rpx-sw-top' }, el('b', {}, f.name), el('button', { type: 'button', role: 'switch', class: 'rpx-sw', 'aria-checked': 'true', disabled: true, title: 'Always on' }, 'ON')),
      el('p', { class: 'rpx-st' }, f.lock ? 'Locked: ' + f.lock + ' plan' : 'Always on', f.note ? el('small', {}, f.note.replace(/^Always on ?/, '')) : null)) : el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile on', 'aria-checked': 'true', disabled: true, title: 'Always on' },
      el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, f.lock ? '\ud83d\udd12' : '\u2713'), el('span', {}, f.name, el('small', {}, f.lock ? 'Locked: ' + f.lock + ' plan' : f.note || 'Always on (the teacher\'s home)')));
    const all = (v) => { for (const f of V.teacherFeatures) if (!lockOf(f.key)) work[f.key] = v === true && !f.levels ? onVal(f) : v; dirty = true; pv = null; paint(); };
    // ACC044: the server's receipt (version and what changed) is shown after a save.
    const showReceipt = (r) => { if (!r) return null; const ch = r.changed || [];
      return el('p', { class: 'rpx-receipt', role: 'status' }, 'Saved as version ' + r.revision + '. ' + (ch.length ? 'Changed: ' + ch.map((k) => { const f = V.teacherFeatures.find((x) => x.key === k); return nameOf(k) + ' ' + levelName(r.before[k], f) + ' \u2192 ' + levelName(r.after[k], f); }).join(', ') + '.' : 'Nothing changed.')); };
    // Access Control Phase 04 (ACC022): every save names the version it was based on; if someone else saved in between, the server
    // refuses and this screen reloads the current settings instead of overwriting them. Phase 08 (ACC044): it then lists what you had chosen.
    const doSave = async (data, done) => { say('Saving.', true); const draft = { ...work }; const was = who;
      try { V = await save({ ...data, revision: V.revision ?? 0 }); dirty = false; receipt = V.receipt || null; pv = null; lostDraft = null; if (who !== 'role' && !person()) who = 'role'; work = baseOf(); paint(); say(done, true); }
      catch (e) { if (/aborted/.test(String((e && e.code) || ''))) { const m = errText(e); dirty = false; receipt = null; await start(); if (who === was) lostDraft = draft; paint(); say(m); } else say(errText(e)); } };
    const doPreview = async () => { say('Checking.', true); try { const r = await preview({ ...payload(), preview: true }); pv = r.preview; say(''); paint(); } catch (e) { say(errText(e)); } };
    const pvBox = pv ? el('div', { class: 'rpx-pv', 'aria-label': 'Preview' }, el('b', {}, 'Preview: what ' + (p ? (p.name || p.email) : single ? 'the ' + (where === 'principal' ? 'principal' : where + 's') : 'every teacher') + ' would get (nothing is saved, and no one is signed in as them)'),
      el('ul', {}, ...keys().map((k) => { const e = pv.perms[k] || {}; const f = V.teacherFeatures.find((x) => x.key === k); return el('li', {}, nameOf(k) + ': ' + (e.locked || lockOf(k) ? 'Locked by the plan' : levelName(e.level, f))); })),
      el('small', {}, pv.on + ' of ' + total + ' screens open. ' + (single ? 'The school\'s plan still decides what can open.' : 'The plan and the assigned ' + where + ' still decide what the teacher can reach.'))) : null;
    const lostBox = lostDraft ? el('div', { class: 'rpx-pv' }, el('b', {}, 'Your unsaved choices were:'), el('ul', {}, ...Object.entries(lostDraft).filter(([k, v]) => v !== work[k]).map(([k, v]) => el('li', {}, nameOf(k) + ': ' + levelName(v, V.teacherFeatures.find((x) => x.key === k))))), el('small', {}, 'Choose them again and save if you still want them.')) : null;
    const right = el('div', { class: 'rpx-panel' },
      el('div', { class: 'rpx-head' }, el('div', {}, el('h3', {}, p ? (p.name || p.email || 'Teacher') : (V.roleName || roleName)), el('small', {}, p ? (p.email ? p.email + ' \u00b7 ' : '') + '"Same" follows ' + roleName + '; Off, View, On or Manage here is for this teacher only' : (single ? 'The setting for every ' + where + '.' : 'The setting for every teacher. Each teacher still sees only their own ' + where + '.'))), pill),
      p ? scopeBox(p) : null,
      el('div', { class: 'rpx-tools' }, el('button', { type: 'button', onclick: () => all(true) }, segments ? 'Turn all on' : 'Select all'), el('button', { type: 'button', onclick: () => all(false) }, segments ? 'Turn all off' : 'Clear'), segments ? el('button', { type: 'button', class: onlyOff ? 'sel' : '', 'aria-pressed': String(onlyOff), onclick: () => { onlyOff = !onlyOff; paint(); } }, 'Show only what is off (' + (total - onCount) + ')') : null, p ? el('button', { type: 'button', onclick: () => all(INHERIT) }, 'All same as ' + roleName) : null),
      V.planCounts ? el('p', { class: 'rpx-plan' }, (V.roleName && V.roleName !== 'All teachers' ? V.roleName.replace(/s$/, '') : 'Teacher') + ' screens by plan: Light ' + V.planCounts.light + ' \u00b7 Starter ' + V.planCounts.starter + ' \u00b7 Elite ' + V.planCounts.elite + ' \u00b7 Growth ' + V.planCounts.growth
        + '. Open on this school\'s plan: ' + (V.openCount ?? (keys().filter((k) => !lockOf(k)).length + (V.mandatory || []).filter((m) => !m.lock).length)) + (segments ? '. Green ON means they can open the screen (to look only, unless it says they can make changes). Grey OFF hides it from them.' : '. View means ' + (single ? 'they' : 'the teacher') + ' can open the screen but not save anything.')) : (V.teacherFeatures.some((f) => f.levels) ? el('p', { class: 'rpx-plan' }, 'View means the teacher can open the screen but not save anything.') : null),
      ...groups.map((g) => [el('h4', {}, g), el('div', { class: 'rpx-tiles' }, ...(onlyOff ? [] : (V.mandatory || []).filter((f) => f.group === g).map(fixed)), ...V.teacherFeatures.filter((f) => f.group === g && (!onlyOff || resolved(f.key) === false)).map(tile))]).filter((x) => !onlyOff || x[1].children.length).flat(),
      msg, showReceipt(receipt), lostBox, pvBox,
      el('div', { class: 'rpx-bar' + (segments ? ' sticky' : '') }, unsaved ? el('span', { class: 'rpx-unsaved', role: 'status' }, unsaved + (unsaved === 1 ? ' change' : ' changes') + ' not saved yet') : null, el('button', { type: 'button', class: 'as-save rpx-save', onclick: () => doSave(payload(), p ? 'Saved for ' + (p.name || p.email) + '. They see it the next time they open the app.' : single ? 'Saved. It applies the next time they open the app.' : 'Saved for all teachers. They see it the next time they open the app.') }, 'Save changes'),
        preview ? el('button', { type: 'button', class: 'rpx-preview', onclick: doPreview }, 'Preview') : null,
        p ? el('button', { type: 'button', onclick: () => doSave({ scope: 'person', personId: p.uid, reset: true }, 'Exceptions removed. ' + (p.name || p.email) + ' now follows "' + roleName + '".') }, 'Remove exceptions') :
          resetDefault ? el('button', { type: 'button', onclick: () => doSave({ scope: 'role', reset: true, perms: {} }, 'Back to the default (today\'s access).') }, 'Reset to default') :
          el('button', { type: 'button', onclick: () => { for (const k of keys()) work[k] = true; dirty = true; doSave({ scope: 'role', perms: { ...work } }, 'Back to the default: every feature on for all teachers.'); } }, 'Reset to default (all on)')));
    if (V.familyOff) right.prepend(el('p', { class: 'rpx-msg bad', role: 'note' }, 'Students and parents cannot sign in on this school\'s plan (Light). These switches apply from the Starter plan.'));
    if (V.ownerOnly && V.ownerOnly.length) right.append(el('p', { class: 'rpx-plan' }, 'Owner only, never for this role: ' + V.ownerOnly.join(', ') + '.'));
    if (V.note) right.insertBefore(el('p', { class: 'rpx-plan' }, V.note), right.children[1] || null);
    box.replaceChildren(single ? el('div', {}, right) : el('div', { class: 'rpx-grid' }, left, right)); if (intro) box.prepend(el('p', { class: 'rpx-intro' }, intro));
    if (title && root.dataset.rpxTitle !== '0') box.prepend(el('h3', { class: 'rpx-title' }, title));
  }
  start();
  return { reload: start, isDirty: () => dirty };
}
