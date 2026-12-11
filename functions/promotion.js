'use strict';
// Phase 04: promotion, class and batch transfer, graduation, with a reversible history.
// Rules: the student record and every fee charge stay; a promotion only changes where the student sits next,
// adds an enrollment in the new session, and (optionally) starts a new fee from the new session. Dues are never touched.
// Each decision is one record in institutions/{t}/promotions. Reversal restores the saved "before" and keeps the record.
const crypto = require('crypto');
const SESSION_ID = /^SS-[A-Z0-9]{4,24}$/; const BATCH_ID = /^BT-[A-Z0-9]{6,20}$/;
const KINDS = ['promote', 'repeat', 'graduate', 'not-continuing'];
const MAX_ROWS = 500; const cycleOf = (d) => String(d).slice(0, 7);
const rupeesToPaise = (v) => { const n = Number(String(v).trim()); return Number.isFinite(n) && n > 0 && n <= 1e7 ? Math.round(n * 100) : null; };

// Fee line that starts at `from` and replaces any plan entry from that month on. Earlier months keep their fee.
function feePlanWith(student, from, monthlyFeePaise, dueDay) {
  const old = Array.isArray(student.feePlan) && student.feePlan.length ? student.feePlan : [{ from: '0000-00', monthlyFeePaise: student.monthlyFeePaise || 0, dueDay: student.dueDay }];
  return [...old.filter((p) => p.from < from), { from, monthlyFeePaise, dueDay: dueDay || student.dueDay }].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
}
const idFor = (tenant, student, session, n) => 'PM-' + crypto.createHash('sha1').update([tenant, student, session, n].join('|')).digest('hex').slice(0, 12).toUpperCase();

function makePromotion({ db, HttpsError, Timestamp, FieldValue, text, todayIST, newId, studentIdRe }) {
  const bad = (m) => new HttpsError('invalid-argument', m); const refuse = (m) => new HttpsError('failed-precondition', m);
  const sessionOf = async (ctx, id, label) => { const sid = text(id, 30); if (!SESSION_ID.test(sid)) throw bad('Choose the ' + label + ' session.'); const d = await ctx.doc('sessions/' + sid).get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown session.'); return { id: sid, ...d.data() }; };
  const subjectsOf = (v) => { if (v === undefined || v === null) return undefined; if (!Array.isArray(v) || v.length > 15) throw bad('Choose up to 15 subjects.'); return [...new Set(v.map((x) => text(x, 40)).filter(Boolean))]; };
  const batchOk = async (ctx, id) => { if (id === undefined || id === null) return undefined; const b = text(id, 30); if (b === '') return ''; if (!BATCH_ID.test(b)) throw bad('Choose one of your active batches.'); const d = await ctx.doc('batches/' + b).get(); if (!d.exists || d.data().status !== 'active') throw bad('Choose one of your active batches.'); return b; };
  const snapOf = (s) => ({ className: s.className || '', batchId: s.batchId || '', subjects: s.subjects || [], subject: s.subject || '', monthlyFeePaise: s.monthlyFeePaise || 0, dueDay: s.dueDay ?? null, feePlan: s.feePlan || [], status: s.status || 'active', lifecycleKind: s.lifecycleKind || '', statusReason: s.statusReason || '', statusEffectiveOn: s.statusEffectiveOn || '' });
  const loadStudents = async (ctx) => (await ctx.col('students').limit(1000).get()).docs.map((d) => ({ id: d.id, ...d.data() })).filter((s) => s.status === 'active' || s.status === 'inactive');
  const outstandingOf = async (ctx, studentId) => (await ctx.col('feeCharges').where('studentId', '==', studentId).limit(400).get()).docs.reduce((a, d) => a + (d.data().balancePaise || 0), 0);

  // Works out what would happen, student by student, without writing anything.
  async function build(ctx, data, mode) {
    const kind = mode === 'transfer' ? 'transfer' : text(data.kind, 20) || 'promote';
    if (mode !== 'transfer' && !KINDS.includes(kind)) throw bad('Choose promote, repeat, graduate or not continuing.');
    const inst = ctx.inst || {}; const profile = inst.profile || {};
    let from = null; let to = null;
    if (mode !== 'transfer') {
      from = await sessionOf(ctx, data.fromSessionId, 'current');
      if (kind === 'promote' || kind === 'repeat') { to = await sessionOf(ctx, data.toSessionId, 'new'); if (to.id === from.id) throw bad('The new session must be different from the old one.'); if (to.status !== 'open') throw refuse('The new session is closed. Reopen it first.'); }
    }
    const toClass = text(data.toClass, 40); const toBatch = await batchOk(ctx, data.toBatchId); const toSubjects = subjectsOf(data.subjects);
    if (kind === 'promote' && !toClass) throw bad('Choose the class to promote into.');
    if (mode === 'transfer' && !toClass && toBatch === undefined && toSubjects === undefined) throw bad('Choose the new class, batch or subjects.');
    const all = await loadStudents(ctx); const ids = Array.isArray(data.studentIds) ? data.studentIds.map((x) => text(x, 30)) : [];
    if (ids.some((x) => !studentIdRe.test(x))) throw bad('Unknown student.');
    let pick;
    if (ids.length) pick = all.filter((s) => ids.includes(s.id));
    else if (text(data.className, 40)) pick = all.filter((s) => s.className === text(data.className, 40));
    else if (mode === 'transfer' && text(data.fromBatchId, 30)) pick = all.filter((s) => s.batchId === text(data.fromBatchId, 30));
    else throw bad('Choose the students, a class' + (mode === 'transfer' ? ' or a batch' : '') + '.');
    if (pick.length > MAX_ROWS) throw bad('Choose at most ' + MAX_ROWS + ' students at a time.');
    const feeMode = ['auto', 'keep', 'custom'].includes(data.feeMode) ? data.feeMode : 'auto'; const custom = feeMode === 'custom' ? rupeesToPaise(data.fee) : null;
    if (feeMode === 'custom' && custom === null) throw bad('Enter the new monthly fee in rupees.');
    const today = todayIST(); const feeFrom = to ? (cycleOf(to.startDate) > cycleOf(today) ? cycleOf(to.startDate) : cycleOf(today)) : '';
    const decided = new Set(); // students who already have an applied decision for this old session
    if (from) for (const d of (await ctx.col('promotions').where('fromSessionId', '==', from.id).limit(2000).get()).docs) if (d.data().status === 'applied' && d.data().kind !== 'transfer') decided.add(d.data().studentId);
    const batchFee = toBatch ? ((await ctx.doc('batches/' + toBatch).get()).data() || {}).feePaise || 0 : 0;
    const rows = [];
    for (const s of pick) {
      const r = { studentId: s.id, name: s.name || '', kind, skip: '', fromClass: s.className || '', toClass: s.className || '', fromBatchId: s.batchId || '', toBatchId: s.batchId || '', fromSubjects: s.subjects || [], toSubjects: s.subjects || [], fromFeePaise: s.monthlyFeePaise || 0, toFeePaise: s.monthlyFeePaise || 0, feeFrom: '', outstandingPaise: 0 };
      if (mode !== 'transfer' && decided.has(s.id)) r.skip = 'Already decided for this session.';
      if (kind === 'promote' || kind === 'transfer') { if (toClass) r.toClass = toClass; }
      if (toBatch !== undefined && kind !== 'graduate' && kind !== 'not-continuing') r.toBatchId = toBatch;
      if (toSubjects !== undefined && kind !== 'graduate' && kind !== 'not-continuing') r.toSubjects = toSubjects;
      if (mode === 'transfer' && !r.skip && r.toClass === r.fromClass && r.toBatchId === r.fromBatchId && JSON.stringify(r.toSubjects) === JSON.stringify(r.fromSubjects)) r.skip = 'Nothing would change.';
      if ((kind === 'promote' || kind === 'repeat') && !r.skip) {
        let fee = r.fromFeePaise;
        if (feeMode === 'custom') fee = custom;
        else if (feeMode === 'auto' && kind === 'promote') { const cf = (profile.classFees || {})[r.toClass]; fee = Number.isInteger(cf) && cf > 0 ? cf : batchFee > 0 && toBatch ? batchFee : fee; }
        r.toFeePaise = fee; if (fee !== r.fromFeePaise) r.feeFrom = feeFrom;
      }
      r.outstandingPaise = await outstandingOf(ctx, s.id);
      rows.push(r);
    }
    return { kind, from, to, rows, today, feeFrom };
  }
  const summary = (b) => ({ kind: b.kind, fromSession: b.from ? { id: b.from.id, name: b.from.name } : null, toSession: b.to ? { id: b.to.id, name: b.to.name } : null, feeFrom: b.feeFrom,
    willChange: b.rows.filter((r) => !r.skip).length, skipped: b.rows.filter((r) => r.skip).length, outstandingPaise: b.rows.reduce((a, r) => a + r.outstandingPaise, 0), rows: b.rows });

  async function applyRow(ctx, b, r) {
    const sRef = ctx.doc('students/' + r.studentId); const now = Timestamp.now(); const today = b.today;
    // one decision per student per old session; a reversed one may be redone
    let pid = ''; let n = 0;
    if (b.kind === 'transfer') pid = newId('PM');
    else { for (; n < 12; n++) { const id = idFor(ctx.tenantId, r.studentId, b.from.id, n); const d = await ctx.doc('promotions/' + id).get(); if (!d.exists) { pid = id; break; } if (d.data().status === 'applied') return 'duplicate'; } if (!pid) throw refuse('Too many corrections for this student. Contact support.'); }
    const pRef = ctx.doc('promotions/' + pid);
    const sessionId = b.to ? b.to.id : b.from ? b.from.id : text(ctx.inst && ctx.inst.currentSessionId, 30);
    const fromRowRef = b.from ? ctx.doc('sessionEnrollments/' + b.from.id + '_' + r.studentId) : null; const toRowRef = b.to ? ctx.doc('sessionEnrollments/' + b.to.id + '_' + r.studentId) : null;
    const curRowRef = b.kind === 'transfer' && sessionId ? ctx.doc('sessionEnrollments/' + sessionId + '_' + r.studentId) : null;
    try {
      await db.runTransaction(async (tx) => {
        const [s, fromRow, toRow, curRow, inst] = await Promise.all([tx.get(sRef), fromRowRef ? tx.get(fromRowRef) : null, toRowRef ? tx.get(toRowRef) : null, curRowRef ? tx.get(curRowRef) : null, tx.get(ctx.ref)]);
        if (!s.exists) throw new HttpsError('not-found', 'Unknown student.'); const old = s.data();
        if (old.status !== 'active' && old.status !== 'inactive') throw refuse('This student is archived.');
        const before = snapOf(old); const upd = { updatedAt: now };
        const after = { className: before.className, batchId: before.batchId, status: before.status };
        if (b.kind === 'promote' || b.kind === 'repeat' || b.kind === 'transfer') {
          upd.className = r.toClass; upd.batchId = r.toBatchId; after.className = r.toClass; after.batchId = r.toBatchId;
          if (JSON.stringify(r.toSubjects) !== JSON.stringify(r.fromSubjects)) { upd.subjects = r.toSubjects; upd.subject = r.toSubjects.join(', ').slice(0, 80); }
        }
        if (r.feeFrom) { const plan = feePlanWith(old, r.feeFrom, r.toFeePaise, old.dueDay); upd.feePlan = plan; if (r.feeFrom <= cycleOf(today)) upd.monthlyFeePaise = r.toFeePaise; }
        if (b.kind === 'graduate') { upd.status = 'archived'; upd.lifecycleKind = 'graduated'; upd.statusReason = 'Course completed'; upd.statusEffectiveOn = today; after.status = 'archived'; if (old.status === 'active') tx.update(ctx.ref, { 'usage.activeStudents': FieldValue.increment(-1) }); }
        tx.update(sRef, upd);
        const outcome = { promote: 'promoted', repeat: 'repeated', graduate: 'graduated', 'not-continuing': 'not-continuing' }[b.kind];
        if (fromRowRef) { if (fromRow.exists) tx.update(fromRowRef, { outcome, outcomeAt: now }); else tx.create(fromRowRef, { sessionId: b.from.id, studentId: r.studentId, name: old.name || '', className: before.className, batchId: before.batchId, status: 'enrolled', outcome, outcomeAt: now, createdAt: now, by: ctx.uid }); }
        if (toRowRef) { const row = { className: r.toClass, batchId: r.toBatchId, status: 'enrolled', promotedFrom: b.from.id, promotionId: pid, updatedAt: now }; if (toRow.exists) tx.update(toRowRef, row); else tx.create(toRowRef, { sessionId: b.to.id, studentId: r.studentId, name: old.name || '', createdAt: now, by: ctx.uid, ...row }); }
        if (curRowRef && curRow.exists) tx.update(curRowRef, { className: r.toClass, batchId: r.toBatchId });
        tx.create(pRef, { studentId: r.studentId, name: old.name || '', kind: b.kind, status: 'applied', fromSessionId: b.from ? b.from.id : b.kind === 'transfer' ? sessionId : '', toSessionId: b.to ? b.to.id : '', fromClass: before.className, toClass: after.className, fromBatchId: before.batchId, toBatchId: after.batchId, fromSubjects: before.subjects, toSubjects: upd.subjects || before.subjects,
          fromFeePaise: r.fromFeePaise, toFeePaise: r.toFeePaise, feeFrom: r.feeFrom || '', before, after, createdAt: now, by: ctx.uid, on: today });
        tx.create(ctx.doc('audit/' + newId('A')), { actor: ctx.uid, action: 'promotion-' + b.kind, studentId: r.studentId, promotionId: pid, at: now });
        if (!inst.exists) throw new HttpsError('not-found', 'Unknown institution.');
      });
    } catch (e) { if (e && (e.code === 6 || /already exists|exists/i.test(String(e.message)))) return 'duplicate'; throw e; }
    return 'done';
  }
  async function run(ctx, data, mode) {
    const b = await build(ctx, data, mode); const todo = b.rows.filter((r) => !r.skip); const out = { done: 0, duplicates: 0, skipped: b.rows.filter((r) => r.skip).map((r) => ({ studentId: r.studentId, name: r.name, reason: r.skip })), failed: [] };
    for (let i = 0; i < todo.length; i += 10) await Promise.all(todo.slice(i, i + 10).map(async (r) => {
      try { const res = await applyRow(ctx, b, r); if (res === 'done') out.done++; else out.duplicates++; } catch (e) { out.failed.push({ studentId: r.studentId, name: r.name, reason: (e && e.message) || 'Could not save.' }); }
    }));
    return { ok: true, ...out };
  }

  return {
    // Counts for the Promotion Centre screen.
    async centre(ctx, data) {
      const from = await sessionOf(ctx, data.fromSessionId, 'old'); const students = await loadStudents(ctx);
      const recs = (await ctx.col('promotions').where('fromSessionId', '==', from.id).limit(2000).get()).docs.map((d) => d.data()).filter((p) => p.status === 'applied' && p.kind !== 'transfer');
      const by = new Map(recs.map((p) => [p.studentId, p.kind])); const cls = new Map();
      const row = (name) => { if (!cls.has(name)) cls.set(name, { className: name, students: 0, promoted: 0, repeated: 0, graduated: 0, notContinuing: 0, pending: 0 }); return cls.get(name); };
      const tot = { eligible: 0, promoted: 0, repeated: 0, graduated: 0, notContinuing: 0, pending: 0 };
      for (const s of students) { const r = row(s.className || '—'); r.students++; tot.eligible++; const k = by.get(s.id);
        if (k === 'promote') { r.promoted++; tot.promoted++; } else if (k === 'repeat') { r.repeated++; tot.repeated++; } else if (k === 'not-continuing') { r.notContinuing++; tot.notContinuing++; } else { r.pending++; tot.pending++; } }
      const seen = new Set(students.map((s) => s.id));
      for (const p of recs) if (p.kind === 'graduate' && !seen.has(p.studentId)) { const r = row(p.fromClass || '—'); r.graduated++; r.students++; tot.graduated++; tot.eligible++; }
      return { session: { id: from.id, name: from.name }, ...tot, classes: [...cls.values()].sort((a, b) => (a.className < b.className ? -1 : 1)), classFees: ((ctx.inst || {}).profile || {}).classFees || {} };
    },
    async preview(ctx, data) { return summary(await build(ctx, data, 'promotion')); },
    apply: (ctx, data) => run(ctx, data, 'promotion'),
    async transferPreview(ctx, data) { return summary(await build(ctx, { ...data, kind: 'transfer' }, 'transfer')); },
    transfer: (ctx, data) => run(ctx, { ...data, kind: 'transfer' }, 'transfer'),
    // Correction: puts the student back as before and keeps the record, marked reversed, with who and why.
    async reverse(ctx, data) {
      const id = text(data.promotionId, 30); if (!/^PM-[A-Z0-9]{4,20}$/.test(id)) throw bad('Unknown promotion.');
      const reason = text(data.reason, 200); if (reason.length < 5) throw bad('Write the reason (at least 5 characters).');
      const pRef = ctx.doc('promotions/' + id); const p0 = await pRef.get(); if (!p0.exists) throw new HttpsError('not-found', 'Unknown promotion.');
      const rec = p0.data(); if (rec.status !== 'applied') throw refuse('This was already reversed.');
      let review = 0;
      if (rec.feeFrom) { const ch = (await ctx.col('feeCharges').where('studentId', '==', rec.studentId).limit(400).get()).docs.map((d) => d.data()).filter((c) => c.cycle >= rec.feeFrom);
        if (ch.some((c) => (c.paidPaise || 0) > 0)) throw refuse('Payments are already recorded in the new session. Reverse those payments first.'); review = ch.filter((c) => c.kind === 'monthly').length; }
      const sRef = ctx.doc('students/' + rec.studentId); const now = Timestamp.now();
      await db.runTransaction(async (tx) => {
        const rowRef = (sid) => (sid ? ctx.doc('sessionEnrollments/' + sid + '_' + rec.studentId) : null);
        const [s, p, inst, fr, tr] = await Promise.all([tx.get(sRef), tx.get(pRef), tx.get(ctx.ref), rowRef(rec.fromSessionId) ? tx.get(rowRef(rec.fromSessionId)) : null, rowRef(rec.toSessionId) ? tx.get(rowRef(rec.toSessionId)) : null]);
        if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
        if (p.data().status !== 'applied') throw refuse('This was already reversed.');
        const cur = s.data(); const a = rec.after || {};
        if (cur.className !== a.className || (cur.batchId || '') !== (a.batchId || '') || cur.status !== a.status) throw refuse('This student was changed after this step. Reverse the later change first.');
        const b = rec.before; const upd = { className: b.className, batchId: b.batchId, subjects: b.subjects, subject: b.subject, monthlyFeePaise: b.monthlyFeePaise, feePlan: b.feePlan, status: b.status, lifecycleKind: b.lifecycleKind, statusReason: b.statusReason, statusEffectiveOn: b.statusEffectiveOn, updatedAt: now };
        if (b.dueDay !== null) upd.dueDay = b.dueDay;
        if (rec.kind === 'graduate' && b.status === 'active') { const limit = ((inst.data() || {}).limits || {}).activeStudents || 0; if ((((inst.data() || {}).usage || {}).activeStudents || 0) + 1 > limit) throw new HttpsError('resource-exhausted', 'You have reached the limit of ' + limit + ' active students.'); tx.update(ctx.ref, { 'usage.activeStudents': FieldValue.increment(1) }); }
        tx.update(sRef, upd);
        if (rec.kind === 'transfer') { if (fr && fr.exists) tx.update(fr.ref, { className: b.className, batchId: b.batchId }); }
        else { if (fr && fr.exists) tx.update(fr.ref, { outcome: '', outcomeAt: null }); if (tr && tr.exists) tx.update(tr.ref, { status: 'reversed', reversedAt: now }); }
        tx.update(pRef, { status: 'reversed', reversedAt: now, reversedBy: ctx.uid, reversalReason: reason });
        tx.create(ctx.doc('audit/' + newId('A')), { actor: ctx.uid, action: 'promotion-reversed', studentId: rec.studentId, promotionId: id, reason, at: now });
      });
      return { ok: true, chargesToReview: review };
    },
    async history(ctx, data) {
      const sid = text(data.studentId, 30); if (sid && !studentIdRe.test(sid)) throw bad('Unknown student.');
      const q = sid ? ctx.col('promotions').where('studentId', '==', sid) : ctx.col('promotions');
      const items = (await q.limit(400).get()).docs.map((d) => { const x = d.data(); return { id: d.id, studentId: x.studentId, name: x.name, kind: x.kind, status: x.status, fromSessionId: x.fromSessionId, toSessionId: x.toSessionId, fromClass: x.fromClass, toClass: x.toClass, fromBatchId: x.fromBatchId, toBatchId: x.toBatchId, fromFeePaise: x.fromFeePaise, toFeePaise: x.toFeePaise, feeFrom: x.feeFrom, on: x.on, reversalReason: x.reversalReason || '', ms: x.createdAt && x.createdAt.toMillis ? x.createdAt.toMillis() : 0 }; });
      items.sort((a, b) => b.ms - a.ms); return { items: items.slice(0, 200) };
    },
  };
}
module.exports = { makePromotion, feePlanWith, idFor, KINDS };
