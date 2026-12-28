'use strict';
// Batch 67 (Role permissions, part A): one permission record and one checker for teachers, shared by schools and coaching centres.
//  Layer 1, the plan: a feature outside the plan stays locked for everyone (plan-modules.mjs on the screen, the usual server locks).
//  Layer 2, this file: the owner switches a feature off (or back on) for all teachers, and can make an exception for one teacher.
//  Layer 3, the scope: a school teacher still sees only their own classes and subjects, a coaching teacher only their own batches.
//           A switch never adds a class, a subject or a batch: those come only from Teacher Assignment and the batch itself.
// The default for every feature is ON, so a school or centre that never opens this screen keeps exactly today's access.
// Schools: schools/{id}/settings/rolePermissions { teacher: {key: bool}, byTeacher: {uid: {key: bool}} }, written only by the server
//          (the owner's callable). The database rules read it for the teacher's own writes (attendance, marks, homework and more).
// Coaching: institutions/{id}/config/teacherPermissions { teacher: {key: bool}, byTeacher: {teacherId: {key: bool}} }. The two old
//          switches (viewProfile, addNotes) keep their names, so every saved choice keeps working.

// School teacher screens (the section ids of the teacher dashboard). rules: true = the database rules also refuse the teacher's writes.
// Access Control PDF 02 Phase 06 (ACC031): the groups are the teacher dashboard's own categories (ui.mjs TEACHER_CATS). The 5th value says
// whether the screen has something to save, so the owner can choose View (open it, save nothing) as well as Manage or Off.
const SCHOOL_TEACHER = [
  ['attendance-mark', 'Daily Attendance', 'Teaching', true, true], ['exam-marks', 'Enter Marks', 'Teaching', true, true], ['teacher-homework', 'Homework', 'Teaching', true, true],
  ['teacher-assessments', 'Class Tests and Continuous Assessment', 'Teaching', true, true], ['teacher-submissions', 'Homework Submissions', 'Teaching', true, true],
  ['teacher-lessons', 'Lesson Plans', 'Teaching', true, true], ['teacher-materials', 'Study Materials', 'Teaching', true, true], ['teacher-studentleave', 'Student Leave (my class)', 'Teaching', true, true],
  ['teacher-live', 'Live Classes', 'Teaching', true, true],
  ['checkin', 'Check In and Out', 'My work', true, true], ['dispute', 'Missed Check-in', 'My work', true, true], ['my-attendance', 'My Attendance', 'My work', false, false],
  ['leave-request', 'Request Leave', 'My work', true, true], ['teacher-requests', 'Ask for Approval', 'My work', true, true], ['my-pay', 'My Pay and Details', 'My work', false, false],
  ['teacher-timetable', 'Timetable', 'School', false, false], ['teacher-cover', 'Cover Duties', 'School', false, false], ['teacher-calendar', 'School Calendar', 'School', false, false],
  ['teacher-notices', 'Notices', 'School', false, false],
];
const MANDATORY = [['my assignment', 'My Assignment', 'Teaching']]; // always on: it is the teacher's own home
// Coaching teacher screens and actions. server: the callable feature name that requireMember checks for a teacher.
const COACH_TEACHER = [
  ['attendance', 'Attendance', 'Classes'], ['timetable', 'Timetable', 'Classes'], ['exams', 'Examinations', 'Classes'], ['announcements', 'Announcements', 'Classes'],
  ['viewProfile', 'Student 360 (full student profile)', 'Students'], ['addNotes', 'Add notes to students', 'Students'],
];
const SCHOOL_KEYS = SCHOOL_TEACHER.map((x) => x[0]); const COACH_KEYS = COACH_TEACHER.map((x) => x[0]);
const KNOWN = new Set([...SCHOOL_KEYS, ...COACH_KEYS]);
const VIEWABLE = new Set(SCHOOL_TEACHER.filter((x) => x[4]).map((x) => x[0]));
// A stored value: true (Manage, also the default), 'view' (open, save nothing; only where there is something to save) or false (Off).
const okValue = (k, v) => v === true || v === false || (v === 'view' && VIEWABLE.has(k));
const ID = /^[A-Za-z0-9_-]{1,128}$/;

// Keeps only known keys with valid values.
function clean(input, keys) {
  const out = {}; const src = input && typeof input === 'object' ? input : {};
  for (const k of keys) if (okValue(k, src[k])) out[k] = src[k];
  return out;
}
// The level a teacher has: true (Manage), 'view' or false. Personal choice, then the setting for all teachers, then Manage.
function levelOf(doc, personId, key) {
  if (!KNOWN.has(key)) return false;
  const d = doc || {}; const mine = ((d.byTeacher || {})[personId] || {}); const role = d.teacher || {};
  if (okValue(key, mine[key])) return mine[key];
  if (okValue(key, role[key])) return role[key];
  return true;
}
// Saving is allowed only at Manage. The database rules make the same check (teacherFeatureOn).
const canWrite = (doc, personId, key) => levelOf(doc, personId, key) === true;
// Is this feature on for this teacher? The teacher's own exception wins, then the setting for all teachers, then ON.
// Access Control Phase 04 (ACC021): a name that is not one of the known switches is refused (fail closed), never ON.
// This decides only the owner's switch: the plan (plan-gate.js and the rules) and the class or batch scope are checked separately,
// so a personal "on" can never open a feature the plan locks or reach a class the teacher does not teach.
function allowed(doc, personId, key) { return levelOf(doc, personId, key) !== false; } // the screen opens (View or Manage)
// Everything for one person, with where each value comes from (for the screen).
function effective(doc, personId, keys) {
  const d = doc || {}; const mine = ((d.byTeacher || {})[personId] || {}); const role = d.teacher || {};
  return Object.fromEntries(keys.map((k) => [k, { on: allowed(d, personId, k), level: levelOf(d, personId, k), from: okValue(k, mine[k]) ? 'person' : okValue(k, role[k]) ? 'role' : 'default' }]));
}
// The next stored record after one save: scope 'role' replaces the setting for all teachers; scope 'person' replaces one teacher's
// exceptions (a value equal to the role's value is not stored, so the exception list stays short). reset: true removes the exceptions.
function nextRecord(cur, { scope, personId, perms, reset }, keys) {
  const d = { teacher: { ...((cur || {}).teacher || {}) }, byTeacher: { ...((cur || {}).byTeacher || {}) } };
  const p = clean(perms, keys);
  if (scope === 'role') { d.teacher = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== true)); return d; } // only Off and View are stored
  if (scope !== 'person' || !ID.test(String(personId || ''))) throw new Error('Choose a teacher.');
  if (reset) { delete d.byTeacher[personId]; return d; }
  const roleOn = (k) => (okValue(k, d.teacher[k]) ? d.teacher[k] : true);
  const diff = Object.fromEntries(Object.entries(p).filter(([k, v]) => v !== roleOn(k)));
  if (Object.keys(diff).length) d.byTeacher[personId] = diff; else delete d.byTeacher[personId];
  return d;
}
// Access Control Phase 04 (ACC022): a save may only name known switches with true or false. Anything else is refused, not dropped.
function checkPerms(perms, keys) {
  if (perms == null) return {};
  if (typeof perms !== 'object' || Array.isArray(perms)) throw new Error('Permissions must be a list of switches.');
  const bad = Object.entries(perms).filter(([k, v]) => !keys.includes(k) || !okValue(k, v)).map(([k]) => k);
  if (bad.length) throw new Error('Unknown or invalid permission (' + bad.slice(0, 3).join(', ') + ').');
  return clean(perms, keys);
}
// ACC023: what one save changed, as the teacher actually gets it (before and after), for the audit entry. Keys only, no personal data.
function changes(before, after, personId, keys) {
  const pid = personId || '\u0000';
  const out = { changed: [], before: {}, after: {} };
  for (const k of keys) {
    const a = levelOf(before, pid, k); const b = levelOf(after, pid, k);
    if (a !== b) { out.changed.push(k); out.before[k] = a; out.after[k] = b; }
  }
  return out;
}
const revisionOf = (doc) => (doc && Number.isInteger(doc.revision) ? doc.revision : 0);
const CONFLICT = 'Someone else changed these permissions a moment ago. They have been reloaded, so check them and save again.';

// A teacher with no name and no email (for example a sample teacher 'demo-anita-das') is shown as 'Anita Das', never just 'Teacher'.
const readableId = (uid) => { const w = String(uid || '').replace(/^demo-/, '').split(/[-_]+/).filter(Boolean); return w.length > 1 && w.every((x) => /^[a-z]+$/i.test(x)) ? w.map((x) => x[0].toUpperCase() + x.slice(1)).join(' ') : 'Teacher account ' + String(uid || '').slice(0, 8); };
const countOn = (doc, personId, keys) => keys.filter((k) => allowed(doc, personId, k)).length;

function makeRolePerms({ db, HttpsError, Timestamp, getAuth, requireOwner }) {
  const fail = (code, m) => new HttpsError(code, m);
  const ref = (schoolId) => db.doc('schools/' + schoolId + '/settings/rolePermissions');
  async function teachersOf(schoolId) {
    const q = await db.collection('schools/' + schoolId + '/members').where('role', '==', 'teacher').get();
    const list = q.docs.filter((d) => d.data().active === true).map((d) => ({ uid: d.id, email: String(d.data().email || ''), inviteId: String(d.data().inviteId || '') }));
    // Batch 67b: the same email the Teacher Assignment screen shows (from the invitation), when sign-in has none.
    const invites = await Promise.all(list.map((t) => (t.inviteId && ID.test(t.inviteId) ? db.doc('schools/' + schoolId + '/invitations/' + t.inviteId).get().catch(() => null) : null)));
    list.forEach((t, i) => { if (!t.email && invites[i] && invites[i].exists) t.email = String(invites[i].data().email || ''); });
    const names = new Map();
    try { if (list.length && getAuth) { const r = await getAuth().getUsers(list.slice(0, 100).map((t) => ({ uid: t.uid }))); for (const u of r.users) names.set(u.uid, { name: u.displayName || '', email: u.email || '' }); } } catch { /* names stay blank */ }
    const profs = await Promise.all(list.map((t) => db.doc('teacherProfiles/' + t.uid).get().catch(() => null)));
    return list.map((t, i) => { const u = names.get(t.uid) || {}; const p = profs[i] && profs[i].exists ? profs[i].data() : {}; return { uid: t.uid, name: String(p.fullName || u.name || ''), email: String(u.email || t.email || '') }; })
.map((t) => (t.name || t.email ? t : { ...t, name: readableId(t.uid) })).sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
  }
  async function view(schoolId) {
    const [snap, teachers] = await Promise.all([ref(schoolId).get(), teachersOf(schoolId)]);
    const d = snap.exists ? snap.data() : {};
    const pc = require('./acc-registry').summary().counts.teacher; // Light 5, Starter 10, Elite 19, Growth 20, from the registry (never typed in)
    return { kind: 'school', revision: revisionOf(d), planCounts: pc, mandatory: MANDATORY.map(([key, name, group]) => ({ key, name, group })),
      teacherFeatures: SCHOOL_TEACHER.map(([key, name, group, rules, levels]) => ({ key, name, group, rules, levels })), teacher: Object.fromEntries(SCHOOL_KEYS.map((k) => [k, levelOf({ teacher: d.teacher }, '', k)])),
      teachers: teachers.map((t) => ({ ...t, perms: effective(d, t.uid, SCHOOL_KEYS), on: countOn(d, t.uid, SCHOOL_KEYS), exceptions: Object.keys((d.byTeacher || {})[t.uid] || {}).length })) };
  }
  // ACC022: a personal "on" for a screen the school's plan does not include is refused (the plan always wins anyway).
  // Only a real new exception counts: switching a screen ON for one teacher while it is OFF for all teachers.
  async function planOpenKeys(schoolId) {
    const pg = require('./plan-gate'); const gate = (await pg.resolveSchoolPlan(db, schoolId)).gate;
    return new Set(SCHOOL_KEYS.filter((k) => pg.featureOpen(gate, 'school.teacher.' + k.replace(/[^a-z0-9]+/g, '-')).open));
  }
  const lockedGrants = (before, perms, open) => Object.entries(perms || {}).filter(([k, v]) => v !== false && !open.has(k) && levelOf({ teacher: (before || {}).teacher }, '', k) === false).map(([k]) => k);
  return {
    async handle(request) {
      const schoolId = await requireOwner(request); const data = request.data || {};
      if (data.action === 'get') return view(schoolId);
      if (data.action !== 'save') throw fail('invalid-argument', 'Unknown action.');
      if (!['role', 'person'].includes(data.scope)) throw fail('invalid-argument', 'Choose all teachers or one teacher.');
      let perms; try { perms = checkPerms(data.perms, SCHOOL_KEYS); } catch (e) { throw fail('invalid-argument', e.message); }
      // ACC019: an exception only for an active teacher of this school (the membership of this school, never another one).
      if (data.scope === 'person') {
        const pid = String(data.personId || ''); if (!ID.test(pid)) throw fail('invalid-argument', 'Choose a teacher.');
        const m = await db.doc('schools/' + schoolId + '/members/' + pid).get().catch(() => null);
        if (!m || !m.exists || m.data().role !== 'teacher' || m.data().active !== true) throw fail('invalid-argument', 'That teacher was not found or is not active.');
      }
      const open = data.scope === 'person' && !data.reset ? await planOpenKeys(schoolId) : null;
      if (!Number.isInteger(data.revision)) throw fail('failed-precondition', 'Reload the page and try again.');
      const auditRef = db.collection('schools/' + schoolId + '/auditLog').doc();
      // ACC022, ACC023: the revision check, the new record and its audit entry succeed or fail together.
      await db.runTransaction(async (tx) => {
        const cur = await tx.get(ref(schoolId)); const before = cur.exists ? cur.data() : {};
        const rev = revisionOf(before); if (data.revision !== rev) throw fail('aborted', CONFLICT);
        if (open) { const locked = lockedGrants(before, perms, open); if (locked.length) throw fail('failed-precondition', 'Not in your school plan (' + locked.map((k) => (SCHOOL_TEACHER.find((x) => x[0] === k) || [k, k])[1]).join(', ') + ').'); }
        let next; try { next = nextRecord(before, { ...data, perms }, SCHOOL_KEYS); } catch (e) { throw fail('invalid-argument', e.message); }
        const ch = changes(before, next, data.scope === 'person' ? data.personId : '', SCHOOL_KEYS);
        tx.set(ref(schoolId), { teacher: next.teacher, byTeacher: next.byTeacher, revision: rev + 1, updatedAt: Timestamp.now(), updatedBy: request.auth.uid });
        const off = (o) => Object.entries(o || {}).filter(([, v]) => v === false).map(([k]) => (SCHOOL_TEACHER.find((x) => x[0] === k) || [k, k])[1]);
        const detail = data.scope === 'role' ? 'All teachers: off ' + (off(next.teacher).join(', ') || 'nothing') : 'Teacher ' + data.personId + (data.reset ? ': exceptions removed' : ': ' + Object.keys(next.byTeacher[data.personId] || {}).length + ' exception(s)');
        tx.create(auditRef, { actor: request.auth.uid, action: 'save', target: 'rolePermissions', docId: 'rolePermissions', at: new Date().toISOString(), detail: detail.slice(0, 200),
          kind: 'permission-changed', scope: data.scope, personId: data.scope === 'person' ? data.personId : '', reset: data.reset === true,
          changed: ch.changed, before: ch.before, after: ch.after, revision: rev + 1, serverAt: Timestamp.now(), source: 'server' });
      });
      return view(schoolId);
    },
  };
}

module.exports = { readableId, SCHOOL_TEACHER, COACH_TEACHER, SCHOOL_KEYS, COACH_KEYS, KNOWN, VIEWABLE, MANDATORY, levelOf, canWrite, okValue, clean, checkPerms, changes, revisionOf, CONFLICT, allowed, effective, nextRecord, countOn, makeRolePerms };
