'use strict';
// AZIZ Academic Scheduling, Mark 01 (ATS001-ATS032): period setup, class-first assignment and subject eligibility.
// One engine for a school (class + section), a coaching centre and a tuition (batches). Everything is written by the server only
// (no browser rule opens these records). Stored under the place's own root:
//   schedConfig/main      period setup (working days, periods, durations, breaks, shifts, overrides, effective date), with rev
//   schedConfigHistory/*  every saved setup (never changed)
//   schedDraft/main       the draft timetable: cells[groupId][day][slotId] = { subjectId, subject, teacherId, teacherName }, with rev
//   schedVersions/*       published versions (never changed); schedConfig/main.activeVersion points at the live one
//   schedEligibility/main which subjects and classes each teacher may teach, primary/additional, and owner exceptions with a reason
//   schedEligHistory/*    every eligibility change (never changed)
// The quick-access tick boxes (Assign to classes / Assign to batches) are untouched: a timetable cell never gives a teacher more access.
const DAYS = [1, 2, 3, 4, 5, 6, 7]; // 1 Monday ... 7 Sunday
const E2 = () => require('./schedule-engine2'); // Mark 02: workload, availability, conflicts and the smart assignment
const DAY_NAME = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' };
const BLOCK_KINDS = ['break', 'lunch', 'assembly', 'prayer', 'other'];
const MAX_PERIODS = 12; const MIN_MIN = 10; const MAX_MIN = 180; const TZ = 'Asia/Kolkata';
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; const DATE = /^\d{4}-\d{2}-\d{2}$/; const ID = /^[A-Za-z0-9_-]{1,60}$/;
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const toTime = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

// ---------- Period setup (Phase 01) ----------
const DEFAULT_CONFIG = (kind) => ({
  workingDays: kind === 'school' ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6],
  periodCount: kind === 'school' ? 6 : 4, duration: 45, durations: [],
  shifts: kind === 'school' ? [{ id: 'main', name: 'Main', start: '09:00', end: '15:00' }] : [{ id: 'morning', name: 'Morning', start: '07:00', end: '11:00' }, { id: 'afternoon', name: 'Afternoon', start: '15:00', end: '19:00' }, { id: 'evening', name: 'Evening', start: '18:00', end: '21:00' }],
  defaultShift: kind === 'school' ? 'main' : 'morning',
  blocks: kind === 'school' ? [{ id: 'B1', kind: 'assembly', label: 'Assembly', minutes: 15, after: 0 }, { id: 'B2', kind: 'break', label: 'Break', minutes: 15, after: 3 }] : [],
  groupOverrides: {}, dayOverrides: {}, holidays: [], effectiveFrom: '',
});
// Checks and cleans a period setup. Returns { clean } or { error }.
function checkConfig(v, groupIds, names) {
  const c = {}; v = v || {};
  const days = Array.isArray(v.workingDays) ? [...new Set(v.workingDays.map(Number))].filter((d) => DAYS.includes(d)).sort() : [];
  if (!days.length) return { error: 'Choose at least one working day.' }; c.workingDays = days; // ATS002
  if (!int(v.periodCount, 1, MAX_PERIODS)) return { error: 'The number of periods must be between 1 and ' + MAX_PERIODS + '.' }; c.periodCount = v.periodCount; // ATS003
  if (!int(v.duration, MIN_MIN, MAX_MIN)) return { error: 'A period must be ' + MIN_MIN + ' to ' + MAX_MIN + ' minutes.' }; c.duration = v.duration; // ATS004
  c.durations = Array.isArray(v.durations) ? v.durations.slice(0, MAX_PERIODS).map((x) => (x === null || x === '' || x === undefined ? null : Number(x))) : []; // ATS010
  if (c.durations.some((x) => x !== null && !int(x, MIN_MIN, MAX_MIN))) return { error: 'Each period length must be ' + MIN_MIN + ' to ' + MAX_MIN + ' minutes.' };
  const shifts = Array.isArray(v.shifts) ? v.shifts.slice(0, 6) : []; if (!shifts.length) return { error: 'Add at least one shift.' }; // ATS008
  c.shifts = []; for (const s of shifts) { const id = str(s.id, 20) || 's' + (c.shifts.length + 1); if (!ID.test(id) || c.shifts.some((x) => x.id === id)) return { error: 'Each shift needs its own short id.' };
    if (!TIME.test(String(s.start || '')) || !TIME.test(String(s.end || ''))) return { error: 'Give each shift a start and end time.' }; if (toMin(s.end) <= toMin(s.start)) return { error: 'A shift must end after it starts.' };
    c.shifts.push({ id, name: str(s.name, 30) || id, start: s.start, end: s.end }); }
  c.defaultShift = c.shifts.some((x) => x.id === v.defaultShift) ? v.defaultShift : c.shifts[0].id;
  const blocks = Array.isArray(v.blocks) ? v.blocks.slice(0, 8) : []; c.blocks = []; // ATS006, ATS007
  for (const b of blocks) { const kind = BLOCK_KINDS.includes(b.kind) ? b.kind : 'break'; if (!int(b.minutes, 5, 120)) return { error: 'A break or assembly must be 5 to 120 minutes.' };
    if (!int(b.after, 0, MAX_PERIODS)) return { error: 'Choose after which period each break comes (0 means before the first period).' };
    c.blocks.push({ id: 'B' + (c.blocks.length + 1), kind, label: str(b.label, 30) || kind[0].toUpperCase() + kind.slice(1), minutes: b.minutes, after: b.after }); }
  c.groupOverrides = {}; const go = v.groupOverrides && typeof v.groupOverrides === 'object' ? v.groupOverrides : {}; // ATS009
  for (const g of Object.keys(go).slice(0, 200)) { if (!ID.test(g) || (groupIds && !groupIds.has(g))) continue; const o = go[g] || {}; const x = {};
    if (o.periodCount !== undefined && o.periodCount !== null && o.periodCount !== '') { if (!int(Number(o.periodCount), 1, MAX_PERIODS)) return { error: 'A class can have 1 to ' + MAX_PERIODS + ' periods.' }; x.periodCount = Number(o.periodCount); }
    if (o.shift) { if (!c.shifts.some((s) => s.id === o.shift)) return { error: 'Choose one of your shifts for each class.' }; x.shift = o.shift; }
    if (o.start) { if (!TIME.test(o.start)) return { error: 'Enter the start time as HH:MM.' }; x.start = o.start; }
    if (Object.keys(x).length) c.groupOverrides[g] = x; }
  c.dayOverrides = {}; const dov = v.dayOverrides && typeof v.dayOverrides === 'object' ? v.dayOverrides : {}; // ATS011
  for (const k of Object.keys(dov)) { const d = Number(k); if (!DAYS.includes(d)) continue; const o = dov[k] || {}; const x = {};
    if (o.periodCount !== undefined && o.periodCount !== null && o.periodCount !== '') { if (!int(Number(o.periodCount), 1, MAX_PERIODS)) return { error: 'A day can have 1 to ' + MAX_PERIODS + ' periods.' }; x.periodCount = Number(o.periodCount); }
    if (o.duration !== undefined && o.duration !== null && o.duration !== '') { if (!int(Number(o.duration), MIN_MIN, MAX_MIN)) return { error: 'A period must be ' + MIN_MIN + ' to ' + MAX_MIN + ' minutes.' }; x.duration = Number(o.duration); }
    if (o.start) { if (!TIME.test(o.start)) return { error: 'Enter the start time as HH:MM.' }; x.start = o.start; }
    if (Object.keys(x).length) c.dayOverrides[d] = x; }
  // ATS012: holidays of this place (a school also has its own calendar, read separately). No lessons happen on them; the weekly plan is not changed.
  c.holidays = []; for (const x of (Array.isArray(v.holidays) ? v.holidays : []).slice(0, 120)) { const date = String((x && x.date) || ''); if (!DATE.test(date)) return { error: 'Give each holiday a date.' }; if (c.holidays.some((y) => y.date === date)) continue; c.holidays.push({ date, label: str(x.label, 40) || 'Holiday' }); }
  c.holidays.sort((a, b) => (a.date < b.date ? -1 : 1));
  c.effectiveFrom = v.effectiveFrom ? String(v.effectiveFrom) : ''; if (c.effectiveFrom && !DATE.test(c.effectiveFrom)) return { error: 'Enter the effective date as a date.' }; // ATS012
  // ATS005: every class, on every working day, must fit inside its shift.
  const groups = groupIds ? [...groupIds] : ['_'];
  for (const g of [...new Set([...groups, ...Object.keys(c.groupOverrides)])]) for (const d of c.workingDays) { const r = buildSlots(c, g, d); if (r.error) return { error: (names && names.get(g) ? names.get(g) + ': ' : '') + r.error }; }
  return { clean: c };
}
// ATS005-ATS011, ATS014: the real times of one class on one day. Periods are P1..Pn (stable ids); breaks are B1.. (non-teaching).
function buildSlots(c, groupId, day) {
  const go = (c.groupOverrides && c.groupOverrides[groupId]) || {}; const dov = (c.dayOverrides && c.dayOverrides[day]) || {};
  const shift = c.shifts.find((s) => s.id === (go.shift || c.defaultShift)) || c.shifts[0];
  const count = go.periodCount || dov.periodCount || c.periodCount; let t = toMin(go.start || dov.start || shift.start); const out = [];
  const blocksAt = (n) => c.blocks.filter((b) => b.after === n);
  for (const b of blocksAt(0)) { out.push({ slotId: b.id, kind: b.kind, label: b.label, start: toTime(t), end: toTime(t + b.minutes), minutes: b.minutes }); t += b.minutes; }
  for (let i = 1; i <= count; i++) {
    const len = dov.duration || (c.durations && c.durations[i - 1]) || c.duration;
    out.push({ slotId: 'P' + i, kind: 'period', label: 'P' + i, start: toTime(t), end: toTime(t + len), minutes: len }); t += len;
    if (i < count) for (const b of blocksAt(i)) { out.push({ slotId: b.id, kind: b.kind, label: b.label, start: toTime(t), end: toTime(t + b.minutes), minutes: b.minutes }); t += b.minutes; }
  }
  if (t > toMin(shift.end)) return { error: 'The periods on ' + DAY_NAME[day] + ' end at ' + toTime(t) + ', after the ' + shift.name + ' shift ends (' + shift.end + '). Use fewer or shorter periods, or a longer shift.', slots: out };
  if (t > 24 * 60) return { error: 'The day runs past midnight.', slots: out };
  return { slots: out, shift: shift.id, endsAt: toTime(t), teachingMinutes: out.filter((s) => s.kind === 'period').reduce((a, s) => a + s.minutes, 0) };
}

// ATS001: the setup belongs to the current academic year: its start date must fall inside the year.
function yearCheck(c, year) {
  if (!year || !year.startDate || !year.endDate || !c.effectiveFrom) return '';
  if (c.effectiveFrom < year.startDate || c.effectiveFrom > year.endDate) return 'The start date must be inside the academic year ' + year.name + ' (' + year.startDate + ' to ' + year.endDate + ').';
  return '';
}
// ATS012: holidays from the place's calendar and its own list, from a date onwards, with the weekday and whether it is a working day.
function upcomingHolidays(c, calendar, from, days = 120) {
  const end = new Date(Date.parse(from + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10); const seen = new Map();
  for (const h of [...(calendar || []), ...((c && c.holidays) || []).map((x) => ({ ...x, own: true }))]) { if (!h || !DATE.test(h.date) || h.date < from || h.date > end) continue; if (!seen.has(h.date)) seen.set(h.date, h); }
  return [...seen.values()].sort((a, b) => (a.date < b.date ? -1 : 1)).map((h) => { const wd = ((new Date(h.date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1; return { date: h.date, label: h.label || 'Holiday', own: !!h.own, day: wd, dayName: DAY_NAME[wd], working: !!(c && c.workingDays.includes(wd)) }; });
}

// ---------- Eligibility (Phase 03) ----------
// rec: { subjects: [subject ids], primary: [subject ids], levels: [class names or group ids, empty = all] }
function eligible(elig, teacherId, subjectId, group) {
  const rec = elig && elig.teachers ? elig.teachers[teacherId] : null;
  const exc = (elig && elig.exceptions || []).find((x) => x.teacherId === teacherId && x.subjectId === subjectId && (!x.groupId || x.groupId === group.id));
  if (exc) return { ok: true, why: 'exception', note: 'Owner exception: ' + exc.reason };
  if (!rec || !Array.isArray(rec.subjects) || !rec.subjects.length) return { ok: true, why: 'unset', note: 'Subjects for this teacher are not set yet.' };
  if (!rec.subjects.includes(subjectId)) return { ok: false, why: 'subject', note: 'Not set to teach this subject.' };
  if (Array.isArray(rec.levels) && rec.levels.length && !rec.levels.includes(group.className) && !rec.levels.includes(group.id)) return { ok: false, why: 'level', note: 'Not set to teach ' + (group.className || 'this class') + '.' };
  return { ok: true, why: rec.primary && rec.primary.includes(subjectId) ? 'primary' : 'additional', note: '' };
}

// ---------- Draft validation (Phase 02, ATS023, ATS024) ----------
// Returns { errors: [...hard], warnings: [...], unfilled: [...], summary }. Overlaps use real time: [start, end) intersect when a.start < b.end and b.start < a.end.
function validateDraft({ config, cells, groups, teachers, subjects, elig, work, busy, today }) {
  const errors = []; const warnings = []; const unfilled = []; const byTeacher = new Map(); let filled = 0; let total = 0;
  const gmap = new Map(groups.map((g) => [g.id, g])); const tmap = new Map(teachers.map((t) => [t.id, t])); const smap = new Map(subjects.map((s) => [s.id, s]));
  for (const g of groups) for (const d of config.workingDays) {
    const r = buildSlots(config, g.id, d); if (r.error) { errors.push({ group: g.id, day: d, text: g.name + ': ' + r.error }); continue; }
    for (const s of r.slots.filter((x) => x.kind === 'period')) {
      total += 1; const cell = (((cells || {})[g.id] || {})[d] || {})[s.slotId];
      if (!cell || !cell.subjectId || !cell.teacherId) { unfilled.push({ group: g.id, groupName: g.name, day: d, slotId: s.slotId, time: s.start + '-' + s.end, missing: !cell || !cell.subjectId ? 'subject' : 'teacher' }); if (!cell) continue; }
      if (cell.subjectId && !smap.has(cell.subjectId)) errors.push({ group: g.id, day: d, slotId: s.slotId, text: g.name + ' ' + DAY_NAME[d] + ' ' + s.slotId + ': the subject is no longer offered.' });
      if (cell.subjectId && Array.isArray(g.subjectIds) && g.subjectIds.length && !g.subjectIds.includes(cell.subjectId)) warnings.push({ group: g.id, day: d, slotId: s.slotId, text: g.name + ' ' + DAY_NAME[d] + ' ' + s.slotId + ': ' + ((smap.get(cell.subjectId) || {}).name || 'this subject') + ' is not in this class\'s subjects.' });
      if (!cell.teacherId) continue; const t = tmap.get(cell.teacherId);
      if (!t) { errors.push({ group: g.id, day: d, slotId: s.slotId, text: g.name + ' ' + DAY_NAME[d] + ' ' + s.slotId + ': this teacher is no longer active here.' }); continue; }
      if (cell.subjectId) { const e = eligible(elig, t.id, cell.subjectId, g); if (!e.ok) errors.push({ group: g.id, day: d, slotId: s.slotId, text: g.name + ' ' + DAY_NAME[d] + ' ' + s.slotId + ': ' + t.name + ' (' + t.ref + ') — ' + e.note }); else if (e.why === 'unset') warnings.push({ group: g.id, day: d, slotId: s.slotId, text: t.name + ' (' + t.ref + '): ' + e.note }); }
      filled += cell.subjectId ? 1 : 0;
      const k = t.id + '|' + d; if (!byTeacher.has(k)) byTeacher.set(k, []); byTeacher.get(k).push({ group: g, slotId: s.slotId, a: toMin(s.start), b: toMin(s.end), time: s.start + '-' + s.end });
    }
  }
  // ATS019: one teacher may take many periods, but never two that overlap in real time (even with different period numbers or classes).
  for (const [k, list] of byTeacher) { const [tid, d] = k.split('|'); const t = tmap.get(tid); list.sort((x, y) => x.a - y.a);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].a < list[i].b; j++) if (list[i].a < list[j].b && list[j].a < list[i].b)
      errors.push({ group: list[j].group.id, day: Number(d), slotId: list[j].slotId, text: t.name + ' (' + t.ref + ') is in ' + list[i].group.name + ' ' + list[i].time + ' and ' + list[j].group.name + ' ' + list[j].time + ' on ' + DAY_NAME[d] + ' at the same time.' }); }
  // Mark 02 (ATS056-ATS067): availability, duties, workload limits, rooms, removed periods, leave and busy time at another place.
  const x2 = E2().extraChecks({ config, cells, groups, teachers, work, busy, today: today || new Date().toISOString().slice(0, 10), DAY: DAY_NAME }); errors.push(...x2.errors); warnings.push(...x2.warnings);
  for (const e of errors) if (!e.type) e.type = /same time/.test(e.text) ? 'teacher' : /Not set to teach|exception/.test(e.text) ? 'eligibility' : /no longer active|no longer offered/.test(e.text) ? 'inactive' : 'setup';
  const dedupe = (a) => { const seen = new Set(); return a.filter((x) => { if (seen.has(x.text)) return false; seen.add(x.text); return true; }); };
  return { errors: dedupe(errors), warnings: dedupe(warnings).slice(0, 100), unfilled, utilisation: x2.utilisation, summary: { total, filled, unfilled: unfilled.length, percent: total ? Math.round((filled * 1000) / total) / 10 : 0 } };
}
// Cleans the cells of one class (all days) sent by the browser: only known days, slots P1..P12, ids and short names.
function cleanGroupCells(v) {
  const out = {}; if (!v || typeof v !== 'object') return out;
  for (const k of Object.keys(v)) { const d = Number(k); if (!DAYS.includes(d)) continue; const day = v[k] || {}; const o = {};
    for (const sid of Object.keys(day)) { if (!/^P([1-9]|1[0-2])$/.test(sid)) continue; const c = day[sid] || {}; const subjectId = ID.test(String(c.subjectId || '')) ? String(c.subjectId) : ''; const teacherId = ID.test(String(c.teacherId || '')) ? String(c.teacherId) : '';
      if (!subjectId && !teacherId) continue; const room = String(c.room || '').trim().slice(0, 20); o[sid] = { subjectId, teacherId, locked: c.locked === true, ...(room ? { room } : {}) }; }
    if (Object.keys(o).length) out[d] = o; }
  return out;
}

// ---------- The API ----------
// scopeOf(request) → { kind: 'school'|'coaching'|'tuition', root (doc ref), uid, canEdit, name } after checking the member.
// sourceOf(scope) → { year, groups: [{id, name, className, section, subjectIds}], teachers: [{id, name, ref, auid, qualification, active}], subjects: [{id, name}] }
function makeScheduleApi({ db, HttpsError, scopeOf, sourceOf, clock = () => Date.now(), newId }) {
  const bad = (m) => new HttpsError('invalid-argument', m);
  const one = async (ref) => { const s = await ref.get(); return s.exists ? s.data() : null; };
  const audit = (sc, action, extra) => sc.root.collection(sc.kind === 'school' ? 'auditLog' : 'audit').add({ action: 'schedule-' + action, by: sc.uid, at: clock(), ...(extra || {}) }).catch(() => null);
  const ids = (src) => new Set(src.groups.map((g) => g.id));

  async function load(sc) {
    const [cfg, draft, elig, wk, dm, vers, src] = await Promise.all([one(sc.root.collection('schedConfig').doc('main')), one(sc.root.collection('schedDraft').doc('main')), one(sc.root.collection('schedEligibility').doc('main')),
      one(sc.root.collection('schedWorkload').doc('main')), one(sc.root.collection('schedDemand').doc('main')),
      sc.root.collection('schedVersions').orderBy('version', 'desc').limit(10).get().then((q) => q.docs.map((d) => ({ version: d.data().version, publishedAt: d.data().publishedAt, by: d.data().by, effectiveFrom: d.data().effectiveFrom || '', summary: d.data().summary || null }))).catch(() => []), sourceOf(sc)]);
    const work = mergeLeave((wk && wk.teachers) || {}, src.leave); // approved leave from the place's own leave records joins the leave typed here
    return { cfg, draft, elig, vers, src, work, workRev: wk ? wk.rev || 0 : 0, demand: (dm && dm.items) || [], demandRev: dm ? dm.rev || 0 : 0 };
  }
  const mergeLeave = (work, leave) => { const out = JSON.parse(JSON.stringify(work)); for (const [tid, list] of Object.entries(leave || {})) { out[tid] = out[tid] || { workDays: [], windows: [], preferred: [], duties: [], leave: [] }; out[tid].leave = [...(out[tid].leave || []), ...list.map((l) => ({ ...l, fromRecords: true }))]; } return out; };
  const todayIST = () => new Date(clock() + 5.5 * 3600000).toISOString().slice(0, 10);
  const checkAll = (L, cells, groups) => validateDraft({ config: L.cfg ? L.cfg.config : DEFAULT_CONFIG(L.kind), cells, groups: groups || L.src.groups, teachers: L.src.teachers, subjects: L.src.subjects, elig: L.elig, work: L.work, busy: L.src.busy, today: todayIST() });
  async function get(sc) {
    const L = await load(sc); L.kind = sc.kind; const { cfg, draft, elig, vers, src } = L; const config = cfg ? cfg.config : DEFAULT_CONFIG(sc.kind);
    const util = E2().utilisation(src.teachers, L.work, E2().intervals(config, draft ? draft.cells : {}, src.groups).byTeacher);
    const grid = {}; for (const g of src.groups) { grid[g.id] = {}; for (const d of config.workingDays) { const r = buildSlots(config, g.id, d); grid[g.id][d] = { slots: r.slots || [], error: r.error || '' }; } }
    const hist = await sc.root.collection('schedEligHistory').orderBy('at', 'desc').limit(30).get().then((q) => q.docs.map((d) => d.data())).catch(() => []);
    const today = new Date(clock() + 5.5 * 3600000).toISOString().slice(0, 10); const from = config.effectiveFrom && config.effectiveFrom > today ? config.effectiveFrom : today;
    return { kind: sc.kind, canEdit: sc.canEdit, year: src.year, tz: TZ, today, holidays: upcomingHolidays(config, src.holidays, from), calendarHolidays: (src.holidays || []).length, configured: !!cfg, config, configRev: cfg ? cfg.rev : 0, grid, groups: src.groups, teachers: src.teachers, subjects: src.subjects,
      draft: draft ? draft.cells || {} : {}, draftRev: draft ? draft.rev : 0, draftAt: draft ? draft.updatedAt : 0, eligibility: elig || { teachers: {}, exceptions: [] }, eligHistory: hist,
      versions: vers, activeVersion: cfg ? cfg.activeVersion || 0 : 0, days: DAY_NAME, workload: L.work, workRev: L.workRev, demand: L.demand, demandRev: L.demandRev, utilisation: util, busy: src.busy || {} };
  }
  const needEdit = (sc) => { if (!sc.canEdit) throw new HttpsError('permission-denied', 'Only the owner (or the principal in a school) can change the timetable.'); };

  // ATS001-ATS012: save the period setup. Shows which draft lessons a change would remove before it is saved (preview = true).
  async function configSave(sc, d) {
    needEdit(sc); const src = await sourceOf(sc); const r = checkConfig(d.config, ids(src), new Map(src.groups.map((g) => [g.id, g.name]))); if (r.error) throw bad(r.error);
    const ye = yearCheck(r.clean, src.year); if (ye) throw bad(ye);
    const draft = await one(sc.root.collection('schedDraft').doc('main')); const cells = (draft && draft.cells) || {}; const affected = [];
    for (const g of src.groups) for (const k of Object.keys(cells[g.id] || {})) { const day = Number(k); const slots = r.clean.workingDays.includes(day) ? (buildSlots(r.clean, g.id, day).slots || []).filter((s) => s.kind === 'period').map((s) => s.slotId) : [];
      for (const sid of Object.keys(cells[g.id][k] || {})) if (!slots.includes(sid)) affected.push({ group: g.name, day: DAY_NAME[day], slotId: sid }); }
    if (d.preview === true) { const today = new Date(clock() + 5.5 * 3600000).toISOString().slice(0, 10); return { preview: true, affected, holidays: upcomingHolidays(r.clean, src.holidays, r.clean.effectiveFrom && r.clean.effectiveFrom > today ? r.clean.effectiveFrom : today, 60).filter((h) => h.working) }; }
    const ref = sc.root.collection('schedConfig').doc('main');
    const out = await db.runTransaction(async (tx) => { const s = await tx.get(ref); const cur = s.exists ? s.data() : null; const rev = cur ? cur.rev : 0;
      if (Number(d.baseRev || 0) !== rev) throw new HttpsError('aborted', 'Someone else changed the period setup. Reload and try again.');
      tx.set(ref, { config: r.clean, rev: rev + 1, updatedAt: clock(), by: sc.uid, activeVersion: cur ? cur.activeVersion || 0 : 0 });
      tx.set(sc.root.collection('schedConfigHistory').doc(), { config: r.clean, rev: rev + 1, at: clock(), by: sc.uid }); return { rev: rev + 1 }; });
    await audit(sc, 'config-saved', { rev: out.rev, affected: affected.length }); return { saved: true, rev: out.rev, affected };
  }
  // ATS020, ATS021, ATS023: save the draft of one class (all its days) after checking scope, ids and the revision.
  async function draftSave(sc, d) {
    needEdit(sc); const src = await sourceOf(sc); const gid = String(d.groupId || ''); if (!src.groups.some((g) => g.id === gid)) throw bad('Choose one of your classes or batches.');
    const cells = cleanGroupCells(d.cells); const tids = new Set(src.teachers.map((t) => t.id)); const sids = new Set(src.subjects.map((s) => s.id));
    for (const day of Object.values(cells)) for (const c of Object.values(day)) { if (c.teacherId && !tids.has(c.teacherId)) throw bad('A chosen teacher is not active here.'); if (c.subjectId && !sids.has(c.subjectId)) throw bad('A chosen subject is not offered here.'); }
    const ref = sc.root.collection('schedDraft').doc('main');
    const out = await db.runTransaction(async (tx) => { const s = await tx.get(ref); const cur = s.exists ? s.data() : { cells: {}, rev: 0 };
      if (Number(d.baseRev || 0) !== (cur.rev || 0)) throw new HttpsError('aborted', 'The draft was changed by someone else. Reload, then make your change again.');
      const all = { ...(cur.cells || {}) }; if (Object.keys(cells).length) all[gid] = cells; else delete all[gid];
      tx.set(ref, { cells: all, rev: (cur.rev || 0) + 1, updatedAt: clock(), by: sc.uid }); return { rev: (cur.rev || 0) + 1, cells: all }; });
    const L = await load(sc); L.kind = sc.kind; const v = checkAll(L, out.cells, src.groups.filter((g) => g.id === gid)); const all = checkAll(L, out.cells);
    return { saved: true, rev: out.rev, check: { errors: all.errors.filter((e) => e.group === gid || e.type === 'teacher' || e.type === 'elsewhere' || e.type === 'workload' || e.type === 'room'), warnings: v.warnings, summary: v.summary } };
  }
  async function validate(sc) { const L = await load(sc); L.kind = sc.kind; return { ...checkAll(L, L.draft ? L.draft.cells : {}), draftRev: L.draft ? L.draft.rev : 0 }; }
  // ATS024: publish a checked version. Hard problems stop it; empty periods are listed and need allowUnfilled.
  async function publish(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const { cfg, draft, src } = L; if (!cfg) throw bad('Save the period setup first.');
    const v = checkAll(L, draft ? draft.cells : {});
    if (v.errors.length) throw new HttpsError('failed-precondition', 'Fix ' + v.errors.length + ' problem' + (v.errors.length === 1 ? '' : 's') + ' before publishing.', { errors: v.errors.slice(0, 20) });
    if (v.unfilled.length && d.allowUnfilled !== true) throw new HttpsError('failed-precondition', v.unfilled.length + ' periods are still empty. Fill them, or publish anyway.', { unfilled: v.unfilled.length });
    if (Number(d.draftRev || 0) !== (draft ? draft.rev : 0)) throw new HttpsError('aborted', 'The draft changed while you were checking it. Validate again.');
    const cfgRef = sc.root.collection('schedConfig').doc('main');
    const out = await db.runTransaction(async (tx) => { const c = await tx.get(cfgRef); const dr = await tx.get(sc.root.collection('schedDraft').doc('main'));
      if ((dr.exists ? dr.data().rev : 0) !== Number(d.draftRev || 0)) throw new HttpsError('aborted', 'The draft changed while you were checking it. Validate again.');
      const version = (c.data().activeVersion || 0) + 1; const tnames = Object.fromEntries(src.teachers.map((t) => [t.id, t.name])); const snames = Object.fromEntries(src.subjects.map((s) => [s.id, s.name]));
      tx.create(sc.root.collection('schedVersions').doc('v' + String(version).padStart(4, '0')), { version, cells: dr.exists ? dr.data().cells : {}, config: c.data().config, configRev: c.data().rev, draftRev: Number(d.draftRev || 0), teacherNames: tnames, subjectNames: snames,
        publishedAt: clock(), by: sc.uid, effectiveFrom: c.data().config.effectiveFrom || '', tz: TZ, summary: v.summary });
      tx.update(cfgRef, { activeVersion: version, publishedAt: clock() }); return { version }; });
    await audit(sc, 'published', { version: out.version, unfilled: v.unfilled.length }); return { published: true, version: out.version, summary: v.summary };
  }
  // ATS025-ATS032: which subjects and classes a teacher may teach; primary and additional; owner exceptions with a reason; history kept.
  async function eligibilitySave(sc, d) {
    needEdit(sc); const src = await sourceOf(sc); const t = src.teachers.find((x) => x.id === String(d.teacherId || '')); if (!t) throw bad('Choose one of your active teachers.');
    const sids = new Set(src.subjects.map((s) => s.id)); const subjects = [...new Set((Array.isArray(d.subjects) ? d.subjects : []).map(String))].filter((x) => sids.has(x)).slice(0, 30);
    const primary = [...new Set((Array.isArray(d.primary) ? d.primary : []).map(String))].filter((x) => subjects.includes(x)).slice(0, 10);
    const known = new Set([...src.groups.map((g) => g.className), ...src.groups.map((g) => g.id)]); const levels = [...new Set((Array.isArray(d.levels) ? d.levels : []).map(String))].filter((x) => known.has(x)).slice(0, 60);
    const ref = sc.root.collection('schedEligibility').doc('main'); let before = null;
    await db.runTransaction(async (tx) => { const s = await tx.get(ref); const cur = s.exists ? s.data() : { teachers: {}, exceptions: [] }; before = cur.teachers[t.id] || null;
      const teachers = { ...cur.teachers, [t.id]: { subjects, primary, levels, updatedAt: clock(), by: sc.uid } }; tx.set(ref, { ...cur, teachers, rev: (cur.rev || 0) + 1 });
      tx.set(sc.root.collection('schedEligHistory').doc(), { teacherId: t.id, teacherName: t.name, before, after: { subjects, primary, levels }, at: clock(), by: sc.uid, kind: 'set' }); });
    const v = await validate(sc); await audit(sc, 'eligibility-saved', { teacherId: t.id });
    return { saved: true, affected: v.errors.filter((e) => e.text.includes('(' + t.ref + ')')).map((e) => e.text) }; // ATS032: lessons this change now affects
  }
  async function exceptionAdd(sc, d) {
    needEdit(sc); const src = await sourceOf(sc); const t = src.teachers.find((x) => x.id === String(d.teacherId || '')); if (!t) throw bad('Choose one of your active teachers.');
    const subjectId = String(d.subjectId || ''); if (!src.subjects.some((s) => s.id === subjectId)) throw bad('Choose a subject.');
    const groupId = String(d.groupId || ''); if (groupId && !src.groups.some((g) => g.id === groupId)) throw bad('Choose a class or leave it for every class.');
    const reason = str(d.reason, 200); if (reason.length < 5) throw bad('Write the reason for the exception (at least 5 characters).');
    const ref = sc.root.collection('schedEligibility').doc('main'); const id = (newId ? newId('EX') : 'x' + clock().toString(36));
    await db.runTransaction(async (tx) => { const s = await tx.get(ref); const cur = s.exists ? s.data() : { teachers: {}, exceptions: [] };
      const exceptions = [...(cur.exceptions || []).filter((x) => !(x.teacherId === t.id && x.subjectId === subjectId && (x.groupId || '') === groupId)), { id, teacherId: t.id, subjectId, groupId, reason, by: sc.uid, at: clock() }].slice(-200);
      tx.set(ref, { ...cur, exceptions, rev: (cur.rev || 0) + 1 }); tx.set(sc.root.collection('schedEligHistory').doc(), { teacherId: t.id, teacherName: t.name, kind: 'exception-added', subjectId, groupId, reason, at: clock(), by: sc.uid }); });
    await audit(sc, 'eligibility-exception', { teacherId: t.id, subjectId, groupId }); return { saved: true, id };
  }
  async function exceptionRemove(sc, d) {
    needEdit(sc); const ref = sc.root.collection('schedEligibility').doc('main'); const id = String(d.id || '');
    await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists) return; const cur = s.data(); const x = (cur.exceptions || []).find((e) => e.id === id); if (!x) return;
      tx.set(ref, { ...cur, exceptions: cur.exceptions.filter((e) => e.id !== id), rev: (cur.rev || 0) + 1 }); tx.set(sc.root.collection('schedEligHistory').doc(), { teacherId: x.teacherId, kind: 'exception-removed', subjectId: x.subjectId, groupId: x.groupId || '', at: clock(), by: sc.uid }); });
    await audit(sc, 'eligibility-exception-removed', { id }); return { removed: true };
  }
  // ---------- Mark 02 ----------
  // ATS048-ATS058: one teacher's limits, working days, availability windows, preferred times, duties and leave.
  async function workloadSave(sc, d) {
    needEdit(sc); const src = await sourceOf(sc); const t = src.teachers.find((x) => x.id === String(d.teacherId || '')); if (!t) throw bad('Choose one of your active teachers.');
    const r = E2().cleanWorkload(d.values); if (r.error) throw bad(r.error); const ref = sc.root.collection('schedWorkload').doc('main');
    await db.runTransaction(async (tx) => { const s0 = await tx.get(ref); const cur = s0.exists ? s0.data() : { teachers: {}, rev: 0 };
      if (d.baseRev !== undefined && Number(d.baseRev) !== (cur.rev || 0)) throw new HttpsError('aborted', 'Someone else changed the teacher limits. Reload and try again.');
      tx.set(ref, { teachers: { ...cur.teachers, [t.id]: { ...r.clean, updatedAt: clock(), by: sc.uid } }, rev: (cur.rev || 0) + 1 }); });
    const v = await validate(sc); await audit(sc, 'workload-saved', { teacherId: t.id });
    return { saved: true, problems: v.errors.filter((e) => e.teacherId === t.id || e.text.includes('(' + t.ref + ')')).map((e) => e.text).slice(0, 10) };
  }
  // ATS034, ATS035, ATS037: the weekly demand (teacher, subject, class, periods per week, priority).
  async function demandSave(sc, d) {
    needEdit(sc); const src = await sourceOf(sc); const known = { t: new Set(src.teachers.map((x) => x.id)), s: new Set(src.subjects.map((x) => x.id)), g: new Set(src.groups.map((x) => x.id)) };
    const r = E2().cleanDemand(d.items, known); if (r.error) throw bad(r.error); const ref = sc.root.collection('schedDemand').doc('main');
    const out = await db.runTransaction(async (tx) => { const s0 = await tx.get(ref); const cur = s0.exists ? s0.data() : { items: [], rev: 0 };
      if (Number(d.baseRev || 0) !== (cur.rev || 0)) throw new HttpsError('aborted', 'Someone else changed the weekly needs. Reload and try again.');
      const keep = d.teacherId ? (cur.items || []).filter((x) => x.teacherId !== String(d.teacherId)) : []; // saving for one teacher replaces only that teacher's rows
      tx.set(ref, { items: [...keep, ...r.value].slice(0, 300), rev: (cur.rev || 0) + 1, updatedAt: clock(), by: sc.uid }); return (cur.rev || 0) + 1; });
    await audit(sc, 'demand-saved', { rows: r.value.length }); return { saved: true, rev: out };
  }
  // ATS038-ATS044, ATS047: suggestions for the empty periods only (locked and filled periods stay). Nothing is written here.
  async function generate(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; if (!L.cfg) throw bad('Save the period setup first.');
    const weights = {}; for (const k of ['spread', 'balance', 'preferred', 'compact']) { const v = Number((d.weights || {})[k]); if (Number.isInteger(v) && v >= 0 && v <= 5) weights[k] = v; }
    const scope = { teacherIds: Array.isArray(d.teacherIds) ? d.teacherIds.map(String).slice(0, 100) : [], groupIds: Array.isArray(d.groupIds) ? d.groupIds.map(String).slice(0, 200) : [] };
    const started = clock(); const r = E2().generate({ config: L.cfg.config, cells: L.draft ? L.draft.cells : {}, groups: L.src.groups, teachers: L.src.teachers, subjects: L.src.subjects, elig: L.elig, work: L.work, busy: L.src.busy, demand: L.demand, scope, weights });
    return { ...r, draftRev: L.draft ? L.draft.rev : 0, configRev: L.cfg.rev, ms: clock() - started, weights: { spread: 3, balance: 2, preferred: 2, compact: 1, ...weights } };
  }
  // ATS045, ATS046: apply the suggestions the owner kept, to the same draft the planner uses. Each one is checked again; a stale result is refused.
  async function apply(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const items = (Array.isArray(d.items) ? d.items : []).slice(0, 500); if (!items.length) throw bad('Choose at least one suggestion.');
    const gids = new Set(L.src.groups.map((g) => g.id)); const tids = new Set(L.src.teachers.map((t) => t.id)); const sids = new Set(L.src.subjects.map((x) => x.id));
    const ref = sc.root.collection('schedDraft').doc('main');
    const out = await db.runTransaction(async (tx) => { const s0 = await tx.get(ref); const cur = s0.exists ? s0.data() : { cells: {}, rev: 0 };
      if (Number(d.draftRev || 0) !== (cur.rev || 0)) throw new HttpsError('aborted', 'The draft changed after these suggestions were made. Generate again.');
      const cells = JSON.parse(JSON.stringify(cur.cells || {})); let n = 0;
      for (const x of items) { const g = String(x.groupId || ''); const day = Number(x.day); const sid = String(x.slotId || ''); if (!gids.has(g) || !tids.has(String(x.teacherId)) || !sids.has(String(x.subjectId)) || !/^P([1-9]|1[0-2])$/.test(sid)) throw bad('A suggestion no longer matches your classes, teachers or subjects.');
        const c = ((cells[g] || {})[day] || {})[sid]; if (c && (c.subjectId || c.teacherId)) throw new HttpsError('aborted', 'A period in these suggestions is no longer empty. Generate again.');
        cells[g] = cells[g] || {}; cells[g][day] = cells[g][day] || {}; cells[g][day][sid] = { subjectId: String(x.subjectId), teacherId: String(x.teacherId), locked: false, by: 'smart' }; n++; }
      const before = new Set(checkAll(L, cur.cells || {}).errors.map((e) => e.text)); const fresh = checkAll(L, cells).errors.filter((e) => !before.has(e.text)); // only problems these suggestions would add
      if (fresh.length) throw new HttpsError('failed-precondition', 'These suggestions now clash with the draft: ' + fresh[0].text, { errors: fresh.slice(0, 10) });
      tx.set(ref, { cells, rev: (cur.rev || 0) + 1, updatedAt: clock(), by: sc.uid }); return { rev: (cur.rev || 0) + 1, n }; });
    await audit(sc, 'smart-applied', { count: out.n }); return { applied: out.n, rev: out.rev };
  }
  const ACTIONS = { get, configSave, draftSave, validate, publish, eligibilitySave, exceptionAdd, exceptionRemove, workloadSave, demandSave, generate, apply };
  async function handle(request) { const d = request.data || {}; const fn = ACTIONS[d.action]; if (!fn) throw bad('Unknown action.'); const sc = await scopeOf(request); return fn(sc, d); }
  return { handle, ...ACTIONS };
}
module.exports = { DAYS, DAY_NAME, DEFAULT_CONFIG, yearCheck, upcomingHolidays, checkConfig, buildSlots, eligible, validateDraft, cleanGroupCells, toMin, toTime, makeScheduleApi };
