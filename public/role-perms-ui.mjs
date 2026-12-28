// Batch 67: Role permissions screen, shared by schools (Set up your school → Role permissions) and coaching centres (Settings →
// Teacher permissions). Laid out like Class-subject mapping: "All teachers" and each teacher on the left, the features as tick tiles
// on the right. The default is every feature ON (today's access). A teacher's own ticks are exceptions to the setting for all teachers.
// A switch never adds a class, a subject or a batch: those still come only from Teacher Assignment or the batch.
// load(): { teacherFeatures: [{ key, name, group, rules }], teacher: { key: bool }, teachers: [{ uid, name, email, perms: { key: { on, from } }, on, exceptions }] }
// save({ scope: 'role' | 'person', personId, perms, reset }) returns the same shape. lockOf(key) returns a plan name when the plan locks it.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const CSS = '.rpx .rpx-lv{cursor:default;justify-content:space-between;flex-wrap:wrap}.rpx .rpx-seg{display:inline-flex;border:1px solid rgba(201,162,74,.45);border-radius:999px;overflow:hidden;flex:none}.rpx .rpx-seg button{background:none;border:0;color:inherit;font:inherit;font-size:.82rem;padding:5px 11px;cursor:pointer;min-height:32px}.rpx .rpx-seg button.sel{background:#C9A24A;color:#0B101C;font-weight:700}.rpx .rpx-seg button:focus-visible{outline:2px solid #E8C766;outline-offset:-2px}.rpx .rpx-plan{font-size:.9rem;opacity:.85;margin:6px 0 10px}.rpx{color:inherit}.rpx .rpx-grid{display:grid;grid-template-columns:minmax(190px,270px) minmax(0,1fr);gap:16px;align-items:start}@media(max-width:900px){.rpx .rpx-grid{grid-template-columns:1fr}}'
  + '.rpx .rpx-list{display:flex;flex-direction:column;gap:6px;border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:8px;background:rgba(12,19,38,.55);max-height:70vh;overflow:auto}'
  + '.rpx .rpx-item{display:grid;grid-template-columns:14px 1fr;column-gap:10px;text-align:left;width:100%;padding:10px 12px;border:0;border-left:3px solid transparent;border-radius:10px;background:none;color:inherit;cursor:pointer;font:inherit;margin:0}'
  + '.rpx .rpx-item.on{background:rgba(201,162,74,.12);border-left-color:var(--gold,#c9a24a)}.rpx .rpx-item small{grid-column:2;opacity:.9;font-size:.85rem}.rpx .rpx-item b{font-weight:600}'
  + '.rpx .rpx-dot{width:9px;height:9px;border-radius:50%;align-self:center;grid-row:1/3;background:#3fb37f}.rpx .rpx-dot.warn{background:#d9a03f}.rpx .rpx-sep{font-size:.8rem;opacity:.7;margin:.6rem .4rem .2rem}'
  + '.rpx .rpx-panel{border:1px solid rgba(201,162,74,.25);border-radius:16px;padding:18px;background:rgba(12,19,38,.55);min-width:0}.rpx .rpx-head{display:flex;justify-content:space-between;gap:10px;align-items:flex-start;margin-bottom:8px}'
  + '.rpx .rpx-head h3{margin:0;font-family:Georgia,"Cormorant Garamond",serif;font-size:1.8rem;font-weight:500}.rpx .rpx-pill{border:1px solid rgba(201,162,74,.45);border-radius:99px;padding:4px 14px;font-size:.9rem;white-space:nowrap}'
  + '.rpx .rpx-tools{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 12px}.rpx .rpx-tools button,.rpx .rpx-bar button{width:auto;margin:0}.rpx h4{margin:14px 0 8px;font-size:.95rem;opacity:.85}'
  + '.rpx .rpx-tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:8px}.rpx .rpx-tile{display:flex;align-items:center;gap:10px;text-align:left;padding:10px 12px;border:1px solid rgba(201,162,74,.3);border-radius:12px;background:none;color:inherit;cursor:pointer;font:inherit;margin:0;width:100%}'
  + '.rpx .rpx-tile.on{background:rgba(201,162,74,.15);border-color:var(--gold,#c9a24a)}.rpx .rpx-tile[disabled]{opacity:.5;cursor:not-allowed}.rpx .rpx-sq{flex:0 0 auto;display:inline-grid;place-items:center;width:20px;height:20px;border:1px solid currentColor;border-radius:5px;font-size:13px}'
  + '.rpx .rpx-tile small{display:block;opacity:.85;font-size:.8rem}.rpx .rpx-tile .rpx-ex{color:#f0cf7f;opacity:1}.rpx .rpx-bar{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.rpx .rpx-msg{margin:.6rem 0 0}.rpx .rpx-msg.ok{color:#3fb37f}.rpx .rpx-msg.bad{color:#ff8a8a}';

export function mountRolePerms(root, { load, save, lockOf = () => '', title = 'Role permissions', intro = '', roleName = 'All teachers', where = 'class or subject' }) {
  if (!document.getElementById('rpx-css')) document.head.append(el('style', { id: 'rpx-css' }, CSS));
  let V = null; let who = 'role'; let work = {}; let dirty = false;
  const box = el('div', { class: 'rpx' }); root.replaceChildren(box);
  const msg = el('p', { class: 'rpx-msg', role: 'status' }); const say = (t, ok) => { msg.textContent = t || ''; msg.className = 'rpx-msg' + (t ? (ok ? ' ok' : ' bad') : ''); };
  const errText = (e) => String((e && e.message) || 'That did not save. Try again.').replace(/^.*?: /, '');
  const keys = () => V.teacherFeatures.map((f) => f.key);
  const person = () => V.teachers.find((t) => t.uid === who);
  // Access Control PDF 02 Phase 06 (ACC032): a value is true (Manage), 'view' (open, save nothing) or false (Off).
  const baseOf = () => (who === 'role' ? { ...V.teacher } : Object.fromEntries(keys().map((k) => [k, person().perms[k].level ?? person().perms[k].on])));
  const LEVELS = [[false, 'Off'], ['view', 'View'], [true, 'Manage']];
  const levelName = (v) => (LEVELS.find(([x]) => x === v) || [, 'Manage'])[1];
  const guard = (fn) => { if (dirty && typeof confirm === 'function' && !confirm('You have changes that are not saved. Leave without saving?')) return; dirty = false; fn(); };
  async function start() {
    box.replaceChildren(el('p', {}, 'Loading.'));
    try { V = await load(); } catch (e) { box.replaceChildren(el('p', { class: 'rpx-msg bad' }, errText(e)), el('button', { type: 'button', onclick: start }, 'Retry')); return; }
    if (who !== 'role' && !person()) who = 'role';
    work = baseOf(); dirty = false; paint();
  }
  function paint() {
    const total = keys().length; const roleOn = keys().filter((k) => V.teacher[k] !== false).length;
    const left = el('div', { class: 'rpx-list', role: 'tablist', 'aria-label': 'Who' },
      el('button', { type: 'button', role: 'tab', class: 'rpx-item' + (who === 'role' ? ' on' : ''), 'aria-selected': String(who === 'role'), onclick: () => { if (who !== 'role') guard(() => { who = 'role'; work = baseOf(); say(''); paint(); }); } },
        el('i', { class: 'rpx-dot' + (roleOn < total ? ' warn' : ''), 'aria-hidden': 'true' }), el('b', {}, roleName), el('small', {}, roleOn + '/' + total + ' on')),
      el('p', { class: 'rpx-sep' }, V.teachers.length ? 'Exceptions for one teacher' : 'No teachers have joined yet.'),
      ...V.teachers.map((t) => el('button', { type: 'button', role: 'tab', class: 'rpx-item' + (who === t.uid ? ' on' : ''), 'aria-selected': String(who === t.uid), onclick: () => { if (who !== t.uid) guard(() => { who = t.uid; work = baseOf(); say(''); paint(); }); } },
        el('i', { class: 'rpx-dot' + (t.on < total ? ' warn' : ''), 'aria-hidden': 'true' }), el('b', {}, t.name || t.email || 'Teacher'), el('small', {}, t.on + '/' + total + ' on' + (t.exceptions ? ' \u00b7 ' + t.exceptions + ' exception' + (t.exceptions === 1 ? '' : 's') : '')))));
    const onCount = keys().filter((k) => work[k] !== false).length;
    const pill = el('span', { class: 'rpx-pill' }, onCount + '/' + total + ' on');
    const p = who === 'role' ? null : person();
    const groups = [...new Set(V.teacherFeatures.map((f) => f.group))];
    const roleVal = (k) => (V.teacher[k] === undefined ? true : V.teacher[k]);
    const tile = (f) => { const lock = lockOf(f.key); const v = work[f.key] === undefined ? true : work[f.key]; const on = v !== false; const ex = p && v !== roleVal(f.key);
      const note = lock ? el('small', {}, 'Locked: ' + lock + ' plan') : ex ? el('small', { class: 'rpx-ex' }, levelName(v) + ' for this teacher only') : null;
      if (f.levels && !lock) { // three levels: Off, View, Manage
        return el('div', { class: 'rpx-tile rpx-lv' + (on ? ' on' : ''), role: 'group', 'aria-label': f.name },
          el('span', {}, f.name, note), el('span', { class: 'rpx-seg' }, ...LEVELS.map(([val, label]) => el('button', { type: 'button', 'aria-pressed': String(v === val), class: v === val ? 'sel' : '',
            onclick: () => { work[f.key] = val; dirty = true; paint(); } }, label))));
      }
      return el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile' + (on && !lock ? ' on' : ''), 'aria-checked': String(on && !lock), disabled: !!lock, title: lock ? 'Opens on the ' + lock + ' plan' : null,
        onclick: () => { work[f.key] = !on; dirty = true; paint(); } },
      el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, lock ? '\ud83d\udd12' : on ? '\u2713' : ''), el('span', {}, f.name, note)); };
    const fixed = (f) => el('button', { type: 'button', role: 'checkbox', class: 'rpx-tile on', 'aria-checked': 'true', disabled: true, title: 'Always on' },
      el('span', { class: 'rpx-sq', 'aria-hidden': 'true' }, '\u2713'), el('span', {}, f.name, el('small', {}, 'Always on (the teacher\'s home)')));
    const all = (v) => { for (const k of keys()) if (!lockOf(k)) work[k] = v; dirty = true; paint(); };
    // Access Control Phase 04 (ACC022): every save names the version it was based on; if someone else saved in between, the server
    // refuses and this screen reloads the current settings instead of overwriting them.
    const doSave = async (payload, done) => { say('Saving.', true); try { V = await save({ ...payload, revision: V.revision ?? 0 }); dirty = false; work = baseOf(); paint(); say(done, true); }
      catch (e) { if (/aborted/.test(String((e && e.code) || ''))) { const m = errText(e); dirty = false; await start(); say(m); } else say(errText(e)); } };
    const right = el('div', { class: 'rpx-panel' },
      el('div', { class: 'rpx-head' }, el('div', {}, el('h3', {}, p ? (p.name || p.email || 'Teacher') : roleName), el('small', {}, p ? (p.email ? p.email + ' \u00b7 ' : '') + 'ticks here override "' + roleName + '" for this teacher only' : 'The setting for every teacher. Each teacher still sees only their own ' + where + '.')), pill),
      el('div', { class: 'rpx-tools' }, el('button', { type: 'button', onclick: () => all(true) }, 'Select all'), el('button', { type: 'button', onclick: () => all(false) }, 'Clear')),
      V.planCounts ? el('p', { class: 'rpx-plan' }, 'Teacher screens by plan: Light ' + V.planCounts.light + ' \u00b7 Starter ' + V.planCounts.starter + ' \u00b7 Elite ' + V.planCounts.elite + ' \u00b7 Growth ' + V.planCounts.growth
        + '. Open on this school\'s plan: ' + (keys().filter((k) => !lockOf(k)).length + (V.mandatory || []).length) + '. View means the teacher can open the screen but not save anything.') : null,
      ...groups.map((g) => [el('h4', {}, g), el('div', { class: 'rpx-tiles' }, ...(V.mandatory || []).filter((f) => f.group === g).map(fixed), ...V.teacherFeatures.filter((f) => f.group === g).map(tile))]).flat(),
      msg,
      el('div', { class: 'rpx-bar' }, el('button', { type: 'button', class: 'as-save rpx-save', onclick: () => doSave({ scope: p ? 'person' : 'role', personId: p ? p.uid : undefined, perms: { ...work } }, p ? 'Saved for ' + (p.name || p.email) + '. They see it the next time they open the app.' : 'Saved for all teachers. They see it the next time they open the app.') }, 'Save changes'),
        p ? el('button', { type: 'button', onclick: () => doSave({ scope: 'person', personId: p.uid, reset: true }, 'Exceptions removed. ' + (p.name || p.email) + ' now follows "' + roleName + '".') }, 'Remove exceptions') :
          el('button', { type: 'button', onclick: () => { for (const k of keys()) work[k] = true; dirty = true; doSave({ scope: 'role', perms: { ...work } }, 'Back to the default: every feature on for all teachers.'); } }, 'Reset to default (all on)')));
    box.replaceChildren(el('div', { class: 'rpx-grid' }, left, right)); if (intro) box.prepend(el('p', { class: 'rpx-intro' }, intro));
    if (title && root.dataset.rpxTitle !== '0') box.prepend(el('h3', { class: 'rpx-title' }, title));
  }
  start();
  return { reload: start, isDirty: () => dirty };
}
