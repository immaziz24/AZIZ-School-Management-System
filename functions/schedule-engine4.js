'use strict';
// Academic Scheduling, Mark 04 (ATS100-ATS124): substitutes, teacher and family timetables, operational automation. Pure functions only.
const S1 = () => require('./schedule'); const E2 = () => require('./schedule-engine2'); const E3 = () => require('./schedule-engine3');
const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const onLeave = (rec, date) => ((rec && rec.leave) || []).some((l) => l.from <= date && date <= (l.to || l.from));

// ATS100, ATS101: lessons on the given plans whose teacher is on approved leave. plans: [dayPlan]. Already covered ones say who covers.
function affectedByLeave({ plans, work, groups, teachers }) {
  const out = []; const gname = (id) => (groups.find((g) => g.id === id) || {}).name || id; const tn = (id) => (teachers.find((t) => t.id === id) || {}).name || id;
  for (const p of plans) for (const [gid, list] of Object.entries(p.groups)) for (const l of list) {
    if (l.status === 'cancelled' || l.status === 'exam' || l.status === 'event') continue; const orig = l.subFor || l.teacherId; if (!orig || !onLeave(work[orig], p.date)) continue;
    out.push({ date: p.date, groupId: gid, group: gname(gid), slotId: l.slotId, start: l.start, end: l.end, subjectId: l.subjectId, teacherId: orig, teacher: tn(orig), coveredBy: l.subFor ? l.teacherId : '', coveredName: l.subFor ? tn(l.teacherId) : '', subId: l.subId || '' });
  }
  return out.sort((a, b) => (a.date + a.start < b.date + b.start ? -1 : 1));
}
// ATS102, ATS103: who can cover one lesson. Active, allowed for the subject and class, not on leave, works that day, free at that time (lessons, make-ups, other covers, duties), within limits.
function candidates({ plan, lesson, group, teachers, elig, work }) {
  const { eligible } = S1(); const a = m(lesson.start); const b = m(lesson.end); const wd = plan.weekday; const ok = []; const no = [];
  for (const t of teachers) { if (t.id === lesson.teacherId) continue; const rec = work[t.id] || {}; const why = [];
    const e = eligible(elig, t.id, lesson.subjectId, group); if (!e.ok) why.push(e.note);
    if (onLeave(rec, plan.date)) why.push('on leave');
    const av = E2().availability(rec, wd, a, b); if (av) why.push(av);
    let today = 0; let mins = 0; let clash = '';
    for (const [gid, list] of Object.entries(plan.groups)) for (const l of list) { if (l.status === 'cancelled') continue; if (l.teacherId !== t.id && l.assistantId !== t.id) continue; today++; mins += m(l.end) - m(l.start);
      if (m(l.start) < b && a < m(l.end)) clash = 'teaches ' + gid + ' then'; }
    if (clash) why.push('busy at that time');
    if (rec.maxDaily && today + 1 > rec.maxDaily) why.push('daily period limit (' + rec.maxDaily + ')');
    if (rec.maxDailyMin && mins + (b - a) > rec.maxDailyMin) why.push('daily minutes limit');
    (why.length ? no : ok).push({ teacherId: t.id, name: t.name, ref: t.ref, uid: t.uid || '', lessonsThatDay: today, fit: e.why, why });
  }
  ok.sort((x, y) => (x.fit === 'primary' ? 0 : 1) - (y.fit === 'primary' ? 0 : 1) || x.lessonsThatDay - y.lessonsThatDay || x.name.localeCompare(y.name)); // fewest lessons that day first
  return { ok, no };
}

// ATS112: a teacher's own published lessons (weekly) and the next days with every dated change. No draft, nothing from other classes' details.
function projectTeacher({ config, cells, groups, subjects, plans, teacherId }) {
  const sn = (id) => (subjects.find((s) => s.id === id) || {}).name || id; const gn = (id) => (groups.find((g) => g.id === id) || {}).name || id; const { buildSlots, dayKeys, DAY_NAME } = S1();
  const week = []; let periods = 0; let minutes = 0;
  for (const g of groups) for (const d of dayKeys(config)) for (const s of (buildSlots(config, g.id, d).slots || [])) { const c = ((cells[g.id] || {})[d] || {})[s.slotId]; if (!c || (c.teacherId !== teacherId && c.assistantId !== teacherId)) continue;
    week.push({ day: d, dayName: DAY_NAME[d], slotId: s.slotId, start: s.start, end: s.end, group: gn(g.id), subject: sn(c.subjectId), room: c.room || '', mode: c.mode || '', link: c.link || '', assistant: c.assistantId === teacherId }); periods++; minutes += s.minutes; }
  week.sort((a, b) => a.day - b.day || (a.start < b.start ? -1 : 1));
  const days = plans.map((p) => ({ date: p.date, week: p.week, holiday: p.holiday, lessons: Object.entries(p.groups).flatMap(([gid, list]) => list.filter((l) => l.teacherId === teacherId || l.assistantId === teacherId || l.subFor === teacherId)
    .map((l) => ({ start: l.start, end: l.end, slotId: l.slotId, groupId: gid, group: gn(gid), subject: sn(l.subjectId), room: l.room || '', status: l.subFor === teacherId ? 'covered' : l.status, reason: l.subFor === teacherId ? 'Covered by a substitute' : l.reason || '', covering: !!l.subFor && l.teacherId === teacherId }))).sort((a, b) => (a.start < b.start ? -1 : 1)) }));
  return { week, days, periods, minutes };
}
// ATS113: one class's lessons for a student or parent. Teacher names only; no online links, no ids, no other classes.
function projectGroup({ config, cells, groups, subjects, teachers, plans, groupId }) {
  const sn = (id) => (subjects.find((s) => s.id === id) || {}).name || ''; const tn = (id) => (teachers.find((t) => t.id === id) || {}).name || ''; const { buildSlots, dayKeys, DAY_NAME } = S1(); const week = [];
  for (const d of dayKeys(config)) for (const s of (buildSlots(config, groupId, d).slots || [])) { if (s.kind !== 'period') { week.push({ day: d, dayName: DAY_NAME[d], slotId: s.slotId, start: s.start, end: s.end, label: s.label, kind: s.kind }); continue; }
    const c = ((cells[groupId] || {})[d] || {})[s.slotId]; week.push({ day: d, dayName: DAY_NAME[d], slotId: s.slotId, start: s.start, end: s.end, subject: c ? sn(c.subjectId) : '', teacher: c ? tn(c.teacherId) : '', room: c && c.room ? c.room : '', mode: c && c.mode ? c.mode : '' }); }
  const days = plans.map((p) => ({ date: p.date, holiday: p.holiday, lessons: (p.groups[groupId] || []).map((l) => ({ start: l.start, end: l.end, subject: sn(l.subjectId), teacher: tn(l.teacherId), status: l.status, reason: l.reason || '', substitute: !!l.subFor })) }));
  return { group: (groups.find((g) => g.id === groupId) || {}).name || '', week, days };
}

// ATS120: CSV import. Columns: class, day, period, subject, teacher ID, room. Teachers by ID or AZIZ ID only, never by name. Dry run returns cells and the rejected rows with reasons.
const DAYW = { mon: 1, monday: 1, tue: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6, sun: 7, sunday: 7 };
function parseCsv(text) { const rows = []; for (const line of String(text || '').replace(/\r/g, '').split('\n').slice(0, 2001)) { if (!line.trim()) continue; const cols = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) { const ch = line[i]; if (q) { if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { cols.push(cur.trim()); cur = ''; } else cur += ch; }
  cols.push(cur.trim()); rows.push(cols); } return rows; }
function importRows({ rows, config, groups, teachers, subjects }) {
  const { buildSlots, dayKeys } = S1(); const lc = (x) => String(x || '').trim().toLowerCase(); const cells = {}; const rejected = []; const seen = new Map(); let ok = 0;
  const head = rows[0] && /class|batch/i.test(rows[0][0] || '') ? 1 : 0;
  rows.slice(head).forEach((r, i) => { const n = i + 1 + head; const bad = (why) => rejected.push({ row: n, values: r.slice(0, 6), why });
    const [cl, dy, pe, su, te, ro] = r; const g = groups.find((x) => lc(x.id) === lc(cl) || lc(x.name) === lc(cl)); if (!g) return bad('unknown class or batch "' + (cl || '') + '"');
    let d = /^\d+$/.test(dy || '') ? Number(dy) : DAYW[lc(dy).replace(/\s*\(?week b\)?$/, '')] || 0; if (/week b|\bb$/i.test(dy || '') && d && d < 10) d += 10; if (!dayKeys(config).includes(d)) return bad('day "' + (dy || '') + '" is not a working day');
    const sid = /^p?\d+$/i.test(pe || '') ? 'P' + String(pe).replace(/^p/i, '') : ''; if (!(buildSlots(config, g.id, d).slots || []).some((s) => s.kind === 'period' && s.slotId === sid)) return bad('period "' + (pe || '') + '" does not exist that day');
    const sub = subjects.find((x) => lc(x.id) === lc(su) || lc(x.name) === lc(su)); if (!sub) return bad('unknown subject "' + (su || '') + '"');
    let tid = ''; if (te) { const t = teachers.find((x) => x.id === te || (x.auid && x.auid === te) || x.ref === te); if (!t) return bad('teacher "' + te + '" not found by ID (names are not used)'); tid = t.id; }
    const key = g.id + '|' + d + '|' + sid; if (seen.has(key)) return bad('the same period is already in row ' + seen.get(key)); seen.set(key, n);
    cells[g.id] = cells[g.id] || {}; cells[g.id][d] = cells[g.id][d] || {}; cells[g.id][d][sid] = { subjectId: sub.id, teacherId: tid, locked: false, ...(ro ? { room: String(ro).slice(0, 30) } : {}) }; ok++; });
  return { cells, ok, rejected };
}
// ATS121: one change applied to a chosen scope. set: { teacherId, subjectId, room, clear }, or swap: { from, to } to replace one teacher by another. Locked periods are skipped.
function bulkApply({ cells, config, groups, scope, set, swap }) {
  const { dayKeys } = S1(); const out = JSON.parse(JSON.stringify(cells || {})); const changes = []; const skipped = [];
  const gids = scope.groupIds && scope.groupIds.length ? scope.groupIds : groups.map((g) => g.id); const days = scope.days && scope.days.length ? scope.days : dayKeys(config);
  for (const g of gids) for (const d of days) for (const [sid, c] of Object.entries(((out[g] || {})[d]) || {})) {
    if (scope.slotIds && scope.slotIds.length && !scope.slotIds.includes(sid)) continue; if (swap && c.teacherId !== swap.from && c.assistantId !== swap.from) continue;
    if (c.locked) { skipped.push({ groupId: g, day: d, slotId: sid, why: 'locked' }); continue; } const before = JSON.stringify(c);
    if (swap) { if (c.teacherId === swap.from) c.teacherId = swap.to; if (c.assistantId === swap.from) c.assistantId = swap.to; }
    else if (set.clear) { delete out[g][d][sid]; changes.push({ groupId: g, day: d, slotId: sid, change: 'cleared' }); continue; }
    else { if (set.teacherId !== undefined) c.teacherId = set.teacherId; if (set.subjectId) c.subjectId = set.subjectId; if (set.room !== undefined) { if (set.room) c.room = set.room; else delete c.room; } }
    if (JSON.stringify(c) !== before) changes.push({ groupId: g, day: d, slotId: sid, change: 'updated' }); }
  return { cells: out, changes, skipped };
}
// ATS109: which teachers' lessons differ between two versions (so only they are told).
function changedTeachers(oldCells, newCells) { const keys = new Set(); const t = new Set();
  for (const c of [oldCells || {}, newCells || {}]) for (const [g, days] of Object.entries(c)) for (const [d, day] of Object.entries(days || {})) for (const s of Object.keys(day || {})) keys.add(g + '|' + d + '|' + s);
  for (const k of keys) { const [g, d, s] = k.split('|'); const a = (((oldCells || {})[g] || {})[d] || {})[s] || {}; const b = (((newCells || {})[g] || {})[d] || {})[s] || {};
    if (a.subjectId === b.subjectId && a.teacherId === b.teacherId && (a.room || '') === (b.room || '') && (a.assistantId || '') === (b.assistantId || '')) continue; for (const x of [a.teacherId, b.teacherId, a.assistantId, b.assistantId]) if (x) t.add(x); }
  return t; }

module.exports = { onLeave, affectedByLeave, candidates, projectTeacher, projectGroup, parseCsv, importRows, bulkApply, changedTeachers };
