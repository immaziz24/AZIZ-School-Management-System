'use strict';
// Phase 06: the Student 360 profile. One read builds every tab from the records that already exist; nothing is copied or duplicated,
// so the profile can never disagree with Fees, Attendance or Exams. New records here: notes, guardian contacts, document register, certificates.
// Never store ID numbers (Aadhaar, passport and so on): the register only notes WHAT was received.
const crypto = require('crypto');
const CHANNELS = ['call', 'whatsapp', 'sms', 'email', 'visit', 'other']; const NOTE_KINDS = ['private', 'observation'];
const DOC_TYPES = ['Birth certificate', 'Previous school leaving certificate', 'Previous marksheet', 'Address proof', 'Photograph', 'Guardian ID seen', 'Other'];
const DOC_STATUS = ['received', 'pending', 'returned']; const CERT_TYPES = { bonafide: 'Bonafide certificate', leaving: 'Leaving certificate', completion: 'Course completion certificate', feeclear: 'No-dues certificate' };
const LIFE = { pause: 'Paused', leave: 'Leave started', resume: 'Resumed', discontinue: 'Discontinued', archive: 'Archived', restore: 'Restored' };
const KIND_WORD = { promote: 'Promoted', repeat: 'Repeating class', graduate: 'Graduated', 'not-continuing': 'Not continuing', transfer: 'Transferred' };
const ADJ = { discount: 'Discount given', waiver: 'Fee waived', adjust: 'Fee amount changed', 'discount-set': 'Monthly discount set', 'opening-balance': 'Opening balance added', installments: 'Installments set' };
const ms = (t) => (t && t.toMillis ? t.toMillis() : 0); const dayOf = (t) => (ms(t) ? new Date(ms(t) + 330 * 60000).toISOString().slice(0, 10) : '');

// Attendance share: present and late count as attended; excused days are left out of the count.
function attendanceSummary(rows) {
  const t = { present: 0, absent: 0, late: 0, excused: 0 }; const months = new Map();
  for (const r of rows) { if (t[r.status] === undefined) continue; t[r.status]++; const m = String(r.date).slice(0, 7); const x = months.get(m) || { month: m, present: 0, absent: 0, late: 0, excused: 0 }; x[r.status]++; months.set(m, x); }
  const counted = t.present + t.late + t.absent; return { ...t, days: rows.length, percent: counted ? Math.round(((t.present + t.late) * 1000) / counted) / 10 : null, months: [...months.values()].sort((a, b) => (a.month < b.month ? 1 : -1)) };
}
function examSummary(items) { const scored = items.filter((x) => x.percent !== null); return { items, average: scored.length ? Math.round((scored.reduce((a, x) => a + x.percent, 0) / scored.length) * 10) / 10 : null, taken: scored.length, absent: items.length - scored.length }; }

function makeStudent360({ db, HttpsError, Timestamp, text, validDate, todayIST, newId, studentIdRe, statement, canReach }) {
  const bad = (m) => new HttpsError('invalid-argument', m); const refuse = (m) => new HttpsError('failed-precondition', m);
  const sid = (v) => { const x = text(v, 30); if (!studentIdRe.test(x)) throw bad('Choose a student.'); return x; };
  const noIds = (...vals) => { if (vals.some((v) => /\d[\d\s-]{9,}\d/.test(String(v || '')))) throw bad('Do not type ID or phone numbers here. Only note what was received or said.'); };
  const mine = async (ctx, id) => { const s = await ctx.doc('students/' + id).get(); if (!s.exists) throw new HttpsError('not-found', 'Unknown student.'); return s; };
  const by = (ctx, col, id, lim) => ctx.col(col).where('studentId', '==', id).limit(lim || 400).get().then((q) => q.docs.map((d) => ({ id: d.id, ...d.data() })));

  return {
    // Search for the student to open. A teacher only finds students in batches they reach.
    async find(ctx, data) {
      const q = text(data.q, 60).toLowerCase(); const snap = await ctx.col('students').limit(600).get(); const cache = new Map(); const items = [];
      for (const d of snap.docs) { const x = d.data(); if (q && !(String(x.name || '').toLowerCase().includes(q) || String(x.guardianName || '').toLowerCase().includes(q) || d.id.toLowerCase().includes(q) || (ctx.role === 'owner' && String(x.guardianMobile || '').includes(q)))) continue;
        if (ctx.role !== 'owner') { const k = x.batchId || ''; if (!cache.has(k)) cache.set(k, canReach ? await canReach(ctx, x) : false); if (!cache.get(k)) continue; }
        items.push({ id: d.id, name: x.name, className: x.className || '', status: x.status || '' }); if (items.length >= (q ? 15 : 300)) break; } // Batch 21s: an empty search lists everyone this person may open
      return { items: items.sort((a, b) => (String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : 1)) };
    },
    async profile(ctx, data) {
      const studentId = sid(data.studentId); const today = todayIST(); const s0 = await mine(ctx, studentId); const st = s0.data(); const owner = ctx.role === 'owner';
      if (!owner && !(canReach && (await canReach(ctx, st)))) throw new HttpsError('permission-denied', 'This student is not in your batch.');
      const [life, promos, enr, sessions, att, marks, notes, comms, docs, certs, audits, stmt, same] = await Promise.all([
        ctx.col('students/' + studentId + '/lifecycle').limit(200).get().then((q) => q.docs.map((d) => ({ id: d.id, ...d.data() }))), by(ctx, 'promotions', studentId, 200), by(ctx, 'sessionEnrollments', studentId, 80),
        ctx.col('sessions').limit(60).get().then((q) => q.docs.map((d) => ({ id: d.id, ...d.data() }))), by(ctx, 'attendance', studentId, 3000), by(ctx, 'marks', studentId, 400), by(ctx, 'studentNotes', studentId, 300), by(ctx, 'studentComms', studentId, 300),
        by(ctx, 'studentDocs', studentId, 100), by(ctx, 'certificates', studentId, 100), by(ctx, 'audit', studentId, 200), statement(ctx, { studentId }),
        st.guardianMobile ? ctx.col('students').where('guardianMobile', '==', st.guardianMobile).limit(30).get().then((q) => q.docs) : Promise.resolve([])]);
      const batchIds = [...new Set([st.batchId, ...promos.flatMap((p) => [p.fromBatchId, p.toBatchId]), ...enr.map((e) => e.batchId)].filter(Boolean))].slice(0, 30);
      const examIds = [...new Set(marks.map((m) => m.examId))].slice(0, 100);
      const [bs, es] = await Promise.all([Promise.all(batchIds.map((b) => ctx.doc('batches/' + b).get())), Promise.all(examIds.map((e) => ctx.doc('exams/' + e).get()))]);
      const bname = Object.fromEntries(bs.filter((b) => b.exists).map((b) => [b.id, b.data().name])); const bn = (id) => (id ? bname[id] || 'Removed batch' : 'No batch');
      const exam = Object.fromEntries(es.filter((e) => e.exists).map((e) => [e.id, e.data()])); const sname = Object.fromEntries(sessions.map((x) => [x.id, x.name]));
      const actor = (u) => (u ? (u === ctx.uid ? 'You' : 'Staff') : '');
      // 060
      const ps = promos.filter((p) => p.status === 'applied' || p.status === 'reversed').sort((a, b) => ms(a.createdAt) - ms(b.createdAt));
      const classHistory = ps.map((p) => ({ on: p.on || dayOf(p.createdAt), what: KIND_WORD[p.kind] || p.kind, fromClass: p.fromClass, toClass: p.toClass, fromBatch: bn(p.fromBatchId), toBatch: bn(p.toBatchId), subjectsFrom: p.fromSubjects || [], subjectsTo: p.toSubjects || [], status: p.status, session: sname[p.toSessionId] || sname[p.fromSessionId] || '' }));
      const joinedAs = ps.length ? { className: ps[0].fromClass, batch: bn(ps[0].fromBatchId), subjects: ps[0].fromSubjects || [] } : { className: st.className, batch: bn(st.batchId), subjects: st.subjects || [] };
      // 059
      const enrollments = enr.map((e) => ({ session: sname[e.sessionId] || e.sessionId, sessionId: e.sessionId, className: e.className || '', batch: bn(e.batchId), status: e.status, outcome: e.outcome || '', promotedFrom: sname[e.promotedFrom] || '' })).sort((a, b) => (a.session < b.session ? 1 : -1));
      // 062
      const exams = examSummary(marks.map((m) => { const e = exam[m.examId] || {}; const pc = typeof m.marks === 'number' && e.maxMarks > 0 ? Math.round((m.marks * 1000) / e.maxMarks) / 10 : null;
        return { examId: m.examId, name: e.name || 'Exam', subject: e.subject || '', date: e.date || '', maxMarks: e.maxMarks || 0, marks: typeof m.marks === 'number' ? m.marks : null, percent: pc }; }).sort((a, b) => (a.date < b.date ? 1 : -1)));
      // 064
      const lifecycle = life.map((e) => ({ type: e.type, what: LIFE[e.type] || e.type, on: e.effectiveDate || '', recorded: dayOf(e.createdAt) || dayOf(e.at), reason: e.reason || '', note: e.note || '', status: e.status || 'applied', actor: actor(e.by || e.createdBy) })).sort((a, b) => (a.on < b.on ? 1 : -1));
      // 058
      const T = [{ on: st.joiningDate || dayOf(st.createdAt), recorded: dayOf(st.createdAt), actor: actor(st.createdBy), kind: 'joined', title: 'Joined', detail: (st.className || '') + (st.batchId ? ' · ' + bn(st.batchId) : '') }];
      for (const e of lifecycle) T.push({ on: e.on, recorded: e.recorded, actor: e.actor, kind: 'lifecycle', title: e.what + (e.status === 'cancelled' ? ' (cancelled)' : e.status === 'scheduled' ? ' (scheduled)' : ''), detail: [e.reason, e.note].filter(Boolean).join(' · ') });
      for (const p of classHistory) T.push({ on: p.on, recorded: p.on, actor: '', kind: 'class', title: p.what + (p.status === 'reversed' ? ' (reversed)' : ''), detail: (p.fromClass === p.toClass ? p.fromClass : p.fromClass + ' → ' + p.toClass) + (p.session ? ' · ' + p.session : '') });
      for (const p of stmt.payments) if (p.status === 'posted') T.push({ on: p.paidOn, recorded: p.paidOn, actor: '', kind: 'payment', title: 'Payment ' + (p.amountPaise / 100).toLocaleString('en-IN') + ' rupees', detail: [p.method, p.receiptNo].filter(Boolean).join(' · ') });
      for (const a of stmt.adjustments) T.push({ on: a.ms ? new Date(a.ms + 330 * 60000).toISOString().slice(0, 10) : '', recorded: a.ms ? new Date(a.ms + 330 * 60000).toISOString().slice(0, 10) : '', actor: '', kind: 'fee', title: ADJ[a.kind] || a.kind, detail: a.reason || '' });
      for (const c of certs) T.push({ on: c.issuedOn, recorded: dayOf(c.createdAt), actor: actor(c.by), kind: 'certificate', title: (CERT_TYPES[c.type] || 'Certificate') + ' issued', detail: c.number });
      for (const d of docs) T.push({ on: d.receivedOn || dayOf(d.createdAt), recorded: dayOf(d.createdAt), actor: actor(d.by), kind: 'document', title: d.type + ' ' + d.status, detail: d.title || '' });
      for (const c of comms) T.push({ on: c.on, recorded: dayOf(c.createdAt), actor: actor(c.by), kind: 'guardian', title: 'Guardian ' + c.channel + (c.direction === 'in' ? ' (received)' : ''), detail: c.summary });
      for (const n of notes) T.push({ on: dayOf(n.createdAt), recorded: dayOf(n.createdAt), actor: actor(n.by), kind: 'note', title: n.kind === 'private' ? 'Private note added' : 'Teacher observation added', detail: '' });
      for (const a of audits) if (/^reminder/.test(a.action || '')) T.push({ on: dayOf(a.at), recorded: dayOf(a.at), actor: actor(a.actor), kind: 'guardian', title: 'Fee reminder sent', detail: '' });
      const timeline = T.filter((x) => x.on).sort((a, b) => (a.on < b.on ? 1 : a.on > b.on ? -1 : 0)).slice(0, 300);
      const attendance = attendanceSummary(att.map((r) => ({ date: r.date, status: r.status })));
      const recentAtt = att.sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 40).map((r) => ({ date: r.date, status: r.status, batch: bn(r.batchId) }));
      const reminders = audits.filter((a) => /^reminder/.test(a.action || '')).length;
      const out = { today, student: { id: studentId, name: st.name, gender: st.gender || '', className: st.className || '', batch: bn(st.batchId), subjects: st.subjects || [], status: st.status, lifecycleKind: st.lifecycleKind || '', joiningDate: st.joiningDate || '', schoolName: st.schoolName || '', address: st.address || '', guardianName: st.guardianName || '', guardianMobile: st.guardianMobile || '', studentMobile: st.studentMobile || '', notes: st.notes || '', createdOn: dayOf(st.createdAt) },
        duplicates: same.filter((d) => d.id !== studentId && String(d.data().name || '').toLowerCase() === String(st.name || '').toLowerCase()).map((d) => ({ id: d.id, name: d.data().name, className: d.data().className, status: d.data().status })),
        key: { attendancePercent: attendance.percent, examAverage: exams.average, lifetimePaidPaise: stmt.totals.paidPaise, outstandingPaise: stmt.totals.outstandingPaise, advancePaise: stmt.totals.advancePaise },
        enrollments, classHistory, joinedAs, exams, attendance: { ...attendance, recent: recentAtt }, fees: { totals: stmt.totals, sessions: stmt.sessions, charges: stmt.charges, payments: stmt.payments, adjustments: stmt.adjustments }, lifecycle, timeline,
        docs: docs.sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).map((d) => ({ id: d.id, type: d.type, title: d.title || '', status: d.status, receivedOn: d.receivedOn || '', note: d.note || '' })), certTypes: CERT_TYPES, docTypes: DOC_TYPES,
        certificates: certs.sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).map((c) => ({ id: c.id, type: c.type, title: CERT_TYPES[c.type] || '', number: c.number, issuedOn: c.issuedOn, snapshot: c.snapshot })),
        comms: comms.sort((a, b) => (a.on < b.on ? 1 : -1)).map((c) => ({ id: c.id, channel: c.channel, direction: c.direction, summary: c.summary, on: c.on, actor: actor(c.by) })), reminders, lastReminderOn: st.lastReminderOn || '',
        notes: notes.sort((a, b) => ms(b.createdAt) - ms(a.createdAt)).map((n) => ({ id: n.id, kind: n.kind, text: n.text, on: dayOf(n.createdAt), actor: actor(n.by), role: n.role, status: n.status, hiddenReason: n.hiddenReason || '' })), institutionName: (ctx.inst || {}).name || '', canWritePrivate: owner, role: ctx.role };
      if (!owner) { // teachers never see money, private notes, guardian log or documents
        out.fees = null; out.key.lifetimePaidPaise = null; out.key.outstandingPaise = null; out.key.advancePaise = null; out.docs = []; out.certificates = []; out.comms = []; out.reminders = 0; out.lastReminderOn = '';
        out.notes = out.notes.filter((n) => n.kind !== 'private'); out.timeline = out.timeline.filter((x) => !['payment', 'fee', 'certificate', 'document', 'guardian'].includes(x.kind) && !(x.kind === 'note' && /^Private/.test(x.title)));
        out.student.guardianMobile = ''; out.restricted = true;
      }
      return out;
    },
    // 065: owner writes private notes; owner or a teacher who can reach the student's batch writes an observation.
    async noteAdd(ctx, data) {
      const studentId = sid(data.studentId); const kind = NOTE_KINDS.includes(data.kind) ? data.kind : 'observation'; const body = text(data.text, 1000);
      if (body.length < 3) throw bad('Write the note (at least 3 characters).'); if (kind === 'private' && ctx.role !== 'owner') throw new HttpsError('permission-denied', 'Only the owner can write private notes.');
      const s = await mine(ctx, studentId); if (ctx.role !== 'owner' && !(canReach && (await canReach(ctx, s.data())))) throw new HttpsError('permission-denied', 'This student is not in your batch.');
      const id = newId('NT'); await ctx.doc('studentNotes/' + id).create({ studentId, kind, text: body, status: 'active', by: ctx.uid, role: ctx.role || 'owner', createdAt: Timestamp.now() }); return { ok: true, id };
    },
    async noteHide(ctx, data) {
      const id = text(data.noteId, 30); if (!/^NT-[A-Z0-9-]{4,30}$/.test(id)) throw bad('Unknown note.'); const ref = ctx.doc('studentNotes/' + id); const n = await ref.get(); if (!n.exists) throw new HttpsError('not-found', 'Unknown note.');
      if (ctx.role !== 'owner' && n.data().by !== ctx.uid) throw new HttpsError('permission-denied', 'You can only hide your own notes.'); if (n.data().status === 'hidden') return { ok: true };
      await ref.update({ status: 'hidden', hiddenBy: ctx.uid, hiddenAt: Timestamp.now(), hiddenReason: text(data.reason, 200) }); return { ok: true };
    },
    // 066
    async commAdd(ctx, data) {
      const studentId = sid(data.studentId); await mine(ctx, studentId); const channel = CHANNELS.includes(data.channel) ? data.channel : ''; if (!channel) throw bad('Choose how you contacted the guardian.');
      const summary = text(data.summary, 300); if (summary.length < 3) throw bad('Write what was said (at least 3 characters).'); const on = validDate(data.on) ? data.on : todayIST(); if (on > todayIST()) throw bad('The date cannot be in the future.');
      const id = newId('CM'); await ctx.doc('studentComms/' + id).create({ studentId, channel, direction: data.direction === 'in' ? 'in' : 'out', summary, on, by: ctx.uid, createdAt: Timestamp.now() }); return { ok: true, id };
    },
    // 067: a register of what was received. The file itself is not stored here.
    async docSave(ctx, data) {
      const studentId = sid(data.studentId); await mine(ctx, studentId); const type = DOC_TYPES.includes(data.type) ? data.type : ''; if (!type) throw bad('Choose the document type.'); const status = DOC_STATUS.includes(data.status) ? data.status : 'received';
      const title = text(data.title, 100); const note = text(data.note, 200); noIds(title, note); const receivedOn = validDate(data.receivedOn) ? data.receivedOn : todayIST(); const existing = text(data.docId, 30);
      if (existing) { if (!/^DC-[A-Z0-9-]{4,30}$/.test(existing)) throw bad('Unknown document.'); const ref = ctx.doc('studentDocs/' + existing); const d = await ref.get(); if (!d.exists || d.data().studentId !== studentId) throw new HttpsError('not-found', 'Unknown document.'); await ref.update({ type, title, status, receivedOn, note, updatedAt: Timestamp.now(), updatedBy: ctx.uid }); return { ok: true, id: existing }; }
      const id = newId('DC'); await ctx.doc('studentDocs/' + id).create({ studentId, type, title, status, receivedOn, note, by: ctx.uid, createdAt: Timestamp.now() }); return { ok: true, id };
    },
    // 067: numbered certificates, kept as issued. The same request sent twice gives the same certificate.
    async certIssue(ctx, data) {
      const studentId = sid(data.studentId); const type = CERT_TYPES[data.type] ? data.type : ''; if (!type) throw bad('Choose the certificate.'); const key = text(data.idempotencyKey, 64); if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) throw bad('Missing request key. Reload and try again.');
      const leavingDate = validDate(data.leavingDate) ? data.leavingDate : ''; if ((type === 'leaving' || type === 'completion') && !leavingDate) throw bad('Enter the date to print on the certificate.');
      const remarks = text(data.remarks, 200); const s = await mine(ctx, studentId); const st = s.data();
      if (type === 'feeclear') { const stmt = await statement(ctx, { studentId }); if (stmt.totals.outstandingPaise > 0) throw refuse('This student still owes ' + stmt.totals.outstandingPaise / 100 + ' rupees. A no-dues certificate cannot be issued.'); }
      const id = 'CT-' + crypto.createHash('sha1').update(ctx.tenantId + '|' + key).digest('hex').slice(0, 16).toUpperCase(); const ref = ctx.doc('certificates/' + id);
      let out = null;
      await db.runTransaction(async (tx) => {
        const [c, inst] = await Promise.all([tx.get(ref), tx.get(ctx.ref)]); if (c.exists) { out = { ok: true, duplicate: true, id, number: c.data().number }; return; }
        const counters = (inst.data() || {}).counters || {}; const n = (counters.certificate || 0) + 1; const number = 'CERT-' + String(n).padStart(6, '0'); const idata = inst.data() || {}; const prof = idata.profile || {};
        tx.update(ctx.ref, { counters: { ...counters, certificate: n } });
        tx.create(ref, { studentId, type, number, issuedOn: todayIST(), by: ctx.uid, createdAt: Timestamp.now(), snapshot: { institution: idata.name || '', address: prof.address || prof.locality || '', name: st.name, className: st.className || '', guardianName: st.guardianName || '', joiningDate: st.joiningDate || '', leavingDate, remarks, gender: st.gender || '' } });
        tx.create(ctx.doc('audit/' + newId('A')), { actor: ctx.uid, action: 'certificate-issued', studentId, certificateId: id, number, at: Timestamp.now() }); out = { ok: true, duplicate: false, id, number };
      });
      return out;
    },
  };
}
module.exports = { makeStudent360, attendanceSummary, examSummary, CERT_TYPES, DOC_TYPES };
