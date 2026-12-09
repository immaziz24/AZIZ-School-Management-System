'use strict';
// AZIZ One Mark 04 Phase 13 (ECO181 to ECO195): the unified calendar, server side.
// Nothing here is stored. The calendar is built from the records the institutions already keep, every time it is asked for, so a change to a
// timetable shows up on the next read (ECO189) and a membership that ended removes its schedule at once (ECO194).
//   School timetable      schools/{id}/timetable/{classId}_{day}_{period}      teacherUid, day 1 (Mon) to 7 (Sun), start, end  (ECO181)
//   Coaching timetable    institutions/{id}/sessions/{SS..}                    teacherId (the centre's own teacher record), weekday, startTime, endTime  (ECO182)
//   Tuition batches       institutions/{id}/batches/{BT..}                     days[], startTime, endTime  (ECO182)
// Only one new record: teacherCalendarSettings/{uid} (Functions only, no browser rule): shareAvailability and travelBufferMinutes (ECO188, ECO192).
const MS = require('./membership');

const TZ = 'Asia/Kolkata'; // every school and centre on the platform keeps India time (ECO183)
const DAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAYS = DAY_NAMES.slice(1);
const DEFAULT_BUFFER = 30; const MAX_BUFFER = 120;
const SCOPE_ID = /^[A-Za-z0-9_-]{1,60}$/;

const validTime = (s) => typeof s === 'string' && /^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(s);
const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const hhmm = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');

// ECO183: one shape for every source: ISO weekday number, minutes since midnight, and the zone. Bad records are skipped, never guessed.
function event(src, scope, scopeId, scopeName, kind, title, day, start, end, extra) {
  if (!Number.isInteger(day) || day < 1 || day > 7 || !validTime(start) || !validTime(end)) return null;
  const s = toMin(start); const e = toMin(end); if (e <= s) return null;
  return { src, scope, scopeId, scopeName: scopeName || '', kind, title: String(title || '').slice(0, 60), day, dayName: DAY_NAMES[day], start, end, startMin: s, endMin: e, minutes: e - s, tz: TZ, ...(extra || {}) };
}
const fromSchoolSlot = (id, d, sc) => event('school/' + sc.id + '/' + id, 'school', sc.id, sc.name, 'lesson', (d.subject || 'Lesson') + (d.className ? ' · ' + d.className : ''), Number(d.day), d.start, d.end, { period: d.period });
const fromSession = (id, d, ins, dayOf = WEEKDAYS) => event('session/' + ins.id + '/' + id, 'institution', ins.id, ins.name, 'class', (d.subject || 'Class') + (d.room ? ' · ' + d.room : ''), dayOf.indexOf(d.weekday) + 1, d.startTime, d.endTime);
const fromBatch = (id, d, ins) => (Array.isArray(d.days) ? d.days : []).map((w) => event('batch/' + ins.id + '/' + id + '/' + w, 'institution', ins.id, ins.name, 'batch', d.name || 'Batch', WEEKDAYS.indexOf(w) + 1, d.startTime, d.endTime)).filter(Boolean);

const sortEvents = (a) => a.slice().sort((x, y) => x.day - y.day || x.startMin - y.startMin || x.endMin - y.endMin || (x.src < y.src ? -1 : 1));

// ECO187, ECO188: two events clash when they overlap by even one minute. A lesson that ends exactly when the next starts does not clash.
// Between two DIFFERENT institutions the teacher also needs travel time: a gap shorter than the buffer is reported as a tight change.
function findConflicts(events, buffer = DEFAULT_BUFFER) {
  const out = []; const by = {}; for (const e of events) (by[e.day] = by[e.day] || []).push(e);
  for (const day of Object.keys(by)) {
    const list = by[day].slice().sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
    for (let i = 0; i < list.length; i += 1) for (let j = i + 1; j < list.length; j += 1) {
      const a = list[i]; const b = list[j]; const different = a.scopeId !== b.scopeId;
      if (b.startMin >= a.endMin + (different ? buffer : 0)) { if (b.startMin >= a.endMin + buffer) break; continue; }
      if (b.startMin < a.endMin) out.push({ type: 'overlap', day: Number(day), dayName: DAY_NAMES[day], a: a.src, b: b.src, aTitle: a.title, bTitle: b.title, aScope: a.scopeName, bScope: b.scopeName, minutes: Math.min(a.endMin, b.endMin) - b.startMin });
      else if (different) out.push({ type: 'travel', day: Number(day), dayName: DAY_NAMES[day], a: a.src, b: b.src, aTitle: a.title, bTitle: b.title, aScope: a.scopeName, bScope: b.scopeName, gapMinutes: b.startMin - a.endMin, neededMinutes: buffer });
    }
  }
  return out;
}

// ECO190, ECO191: busy and free only. Merged intervals per weekday; no title, no institution, no class, nothing that says where or what.
function busyFree(events) {
  const days = []; for (let d = 1; d <= 7; d += 1) {
    const list = events.filter((e) => e.day === d).sort((a, b) => a.startMin - b.startMin); const busy = [];
    for (const e of list) { const last = busy[busy.length - 1]; if (last && e.startMin <= last.endMin) last.endMin = Math.max(last.endMin, e.endMin); else busy.push({ startMin: e.startMin, endMin: e.endMin }); }
    days.push({ day: d, dayName: DAY_NAMES[d], busy: busy.map((b) => ({ start: hhmm(b.startMin), end: hhmm(b.endMin) })) });
  }
  return { tz: TZ, days };
}

// ECO195: weekly teaching time, in whole minutes. Per institution, per weekday and in total.
function workload(events) {
  const per = {}; let total = 0;
  for (const e of events) { const k = e.scopeId; per[k] = per[k] || { scope: e.scope, scopeId: k, scopeName: e.scopeName, minutes: 0, sessions: 0, byDay: [0, 0, 0, 0, 0, 0, 0] }; per[k].minutes += e.minutes; per[k].sessions += 1; per[k].byDay[e.day - 1] += e.minutes; total += e.minutes; }
  return { tz: TZ, totalMinutes: total, perScope: Object.values(per).sort((a, b) => (a.scopeName < b.scopeName ? -1 : 1)) };
}

const cleanSettings = (d) => {
  const out = {}; if (d && Object.prototype.hasOwnProperty.call(d, 'shareAvailability')) { if (typeof d.shareAvailability !== 'boolean') return { error: 'Choose on or off.' }; out.shareAvailability = d.shareAvailability; }
  if (d && Object.prototype.hasOwnProperty.call(d, 'travelBufferMinutes')) { const n = d.travelBufferMinutes; if (!Number.isInteger(n) || n < 0 || n > MAX_BUFFER) return { error: 'Travel time must be a whole number of minutes from 0 to ' + MAX_BUFFER + '.' }; out.travelBufferMinutes = n; }
  return Object.keys(out).length ? { clean: out } : { error: 'Nothing to change.' };
};

function makeCalendarApi({ db, gate, requireMember, HttpsError, logger, clock = () => Date.now() }) {
  async function limit(uid, bucket) {
    let r; try { r = await gate.takeRate('user:' + uid, bucket); } catch { throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); }
    if (!r.ok) { const m = Math.max(1, Math.ceil((r.retryAfterMs || 60000) / 60000)); throw new HttpsError('resource-exhausted', 'Too many requests. Try again in about ' + m + ' minute' + (m === 1 ? '' : 's') + '.'); }
  }
  const needUser = (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  const settingsOf = async (uid) => { const s = await db.doc('teacherCalendarSettings/' + uid).get(); const d = s.exists ? s.data() : {}; return { shareAvailability: d.shareAvailability === true, travelBufferMinutes: Number.isInteger(d.travelBufferMinutes) ? d.travelBufferMinutes : DEFAULT_BUFFER }; };

  // ECO181, ECO182, ECO194: the places this teacher works right now, and only those. A membership that ended, was archived or is suspended contributes nothing.
  async function placesOf(uid) {
    const now = clock(); const places = new Map();
    const mems = await db.collection('identityMemberships').where('uid', '==', uid).limit(100).get();
    for (const m of mems.docs) if (MS.isLive(m.data(), now)) places.set(m.data().scopeId, { scope: m.data().scope, id: m.data().scopeId, type: m.data().type || '', role: m.data().role });
    const old = await db.collection('memberships').where('uid', '==', uid).limit(50).get(); // centres and tuition accounts that existed before AZIZ One
    for (const m of old.docs) if (m.data().status === 'active' && !places.has(m.data().tenantId)) places.set(m.data().tenantId, { scope: 'institution', id: m.data().tenantId, type: '', role: m.data().role, teacherId: m.data().teacherId || '' });
    return places;
  }
  async function eventsOf(uid) {
    const places = await placesOf(uid); const events = [];
    for (const p of places.values()) {
      if (p.scope === 'school') {
        const sc = await db.doc('schools/' + p.id).get(); if (!sc.exists) continue; const meta = { id: p.id, name: String(sc.data().name || '') };
        const slots = await db.collection('schools/' + p.id + '/timetable').where('teacherUid', '==', uid).limit(300).get();
        for (const d of slots.docs) { const e = fromSchoolSlot(d.id, d.data(), meta); if (e) events.push(e); }
        continue;
      }
      const ins = await db.doc('institutions/' + p.id).get(); if (!ins.exists || ins.data().status !== 'active') continue; const meta = { id: p.id, name: String(ins.data().name || '') }; const type = ins.data().type;
      if (type === 'tuition' && p.role === 'owner') { const bs = await db.collection('institutions/' + p.id + '/batches').where('status', '==', 'active').limit(100).get(); for (const d of bs.docs) events.push(...fromBatch(d.id, d.data(), meta)); continue; }
      if (type !== 'coaching') continue;
      const ids = new Set(); if (p.teacherId) ids.add(p.teacherId);
      const recs = await db.collection('institutions/' + p.id + '/teachers').where('linkedUid', '==', uid).limit(5).get(); recs.docs.forEach((d) => ids.add(d.id)); // a hand-added record linked to this AZIZ ID
      const recs2 = await db.collection('institutions/' + p.id + '/teachers').where('uid', '==', uid).limit(5).get(); recs2.docs.forEach((d) => ids.add(d.id));
      for (const tid of ids) { const ss = await db.collection('institutions/' + p.id + '/sessions').where('teacherId', '==', tid).limit(300).get(); for (const d of ss.docs) { const e = fromSession(d.id, d.data(), meta); if (e) events.push(e); } }
    }
    const seen = new Set(); return sortEvents(events.filter((e) => (seen.has(e.src) ? false : seen.add(e.src))));
  }
  const versionOf = (events) => require('crypto').createHash('sha256').update(events.map((e) => [e.src, e.day, e.start, e.end].join('|')).join(';')).digest('hex').slice(0, 16);

  // The teacher's own calendar: everything, the clashes, the tight changes between places, and the weekly hours. ECO189: computed fresh each time.
  async function teacherCalendar(request) {
    const uid = needUser(request); await limit(uid, 'teacher-calendar');
    const [events, st] = await Promise.all([eventsOf(uid), settingsOf(uid)]);
    return { tz: TZ, version: versionOf(events), events, conflicts: findConflicts(events, st.travelBufferMinutes), workload: workload(events), settings: st };
  }
  async function settingsGet(request) { const uid = needUser(request); await limit(uid, 'teacher-calendar'); return settingsOf(uid); }
  async function settingsSet(request) { // ECO192: only the teacher changes who may see their free time
    const uid = needUser(request); await limit(uid, 'teacher-calendar'); const c = cleanSettings(request.data || {}); if (c.error) throw new HttpsError('invalid-argument', c.error);
    await db.runTransaction(async (tx) => { const ref = db.doc('teacherCalendarSettings/' + uid); const s = await tx.get(ref); tx.set(ref, { ...(s.exists ? s.data() : {}), ...c.clean, updatedAtMs: clock() }); });
    return settingsOf(uid);
  }

  // The institution side. The caller must be the owner of the centre or an owner or principal of the school, and the teacher must hold a live place THERE.
  async function instScope(request) { const uid = needUser(request); const data = request.data || {}; const ctx = await requireMember(request, data, ['owner']); return { uid, scope: 'institution', scopeId: ctx.tenantId, data }; }
  async function schoolScope(request) {
    const uid = needUser(request); const data = request.data || {}; const schoolId = typeof data.schoolId === 'string' ? data.schoolId : ''; if (!SCOPE_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + schoolId + '/members/' + uid).get();
    if (!m.exists || m.data().active !== true || !['owner', 'principal'].includes(m.data().role)) throw new HttpsError('permission-denied', 'Only a school owner or principal can see this.');
    return { uid, scope: 'school', scopeId: schoolId, data };
  }
  async function memberTeacher(c) { // the same answer for an unknown ID, an ID that is not a teacher and a teacher who is not here, so this cannot be used to look people up
    const auid = typeof c.data.auid === 'string' ? c.data.auid.trim().toUpperCase() : ''; const NO = new HttpsError('not-found', 'That teacher is not part of this institution.');
    if (!/^TCH[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{9}$/.test(auid)) throw NO;
    const reg = await db.doc('auidRegistry/' + auid).get(); if (!reg.exists || reg.data().type !== 'teacher' || reg.data().status !== 'active') throw NO;
    const tuid = reg.data().uid; const m = await db.doc('identityMemberships/' + tuid + '_' + c.scopeId).get();
    if (!m.exists || !MS.isLive(m.data(), clock())) throw NO;
    return tuid;
  }
  const availabilityOf = (s) => async (request) => {
    const c = await s(request); await limit(c.uid, 'teacher-calendar'); const tuid = await memberTeacher(c); const st = await settingsOf(tuid);
    if (!st.shareAvailability) return { shared: false }; // ECO192: nothing at all unless the teacher switched sharing on
    return { shared: true, ...busyFree(await eventsOf(tuid)) };
  };
  const workloadOf = (s) => async (request) => {
    const c = await s(request); await limit(c.uid, 'teacher-calendar'); const tuid = await memberTeacher(c);
    const mine = (await eventsOf(tuid)).filter((e) => e.scopeId === c.scopeId); // ECO195: only the hours worked here; other employers never appear, not even as a total
    return workload(mine);
  };
  return { teacherCalendar, teacherCalendarSettingsGet: settingsGet, teacherCalendarSettingsSet: settingsSet,
    institutionTeacherAvailability: availabilityOf(instScope), schoolTeacherAvailability: availabilityOf(schoolScope), institutionTeacherWorkload: workloadOf(instScope), schoolTeacherWorkload: workloadOf(schoolScope) };
}

module.exports = { TZ, DAY_NAMES, DEFAULT_BUFFER, MAX_BUFFER, event, fromSchoolSlot, fromSession, fromBatch, findConflicts, busyFree, workload, cleanSettings, makeCalendarApi };
