'use strict';
// School People and profiles: one list of students, teachers, principal and staff, and parents, and a full profile for each person.
// Read only: every tab is built from the records the school already keeps (students, enrollments, attendance, marks, homework,
// fees, staff attendance, leave, payroll, the document vault), so a profile can never disagree with the module it comes from.
// Who sees what is decided here, on the server:
//   owner, principal       everything
//   accountant, office     everything (fees and payroll included)
//   teacher                only students of classes they teach or are class teacher of; no fees, documents, guardian phones or staff pages
// Payroll, the document vault and check-ins are Elite modules: below Elite those tabs come back as { locked: 'elite' }.
const { attendanceSummary } = require('./student360');

const ROLES = ['owner', 'principal', 'accountant', 'office', 'teacher', 'staff'];
const FULL = ['owner', 'principal', 'accountant', 'office'];
const RANK = ['light', 'starter', 'elite', 'growth'];
const SCHOOL_RE = /^[a-z][a-z0-9-]{2,29}$/;
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const ROLE_NAME = { owner: 'School owner', principal: 'Principal', accountant: 'Fee office', office: 'Admission office', teacher: 'Teacher', staff: 'Staff' };
const rupees = (paise) => Math.round(Number(paise) || 0) / 100;

// Which plan the school is on for locking: trial, pending and older plans without a base plan open everything ('').
function tierOf(billing, price) {
  const b = billing || {};
  if (b.status === 'trial' || b.status === 'pending' || !b.plan) return '';
  if (RANK.includes(b.plan)) return b.plan;
  const based = price && price.basedOn; return RANK.includes(based) ? based : '';
}
const opens = (tier, need) => !tier || RANK.indexOf(tier) >= RANK.indexOf(need);

// 'demo-anita-das' -> 'Anita Das'; an ID that is not made of words -> 'Teacher' plus its last four characters (same as role-perms.js).
const readableId = (uid) => { const w = String(uid || '').replace(/^demo-/, '').split(/[-_]+/).filter(Boolean);
  return w.length > 1 && w.every((x) => /^[a-z]+$/i.test(x)) ? w.map((x) => x[0].toUpperCase() + x.slice(1)).join(' ') : 'Staff ' + String(uid || '').slice(-4); };
function makeSchoolPeople({ db, getAuth, bucket, HttpsError }) {
  const S = (id, p) => db.doc('schools/' + id + (p ? '/' + p : ''));
  const C = (id, name) => db.collection('schools/' + id + '/' + name);
  const bad = (m) => new HttpsError('invalid-argument', m);
  const rows = (q) => q.get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []);
  const one = (r) => r.get().then((d) => (d.exists ? { id: d.id, ...d.data() } : null)).catch(() => null);

  async function ctxOf(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const schoolId = String((request.data || {}).schoolId || '');
    if (!SCHOOL_RE.test(schoolId)) throw bad('Unknown school.');
    const m = await S(schoolId, 'members/' + request.auth.uid).get();
    if (!m.exists || m.data().active !== true || !ROLES.includes(m.data().role)) throw new HttpsError('permission-denied', 'You do not have access to this school.');
    const role = m.data().role;
    if (role === 'staff') throw new HttpsError('permission-denied', 'Your role cannot open profiles.');
    const [billing, price] = await Promise.all([one(S(schoolId, 'billing/main')), one(S(schoolId, 'billing/price'))]);
    let classes = null; // null = every class
    if (role === 'teacher') {
      const uid = request.auth.uid;
      const [links, ct] = await Promise.all([rows(C(schoolId, 'teacherClasses').where('uid', '==', uid)), rows(C(schoolId, 'classTeachers').where('teacherUid', '==', uid))]);
      classes = new Set([...links.map((x) => x.classId), ...ct.map((x) => x.id)].filter(Boolean));
    }
    return { schoolId, uid: request.auth.uid, role, full: FULL.includes(role), classes, tier: tierOf(billing, price) };
  }

  async function names(schoolId) {
    const [cls, secs, years] = await Promise.all([rows(C(schoolId, 'classes')), rows(C(schoolId, 'sections')), rows(C(schoolId, 'academicYears'))]);
    const year = years.find((y) => y.status === 'active') || [...years].sort((a, b) => (String(a.startDate) < String(b.startDate) ? 1 : -1))[0] || null;
    return { cls: new Map(cls.map((c) => [c.id, c.name || c.id])), secs: new Map(secs.map((s) => [s.id, s.name || s.id])), year, years };
  }
  async function users(uids) {
    const out = new Map(); const list = [...new Set(uids)].filter((u) => ID_RE.test(u));
    for (let i = 0; i < list.length; i += 100) {
      try { const r = await getAuth().getUsers(list.slice(i, i + 100).map((uid) => ({ uid }))); for (const u of r.users) out.set(u.uid, { name: u.displayName || '', email: u.email || '' }); } catch { /* names stay blank */ }
    }
    return out;
  }

  // ---- Lists ----
  async function listStudents(ctx) {
    const [students, n] = await Promise.all([rows(C(ctx.schoolId, 'students').limit(5000)), names(ctx.schoolId)]);
    const enr = n.year ? await rows(C(ctx.schoolId, 'enrollments').where('yearId', '==', n.year.id)) : [];
    const place = new Map(enr.map((e) => [e.studentId, e]));
    let items = students.map((s) => { const e = place.get(s.id) || {}; return { id: s.id, name: s.name || '', admissionNo: s.admissionNo || s.id, status: s.status || 'active',
      classId: e.classId || '', className: n.cls.get(e.classId) || '', section: n.secs.get(e.sectionId) || '', rollNo: e.rollNo || '', gender: s.gender || '',
      ...(ctx.full ? { guardianName: s.guardianName || '', guardianPhone: s.guardianPhone || '' } : {}) }; }); // Batch 56: the guardian column of the list, for the owner, principal and office only
    if (ctx.classes) items = items.filter((s) => ctx.classes.has(s.classId));
    items.sort((a, b) => String(a.className).localeCompare(String(b.className), 'en', { numeric: true }) || String(a.section).localeCompare(String(b.section)) || (Number(a.rollNo) || 0) - (Number(b.rollNo) || 0) || a.name.localeCompare(b.name));
    return { items, classes: [...n.cls.entries()].map(([id, name]) => ({ id, name })).filter((c) => !ctx.classes || ctx.classes.has(c.id)), year: n.year ? n.year.name || n.year.id : '' };
  }
  async function listStaff(ctx) {
    if (!ctx.full) throw new HttpsError('permission-denied', 'Only the owner, principal and office can see the staff list.');
    const members = await rows(C(ctx.schoolId, 'members'));
    const people = members.filter((m) => ROLES.includes(m.role));
    // A person with no sign-in name and no AZIZ profile is still shown by a name: the invitation's email, or a readable ID ('demo-anita-das' is
    // shown as 'Anita Das'), as the Role permissions screen already does (role-perms.js readableId). Never a blank card.
    const [who, profs, invs] = await Promise.all([users(people.map((m) => m.id)), Promise.all(people.map((m) => one(db.doc('teacherProfiles/' + m.id)))),
      Promise.all(people.map((m) => (m.inviteId && ID_RE.test(String(m.inviteId)) ? one(S(ctx.schoolId, 'invitations/' + m.inviteId)) : null)))]);
    const items = people.map((m, i) => { const u = who.get(m.id) || {}; const p = profs[i] || {}; const inv = invs[i] || {}; const email = u.email || m.email || inv.email || '';
      return { uid: m.id, role: m.role, roleName: ROLE_NAME[m.role] || m.role, active: m.active === true, name: p.fullName || u.name || m.name || inv.name || (email ? '' : readableId(m.id)), email,
        auid: m.auid || p.auid || '', verified: p.verificationStatus === 'verified', via: m.via || '' }; });
    items.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || (a.name || a.email).localeCompare(b.name || b.email));
    return { items };
  }
  async function listParents(ctx) {
    if (!ctx.full) throw new HttpsError('permission-denied', 'Only the owner, principal and office can see the parent list.');
    const [fam, students] = await Promise.all([rows(C(ctx.schoolId, 'familyAccess')), rows(C(ctx.schoolId, 'students').limit(5000))]);
    const sname = new Map(students.map((s) => [s.id, s.name || s.id])); const who = await users(fam.map((f) => f.id));
    const items = fam.map((f) => { const u = who.get(f.id) || {}; const kids = [f.studentId, ...(Array.isArray(f.extraStudentIds) ? f.extraStudentIds : [])].filter(Boolean);
      return { uid: f.id, name: u.name || '', email: u.email || '', relation: f.relation || '', active: f.active !== false, children: kids.map((id) => ({ id, name: sname.get(id) || id })) }; });
    items.sort((a, b) => (a.name || a.email).localeCompare(b.name || b.email));
    return { items };
  }

  // ---- Student profile ----
  async function student(ctx, studentId) {
    if (!ID_RE.test(studentId)) throw bad('Choose a student.');
    const s = await one(S(ctx.schoolId, 'students/' + studentId)); if (!s) throw new HttpsError('not-found', 'Unknown student.');
    const n = await names(ctx.schoolId);
    const by = (name, lim) => rows(C(ctx.schoolId, name).where('studentId', '==', studentId).limit(lim || 500));
    const [enr, att, marks, subs, leaves, beh, ach, certs, fam, photo, pickup] = await Promise.all([by('enrollments', 50), by('attendance', 2000), by('marks', 800), by('submissions', 300),
      by('studentLeaves', 100), by('behaviour', 200), by('achievements', 100), by('certificates', 50), by('familyAccess', 20), one(S(ctx.schoolId, 'studentPhotos/' + studentId)), by('pickupPeople', 20)]);
    enr.sort((a, b) => (String(a.yearId) < String(b.yearId) ? 1 : -1));
    const yearName = new Map(n.years.map((y) => [y.id, y.name || y.id]));
    const now = (n.year && enr.find((e) => e.yearId === n.year.id)) || enr[0] || {};
    if (ctx.classes && !ctx.classes.has(now.classId)) throw new HttpsError('permission-denied', 'This student is not in a class you teach.');
    const [exams, subjects, homework] = await Promise.all([rows(C(ctx.schoolId, 'exams')), rows(C(ctx.schoolId, 'subjects')),
      now.classId ? rows(C(ctx.schoolId, 'homework').where('classId', '==', now.classId).limit(60)) : Promise.resolve([])]);
    const examName = new Map(exams.map((e) => [e.id, e.name || e.id])); const subName = new Map(subjects.map((x) => [x.id, x.name || x.id]));
    const marksOut = marks.filter((m) => m.draft !== true).map((m) => ({ exam: examName.get(m.examId) || m.examId || '', subject: subName.get(m.subjectId) || m.subjectId || '', year: yearName.get(m.yearId) || m.yearId || '',
      score: m.score, max: m.maxMarks, percent: Number(m.maxMarks) > 0 && Number.isFinite(Number(m.score)) ? Math.round((Number(m.score) * 1000) / Number(m.maxMarks)) / 10 : null }));
    const scored = marksOut.filter((m) => m.percent !== null);
    const subBy = new Map(subs.map((x) => [x.homeworkId, x]));
    homework.sort((a, b) => (String(a.dueDate) < String(b.dueDate) ? 1 : -1));
    const out = {
      overview: { id: s.id, name: s.name || '', admissionNo: s.admissionNo || s.id, status: s.status || 'active', gender: s.gender || '', dob: s.dob || '',
        className: n.cls.get(now.classId) || '', section: n.secs.get(now.sectionId) || '', rollNo: now.rollNo || '', year: yearName.get(now.yearId) || '', auid: s.auid || '',
        photo: photo && typeof photo.photo === 'string' && photo.photo.length < 1100000 ? photo.photo : '' },
      attendance: attendanceSummary(att.map((a) => ({ status: a.status === 'leave' ? 'excused' : a.status, date: a.date }))),
      academics: { marks: marksOut, average: scored.length ? Math.round((scored.reduce((t, m) => t + m.percent, 0) / scored.length) * 10) / 10 : null },
      homework: homework.slice(0, 40).map((h) => { const x = subBy.get(h.id); return { title: h.title || '', subject: h.subject || subName.get(h.subjectId) || '', due: h.dueDate || '', submitted: !!x, submittedOn: x ? x.submittedOn || '' : '', feedback: x ? x.feedback || '' : '' }; }),
      behaviour: beh.map((b) => ({ date: b.date || '', kind: b.kind || '', note: b.note || '' })).sort((a, b) => (a.date < b.date ? 1 : -1)),
      achievements: ach.map((a) => ({ title: a.title || '', level: a.level || '', date: a.date || a.on || '' })),
      history: [...enr.map((e) => ({ date: yearName.get(e.yearId) || e.yearId, what: 'Class ' + (n.cls.get(e.classId) || e.classId || '') + (n.secs.get(e.sectionId) ? ' ' + n.secs.get(e.sectionId) : '') + (e.rollNo ? ', roll ' + e.rollNo : '') })),
        ...leaves.map((l) => ({ date: l.fromDate || '', what: 'Leave ' + (l.fromDate || '') + (l.toDate && l.toDate !== l.fromDate ? ' to ' + l.toDate : '') + ' (' + (l.status || 'asked') + ')' + (l.reason ? ': ' + l.reason : '') }))],
    };
    if (ctx.full) {
      const who = await users(fam.map((f) => f.id));
      out.guardian = { name: s.guardianName || '', phone: s.guardianPhone || '', email: s.guardianEmail || '', mother: s.motherName || '', emergency: s.emergencyPhone || '', address: s.address || '',
        logins: fam.map((f) => ({ name: (who.get(f.id) || {}).name || '', email: (who.get(f.id) || {}).email || '', relation: f.relation || '', active: f.active !== false })),
        pickup: pickup.map((p) => ({ name: p.name || '', relation: p.relation || '', phone: p.phone || '' })) };
      out.documents = { received: Array.isArray(s.docsReceived) ? s.docsReceived : [], previousSchool: s.previousSchool || '', tcNo: s.tcNo || '',
        certificates: certs.map((c) => ({ type: c.type || '', issuedOn: c.issuedOn || '' })) };
      const [sums, pays] = await Promise.all([by('finStudents', 20), by('payments', 300)]);
      const live = pays.filter((p) => !p.voided);
      out.fees = { years: sums.map((x) => ({ year: yearName.get(x.yearId) || x.yearId, billed: rupees(x.netPaise), paid: rupees(x.paidPaise), due: rupees(x.balancePaise), overdue: rupees(x.overduePaise) })),
        payments: live.map((p) => ({ date: p.date || p.paidOn || '', amount: Number(p.amount) || 0, receipt: p.receiptNo || p.id, method: p.method || p.mode || '' })).sort((a, b) => (a.date < b.date ? 1 : -1)),
        paidTotal: live.reduce((t, p) => t + (Number(p.amount) || 0), 0) };
    }
    return out;
  }

  // ---- Teacher, principal and staff profile ----
  async function staff(ctx, uid) {
    if (!ctx.full) throw new HttpsError('permission-denied', 'Only the owner, principal and office can open staff profiles.');
    if (!ID_RE.test(uid)) throw bad('Choose a person.');
    const m = await one(S(ctx.schoolId, 'members/' + uid)); if (!m || !ROLES.includes(m.role)) throw new HttpsError('not-found', 'Unknown person.');
    const n = await names(ctx.schoolId);
    const [who, prof, sp, links, ct, asg, att, leave, subjects] = await Promise.all([users([uid]), one(db.doc('teacherProfiles/' + uid)), one(S(ctx.schoolId, 'staffProfiles/' + uid)),
      rows(C(ctx.schoolId, 'teacherClasses').where('uid', '==', uid)), rows(C(ctx.schoolId, 'classTeachers').where('teacherUid', '==', uid)), one(S(ctx.schoolId, 'teacherAssignments/' + uid)),
      rows(C(ctx.schoolId, 'staffAttendance').where('staffUid', '==', uid).limit(1500)), rows(C(ctx.schoolId, 'leaveRequests').where('staffUid', '==', uid).limit(100)), rows(C(ctx.schoolId, 'subjects'))]);
    const u = who.get(uid) || {}; const p = prof || {};
    let photo = '';
    const hidden = p.visibility && p.visibility.photo === false; // Batch 21q: a teacher who hides their photo is respected
    if (!hidden && p.hasPhoto !== false && bucket) { try { const [buf] = await bucket().file('teacherPhotos/' + uid).download(); if (buf.length < 800000) { const png = buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])); photo = 'data:image/' + (png ? 'png' : 'jpeg') + ';base64,' + buf.toString('base64'); } } catch { /* no picture */ } }
    // Batch 21q: no teacher-profile photo? use the teacher's tuition photo, the same way coaching centres do.
    if (!photo && !hidden) { try { const mem = await rows(db.collection('memberships').where('uid', '==', uid).limit(10));
      for (const x of mem) { if (x.status !== 'active' || x.role !== 'owner' || typeof x.tenantId !== 'string') continue; const ph = await one(db.doc('institutions/' + x.tenantId + '/config/studioPhoto')); const d = ph ? String(ph.dataUrl || '') : '';
        if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(d) && d.length < 1100000) { photo = d; break; } } } catch { /* no tuition photo */ } }
    const subName = new Map(subjects.map((x) => [x.id, x.name || x.id]));
    const asgList = asg && Array.isArray(asg.assignments) ? asg.assignments : asg && asg.className ? [asg] : [];
    const st = { present: 0, absent: 0, late: 0, leave: 0 }; const months = new Map();
    for (const a of att) { if (st[a.status] === undefined) continue; st[a.status]++; const k = String(a.date).slice(0, 7); const x = months.get(k) || { month: k, present: 0, absent: 0, late: 0, leave: 0 }; x[a.status]++; months.set(k, x); }
    const counted = st.present + st.late + st.absent;
    const out = {
      overview: { uid, name: p.fullName || u.name || m.name || (u.email || m.email ? '' : readableId(uid)), email: u.email || m.email || '', role: m.role, roleName: ROLE_NAME[m.role] || m.role, active: m.active === true, auid: m.auid || p.auid || '',
        verified: p.verificationStatus === 'verified', via: m.via || '', phone: (sp && sp.phone) || '', address: (sp && sp.address) || '', emergency: sp && sp.emergencyName ? sp.emergencyName + (sp.emergencyPhone ? ' (' + sp.emergencyPhone + ')' : '') : '',
        qualification: p.highestQualification || '', subjects: Array.isArray(p.subjects) ? p.subjects : [], experience: p.experienceYears || '', photo },
      classes: { classTeacherOf: ct.map((c) => n.cls.get(c.id) || c.id), teaches: [...new Set(links.map((l) => n.cls.get(l.classId) || l.classId))],
        subjects: asgList.map((a) => ({ className: a.className || n.cls.get(a.classId) || '', subject: a.subject || subName.get(a.subjectId) || '' })) },
      attendance: { ...st, days: att.length, percent: counted ? Math.round(((st.present + st.late) * 1000) / counted) / 10 : null, months: [...months.values()].sort((a, b) => (a.month < b.month ? 1 : -1)) },
      leave: leave.map((l) => ({ from: l.fromDate || '', to: l.toDate || '', reason: l.reason || '', status: l.status || 'asked' })).sort((a, b) => (a.from < b.from ? 1 : -1)),
    };
    // Batch 21r: what this school added about the person. Only this school and the person (inside this school) see it; never their main teacher profile.
    const notes = await one(S(ctx.schoolId, 'teacherNotes/' + uid));
    out.placeNotes = { extra: notes && Array.isArray(notes.extra) ? notes.extra : [], canEdit: ['owner', 'principal'].includes(ctx.role), ownProfile: m.via === 'aziz-id' };
    if (opens(ctx.tier, 'elite')) {
      const [pay, docs, chk] = await Promise.all([rows(C(ctx.schoolId, 'payroll').where('staffUid', '==', uid).limit(60)), rows(C(ctx.schoolId, 'staffDocuments').where('staffId', '==', uid).limit(100)),
        rows(C(ctx.schoolId, 'staffCheckins').where('staffUid', '==', uid).limit(200))]);
      out.payroll = pay.map((x) => ({ month: x.month || '', basic: Number(x.basic) || 0, allowances: Number(x.allowances) || 0, deductions: Number(x.deductions) || 0, net: (Number(x.basic) || 0) + (Number(x.allowances) || 0) - (Number(x.deductions) || 0), paidOn: x.paidOn || '' })).sort((a, b) => (a.month < b.month ? 1 : -1));
      out.documents = docs.map((d) => ({ title: d.title || '', kind: d.kind || '', uploadedOn: d.uploadedOn || '', expiryOn: d.expiryOn || '' }));
      out.checkins = chk.map((c) => ({ date: c.date || '', kind: c.kind || '', status: c.status || '' })).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 60);
    } else { out.payroll = { locked: 'elite' }; out.documents = { locked: 'elite' }; out.checkins = { locked: 'elite' }; }
    return out;
  }

  function cleanExtra(list) {
    if (!Array.isArray(list) || list.length > 20) return { error: 'Add up to 20 details.' }; const out = [];
    for (const it of list) { const label = String((it && it.label) || '').trim().slice(0, 40); const value = String((it && it.value) || '').trim().slice(0, 300);
      if (!label && !value) continue; if (!label) return { error: 'Give each detail a name, for example Room or Staff number.' };
      out.push({ id: /^[A-Za-z0-9]{4,16}$/.test(String(it.id || '')) ? String(it.id) : require('crypto').randomBytes(5).toString('hex'), label, value }); }
    return { value: out };
  }
  async function handle(request) {
    const ctx = await ctxOf(request); const d = request.data || {};
    const base = { role: ctx.role, full: ctx.full, tier: ctx.tier || 'all' };
    if (d.action === 'list') {
      if (d.tab === 'students') return { ...base, ...(await listStudents(ctx)) };
      if (d.tab === 'staff') return { ...base, ...(await listStaff(ctx)) };
      if (d.tab === 'parents') return { ...base, ...(await listParents(ctx)) };
      throw bad('Unknown list.');
    }
    if (d.action === 'student') return { ...base, profile: await student(ctx, String(d.studentId || '')) };
    if (d.action === 'staff') return { ...base, profile: await staff(ctx, String(d.uid || '')) };
    // Batch 21r: the school adds, changes and deletes its own details about a person; the person reads what this school added about them.
    if (d.action === 'staffNotesSave') {
      if (!['owner', 'principal'].includes(ctx.role)) throw new HttpsError('permission-denied', 'Only the owner or the principal can add these details.');
      const uid = String(d.uid || ''); if (!ID_RE.test(uid)) throw bad('Choose a person.'); const m = await one(S(ctx.schoolId, 'members/' + uid)); if (!m || !ROLES.includes(m.role)) throw new HttpsError('not-found', 'Unknown person.');
      const e = cleanExtra(d.extra); if (e.error) throw bad(e.error);
      await S(ctx.schoolId, 'teacherNotes/' + uid).set({ extra: e.value, updatedAt: Date.now(), by: request.auth.uid });
      await db.collection('schools/' + ctx.schoolId + '/auditLog').add({ action: 'staff-notes-saved', target: uid, by: request.auth.uid, at: Date.now() }).catch(() => null);
      return { ...base, saved: true, extra: e.value };
    }
    if (d.action === 'myNotes') { const n = await one(S(ctx.schoolId, 'teacherNotes/' + request.auth.uid)); return { ...base, extra: n && Array.isArray(n.extra) ? n.extra : [] }; }
    throw bad('Unknown action.');
  }
  return { handle, ctxOf, tierOf };
}

module.exports = { makeSchoolPeople, tierOf, opens, ROLE_NAME, readableId };
