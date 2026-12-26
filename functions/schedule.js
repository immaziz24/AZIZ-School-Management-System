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
const E3 = () => require('./schedule-engine3');
const E4 = () => require('./schedule-engine4');
const E5 = () => require('./schedule-engine5'); // Mark 05: reports, history and audit, reliability // Mark 04: substitutes, teacher and family timetables, automation // Mark 03: dated plans, overrides, copying, calendar, scenarios
const DAY_NAME = { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday', 11: 'Monday (week B)', 12: 'Tuesday (week B)', 13: 'Wednesday (week B)', 14: 'Thursday (week B)', 15: 'Friday (week B)', 16: 'Saturday (week B)', 17: 'Sunday (week B)' };
// Mark 03 ATS075: with A/B weeks on, week B days are keys 11-17 (Monday B = 11). Week A keeps 1-7, so nothing saved earlier changes.
const dayKeys = (c) => (c.abWeeks && c.abWeeks.enabled ? [...c.workingDays, ...c.workingDays.map((d) => d + 10)] : [...c.workingDays]);
const baseDay = (k) => (k > 10 ? k - 10 : k);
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
  groupOverrides: {}, dayOverrides: {}, holidays: [], effectiveFrom: '', abWeeks: { enabled: false, weekAStart: '' }, rooms: [], subjectRooms: {}, capacityHard: false, travelBuffer: 0, assistantCounts: true,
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
  // Mark 03: A/B weeks (ATS075), rooms and labs with capacity (ATS085-ATS087), travel buffer (ATS097), how assistant teachers count (ATS096)
  const ab = v.abWeeks || {}; c.abWeeks = { enabled: ab.enabled === true, weekAStart: ab.weekAStart && DATE.test(ab.weekAStart) ? ab.weekAStart : '' };
  if (c.abWeeks.enabled && !c.abWeeks.weekAStart) return { error: 'Choose the Monday that starts week A.' };
  if (c.abWeeks.enabled && new Date(c.abWeeks.weekAStart + 'T00:00:00Z').getUTCDay() !== 1) return { error: 'Week A must start on a Monday.' };
  c.rooms = []; for (const r of (Array.isArray(v.rooms) ? v.rooms : []).slice(0, 80)) { const name = str(r && r.name, 30); if (!name) return { error: 'Give each room a name.' }; if (c.rooms.some((x) => x.name.toLowerCase() === name.toLowerCase())) return { error: 'Two rooms are called ' + name + '.' };
    const cap = r.capacity === '' || r.capacity == null ? null : Number(r.capacity); if (cap !== null && !int(cap, 1, 2000)) return { error: 'A room capacity must be 1 to 2000, or empty.' };
    c.rooms.push({ name, capacity: cap, kind: ['room', 'lab', 'hall', 'computer', 'other'].includes(r.kind) ? r.kind : 'room' }); }
  c.subjectRooms = {}; const sr = v.subjectRooms && typeof v.subjectRooms === 'object' ? v.subjectRooms : {}; for (const k of Object.keys(sr).slice(0, 100)) if (ID.test(k) && ['lab', 'hall', 'computer'].includes(sr[k])) c.subjectRooms[k] = sr[k];
  c.capacityHard = v.capacityHard === true; c.travelBuffer = v.travelBuffer === '' || v.travelBuffer == null ? 0 : Number(v.travelBuffer); if (!int(c.travelBuffer, 0, 60)) return { error: 'The travel time between rooms must be 0 to 60 minutes.' };
  c.assistantCounts = v.assistantCounts !== false;
  // ATS005: every class, on every working day, must fit inside its shift.
  const groups = groupIds ? [...groupIds] : ['_'];
  for (const g of [...new Set([...groups, ...Object.keys(c.groupOverrides)])]) for (const d of c.workingDays) { const r = buildSlots(c, g, d); if (r.error) return { error: (names && names.get(g) ? names.get(g) + ': ' : '') + r.error }; }
  return { clean: c };
}
// ATS005-ATS011, ATS014: the real times of one class on one day. Periods are P1..Pn (stable ids); breaks are B1.. (non-teaching).
function buildSlots(c, groupId, day) {
  const go = (c.groupOverrides && c.groupOverrides[groupId]) || {}; const dov = (c.dayOverrides && c.dayOverrides[baseDay(day)]) || {};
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
  for (const g of groups) for (const d of dayKeys(config)) {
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
      for (const [who, tt] of [['', t], ...(cell.assistantId && tmap.has(cell.assistantId) && cell.assistantId !== t.id ? [['assistant', tmap.get(cell.assistantId)]] : [])]) { // ATS096: an assistant is checked for clashes too
        const k = tt.id + '|' + d; if (!byTeacher.has(k)) byTeacher.set(k, []); byTeacher.get(k).push({ group: g, slotId: s.slotId, a: toMin(s.start), b: toMin(s.end), time: s.start + '-' + s.end, combo: cell.combo || '', who }); }
    }
  }
  // ATS019: one teacher may take many periods, but never two that overlap in real time (even with different period numbers or classes).
  for (const [k, list] of byTeacher) { const [tid, d] = k.split('|'); const t = tmap.get(tid); list.sort((x, y) => x.a - y.a);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length && list[j].a < list[i].b; j++) if (list[i].a < list[j].b && list[j].a < list[i].b && !(list[i].combo && list[i].combo === list[j].combo)) // ATS088: one combined lesson is one lesson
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
  for (const k of Object.keys(v)) { const d = Number(k); if (!DAYS.includes(d) && !DAYS.includes(d - 10)) continue; const day = v[k] || {}; const o = {};
    for (const sid of Object.keys(day)) { if (!/^P([1-9]|1[0-2])$/.test(sid)) continue; const c = day[sid] || {}; const subjectId = ID.test(String(c.subjectId || '')) ? String(c.subjectId) : ''; const teacherId = ID.test(String(c.teacherId || '')) ? String(c.teacherId) : '';
      if (!subjectId && !teacherId) continue; const room = String(c.room || '').trim().slice(0, 30);
      const assistantId = ID.test(String(c.assistantId || '')) && c.assistantId !== teacherId ? String(c.assistantId) : ''; const combo = /^[A-Za-z0-9]{4,20}$/.test(String(c.combo || '')) ? String(c.combo) : '';
      const mode = ['online', 'hybrid'].includes(c.mode) ? c.mode : ''; const link = mode && /^https:\/\/[^\s"'<>]{4,300}$/.test(String(c.link || '')) ? String(c.link) : ''; // ATS095: a private link, https only, never shown publicly
      o[sid] = { subjectId, teacherId, locked: c.locked === true, ...(room ? { room } : {}), ...(assistantId ? { assistantId } : {}), ...(combo ? { combo } : {}), ...(mode ? { mode } : {}), ...(link ? { link } : {}) }; }
    if (Object.keys(o).length) out[d] = o; }
  return out;
}

// ---------- The API ----------
// scopeOf(request) → { kind: 'school'|'coaching'|'tuition', root (doc ref), uid, canEdit, name } after checking the member.
// sourceOf(scope) → { year, groups: [{id, name, className, section, subjectIds}], teachers: [{id, name, ref, auid, qualification, active}], subjects: [{id, name}] }
function makeScheduleApi({ db, HttpsError, scopeOf, sourceOf, clock = () => Date.now(), newId, deliver = null }) {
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
    const grid = {}; for (const g of src.groups) { grid[g.id] = {}; for (const d of dayKeys(config)) { const r = buildSlots(config, g.id, d); grid[g.id][d] = { slots: r.slots || [], error: r.error || '' }; } }
    const hist = await sc.root.collection('schedEligHistory').orderBy('at', 'desc').limit(30).get().then((q) => q.docs.map((d) => d.data())).catch(() => []);
    const today = new Date(clock() + 5.5 * 3600000).toISOString().slice(0, 10); const from = config.effectiveFrom && config.effectiveFrom > today ? config.effectiveFrom : today;
    return { kind: sc.kind, canEdit: sc.canEdit, year: src.year, tz: TZ, today, holidays: upcomingHolidays(config, src.holidays, from), calendarHolidays: (src.holidays || []).length, configured: !!cfg, config, configRev: cfg ? cfg.rev : 0, grid, groups: src.groups, teachers: src.teachers, subjects: src.subjects,
      draft: draft ? draft.cells || {} : {}, draftRev: draft ? draft.rev : 0, draftAt: draft ? draft.updatedAt : 0, eligibility: elig || { teachers: {}, exceptions: [] }, eligHistory: hist,
      versions: vers, activeVersion: cfg ? cfg.activeVersion || 0 : 0, days: DAY_NAME, workload: L.work, workRev: L.workRev, demand: L.demand, demandRev: L.demandRev, utilisation: util, busy: src.busy || {},
      // Mark 03
      dayKeys: dayKeys(config), week: E3().weekOf(config, today), overrides: await overridesOf(sc, E3().addDays(today, -45)), kinds: E3().KINDS, offTypes: E3().OFF_TYPES, exams: (src.exams || []).filter((e) => e.date >= E3().addDays(today, -45)).slice(0, 200),
      scenarios: await sc.root.collection('schedScenarios').orderBy('at', 'desc').limit(20).get().then((q) => q.docs.map((x) => ({ id: x.id, name: x.data().name, at: x.data().at, fromRev: x.data().fromRev }))).catch(() => []), placeName: src.placeName || '' };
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
    await audit(sc, 'config-saved', { rev: out.rev, affected: affected.length }); await db.collection('schedPlaces').doc(placeKey(sc)).set({ path: sc.root.path, kind: sc.kind, at: clock() }).catch(() => null); // Mark 04: the nightly cover check
    return { saved: true, rev: out.rev, affected };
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
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const { cfg, draft, src } = L; if (!cfg) throw bad('Save the period setup first.'); const prevCells = ((await versionsFull(sc))[0] || {}).cells || {};
    const v = checkAll(L, draft ? draft.cells : {});
    if (v.errors.length) throw new HttpsError('failed-precondition', 'Fix ' + v.errors.length + ' problem' + (v.errors.length === 1 ? '' : 's') + ' before publishing.', { errors: v.errors.slice(0, 20) });
    if (v.unfilled.length && d.allowUnfilled !== true) throw new HttpsError('failed-precondition', v.unfilled.length + ' periods are still empty. Fill them, or publish anyway.', { unfilled: v.unfilled.length });
    if (Number(d.draftRev || 0) !== (draft ? draft.rev : 0)) throw new HttpsError('aborted', 'The draft changed while you were checking it. Validate again.');
    const cfgRef = sc.root.collection('schedConfig').doc('main');
    const out = await db.runTransaction(async (tx) => { const c = await tx.get(cfgRef); const dr = await tx.get(sc.root.collection('schedDraft').doc('main'));
      if ((dr.exists ? dr.data().rev : 0) !== Number(d.draftRev || 0)) throw new HttpsError('aborted', 'The draft changed while you were checking it. Validate again.');
      const version = (c.data().activeVersion || 0) + 1; const tnames = Object.fromEntries(src.teachers.map((t) => [t.id, t.name])); const snames = Object.fromEntries(src.subjects.map((s) => [s.id, s.name]));
      tx.create(sc.root.collection('schedVersions').doc('v' + String(version).padStart(4, '0')), { version, cells: dr.exists ? dr.data().cells : {}, config: c.data().config, configRev: c.data().rev, draftRev: Number(d.draftRev || 0), teacherNames: tnames, subjectNames: snames, groupNames: Object.fromEntries(src.groups.map((g) => [g.id, g.name])),
        publishedAt: clock(), by: sc.uid, effectiveFrom: c.data().config.effectiveFrom || '', tz: TZ, summary: v.summary });
      tx.update(cfgRef, { activeVersion: version, publishedAt: clock() });
      tx.create(sc.root.collection('schedEvents').doc('pub-v' + String(version).padStart(4, '0')), { kind: 'published', version, at: clock(), by: sc.uid }); return { version }; }); // ATS081: one event per version (a second write of the same id fails)
    vDrop(sc); await audit(sc, 'published', { version: out.version, from: cfg.activeVersion || 0, unfilled: v.unfilled.length, old: 'version ' + (cfg.activeVersion || 0), new: 'version ' + out.version });
    const changed = E4().changedTeachers(prevCells, (draft && draft.cells) || {}); const eff = (cfg.config && cfg.config.effectiveFrom) || todayIST(); // ATS109: only teachers whose periods changed are told
    await sc.root.collection('schedEvents').doc('pub-v' + String(out.version).padStart(4, '0')).set({ scope: sc.kind, place: placeKey(sc), effectiveFrom: eff, changedTeachers: changed.size }, { merge: true }); // ATS108: the event carries its scope
    await notify(sc, src, src.teachers.filter((t) => changed.has(t.id)).map((t) => t.uid), eff, 'Timetable version ' + out.version + ' changes your periods from ' + eff + '.');
    return { published: true, version: out.version, summary: v.summary };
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
  // ---------- Mark 03 (ATS070-ATS099) ----------
  const overridesOf = (sc, from) => Promise.all([sc.root.collection('schedOverrides').where('date', '>=', from).limit(500).get().then((q) => q.docs).catch(() => []),
    sc.root.collection('schedOverrides').where('kind', '==', 'off').limit(300).get().then((q) => q.docs).catch(() => [])]) // Batch 31: a long break or a weekly day off may start before the range
    .then(([a, b]) => { const seen = new Set(); return [...a, ...b].filter((x) => !seen.has(x.id) && seen.add(x.id)).map((x) => ({ id: x.id, ...x.data() })).filter((o) => !o.removed && (o.kind !== 'off' || (o.endDate || o.date) >= from)); });
  const vCache = new Map(); // ATS148: published versions never change, so a short cache per place saves reads; it is cleared whenever this server writes a version
  const versionsFull = async (sc) => { const k = sc.root.path; const c = vCache.get(k); if (c && clock() - c.at < 30000) return c.v; const v = await sc.root.collection('schedVersions').orderBy('version', 'desc').limit(20).get().then((q) => q.docs.map((x) => x.data())).catch(() => []); vCache.set(k, { at: clock(), v }); if (vCache.size > 200) vCache.delete(vCache.keys().next().value); return v; };
  const vDrop = (sc) => vCache.delete(sc.root.path);
  const cfgOf = (L) => (L.cfg ? L.cfg.config : DEFAULT_CONFIG(L.kind));
  // Writes a whole new draft after the revision check. Used by copy, combine, duplicate, scenarios and the year copy.
  async function writeDraft(sc, baseRev, mutate, what) {
    const ref = sc.root.collection('schedDraft').doc('main');
    const out = await db.runTransaction(async (tx) => { const s0 = await tx.get(ref); const cur = s0.exists ? s0.data() : { cells: {}, rev: 0 };
      if (Number(baseRev || 0) !== (cur.rev || 0)) throw new HttpsError('aborted', 'The draft was changed by someone else. Reload, then try again.');
      const cells = mutate(JSON.parse(JSON.stringify(cur.cells || {}))); tx.set(ref, { cells, rev: (cur.rev || 0) + 1, updatedAt: clock(), by: sc.uid }); return { rev: (cur.rev || 0) + 1, cells }; });
    await audit(sc, what, { rev: out.rev }); return out;
  }
  const dayList = (L, v) => [...new Set((Array.isArray(v) ? v : []).map(Number))].filter((d) => dayKeys(cfgOf(L)).includes(d));
  // ATS072: copy a day to other working days (and between week A and week B).
  async function copyDay(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const from = Number(d.fromDay); const to = dayList(L, d.toDays); if (!dayKeys(cfgOf(L)).includes(from)) throw bad('Choose the day to copy.'); if (!to.length) throw bad('Choose at least one day to copy to.');
    const gids = (Array.isArray(d.groupIds) ? d.groupIds : []).map(String).filter((g) => ids(L.src).has(g));
    const r = E3().copyDay(cfgOf(L), L.draft ? L.draft.cells : {}, L.src.groups, from, to, gids); const before = new Set(checkAll(L, L.draft ? L.draft.cells : {}).errors.map((e) => e.text)); const fresh = checkAll(L, r.cells).errors.filter((e) => !before.has(e.text));
    if (d.preview === true) return { preview: true, changes: r.changes.length, replaces: r.changes.filter((c) => c.replaces).length, skipped: r.skipped.slice(0, 40), problems: fresh.slice(0, 20), draftRev: L.draft ? L.draft.rev : 0 };
    if (fresh.length && d.allowProblems !== true) throw new HttpsError('failed-precondition', 'Copying would add ' + fresh.length + ' problem' + (fresh.length === 1 ? '' : 's') + ': ' + fresh[0].text, { errors: fresh.slice(0, 10) });
    const out = await writeDraft(sc, d.draftRev, () => r.cells, 'day-copied'); return { copied: r.changes.length, rev: out.rev };
  }
  // ATS073: copy one class or batch to others, keeping only subjects it has and teachers allowed there.
  async function copyGroup(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const from = String(d.fromId || ''); const to = (Array.isArray(d.toIds) ? d.toIds : []).map(String).filter((g) => ids(L.src).has(g) && g !== from);
    if (!ids(L.src).has(from)) throw bad('Choose the class to copy from.'); if (!to.length) throw bad('Choose at least one class to copy to.');
    const r = E3().copyGroup(cfgOf(L), L.draft ? L.draft.cells : {}, L.src.groups, L.elig, from, to); const before = new Set(checkAll(L, L.draft ? L.draft.cells : {}).errors.map((e) => e.text)); const fresh = checkAll(L, r.cells).errors.filter((e) => !before.has(e.text));
    if (d.preview === true) return { preview: true, changes: r.changes.length, skipped: r.skipped.slice(0, 60), problems: fresh.slice(0, 20), draftRev: L.draft ? L.draft.rev : 0 };
    if (fresh.length && d.allowProblems !== true) throw new HttpsError('failed-precondition', 'Copying would add ' + fresh.length + ' problem' + (fresh.length === 1 ? '' : 's') + ': ' + fresh[0].text, { errors: fresh.slice(0, 10) });
    const out = await writeDraft(sc, d.draftRev, () => r.cells, 'class-copied'); return { copied: r.changes.length, skipped: r.skipped.length, rev: out.rev };
  }
  // ATS070, ATS080: a published version (for the class, teacher and room views and printing).
  async function versionGet(sc, d) {
    const n = Number(d.version); const s0 = await sc.root.collection('schedVersions').doc('v' + String(n).padStart(4, '0')).get(); if (!s0.exists) throw new HttpsError('not-found', 'That version does not exist.');
    const v = s0.data(); return { version: v.version, cells: v.cells || {}, config: v.config, publishedAt: v.publishedAt, effectiveFrom: v.effectiveFrom || '', tz: v.tz || TZ, teacherNames: v.teacherNames || {}, subjectNames: v.subjectNames || {} };
  }
  // ATS074: start a new draft from an old version. The version itself stays as it was.
  async function versionToDraft(sc, d) {
    needEdit(sc); const v = await versionGet(sc, d); let n = 0; for (const g of Object.values(v.cells)) for (const day of Object.values(g || {})) n += Object.keys(day || {}).length;
    if (d.preview === true) return { preview: true, version: v.version, lessons: n };
    const out = await writeDraft(sc, d.draftRev, () => JSON.parse(JSON.stringify(v.cells)), 'version-to-draft'); return { draftFrom: v.version, lessons: n, rev: out.rev };
  }
  // ATS088: one lesson for several classes or batches at once (same teacher, same subject, same time). It counts once for the teacher.
  async function combine(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const c = cfgOf(L); const day = Number(d.day); const sid = String(d.slotId || ''); const gids = [...new Set((Array.isArray(d.groupIds) ? d.groupIds : []).map(String))].filter((g) => ids(L.src).has(g));
    if (!dayKeys(c).includes(day) || !/^P([1-9]|1[0-2])$/.test(sid)) throw bad('Choose the day and period.');
    if (d.undo === true) { const combo = String(d.combo || ''); const out = await writeDraft(sc, d.draftRev, (cells) => { for (const g of Object.values(cells)) for (const dd of Object.values(g || {})) for (const x of Object.values(dd || {})) if (x.combo === combo) delete x.combo; return cells; }, 'combined-undone'); return { undone: true, rev: out.rev }; }
    if (gids.length < 2) throw bad('Choose at least two classes or batches to combine.');
    const t = L.src.teachers.find((x) => x.id === String(d.teacherId || '')); const sub = L.src.subjects.find((x) => x.id === String(d.subjectId || '')); if (!t || !sub) throw bad('Choose the teacher and the subject.');
    const times = new Set(); for (const g of gids) { const sl = (buildSlots(c, g, day).slots || []).find((x) => x.slotId === sid); if (!sl) throw bad('One of these classes has no ' + sid + ' that day.'); times.add(sl.start + '-' + sl.end); }
    if (times.size > 1) throw bad('These classes have ' + sid + ' at different times, so one teacher cannot take them together.');
    for (const g of gids) { const gr = L.src.groups.find((x) => x.id === g); const e = eligible(L.elig, t.id, sub.id, gr); if (!e.ok) throw bad(t.name + ' is not set to teach ' + sub.name + ' in ' + gr.name + ': ' + e.note); }
    const combo = 'C' + (newId ? newId('CB').replace(/[^A-Za-z0-9]/g, '').slice(-10) : clock().toString(36)); const room = str(d.room, 30);
    const out = await writeDraft(sc, d.draftRev, (cells) => { for (const g of gids) { cells[g] = cells[g] || {}; cells[g][day] = cells[g][day] || {}; const old = cells[g][day][sid]; if (old && old.locked) throw bad('A chosen period is locked.'); cells[g][day][sid] = { subjectId: sub.id, teacherId: t.id, locked: false, combo, ...(room ? { room } : {}) }; } return cells; }, 'combined');
    const v = checkAll(L, out.cells); return { combined: gids.length, combo, rev: out.rev, problems: v.errors.filter((e) => gids.includes(e.group)).slice(0, 10) };
  }
  // ATS076, ATS077, ATS092-ATS094: dated changes. preview = true shows what would happen and writes nothing (this is also the closure and make-up simulation).
  async function planBase(sc, L) { const vers = await versionsFull(sc); return { vers, cellsFor: (date) => { const v = E3().versionFor(vers, date); return v ? { cells: v.cells, config: v.config, version: v.version } : { cells: L.draft ? L.draft.cells : {}, config: cfgOf(L), version: 0 }; } }; }
  const planOn = (L, base, date, overrides) => { const b = base.cellsFor(date); return { ...E3().dayPlan({ config: b.config, cells: b.cells, groups: L.src.groups, date, overrides, holidays: L.src.holidays, exams: L.src.exams }), version: b.version }; };
  async function overrideSave(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const exams = new Map((L.src.exams || []).map((e) => [e.id, e]));
    const r = E3().cleanOverride(d.override, { groups: ids(L.src), exams }); if (r.error) throw bad(r.error); const o = r.value;
    if (L.src.year && L.src.year.startDate && (o.date < L.src.year.startDate || o.date > L.src.year.endDate)) throw bad('That date is outside the academic year ' + L.src.year.name + '.');
    if (o.kind === 'off') return offSave(sc, L, o, d);
    const all = await overridesOf(sc, E3().addDays(o.date < (o.toDate || o.date) ? o.date : (o.toDate || o.date), -1)); const base = await planBase(sc, L);
    const before = planOn(L, base, o.date, all); const after = planOn(L, base, o.date, [...all, { ...o, id: 'new' }]);
    if (o.kind === 'makeup') { const to = planOn(L, base, o.toDate, all); const mk = E3().checkMakeup(o, before, to, L.src.groups, (id) => (L.src.teachers.find((t) => t.id === id) || {}).name); if (mk.error) throw bad(mk.error);
      if (all.some((x) => x.kind === 'makeup' && x.date === o.date && x.slotId === o.slotId && x.groupIds[0] === o.groupIds[0])) throw bad('This lesson already has a make-up. Remove that one first.'); // never counted twice
      o.subjectId = mk.subjectId; o.teacherId = mk.teacherId; }
    const changed = []; for (const [gid, list] of Object.entries(after.groups)) for (const x of list) { const was = (before.groups[gid] || []).find((y) => y.slotId === x.slotId); if (!was || was.status !== x.status) changed.push({ group: (L.src.groups.find((g) => g.id === gid) || {}).name || gid, slotId: x.slotId, time: x.start + '-' + x.end, status: x.status, reason: x.reason }); }
    if (d.preview === true) return { preview: true, override: o, affected: changed.slice(0, 100), count: changed.length, version: before.version };
    const id = newId ? newId('OV') : 'ov' + clock().toString(36); await sc.root.collection('schedOverrides').doc(id).set({ ...o, by: sc.uid, at: clock() });
    await audit(sc, 'override-' + o.kind, { id, date: o.date }); await tellChange(sc, L.src, before, after, o); return { saved: true, id, affected: changed.length };
  }
  // Batch 31: a holiday or day off over one date, a range, or every week on chosen days. Lessons on those dates are cancelled; the weekly timetable is not changed.
  async function offSave(sc, L, o, d) {
    if (L.src.year && L.src.year.endDate && o.endDate > L.src.year.endDate) throw bad('The last date is after the end of the academic year ' + L.src.year.name + ' (' + L.src.year.endDate + ').');
    const all = await overridesOf(sc, E3().addDays(o.date, -1)); const base = await planBase(sc, L); const changed = []; let dates = 0; const tell = []; const today = todayIST();
    for (let x = o.date; x <= o.endDate; x = E3().addDays(x, 1)) { if (!E3().offHits(o, x)) continue; dates++; const before = planOn(L, base, x, all); const after = planOn(L, base, x, [...all, { ...o, id: 'new' }]); let n = 0;
      for (const [gid, list] of Object.entries(after.groups)) for (const y of list) { const was = (before.groups[gid] || []).find((z) => z.slotId === y.slotId); if (!was || was.status !== y.status) { n++; if (changed.length < 100) changed.push({ group: (L.src.groups.find((g) => g.id === gid) || {}).name || gid, slotId: y.slotId, time: x + ' ' + y.start + '-' + y.end, status: y.status, reason: y.reason }); } }
      if (n && x >= today && E3().daysBetween(today, x) <= 7) tell.push([before, after]); changed.n = (changed.n || 0) + n; }
    if (!dates) throw bad('None of those dates falls on the chosen weekdays.');
    if (d.preview === true) return { preview: true, override: o, affected: changed.slice(0, 100), count: changed.n || 0, dates };
    const id = newId ? newId('OV') : 'ov' + clock().toString(36); await sc.root.collection('schedOverrides').doc(id).set({ ...o, by: sc.uid, at: clock() });
    await audit(sc, 'override-off', { id, date: o.date, endDate: o.endDate }); for (const [b, a] of tell) await tellChange(sc, L.src, b, a, o); return { saved: true, id, affected: changed.n || 0, dates };
  }
  async function overrideRemove(sc, d) { needEdit(sc); const ref = sc.root.collection('schedOverrides').doc(String(d.id || 'x')); const s0 = await ref.get(); if (!s0.exists) throw new HttpsError('not-found', 'That change is already gone.');
    if (s0.data().kind === 'cancel') { const mk = await sc.root.collection('schedOverrides').where('date', '==', s0.data().date).limit(100).get(); if (mk.docs.some((x) => x.data().kind === 'makeup' && !x.data().removed && x.data().slotId === s0.data().slotId && (x.data().groupIds || [])[0] === (s0.data().groupIds || [])[0])) throw bad('Remove the make-up lesson for this one first.'); }
    await ref.update({ removed: true, removedAt: clock(), removedBy: sc.uid }); await audit(sc, 'override-removed', { id: ref.id }); return { removed: true }; } // kept for history, never shown again
  // ATS091: the master calendar. Lessons from the version live on each date (or the draft), with holidays, exams, events and closures.
  async function calendar(sc, d) {
    const L = await load(sc); L.kind = sc.kind; const from = String(d.from || ''); const to = String(d.to || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw bad('Choose a date range.');
    if (E3().daysBetween(from, to) > 62) throw bad('Show at most two months at a time.');
    const all = await overridesOf(sc, E3().addDays(from, -31)); const base = d.source === 'draft' ? { cellsFor: () => ({ cells: L.draft ? L.draft.cells : {}, config: cfgOf(L), version: 0 }) } : await planBase(sc, L); const days = [];
    for (let x = from; x <= to; x = E3().addDays(x, 1)) { const p = planOn(L, base, x, all); let lessons = 0; let cancelled = 0; let exams = 0; let makeups = 0; let events = 0;
      for (const list of Object.values(p.groups)) for (const l of list) { if (l.status === 'cancelled') cancelled++; else if (l.status === 'exam') exams++; else if (l.status === 'makeup') makeups++; else if (l.status === 'event') events++; else lessons++; }
      const g = d.groupId && p.groups[d.groupId] ? p.groups[d.groupId] : null;
      days.push({ date: x, weekday: p.weekday, week: p.week, holiday: p.holiday, closedDay: p.closedDay, version: p.version, lessons, cancelled, exams, makeups, eventLessons: events, events: p.events.concat((L.src.calEvents || []).filter((e) => e.date === x).map((e) => ({ kind: e.kind, title: e.title, fromRecords: true }))), ...(g ? { group: g } : {}) }); }
    return { from, to, days, tz: TZ, source: d.source === 'draft' ? 'draft' : 'published' };
  }
  async function plan(sc, d) { const L = await load(sc); L.kind = sc.kind; const date = String(d.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad('Choose a date.'); const base = await planBase(sc, L); const p = planOn(L, base, date, await overridesOf(sc, E3().addDays(date, -31)));
    return { ...p, original: planOn(L, base, date, []).groups }; } // ATS146: the version live that day, with and without the dated changes
  // ATS098: weekly needs: in the draft, in the live version, and this week's lessons after cancellations and make-ups.
  async function progress(sc, d) {
    const L = await load(sc); L.kind = sc.kind; const today = todayIST(); const mon = E3().addDays(today, 1 - E3().isoDow(today)); const base = await planBase(sc, L); const all = await overridesOf(sc, E3().addDays(mon, -31));
    const plans = []; for (let i = 0; i < 7; i++) { const x = E3().addDays(mon, i); plans.push({ ...planOn(L, base, x, all), past: x < today }); }
    const live = base.cellsFor(today); return { weekFrom: mon, weekTo: E3().addDays(mon, 6), version: live.version, rows: E3().demandProgress({ config: cfgOf(L), demand: L.demand, draftCells: L.draft ? L.draft.cells : {}, liveCells: live.version ? live.cells : {}, groups: L.src.groups, plans }) };
  }
  // ATS099: scenarios are saved copies of the draft. They can be compared and one can become the draft; nothing here publishes.
  async function scenarioSave(sc, d) { needEdit(sc); const L = await load(sc); const name = str(d.name, 60); if (name.length < 2) throw bad('Name the scenario.');
    const n = await sc.root.collection('schedScenarios').limit(25).get(); if (n.size >= 20) throw bad('You can keep 20 scenarios. Delete one first.');
    const id = newId ? newId('SC') : 'sc' + clock().toString(36); await sc.root.collection('schedScenarios').doc(id).set({ name, cells: L.draft ? L.draft.cells || {} : {}, fromRev: L.draft ? L.draft.rev : 0, at: clock(), by: sc.uid }); await audit(sc, 'scenario-saved', { id }); return { saved: true, id }; }
  async function cellsOfRef(sc, L, ref, base) { if (ref === 'draft') return { name: 'Current draft', cells: L.draft ? L.draft.cells || {} : {} }; if (ref === 'live') { const b = base.cellsFor(todayIST()); return { name: b.version ? 'Published version ' + b.version : 'Nothing published', cells: b.version ? b.cells : {} }; }
    const s0 = await sc.root.collection('schedScenarios').doc(String(ref)).get(); if (!s0.exists) throw new HttpsError('not-found', 'That scenario was deleted.'); return { name: s0.data().name, cells: s0.data().cells || {} }; }
  async function scenarioCompare(sc, d) {
    const L = await load(sc); L.kind = sc.kind; const refs = (Array.isArray(d.refs) ? d.refs : []).map(String).slice(0, 3); if (refs.length < 2) throw bad('Choose two to compare.'); const base = await planBase(sc, L);
    const out = []; for (const ref of refs) { const x = await cellsOfRef(sc, L, ref, base); const v = checkAll(L, x.cells); const util = E2().utilisation(L.src.teachers, L.work, E2().intervals(cfgOf(L), x.cells, L.src.groups).byTeacher);
      const dem = E3().demandProgress({ config: cfgOf(L), demand: L.demand, draftCells: x.cells, liveCells: {}, groups: L.src.groups, plans: [] }); out.push({ ref, name: x.name, ...E3().scenarioScore(v, util, dem), problems: v.errors.slice(0, 5).map((e) => e.text), softList: v.warnings.slice(0, 5).map((e) => e.text) }); }
    return { compared: out, names: Object.fromEntries(L.src.teachers.map((t) => [t.id, t.name])) };
  }
  async function scenarioUse(sc, d) { needEdit(sc); const L = await load(sc); const x = await cellsOfRef(sc, L, String(d.id || ''), await planBase(sc, L)); const out = await writeDraft(sc, d.draftRev, () => JSON.parse(JSON.stringify(x.cells)), 'scenario-used'); return { used: x.name, rev: out.rev }; }
  async function scenarioDelete(sc, d) { needEdit(sc); await sc.root.collection('schedScenarios').doc(String(d.id || 'x')).delete(); await audit(sc, 'scenario-deleted', { id: String(d.id || '') }); return { deleted: true }; }
  // ATS090: copy the template into the new year: preview with a class map first, then apply into the draft (never published by itself).
  async function cloneYear(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const vers = await versionsFull(sc); const v = d.fromVersion ? vers.find((x) => x.version === Number(d.fromVersion)) : vers[0]; if (!v) throw bad('Publish a timetable first: the year copy starts from a published version.');
    const oldIds = Object.keys(v.cells || {}); const oldGroups = oldIds.map((id) => ({ id, name: (L.src.groups.find((g) => g.id === id) || {}).name || (v.groupNames || {})[id] || id }));
    const map = d.map && typeof d.map === 'object' ? Object.fromEntries(Object.entries(d.map).map(([k, x]) => [String(k), String(x || '')]).filter(([k, x]) => oldIds.includes(k) && (!x || ids(L.src).has(x)))) : E3().suggestMap(oldGroups, L.src.groups);
    const r = E3().cloneCells(v.cells, map, L.src.groups, L.src.teachers, L.src.subjects); const targets = [...new Set(Object.values(map).filter(Boolean))];
    if (new Set(Object.values(map).filter(Boolean)).size !== Object.values(map).filter(Boolean).length) throw bad('Two old classes point to the same new class. Map each to its own class.');
    const busyT = targets.filter((g) => L.draft && L.draft.cells && L.draft.cells[g] && Object.values(L.draft.cells[g]).some((day) => Object.keys(day || {}).length));
    if (d.preview === true) return { preview: true, fromVersion: v.version, oldGroups, groups: L.src.groups.map((g) => ({ id: g.id, name: g.name })), map, lessons: r.count, notes: r.notes, overwrite: busyT.map((g) => (L.src.groups.find((x) => x.id === g) || {}).name), year: L.src.year };
    if (busyT.length && d.overwrite !== true) throw new HttpsError('failed-precondition', busyT.length + ' of these classes already have lessons in the draft. Confirm to replace them.');
    const out = await writeDraft(sc, d.draftRev, (cells) => { for (const g of targets) cells[g] = r.cells[g] || {}; return cells; }, 'year-copied'); return { copied: r.count, rev: out.rev, notes: r.notes };
  }
  // ---------- Mark 04 (ATS100-ATS124) ----------
  const placeKey = (sc) => require('crypto').createHash('sha256').update(sc.root.path).digest('hex').slice(0, 16);
  // ATS114, ATS115, ATS123: one notice per person, per place, per date. New lines join the same notice (a digest) and ask for a fresh acknowledgement.
  async function notify(sc, src, uids, date, line) {
    const list = [...new Set((uids || []).filter((u) => u && u !== sc.uid))].slice(0, 300); const key = placeKey(sc);
    await Promise.all(list.map(async (uid) => { const ref = db.doc('userNotices/' + uid + '/items/day-' + key + '-' + date); const log = sc.root.collection('schedNoticeLog').doc(uid.slice(0, 60) + '_' + date);
      let send = false; let count = 0;
      try { await db.runTransaction(async (tx) => { const s0 = await tx.get(ref); const cur = s0.exists ? s0.data() : { lines: [] }; if ((cur.lines || []).includes(line)) return; const lines = [...(cur.lines || []), line].slice(-30); count = lines.length;
        send = !cur.sentAt || clock() - cur.sentAt > 30 * 60000; // ATS114, ATS123: one phone alert and one email per notice, and at most one more every 30 minutes while changes keep coming
        tx.set(ref, { kind: 'timetable-day', place: src.placeName || '', date, lines, at: clock(), read: false, ackAt: 0, log: log.path, sentAt: send ? clock() : cur.sentAt || 0, delivery: cur.delivery || {} }); tx.set(log, { uid, date, lines, deliveredAt: clock(), ackAt: 0, delivery: cur.delivery || {} }, { merge: true }); }); } catch { /* a notice is best effort; the timetable change itself is saved */ }
      if (send && deliver) { let res = {}; try { res = await deliver(uid, { title: 'Timetable change' + (src.placeName ? ' at ' + src.placeName : ''), body: (count > 1 ? count + ' changes on ' + date + '. Latest: ' : '') + line, date }); } catch { res = { push: 'failed', email: 'failed' }; }
        const delivery = { push: res.push || 'not sent', email: res.email || 'not sent', at: clock() }; await Promise.all([ref.set({ delivery }, { merge: true }), log.set({ delivery }, { merge: true })]).catch(() => null); } }));
    return list.length;
  }
  const uidOf = (src, tid) => ((src.teachers || []).find((t) => t.id === tid) || {}).uid || '';
  async function familiesOf(src, gids) { try { return src.familiesOf ? await src.familiesOf(gids) : []; } catch { return []; } }
  // ATS110, ATS111: teachers (and, at a school, the families of the class) of every lesson a dated change touches.
  async function tellChange(sc, src, before, after, o) {
    const sn = (id) => ((src.subjects || []).find((x) => x.id === id) || {}).name || ''; const gn = (id) => ((src.groups || []).find((g) => g.id === id) || {}).name || id; const per = new Map(); const gset = new Set();
    for (const [gid, list] of Object.entries(after.groups)) for (const x of list) { const was = (before.groups[gid] || []).find((y) => y.slotId === x.slotId); if (was && was.status === x.status && was.teacherId === x.teacherId) continue;
      const line = after.date + ' ' + x.start + ' ' + gn(gid) + ' ' + sn(x.subjectId) + ': ' + (x.status === 'cancelled' ? 'cancelled' : x.status === 'makeup' ? 'make-up lesson' : x.subFor ? 'covered by ' + (((src.teachers || []).find((t) => t.id === x.teacherId) || {}).name || 'a substitute') : x.status) + (x.reason ? ' (' + x.reason + ')' : '');
      for (const tid of [x.teacherId, x.subFor, was && was.teacherId]) { const u = uidOf(src, tid); if (u) { if (!per.has(u)) per.set(u, []); per.get(u).push(line); } } gset.add(gid); }
    if (o && o.kind === 'makeup') { const u = uidOf(src, o.teacherId); const line = o.toDate + ' ' + o.toFrom + ' ' + gn(o.groupIds[0]) + ' ' + sn(o.subjectId) + ': make-up for ' + o.date; if (u) await notify(sc, src, [u], o.toDate, line); gset.add(o.groupIds[0]); }
    for (const [u, lines] of per) for (const l of lines.slice(0, 10)) await notify(sc, src, [u], after.date, l);
    const fam = await familiesOf(src, [...gset]); if (fam.length && per.size) await notify(sc, src, fam, after.date, 'Timetable change on ' + after.date + ' for your class. Open the timetable to see it.');
  }
  const window14 = (from, days) => { const out = []; for (let i = 0; i < days; i++) out.push(E3().addDays(from, i)); return out; };
  // ATS100, ATS101, ATS116: lessons hit by approved leave in the next days; uncovered ones with nobody free are escalated once to the scheduler.
  async function absences(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const from = /^\d{4}-\d{2}-\d{2}$/.test(String(d.from || '')) ? d.from : todayIST(); const days = Math.min(31, Math.max(1, Number(d.days) || 14));
    const base = await planBase(sc, L); const all = await overridesOf(sc, E3().addDays(from, -31)); const plans = window14(from, days).map((x) => planOn(L, base, x, all));
    const rows = E4().affectedByLeave({ plans, work: L.work, groups: L.src.groups, teachers: L.src.teachers });
    for (const r of rows) if (!r.coveredBy) { const p = plans.find((x) => x.date === r.date); const l = (p.groups[r.groupId] || []).find((x) => x.slotId === r.slotId); const c = E4().candidates({ plan: p, lesson: l, group: L.src.groups.find((g) => g.id === r.groupId), teachers: L.src.teachers, elig: L.elig, work: L.work });
      r.candidates = c.ok.length; r.best = c.ok.slice(0, 3).map((x) => x.name + ' · ' + x.ref);
      if (!c.ok.length && r.date <= E3().addDays(todayIST(), 2)) { const ev = sc.root.collection('schedEvents').doc(('nosub-' + r.date + '-' + r.groupId + '-' + r.slotId).slice(0, 140));
        const fresh = await ev.create({ kind: 'no-substitute', date: r.date, groupId: r.groupId, slotId: r.slotId, at: clock() }).then(() => true).catch(() => false); r.escalated = true;
        if (fresh) await notify({ ...sc, uid: 'system' }, L.src, L.src.ownerUids || [], r.date, 'No substitute is free for ' + r.group + ' ' + r.slotId + ' (' + r.start + ') on ' + r.date + '. ' + r.teacher + ' is on leave.'); } }
    return { from, days, rows, uncovered: rows.filter((r) => !r.coveredBy).length };
  }
  async function lessonAt(sc, L, date, groupId, slotId) { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || ''))) throw bad('Choose a date.'); const base = await planBase(sc, L); const all = await overridesOf(sc, E3().addDays(date, -31)); const p = planOn(L, base, date, all);
    const l = (p.groups[String(groupId || '')] || []).find((x) => x.slotId === String(slotId || '')); if (!l) throw bad('There is no lesson there on ' + date + '.'); return { p, l, all, base }; }
  async function subCandidates(sc, d) { needEdit(sc); const L = await load(sc); L.kind = sc.kind; const { p, l } = await lessonAt(sc, L, d.date, d.groupId, d.slotId);
    const c = E4().candidates({ plan: p, lesson: { ...l, teacherId: l.subFor || l.teacherId }, group: L.src.groups.find((g) => g.id === d.groupId), teachers: L.src.teachers, elig: L.elig, work: L.work }); return { lesson: l, ok: c.ok, no: c.no.slice(0, 50) }; }
  // ATS104-ATS106: the owner (or principal) confirms one cover for one date. It ends by itself after that date (ATS107, ATS117).
  async function subAssign(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const { p, l, all } = await lessonAt(sc, L, d.date, d.groupId, d.slotId); if (l.subFor) throw bad('This lesson already has a substitute. Remove it first.'); if (l.status !== 'lesson') throw bad('This lesson is not taking place (' + (l.reason || l.status) + ').');
    const c = E4().candidates({ plan: p, lesson: l, group: L.src.groups.find((g) => g.id === d.groupId), teachers: L.src.teachers, elig: L.elig, work: L.work }); const pick = c.ok.find((x) => x.teacherId === String(d.substituteId || ''));
    if (!pick) { const why = (c.no.find((x) => x.teacherId === String(d.substituteId || '')) || {}).why; throw bad(why ? 'That teacher cannot cover it: ' + why.join(', ') + '.' : 'Choose one of the teachers who are free.'); }
    const o = { kind: 'sub', date: d.date, groupIds: [String(d.groupId)], slotId: l.slotId, originalTeacherId: l.teacherId, substituteId: pick.teacherId, expiresOn: d.date, title: 'Substitute', note: str(d.note, 120), approvedBy: sc.uid };
    const id = newId ? newId('SB') : 'sb' + clock().toString(36); await sc.root.collection('schedOverrides').doc(id).set({ ...o, by: sc.uid, at: clock() }); await audit(sc, 'substitute', { id, date: d.date, target: d.groupId + ' ' + l.slotId, old: l.teacherId, new: pick.teacherId, reason: str(d.note, 120) });
    const after = planOn(L, await planBase(sc, L), d.date, [...all, { ...o, id }]); await tellChange(sc, L.src, p, after, o); return { saved: true, id, substitute: pick.name };
  }
  // ATS118, ATS119: a teacher asks to cancel or move one of their lessons; the owner approves (checked again) or declines. Nothing changes until approved.
  async function requests(sc) { needEdit(sc); return { items: await sc.root.collection('schedRequests').orderBy('at', 'desc').limit(50).get().then((q) => q.docs.map((x) => ({ id: x.id, ...x.data() }))).catch(() => []) }; }
  async function requestDecide(sc, d) {
    needEdit(sc); const ref = sc.root.collection('schedRequests').doc(String(d.id || 'x')); const s0 = await ref.get(); if (!s0.exists || s0.data().status !== 'open') throw bad('That request is already answered.'); const r = s0.data(); const L = await load(sc);
    if (d.approve !== true) { await ref.update({ status: 'declined', decidedBy: sc.uid, decidedAt: clock(), answer: str(d.note, 200) }); await notify(sc, L.src, [r.uid], r.date, 'Your request for ' + r.date + ' ' + r.slotId + ' was declined' + (d.note ? ': ' + str(d.note, 200) : '.')); return { declined: true }; }
    const c = await overrideSave(sc, { override: { kind: 'cancel', date: r.date, groupId: r.groupId, slotId: r.slotId, title: r.reason } }); let mk = null;
    if (r.type === 'reschedule') { try { mk = await overrideSave(sc, { override: { kind: 'makeup', date: r.date, groupId: r.groupId, slotId: r.slotId, toDate: r.toDate, toFrom: r.toFrom, toTo: r.toTo } }); } catch (e) { await overrideRemove(sc, { id: c.id }); throw bad('The new time does not work: ' + e.message); } }
    await ref.update({ status: 'approved', decidedBy: sc.uid, decidedAt: clock(), cancelId: c.id, makeupId: mk ? mk.id : '' }); await notify(sc, L.src, [r.uid], r.date, 'Your request for ' + r.date + ' ' + r.slotId + ' was approved.'); return { approved: true };
  }
  // ATS120: CSV import, always a dry run first. Invalid and duplicate rows are listed and never imported.
  async function importCsv(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const rows = E4().parseCsv(String(d.text || '').slice(0, 200000)); if (!rows.length) throw bad('The file is empty.');
    const r = E4().importRows({ rows, config: cfgOf(L), groups: L.src.groups, teachers: L.src.teachers, subjects: L.src.subjects }); const cur = L.draft ? L.draft.cells || {} : {};
    const merged = JSON.parse(JSON.stringify(cur)); for (const [g, days] of Object.entries(r.cells)) { if (d.mode === 'replace') merged[g] = {}; merged[g] = merged[g] || {}; for (const [dd, day] of Object.entries(days)) { merged[g][dd] = { ...(merged[g][dd] || {}) }; for (const [sid, c] of Object.entries(day)) { if (merged[g][dd][sid] && merged[g][dd][sid].locked) continue; merged[g][dd][sid] = c; } } }
    const v = checkAll(L, merged);
    if (d.dryRun !== false) return { dryRun: true, ok: r.ok, rejected: r.rejected.slice(0, 200), rejectedCount: r.rejected.length, problems: v.errors.slice(0, 20), problemCount: v.errors.length, draftRev: L.draft ? L.draft.rev : 0 };
    if (!r.ok) throw bad('No valid rows to import.'); const out = await writeDraft(sc, d.draftRev, () => merged, 'imported'); return { imported: r.ok, rejectedCount: r.rejected.length, rev: out.rev };
  }
  // ATS121: one change across chosen classes, days and periods, previewed first.
  async function bulk(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const tids = new Set(L.src.teachers.map((t) => t.id)); const sc0 = d.scope || {};
    const scope = { groupIds: (sc0.groupIds || []).map(String).filter((g) => ids(L.src).has(g)), days: (sc0.days || []).map(Number).filter((x) => dayKeys(cfgOf(L)).includes(x)), slotIds: (sc0.slotIds || []).map(String).filter((x) => /^P([1-9]|1[0-2])$/.test(x)) };
    let set = null; let swap = null; if (d.swap) { swap = { from: String(d.swap.from || ''), to: String(d.swap.to || '') }; if (!tids.has(swap.from) || !tids.has(swap.to) || swap.from === swap.to) throw bad('Choose two different teachers.'); }
    else { const x = d.set || {}; set = { clear: x.clear === true }; if (x.teacherId !== undefined) { if (x.teacherId && !tids.has(String(x.teacherId))) throw bad('Choose one of your teachers.'); set.teacherId = String(x.teacherId || ''); } if (x.subjectId) { if (!L.src.subjects.some((s) => s.id === x.subjectId)) throw bad('Choose a subject.'); set.subjectId = String(x.subjectId); } if (x.room !== undefined) set.room = str(x.room, 30); }
    const r = E4().bulkApply({ cells: L.draft ? L.draft.cells : {}, config: cfgOf(L), groups: L.src.groups, scope, set, swap }); const before = new Set(checkAll(L, L.draft ? L.draft.cells : {}).errors.map((e) => e.text)); const fresh = checkAll(L, r.cells).errors.filter((e) => !before.has(e.text));
    if (d.preview === true) return { preview: true, changes: r.changes.length, rows: r.changes.slice(0, 100), skipped: r.skipped.length, conflicts: fresh.length, problems: fresh.slice(0, 10), draftRev: L.draft ? L.draft.rev : 0 };
    if (!r.changes.length) throw bad('Nothing would change.'); const out = await writeDraft(sc, d.draftRev, () => r.cells, 'bulk-updated'); return { changed: r.changes.length, conflicts: fresh.length, rev: out.rev };
  }
  // ATS122: publish later. The draft is checked now and again on the day; a failed check is never published and the scheduler is told.
  async function queuePublish(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const eff = String(d.effectiveFrom || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(eff) || eff <= todayIST()) throw bad('Choose a date after today.');
    if (L.src.year && L.src.year.endDate && eff > L.src.year.endDate) throw bad('That date is after the academic year ends (' + L.src.year.endDate + ').');
    const v = checkAll(L, L.draft ? L.draft.cells : {}); if (v.errors.length) throw new HttpsError('failed-precondition', 'Fix ' + v.errors.length + ' problems first.', { errors: v.errors.slice(0, 10) });
    if (Number(d.draftRev || 0) !== (L.draft ? L.draft.rev : 0)) throw new HttpsError('aborted', 'The draft changed. Validate again.');
    const id = newId ? newId('Q') : 'q' + clock().toString(36); await sc.root.collection('schedQueue').doc(id).set({ cells: L.draft ? L.draft.cells : {}, effectiveFrom: eff, draftRev: L.draft ? L.draft.rev : 0, status: 'queued', by: sc.uid, at: clock() });
    await db.collection('schedQueueIndex').doc(placeKey(sc) + '_' + id).set({ path: sc.root.path, kind: sc.kind, id, effectiveFrom: eff, status: 'queued' }); await audit(sc, 'publish-queued', { id, eff }); return { queued: true, id, effectiveFrom: eff };
  }
  async function queueCancel(sc, d) { needEdit(sc); const ref = sc.root.collection('schedQueue').doc(String(d.id || 'x')); const s0 = await ref.get(); if (!s0.exists || s0.data().status !== 'queued') throw bad('That publication is not waiting any more.');
    await ref.update({ status: 'cancelled', cancelledBy: sc.uid, cancelledAt: clock() }); await db.collection('schedQueueIndex').doc(placeKey(sc) + '_' + ref.id).set({ status: 'cancelled' }, { merge: true }); return { cancelled: true }; }
  async function activateDue(sc) {
    const today = todayIST(); const q = await sc.root.collection('schedQueue').where('status', '==', 'queued').limit(20).get().catch(() => ({ docs: [] })); const done = [];
    for (const x of q.docs.filter((y) => y.data().effectiveFrom <= today).sort((a, b) => (a.data().effectiveFrom < b.data().effectiveFrom ? -1 : 1))) { const Q = x.data(); const L = await load(sc); L.kind = sc.kind; const v = checkAll(L, Q.cells);
      const idx = db.collection('schedQueueIndex').doc(placeKey(sc) + '_' + x.id);
      if (v.errors.length) { await x.ref.update({ status: 'failed', checkedAt: clock(), problems: v.errors.slice(0, 10).map((e) => e.text) }); await idx.set({ status: 'failed' }, { merge: true }); await notify({ ...sc, uid: 'system' }, L.src, L.src.ownerUids || [], today, 'The timetable planned for ' + Q.effectiveFrom + ' was not published: ' + v.errors[0].text); done.push({ id: x.id, failed: true }); continue; }
      const cfgRef = sc.root.collection('schedConfig').doc('main'); const prevCells = ((await versionsFull(sc))[0] || {}).cells || {};
      const version = await db.runTransaction(async (tx) => { const c = await tx.get(cfgRef); const q2 = await tx.get(x.ref); if (q2.data().status !== 'queued') return 0; const n = (c.data().activeVersion || 0) + 1;
        tx.create(sc.root.collection('schedVersions').doc('v' + String(n).padStart(4, '0')), { version: n, cells: Q.cells, config: c.data().config, configRev: c.data().rev, draftRev: Q.draftRev, teacherNames: Object.fromEntries(L.src.teachers.map((t) => [t.id, t.name])), subjectNames: Object.fromEntries(L.src.subjects.map((s) => [s.id, s.name])), groupNames: Object.fromEntries(L.src.groups.map((g) => [g.id, g.name])), publishedAt: clock(), by: Q.by, effectiveFrom: Q.effectiveFrom, tz: TZ, summary: v.summary, fromQueue: x.id });
        tx.update(cfgRef, { activeVersion: n, publishedAt: clock() }); tx.update(x.ref, { status: 'activated', version: n, checkedAt: clock() }); tx.create(sc.root.collection('schedEvents').doc('pub-v' + String(n).padStart(4, '0')), { kind: 'published', version: n, at: clock(), by: Q.by, scope: sc.kind, place: placeKey(sc), effectiveFrom: Q.effectiveFrom, fromQueue: x.id }); return n; });
      vDrop(sc); if (!version) continue; await idx.set({ status: 'activated' }, { merge: true }); await audit(sc, 'published-scheduled', { version, old: 'queued ' + x.id, new: 'version ' + version }); const changed = E4().changedTeachers(prevCells, Q.cells);
      await notify({ ...sc, uid: 'system' }, L.src, L.src.teachers.filter((t) => changed.has(t.id)).map((t) => t.uid), Q.effectiveFrom, 'Timetable version ' + version + ' changes your periods from ' + Q.effectiveFrom + '.'); done.push({ id: x.id, version }); }
    return { done };
  }
  async function acks(sc) { needEdit(sc); const L = await load(sc); const nm = Object.fromEntries(L.src.teachers.filter((t) => t.uid).map((t) => [t.uid, t.name + ' · ' + t.ref]));
    const items = await sc.root.collection('schedNoticeLog').orderBy('deliveredAt', 'desc').limit(60).get().then((q) => q.docs.map((x) => ({ who: nm[x.data().uid] || 'A family member', date: x.data().date, lines: x.data().lines || [], deliveredAt: x.data().deliveredAt, ackAt: x.data().ackAt || 0, delivery: x.data().delivery || {} }))).catch(() => []);
    const queue = await sc.root.collection('schedQueue').orderBy('at', 'desc').limit(10).get().then((q) => q.docs.map((x) => ({ id: x.id, effectiveFrom: x.data().effectiveFrom, status: x.data().status, version: x.data().version || 0, problems: x.data().problems || [] }))).catch(() => []);
    const errors = await sc.root.collection('schedErrors').orderBy('at', 'desc').limit(15).get().then((q) => q.docs.map((x) => x.data())).catch(() => []); return { items, queue, errors }; }
  // ATS112, ATS113: what a teacher or a family member may see: published lessons only, never the draft, only their own (or their class's).
  async function mine(sc, d) {
    const L = await load(sc); L.kind = sc.kind; const today = todayIST(); const vers = await versionsFull(sc); const live = E3().versionFor(vers, today); if (!live) return { published: false, place: L.src.placeName || '' };
    const base = { cellsFor: (date) => { const v = E3().versionFor(vers, date); return v ? { cells: v.cells, config: v.config, version: v.version } : { cells: {}, config: live.config, version: 0 }; } };
    const all = await overridesOf(sc, E3().addDays(today, -31)); const plans = window14(today, Math.min(14, Math.max(1, Number(d.days) || 7))).map((x) => planOn(L, base, x, all));
    const common = { published: true, place: L.src.placeName || '', version: live.version, effectiveFrom: live.effectiveFrom || '', tz: TZ, today };
    if (sc.teacherId) return { ...common, who: 'teacher', ...E4().projectTeacher({ config: live.config, cells: live.cells, groups: L.src.groups, subjects: L.src.subjects, plans, teacherId: sc.teacherId }) };
    if (sc.groupId && L.src.groups.some((g) => g.id === sc.groupId)) return { ...common, who: 'family', ...E4().projectGroup({ config: live.config, cells: live.cells, groups: L.src.groups, subjects: L.src.subjects, teachers: L.src.teachers, plans, groupId: sc.groupId }) };
    return { ...common, published: false };
  }
  async function myRequest(sc, d) {
    if (!sc.teacherId) throw new HttpsError('permission-denied', 'Only teachers can ask for a change.'); const L = await load(sc); L.kind = sc.kind; const { l } = await lessonAt(sc, L, d.date, d.groupId, d.slotId);
    if (l.teacherId !== sc.teacherId) throw new HttpsError('permission-denied', 'You can only ask about your own lessons.'); if (d.date < todayIST()) throw bad('That date has passed.');
    const type = d.type === 'reschedule' ? 'reschedule' : 'cancel'; const reason = str(d.reason, 200); if (reason.length < 5) throw bad('Write the reason (at least 5 characters).');
    if (type === 'reschedule' && (!/^\d{4}-\d{2}-\d{2}$/.test(String(d.toDate || '')) || !/^\d\d:\d\d$/.test(String(d.toFrom || '')) || !/^\d\d:\d\d$/.test(String(d.toTo || '')))) throw bad('Choose the new date and time.');
    const id = newId ? newId('RQ') : 'rq' + clock().toString(36); await sc.root.collection('schedRequests').doc(id).set({ type, date: d.date, groupId: String(d.groupId), slotId: l.slotId, reason, ...(type === 'reschedule' ? { toDate: d.toDate, toFrom: d.toFrom, toTo: d.toTo } : {}), uid: sc.uid, teacherId: sc.teacherId, teacherName: ((L.src.teachers.find((t) => t.id === sc.teacherId) || {}).name || ''), status: 'open', at: clock() });
    await notify(sc, L.src, L.src.ownerUids || [], d.date, ((L.src.teachers.find((t) => t.id === sc.teacherId) || {}).name || 'A teacher') + ' asks to ' + (type === 'cancel' ? 'cancel' : 'move') + ' ' + l.slotId + ' on ' + d.date + '. Open Assign to classes → Substitutes to answer.'); return { sent: true, id };
  }
  // ---------- Mark 05 (ATS125-ATS150) ----------
  const rangeOf = (d, max) => { const from = String(d.from || ''); const to = String(d.to || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) throw bad('Choose a date range.'); if (E3().daysBetween(from, to) > max) throw bad('Choose at most ' + (max + 1) + ' days.'); return { from, to }; };
  const namesOf = (L) => ({ teachers: Object.fromEntries(L.src.teachers.map((t) => [t.id, t.name])), subjects: Object.fromEntries(L.src.subjects.map((x) => [x.id, x.name])), groups: Object.fromEntries(L.src.groups.map((g) => [g.id, g.name])), days: DAY_NAME });
  // ATS125-ATS131, ATS143-ATS145: one report over a date range, from the version live on each date plus the dated changes.
  async function reports(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const { from, to } = rangeOf(d, 92); const today = todayIST(); const base = await planBase(sc, L); const all = await overridesOf(sc, E3().addDays(from, -31));
    const gsel = (Array.isArray(d.groupIds) ? d.groupIds : []).map(String).filter((g) => ids(L.src).has(g)); const groups = gsel.length ? L.src.groups.filter((g) => gsel.includes(g.id)) : L.src.groups;
    const plans = []; for (let x = from; x <= to; x = E3().addDays(x, 1)) { const p = planOn(L, base, x, all); if (gsel.length) p.groups = Object.fromEntries(Object.entries(p.groups).filter(([g]) => gsel.includes(g))); plans.push(p); }
    const demand = (L.demand || []).filter((x) => !gsel.length || gsel.includes(x.groupId)); const att = await (L.src.attendanceKeys ? L.src.attendanceKeys(from, to < today ? to : E3().addDays(today, -1)).catch(() => new Set()) : Promise.resolve(new Set()));
    const live = base.cellsFor(today); const liveCells = live.version ? live.cells : {}; const liveCfg = live.version ? live.config : cfgOf(L);
    const load2 = E5().teacherLoad({ plans, teachers: L.src.teachers, work: L.work }); const versions = [...new Set(plans.map((p) => p.version))].filter(Boolean);
    return { from, to, today, versions, filters: { groups: groups.map((g) => g.name) }, tz: TZ, place: L.src.placeName || '',
      coverage: E5().coverage({ demand, plans }), load: load2.map((r) => ({ ...r, days: E3().daysBetween(from, to) <= 31 ? r.days : undefined })), exceptions: E5().workloadExceptions(load2, L.work),
      subjectCoverage: E5().subjectCoverage({ demand, cells: liveCells, config: liveCfg, groups, subjects: L.src.subjects }), attendance: E5().plannedVsAttendance({ plans, groups, attKeys: att, today }),
      substitutions: E5().substitutionAnalysis({ plans, groups, teachers: L.src.teachers, work: L.work, attKeys: att, today }), absence: E5().absenceTrend({ work: L.work, teachers: L.src.teachers, plans }),
      distribution: E5().distribution({ cells: liveCells, config: liveCfg, groups, subjects: L.src.subjects }), hasAttendance: !!L.src.attendanceKeys };
  }
  // ATS141, ATS142
  async function readiness(sc) { needEdit(sc); const L = await load(sc); L.kind = sc.kind; const cells = L.draft ? L.draft.cells || {} : {}; const v = checkAll(L, cells);
    return { ...E5().readiness({ check: v, cells, config: cfgOf(L), groups: L.src.groups, demand: L.demand, subjects: L.src.subjects, year: L.src.year, today: todayIST() }), draftRev: L.draft ? L.draft.rev : 0 }; }
  // ATS137
  async function versionDiff(sc, d) { needEdit(sc); const L = await load(sc); const vers = await versionsFull(sc); const pick = (k) => (k === 'draft' ? { cells: L.draft ? L.draft.cells : {}, config: cfgOf(L), version: 'draft' } : vers.find((v) => v.version === Number(k)));
    const A = pick(String(d.a || '')); const B = pick(String(d.b || '')); if (!A || !B) throw bad('Choose two versions.'); const r = E5().versionDiff(A, B, namesOf(L)); return { a: A.version, b: B.version, ...r, changes: r.changes.slice(0, 300), more: Math.max(0, r.changes.length - 300) }; }
  // ATS138: put an older version back by publishing it again as a NEW version from today. Nothing earlier is changed; past dates keep the version they had.
  async function rollback(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const vers = await versionsFull(sc); const old = vers.find((v) => v.version === Number(d.version)); if (!old) throw bad('Choose a published version.');
    const reason = str(d.reason, 200); const cur = vers[0];
    if (cur && cur.version === old.version) throw bad('Version ' + old.version + ' is already the live one.');
    const Lv = { ...L, cfg: { ...(L.cfg || {}), config: old.config } }; const v = checkAll(Lv, old.cells || {});
    if (d.preview === true) return { preview: true, version: old.version, problems: v.errors.slice(0, 10), problemCount: v.errors.length, diff: E5().versionDiff(cur || { cells: {} }, old, namesOf(L)).summary };
    if (reason.length < 5) throw bad('Write why you are going back (at least 5 characters).');
    if (v.errors.length && d.force !== true) throw new HttpsError('failed-precondition', 'Version ' + old.version + ' no longer passes ' + v.errors.length + ' checks with today\u2019s teachers and setup (for example: ' + v.errors[0].text + '). Fix them in the draft instead, or confirm to restore it anyway.', { errors: v.errors.slice(0, 10) });
    const cfgRef = sc.root.collection('schedConfig').doc('main'); const draftRef = sc.root.collection('schedDraft').doc('main'); const today = todayIST();
    const out = await db.runTransaction(async (tx) => { const c = await tx.get(cfgRef); const dr = await tx.get(draftRef); const n = ((c.exists && c.data().activeVersion) || 0) + 1;
      tx.create(sc.root.collection('schedVersions').doc('v' + String(n).padStart(4, '0')), { version: n, cells: old.cells || {}, config: old.config, configRev: ((c.exists && c.data().rev) || 0) + 1, draftRev: dr.exists ? (dr.data().rev || 0) + 1 : 1, teacherNames: old.teacherNames || {}, subjectNames: old.subjectNames || {}, groupNames: old.groupNames || {}, publishedAt: clock(), by: sc.uid, effectiveFrom: today, tz: TZ, summary: v.summary, restoredFrom: old.version, reason });
      tx.set(cfgRef, { ...(c.exists ? c.data() : {}), config: old.config, rev: ((c.exists && c.data().rev) || 0) + 1, activeVersion: n, publishedAt: clock() }); tx.set(draftRef, { cells: old.cells || {}, rev: dr.exists ? (dr.data().rev || 0) + 1 : 1, updatedAt: clock(), by: sc.uid });
      tx.create(sc.root.collection('schedEvents').doc('pub-v' + String(n).padStart(4, '0')), { kind: 'published', version: n, at: clock(), by: sc.uid, scope: sc.kind, place: placeKey(sc), effectiveFrom: today, restoredFrom: old.version }); return n; });
    vDrop(sc); await audit(sc, 'rolled-back', { version: out, old: 'version ' + (cur ? cur.version : 0), new: 'version ' + out + ' (a copy of version ' + old.version + ')', reason });
    const changed = E4().changedTeachers(cur ? cur.cells : {}, old.cells || {}); await notify(sc, L.src, L.src.teachers.filter((t) => changed.has(t.id)).map((t) => t.uid), today, 'Timetable version ' + out + ' (going back to version ' + old.version + ') changes your periods from ' + today + '.');
    return { version: out, restoredFrom: old.version };
  }
  // ATS136: who did what, when, the old and new value, and why.
  async function auditLog(sc) { needEdit(sc); const q = await sc.root.collection(sc.kind === 'school' ? 'auditLog' : 'audit').where('action', '>=', 'schedule-').where('action', '<', 'schedule.').limit(300).get().catch(() => ({ docs: [] }));
    const L = await load(sc); const who = Object.fromEntries(L.src.teachers.filter((t) => t.uid).map((t) => [t.uid, t.name])); const ms = (x) => (typeof x === 'number' ? x : x && x.toMillis ? x.toMillis() : 0);
    return { items: q.docs.map((x) => x.data()).map((x) => ({ action: String(x.action).replace(/^schedule-/, ''), by: x.by === sc.uid ? 'You' : x.by === 'system' ? 'AZIZ (automatic)' : who[x.by] || 'Owner or principal', at: ms(x.at), target: x.target || x.date || x.id || '', old: x.old || '', new: x.new || '', reason: x.reason || '' })).sort((a, b) => b.at - a.at).slice(0, 200) }; }
  // ATS139: old tick-box grants, listed beside the timetable; they become teaching permissions only for the subjects the owner picks.
  async function grants(sc) { needEdit(sc); const L = await load(sc); return { items: E5().grantsReport({ grants: L.src.legacyGrants || [], elig: L.elig, groups: L.src.groups }), note: 'These are the quick-access tick boxes. They let a teacher open students; they are not periods and are never turned into periods.' }; }
  async function grantMap(sc, d) { needEdit(sc); const L = await load(sc); const items = (Array.isArray(d.items) ? d.items : []).slice(0, 50); let n = 0;
    for (const it of items) { const t = L.src.teachers.find((x) => x.id === String(it.teacherId || '')); const sub = L.src.subjects.find((x) => x.id === String(it.subjectId || '')); if (!t || !sub) continue;
      const cur = ((L.elig && L.elig.teachers) || {})[t.id] || { subjects: [], primary: [], levels: [] }; const lv = cur.levels || []; const level = String(it.className || '');
      await eligibilitySave(sc, { teacherId: t.id, subjects: [...new Set([...(cur.subjects || []), sub.id])], primary: cur.primary || [], levels: lv.length && level ? [...new Set([...lv, level])] : lv }); L.elig = await sc.root.collection('schedEligibility').doc('main').get().then((x) => x.data()); n++; }
    await audit(sc, 'grants-mapped', { new: n + ' teaching permissions from tick boxes' }); return { mapped: n }; }
  // ATS149: the same read-only check twice must give the same answer.
  async function integrityCheck(sc) { needEdit(sc); const L = await load(sc); const vers = await sc.root.collection('schedVersions').orderBy('version', 'desc').limit(200).get().then((q) => q.docs.map((x) => x.data())); const ovs = await overridesOf(sc, '2000-01-01');
    const a = E5().integrity({ versions: vers, activeVersion: (L.cfg && L.cfg.activeVersion) || 0, overrides: ovs }); const b = E5().integrity({ versions: vers, activeVersion: (L.cfg && L.cfg.activeVersion) || 0, overrides: ovs });
    const g = E5().grantsReport({ grants: L.src.legacyGrants || [], elig: L.elig, groups: L.src.groups }); return { ...a, repeatable: JSON.stringify(a) === JSON.stringify(b), grants: g.length, grantsMapped: g.filter((x) => x.mapped).length }; }
  // ATS140, ATS150: AZIZ can pause the planner (all places, or one) for a release problem; published timetables keep working.
  let flagCache = { at: 0, v: null }; const READ_ACTIONS = new Set(['alternatives', 'shareList', 'get', 'mine', 'plan', 'calendar', 'versionGet', 'reports', 'progress', 'auditLog', 'readiness', 'versionDiff', 'acks', 'requests', 'absences', 'integrityCheck', 'grants']);
  async function paused(sc) { if (clock() - flagCache.at > 60000) { flagCache = { at: clock(), v: await db.doc('platformFlags/scheduling').get().then((x) => (x.exists ? x.data() : {})).catch(() => ({})) }; } const f = flagCache.v || {}; if (f.rollout === 'pilot' && !(Array.isArray(f.pilotPlaces) && f.pilotPlaces.includes(placeKey(sc)))) return 'pilot'; return f.paused === true || (Array.isArray(f.pausedPlaces) && f.pausedPlaces.includes(placeKey(sc))); }
  // ---------- Batch 28: the last partly-done items ----------
  // ATS069: for one period, the teachers who could take it instead (allowed for the subject and class, free then, working, within limits).
  async function alternatives(sc, d) {
    needEdit(sc); const L = await load(sc); L.kind = sc.kind; const c = cfgOf(L); const day = Number(d.day); const gid = String(d.groupId || ''); const sid = String(d.slotId || ''); const cells = L.draft ? L.draft.cells || {} : {};
    const g = L.src.groups.find((x) => x.id === gid); const slot = g ? (buildSlots(c, gid, day).slots || []).find((x) => x.slotId === sid) : null; const cell = ((cells[gid] || {})[day] || {})[sid];
    if (!g || !slot || !cell || !cell.subjectId) throw bad('There is no lesson there.'); const groups = {};
    for (const x of L.src.groups) { groups[x.id] = []; for (const s0 of (buildSlots(c, x.id, day).slots || []).filter((q) => q.kind === 'period')) { const cc = ((cells[x.id] || {})[day] || {})[s0.slotId]; if (cc && cc.teacherId && !(x.id === gid && s0.slotId === sid)) groups[x.id].push({ slotId: s0.slotId, start: s0.start, end: s0.end, teacherId: cc.teacherId, assistantId: cc.assistantId || '', status: 'lesson' }); } }
    const busy = L.src.busy || {}; const r = E4().candidates({ plan: { date: '', weekday: baseDay(day), groups }, lesson: { slotId: sid, start: slot.start, end: slot.end, subjectId: cell.subjectId, teacherId: cell.teacherId }, group: g, teachers: L.src.teachers, elig: L.elig, work: L.work });
    const ok = r.ok.filter((t) => !((busy[t.teacherId] || []).some((b) => b.day === baseDay(day) && b.start < slot.end && slot.start < b.end))); // busy at another place (only when the teacher shares it)
    return { lesson: { groupId: gid, group: g.name, day, slotId: sid, time: slot.start + '-' + slot.end, subjectId: cell.subjectId, teacherId: cell.teacherId }, ok: ok.slice(0, 10), no: r.no.slice(0, 30), draftRev: L.draft ? L.draft.rev : 0 };
  }
  // ATS113: coaching and tuition students have no AZIZ login, so the owner can make a private link for one batch's timetable (no teacher IDs, no online links, no other batch). It can be switched off at any time.
  async function shareList(sc) { needEdit(sc); const q = await db.collection('schedShares').where('path', '==', sc.root.path).limit(100).get().catch(() => ({ docs: [] })); return { items: q.docs.map((x) => ({ token: x.id, groupId: x.data().groupId, active: x.data().active === true, at: x.data().at })).filter((x) => x.active) }; }
  async function shareCreate(sc, d) { needEdit(sc); const L = await load(sc); const gid = String(d.groupId || ''); if (!ids(L.src).has(gid)) throw bad('Choose a class or batch.');
    const old = await db.collection('schedShares').where('path', '==', sc.root.path).where('groupId', '==', gid).limit(20).get().catch(() => ({ docs: [] })); await Promise.all(old.docs.filter((x) => x.data().active).map((x) => x.ref.update({ active: false, stoppedAt: clock() })));
    const token = require('crypto').randomBytes(18).toString('base64url'); await db.collection('schedShares').doc(token).set({ path: sc.root.path, kind: sc.kind, groupId: gid, active: true, at: clock(), by: sc.uid }); await audit(sc, 'share-link', { target: gid, new: 'new private link' }); return { token }; }
  async function shareStop(sc, d) { needEdit(sc); const ref = db.collection('schedShares').doc(String(d.token || 'x')); const s0 = await ref.get(); if (!s0.exists || s0.data().path !== sc.root.path) throw bad('Unknown link.'); await ref.update({ active: false, stoppedAt: clock() }); await audit(sc, 'share-link-stopped', { target: s0.data().groupId }); return { stopped: true }; }
  const VIEW_ACTIONS = new Set(['mine', 'myRequest']);
  const ACTIONS = { get, configSave, draftSave, validate, publish, eligibilitySave, exceptionAdd, exceptionRemove, workloadSave, demandSave, generate, apply,
    copyDay, copyGroup, versionGet, versionToDraft, combine, overrideSave, overrideRemove, calendar, plan, progress, scenarioSave, scenarioCompare, scenarioUse, scenarioDelete, cloneYear,
    absences, subCandidates, subAssign, requests, requestDecide, importCsv, bulk, queuePublish, queueCancel, acks, mine, myRequest,
    reports, readiness, versionDiff, rollback, auditLog, grants, grantMap, integrityCheck, alternatives, shareList, shareCreate, shareStop };
  async function handle(request) { const d = request.data || {}; const fn = ACTIONS[d.action]; if (!fn) throw bad('Unknown action.'); const sc = await scopeOf(request);
    if (sc.viewOnly && !VIEW_ACTIONS.has(d.action)) throw new HttpsError('permission-denied', 'You can only see your own timetable here.');
    if (!READ_ACTIONS.has(d.action) && d.action !== 'myRequest') { const ps = await paused(sc); if (ps === 'pilot') throw new HttpsError('unavailable', 'The new timetable planner is being switched on in stages and is not on for your place yet. The published timetable keeps working.'); if (ps) throw new HttpsError('unavailable', 'AZIZ has paused timetable changes for a short while. The published timetable keeps working; please try again later.'); } // ATS150
    if (!sc.viewOnly && sc.canEdit && d.action === 'get') await activateDue(sc).catch(() => null); // ATS122: a due publication is checked and activated when the planner opens too
    try { return await fn(sc, d); } catch (e) { // ATS124: a reference number and a safe record (action, code, first part of the message; never the data sent)
      const corr = require('crypto').randomBytes(4).toString('hex').toUpperCase(); const code = e && e.code ? String(e.code) : 'internal';
      await sc.root.collection('schedErrors').doc(corr).set({ corr, action: String(d.action), code, message: String((e && e.message) || '').slice(0, 200), at: clock(), uid: sc.uid }).catch(() => null);
      if (e instanceof HttpsError) throw new HttpsError(e.code, e.message + ' (Reference ' + corr + ')', e.details);
      throw new HttpsError('internal', 'Something went wrong in the timetable. Please try again. (Reference ' + corr + ')'); } }
  return { handle, activateDue, absences, sourceOf, placeKey, mineFor: (sc) => mine(sc, { days: 7 }), ...ACTIONS };
}
module.exports = { DAYS, DAY_NAME, dayKeys, baseDay, DEFAULT_CONFIG, yearCheck, upcomingHolidays, checkConfig, buildSlots, eligible, validateDraft, cleanGroupCells, toMin, toTime, makeScheduleApi };
