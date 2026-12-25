// AZIZ Academic Scheduling, Mark 01 (ATS001-ATS032): the timetable planner, shared by coaching centres, tuitions and schools.
// Planner (class-first, Method 01): choose a class or batch and a day, then a subject and a teacher for each period. Save draft → Validate → Publish.
// Period setup: working days, periods, lengths, breaks and assembly, shifts, class and day overrides, effective date.
// Teacher subjects: which subjects and classes each teacher may teach, with owner exceptions (a reason is required).
// api(action, data) calls the server (tuitionSchedule or schoolSchedule). Nothing here changes who can see which students.
const STYLE = `.sp{--gold:#D7B66C;--ink:#F4F0E6;--mut:#9ca7c0;--pan:#131B29;--line:#263048;color:var(--ink)}
.sp .sp-top{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;justify-content:space-between;margin:0 0 .8rem}
.sp .sp-meta{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;color:var(--mut);font-size:.9rem}
.sp .chip{display:inline-block;padding:.18rem .6rem;border-radius:99px;border:1px solid var(--line);font-size:.8rem;color:var(--mut)}
.sp .chip.ok{border-color:#3ecf8e;color:#3ecf8e}.sp .chip.warn{border-color:#e8c766;color:#e8c766}.sp .chip.bad{border-color:#f87171;color:#f87171}
.sp .tabs2{display:flex;gap:.4rem;flex-wrap:wrap;margin:.2rem 0 1rem}.sp .tabs2 button{width:auto;margin:0}.sp .tabs2 button.on{border-color:var(--gold);color:var(--gold)}
.sp .wrap{display:grid;grid-template-columns:240px 1fr;gap:1rem}@media(max-width:860px){.sp .wrap{grid-template-columns:1fr}}
.sp .glist{display:flex;flex-direction:column;gap:.35rem;max-height:520px;overflow:auto}@media(max-width:860px){.sp .glist{flex-direction:row;overflow-x:auto;max-height:none}}
.sp .glist button{width:100%;margin:0;text-align:left;display:flex;justify-content:space-between;gap:.5rem;white-space:nowrap}.sp .glist button.on{border-color:var(--gold);background:rgba(215,182,108,.1)}
.sp .days{display:flex;gap:.35rem;flex-wrap:wrap;margin-bottom:.6rem}.sp .days button{width:auto;margin:0;padding:.35rem .8rem}.sp .days button.on{border-color:var(--gold);color:var(--gold)}
.sp table{width:100%;border-collapse:collapse}.sp td,.sp th{padding:.45rem .5rem;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle}.sp th{color:var(--mut);font-weight:500;font-size:.85rem}
.sp tr.brk td{color:var(--mut);font-style:italic;background:rgba(255,255,255,.02)}.sp select,.sp input{margin:0;min-width:0}
.sp .bar{position:sticky;bottom:0;z-index:5;display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;padding:.7rem;margin-top:1rem;border:1px solid var(--line);border-radius:12px;background:#0d1426}
.sp .bar button{width:auto;margin:0}.sp .msg{min-height:1.2em;margin:.4rem 0;font-size:.92rem}.sp .msg.bad{color:#f87171}.sp .msg.ok{color:#3ecf8e}
.sp .card2{border:1px solid var(--line);border-radius:14px;padding:1rem 1.1rem;margin:.6rem 0;background:var(--pan)}
.sp .row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.35rem 0}.sp .row > *{width:auto}
.sp .issues li{margin:.2rem 0}.sp .issues .e{color:#f87171}.sp .issues .w{color:#e8c766}
.sp details summary{cursor:pointer;color:var(--mut)}.sp .hint{color:var(--mut);font-size:.88rem;margin:.3rem 0}
@media(max-width:600px){.sp td,.sp th{padding:.35rem .3rem;font-size:.88rem}.sp .hide-s{display:none}}
.sp .wrap > *{min-width:0}
.sp .sp-time{white-space:nowrap}.sp .sp-clock{display:inline-flex;align-items:center;gap:.3rem;padding:.28rem .65rem;border-radius:99px;border:1px solid rgba(215,182,108,.35);background:rgba(215,182,108,.08);color:var(--ink);font-variant-numeric:tabular-nums;font-weight:600;letter-spacing:.01em}.sp .sp-dash{color:var(--gold);font-weight:400}.sp .sp-min{margin-left:.5rem;color:var(--mut);font-size:.82rem}.sp tr.brk .sp-clock{border-style:dashed;background:none;color:var(--mut);font-weight:500}
@media(max-width:700px){.sp .sp-grid thead{display:none}.sp .sp-grid tr{display:grid;grid-template-columns:3rem 1fr auto;gap:.35rem .5rem;padding:.6rem 0;border-bottom:1px solid var(--line)}.sp .sp-grid td{border:0;padding:0}.sp .sp-grid td:nth-child(3),.sp .sp-grid td:nth-child(4){grid-column:1 / -1}.sp .sp-grid td select{width:100%}.sp .sp-grid td:nth-child(5){grid-column:1 / 3}.sp .sp-grid tr.brk{display:flex;gap:.6rem;flex-wrap:wrap}}`;
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (v === null || v === undefined || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (k === 'value') n.value = v; else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false && c !== '') n.append(c.nodeType ? c : document.createTextNode(String(c))); return n; };
const say = (e) => String((e && e.message) || 'Something went wrong. Please try again.').replace(/^functions\//, '').replace(/^.*?: /, (m) => (/^[A-Z_]+: /.test(m) ? '' : m));
const KINDS = [['break', 'Break'], ['lunch', 'Lunch'], ['assembly', 'Assembly'], ['prayer', 'Prayer'], ['other', 'Other']];

export function mountSchedulePlanner({ box, api, title = 'Timetable planner', quick = null }) {
  if (!document.getElementById('sp-style')) document.head.append(el('style', { id: 'sp-style' }, STYLE));
  const S = { d: null, tab: 'plan', group: '', day: 0, edit: null, dirty: false, msg: '', bad: false, check: null };
  // Batch 22c: a refresh comes back to the same planner tab, class and day (kept for this browser tab only).
  const KEY = 'sp-view:' + title; const remember = () => { try { sessionStorage.setItem(KEY, JSON.stringify({ tab: S.tab, group: S.group, day: S.day })); } catch { /* private mode */ } };
  let saved = null; try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { saved = null; }
  const root = el('div', { class: 'sp' }); box.replaceChildren(root);
  const flash = (t, bad) => { S.msg = t; S.bad = !!bad; const m = root.querySelector('.msg.main'); if (m) { m.textContent = t; m.className = 'msg main ' + (bad ? 'bad' : 'ok'); } };
  const leave = () => !S.dirty || window.confirm('You have changes that are not saved. Leave them?'); // ATS020
  addEventListener('beforeunload', (e) => { if (S.dirty) { e.preventDefault(); e.returnValue = ''; } });
  const tname = (id) => { const t = S.d.teachers.find((x) => x.id === id); return t ? t.name + ' · ' + t.ref : id; };
  const sname = (id) => (S.d.subjects.find((x) => x.id === id) || {}).name || id;
  async function load(keep) { root.replaceChildren(el('p', { class: 'hint' }, 'Loading the timetable planner.'));
    try { S.d = await api('get'); } catch (e) { root.replaceChildren(el('p', { class: 'msg bad' }, say(e)), el('button', { type: 'button', onclick: () => load() }, 'Try again')); return; }
    if (!keep) { S.group = (S.d.groups[0] || {}).id || ''; S.day = S.d.config.workingDays[0]; S.edit = null; S.dirty = false;
      if (saved) { if (['plan', 'setup', 'elig', 'quick'].includes(saved.tab) && (saved.tab !== 'quick' || quick)) S.tab = saved.tab; if (S.d.groups.some((g) => g.id === saved.group)) S.group = saved.group; if (S.d.config.workingDays.includes(saved.day)) S.day = saved.day; saved = null; }
      else if (!S.d.configured && S.d.canEdit) S.tab = 'setup'; } draw(); }

  function head() {
    const d = S.d; const live = d.activeVersion ? el('span', { class: 'chip ok' }, 'Published v' + d.activeVersion) : el('span', { class: 'chip warn' }, 'Not published yet');
    return el('div', { class: 'sp-top' }, el('div', {}, el('h2', { style: 'margin:0' }, title),
      el('div', { class: 'sp-meta' }, el('span', {}, d.year ? 'Academic year ' + d.year.name : 'No academic year set'), d.year && d.year.endDate && d.today > d.year.endDate ? el('span', { class: 'chip warn', title: 'Set the new academic year in ' + (d.kind === 'school' ? 'Academic years' : 'Sessions') }, 'This year ended on ' + d.year.endDate) : null,
        (d.holidays || []).find((x) => x.working) ? el('span', { class: 'chip' }, 'Next holiday ' + d.holidays.find((x) => x.working).date + ' · ' + d.holidays.find((x) => x.working).label) : null, d.config.effectiveFrom ? el('span', {}, '· from ' + d.config.effectiveFrom) : null, el('span', {}, '· ' + d.tz), live, el('span', { class: 'chip' }, 'Draft ' + (d.draftRev ? 'saved' : 'empty')))),
      el('div', { class: 'tabs2' }, ...[['plan', 'Planner'], ['setup', 'Period setup'], ['elig', 'Teacher subjects'], ...(quick ? [['quick', 'Quick access']] : [])].map(([k, l]) => el('button', { type: 'button', class: S.tab === k ? 'on' : null, onclick: () => { if (k !== S.tab && (S.tab !== 'plan' || leave())) { S.tab = k; S.dirty = false; S.edit = null; draw(); } } }, l))));
  }
  function draw() { if (!S.d) return; remember(); const body = S.tab === 'setup' ? setup() : S.tab === 'elig' ? elig() : S.tab === 'quick' ? quickBox() : planner();
    root.replaceChildren(head(), el('details', { style: 'margin:0 0 .8rem' }, el('summary', {}, 'How this works'), el('ol', { class: 'hint' },
      el('li', {}, 'Period setup: working days, number and length of periods, breaks, shifts. A class can have its own number of periods (for example KG1 with 3).'),
      el('li', {}, 'Teacher subjects: tick what each teacher may teach. A teacher with nothing ticked can still be chosen, with a reminder.'),
      el('li', {}, 'Planner: choose a class and a day, then a subject and a teacher for each period. The same teacher can take several periods, never two at the same time.'),
      el('li', {}, 'Save draft keeps your work. Validate checks clashes and missing periods. Publish makes a numbered version; old versions are kept.'),
      el('li', {}, 'Filling the timetable does not change who can see which students. That stays in Quick access.'))), body); }

  // ---------- Planner (Phase 02) ----------
  function planner() {
    const d = S.d; if (!d.groups.length) return el('p', { class: 'hint' }, 'Add your ' + (d.kind === 'school' ? 'classes and sections' : 'batches') + ' first. They appear here.');
    const g = d.groups.find((x) => x.id === S.group) || d.groups[0]; S.group = g.id; if (!d.config.workingDays.includes(S.day)) S.day = d.config.workingDays[0];
    if (!S.edit) S.edit = JSON.parse(JSON.stringify(d.draft[g.id] || {}));
    const countOf = (gid) => { let f = 0, t = 0; const c = gid === g.id ? S.edit : d.draft[gid] || {}; for (const day of d.config.workingDays) for (const s of ((d.grid[gid] || {})[day] || { slots: [] }).slots.filter((x) => x.kind === 'period')) { t++; const x = (c[day] || {})[s.slotId]; if (x && x.subjectId && x.teacherId) f++; } return [f, t]; };
    const list = el('div', { class: 'glist', role: 'list' }, ...d.groups.map((x) => { const [f, t] = countOf(x.id); return el('button', { type: 'button', class: x.id === g.id ? 'on' : null, onclick: () => { if (x.id !== g.id && leave()) { S.group = x.id; S.edit = null; S.dirty = false; S.check = null; draw(); } } },
      el('span', {}, x.name), el('span', { class: 'chip ' + (f === t && t ? 'ok' : f ? 'warn' : '') }, f + '/' + t)); }));
    const days = el('div', { class: 'days', role: 'tablist' }, ...d.config.workingDays.map((x) => el('button', { type: 'button', class: x === S.day ? 'on' : null, onclick: () => { S.day = x; draw(); } }, d.days[x].slice(0, 3))));
    const info = (d.grid[g.id] || {})[S.day] || { slots: [], error: '' }; const day = S.edit[S.day] || (S.edit[S.day] = {});
    const subjFor = [...d.subjects].sort((a, b) => ((g.subjectIds || []).includes(b.id) ? 1 : 0) - ((g.subjectIds || []).includes(a.id) ? 1 : 0) || a.name.localeCompare(b.name)); // ATS017
    const rows = info.slots.map((s) => {
      if (s.kind !== 'period') return el('tr', { class: 'brk' }, el('td', {}, s.label), el('td', { class: 'sp-time' }, el('span', { class: 'sp-clock' }, s.start, el('span', { class: 'sp-dash' }, '–'), s.end)), el('td', { colspan: '4' }, s.minutes + ' min · not teaching time'));
      const c = day[s.slotId] || {}; const set = (k, v) => { day[s.slotId] = { ...(day[s.slotId] || {}), [k]: v }; if (!day[s.slotId].subjectId && !day[s.slotId].teacherId) delete day[s.slotId]; S.dirty = true; draw(); };
      const subj = el('select', { 'aria-label': s.slotId + ' subject', disabled: !d.canEdit, onchange: (e) => set('subjectId', e.target.value) }, el('option', { value: '' }, '— subject —'),
        ...subjFor.map((x) => el('option', { value: x.id, selected: x.id === c.subjectId }, x.name + ((g.subjectIds || []).length && !(g.subjectIds || []).includes(x.id) ? ' (not in this class)' : ''))));
      // ATS018, ATS029: eligible teachers first, then the others with the reason; every name shows its ID so two people with one name are told apart.
      const ranked = d.teachers.map((t) => ({ t, e: c.subjectId ? elig1(t.id, c.subjectId, g) : { ok: true, note: '' } })).sort((a, b) => (b.e.ok ? 1 : 0) - (a.e.ok ? 1 : 0) || a.t.name.localeCompare(b.t.name));
      const teach = el('select', { 'aria-label': s.slotId + ' teacher', disabled: !d.canEdit, onchange: (e) => set('teacherId', e.target.value) }, el('option', { value: '' }, '— teacher —'),
        ...ranked.map(({ t, e }) => el('option', { value: t.id, selected: t.id === c.teacherId, disabled: !e.ok && t.id !== c.teacherId }, t.name + ' · ' + t.ref + (e.ok ? (e.why === 'exception' ? ' · exception' : '') : ' — ' + e.note))));
      const clash = busy(c.teacherId, g, S.day, s);
      const st = !c.subjectId || !c.teacherId ? el('span', { class: 'chip warn' }, 'Incomplete') : clash ? el('span', { class: 'chip bad', title: clash }, 'Clash') : el('span', { class: 'chip ok' }, 'Assigned');
      return el('tr', {}, el('td', {}, el('b', {}, s.slotId)), el('td', { class: 'sp-time' }, el('span', { class: 'sp-clock' }, s.start, el('span', { class: 'sp-dash' }, '–'), s.end), el('span', { class: 'sp-min' }, s.minutes + ' min')), el('td', {}, subj), el('td', {}, teach), el('td', {}, st, clash ? el('div', { class: 'hint', style: 'margin:.2rem 0 0;color:#f87171' }, clash) : null),
        el('td', {}, d.canEdit && (c.subjectId || c.teacherId) ? el('button', { type: 'button', style: 'width:auto;margin:0', 'aria-label': 'Clear ' + s.slotId, onclick: () => { delete day[s.slotId]; S.dirty = true; draw(); } }, '−') : null)); // ATS021
    });
    const per = d.config.groupOverrides[g.id] && d.config.groupOverrides[g.id].periodCount; const cur = info.slots.filter((x) => x.kind === 'period').length;
    const tools = d.canEdit ? el('div', { class: 'row' }, el('span', { class: 'hint' }, g.name + ': ' + cur + ' periods' + (per ? ' (set for this class)' : ' (default)')),
      el('button', { type: 'button', onclick: () => changeCount(g, cur + 1) }, '＋ Add period'), el('button', { type: 'button', disabled: cur <= 1, onclick: () => changeCount(g, cur - 1) }, '− Remove period'),
      per ? el('button', { type: 'button', onclick: () => changeCount(g, null) }, 'Use the default') : null) : null; // ATS015, ATS016
    const hol = (d.holidays || []).filter((x) => x.day === S.day).slice(0, 3); // ATS012: dated holidays on this weekday; the weekly plan stays, those dates have no lessons
    const holNote = hol.length ? el('p', { class: 'hint', style: 'color:#e8c766' }, 'No lessons on ' + hol.map((x) => x.date + ' (' + x.label + ')').join(', ') + '. The weekly plan stays the same.') : null;
    return el('div', {}, el('div', { class: 'wrap' }, list, el('div', {}, days, info.error ? el('p', { class: 'msg bad' }, info.error) : null, holNote, tools,
      el('div', { style: 'overflow-x:auto' }, el('table', { class: 'sp-grid' }, el('thead', {}, el('tr', {}, el('th', {}, 'Period'), el('th', {}, 'Time'), el('th', {}, 'Subject'), el('th', {}, 'Teacher'), el('th', {}, 'Status'), el('th', {}, ''))), el('tbody', {}, rows))))),
      issues(), el('div', { class: 'bar' }, d.canEdit ? el('button', { type: 'button', class: 'gold', onclick: saveDraft }, S.dirty ? 'Save draft •' : 'Save draft') : null, el('button', { type: 'button', onclick: validate }, 'Validate'),
        d.canEdit ? el('button', { type: 'button', onclick: publish }, 'Publish') : null, el('span', { class: 'msg main ' + (S.bad ? 'bad' : 'ok') }, S.msg)));
  }
  const elig1 = (tid, sid, g) => { const E = S.d.eligibility || {}; const rec = (E.teachers || {})[tid]; const exc = (E.exceptions || []).find((x) => x.teacherId === tid && x.subjectId === sid && (!x.groupId || x.groupId === g.id));
    if (exc) return { ok: true, why: 'exception' }; if (!rec || !(rec.subjects || []).length) return { ok: true, why: 'unset' };
    if (!rec.subjects.includes(sid)) return { ok: false, note: 'not set for this subject' }; if ((rec.levels || []).length && !rec.levels.includes(g.className) && !rec.levels.includes(g.id)) return { ok: false, note: 'not set for ' + (g.className || 'this class') }; return { ok: true }; };
  // Live clash hint while editing (the server checks again on save and publish): the same teacher at an overlapping real time in another class.
  const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  function busy(tid, g, day, s) { if (!tid) return ''; const a = mins(s.start), b = mins(s.end);
    for (const o of S.d.groups) { const cells = o.id === g.id ? S.edit : S.d.draft[o.id] || {}; const slots = ((S.d.grid[o.id] || {})[day] || { slots: [] }).slots;
      for (const x of slots) { if (x.kind !== 'period' || (o.id === g.id && x.slotId === s.slotId)) continue; const c = (cells[day] || {})[x.slotId]; if (!c || c.teacherId !== tid) continue;
        if (a < mins(x.end) && mins(x.start) < b) return 'Also in ' + o.name + ' ' + x.start + '–' + x.end; } } return ''; }
  function issues() { const c = S.check; if (!c) return null;
    return el('div', { class: 'card2' }, el('div', { class: 'row' }, el('b', {}, 'Check'), el('span', { class: 'chip ' + (c.errors.length ? 'bad' : 'ok') }, c.errors.length + ' problems'), el('span', { class: 'chip warn' }, (c.warnings || []).length + ' reminders'), c.summary ? el('span', { class: 'chip' }, c.summary.filled + ' of ' + c.summary.total + ' periods filled (' + c.summary.percent + '%)') : null),
      el('ul', { class: 'issues' }, ...c.errors.slice(0, 30).map((x) => el('li', { class: 'e' }, x.text)), ...(c.warnings || []).slice(0, 15).map((x) => el('li', { class: 'w' }, x.text))),
      c.unfilled && c.unfilled.length ? el('details', {}, el('summary', {}, c.unfilled.length + ' empty periods'), el('ul', { class: 'hint' }, ...c.unfilled.slice(0, 60).map((u) => el('li', {}, u.groupName + ' · ' + S.d.days[u.day] + ' · ' + u.slotId + ' ' + u.time + ' · needs a ' + u.missing)))) : null); }
  async function saveDraft() { flash('Saving.'); try { const r = await api('draftSave', { groupId: S.group, cells: S.edit, baseRev: S.d.draftRev }); S.d.draftRev = r.rev; S.d.draft[S.group] = JSON.parse(JSON.stringify(S.edit)); S.dirty = false; S.check = r.check; draw(); flash(r.check.errors.length ? 'Saved, with ' + r.check.errors.length + ' problems to fix.' : 'Draft saved.', r.check.errors.length > 0); } catch (e) { flash(say(e), true); } } // ATS023
  async function validate() { if (S.dirty) { await saveDraft(); if (S.dirty) return; } flash('Checking.'); try { S.check = await api('validate'); draw(); flash(S.check.errors.length ? 'Fix the problems in red before publishing.' : S.check.unfilled.length ? 'No clashes. ' + S.check.unfilled.length + ' periods are still empty.' : 'Everything is filled and nothing clashes.', S.check.errors.length > 0); } catch (e) { flash(say(e), true); } }
  async function publish() { if (S.dirty) { await saveDraft(); if (S.dirty) return; } flash('Checking before publishing.'); // ATS024
    try { const c = await api('validate'); S.check = c; if (c.errors.length) { draw(); flash('Fix the problems in red before publishing.', true); return; }
      const extra = c.unfilled.length ? '\n\n' + c.unfilled.length + ' periods are still empty. They will show as free in this version.' : '';
      if (!window.confirm('Publish this timetable as version ' + ((S.d.activeVersion || 0) + 1) + '? Earlier versions are kept.' + extra)) { flash(''); return; }
      const r = await api('publish', { draftRev: S.d.draftRev, allowUnfilled: c.unfilled.length > 0 }); await load(true); flash('Published as version ' + r.version + '.'); } catch (e) { flash(say(e), true); } }
  async function changeCount(g, n) { if (S.dirty && !window.confirm('Save your changes to this class first? Press OK to save them, Cancel to stop.')) return; if (S.dirty) { await saveDraft(); if (S.dirty) return; }
    const cfg = JSON.parse(JSON.stringify(S.d.config)); const o = { ...(cfg.groupOverrides[g.id] || {}) }; if (n === null) delete o.periodCount; else o.periodCount = n; if (Object.keys(o).length) cfg.groupOverrides[g.id] = o; else delete cfg.groupOverrides[g.id];
    await saveConfig(cfg, g.name + ' will have ' + (n === null ? 'the default number of' : n) + ' periods.'); }
  async function saveConfig(cfg, what) { flash('Checking the change.');
    try { const p = await api('configSave', { config: cfg, baseRev: S.d.configRev, preview: true });
      const hn = (p.holidays || []).length ? '\n\nHolidays on working days in the next 60 days (no lessons): ' + p.holidays.slice(0, 6).map((x) => x.date + ' ' + x.label).join(', ') + '.' : '';
      if (!p.affected.length && hn && !window.confirm(what + hn)) { flash(''); return false; }
      if (p.affected.length && !window.confirm(what + hn + '\n\nThese ' + p.affected.length + ' planned lessons would be removed from the draft view:\n' + p.affected.slice(0, 12).map((a) => '· ' + a.group + ' ' + a.day + ' ' + a.slotId).join('\n') + (p.affected.length > 12 ? '\n…' : '') + '\n\nPublished versions are not changed. Go ahead?')) { flash(''); return false; }
      await api('configSave', { config: cfg, baseRev: S.d.configRev }); await load(true); S.edit = null; flash('Saved.'); draw(); return true; } catch (e) { flash(say(e), true); return false; } }

  // ---------- Period setup (Phase 01) ----------
  function setup() {
    const d = S.d; const c = JSON.parse(JSON.stringify(d.config)); const ro = !d.canEdit; const m = el('p', { class: 'msg' });
    const num = (v, a) => el('input', { type: 'number', value: v ?? '', style: 'width:5.5rem', disabled: ro, ...a });
    const time = (v, a) => el('input', { type: 'time', value: v || '', style: 'width:7.5rem', disabled: ro, ...a });
    const days = el('div', { class: 'row' }, ...[1, 2, 3, 4, 5, 6, 7].map((x) => el('label', { style: 'display:flex;gap:.3rem;align-items:center;width:auto' }, el('input', { type: 'checkbox', checked: c.workingDays.includes(x), disabled: ro, onchange: (e) => { c.workingDays = e.target.checked ? [...new Set([...c.workingDays, x])].sort() : c.workingDays.filter((y) => y !== x); } }), d.days[x])));
    const cnt = num(c.periodCount, { min: '1', max: '12', 'aria-label': 'Number of periods', onchange: (e) => { c.periodCount = Number(e.target.value); drawPer(); } });
    const pm = (k) => el('button', { type: 'button', disabled: ro, style: 'width:auto;margin:0', onclick: () => { c.periodCount = Math.max(1, Math.min(12, c.periodCount + k)); cnt.value = c.periodCount; drawPer(); } }, k > 0 ? '＋' : '−');
    const durSel = el('select', { disabled: ro, 'aria-label': 'Period length', onchange: (e) => { if (e.target.value === 'custom') { durIn.hidden = false; durIn.focus(); } else { durIn.hidden = true; c.duration = Number(e.target.value); } } },
      ...[30, 35, 40, 45, 50, 60].map((x) => el('option', { value: x, selected: x === c.duration }, x + ' minutes')), el('option', { value: 'custom', selected: ![30, 35, 40, 45, 50, 60].includes(c.duration) }, 'Custom'));
    const durIn = num(c.duration, { min: '10', max: '180', hidden: [30, 35, 40, 45, 50, 60].includes(c.duration), 'aria-label': 'Custom period length', onchange: (e) => { c.duration = Number(e.target.value); } });
    const perBox = el('div', { class: 'row' }); const drawPer = () => perBox.replaceChildren(el('span', { class: 'hint' }, 'Own length for a period (leave empty to use the default):'), ...Array.from({ length: c.periodCount }, (_, i) => el('label', { style: 'display:flex;gap:.25rem;align-items:center;width:auto' }, 'P' + (i + 1), num((c.durations || [])[i], { min: '10', max: '180', placeholder: String(c.duration), onchange: (e) => { c.durations = c.durations || []; c.durations[i] = e.target.value === '' ? null : Number(e.target.value); } })))); drawPer(); // ATS010
    const shiftBox = el('div', {}); const drawShifts = () => shiftBox.replaceChildren(...c.shifts.map((s, i) => el('div', { class: 'row' }, el('input', { value: s.name, maxlength: '30', 'aria-label': 'Shift name', disabled: ro, style: 'width:9rem', onchange: (e) => { s.name = e.target.value; } }),
      time(s.start, { 'aria-label': 'Shift start', onchange: (e) => { s.start = e.target.value; } }), 'to', time(s.end, { 'aria-label': 'Shift end', onchange: (e) => { s.end = e.target.value; } }),
      el('label', { style: 'display:flex;gap:.3rem;align-items:center;width:auto' }, el('input', { type: 'radio', name: 'sp-def', checked: c.defaultShift === s.id, disabled: ro, onchange: () => { c.defaultShift = s.id; } }), 'default'),
      ro || c.shifts.length < 2 ? null : el('button', { type: 'button', style: 'width:auto;margin:0', onclick: () => { c.shifts.splice(i, 1); if (!c.shifts.some((x) => x.id === c.defaultShift)) c.defaultShift = c.shifts[0].id; drawShifts(); } }, 'Remove'))),
      ro || c.shifts.length >= 6 ? '' : el('button', { type: 'button', style: 'width:auto', onclick: () => { c.shifts.push({ id: 's' + Date.now().toString(36).slice(-5), name: 'New shift', start: '09:00', end: '13:00' }); drawShifts(); } }, '＋ Add shift')); drawShifts(); // ATS008
    const blockBox = el('div', {}); const drawBlocks = () => blockBox.replaceChildren(...c.blocks.map((b, i) => el('div', { class: 'row' },
      el('select', { disabled: ro, 'aria-label': 'Kind', onchange: (e) => { b.kind = e.target.value; } }, ...KINDS.map(([k, l]) => el('option', { value: k, selected: b.kind === k }, l))),
      el('input', { value: b.label, maxlength: '30', 'aria-label': 'Name', style: 'width:9rem', disabled: ro, onchange: (e) => { b.label = e.target.value; } }), num(b.minutes, { min: '5', max: '120', 'aria-label': 'Minutes', onchange: (e) => { b.minutes = Number(e.target.value); } }), 'min,',
      el('select', { disabled: ro, 'aria-label': 'Position', onchange: (e) => { b.after = Number(e.target.value); } }, el('option', { value: 0, selected: b.after === 0 }, 'before P1'), ...Array.from({ length: 11 }, (_, k) => el('option', { value: k + 1, selected: b.after === k + 1 }, 'after P' + (k + 1)))),
      ro ? null : el('button', { type: 'button', style: 'width:auto;margin:0', onclick: () => { c.blocks.splice(i, 1); drawBlocks(); } }, 'Remove'))),
      ro || c.blocks.length >= 8 ? '' : el('button', { type: 'button', style: 'width:auto', onclick: () => { c.blocks.push({ kind: 'break', label: 'Break', minutes: 15, after: 3 }); drawBlocks(); } }, '＋ Add break, lunch, assembly or prayer')); drawBlocks(); // ATS006, ATS007
    const gTable = el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, d.kind === 'school' ? 'Class and section' : 'Batch'), el('th', {}, 'Periods'), el('th', {}, 'Shift'), el('th', {}, 'Own start'))),
      el('tbody', {}, ...d.groups.map((g) => { const o = c.groupOverrides[g.id] || {}; const upd = (k, v) => { const x = { ...(c.groupOverrides[g.id] || {}) }; if (v === '' || v === null) delete x[k]; else x[k] = v; if (Object.keys(x).length) c.groupOverrides[g.id] = x; else delete c.groupOverrides[g.id]; };
        return el('tr', {}, el('td', {}, g.name), el('td', {}, num(o.periodCount, { min: '1', max: '12', placeholder: 'default', onchange: (e) => upd('periodCount', e.target.value === '' ? '' : Number(e.target.value)) })),
          el('td', {}, el('select', { disabled: ro, onchange: (e) => upd('shift', e.target.value) }, el('option', { value: '' }, 'default'), ...c.shifts.map((s) => el('option', { value: s.id, selected: o.shift === s.id }, s.name)))), el('td', {}, time(o.start, { onchange: (e) => upd('start', e.target.value) }))); }))); // ATS009
    const dTable = el('table', {}, el('thead', {}, el('tr', {}, el('th', {}, 'Day'), el('th', {}, 'Periods'), el('th', {}, 'Length'), el('th', {}, 'Own start'))),
      el('tbody', {}, ...[1, 2, 3, 4, 5, 6, 7].map((x) => { const o = c.dayOverrides[x] || {}; const upd = (k, v) => { const y = { ...(c.dayOverrides[x] || {}) }; if (v === '' || v === null) delete y[k]; else y[k] = v; if (Object.keys(y).length) c.dayOverrides[x] = y; else delete c.dayOverrides[x]; };
        return el('tr', {}, el('td', {}, d.days[x]), el('td', {}, num(o.periodCount, { min: '1', max: '12', placeholder: 'default', onchange: (e) => upd('periodCount', e.target.value === '' ? '' : Number(e.target.value)) })),
          el('td', {}, num(o.duration, { min: '10', max: '180', placeholder: 'default', onchange: (e) => upd('duration', e.target.value === '' ? '' : Number(e.target.value)) })), el('td', {}, time(o.start, { onchange: (e) => upd('start', e.target.value) }))); }))); // ATS011
    const eff = el('input', { type: 'date', value: c.effectiveFrom || '', disabled: ro, min: d.year && d.year.startDate ? d.year.startDate : null, max: d.year && d.year.endDate ? d.year.endDate : null, onchange: (e) => { c.effectiveFrom = e.target.value; } }); // ATS001, ATS012
    c.holidays = c.holidays || []; const holBox = el('div', {});
    const drawHol = () => holBox.replaceChildren(...[
      d.calendarHolidays ? el('p', { class: 'hint' }, d.calendarHolidays + ' holidays come from your school calendar and are used automatically.') : null,
      el('ul', { class: 'hint', style: 'margin:.3rem 0' }, ...(d.holidays || []).filter((x) => !x.own).slice(0, 12).map((x) => el('li', {}, x.date + ' · ' + x.dayName + ' · ' + x.label + ' (calendar)'))),
      ...c.holidays.map((x, i) => el('div', { class: 'row' }, el('input', { type: 'date', value: x.date, disabled: ro, style: 'width:11rem', 'aria-label': 'Holiday date', onchange: (e) => { x.date = e.target.value; } }), el('input', { value: x.label, maxlength: '40', disabled: ro, 'aria-label': 'Holiday name', style: 'width:14rem', onchange: (e) => { x.label = e.target.value; } }),
        ro ? null : el('button', { type: 'button', style: 'width:auto;margin:0', onclick: () => { c.holidays.splice(i, 1); drawHol(); } }, 'Remove'))),
      ro ? null : el('button', { type: 'button', style: 'width:auto', onclick: () => { c.holidays.push({ date: d.today, label: 'Holiday' }); drawHol(); } }, '＋ Add holiday')].filter(Boolean)); drawHol();
    const save = async () => { m.textContent = 'Checking.'; m.className = 'msg'; const ok = await saveConfig(c, 'Save the period setup?'); if (!ok) { m.textContent = S.msg; m.className = 'msg bad'; } };
    const sample = (() => { const g = d.groups[0]; const day = d.config.workingDays[0]; const sl = g ? ((d.grid[g.id] || {})[day] || {}).slots || [] : []; return sl.length ? el('p', { class: 'hint' }, (d.configured ? 'Saved setup, ' : 'Suggested setup, ') + g.name + ' on ' + d.days[day] + ': ' + sl.map((s) => s.label + ' ' + s.start + '–' + s.end).join(' · ')) : null; })();
    return el('div', {}, !d.configured ? el('p', { class: 'msg ok' }, 'First time here: check these settings and press Save. You can come back and change them any time.') : null, sample,
      el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Working days'), days, d.year ? el('p', { class: 'hint' }, 'Academic year: ' + d.year.name + (d.year.startDate ? ' (' + d.year.startDate + ' to ' + d.year.endDate + ')' : '')) : el('p', { class: 'hint' }, 'Tip: set your academic year (sessions) so the timetable belongs to it.')), // ATS001, ATS002
      el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Periods'), el('div', { class: 'row' }, 'Periods each day', pm(-1), cnt, pm(1), el('span', { style: 'width:1rem' }), 'Each period', durSel, durIn), perBox), // ATS003, ATS004
      el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Shifts and start times'), el('p', { class: 'hint' }, 'The day starts at the shift start. Periods and breaks must end before the shift ends.'), shiftBox), // ATS005
      el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Breaks, lunch, assembly, prayer'), el('p', { class: 'hint' }, 'These are not teaching time and never count in teaching minutes.'), blockBox),
      el('details', { class: 'card2' }, el('summary', {}, 'Different for one ' + (d.kind === 'school' ? 'class (for example KG1 with 3 periods)' : 'batch (for example the evening batch)')), el('div', { style: 'overflow-x:auto' }, gTable)),
      el('details', { class: 'card2' }, el('summary', {}, 'Different on one day (for example a short Saturday)'), el('div', { style: 'overflow-x:auto' }, dTable)),
      el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Holidays'), el('p', { class: 'hint' }, 'No lessons are planned on these dates. The weekly timetable itself does not change.'), holBox),
      el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Starts from'), d.year && d.year.startDate ? el('p', { class: 'hint' }, 'Choose a date inside the academic year ' + d.year.name + ' (' + d.year.startDate + ' to ' + d.year.endDate + '), or leave it empty to start now.') : null, el('div', { class: 'row' }, eff, el('span', { class: 'hint' }, 'Before saving, you see which planned lessons a change affects. Published versions are never changed.'))),
      ro ? el('p', { class: 'hint' }, 'Only the owner can change these.') : el('div', { class: 'bar' }, el('button', { type: 'button', class: 'gold', onclick: save }, 'Save period setup'), m));
  }

  // ---------- Teacher subjects (Phase 03) ----------
  function elig() {
    const d = S.d; const E = d.eligibility || { teachers: {}, exceptions: [] }; const ro = !d.canEdit;
    if (!d.teachers.length) return el('p', { class: 'hint' }, 'Add teachers first.');
    const classes = [...new Set(d.groups.map((g) => g.className).filter(Boolean))];
    const cards = d.teachers.map((t) => { const rec = E.teachers[t.id] || { subjects: [], primary: [], levels: [] }; const cur = { subjects: [...(rec.subjects || [])], primary: [...(rec.primary || [])], levels: [...(rec.levels || [])] }; const m = el('p', { class: 'msg' });
      const subj = el('div', { class: 'row' }, ...d.subjects.map((s) => { const on = cur.subjects.includes(s.id); const star = el('button', { type: 'button', title: 'Main subject', 'aria-pressed': cur.primary.includes(s.id) ? 'true' : 'false', disabled: ro || !on, style: 'width:auto;margin:0;padding:.1rem .45rem', onclick: (e) => { cur.primary = cur.primary.includes(s.id) ? cur.primary.filter((x) => x !== s.id) : [...cur.primary, s.id]; e.target.textContent = cur.primary.includes(s.id) ? '★' : '☆'; } }, cur.primary.includes(s.id) ? '★' : '☆');
        return el('span', { style: 'display:inline-flex;gap:.25rem;align-items:center;border:1px solid var(--line);border-radius:99px;padding:.15rem .5rem' }, el('label', { style: 'display:flex;gap:.3rem;align-items:center;width:auto' }, el('input', { type: 'checkbox', checked: on, disabled: ro, onchange: (e) => { cur.subjects = e.target.checked ? [...cur.subjects, s.id] : cur.subjects.filter((x) => x !== s.id); if (!e.target.checked) cur.primary = cur.primary.filter((x) => x !== s.id); star.disabled = ro || !e.target.checked; } }), s.name), star); })); // ATS025, ATS026
      const lv = el('div', { class: 'row' }, el('span', { class: 'hint' }, 'Classes (none ticked = every class):'), ...classes.map((c) => el('label', { style: 'display:flex;gap:.3rem;align-items:center;width:auto' }, el('input', { type: 'checkbox', checked: cur.levels.includes(c), disabled: ro, onchange: (e) => { cur.levels = e.target.checked ? [...cur.levels, c] : cur.levels.filter((x) => x !== c); } }), c))); // ATS027
      return el('div', { class: 'card2' }, el('div', { class: 'row', style: 'justify-content:space-between' }, el('div', {}, el('b', {}, t.name), el('span', { class: 'hint', style: 'margin-left:.5rem' }, 'ID ' + t.ref)), (rec.subjects || []).length ? el('span', { class: 'chip ok' }, rec.subjects.length + ' subjects set') : el('span', { class: 'chip warn' }, 'Not set yet')),
        el('p', { class: 'hint' }, 'Qualification (from their own profile, not typed here): ' + (t.qualification || 'not given') + ((t.subjectsKnown || []).length ? ' · They list: ' + t.subjectsKnown.join(', ') : '')), // ATS031
        el('p', { class: 'hint', style: 'margin-bottom:0' }, 'Subjects they may teach (★ = main subject):'), subj, lv,
        ro ? null : el('div', { class: 'row' }, el('button', { type: 'button', class: 'gold', style: 'width:auto', onclick: async () => { m.textContent = 'Saving.'; m.className = 'msg'; try { const r = await api('eligibilitySave', { teacherId: t.id, ...cur }); S.d.eligibility = (await api('get')).eligibility; m.className = 'msg ' + (r.affected.length ? 'bad' : 'ok'); m.textContent = r.affected.length ? 'Saved. ' + r.affected.length + ' planned lessons now need a change: ' + r.affected.slice(0, 3).join(' · ') : 'Saved.'; } catch (e) { m.className = 'msg bad'; m.textContent = say(e); } } }, 'Save'), m)); }); // ATS032
    const ex = (() => { if (ro) return null; const m = el('p', { class: 'msg' }); const ts = el('select', { 'aria-label': 'Teacher' }, ...d.teachers.map((t) => el('option', { value: t.id }, t.name + ' · ' + t.ref))); const ss = el('select', { 'aria-label': 'Subject' }, ...d.subjects.map((s) => el('option', { value: s.id }, s.name)));
      const gs = el('select', { 'aria-label': 'Class' }, el('option', { value: '' }, 'Every class'), ...d.groups.map((g) => el('option', { value: g.id }, g.name))); const rs = el('input', { maxlength: '200', placeholder: 'Reason, for example covering until a new teacher joins', style: 'flex:1;min-width:220px' });
      return el('div', { class: 'card2' }, el('h3', { style: 'margin-top:0' }, 'Exceptions'), el('p', { class: 'hint' }, 'Let a teacher take a subject they are not set for, with a written reason. An exception never allows two lessons at the same time.'), // ATS030
        el('div', { class: 'row' }, ts, ss, gs, rs, el('button', { type: 'button', style: 'width:auto', onclick: async () => { try { await api('exceptionAdd', { teacherId: ts.value, subjectId: ss.value, groupId: gs.value, reason: rs.value }); await load(true); } catch (e) { m.className = 'msg bad'; m.textContent = say(e); } } }, 'Add exception')), m,
        el('ul', {}, ...(E.exceptions || []).map((x) => el('li', {}, tname(x.teacherId) + ' · ' + sname(x.subjectId) + ' · ' + (x.groupId ? (d.groups.find((g) => g.id === x.groupId) || {}).name || x.groupId : 'every class') + ' — ' + x.reason + ' ', el('button', { type: 'button', style: 'width:auto;margin:0;padding:.1rem .6rem', onclick: async () => { await api('exceptionRemove', { id: x.id }); await load(true); } }, 'Remove'))))); })();
    const hist = (d.eligHistory || []).length ? el('details', { class: 'card2' }, el('summary', {}, 'Change history'), el('ul', { class: 'hint' }, ...d.eligHistory.map((h) => el('li', {}, new Date(h.at).toLocaleString('en-IN') + ' · ' + (h.teacherName || tname(h.teacherId)) + ' · ' + (h.kind === 'set' ? 'subjects set to ' + ((h.after && h.after.subjects) || []).map(sname).join(', ') : h.kind.replace('-', ' ') + ' ' + sname(h.subjectId)))))) : null; // ATS032
    return el('div', {}, el('p', { class: 'hint' }, 'Subjects come from your ' + (d.kind === 'school' ? 'Subjects and class subjects' : 'Subjects and Academic Setup') + '. A teacher with nothing ticked can still be chosen in the planner, with a reminder.'), ...cards, ex, hist); // ATS028
  }
  function quickBox() { const holder = el('div', {}); try { quick(holder); } catch { holder.append(el('p', { class: 'hint' }, 'Quick access could not open.')); } return holder; }

  load();
  return { reload: () => load(true) };
}
