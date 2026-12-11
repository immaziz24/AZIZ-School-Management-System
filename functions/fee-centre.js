'use strict';
// Phase 05: shared fee rules (policies), opening balances, previous-session dues, installments, discounts, relief,
// the adjustment ledger and the complete student statement. Money is whole paise.
// Old charges are never changed by a policy: a policy only decides how NEW charges are made (047).
const PARTIAL = ['full', 'prorate', 'half', 'skip']; const PAUSE = ['suspend', 'keep']; const ALLOC = ['oldest', 'current'];
const cycleOf = (d) => String(d).slice(0, 7);
const daysIn = (cycle) => { const [y, m] = cycle.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const dayStr = (cycle, d) => cycle + '-' + String(d).padStart(2, '0');
const rupeesToPaise = (v) => { const n = Number(String(v).trim()); return v !== '' && v != null && Number.isFinite(n) && n >= 0 && n <= 1e7 ? Math.round(n * 100) : null; };

function normalizePolicy(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}; const h = Number(r.halfAfterDay);
  return { partialMonth: PARTIAL.includes(r.partialMonth) ? r.partialMonth : 'full', halfAfterDay: Number.isInteger(h) && h >= 1 && h <= 28 ? h : 15, pauseFee: PAUSE.includes(r.pauseFee) ? r.pauseFee : 'suspend', allocation: ALLOC.includes(r.allocation) ? r.allocation : 'oldest' };
}
// What share of a full month to bill: { num, den } or { skip: true }. Joining mid-month follows partialMonth (048); days inside a
// pause follow pauseFee (045/046): suspend = those days are not billed, keep = billed in full. A pause ends on the resume date (resume day is billed).
function monthFactor(policyIn, student, cycle) {
  const p = normalizePolicy(policyIn); const s = student || {}; const days = daysIn(cycle); let from = 1; let half = false;
  const joinsHere = s.joiningDate && cycleOf(s.joiningDate) === cycle && !(s.feeStartCycle && s.feeStartCycle > cycle);
  if (joinsHere) { const d = Number(String(s.joiningDate).slice(8, 10)) || 1;
    if (p.partialMonth === 'prorate') from = d; else if (p.partialMonth === 'half' && d > p.halfAfterDay) half = true; else if (p.partialMonth === 'skip' && d > p.halfAfterDay) return { skip: true, num: 0, den: days }; }
  const periods = p.pauseFee === 'suspend' && Array.isArray(s.inactivePeriods) ? s.inactivePeriods : []; let live = 0;
  for (let d = from; d <= days; d++) { const day = dayStr(cycle, d); if (!periods.some((x) => day >= x.from && (x.to === null || x.to === undefined || day < x.to))) live++; }
  if (live === 0) return { skip: true, num: 0, den: days };
  return { skip: false, num: live, den: half ? days * 2 : days };
}
const scaled = (paise, f) => (f.den === f.num ? paise : Math.round((paise * f.num) / f.den));
// Current-first: the current month's fee is paid first, then older dues oldest-first, then newer ones. Anything left over is advance.
function allocateCurrentFirst(charges, amountPaise, currentCycle) {
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return { error: 'Enter an amount above zero.' };
  const open = charges.filter((c) => c.amountPaise - c.paidPaise > 0); const by = (a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id < b.id ? -1 : 1);
  const order = [...open.filter((c) => c.cycle === currentCycle).sort(by), ...open.filter((c) => c.cycle < currentCycle).sort(by), ...open.filter((c) => c.cycle > currentCycle).sort(by)];
  let left = amountPaise; const allocations = [];
  for (const c of order) { if (left <= 0) break; const take = Math.min(left, c.amountPaise - c.paidPaise); allocations.push({ chargeId: c.id, amountPaise: take }); left -= take; }
  return { allocations, advancePaise: left > 0 ? left : 0 };
}
// Splits what has been paid on a charge over its installments, first to last. Nothing is stored per payment.
function installmentStatus(parts, paidPaise, today) {
  let left = paidPaise || 0; return parts.map((x) => { const paid = Math.min(left, x.amountPaise); left -= paid; const due = x.amountPaise - paid;
    return { dueDate: x.dueDate, amountPaise: x.amountPaise, paidPaise: paid, balancePaise: due, status: due === 0 ? 'paid' : x.dueDate < today ? 'overdue' : paid > 0 ? 'partial' : 'upcoming' }; });
}
const sessionOfCycle = (sessions, cycle) => sessions.find((s) => cycle >= cycleOf(s.startDate) && cycle <= cycleOf(s.endDate)) || null;

function makeFeeCentre({ db, HttpsError, Timestamp, text, validDate, todayIST, newId, studentIdRe, applyRelief, useAdvance, lockCheck }) {
  const bad = (m) => new HttpsError('invalid-argument', m); const refuse = (m) => new HttpsError('failed-precondition', m);
  const sid = (v) => { const x = text(v, 30); if (!studentIdRe.test(x)) throw bad('Choose a student.'); return x; };
  const CHARGE = /^ST-[A-Z0-9]{6,20}_[A-Za-z0-9-]{3,24}$/;
  const adj = (ctx, rec) => ctx.doc('feeAdjustments/' + newId('FA')).create({ ...rec, by: ctx.uid, at: Timestamp.now() });
  const sessionsOf = async (ctx) => (await ctx.col('sessions').limit(60).get()).docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.startDate < b.startDate ? -1 : 1));
  const audit = (tx, ctx, rec) => tx.create(ctx.doc('audit/' + newId('A')), { actor: ctx.uid, ...rec, at: Timestamp.now() });

  return {
    policyGet: async (ctx) => ({ policy: normalizePolicy((ctx.inst || {}).feePolicy) }),
    async policySave(ctx, data) {
      const policy = normalizePolicy(data); const old = normalizePolicy((ctx.inst || {}).feePolicy);
      await ctx.ref.update({ feePolicy: policy }); await ctx.doc('audit/' + newId('A')).create({ actor: ctx.uid, action: 'fee-policy-changed', from: old, to: policy, at: Timestamp.now() });
      return { ok: true, policy };
    },
    // 043: a balance carried from before AZIZ or from an earlier session. It is a receivable, not cash collected.
    async openingAdd(ctx, data) {
      const studentId = sid(data.studentId); const paise = rupeesToPaise(data.amount); if (paise === null || paise <= 0) throw bad('Enter the amount owed in rupees.');
      const today = todayIST(); let session = null; const sessionId = text(data.sessionId, 30);
      if (sessionId) { const d = await ctx.doc('sessions/' + sessionId).get(); if (!d.exists) throw bad('Choose one of your sessions.'); session = { id: d.id, ...d.data() }; }
      const asOf = validDate(data.asOf) ? data.asOf : today; const cycle = session ? cycleOf(session.endDate) : cycleOf(asOf);
      const s = await ctx.doc('students/' + studentId).get(); if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
      const chargeId = studentId + '_OB-' + (session ? session.id.slice(3, 15) : 'EARLIER'); const ref = ctx.doc('feeCharges/' + chargeId);
      const label = 'Opening balance' + (session ? ' ' + session.name : ' (earlier)');
      try { await ref.create({ studentId, cycle, kind: 'opening', title: label, dueDate: asOf, amountPaise: paise, originalAmountPaise: paise, discountPaise: 0, paidPaise: 0, balancePaise: paise, sessionId: session ? session.id : '', source: 'manual-opening', note: text(data.note, 200), createdAt: Timestamp.now(), createdBy: ctx.uid }); }
      catch (e) { if (e && (e.code === 6 || /exists/i.test(String(e.message)))) return { ok: true, duplicate: true, chargeId }; throw e; }
      await adj(ctx, { studentId, chargeId, kind: 'opening-balance', fromPaise: 0, toPaise: paise, reason: text(data.note, 200) });
      await ctx.doc('audit/' + newId('A')).create({ actor: ctx.uid, action: 'opening-balance-added', studentId, chargeId, amountPaise: paise, at: Timestamp.now() });
      if ((s.data().advancePaise || 0) > 0 && useAdvance) await useAdvance(ctx, studentId);
      return { ok: true, duplicate: false, chargeId };
    },
    // 044: everyone who still owes money from before the current session.
    async previousDues(ctx) {
      const sessions = await sessionsOf(ctx); const cur = sessions.find((s) => s.id === (ctx.inst || {}).currentSessionId);
      const limitCycle = cur ? cycleOf(cur.startDate) : cycleOf(todayIST());
      const snap = await ctx.col('feeCharges').where('balancePaise', '>', 0).limit(6000).get();
      const by = new Map(); let total = 0;
      for (const d of snap.docs) { const c = d.data(); if (!(c.cycle < limitCycle)) continue; const g = by.get(c.studentId) || { studentId: c.studentId, outstandingPaise: 0, oldestDue: '9999', charges: [], sessions: {} };
        g.outstandingPaise += c.balancePaise; total += c.balancePaise; if (c.dueDate < g.oldestDue) g.oldestDue = c.dueDate; const ss = sessionOfCycle(sessions, c.cycle); const key = ss ? ss.name : 'Before sessions'; g.sessions[key] = (g.sessions[key] || 0) + c.balancePaise;
        if (g.charges.length < 12) g.charges.push({ id: d.id, cycle: c.cycle, kind: c.kind, title: c.title || '', balancePaise: c.balancePaise }); by.set(c.studentId, g); }
      const rows = [...by.values()].sort((a, b) => b.outstandingPaise - a.outstandingPaise).slice(0, 300);
      const snaps = await Promise.all(rows.map((r) => ctx.doc('students/' + r.studentId).get()));
      rows.forEach((r, i) => { const s = snaps[i].exists ? snaps[i].data() : {}; r.name = s.name || r.studentId; r.className = s.className || ''; r.status = s.status || ''; r.guardianMobile = s.guardianMobile || ''; r.advancePaise = s.advancePaise || 0; });
      return { items: rows, students: by.size, totalPaise: total, before: limitCycle, sessionName: cur ? cur.name : '' };
    },
    // 051: the student's own monthly discount. It comes off new monthly charges only; charges already made stay.
    async discountSet(ctx, data) {
      const studentId = sid(data.studentId); const paise = rupeesToPaise(data.amount); if (paise === null) throw bad('Enter the monthly discount in rupees (0 removes it).');
      const ref = ctx.doc('students/' + studentId); const reason = text(data.reason, 200);
      await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists) throw new HttpsError('not-found', 'Unknown student.'); const st = s.data();
        if (paise > (st.monthlyFeePaise || 0)) throw refuse('The discount cannot be more than the monthly fee (' + (st.monthlyFeePaise || 0) / 100 + ' rupees).');
        tx.update(ref, { monthlyDiscountPaise: paise, updatedAt: Timestamp.now() });
        tx.create(ctx.doc('feeAdjustments/' + newId('FA')), { studentId, chargeId: '', kind: 'discount-set', fromPaise: st.monthlyDiscountPaise || 0, toPaise: paise, reason, by: ctx.uid, at: Timestamp.now() });
        audit(tx, ctx, { action: 'student-discount-set', studentId, from: st.monthlyDiscountPaise || 0, to: paise, reason }); });
      return { ok: true };
    },
    // 052: a discount or waiver on one charge. Needs a reason; the first amount is kept on the charge.
    async relief(ctx, data) {
      const chargeId = text(data.chargeId, 60); if (!CHARGE.test(chargeId)) throw bad('Unknown charge.'); const type = data.type === 'waiver' ? 'waiver' : data.type === 'discount' ? 'discount' : ''; if (!type) throw bad('Choose discount or waiver.');
      const reason = text(data.reason, 200); if (reason.length < 5) throw bad('Write the reason (at least 5 characters). It is kept in the history.');
      const raw = data.amount === undefined || data.amount === null ? '' : String(data.amount).trim(); const paise = raw === '' ? null : rupeesToPaise(raw); if (raw !== '' && (paise === null || paise <= 0)) throw bad('Enter the amount in rupees.');
      const ref = ctx.doc('feeCharges/' + chargeId);
      await db.runTransaction(async (tx) => { const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.'); if (lockCheck) await lockCheck(ctx, c.data().cycle); const r = applyRelief(c.data(), type, paise); if (r.error) throw refuse(r.error);
        tx.update(ref, { amountPaise: r.amountPaise, balancePaise: r.balancePaise, originalAmountPaise: r.originalAmountPaise, discountPaise: r.discountPaise, waivedPaise: r.waivedPaise });
        tx.create(ctx.doc('feeAdjustments/' + newId('FA')), { studentId: c.data().studentId, chargeId, kind: type, fromPaise: c.data().amountPaise, toPaise: r.amountPaise, reason, by: ctx.uid, at: Timestamp.now() });
        audit(tx, ctx, { action: 'charge-' + type, chargeId, takenPaise: r.taken, reason }); });
      return { ok: true };
    },
    // 050: split one charge into dated parts. Payments fill the parts first to last, so tracking needs no extra writes.
    async installmentSave(ctx, data) {
      const chargeId = text(data.chargeId, 60); if (!CHARGE.test(chargeId)) throw bad('Unknown charge.'); const ref = ctx.doc('installments/' + chargeId);
      const c = await ctx.doc('feeCharges/' + chargeId).get(); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');
      if (data.cancel === true) { await ref.set({ studentId: c.data().studentId, chargeId, status: 'cancelled', parts: [], cancelledAt: Timestamp.now(), cancelledBy: ctx.uid }); return { ok: true, cancelled: true }; }
      const parts = Array.isArray(data.parts) ? data.parts.map((x) => ({ dueDate: String((x || {}).dueDate || ''), amountPaise: rupeesToPaise((x || {}).amount) })) : [];
      if (parts.length < 2 || parts.length > 12) throw bad('Use 2 to 12 installments.');
      if (parts.some((x) => !validDate(x.dueDate) || x.amountPaise === null || x.amountPaise <= 0)) throw bad('Each installment needs a date and an amount above zero.');
      for (let i = 1; i < parts.length; i++) if (parts[i].dueDate <= parts[i - 1].dueDate) throw bad('Installment dates must be in order, one after the other.');
      const sum = parts.reduce((a, x) => a + x.amountPaise, 0); if (sum !== c.data().amountPaise) throw bad('The installments add up to ' + sum / 100 + ' rupees but the charge is ' + c.data().amountPaise / 100 + ' rupees.');
      await ref.set({ studentId: c.data().studentId, chargeId, status: 'active', parts, createdAt: Timestamp.now(), createdBy: ctx.uid });
      await adj(ctx, { studentId: c.data().studentId, chargeId, kind: 'installments', fromPaise: 0, toPaise: parts.length, reason: parts.length + ' installments' });
      return { ok: true };
    },
    async installmentList(ctx, data) {
      const studentId = sid(data.studentId); const today = todayIST();
      const [ps, cs] = await Promise.all([ctx.col('installments').where('studentId', '==', studentId).limit(100).get(), ctx.col('feeCharges').where('studentId', '==', studentId).limit(300).get()]);
      const charge = Object.fromEntries(cs.docs.map((d) => [d.id, d.data()]));
      return { items: ps.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.status === 'active' && charge[p.id]).map((p) => ({ chargeId: p.id, title: charge[p.id].title || charge[p.id].cycle, amountPaise: charge[p.id].amountPaise, paidPaise: charge[p.id].paidPaise, parts: installmentStatus(p.parts, charge[p.id].paidPaise, today) })) };
    },
    // 053 + 055: everything about one student's money, in total, by session, and as a list of every correction.
    async statement(ctx, data) {
      const studentId = sid(data.studentId); const today = todayIST();
      const [s, cs, ps, as, sessions] = await Promise.all([ctx.doc('students/' + studentId).get(), ctx.col('feeCharges').where('studentId', '==', studentId).limit(400).get(), ctx.col('payments').where('studentId', '==', studentId).limit(400).get(), ctx.col('feeAdjustments').where('studentId', '==', studentId).limit(400).get(), sessionsOf(ctx)]);
      if (!s.exists) throw new HttpsError('not-found', 'Unknown student.'); const st = s.data();
      const charges = cs.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (a.dueDate < b.dueDate ? -1 : a.dueDate > b.dueDate ? 1 : a.id < b.id ? -1 : 1));
      const sum = (arr, k) => arr.reduce((a, x) => a + (x[k] || 0), 0); const orig = charges.reduce((a, c) => a + (c.originalAmountPaise ?? c.amountPaise), 0);
      const totals = { originalPaise: orig, discountPaise: sum(charges, 'discountPaise'), waivedPaise: sum(charges, 'waivedPaise'), billedPaise: sum(charges, 'amountPaise'), paidPaise: sum(charges, 'paidPaise'), outstandingPaise: sum(charges, 'balancePaise'), advancePaise: st.advancePaise || 0 };
      totals.otherAdjustmentPaise = totals.billedPaise - (totals.originalPaise - totals.discountPaise - totals.waivedPaise);
      const groups = new Map();
      for (const c of charges) { const ss = sessionOfCycle(sessions, c.cycle); const key = ss ? ss.id : ''; const g = groups.get(key) || { sessionId: key, name: ss ? ss.name : 'Outside any session', billedPaise: 0, paidPaise: 0, outstandingPaise: 0, charges: 0 };
        g.billedPaise += c.amountPaise; g.paidPaise += c.paidPaise; g.outstandingPaise += c.balancePaise; g.charges++; groups.set(key, g); }
      const payments = ps.docs.map((d) => { const x = d.data(); return { id: d.id, receiptNo: x.receiptNo || '', paidOn: x.paidOn, amountPaise: x.amountPaise, method: x.method, kind: x.kind || '', status: x.status, advancePaise: x.advancePaise || 0, allocations: x.allocations || [] }; }).sort((a, b) => (a.paidOn < b.paidOn ? 1 : -1));
      const adjustments = as.docs.map((d) => { const x = d.data(); return { id: d.id, kind: x.kind, chargeId: x.chargeId || '', fromPaise: x.fromPaise || 0, toPaise: x.toPaise || 0, reason: x.reason || '', ms: x.at && x.at.toMillis ? x.at.toMillis() : 0 }; }).sort((a, b) => b.ms - a.ms);
      return { student: { id: studentId, name: st.name, className: st.className, status: st.status, guardianName: st.guardianName || '', guardianMobile: st.guardianMobile || '', monthlyFeePaise: st.monthlyFeePaise || 0, monthlyDiscountPaise: st.monthlyDiscountPaise || 0 }, today, totals, sessions: [...groups.values()],
        charges: charges.map((c) => ({ id: c.id, cycle: c.cycle, kind: c.kind, title: c.title || '', dueDate: c.dueDate, originalPaise: c.originalAmountPaise ?? c.amountPaise, discountPaise: c.discountPaise || 0, waivedPaise: c.waivedPaise || 0, amountPaise: c.amountPaise, paidPaise: c.paidPaise, balancePaise: c.balancePaise })), payments, adjustments };
    },
  };
}
module.exports = { normalizePolicy, monthFactor, scaled, allocateCurrentFirst, installmentStatus, sessionOfCycle, makeFeeCentre };
