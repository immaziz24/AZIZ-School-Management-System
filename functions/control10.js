'use strict';
// Phase 10: control centre for tuition and coaching owners.
//  099 financial integrity check (read-only: it reports, it never changes a rupee)
//  097 audit log viewer (sensitive actions grouped by kind)
//  095 delegated teacher permissions (defaults keep today's behaviour)
//  093 optional feature switches (only analytics, import and bulk notifications can be switched off; fees, dues, pause, history are never gated)
// Everything reads and writes through ctx.col / ctx.doc, so one institution can never see another.
const GATED = { analytics: 'Analytics', import: 'Student import', notifications: 'Bulk reminders' };
const PERM_KEYS = { viewProfile: 'See full student profile', addNotes: 'Add notes to students' };
const isInt = (n) => Number.isInteger(n);
const rp = require('./role-perms'); // Batch 67: the shared teacher permission engine (schools and coaching)

function integrity({ students, charges, payments }) {
  const issues = []; const add = (severity, code, message, o = {}) => { if (issues.length < 300) issues.push({ severity, code, message, ...o }); };
  const stuIds = new Set(students.map((s) => s.id)); const chById = new Map(charges.map((c) => [c.id, c])); const allocSum = new Map();
  for (const s of students) if (s.advancePaise !== undefined && (!isInt(s.advancePaise) || s.advancePaise < 0)) add('error', 'advance-invalid', (s.name || s.id) + ' has an advance balance that is not a valid amount.', { studentId: s.id });
  for (const p of payments) {
    if (p.status !== 'posted') continue;
    if (!isInt(p.amountPaise) || p.amountPaise <= 0) { add('error', 'payment-amount', 'Payment ' + (p.receiptNo || p.id) + ' has an invalid amount.', { paymentId: p.id, studentId: p.studentId }); continue; }
    if (!p.receiptNo) add('warning', 'payment-no-receipt', 'Payment ' + p.id + ' has no receipt number.', { paymentId: p.id, studentId: p.studentId });
    if (p.studentId && !stuIds.has(p.studentId)) add('warning', 'payment-orphan', 'Payment ' + (p.receiptNo || p.id) + ' belongs to a student who is not in the list.', { paymentId: p.id, studentId: p.studentId });
    const al = Array.isArray(p.allocations) ? p.allocations : []; let sum = 0;
    for (const a of al) { sum += Number(a.amountPaise) || 0; if (!chById.has(a.chargeId)) add('warning', 'allocation-missing-charge', 'Payment ' + (p.receiptNo || p.id) + ' points to a fee that no longer exists.', { paymentId: p.id, chargeId: a.chargeId, studentId: p.studentId }); else allocSum.set(a.chargeId, (allocSum.get(a.chargeId) || 0) + (Number(a.amountPaise) || 0)); }
    if (al.length && sum + (Number(p.advancePaise) || 0) !== p.amountPaise) add('error', 'payment-split', 'Payment ' + (p.receiptNo || p.id) + ': the parts (' + sum + ' + advance ' + (Number(p.advancePaise) || 0) + ' paise) do not add up to the amount (' + p.amountPaise + ' paise).', { paymentId: p.id, studentId: p.studentId });
  }
  for (const c of charges) {
    const who = { chargeId: c.id, studentId: c.studentId };
    for (const k of ['amountPaise', 'paidPaise', 'balancePaise']) if (c[k] !== undefined && (!isInt(c[k]) || c[k] < 0)) add('error', 'charge-invalid', 'Fee ' + (c.cycle || c.id) + ' has an invalid ' + k.replace('Paise', '') + '.', who);
    if (isInt(c.amountPaise) && isInt(c.paidPaise) && c.paidPaise > c.amountPaise) add('error', 'charge-overpaid', 'Fee ' + (c.cycle || c.id) + ' shows more paid than the fee amount.', who);
    if (isInt(c.amountPaise) && isInt(c.paidPaise) && isInt(c.balancePaise) && c.balancePaise > c.amountPaise - c.paidPaise) add('error', 'charge-balance', 'Fee ' + (c.cycle || c.id) + ': the balance is higher than the amount minus what was paid.', who);
    if (c.studentId && !stuIds.has(c.studentId)) add('warning', 'charge-orphan', 'A fee (' + (c.cycle || c.id) + ') belongs to a student who is not in the list.', who);
    const got = allocSum.get(c.id); if (got !== undefined && isInt(c.paidPaise) && got > c.paidPaise) add('warning', 'charge-paid-vs-receipts', 'Fee ' + (c.cycle || c.id) + ': receipts add up to more than the paid amount shown.', who);
  }
  const bySeverity = { error: 0, warning: 0 }; for (const i of issues) bySeverity[i.severity]++;
  return { ok: issues.length === 0, issues, counts: bySeverity, checked: { students: students.length, charges: charges.length, payments: payments.length } };
}

const CATS = [['money', /(payment|fee|refund|charge|waive|discount|receipt|reverse|dues|installment|advance)/i], ['students', /(student|promot|pause|resume|leave|discontinu|archiv|lifecycle|session|import|certificate|graduat)/i], ['access', /(permission|teacher|feature|role|invite|member)/i], ['messages', /(reminder|notif|consent|opt)/i]];
const catOf = (a) => { for (const [k, re] of CATS) if (re.test(a || '')) return k; return 'other'; };
const SENSITIVE = /(refund|reverse|waive|discount|discontinu|archiv|import|permission|feature|certificate|payment-edit|delete|hide)/i;
const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : (t && t._seconds ? t._seconds * 1000 : 0));

function makeControl({ HttpsError, Timestamp, text, newId, todayIST }) {
  const bad = (m) => new HttpsError('invalid-argument', m);
  const load = async (ctx, name, n) => (await ctx.col(name).limit(n).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const permDoc = async (ctx) => { const d = await ctx.doc('config/teacherPermissions').get(); return d.exists ? d.data() : {}; };
  return {
    integrity, catOf,
    async integrityCheck(ctx) {
      const [students, charges, payments] = await Promise.all([load(ctx, 'students', 3000), load(ctx, 'feeCharges', 20000), load(ctx, 'payments', 15000)]);
      const r = integrity({ students, charges, payments }); return { ...r, at: todayIST(), note: 'This check only reads your records. It never changes any amount.' };
    },
    async auditList(ctx, data) {
      const cat = text(data.category, 12); const rows = (await load(ctx, 'audit', 1500)).map((a) => ({ id: a.id, at: ms(a.at), actor: a.actor || '', action: a.action || '', category: catOf(a.action), sensitive: SENSITIVE.test(a.action || ''), studentId: a.studentId || '', detail: text(a.reason || a.note || a.detail || '', 200) }))
        .filter((r) => (!cat || cat === 'all' || r.category === cat) && (data.sensitiveOnly !== true || r.sensitive)).sort((x, y) => y.at - x.at).slice(0, 400);
      return { rows, categories: ['money', 'students', 'access', 'messages', 'other'], note: 'Newest first, up to 400 entries. Each entry shows who did it and when.' };
    },
    // Batch 67: the coaching side of Role permissions: a setting for all teachers plus exceptions for one teacher.
    // The two old switches (viewProfile, addNotes) keep their names, so every saved choice keeps working.
    // Access Control PDF 02 Phase 07 (ACC036): the same record, levels and screen as a school. Only active teachers are listed (ACC041),
    // each with the batches they are assigned to (ACC048), which come only from the batch itself or the teacher's classes.
    async permsGet(ctx) {
      const perms = await permDoc(ctx); const coach = ctx.inst && ctx.inst.type === 'coaching';
      const [teachers, batches] = coach ? await Promise.all([load(ctx, 'teachers', 200), load(ctx, 'batches', 200)]) : [[], []];
      const f = (ctx.inst && ctx.inst.optional10) || {};
      const live = batches.filter((b) => b.status !== 'archived');
      const batchesOf = (t) => live.filter((b) => (Array.isArray(b.teacherIds) && b.teacherIds.includes(t.id)) || (b.className && Array.isArray(t.classes) && t.classes.includes(b.className))).map((b) => String(b.name || b.id)).sort();
      return { kind: 'coaching', revision: rp.revisionOf(perms), mandatory: rp.COACH_MANDATORY.map(([key, name, group]) => ({ key, name, group })),
        teacherFeatures: rp.COACH_TEACHER.map(([key, name, group, rules, levels]) => ({ key, name, group, rules, levels })), teacher: Object.fromEntries(rp.COACH_KEYS.map((k) => [k, rp.levelOf({ teacher: perms.teacher }, '', k)])),
        teachers: teachers.filter((t) => !['removed', 'inactive'].includes(t.status)).map((t) => ({ uid: t.id, name: t.name || t.id, email: t.email || '', perms: rp.effective(perms, t.id, rp.COACH_KEYS), on: rp.countOn(perms, t.id, rp.COACH_KEYS), exceptions: Object.keys((perms.byTeacher || {})[t.id] || {}).length,
          permissions: Object.fromEntries(rp.COACH_KEYS.map((k) => [k, rp.allowed(perms, t.id, k)])), scope: { batches: batchesOf(t) } })),
        scopeNote: 'Batches come only from the batch itself (Assign to batches). Switching a screen on never adds a batch.',
        keys: PERM_KEYS, features: Object.keys(GATED).map((k) => ({ key: k, label: GATED[k], on: f[k] !== false })), essentials: ['Fee collection', 'Pause and resume', 'Old dues', 'Student promotion', 'Sessions', 'Student history', 'Basic profiles'], mode: ctx.inst && ctx.inst.type };
    },
    // ACC043: a read-only preview from the same evaluator. Nothing is saved.
    async permsPreview(ctx, data) {
      if (!(ctx.inst && ctx.inst.type === 'coaching')) throw bad('Only coaching institutions have teachers.');
      const req = { ...data }; if (!['role', 'person'].includes(req.scope)) throw bad('Choose all teachers or one teacher.');
      if (req.scope === 'person') { const id = text(req.personId, 40); const t = id ? await ctx.doc('teachers/' + id).get() : null; if (!t || !t.exists || ['removed', 'inactive'].includes(t.data().status)) throw bad('That teacher was not found or is not active.'); req.personId = id; }
      try { return { preview: rp.preview(await permDoc(ctx), req, rp.COACH_KEYS), revision: rp.revisionOf(await permDoc(ctx)) }; } catch (e) { throw bad(e.message); }
    },
    async permsSave(ctx, data) {
      if (!(ctx.inst && ctx.inst.type === 'coaching')) throw bad('Only coaching institutions have teachers.');
      // The old call shape { teacherId, permissions } still works: it is a save for one teacher.
      const req = data.scope ? { ...data } : { scope: 'person', personId: data.teacherId, perms: data.permissions || {}, revision: data.revision };
      if (!['role', 'person'].includes(req.scope)) throw bad('Choose all teachers or one teacher.');
      try { req.perms = rp.checkPerms(req.perms, rp.COACH_KEYS); } catch (e) { throw bad(e.message); } // Access Control Phase 04 (ACC022)
      // ACC019: an exception only for a teacher of this centre who is still working here.
      if (req.scope === 'person') { const id = text(req.personId, 40); if (!id) throw bad('Choose a teacher.'); const t = await ctx.doc('teachers/' + id).get(); if (!t.exists || ['removed', 'inactive'].includes(t.data().status)) throw bad('That teacher was not found or is not active.'); req.personId = id; }
      if (!Number.isInteger(req.revision)) throw new HttpsError('failed-precondition', 'Reload the page and try again.');
      const pref = ctx.doc('config/teacherPermissions'); const aref = ctx.doc('audit/' + newId('A')); let next; let receipt;
      // ACC022, ACC023: revision check, new record and audit entry in one transaction.
      await pref.firestore.runTransaction(async (tx) => {
        const cur = await tx.get(pref); const before = cur.exists ? cur.data() : {}; const rev = rp.revisionOf(before);
        if (req.revision !== rev) throw new HttpsError('aborted', rp.CONFLICT);
        try { next = rp.nextRecord(before, req, rp.COACH_KEYS); } catch (e) { throw bad(e.message); }
        const ch = rp.changes(before, next, req.scope === 'person' ? req.personId : '', rp.COACH_KEYS);
        tx.set(pref, { teacher: next.teacher, byTeacher: next.byTeacher, revision: rev + 1, updatedAt: Timestamp.now(), updatedBy: ctx.uid });
        tx.create(aref, { actor: ctx.uid, action: 'permission-changed', scope: req.scope, teacherId: req.personId || '', reset: req.reset === true, changed: ch.changed, before: ch.before, after: ch.after, revision: rev + 1, at: Timestamp.now() });
        receipt = { revision: rev + 1, scope: req.scope, personId: req.personId || '', reset: req.reset === true, changed: ch.changed, before: ch.before, after: ch.after };
      });
      const out = await this.permsGet(ctx); out.ok = true; out.receipt = receipt; /* ACC044 */ if (req.scope === 'person' && !req.reset) out.permissions = Object.fromEntries(rp.COACH_KEYS.map((k) => [k, rp.allowed(next, req.personId, k)])); return out;
    },
    // used by the wired callables: owner always passes; a teacher passes unless the owner switched this off
    async teacherAllowed(ctx, key) { if (ctx.role === 'owner') return true; const p = await permDoc(ctx); return rp.allowed(p, ctx.teacherId, key); },
    // ACC038: saving needs Manage; View opens the screen only.
    async teacherCanWrite(ctx, key) { if (ctx.role === 'owner') return true; const p = await permDoc(ctx); return rp.canWrite(p, ctx.teacherId, key); },
    gate(ctx, key) { const f = (ctx.inst && ctx.inst.optional10) || {}; if (GATED[key] && f[key] === false) throw new HttpsError('failed-precondition', GATED[key] + ' is switched off for your institution. Ask support to switch it on.'); },
  };
}
module.exports = { makeControl, integrity, catOf, GATED, PERM_KEYS };
