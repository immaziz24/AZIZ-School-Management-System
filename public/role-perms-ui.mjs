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
  + '.rpx .rpx-strip{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 10px;padding:0}.rpx .rpx-strip span{padding:4px 10px;border-radius:999px;border:1px solid rgba(201,162,74,.35);font-size:.85rem}.rpx .rpx-strip .c-on{border-color:#2e9e5b;color:#86dba6}.rpx .rpx-strip .c-off{border-color:rgba(230,95,95,.7);color:#ff9d9d}.rpx .rpx-tools2{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.rpx .rpx-q{flex:1 1 220px;min-width:0;max-width:360px;padding:9px 12px;border-radius:10px;border:1px solid rgba(201,162,74,.4);background:rgba(8,13,26,.7);color:inherit;font:inherit}.rpx .rpx-chips{display:inline-flex;flex-wrap:wrap;gap:6px}.rpx .rpx-chip{border-radius:999px;padding:6px 12px}.rpx .rpx-chip.sel,.rpx .rpx-hbtn.sel{background:#C9A24A;color:#0B101C;font-weight:700}.rpx .rpx-copy{display:inline-flex;align-items:center;gap:6px;font-size:.9rem}.rpx .rpx-copy select,.rpx .rpx-hf select,.rpx .rpx-hf input{padding:6px 8px;border-radius:8px;border:1px solid rgba(201,162,74,.4);background:rgba(8,13,26,.85);color:inherit;font:inherit;max-width:100%}.rpx .rpx-gh{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.rpx .rpx-gb{display:inline-flex;gap:6px}.rpx .rpx-gb button{font-size:.8rem;padding:4px 10px;min-height:30px;font-family:inherit}.rpx .rpx-legend{font-size:.85rem;opacity:.85;margin:12px 0 6px}.rpx .rpx-warn{color:#ffcf70;font-size:.82rem}.rpx .rpx-review,.rpx .rpx-hist{border:1px solid rgba(232,199,102,.55);border-radius:14px;padding:12px 16px;margin:10px 0;background:rgba(40,32,10,.35)}.rpx .rpx-review ul,.rpx .rpx-hist ul{margin:6px 0 6px 18px;padding:0}.rpx .rpx-review small,.rpx .rpx-hist small{display:block;opacity:.9}.rpx .rpx-hist{background:rgba(12,19,38,.75);border-color:rgba(201,162,74,.45)}.rpx .rpx-hist h4{margin:0 0 8px}.rpx .rpx-hf{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:10px}.rpx .rpx-hf label{display:inline-flex;gap:6px;align-items:center}.rpx .rpx-hl{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:10px}.rpx .rpx-hl>li{border:1px solid rgba(201,162,74,.25);border-radius:12px;padding:10px 12px}.rpx .rpx-hh{display:flex;flex-wrap:wrap;gap:4px 14px;align-items:baseline}.rpx .rpx-restore{margin-top:8px}.rpx .rpx-pager{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px}.rpx .rpx-skip{font-size:.85rem;margin:4px 0}.rpx .rpx-topmsg{margin:8px 0 0}.rpx .rpx-topmsg:empty{display:none}.rpx .rpx-sw-tile.is-lock{opacity:.75;border-style:dashed}.rpx .rpx-lockb{font-size:.8rem;padding:4px 10px;border-radius:999px;border:1px solid rgba(201,162,74,.45);flex:none}@media(max-width:600px){.rpx .rpx-tiles{grid-template-columns:1fr!important}.rpx .rpx-bar.sticky{gap:6px}.rpx .rpx-bar.sticky button{flex:1 1 auto}.rpx .rpx-q{max-width:none}}'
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

export function mountRolePerms(root, { load, save, preview = null, lockOf: lockOf0 = () => '', title = 'Role permissions', intro = '', roleName = 'All teachers', where = 'class or subject', scopeLink = null, single = false, resetDefault = false, segments = false, history = null, copyFrom = null, noun = '', lookOnlyOn = true }) {
  noun = noun || where; // who the switch is about, in words: 'principal', 'parent', 'teacher' ...
  if (!document.getElementById('rpx-css')) document.head.append(el('style', { id: 'rpx-css' }, CSS));
  let V = null; let who = 'role'; let work = {}; let dirty = false; let find = ''; let receipt = null; let pv = null; let lostDraft = null; let filter = 'all'; let q2 = ''; let base = {}; let busy = false; let review = false; let meta = null; let hist = null; let notice = ''; let copySel = '';
  const box = el('div', { class: 'rpx' }); root.replaceChildren(box);
  const msg = el('p', { class: 'rpx-msg', role: 'status' }); const topMsg = el('p', { class: 'rpx-msg rpx-topmsg', 'aria-hidden': 'true' });
  const say = (t, ok) => { for (const m of [msg, topMsg]) { m.textContent = t || ''; m.className = 'rpx-msg' + (m === topMsg ? ' rpx-topmsg' : '') + (t ? (ok ? ' ok' : ' bad') : ''); } }; // Batch 83: shown next to the tools as well as above Save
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
  const blank = () => (who === 'role' ? true : INHERIT);
  const diffs = () => (V ? keys().filter((k) => (work[k] === undefined ? blank() : work[k]) !== (base[k] === undefined ? blank() : base[k])) : []);
  const guard = (fn) => { if (diffs().length && typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; dirty = false; fn(); };
  // ACC080: leaving the page with changes that are not saved asks first.
  addEventListener('beforeunload', (e) => { if (root.isConnected && V && diffs().length) { e.preventDefault(); e.returnValue = ''; } });
  const pick = (id) => guard(() => { who = id; work = baseOf(); base = { ...work }; meta = null; copySel = ''; receipt = null; pv = null; lostDraft = null; say(''); paint(); });
  async function start() {
    box.replaceChildren(el('p', {}, 'Loading.'));
    try { V = await load(); } catch (e) { box.replaceChildren(el('p', { class: 'rpx-msg bad' }, errText(e)), el('button', { type: 'button', onclick: start }, 'Retry')); return; }
    if (who !== 'role' && !person()) who = 'role';
    work = baseOf(); base = { ...work }; meta = null; dirty = false; paint();
  }
  const payload = () => { const p = who === 'role' ? null : person(); const m = meta ? { meta: { ...(meta.copiedFrom ? { copiedFrom: meta.copiedFrom } : {}), ...(Number.isInteger(meta.restoredFrom) ? { restoredFrom: meta.restoredFrom } : {}), skipped: meta.skipped || [] } } : {};
    if (!p) return { scope: 'role', perms: { ...work }, ...m };
    return { scope: 'person', personId: p.uid, explicit: true, perms: Object.fromEntries(Object.entries(work).filter(([, v]) => v !== INHERIT)), ...m }; };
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
    const changes = diffs(); const unsaved = changes.length;
    // ACC073: search by name or ID, and show all / on / off / locked. Searching or filtering never changes a switch.
    const qq = q2.trim().toLowerCase(); const hit = (f) => !qq || (f.name + ' ' + f.key + ' ' + (f.group || '')).toLowerCase().includes(qq); // name, ID or group
    const vis = (f) => { const lk = !!lockOf(f.key); const r = resolved(f.key); return hit(f) && (filter === 'all' || (filter === 'locked' ? lk : !lk && (filter === 'off' ? r === false : r !== false))); };
    const onCount = keys().filter((k) => resolved(k) !== false).length; // counted like the list on the left (the server's count)
    const pill = el('span', { class: 'rpx-pill' }, onCount + '/' + total + ' on');
    const p = who === 'role' ? null : person();
    const groups = [...new Set([...(V.mandatory || []), ...V.teacherFeatures].map((f) => f.group))];
    const tile = (f) => { const lock = lockOf(f.key); const v = work[f.key] === undefined ? (p ? INHERIT : true) : work[f.key]; const r = resolved(f.key); const on = r !== false;
      // ACC042/ACC043: for one teacher, the tile says what the teacher gets now and why, next to the all-teachers value.
      const why = p ? (v === INHERIT ? 'from ' + roleName : 'set for this teacher only') : '';
      const own = !p && !single ? V.teachers.filter((t) => ((t.perms || {})[f.key] || {}).from === 'person').length : 0;
      const note = lock ? el('small', {}, 'Locked: ' + lock + ' plan') : own ? el('small', { class: 'rpx-ex' }, own + (own === 1 ? ' teacher has' : ' teachers have') + ' their own setting here, which this does not change') : p ? el('small', { class: v === INHERIT ? 'rpx-now' : 'rpx-ex' }, 'Gets: ' + levelName(r, f) + ' \u00b7 ' + why + ' \u00b7 ' + roleName + ': ' + levelName(roleVal(f.key), f)) : null;
      if (lock && segments) return el('div', { class: 'rpx-sw-tile is-lock', role: 'group', 'aria-label': f.name + ', locked' }, el('div', { class: 'rpx-sw-top' }, el('b', {}, f.name), el('span', { class: 'rpx-lockb', 'aria-hidden': 'true' }, '\ud83d\udd12 Locked')),
        el('p', { class: 'rpx-st' }, 'Not in your plan. It opens on the ' + lock + ' plan.'));
      if (lock) return el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile', 'aria-checked': 'false', disabled: true, title: 'Opens on the ' + lock + ' plan' }, el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, '\ud83d\udd12'), el('span', {}, f.name, note));
      const opts = [...(p ? [[INHERIT, 'Same']] : []), ...(f.levels ? LEVELS : [[false, 'Off'], [onVal(f), onVal(f) === 'view' ? 'View' : 'On']])];
      if (segments) { // Batch 80/84: a clear ON / OFF switch, the result in plain words, and "Not saved yet" until it is saved (all tabs, teachers too)
        const saved = base[f.key] === undefined ? blank() : base[f.key]; const cur = v === undefined ? blank() : v; const changed = cur !== saved; const look = onVal(f) === 'view' || f.levels;
        const follows = p && cur === INHERIT; const r2 = follows ? roleVal(f.key) : cur;
        const st = !on ? 'Hidden from the ' + noun : r2 === true && f.levels ? 'The ' + noun + ' can open it and make changes' : 'The ' + noun + ' can open it' + (look ? ' (look only, cannot change anything)' : '');
        const onAgain = () => (saved !== false && saved !== INHERIT ? saved : p && roleVal(f.key) !== false ? roleVal(f.key) : f.levels ? true : onVal(f));
        const setV = (x) => { work[f.key] = x; dirty = true; pv = null; paint(); };
        return el('div', { class: 'rpx-sw-tile ' + (on ? 'is-on' : 'is-off') + (changed ? ' changed' : ''), role: 'group', 'aria-label': f.name },
          el('div', { class: 'rpx-sw-top' }, el('b', {}, f.name), el('button', { type: 'button', role: 'switch', class: 'rpx-sw', 'aria-checked': String(on), 'aria-label': f.name + (on ? ' is on' : ' is off'),
            onclick: () => setV(on ? false : onAgain()) }, on ? 'ON' : 'OFF')),
          el('p', { class: 'rpx-st' }, st, f.note ? el('small', { title: f.noteLong || '' }, f.note) : null, !p ? note : null),
          on && f.levels ? el('label', { class: 'rpx-mg' }, el('input', { type: 'checkbox', checked: r2 === true, onchange: (e) => setV(e.target.checked ? true : 'view') }), f.manageLabel || 'Can make changes') : null,
          on && r2 === true && f.levels ? el('small', { class: 'rpx-warn' }, '\u26a0 They can add, change and remove records on this screen.') : null,
          // One teacher: tick to follow "All teachers" again (their own setting is removed when saved).
          p ? el('label', { class: 'rpx-mg' }, el('input', { type: 'checkbox', checked: follows, onchange: (e) => { work[f.key] = e.target.checked ? INHERIT : roleVal(f.key); dirty = true; pv = null; paint(); } }), 'Same as ' + roleName) : null,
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
    const fixed = (f) => segments ? el('div', { class: 'rpx-sw-tile is-on', role: 'group', 'aria-label': f.name },
      el('div', { class: 'rpx-sw-top' }, el('b', {}, f.name), el('button', { type: 'button', role: 'switch', class: 'rpx-sw', 'aria-checked': 'true', disabled: true, title: 'Always on' }, 'ON')),
      el('p', { class: 'rpx-st' }, f.lock ? 'Locked: ' + f.lock + ' plan' : 'Always on', f.note ? el('small', {}, f.note.replace(/^Always on ?/, '')) : null)) : el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile on', 'aria-checked': 'true', disabled: true, title: 'Always on' },
      el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, f.lock ? '\ud83d\udd12' : '\u2713'), el('span', {}, f.name, el('small', {}, f.lock ? 'Locked: ' + f.lock + ' plan' : f.note || 'Always on (the teacher\'s home)')));
    const onOf = (f) => (f.levels ? (segments && lookOnlyOn ? 'view' : true) : onVal(f));
    const bulk = (list, v, where0) => { const ed = list.filter((f) => !lockOf(f.key)); const left = list.length - ed.length;
      for (const f of ed) work[f.key] = v === true ? onOf(f) : v; dirty = true; pv = null; paint();
      say(ed.length + (ed.length === 1 ? ' screen' : ' screens') + ' set to ' + (v === false ? 'OFF' : v === INHERIT ? 'Same as ' + roleName : 'ON') + (where0 ? ' in ' + where0 : '') + '. Not saved yet: check the list at the bottom, then Save.' + (left ? ' Left out: ' + left + ' locked by the plan.' : '') + ' Always-on screens never change.', true); };
    const all = (v) => bulk(V.teacherFeatures.filter(vis), v, filter !== 'all' || qq ? 'the screens shown' : '');
    // ACC044: the server's receipt (version and what changed) is shown after a save.
    const showReceipt = (r) => { if (!r) return null; const ch = r.changed || [];
      return el('p', { class: 'rpx-receipt', role: 'status' }, 'Saved as version ' + r.revision + '. ' + (ch.length ? 'Changed: ' + ch.map((k) => { const f = V.teacherFeatures.find((x) => x.key === k); return nameOf(k) + ' ' + levelName(r.before[k], f) + ' \u2192 ' + levelName(r.after[k], f); }).join(', ') + '.' : 'Nothing changed.')); };
    // Access Control Phase 04 (ACC022): every save names the version it was based on; if someone else saved in between, the server
    // refuses and this screen reloads the current settings instead of overwriting them. Phase 08 (ACC044): it then lists what you had chosen.
    const doSave = async (data, done) => { if (busy) return; busy = true; paint(); say('Saving.', true); const draft = { ...work }; const was = who;
      try { V = await save({ ...data, revision: V.revision ?? 0 }); dirty = false; receipt = V.receipt || null; pv = null; lostDraft = null; meta = null; copySel = ''; review = false; if (who !== 'role' && !person()) who = 'role'; work = baseOf(); base = { ...work }; busy = false; paint(); say(done, true); if (hist) openHistory(hist.f); }
      catch (e) { busy = false; if (/aborted/.test(String((e && e.code) || ''))) { const m = errText(e); dirty = false; receipt = null; await start(); if (who === was) lostDraft = draft; paint(); say(m); } else { paint(); say(errText(e)); } } };
    const doPreview = async () => { say('Checking.', true); try { const r = await preview({ ...payload(), preview: true }); pv = r.preview; say(''); paint(); } catch (e) { say(errText(e)); } };
    const pvBox = pv ? el('div', { class: 'rpx-pv', 'aria-label': 'Preview' }, el('b', {}, 'Preview: what ' + (p ? (p.name || p.email) : single ? 'the ' + (where === 'principal' ? 'principal' : where + 's') : 'every teacher') + ' would get (nothing is saved, and no one is signed in as them)'),
      el('ul', {}, ...keys().map((k) => { const e = pv.perms[k] || {}; const f = V.teacherFeatures.find((x) => x.key === k); return el('li', {}, nameOf(k) + ': ' + (e.locked || lockOf(k) ? 'Locked by the plan' : levelName(e.level, f))); })),
      el('small', {}, pv.on + ' of ' + total + ' screens open. ' + (single ? 'The school\'s plan still decides what can open.' : 'The plan and the assigned ' + where + ' still decide what the teacher can reach.'))) : null;
    const lostBox = lostDraft ? el('div', { class: 'rpx-pv' }, el('b', {}, 'Your unsaved choices were:'), el('ul', {}, ...Object.entries(lostDraft).filter(([k, v]) => v !== work[k]).map(([k, v]) => el('li', {}, nameOf(k) + ': ' + levelName(v, V.teacherFeatures.find((x) => x.key === k))))), el('small', {}, 'Choose them again and save if you still want them.')) : null;
    // ACC072: counts from the same list the server sends: on and off among the screens you can switch, then locked, always on and owner only.
    const lockedN = V.teacherFeatures.filter((f) => lockOf(f.key)).length; const editN = total - lockedN;
    const onEd = V.teacherFeatures.filter((f) => !lockOf(f.key) && resolved(f.key) !== false).length;
    const strip = el('p', { class: 'rpx-strip', 'aria-label': 'Counts' }, el('span', { class: 'c-on' }, onEd + ' on'), el('span', { class: 'c-off' }, (editN - onEd) + ' off'),
      lockedN ? el('span', {}, lockedN + ' locked by the plan') : null, (V.mandatory || []).length ? el('span', {}, (V.mandatory || []).length + ' always on') : null,
      (V.ownerOnly || []).length ? el('span', {}, (V.ownerOnly || []).length + ' owner only') : null);
    const reach = who !== 'role' ? null : single ? (Number.isInteger(V.members) ? el('p', { class: 'rpx-plan' }, 'Applies to ' + V.members + ' active ' + (V.members === 1 ? 'login' : 'logins') + ' (' + (V.roleName || roleName) + '), the next time each one opens the app.') : null)
      : el('p', { class: 'rpx-plan' }, 'Applies to ' + V.teachers.length + (V.teachers.length === 1 ? ' teacher' : ' teachers') + ' who follow "' + roleName + '". ' + (V.teachers.filter((t) => t.exceptions).length ? V.teachers.filter((t) => t.exceptions).length + ' of them have their own settings for some screens; those stay as they are.' : 'No teacher has their own settings.'));
    const chip = (id, label, n) => el('button', { type: 'button', class: 'rpx-chip' + (filter === id ? ' sel' : ''), 'aria-pressed': String(filter === id), onclick: () => { filter = id; paint(); } }, label + ' (' + n + ')');
    const shownList = V.teacherFeatures.filter(vis); const shownEd = shownList.filter((f) => !lockOf(f.key)).length;
    const sources = (!single && p ? [{ id: 'role', label: roleName }, ...V.teachers.filter((t) => t.uid !== p.uid).map((t) => ({ id: t.uid, label: t.name || t.email || 'Teacher' }))] : []).concat(copyFrom ? copyFrom.list : []);
    function toolsBox() {
      return el('div', { class: 'rpx-tools rpx-tools2' },
        el('input', { type: 'search', class: 'rpx-q', placeholder: 'Search by screen, group or ID', 'aria-label': 'Search screens', value: q2,
          oninput: (e) => { q2 = e.target.value; const at = e.target.selectionStart; paint(); const n = box.querySelector('.rpx-q'); if (n) { n.focus(); try { n.setSelectionRange(at, at); } catch { /* ok */ } } } }),
        el('span', { class: 'rpx-chips', role: 'group', 'aria-label': 'Show' }, chip('all', 'All', total), chip('on', 'On', onEd), chip('off', 'Off', editN - onEd), lockedN ? chip('locked', 'Locked', lockedN) : null),
        el('span', { class: 'rpx-chips' }, el('button', { type: 'button', disabled: !shownEd || busy, onclick: () => all(true) }, (filter !== 'all' || qq ? 'Turn these ' + shownEd + ' on' : segments ? 'Turn all on' : 'Select all')),
          el('button', { type: 'button', disabled: !shownEd || busy, onclick: () => all(false) }, (filter !== 'all' || qq ? 'Turn these ' + shownEd + ' off' : segments ? 'Turn all off' : 'Clear')),
          p ? el('button', { type: 'button', onclick: () => all(INHERIT) }, 'All same as ' + roleName) : null),
        sources.length ? el('label', { class: 'rpx-copy' }, 'Copy from ', el('select', { 'aria-label': 'Copy settings from', onchange: (e) => { const id = e.target.value; copySel = id; if (id) copyIn(sources.find((x) => x.id === id)); else paint(); } },
          el('option', { value: '', selected: !copySel }, 'Choose'), ...sources.map((x) => el('option', { value: x.id, selected: copySel === x.id }, x.label)))) : null,
        history ? el('button', { type: 'button', class: 'rpx-hbtn' + (hist ? ' sel' : ''), 'aria-expanded': String(!!hist), onclick: () => { if (hist) { hist = null; paint(); } else openHistory({}); } }, hist ? 'Close history' : 'History') : null);
    }
    // ACC078: copy settings from a compatible source into the draft (nothing is saved). Screens the source does not have, locked
    // screens and values this screen does not accept are left out and listed. Classes, subjects and batches are never copied.
    async function copyIn(src) {
      if (!src) return; let from;
      try { from = src.id === 'role' ? { ...V.teacher } : V.teachers.some((t) => t.uid === src.id) ? Object.fromEntries(Object.entries(V.teachers.find((t) => t.uid === src.id).perms || {}).map(([k, e]) => [k, e.level ?? e.on])) : await src.load(); }
      catch (e) { say(errText(e)); return; }
      const skipped = []; let n = 0; const was = { ...work };
      for (const f of V.teacherFeatures) {
        if (!(f.key in from)) { skipped.push({ key: f.key, why: 'unknown' }); continue; }
        let v = from[f.key]; if (v !== false && v !== 'view' && v !== true) { skipped.push({ key: f.key, why: 'not-allowed' }); continue; }
        if (lockOf(f.key)) { if (v !== resolved(f.key)) skipped.push({ key: f.key, why: 'locked' }); continue; }
        if (!f.levels && v !== false) v = onVal(f); if (v === true && !f.levels && onVal(f) === 'view') v = 'view';
        if (p && v === roleVal(f.key)) v = INHERIT; work[f.key] = v; n++;
      }
      for (const k of Object.keys(from)) if (!keys().includes(k)) skipped.push({ key: k, why: 'unknown' });
      const moved = keys().filter((k) => work[k] !== was[k]).length; const left = skipped.length ? ' ' + skipped.length + ' screens only ' + src.label.toLowerCase() + ' or only ' + (V.roleName || roleName).toLowerCase() + ' have were left out.' : '';
      const tgt = p ? (p.name || p.email || 'this teacher') : (V.roleName || roleName); const verb = /^(Students|Parents|All teachers)$/.test(src.label) ? ' already have' : ' already has';
      if (!moved) { say(src.label + verb + ' the same switches as ' + tgt + ', so nothing changed.' + left, true); paint(); return; }
      meta = { copiedFrom: src.label, skipped: skipped.filter((x) => /^[a-z0-9][a-z0-9 _-]{0,59}$/.test(x.key)) }; dirty = true; pv = null; review = true; paint();
      say('Copied from ' + src.label + ': ' + moved + (moved === 1 ? ' switch changes' : ' switches change') + '. Not saved yet: check the list at the bottom, then press Save changes.' + left, true);
    }
    const whyText = { locked: 'locked by the plan', unknown: 'not on this screen', 'not-allowed': 'not allowed here', 'always-on': 'always on', 'owner-only': 'owner only' };
    const skippedBox = (list) => (list && list.length ? el('details', { class: 'rpx-skip' }, el('summary', {}, 'Left out: ' + list.length), el('ul', {}, ...list.slice(0, 60).map((x) => el('li', {}, nameOf(x.key) + ' (' + (whyText[x.why] || x.why) + ')')))) : null);
    // ACC075: what will change, for whom, before anything is saved. Cancel puts the switches back as they were.
    const target = p ? (p.name || p.email || 'this teacher') + ' only' : single ? 'every ' + where + ' login' : 'all teachers who follow "' + roleName + '"';
    const reviewBox = unsaved && review ? el('div', { class: 'rpx-review', role: 'region', 'aria-label': 'Changes not saved yet' }, el('b', {}, 'For ' + target + ':'),
      el('ul', {}, ...changes.map((k) => { const f = V.teacherFeatures.find((x) => x.key === k); return el('li', {}, nameOf(k) + ': ' + levelName(base[k] === undefined ? blank() : base[k], f) + ' \u2192 ' + levelName(work[k] === undefined ? blank() : work[k], f)); })),
      meta && meta.copiedFrom ? el('small', {}, 'Copied from ' + meta.copiedFrom + '.') : null, meta && Number.isInteger(meta.restoredFrom) ? el('small', {}, 'Taken from version ' + meta.restoredFrom + '. Saving makes it a new version.') : null,
      skippedBox(meta && meta.skipped)) : null;
    const cancel = () => { work = { ...base }; meta = null; copySel = ''; dirty = false; pv = null; review = false; say('Changes cancelled. Nothing was saved.', true); paint(); };
    // ACC081-ACC083: history, export and restore. Every entry is the server's own audit record of a save.
    async function openHistory(f) {
      hist = { f: { personId: '', from: '', to: '', page: 0, ...f }, loading: true, data: hist && hist.data }; paint();
      try { hist.data = await history({ ...hist.f, personId: hist.f.personId || (single ? '' : '') }); hist.loading = false; hist.err = ''; } catch (e) { if (hist) { hist.loading = false; hist.err = errText(e); } }
      paint();
    }
    const fmt = (at) => { try { return new Date(at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); } catch { return at; } };
    const forOf = (e) => (e.scope === 'person' ? (e.person ? e.person.name : 'One teacher') + ' only' : (V.roleName || roleName));
    const restore = (e) => {
      if (e.scope === 'person') { const t = V.teachers.find((x) => x.uid === (e.person || {}).id); if (!t) { say('That teacher is no longer active, so this version cannot be restored.'); return; } if (who !== t.uid) { if (diffs().length && !confirm('You have changes that are not saved. Leave without saving?')) return; who = t.uid; work = baseOf(); base = { ...work }; } }
      else if (who !== 'role') { if (diffs().length && !confirm('You have changes that are not saved. Leave without saving?')) return; who = 'role'; work = baseOf(); base = { ...work }; }
      const st = e.state || {}; const skipped = [];
      for (const f of V.teacherFeatures) {
        let v = st[f.key] !== undefined ? st[f.key] : (who === 'role' ? (single ? resolved(f.key) : true) : INHERIT);
        if (v !== false && v !== 'view' && v !== true && v !== INHERIT) { skipped.push({ key: f.key, why: 'not-allowed' }); continue; }
        if (lockOf(f.key)) { if (v !== INHERIT && v !== resolved(f.key)) skipped.push({ key: f.key, why: 'locked' }); continue; }
        if (v !== INHERIT && !f.levels && v !== false) v = onVal(f); work[f.key] = v;
      }
      for (const k of Object.keys(st)) if (!keys().includes(k) && /^[a-z0-9][a-z0-9 _-]{0,59}$/.test(k)) skipped.push({ key: k, why: 'unknown' });
      meta = { restoredFrom: e.revision, skipped }; dirty = true; pv = null; review = true; hist = null; paint();
      say('Version ' + e.revision + ' is loaded but not saved. Check the list at the bottom, then Save to make it the newest version.' + (skipped.length ? ' Left out: ' + skipped.length + '.' : ''), true);
    };
    const csvCell = (x) => { const t = String(x == null ? '' : x); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? '"' + (/^[=+\-@]/.test(t) ? "'" : '') + t.replace(/"/g, '""') + '"' : t; };
    async function exportCsv() {
      say('Preparing the file.', true); let d;
      try { d = await history({ ...hist.f, all: true }); } catch (e) { say(errText(e)); return; }
      const rows = [['When', 'By', 'For', 'Version', 'Screen', 'Before', 'After', 'Note']];
      for (const e of d.entries) { const note = [e.reset ? 'Reset to default' : '', e.copiedFrom ? 'Copied from ' + e.copiedFrom : '', Number.isInteger(e.restoredFrom) ? 'Restored version ' + e.restoredFrom : '', e.skipped.length ? 'Left out ' + e.skipped.length : ''].filter(Boolean).join('; ');
        if (!e.changed.length) rows.push([e.at, e.actor.name, forOf(e), e.revision, '(no change)', '', '', note]);
        for (const k of e.changed) { const f = V.teacherFeatures.find((x) => x.key === k); rows.push([e.at, e.actor.name, forOf(e), e.revision, nameOf(k), levelName(e.before[k], f), levelName(e.after[k], f), note]); } }
      const blob = new Blob(['\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = el('a', { href: URL.createObjectURL(blob), download: 'role-permissions-history-' + String(V.roleName || roleName).toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.csv' }); document.body.append(a); a.click(); a.remove();
      say('Downloaded ' + d.entries.length + (d.entries.length === 1 ? ' save' : ' saves') + (d.total > d.entries.length ? ' (the newest ' + d.entries.length + ' of ' + d.total + ')' : '') + '.', true);
    }
    const histBox = () => { if (!hist) return null; const d = hist.data; const F = hist.f;
      const set = (k, v) => openHistory({ ...F, [k]: v, page: 0 });
      return el('section', { class: 'rpx-hist', 'aria-label': 'History' }, el('h4', {}, 'History of changes'),
        el('div', { class: 'rpx-hf' }, !single ? el('label', {}, 'For ', el('select', { onchange: (e) => set('personId', e.target.value) }, el('option', { value: '', selected: F.personId === '' }, 'Everyone'), el('option', { value: 'role', selected: F.personId === 'role' }, roleName),
          ...V.teachers.map((t) => el('option', { value: t.uid, selected: F.personId === t.uid }, t.name || t.email || 'Teacher')))) : null,
          el('label', {}, 'From ', el('input', { type: 'date', value: F.from, onchange: (e) => set('from', e.target.value) })), el('label', {}, 'To ', el('input', { type: 'date', value: F.to, onchange: (e) => set('to', e.target.value) })),
          d && d.total ? el('button', { type: 'button', onclick: exportCsv }, 'Download CSV') : null),
        hist.loading ? el('p', { role: 'status' }, 'Loading history.') : hist.err ? el('p', { class: 'rpx-msg bad' }, hist.err, ' ', el('button', { type: 'button', onclick: () => openHistory(F) }, 'Retry'))
          : !d || !d.entries.length ? el('p', {}, 'No changes saved yet' + (F.from || F.to || F.personId ? ' for this choice.' : '.'))
          : el('ol', { class: 'rpx-hl' }, ...d.entries.map((e) => el('li', {}, el('div', { class: 'rpx-hh' }, el('b', {}, 'Version ' + e.revision), el('span', {}, fmt(e.at)), el('span', {}, 'by ' + e.actor.name), el('span', {}, 'for ' + forOf(e))),
            e.reset ? el('small', {}, 'Reset to the default.') : null, e.copiedFrom ? el('small', {}, 'Copied from ' + e.copiedFrom + '.') : null, Number.isInteger(e.restoredFrom) ? el('small', {}, 'Restored from version ' + e.restoredFrom + '.') : null,
            e.changed.length ? el('details', {}, el('summary', {}, e.changed.length + (e.changed.length === 1 ? ' change' : ' changes')), el('ul', {}, ...e.changed.map((k) => { const f = V.teacherFeatures.find((x) => x.key === k); return el('li', {}, nameOf(k) + ': ' + levelName(e.before[k], f) + ' \u2192 ' + levelName(e.after[k], f)); }))) : el('small', {}, 'Saved with no change.'),
            skippedBox(e.skipped),
            e.state ? el('button', { type: 'button', class: 'rpx-restore', disabled: busy, onclick: () => restore(e) }, 'Restore this version') : el('small', {}, 'Saved before full copies were kept, so it cannot be restored.')))),
        d && d.pages > 1 ? el('p', { class: 'rpx-pager' }, el('button', { type: 'button', disabled: F.page <= 0, onclick: () => openHistory({ ...F, page: F.page - 1 }) }, 'Newer'), ' Page ' + (d.page + 1) + ' of ' + d.pages + ' (' + d.total + ' saves) ',
          el('button', { type: 'button', disabled: F.page >= d.pages - 1, onclick: () => openHistory({ ...F, page: F.page + 1 }) }, 'Older')) : null);
    };
    const grpBtns = (g) => { const list = V.teacherFeatures.filter((f) => f.group === g && vis(f) && !lockOf(f.key)); return segments && list.length > 1 ? el('span', { class: 'rpx-gb' },
      el('button', { type: 'button', disabled: busy, onclick: () => bulk(list, true, g) }, 'All on'), el('button', { type: 'button', disabled: busy, onclick: () => bulk(list, false, g) }, 'All off')) : null; };
    const legend = el('p', { class: 'rpx-legend' }, 'Locked: not in your school\'s plan. Always on: needed for them to use the app at all. Owner only: never offered to this role. Nothing changes until you press Save changes.');
    const right = el('div', { class: 'rpx-panel' },
      el('div', { class: 'rpx-head' }, el('div', {}, el('h3', {}, p ? (p.name || p.email || 'Teacher') : (V.roleName || roleName)), el('small', {}, p ? (p.email ? p.email + ' \u00b7 ' : '') + (segments ? 'Tick "Same as ' + roleName + '" to follow the setting for everyone; a switch you change here is for this teacher only' : '"Same" follows ' + roleName + '; Off, View, On or Manage here is for this teacher only') : (single ? 'The setting for every ' + where + '.' : 'The setting for every teacher. Each teacher still sees only their own ' + where + '.'))), pill),
      reach, p ? scopeBox(p) : null, strip,
      toolsBox(), topMsg, histBox(),
      V.planCounts ? el('p', { class: 'rpx-plan' }, (V.roleName && V.roleName !== 'All teachers' ? V.roleName.replace(/s$/, '') : 'Teacher') + ' screens by plan: Light ' + V.planCounts.light + ' \u00b7 Starter ' + V.planCounts.starter + ' \u00b7 Elite ' + V.planCounts.elite + ' \u00b7 Growth ' + V.planCounts.growth
        + '. Open on this school\'s plan: ' + (V.openCount ?? (keys().filter((k) => !lockOf(k)).length + (V.mandatory || []).filter((m) => !m.lock).length)) + (segments ? '. Green ON means they can open the screen (to look only, unless it says they can make changes). Grey OFF hides it from them.' : '. View means ' + (single ? 'they' : 'the teacher') + ' can open the screen but not save anything.')) : (V.teacherFeatures.some((f) => f.levels) ? el('p', { class: 'rpx-plan' }, 'View means the teacher can open the screen but not save anything.') : null),
      ...groups.map((g) => [el('h4', { class: 'rpx-gh' }, el('span', {}, g), grpBtns(g)), el('div', { class: 'rpx-tiles' }, ...(filter !== 'all' ? [] : (V.mandatory || []).filter((f) => f.group === g && hit(f)).map(fixed)), ...V.teacherFeatures.filter((f) => f.group === g && vis(f)).map(tile))]).filter((x) => x[1].children.length).flat(),
      !shownList.length && !(filter === 'all' && (V.mandatory || []).some(hit)) ? el('p', { class: 'rpx-plan' }, qq ? 'No screen matches "' + q2 + '".' : 'Nothing here.') : null, legend,
      msg, showReceipt(receipt), receipt && receipt.skipped && receipt.skipped.length ? skippedBox(receipt.skipped) : null, lostBox, pvBox, reviewBox,
      el('div', { class: 'rpx-bar sticky' }, unsaved ? el('span', { class: 'rpx-unsaved', role: 'status' }, unsaved + (unsaved === 1 ? ' change' : ' changes') + ' not saved yet') : null,
        unsaved ? el('button', { type: 'button', 'aria-expanded': String(review), onclick: () => { review = !review; paint(); } }, review ? 'Hide the list' : 'Review changes') : null,
        unsaved ? el('button', { type: 'button', disabled: busy, onclick: cancel }, 'Cancel changes') : null,
        el('button', { type: 'button', class: 'as-save rpx-save', disabled: busy, onclick: () => doSave(payload(), p ? 'Saved for ' + (p.name || p.email) + '. They see it the next time they open the app.' : single ? 'Saved. It applies the next time they open the app.' : 'Saved for all teachers. They see it the next time they open the app.') }, 'Save changes'),
        preview ? el('button', { type: 'button', class: 'rpx-preview', disabled: busy, onclick: doPreview }, 'Preview') : null,
        p ? el('button', { type: 'button', disabled: busy, onclick: () => confirm('Remove every exception for ' + (p.name || p.email) + '? They will follow "' + roleName + '" again.') && doSave({ scope: 'person', personId: p.uid, reset: true }, 'Exceptions removed. ' + (p.name || p.email) + ' now follows "' + roleName + '".') }, 'Remove exceptions') :
          resetDefault ? el('button', { type: 'button', disabled: busy, onclick: () => { if (typeof confirm === 'function' && !confirm('Put every switch for ' + (V.roleName || roleName) + ' back to the default (today\'s access)? It is saved straight away as a new version, and History keeps the old one.')) return; doSave({ scope: 'role', reset: true, perms: {} }, 'Back to the default (today\'s access).'); } }, 'Reset to default') :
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
