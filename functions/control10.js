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
    async permsGet(ctx) {
      const perms = await permDoc(ctx); const teachers = ctx.inst && ctx.inst.type === 'coaching' ? await load(ctx, 'teachers', 200) : [];
      const f = (ctx.inst && ctx.inst.optional10) || {};
      return { teachers: teachers.map((t) => ({ id: t.id, name: t.name || t.id, permissions: { viewProfile: true, addNotes: true, ...((perms.byTeacher || {})[t.id] || {}) } })), keys: PERM_KEYS,
        features: Object.keys(GATED).map((k) => ({ key: k, label: GATED[k], on: f[k] !== false })), essentials: ['Fee collection', 'Pause and resume', 'Old dues', 'Student promotion', 'Sessions', 'Student history', 'Basic profiles'], mode: ctx.inst ? ctx.inst.type : '' };
    },
    async permsSave(ctx, data) {
      const teacherId = text(data.teacherId, 40); if (!teacherId) throw bad('Choose a teacher.'); if (!(ctx.inst && ctx.inst.type === 'coaching')) throw bad('Only coaching institutions have teachers.');
      const t = await ctx.doc('teachers/' + teacherId).get(); if (!t.exists) throw bad('That teacher was not found.');
      const next = {}; for (const k of Object.keys(PERM_KEYS)) next[k] = data.permissions ? data.permissions[k] !== false : true;
      const cur = await permDoc(ctx); const byTeacher = { ...(cur.byTeacher || {}), [teacherId]: next };
      await ctx.doc('config/teacherPermissions').set({ byTeacher, updatedAt: Timestamp.now(), updatedBy: ctx.uid }, { merge: true });
      await ctx.doc('audit/' + newId('A')).create({ actor: ctx.uid, action: 'permission-changed', teacherId, permissions: next, at: Timestamp.now() });
      return { ok: true, permissions: next };
    },
    // used by the wired callables: owner always passes; a teacher passes unless the owner switched this off
    async teacherAllowed(ctx, key) { if (ctx.role === 'owner') return true; const p = await permDoc(ctx); const mine = (p.byTeacher || {})[ctx.teacherId] || {}; return mine[key] !== false; },
    gate(ctx, key) { const f = (ctx.inst && ctx.inst.optional10) || {}; if (GATED[key] && f[key] === false) throw new HttpsError('failed-precondition', GATED[key] + ' is switched off for your institution. Ask support to switch it on.'); },
  };
}
module.exports = { makeControl, integrity, catOf, GATED, PERM_KEYS };
