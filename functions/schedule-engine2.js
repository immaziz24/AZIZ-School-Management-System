'use strict';
// AZIZ Academic Scheduling, Mark 02 (ATS033-ATS069): teacher workload and availability, conflict checks, and the teacher-first smart assignment.
// Pure functions only (no database): schedule.js stores the data and calls these. The generator is deterministic (same input, same result):
// a bounded greedy search with a tested score. Hard rules are never relaxed; what cannot be placed is reported with the reason, never faked.
const S1 = () => require('./schedule'); // buildSlots, eligible, DAY_NAME, dayKeys (loaded lazily: schedule.js loads this file too)
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/; const DATE = /^\d{4}-\d{2}-\d{2}$/; const ID = /^[A-Za-z0-9_-]{1,60}$/;
const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const hhmm = (x) => String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0');
const intOrNull = (v, lo, hi) => (v === '' || v === null || v === undefined ? null : Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : NaN);
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const dayOf = (date) => ((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1; // 1 Monday ... 7 Sunday

// ---------- Phase 05: one teacher's limits, working pattern, availability, preferences, duties and leave ----------
function cleanWindow(w, needDay) { const d = Number(w && w.day); if (needDay && !(d >= 1 && d <= 7)) return { error: 'Choose a day for each time.' };
  if (!TIME.test(String(w && w.start || '')) || !TIME.test(String(w && w.end || ''))) return { error: 'Give a start and an end time.' }; if (m(w.end) <= m(w.start)) return { error: 'An end time must be after its start.' };
  return { value: { ...(d >= 1 && d <= 7 ? { day: d } : {}), start: w.start, end: w.end, ...(w.label !== undefined ? { label: str(w.label, 40) } : {}) } }; }
function cleanWorkload(v) {
  v = v || {}; const c = {};
  for (const [k, lo, hi, name] of [['maxDaily', 1, 14, 'daily periods'], ['maxWeekly', 1, 80, 'weekly periods'], ['maxDailyMin', 10, 900, 'daily teaching minutes'], ['maxWeeklyMin', 10, 4000, 'weekly teaching minutes'], ['maxConsecutive', 1, 12, 'periods in a row'], ['minGap', 0, 120, 'minutes between classes']]) {
    const x = intOrNull(v[k], lo, hi); if (Number.isNaN(x)) return { error: 'The limit for ' + name + ' must be a whole number from ' + lo + ' to ' + hi + ', or empty for no limit.' }; c[k] = x; } // ATS048-ATS053
  c.workDays = Array.isArray(v.workDays) ? [...new Set(v.workDays.map(Number))].filter((d) => d >= 1 && d <= 7).sort() : []; // ATS054 (empty = every working day)
  c.windows = []; for (const w of (Array.isArray(v.windows) ? v.windows : []).slice(0, 21)) { const r = cleanWindow(w, false); if (r.error) return r; c.windows.push(r.value); } // ATS055 (empty = any time; a window with a day applies to that day only)
  c.preferred = []; for (const w of (Array.isArray(v.preferred) ? v.preferred : []).slice(0, 7)) { const r = cleanWindow(w, false); if (r.error) return r; c.preferred.push(r.value); } // ATS056 (soft)
  c.duties = []; for (const w of (Array.isArray(v.duties) ? v.duties : []).slice(0, 30)) { const r = cleanWindow({ ...w, label: w && w.label }, true); if (r.error) return r; c.duties.push({ ...r.value, label: r.value.label || 'Duty' }); } // ATS058
  c.leave = []; for (const l of (Array.isArray(v.leave) ? v.leave : []).slice(0, 60)) { const from = String(l && l.from || ''); const to = String(l && l.to || from); if (!DATE.test(from) || !DATE.test(to) || to < from) return { error: 'Give each leave a from and to date.' }; c.leave.push({ from, to, reason: str(l.reason, 80) }); } // ATS057 (approved leave only)
  c.partTime = v.partTime === true;
  return { clean: c };
}
// Is [a,b) on this day inside the teacher's availability? Returns '' or the reason.
function availability(rec, day, a, b) {
  if (!rec) return '';
  if (rec.workDays && rec.workDays.length && !rec.workDays.includes(day)) return 'does not work on this day';
  const win = (rec.windows || []).filter((w) => !w.day || w.day === day);
  if ((rec.windows || []).length && !win.some((w) => m(w.start) <= a && b <= m(w.end))) return 'is not available at this time';
  const duty = (rec.duties || []).find((w) => w.day === day && a < m(w.end) && m(w.start) < b); if (duty) return 'has ' + (duty.label || 'a duty') + ' at this time';
  return '';
}
const preferredHit = (rec, day, a, b) => !!(rec && (rec.preferred || []).some((w) => (!w.day || w.day === day) && m(w.start) <= a && b <= m(w.end)));
// Leave dates (from today, the next `days` days) that fall on a weekday where the teacher has lessons: the dated occurrences that need cover.
function leaveImpact(rec, lessonsByDay, today, days = 30) {
  const out = []; if (!rec || !(rec.leave || []).length) return out; const end = new Date(Date.parse(today + 'T00:00:00Z') + days * 86400000).toISOString().slice(0, 10);
  for (const l of rec.leave) for (let t = Date.parse((l.from > today ? l.from : today) + 'T00:00:00Z'); t <= Date.parse((l.to < end ? l.to : end) + 'T00:00:00Z'); t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10); const n = (lessonsByDay.get(dayOf(date)) || []).length; if (n) out.push({ date, day: dayOf(date), lessons: n, reason: l.reason || 'leave' }); }
  return out;
}

// ---------- Real-time intervals of every planned lesson ----------
function intervals(config, cells, groups) {
  const byTeacher = new Map(); const slotsOf = new Map(); const { buildSlots, dayKeys } = S1(); const seenCombo = new Set();
  for (const g of groups) for (const d of dayKeys(config)) { const r = buildSlots(config, g.id, d); const slots = r.slots || []; slotsOf.set(g.id + '|' + d, slots);
    for (const s of slots) { if (s.kind !== 'period') continue; const c = (((cells || {})[g.id] || {})[d] || {})[s.slotId]; if (!c || !c.teacherId) continue;
      const who = [[c.teacherId, '']]; if (c.assistantId && c.assistantId !== c.teacherId && config.assistantCounts !== false) who.push([c.assistantId, 'assistant']); // ATS096
      for (const [k, role] of who) { if (c.combo) { const ck = k + '|' + d + '|' + c.combo + '|' + s.start; if (seenCombo.has(ck)) continue; seenCombo.add(ck); } // ATS088: a combined lesson counts once for its teacher
        if (!byTeacher.has(k)) byTeacher.set(k, new Map()); const days = byTeacher.get(k); if (!days.has(d)) days.set(d, []);
        days.get(d).push({ a: m(s.start), b: m(s.end), group: g, slotId: s.slotId, subjectId: c.subjectId, room: c.room || '', minutes: s.minutes, role, combo: c.combo || '' }); } } }
  for (const days of byTeacher.values()) for (const l of days.values()) l.sort((x, y) => x.a - y.a);
  return { byTeacher, slotsOf };
}
// ATS048-ATS053, ATS066: workload of one teacher (list of lessons per day) against the limits.
function workloadProblems(t, rec, days, DAY) {
  const out = []; if (!rec) return out; let wp = 0; let wm = 0;
  for (const [d, list] of days) { const p = list.length; const mins = list.reduce((a, x) => a + x.minutes, 0); wp += p; wm += mins;
    if (rec.maxDaily && p > rec.maxDaily) out.push({ type: 'workload', day: d, text: t.name + ' (' + t.ref + ') has ' + p + ' periods on ' + DAY[d] + '; the limit is ' + rec.maxDaily + '.' });
    if (rec.maxDailyMin && mins > rec.maxDailyMin) out.push({ type: 'workload', day: d, text: t.name + ' (' + t.ref + ') teaches ' + mins + ' minutes on ' + DAY[d] + '; the limit is ' + rec.maxDailyMin + '.' });
    let run = 1; for (let i = 1; i < list.length; i++) { const gap = list[i].a - list[i - 1].b; run = gap < 5 ? run + 1 : 1;
      if (rec.maxConsecutive && run > rec.maxConsecutive) { out.push({ type: 'workload', day: d, text: t.name + ' (' + t.ref + ') has more than ' + rec.maxConsecutive + ' periods in a row on ' + DAY[d] + ' (until ' + hhmm(list[i].b) + ').' }); break; }
      if (rec.minGap && list[i].group.id !== list[i - 1].group.id && gap < rec.minGap) { out.push({ type: 'workload', day: d, text: t.name + ' (' + t.ref + ') needs ' + rec.minGap + ' minutes between classes; ' + list[i - 1].group.name + ' ends ' + hhmm(list[i - 1].b) + ' and ' + list[i].group.name + ' starts ' + hhmm(list[i].a) + ' on ' + DAY[d] + '.' }); break; } } }
  if (rec.maxWeekly && wp > rec.maxWeekly) out.push({ type: 'workload', text: t.name + ' (' + t.ref + ') has ' + wp + ' periods in the week; the limit is ' + rec.maxWeekly + '.' });
  if (rec.maxWeeklyMin && wm > rec.maxWeeklyMin) out.push({ type: 'workload', text: t.name + ' (' + t.ref + ') teaches ' + wm + ' minutes in the week; the limit is ' + rec.maxWeeklyMin + '.' });
  return out;
}
// ATS059: periods and minutes against the limits, for every teacher (an unset limit shows as no limit, never as 0 %).
function utilisation(teachers, work, byTeacher) {
  return teachers.map((t) => { const rec = (work || {})[t.id] || {}; const days = byTeacher.get(t.id) || new Map(); let p = 0; let mins = 0; let maxDay = 0;
    for (const l of days.values()) { p += l.length; mins += l.reduce((a, x) => a + x.minutes, 0); maxDay = Math.max(maxDay, l.length); }
    return { teacherId: t.id, name: t.name, ref: t.ref, periods: p, minutes: mins, maxDayPeriods: maxDay, limitWeekly: rec.maxWeekly || null, limitWeeklyMin: rec.maxWeeklyMin || null, limitDaily: rec.maxDaily || null,
      percent: rec.maxWeekly ? Math.round((p * 1000) / rec.maxWeekly) / 10 : rec.maxWeeklyMin ? Math.round((mins * 1000) / rec.maxWeeklyMin) / 10 : null, days: [...days.keys()].sort() }; });
}
// ATS060-ATS069: every check beyond Mark 01's: availability, duties, workload, room double booking, a period that no longer exists, cross-place busy time.
function extraChecks({ config, cells, groups, teachers, work, busy, today, DAY }) {
  const errors = []; const warnings = []; const { byTeacher, slotsOf } = intervals(config, cells, groups); const tmap = new Map(teachers.map((t) => [t.id, t]));
  for (const g of groups) for (const k of Object.keys((cells || {})[g.id] || {})) { const d = Number(k); const ids = new Set((slotsOf.get(g.id + '|' + d) || []).filter((s) => s.kind === 'period').map((s) => s.slotId));
    for (const sid of Object.keys(cells[g.id][k] || {})) if (!S1().dayKeys(config).includes(d) || !ids.has(sid)) warnings.push({ type: 'gone', group: g.id, day: d, slotId: sid, text: g.name + ' ' + (DAY[d] || 'day ' + d) + ' ' + sid + ' no longer exists in the period setup; it is not part of the timetable.' }); } // ATS063
  const rooms = new Map();
  for (const [tid, days] of byTeacher) { const t = tmap.get(tid); if (!t) continue; const rec = (work || {})[tid];
    for (const [d, list] of days) for (const x of list) {
      const why = availability(rec, d, x.a, x.b); if (why) errors.push({ type: 'availability', group: x.group.id, day: d, slotId: x.slotId, teacherId: tid, text: t.name + ' (' + t.ref + ') ' + why + ': ' + x.group.name + ' ' + DAY[d] + ' ' + hhmm(x.a) + '-' + hhmm(x.b) + '.' }); // ATS065
      else if (rec && (rec.preferred || []).length && !preferredHit(rec, d, x.a, x.b)) warnings.push({ type: 'preference', group: x.group.id, day: d, slotId: x.slotId, text: t.name + ' prefers other times than ' + x.group.name + ' ' + DAY[d] + ' ' + hhmm(x.a) + '.' }); // ATS056
      const b = (busy || {})[tid] || []; if (b.some((y) => y.day === d && x.a < m(y.end) && m(y.start) < x.b)) errors.push({ type: 'elsewhere', group: x.group.id, day: d, slotId: x.slotId, teacherId: tid, text: t.name + ' (' + t.ref + ') teaches at another school or centre at ' + hhmm(x.a) + ' on ' + DAY[d] + '.' }); // ATS067 (times only)
      if (x.room) { const rk = x.room.toLowerCase() + '|' + d; if (!rooms.has(rk)) rooms.set(rk, []); rooms.get(rk).push(x); } }
    errors.push(...workloadProblems(t, rec, days, DAY).map((e) => ({ ...e, teacherId: tid }))); // ATS066
    for (const li of leaveImpact(rec, days, today)) warnings.push({ type: 'leave', teacherId: tid, day: li.day, text: t.name + ' (' + t.ref + ') is on leave on ' + li.date + ' (' + DAY[li.day] + '): ' + li.lessons + ' lesson' + (li.lessons === 1 ? '' : 's') + ' need cover.' }); } // ATS057
  // ATS085-ATS087, ATS097: rooms from the inventory, capacity against class size, labs for subjects that need one, time to move between rooms.
  const inv = new Map((config.rooms || []).map((r) => [r.name.toLowerCase(), r]));
  for (const [tid, days] of byTeacher) { const t = tmap.get(tid); if (!t) continue; for (const [d, list] of days) for (const x of list) { if (x.role) continue; const need = (config.subjectRooms || {})[x.subjectId]; const r = x.room ? inv.get(x.room.toLowerCase()) : null;
      if (need && (!r || r.kind !== need)) errors.push({ type: 'room', group: x.group.id, day: d, slotId: x.slotId, text: x.group.name + ' ' + DAY[d] + ' ' + x.slotId + ': this subject needs a ' + need + (x.room ? ', and ' + x.room + ' is not one' : '; choose one') + '.' });
      if (r && r.capacity && x.group.size && x.group.size > r.capacity) (config.capacityHard ? errors : warnings).push({ type: 'room', group: x.group.id, day: d, slotId: x.slotId, text: x.group.name + ' has ' + x.group.size + ' students but ' + r.name + ' holds ' + r.capacity + ' (' + DAY[d] + ' ' + x.slotId + ').' });
      if (x.room && inv.size && !r) warnings.push({ type: 'room', group: x.group.id, day: d, slotId: x.slotId, text: x.room + ' is not in your room list (' + x.group.name + ' ' + DAY[d] + ' ' + x.slotId + ').' }); }
    if (config.travelBuffer) for (const [d, list] of days) for (let i = 1; i < list.length; i++) { const p0 = list[i - 1]; const p1 = list[i]; if (p0.room && p1.room && p0.room.toLowerCase() !== p1.room.toLowerCase() && p1.a - p0.b < config.travelBuffer)
      errors.push({ type: 'availability', group: p1.group.id, day: d, slotId: p1.slotId, teacherId: tid, text: t.name + ' (' + t.ref + ') needs ' + config.travelBuffer + ' minutes to move from ' + p0.room + ' to ' + p1.room + ' on ' + DAY[d] + ' (' + hhmm(p0.b) + ' to ' + hhmm(p1.a) + ').' }); } }
  for (const list of rooms.values()) { list.sort((p, q) => p.a - q.a); for (let i = 1; i < list.length; i++) for (let j = 0; j < i; j++) if (list[j].a < list[i].b && list[i].a < list[j].b && list[j].group.id !== list[i].group.id && !(list[j].combo && list[j].combo === list[i].combo)) // ATS062
    errors.push({ type: 'room', group: list[i].group.id, day: 0, slotId: list[i].slotId, text: 'Room ' + list[i].room + ' is used by ' + list[j].group.name + ' and ' + list[i].group.name + ' at ' + hhmm(list[i].a) + '.' }); }
  return { errors, warnings, byTeacher, utilisation: utilisation(teachers, work, byTeacher) };
}

// ---------- Phase 04: teacher-first smart assignment ----------
// demand: [{ id, teacherId, subjectId, groupId, perWeek, priority }]. Only empty periods are used: whatever is already in the draft (and every locked period) stays.
// weights: { spread, balance, preferred, compact } 0..5. Returns { proposals, unmet, placed, needed, algorithm }.
function generate({ config, cells, groups, teachers, subjects, elig, work, busy, demand, scope, weights }) {
  const { eligible, DAY_NAME } = S1(); const W = { spread: 3, balance: 2, preferred: 2, compact: 1, ...(weights || {}) };
  const gmap = new Map(groups.map((g) => [g.id, g])); const tmap = new Map(teachers.map((t) => [t.id, t])); const smap = new Map(subjects.map((s) => [s.id, s]));
  const work0 = JSON.parse(JSON.stringify(cells || {})); const { byTeacher, slotsOf } = intervals(config, work0, groups);
  const occ = (tid, d) => { if (!byTeacher.has(tid)) byTeacher.set(tid, new Map()); const days = byTeacher.get(tid); if (!days.has(d)) days.set(d, []); return days.get(d); };
  const want = (demand || []).filter((x) => (!scope || !scope.teacherIds || !scope.teacherIds.length || scope.teacherIds.includes(x.teacherId)) && (!scope || !scope.groupIds || !scope.groupIds.length || scope.groupIds.includes(x.groupId)));
  // already placed lessons of the same teacher, subject and class count towards the demand (ATS037)
  const placedOf = (x) => { let n = 0; for (const d of S1().dayKeys(config)) for (const c of Object.values((work0[x.groupId] || {})[d] || {})) if (c.teacherId === x.teacherId && c.subjectId === x.subjectId) n++; return n; };
  const order = want.map((x, i) => ({ ...x, i })).sort((a, b) => (b.priority || 0) - (a.priority || 0) || a.i - b.i);
  const proposals = []; const unmet = []; let needed = 0; let placed = 0;
  for (const x of order) {
    const t = tmap.get(x.teacherId); const g = gmap.get(x.groupId); const sub = smap.get(x.subjectId); const rec = (work || {})[x.teacherId];
    if (!t || !g || !sub) { unmet.push({ demandId: x.id, missing: x.perWeek, text: 'A teacher, class or subject in this request no longer exists.', reasons: {} }); continue; }
    const e = eligible(elig, t.id, sub.id, g); let need = Math.max(0, (x.perWeek || 0) * (config.abWeeks && config.abWeeks.enabled ? 2 : 1) - placedOf(x)); needed += need; // Mark 03: with A/B weeks the template holds two weeks
    if (!e.ok) { if (need) unmet.push({ demandId: x.id, teacherId: t.id, groupId: g.id, subjectId: sub.id, missing: need, text: t.name + ' (' + t.ref + '): ' + e.note, reasons: { 'not eligible': need } }); continue; }
    const reasons = {}; const bump = (k) => { reasons[k] = (reasons[k] || 0) + 1; };
    while (need > 0) {
      let best = null;
      for (const d of S1().dayKeys(config)) { const slots = (slotsOf.get(g.id + '|' + d) || []).filter((s) => s.kind === 'period'); const mine = occ(t.id, d);
        const sameSubjectToday = slots.filter((s) => { const c = ((work0[g.id] || {})[d] || {})[s.slotId]; return c && c.subjectId === sub.id; }).length;
        for (const s of slots) { const c = ((work0[g.id] || {})[d] || {})[s.slotId]; if (c && (c.subjectId || c.teacherId)) { continue; } // only empty periods; a locked or filled one is never moved (ATS042)
          const a = m(s.start); const b = m(s.end);
          if (mine.some((y) => a < y.b && y.a < b)) { bump('teacher busy at that time'); continue; } // ATS060
          const av = availability(rec, d, a, b); if (av) { bump(av.replace(/^(has .*) at this time$/, 'duty at that time')); continue; } // ATS065, ATS058
          if (((busy || {})[t.id] || []).some((y) => y.day === d && a < m(y.end) && m(y.start) < b)) { bump('busy at another place'); continue; } // ATS067
          if (rec && rec.maxDaily && mine.length + 1 > rec.maxDaily) { bump('daily period limit'); continue; } // ATS048
          if (rec && rec.maxDailyMin && mine.reduce((p, y) => p + y.minutes, 0) + s.minutes > rec.maxDailyMin) { bump('daily minutes limit'); continue; } // ATS050
          let wp = 0; let wm = 0; for (const l of (byTeacher.get(t.id) || new Map()).values()) { wp += l.length; wm += l.reduce((p, y) => p + y.minutes, 0); }
          if (rec && rec.maxWeekly && wp + 1 > rec.maxWeekly) { bump('weekly period limit'); continue; } // ATS049
          if (rec && rec.maxWeeklyMin && wm + s.minutes > rec.maxWeeklyMin) { bump('weekly minutes limit'); continue; } // ATS051
          const trial = [...mine, { a, b, group: g, minutes: s.minutes }].sort((p, q) => p.a - q.a); let streak = 1; let bad = '';
          for (let i = 1; i < trial.length; i++) { const gap = trial[i].a - trial[i - 1].b; streak = gap < 5 ? streak + 1 : 1; if (rec && rec.maxConsecutive && streak > rec.maxConsecutive) bad = 'too many periods in a row'; if (rec && rec.minGap && trial[i].group.id !== trial[i - 1].group.id && gap < rec.minGap) bad = 'not enough time between classes'; }
          if (bad) { bump(bad); continue; } // ATS052, ATS053
          // soft score (lower is better): spread the subject over the week, balance the teacher's days, preferred times, fewer gaps
          const spread = sameSubjectToday * 10 * W.spread; const balance = mine.length * 2 * W.balance; const pref = rec && (rec.preferred || []).length ? (preferredHit(rec, d, a, b) ? 0 : 6 * W.preferred) : 0;
          const near = mine.length ? Math.min(...mine.map((y) => Math.abs(a - y.b) + Math.abs(y.a - b))) : 0; const compact = rec && rec.partTime ? Math.min(near, 240) / 30 * W.compact : 0;
          const score = spread + balance + pref + compact + d * 0.01 + a / 100000; // deterministic tie-break: earlier day, earlier time
          if (!best || score < best.score) best = { d, s, a, b, score, why: [sameSubjectToday ? 'same subject already that day' : 'subject spread over the week', mine.length ? mine.length + ' other periods that day' : 'free day for the teacher', pref ? 'outside preferred time' : rec && (rec.preferred || []).length ? 'preferred time' : ''].filter(Boolean).join(' · ') };
        } }
      if (!best) break;
      work0[g.id] = work0[g.id] || {}; work0[g.id][best.d] = work0[g.id][best.d] || {}; work0[g.id][best.d][best.s.slotId] = { subjectId: sub.id, teacherId: t.id };
      occ(t.id, best.d).push({ a: best.a, b: best.b, group: g, slotId: best.s.slotId, subjectId: sub.id, minutes: best.s.minutes }); occ(t.id, best.d).sort((p, q) => p.a - q.a);
      proposals.push({ demandId: x.id, groupId: g.id, groupName: g.name, day: best.d, dayName: DAY_NAME[best.d], slotId: best.s.slotId, time: best.s.start + '-' + best.s.end, teacherId: t.id, teacherName: t.name, teacherRef: t.ref, subjectId: sub.id, subject: sub.name, score: Math.round(best.score * 10) / 10, why: best.why });
      need--; placed++;
    }
    if (need > 0) { // ATS043, ATS044: say exactly what is missing and why, and offer other eligible teachers who are free in an empty period of this class
      const alt = []; for (const o of teachers) { if (o.id === t.id || !eligible(elig, o.id, sub.id, g).ok) continue; const orec = (work || {})[o.id];
        for (const d of S1().dayKeys(config)) { for (const s of (slotsOf.get(g.id + '|' + d) || []).filter((q) => q.kind === 'period')) { const c = ((work0[g.id] || {})[d] || {})[s.slotId]; if (c && (c.subjectId || c.teacherId)) continue;
          const a = m(s.start); const b = m(s.end); if ((byTeacher.get(o.id) || new Map()).get(d)?.some((y) => a < y.b && y.a < b) || availability(orec, d, a, b)) continue; alt.push({ teacherId: o.id, name: o.name, ref: o.ref, day: d, dayName: DAY_NAME[d], slotId: s.slotId, time: s.start + '-' + s.end }); break; }
          if (alt.length && alt[alt.length - 1].teacherId === o.id) break; } if (alt.length >= 3) break; }
      unmet.push({ demandId: x.id, teacherId: t.id, groupId: g.id, subjectId: sub.id, missing: need, text: g.name + ' · ' + sub.name + ': ' + need + ' of ' + x.perWeek + ' periods could not be placed for ' + t.name + ' (' + t.ref + ').', reasons, alternatives: alt });
    }
  }
  return { proposals, unmet, needed, placed, algorithm: 'greedy-v1' };
}
function cleanDemand(list, known) {
  const out = []; for (const x of (Array.isArray(list) ? list : []).slice(0, 300)) { const teacherId = String(x && x.teacherId || ''); const subjectId = String(x && x.subjectId || ''); const groupId = String(x && x.groupId || '');
    if (!known.t.has(teacherId) || !known.s.has(subjectId) || !known.g.has(groupId)) return { error: 'Choose a teacher, a subject and a class for each row.' };
    const perWeek = Number(x.perWeek); if (!Number.isInteger(perWeek) || perWeek < 1 || perWeek > 40) return { error: 'Periods each week must be 1 to 40.' };
    const priority = Number.isInteger(Number(x.priority)) ? Math.max(0, Math.min(3, Number(x.priority))) : 1;
    out.push({ id: ID.test(String(x.id || '')) ? String(x.id) : 'd' + out.length + '-' + teacherId.slice(-4), teacherId, subjectId, groupId, perWeek, priority }); }
  return { value: out };
}
module.exports = { cleanWorkload, availability, preferredHit, leaveImpact, intervals, workloadProblems, utilisation, extraChecks, generate, cleanDemand, dayOf };
