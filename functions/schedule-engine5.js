'use strict';
// Academic Scheduling, Mark 05 (ATS125-ATS150): reports, approvals and audit, reliability checks. Pure functions only.
// Every number here is the PLAN (timetable after dated changes). Attendance is shown separately and never relabelled as the plan, or the plan as attendance.
const S1 = () => require('./schedule'); const E3 = () => require('./schedule-engine3');
const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const weekKey = (date) => E3().addDays(date, 1 - E3().isoDow(date)); // the Monday of that week
const monthKey = (date) => date.slice(0, 7);
const orig = (l) => l.subFor || l.teacherId;
const matches = (x, gid, l) => gid === x.groupId && l.subjectId === x.subjectId && (!x.teacherId || orig(l) === x.teacherId);

// ATS125, ATS128: required against allocated for the same cohort (class or batch) and the same dates.
// required = lessons a week x weeks in the range, less the lessons that fall on holidays (those are excluded, not unfilled).
function coverage({ demand, plans, holidayPlans }) {
  const days = plans.length + (holidayPlans || []).length; const weeks = days / 7; const rows = [];
  for (const x of demand || []) { let T = 0; let H = 0; let C = 0; let S = 0; let M = 0; let X = 0;
    for (const p of plans) for (const l of p.groups[x.groupId] || []) { if (!matches(x, x.groupId, l)) continue;
      if (l.status === 'makeup') { M++; continue; } T++; if (p.holiday) H++; else if (l.status === 'cancelled') C++; else if (l.status === 'exam' || l.status === 'event') X++; else if (l.subFor) S++; }
    const required = Math.max(0, Math.round(x.perWeek * weeks) - H); const allocated = T - H - C - X + M; const unfilled = Math.max(0, required - allocated);
    rows.push({ ...x, required, allocated, unfilled, cancelled: C, substituted: S, makeups: M, examOrEvent: X, holidayExcluded: H, pct: required ? Math.round((Math.min(allocated, required) / required) * 1000) / 10 : 100 }); }
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0); const R = sum('required'); const A = rows.reduce((a, r) => a + Math.min(r.allocated, r.required), 0);
  return { rows, total: { required: R, allocated: A, unfilled: sum('unfilled'), cancelled: sum('cancelled'), substituted: sum('substituted'), makeups: sum('makeups'), holidayExcluded: sum('holidayExcluded'), examOrEvent: sum('examOrEvent'), pct: R ? Math.round((A / R) * 1000) / 10 : 100 }, weeks: Math.round(weeks * 10) / 10, label: 'Planned lessons (timetable after dated changes). This is not attendance.' };
}
// ATS126, ATS144: periods and teaching minutes for each teacher by day, week and month (covers count for the person who teaches).
function teacherLoad({ plans, teachers, work }) {
  const out = new Map(teachers.map((t) => [t.id, { teacherId: t.id, name: t.name, ref: t.ref, periods: 0, minutes: 0, days: {}, weeks: {}, months: {}, covers: 0, coveredForMe: 0 }]));
  for (const p of plans) for (const list of Object.values(p.groups)) for (const l of list) { if (l.status === 'cancelled' || l.status === 'exam' || l.status === 'event') continue; const mins = m(l.end) - m(l.start);
    for (const tid of [l.teacherId, l.assistantId]) { const r = out.get(tid); if (!r) continue; r.periods++; r.minutes += mins; for (const [k, key] of [['days', p.date], ['weeks', weekKey(p.date)], ['months', monthKey(p.date)]]) { r[k][key] = r[k][key] || { periods: 0, minutes: 0 }; r[k][key].periods++; r[k][key].minutes += mins; } if (l.subFor && tid === l.teacherId) r.covers++; }
    if (l.subFor && out.get(l.subFor)) out.get(l.subFor).coveredForMe++; }
  for (const r of out.values()) { const w = (work || {})[r.teacherId] || {}; const weeksN = Object.keys(r.weeks).length || 1; r.avgWeekMinutes = Math.round(r.minutes / weeksN);
    r.useOfLimit = w.maxWeeklyMin ? Math.round((r.avgWeekMinutes / w.maxWeeklyMin) * 100) : null; } // ATS144: minutes against the minutes limit, not a guess
  return [...out.values()];
}
// ATS131: over or under the limits the owner set. No limit set means no exception (never guessed).
function workloadExceptions(load, work) {
  const out = [];
  for (const r of load) { const w = (work || {})[r.teacherId] || {};
    for (const [d, v] of Object.entries(r.days)) { if (w.maxDaily && v.periods > w.maxDaily) out.push({ teacherId: r.teacherId, name: r.name, kind: 'over', when: d, text: v.periods + ' periods on ' + d + ' (limit ' + w.maxDaily + ')' }); if (w.maxDailyMin && v.minutes > w.maxDailyMin) out.push({ teacherId: r.teacherId, name: r.name, kind: 'over', when: d, text: v.minutes + ' minutes on ' + d + ' (limit ' + w.maxDailyMin + ')' }); }
    for (const [wk, v] of Object.entries(r.weeks)) { if (w.maxWeekly && v.periods > w.maxWeekly) out.push({ teacherId: r.teacherId, name: r.name, kind: 'over', when: 'week of ' + wk, text: v.periods + ' periods (limit ' + w.maxWeekly + ')' });
      if (w.maxWeekly && v.periods < Math.ceil(w.maxWeekly / 2)) out.push({ teacherId: r.teacherId, name: r.name, kind: 'under', when: 'week of ' + wk, text: v.periods + ' periods, under half of the ' + w.maxWeekly + ' allowed' });
      if (w.maxWeeklyMin && v.minutes > w.maxWeeklyMin) out.push({ teacherId: r.teacherId, name: r.name, kind: 'over', when: 'week of ' + wk, text: v.minutes + ' minutes (limit ' + w.maxWeeklyMin + ')' }); }
    if (w.maxWeekly && !Object.keys(r.weeks).length) out.push({ teacherId: r.teacherId, name: r.name, kind: 'under', when: 'the whole range', text: 'no periods planned (limit ' + w.maxWeekly + ' a week)' }); }
  return out;
}
// ATS127: weekly need against weekly allocation in the live timetable, per class and subject.
function subjectCoverage({ demand, cells, config, groups, subjects }) {
  const ab = config.abWeeks && config.abWeeks.enabled ? 2 : 1; const need = new Map(); const have = new Map(); const key = (g, s) => g + '|' + s;
  for (const x of demand || []) need.set(key(x.groupId, x.subjectId), (need.get(key(x.groupId, x.subjectId)) || 0) + x.perWeek);
  for (const [g, days] of Object.entries(cells || {})) for (const day of Object.values(days || {})) for (const c of Object.values(day || {})) if (c.subjectId) have.set(key(g, c.subjectId), (have.get(key(g, c.subjectId)) || 0) + 1 / ab);
  const ks = new Set([...need.keys(), ...have.keys()]); const gn = (id) => (groups.find((g) => g.id === id) || {}).name || id; const sn = (id) => (subjects.find((s) => s.id === id) || {}).name || id;
  return [...ks].map((k) => { const [g, s] = k.split('|'); const a = Math.round((have.get(k) || 0) * 10) / 10; const r = need.get(k) || 0; return { groupId: g, group: gn(g), subjectId: s, subject: sn(s), requiredPerWeek: r, assignedPerWeek: a, gap: r ? Math.max(0, r - a) : 0, extra: r ? Math.max(0, a - r) : 0 }; })
    .sort((a, b) => a.group.localeCompare(b.group) || a.subject.localeCompare(b.subject));
}
// ATS129: planned lessons on past dates next to attendance records. "Attendance recorded" is only said where a real record exists.
function plannedVsAttendance({ plans, groups, attKeys, today }) {
  const rows = []; for (const g of groups) { let planned = 0; let withAtt = 0; let days = 0; let daysAtt = 0;
    for (const p of plans) { if (p.date >= today) continue; const ls = (p.groups[g.id] || []).filter((l) => l.status === 'lesson' || l.status === 'makeup'); if (!ls.length) continue; days++; planned += ls.length;
      const rec = attKeys.has(g.id + '|' + p.date) || (g.classId && attKeys.has(g.classId + '|' + p.date)); if (rec) { daysAtt++; withAtt += ls.length; } }
    if (days) rows.push({ groupId: g.id, group: g.name, plannedDays: days, plannedLessons: planned, daysWithAttendance: daysAtt, lessonsOnDaysWithAttendance: withAtt, daysWithoutAttendance: days - daysAtt }); }
  return { rows, label: 'Attendance is counted per day for the class or batch. A lesson is never marked "conducted" from the timetable alone.' };
}
// ATS130: covers in the range, by teacher, by reason; "confirmed" only where attendance was recorded that day for that class.
function substitutionAnalysis({ plans, groups, teachers, work, attKeys, today }) {
  const tn = (id) => (teachers.find((t) => t.id === id) || {}).name || id; const list = [];
  for (const p of plans) for (const [gid, ls] of Object.entries(p.groups)) for (const l of ls) { if (!l.subFor) continue; const g = groups.find((x) => x.id === gid) || {};
    const lv = (((work || {})[l.subFor] || {}).leave || []).find((x) => x.from <= p.date && p.date <= (x.to || x.from)); const past = p.date < today;
    list.push({ date: p.date, group: g.name || gid, slotId: l.slotId, original: tn(l.subFor), substitute: tn(l.teacherId), reason: lv ? lv.reason || 'approved leave' : 'other', status: l.status, confirmed: past && l.status === 'lesson' && (attKeys.has(gid + '|' + p.date) || (g.classId && attKeys.has(g.classId + '|' + p.date))) }); }
  const count = (k) => Object.entries(list.reduce((a, x) => { a[x[k]] = (a[x[k]] || 0) + 1; return a; }, {})).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
  return { total: list.length, confirmed: list.filter((x) => x.confirmed).length, upcoming: list.filter((x) => x.date >= today).length, byOriginal: count('original'), bySubstitute: count('substitute'), byReason: count('reason'), list: list.slice(0, 300) };
}
// ATS145: leave records per teacher per month, with the planned lessons they touched (schedule), kept apart from attendance.
function absenceTrend({ work, teachers, plans }) {
  const out = []; for (const t of teachers) { const lv = ((work || {})[t.id] || {}).leave || []; if (!lv.length) continue; const months = {};
    for (const x of lv) for (let d = x.from; d <= (x.to || x.from); d = E3().addDays(d, 1)) { const k = monthKey(d); months[k] = months[k] || { leaveDays: 0, lessonsAffected: 0, covered: 0, cancelled: 0 }; months[k].leaveDays++; if (E3().daysBetween(x.from, d) > 370) break; }
    for (const p of plans) for (const ls of Object.values(p.groups)) for (const l of ls) { if (orig(l) !== t.id) continue; const on = lv.some((x) => x.from <= p.date && p.date <= (x.to || x.from)); if (!on) continue; const k = monthKey(p.date); months[k] = months[k] || { leaveDays: 0, lessonsAffected: 0, covered: 0, cancelled: 0 };
      months[k].lessonsAffected++; if (l.subFor) months[k].covered++; else if (l.status === 'cancelled') months[k].cancelled++; }
    out.push({ teacherId: t.id, name: t.name, months: Object.entries(months).sort().map(([month, v]) => ({ month, ...v })) }); }
  return out;
}
// ATS143: how a subject is spread in each class: days in the week, most in one day, most in a row. Plain counts, no score.
function distribution({ cells, config, groups, subjects }) {
  const { buildSlots, dayKeys } = S1(); const sn = (id) => (subjects.find((s) => s.id === id) || {}).name || id; const out = [];
  for (const g of groups) { const per = {}; for (const d of dayKeys(config)) { const slots = (buildSlots(config, g.id, d).slots || []).filter((s) => s.kind === 'period'); let prev = ''; let run = 0;
      for (const s of slots) { const c = (((cells || {})[g.id] || {})[d] || {})[s.slotId]; const sub = c && c.subjectId ? c.subjectId : ''; if (!sub) { prev = ''; run = 0; continue; }
        const r = per[sub] = per[sub] || { days: new Set(), byDay: {}, maxRow: 0 }; r.days.add(d); r.byDay[d] = (r.byDay[d] || 0) + 1; run = sub === prev ? run + 1 : 1; prev = sub; r.maxRow = Math.max(r.maxRow, run); } }
    for (const [sub, r] of Object.entries(per)) { const total = Object.values(r.byDay).reduce((a, b) => a + b, 0); const maxDay = Math.max(...Object.values(r.byDay));
      out.push({ groupId: g.id, group: g.name, subjectId: sub, subject: sn(sub), perWeek: total, daysUsed: r.days.size, mostInOneDay: maxDay, mostInARow: r.maxRow, daysWithTwoOrMore: Object.values(r.byDay).filter((n) => n > 1).length }); } }
  return out;
}
// ATS141, ATS142: the checklist before publishing, and the queue of weekly needs not yet placed.
function readiness({ check, cells, config, groups, demand, subjects, year, today }) {
  const { dayKeys } = S1(); let noTeacher = 0; let noRoom = 0; const need = config.subjectRooms || {};
  for (const days of Object.values(cells || {})) for (const day of Object.values(days || {})) for (const c of Object.values(day || {})) { if (c.subjectId && !c.teacherId) noTeacher++; if (c.subjectId && need[c.subjectId] && !c.room) noRoom++; }
  const ab = config.abWeeks && config.abWeeks.enabled ? 2 : 1; const placed = (x) => { let n = 0; for (const d of dayKeys(config)) for (const c of Object.values(((cells[x.groupId] || {})[d]) || {})) if (c.subjectId === x.subjectId && (!x.teacherId || c.teacherId === x.teacherId)) n++; return n / ab; };
  const gn = (id) => (groups.find((g) => g.id === id) || {}).name || id; const sn = (id) => (subjects.find((s) => s.id === id) || {}).name || id;
  const queue = (demand || []).map((x) => ({ ...x, group: gn(x.groupId), subject: sn(x.subjectId), missing: Math.max(0, Math.round((x.perWeek - placed(x)) * 10) / 10) })).filter((x) => x.missing > 0)
    .sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.group.localeCompare(b.group) || a.subject.localeCompare(b.subject));
  const yearOk = !!(year && year.endDate && year.endDate >= today);
  const items = [
    { key: 'year', ok: yearOk, text: yearOk ? 'Academic year ' + year.name + ' is open' : 'The academic year has ended or is not set: add the new year first' },
    { key: 'conflicts', ok: !check.errors.length, text: check.errors.length ? check.errors.length + (check.errors.length === 1 ? ' problem blocks' : ' problems block') + ' publishing (see Conflicts)' : 'No clashes or rule problems' },
    { key: 'teacher', ok: !noTeacher, text: noTeacher ? noTeacher + (noTeacher === 1 ? ' lesson has' : ' lessons have') + ' no teacher' : 'Every lesson has a teacher' },
    { key: 'room', ok: !noRoom, text: noRoom ? noRoom + ' lessons need a lab or special room and have none' : 'Lessons that need a special room have one' },
    { key: 'empty', ok: !check.unfilled.length, warn: true, text: check.unfilled.length ? check.unfilled.length + (check.unfilled.length === 1 ? ' period is' : ' periods are') + ' empty (you can still publish)' : 'No empty periods' },
    { key: 'needs', ok: !queue.length, warn: true, text: queue.length ? queue.length + (queue.length === 1 ? ' weekly need is' : ' weekly needs are') + ' not fully placed' : (demand || []).length ? 'All weekly needs are placed' : 'No weekly needs set (Smart assign)' },
    { key: 'warnings', ok: !check.warnings.length, warn: true, text: check.warnings.length ? check.warnings.length + (check.warnings.length === 1 ? ' warning (it does not block)' : ' warnings (they do not block)') : 'No warnings' }];
  return { items, ready: items.every((i) => i.ok || i.warn), queue };
}
// ATS137: what changed between two versions, in words.
function versionDiff(A, B, names) {
  const tn = (id) => (names.teachers[id] || id || '—'); const sn = (id) => (names.subjects[id] || id || '—'); const gn = (id) => names.groups[id] || id; const out = []; const keys = new Set();
  for (const c of [A.cells || {}, B.cells || {}]) for (const [g, days] of Object.entries(c)) for (const [d, day] of Object.entries(days || {})) for (const s of Object.keys(day || {})) keys.add(g + '|' + d + '|' + s);
  for (const k of [...keys].sort()) { const [g, d, s] = k.split('|'); const a = (((A.cells || {})[g] || {})[d] || {})[s]; const b = (((B.cells || {})[g] || {})[d] || {})[s]; const where = gn(g) + ' · ' + (names.days[d] || d) + ' ' + s;
    if (!a && b) out.push({ kind: 'added', where, text: 'added ' + sn(b.subjectId) + ' with ' + tn(b.teacherId) }); else if (a && !b) out.push({ kind: 'removed', where, text: 'removed ' + sn(a.subjectId) + ' (' + tn(a.teacherId) + ')' });
    else { const ch = []; if (a.subjectId !== b.subjectId) ch.push(sn(a.subjectId) + ' → ' + sn(b.subjectId)); if (a.teacherId !== b.teacherId) ch.push(tn(a.teacherId) + ' → ' + tn(b.teacherId)); if ((a.room || '') !== (b.room || '')) ch.push('room ' + (a.room || 'none') + ' → ' + (b.room || 'none')); if ((a.assistantId || '') !== (b.assistantId || '')) ch.push('assistant ' + tn(a.assistantId) + ' → ' + tn(b.assistantId));
      if (ch.length) out.push({ kind: 'changed', where, text: ch.join(', ') }); } }
  const cfg = []; const ca = A.config || {}; const cb = B.config || {}; for (const k of ['periodCount', 'duration', 'workingDays', 'shifts', 'blocks', 'abWeeks', 'effectiveFrom']) if (JSON.stringify(ca[k]) !== JSON.stringify(cb[k])) cfg.push(k);
  return { changes: out, config: cfg, summary: { added: out.filter((x) => x.kind === 'added').length, removed: out.filter((x) => x.kind === 'removed').length, changed: out.filter((x) => x.kind === 'changed').length } };
}
// ATS139: the old tick-box grants, shown next to the timetable but never turned into periods. A grant becomes a teaching permission only when the
// owner picks the subject (or the school's grant already names it); time is never guessed.
function grantsReport({ grants, elig, groups }) {
  const T = (elig && elig.teachers) || {}; return (grants || []).map((g) => { const e = T[g.teacherId] || {}; const gr = groups.filter((x) => (g.groupIds || []).includes(x.id) || (g.className && x.className === g.className));
    const mapped = !!(g.subjectId && (e.subjects || []).includes(g.subjectId) && (!(e.levels || []).length || (e.levels || []).includes(g.className))); return { ...g, groups: gr.map((x) => x.name), mapped, needsSubject: !g.subjectId }; });
}
// ATS149: the stored versions are whole and in order, old dated changes still point at periods that exist, and the same check gives the same answer twice.
function integrity({ versions, activeVersion, overrides }) {
  const problems = []; const nums = versions.map((v) => v.version).sort((a, b) => a - b);
  for (let i = 0; i < nums.length; i++) if (nums[i] !== i + 1 && nums[0] === 1) { problems.push('Version ' + (i + 1) + ' is missing.'); break; }
  if (nums.length && nums[nums.length - 1] !== activeVersion) problems.push('The live version number (' + activeVersion + ') is not the newest stored one (' + nums[nums.length - 1] + ').');
  for (const v of versions) { if (!v.cells || !v.config) problems.push('Version ' + v.version + ' is incomplete.'); }
  let orphan = 0; for (const o of overrides || []) { if (!o.slotId || o.slotId.startsWith('M-')) continue; const v = E3().versionFor(versions, o.date); if (!v) continue; const g = (o.groupIds || [])[0]; if (!g) continue;
    const dk = E3().dayKeyFor(v.config, o.date); const { buildSlots } = S1(); if (!(buildSlots(v.config, g, dk).slots || []).some((s) => s.slotId === o.slotId)) orphan++; }
  if (orphan) problems.push(orphan + ' dated changes point at a period that no longer exists on that date (they are kept and shown in history).');
  return { versions: nums.length, activeVersion, overrides: (overrides || []).length, problems, ok: !problems.length };
}

module.exports = { weekKey, coverage, teacherLoad, workloadExceptions, subjectCoverage, plannedVsAttendance, substitutionAnalysis, absenceTrend, distribution, readiness, versionDiff, grantsReport, integrity };
