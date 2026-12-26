'use strict';
// Academic Scheduling, Mark 03 (ATS070-ATS099): dated plans, A/B weeks, overrides, copying, calendar, demand progress, scenarios.
// Pure functions only. The weekly template (draft or a published version) never changes here: dated changes are separate override records.
const S1 = () => require('./schedule');
const DATE = /^\d{4}-\d{2}-\d{2}$/; const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; const ID = /^[A-Za-z0-9_-]{1,60}$/;
const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const isoDow = (date) => ((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
const addDays = (date, n) => new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const KINDS = { off: 'Holiday or day off', event: 'Special event', closure: 'Closure', short: 'Short day', exam: 'Exam', cancel: 'Lesson cancelled', makeup: 'Make-up lesson', sub: 'Substitute' };

// ATS075: week A or B for a date. Week A starts on the chosen Monday; weeks before it alternate the same way.
function weekOf(config, date) { const ab = config.abWeeks || {}; if (!ab.enabled || !ab.weekAStart) return ''; const w = Math.floor(daysBetween(ab.weekAStart, date) / 7); return ((w % 2) + 2) % 2 === 0 ? 'A' : 'B'; }
function dayKeyFor(config, date) { const d = isoDow(date); if (!config.workingDays.includes(d)) return 0; return weekOf(config, date) === 'B' ? d + 10 : d; }

// ATS076, ATS077, ATS092-ATS094: one dated override. known = { groups:Set, exams:Map(id -> exam) }.
// Batch 31: a holiday or day off: one date, a range of dates, or the same weekday every week (for example every Sunday).
const OFF_TYPES = { holiday: 'Holiday', vacation: 'Vacation', festival: 'Festival or local holiday', weather: 'Weather or emergency closure', other: 'Other day off' };
const offHits = (o, date) => o.kind === 'off' && o.date <= date && date <= (o.endDate || o.date) && (!o.weekdays || !o.weekdays.length || o.weekdays.includes(isoDow(date)));
function cleanOverride(v, known) {
  v = v || {}; const kind = String(v.kind || ''); if (!KINDS[kind] || kind === 'sub') return { error: kind === 'sub' ? 'Choose substitutes in the Substitutes tab.' : 'Choose what kind of change this is.' };
  const date = String(v.date || ''); if (!DATE.test(date)) return { error: 'Choose the date.' };
  const groupIds = [...new Set((Array.isArray(v.groupIds) ? v.groupIds : []).map(String))].slice(0, 200);
  if (groupIds.some((g) => !known.groups.has(g))) return { error: 'Choose your own classes or batches.' };
  if (known.groups.size && groupIds.length === known.groups.size) groupIds.length = 0; // Batch 31: every class ticked means everyone (shows as a holiday for the whole place)
  const from = String(v.from || ''); const to = String(v.to || ''); const timed = !!(from || to);
  if (timed && (!TIME.test(from) || !TIME.test(to) || m(to) <= m(from))) return { error: 'Enter a start and end time, with the end after the start.' };
  const o = { kind, date, groupIds, ...(timed ? { from, to } : {}), title: str(v.title, 80), note: str(v.note, 200) };
  if (kind === 'off') { const t = String(v.offType || 'holiday'); if (!OFF_TYPES[t]) return { error: 'Choose the type of day off.' }; o.offType = t; delete o.from; delete o.to;
    if (t === 'other' && o.title.length < 3) return { error: 'Write what the day off is for.' }; if (!o.title) o.title = OFF_TYPES[t];
    const end = String(v.endDate || '') || date; if (!DATE.test(end) || end < date) return { error: 'The last date must be on or after the first date.' };
    const wd = [...new Set((Array.isArray(v.weekdays) ? v.weekdays : []).map(Number))].filter((x) => x >= 1 && x <= 7).sort();
    if (daysBetween(date, end) > (wd.length ? 400 : 62)) return { error: wd.length ? 'A weekly day off can run for at most 400 days. Set the last date.' : 'A holiday can be at most 63 days long. Save a longer break in two parts.' };
    o.endDate = end; if (wd.length) o.weekdays = wd; }
  if (kind === 'event' && o.title.length < 2) return { error: 'Give the event a name.' };
  if (kind === 'closure' && o.title.length < 3) return { error: 'Write why it is closed (for example "Power cut").' };
  if (kind === 'short') { const n = Number(v.duration); if (!Number.isInteger(n) || n < 15 || n > 90) return { error: 'A short-day period must be 15 to 90 minutes.' }; o.duration = n; if (!o.title) o.title = 'Short day'; delete o.from; delete o.to; }
  if (kind === 'exam') { const ex = known.exams.get(String(v.examRef || '')); if (!ex) return { error: 'Choose one of your existing exams. A timetable never creates exams.' };
    if (ex.date && ex.date !== date) return { error: 'That exam is on ' + ex.date + ', not ' + date + '.' }; o.examRef = ex.id; o.title = ex.name; if (ex.groupId && !groupIds.length) o.groupIds = [ex.groupId]; }
  if (kind === 'cancel' || kind === 'makeup') { const g = String(v.groupId || ''); if (!known.groups.has(g)) return { error: 'Choose the class or batch.' }; o.groupIds = [g]; o.slotId = String(v.slotId || ''); if (!/^P([1-9]|1[0-2])$/.test(o.slotId)) return { error: 'Choose the lesson (period).' };
    if (o.title.length < 3 && kind === 'cancel') return { error: 'Write why the lesson is cancelled.' }; }
  if (kind === 'makeup') { const td = String(v.toDate || ''); if (!DATE.test(td)) return { error: 'Choose the make-up date.' }; if (!TIME.test(String(v.toFrom || '')) || !TIME.test(String(v.toTo || '')) || m(v.toTo) <= m(v.toFrom)) return { error: 'Enter the make-up start and end time.' };
    o.toDate = td; o.toFrom = String(v.toFrom); o.toTo = String(v.toTo); o.room = str(v.room, 30); delete o.from; delete o.to; if (!o.title) o.title = 'Make-up lesson'; }
  return { value: o };
}

const hits = (ov, gid) => !ov.groupIds || !ov.groupIds.length || ov.groupIds.includes(gid);
const overlaps = (ov, s) => !ov.from || (m(ov.from) < m(s.end) && m(s.start) < m(ov.to));
// The lessons each group has on one date. holidays: [{date,label}] (own list and calendar). exams: [{id,date,groupId,name}] (existing exam records).
function dayPlan({ config, cells, groups, date, overrides, holidays, exams }) {
  const { buildSlots } = S1(); const out = { date, weekday: isoDow(date), week: weekOf(config, date), holiday: null, closedDay: !(config.workingDays || []).includes(isoDow(date)), groups: {}, events: [] };
  const hol = [...(config.holidays || []), ...(holidays || [])].find((h) => h && h.date === date); if (hol) out.holiday = hol.label || 'Holiday'; // ATS078
  const todays = (overrides || []).filter((o) => (o.kind === 'off' ? offHits(o, date) : o.date === date) && o.kind !== 'makeup');
  const offs = todays.filter((o) => o.kind === 'off'); const allOff = offs.find((o) => !o.groupIds || !o.groupIds.length); if (allOff && !out.holiday) out.holiday = allOff.title; // Batch 31
  for (const o of offs) if (o !== allOff) out.events.push({ id: o.id, kind: 'off', title: o.title, from: '', to: '', groupIds: o.groupIds || [] }); const key = dayKeyFor(config, date);
  for (const o of todays) if (['event', 'closure', 'exam', 'short'].includes(o.kind)) // subs and single cancels show on the lesson itself
    out.events.push({ id: o.id, kind: o.kind, title: o.title, from: o.from || '', to: o.to || '', groupIds: o.groupIds || [] });
  const exOf = (exams || []).filter((e) => e.date === date);
  for (const e of exOf) out.events.push({ id: 'exam-' + e.id, kind: 'exam', title: e.name, from: '', to: '', groupIds: e.groupId ? [e.groupId] : [], fromRecords: true }); // ATS077: read from the exam records, never copied
  for (const g of groups) {
    const list = []; out.groups[g.id] = list; if (!key) continue;
    const short = todays.find((o) => o.kind === 'short' && hits(o, g.id)); const cfg = short ? { ...config, duration: short.duration, durations: [], dayOverrides: {} } : config;
    const r = buildSlots(cfg, g.id, key); const day = ((cells || {})[g.id] || {})[key] || {};
    for (const s of (r.slots || []).filter((x) => x.kind === 'period')) { const c = day[s.slotId]; if (!c || !c.subjectId) continue;
      const it = { slotId: s.slotId, start: s.start, end: s.end, subjectId: c.subjectId, teacherId: c.teacherId || '', assistantId: c.assistantId || '', room: c.room || '', mode: c.mode || '', combo: c.combo || '', status: 'lesson', reason: '' };
      const exam = todays.find((o) => o.kind === 'exam' && hits(o, g.id) && overlaps(o, s)) || (exOf.find((e) => !e.groupId || e.groupId === g.id) ? { title: exOf.find((e) => !e.groupId || e.groupId === g.id).name } : null);
      const ev = todays.find((o) => o.kind === 'event' && hits(o, g.id) && overlaps(o, s)); const cl = todays.find((o) => o.kind === 'closure' && hits(o, g.id) && overlaps(o, s));
      const cn = todays.find((o) => o.kind === 'cancel' && hits(o, g.id) && o.slotId === s.slotId);
      const sub = todays.find((o) => o.kind === 'sub' && o.groupIds && o.groupIds[0] === g.id && o.slotId === s.slotId && o.originalTeacherId === it.teacherId); // Mark 04 ATS105: a cover for this date only
      if (sub) Object.assign(it, { subFor: it.teacherId, teacherId: sub.substituteId, subId: sub.id });
      const off = offs.find((o) => hits(o, g.id));
      if (out.holiday) Object.assign(it, { status: 'cancelled', reason: out.holiday });
      else if (off) Object.assign(it, { status: 'cancelled', reason: off.title });
      else if (cl) Object.assign(it, { status: 'cancelled', reason: cl.title }); // ATS094: closures flag the lessons they cover
      else if (exam) Object.assign(it, { status: 'exam', reason: 'Exam: ' + exam.title });
      else if (ev) Object.assign(it, { status: 'event', reason: ev.title });
      else if (cn) Object.assign(it, { status: 'cancelled', reason: cn.title, cancelId: cn.id });
      list.push(it); }
  }
  for (const o of (overrides || []).filter((x) => x.kind === 'makeup' && x.toDate === date)) for (const gid of o.groupIds) if (out.groups[gid]) // ATS093
    out.groups[gid].push({ slotId: 'M-' + o.id, start: o.toFrom, end: o.toTo, subjectId: o.subjectId || '', teacherId: o.teacherId || '', room: o.room || '', status: 'makeup', reason: 'Make-up for ' + o.date + ' ' + o.slotId, makeupOf: o.date + '|' + o.slotId });
  for (const l of Object.values(out.groups)) l.sort((a, b) => (a.start < b.start ? -1 : 1));
  return out;
}

// Historical dates keep the version that was live then: a version counts from the later of its start date and the day it was published.
function versionFor(versions, date) {
  const live = (v) => { const pub = new Date((v.publishedAt || 0) + 5.5 * 3600000).toISOString().slice(0, 10); return v.effectiveFrom && v.effectiveFrom > pub ? v.effectiveFrom : pub; };
  return [...(versions || [])].sort((a, b) => b.version - a.version).find((v) => live(v) <= date) || null;
}

// ATS093: a make-up must replace a lesson that really is cancelled that day, and must not clash on its new date.
function checkMakeup(o, planFrom, planTo, groups, teacherOf) {
  const src = (planFrom.groups[o.groupIds[0]] || []).find((x) => x.slotId === o.slotId); if (!src) return { error: 'There is no lesson in ' + o.slotId + ' on ' + o.date + '.' };
  if (src.status !== 'cancelled') return { error: 'That lesson is not cancelled. Cancel it first (or add the closure), then plan the make-up.' };
  if (planTo.holiday) return { error: o.toDate + ' is a holiday (' + planTo.holiday + ').' };
  const a = m(o.toFrom); const b = m(o.toTo); const clash = [];
  for (const [gid, list] of Object.entries(planTo.groups)) for (const x of list) { if (x.status === 'cancelled' || !(m(x.start) < b && a < m(x.end))) continue;
    if (gid === o.groupIds[0]) clash.push('the class already has ' + x.slotId + ' (' + x.start + '-' + x.end + ')');
    else if (src.teacherId && (x.teacherId === src.teacherId || x.assistantId === src.teacherId)) clash.push((teacherOf(src.teacherId) || 'the teacher') + ' teaches ' + ((groups.find((g) => g.id === gid) || {}).name || gid) + ' then'); }
  for (const ev of planTo.events) if (ev.kind === 'closure' && hits(ev, o.groupIds[0]) && (!ev.from || (m(ev.from) < b && a < m(ev.to)))) clash.push('the place is closed (' + ev.title + ')');
  if (clash.length) return { error: 'The make-up clashes: ' + clash.slice(0, 3).join('; ') + '.' };
  return { subjectId: src.subjectId, teacherId: src.teacherId };
}

// ATS072: copy one day to other days. Locked target periods stay; periods the target day does not have are skipped.
function copyDay(config, cells, groups, fromKey, toKeys, groupIds) {
  const { buildSlots } = S1(); const out = JSON.parse(JSON.stringify(cells || {})); const changes = []; const skipped = [];
  for (const g of groups.filter((x) => !groupIds.length || groupIds.includes(x.id))) { const src = ((cells || {})[g.id] || {})[fromKey] || {};
    for (const to of toKeys) { if (to === fromKey) continue; const have = new Set((buildSlots(config, g.id, to).slots || []).filter((s) => s.kind === 'period').map((s) => s.slotId));
      out[g.id] = out[g.id] || {}; const tgt = { ...(out[g.id][to] || {}) };
      for (const [sid, c] of Object.entries(src)) { if (!have.has(sid)) { skipped.push({ group: g.name, day: to, slotId: sid, why: 'that day has no ' + sid }); continue; }
        const old = tgt[sid]; if (old && old.locked) { skipped.push({ group: g.name, day: to, slotId: sid, why: 'locked' }); continue; }
        if (old && old.subjectId === c.subjectId && old.teacherId === c.teacherId) continue; tgt[sid] = { ...c, locked: false }; changes.push({ groupId: g.id, group: g.name, day: to, slotId: sid, replaces: !!(old && old.subjectId) }); }
      out[g.id][to] = tgt; } }
  return { cells: out, changes, skipped };
}
// ATS073: copy one class's week to other classes, keeping only subjects the target offers and teachers allowed to teach it there.
function copyGroup(config, cells, groups, elig, fromId, toIds) {
  const { eligible, dayKeys } = S1(); const out = JSON.parse(JSON.stringify(cells || {})); const changes = []; const skipped = []; const src = (cells || {})[fromId] || {};
  for (const tid of toIds) { const g = groups.find((x) => x.id === tid); if (!g || tid === fromId) continue; out[tid] = out[tid] || {};
    for (const d of dayKeys(config)) { const tgt = { ...(out[tid][d] || {}) };
      for (const [sid, c] of Object.entries(src[d] || {})) { if (!c.subjectId) continue; if (tgt[sid] && tgt[sid].locked) { skipped.push({ group: g.name, day: d, slotId: sid, why: 'locked' }); continue; }
        if (g.subjectIds && g.subjectIds.length && !g.subjectIds.includes(c.subjectId)) { skipped.push({ group: g.name, day: d, slotId: sid, why: 'this class does not have that subject' }); continue; }
        const e = c.teacherId ? eligible(elig, c.teacherId, c.subjectId, g) : { ok: true }; const keepT = e.ok ? c.teacherId : '';
        if (!e.ok) skipped.push({ group: g.name, day: d, slotId: sid, why: 'teacher not allowed here, subject copied without teacher' });
        tgt[sid] = { subjectId: c.subjectId, teacherId: keepT, locked: false, ...(c.room ? { room: c.room } : {}) }; changes.push({ groupId: tid, group: g.name, day: d, slotId: sid }); }
      out[tid][d] = tgt; } }
  return { cells: out, changes, skipped };
}
// ATS090: copy a version's template into a new year with an explicit group map (old id -> new id). Teachers by ID only; inactive ones are dropped.
function cloneCells(cells, map, groups, teachers, subjects) {
  const tids = new Set(teachers.map((t) => t.id)); const sids = new Set(subjects.map((s) => s.id)); const gmap = new Map(groups.map((g) => [g.id, g])); const out = {}; const notes = []; let n = 0;
  for (const [oldId, newId] of Object.entries(map || {})) { if (!newId) continue; const g = gmap.get(newId); if (!g) { notes.push('Unknown new class for ' + oldId + '.'); continue; }
    for (const [d, day] of Object.entries((cells || {})[oldId] || {})) for (const [sid, c] of Object.entries(day || {})) {
      if (!c.subjectId || !sids.has(c.subjectId)) { notes.push(g.name + ' ' + sid + ': subject no longer offered.'); continue; }
      const t = c.teacherId && tids.has(c.teacherId) ? c.teacherId : ''; if (c.teacherId && !t) notes.push(g.name + ' ' + sid + ': teacher no longer active, left empty.');
      out[newId] = out[newId] || {}; out[newId][d] = out[newId][d] || {}; out[newId][d][sid] = { subjectId: c.subjectId, teacherId: t, locked: false, ...(c.room ? { room: c.room } : {}) }; n++; } }
  return { cells: out, count: n, notes: notes.slice(0, 50) };
}
// Suggested map: same id, else same name (case ignored). The owner checks it in the preview.
function suggestMap(oldGroups, groups) { const o = {}; for (const og of oldGroups) { const same = groups.find((g) => g.id === og.id) || groups.find((g) => g.name.toLowerCase() === String(og.name || '').toLowerCase()); o[og.id] = same ? same.id : ''; } return o; }

// ATS098: weekly need against what the draft and the live version hold, and this week's delivery (cancelled lessons and their make-ups count once).
function demandProgress({ config, demand, draftCells, liveCells, groups, plans }) {
  const count = (cells, x) => { let n = 0; for (const day of Object.values((cells || {})[x.groupId] || {})) for (const c of Object.values(day || {})) if (c.subjectId === x.subjectId && (!x.teacherId || c.teacherId === x.teacherId)) n++; return n; };
  const abN = config.abWeeks && config.abWeeks.enabled ? 2 : 1; // with A/B weeks, the template holds two weeks
  return (demand || []).map((x) => { const g = groups.find((y) => y.id === x.groupId); let sched = 0; let done = 0; let cancelled = 0; let makeup = 0;
    for (const p of plans || []) for (const l of p.groups[x.groupId] || []) { if (l.subjectId !== x.subjectId || (x.teacherId && l.teacherId !== x.teacherId)) continue;
      if (l.status === 'cancelled') { cancelled++; continue; } if (l.status === 'exam' || l.status === 'event') continue; if (l.status === 'makeup') makeup++; sched++; if (p.past) done++; }
    const inDraft = Math.round(count(draftCells, x) / abN); const live = Math.round(count(liveCells, x) / abN);
    return { ...x, group: g ? g.name : x.groupId, need: x.perWeek, inDraft, live, unfilled: Math.max(0, x.perWeek - inDraft), thisWeek: sched, delivered: done, cancelled, makeup, completePct: x.perWeek ? Math.min(100, Math.round((sched / x.perWeek) * 100)) : 0 }; });
}

// ATS099: one scenario's scores. check = validateDraft result; util = utilisation rows.
function scenarioScore(check, util, demandRows) {
  const busy = util.filter((u) => u.periods > 0).map((u) => u.periods); const avg = busy.length ? busy.reduce((a, b) => a + b, 0) / busy.length : 0;
  const spread = busy.length ? Math.sqrt(busy.reduce((a, b) => a + (b - avg) ** 2, 0) / busy.length) : 0; const need = demandRows.reduce((a, x) => a + x.need, 0); const met = demandRows.reduce((a, x) => a + Math.min(x.need, x.inDraft), 0);
  return { filled: check.summary.filled, unfilled: check.unfilled.length, hard: check.errors.length, soft: check.warnings.length, coveragePct: check.summary.total ? Math.round((check.summary.filled / check.summary.total) * 100) : 0,
    demandPct: need ? Math.round((met / need) * 100) : 100, busiest: busy.length ? Math.max(...busy) : 0, evenness: Math.round(spread * 10) / 10, teachers: util.map((u) => ({ id: u.teacherId, periods: u.periods, minutes: u.minutes })) };
}

module.exports = { KINDS, OFF_TYPES, offHits, weekOf, dayKeyFor, isoDow, addDays, daysBetween, cleanOverride, dayPlan, versionFor, checkMakeup, copyDay, copyGroup, cloneCells, suggestMap, demandProgress, scenarioScore };
