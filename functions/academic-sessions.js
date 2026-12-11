'use strict';
// Unified roadmap Phase 03: academic sessions for tuition and coaching.
// A session is a named span of dates the owner chooses (it need not be January to December). The student stays one permanent record;
// each session has its own enrollment rows. Closing a session locks attendance and fee-charge edits inside its dates. Payments on old dues stay open.
const DAY = 86400000;
const MAX_SESSIONS = 40; const MAX_DAYS = 800;
const dayNum = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / DAY);
const addDays = (s, n) => new Date(Date.parse(s + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const cycleOf = (d) => String(d).slice(0, 7);

// Checks a session's name and dates against the other sessions. Returns { ok, errors, clean }.
function checkSession(input, others, validDate, text) {
  const i = input || {}; const errors = {};
  const name = text(i.name, 40); const start = String(i.startDate || ''); const end = String(i.endDate || '');
  if (name.length < 2) errors.name = 'Write a name for the session, for example 2027-28.';
  else if ((others || []).some((o) => String(o.name).toLowerCase() === name.toLowerCase())) errors.name = 'A session with this name already exists.';
  if (!validDate(start)) errors.startDate = 'Choose the start date.';
  if (!validDate(end)) errors.endDate = 'Choose the end date.';
  if (!errors.startDate && !errors.endDate) {
    if (dayNum(end) <= dayNum(start)) errors.endDate = 'The end date must be after the start date.';
    else if (dayNum(end) - dayNum(start) > MAX_DAYS) errors.endDate = 'A session can be at most about 26 months long.';
    else { const o = (others || []).find((x) => start <= x.endDate && end >= x.startDate); if (o) errors.startDate = 'These dates overlap "' + o.name + '" (' + o.startDate + ' to ' + o.endDate + ').'; }
  }
  return { ok: Object.keys(errors).length === 0, errors, clean: { name, startDate: start, endDate: end } };
}
// The next session after one that ended: starts the day after and lasts the same number of whole months.
const addMonths = (d, n) => { const [y, m, day] = d.split('-').map(Number); const t = y * 12 + (m - 1) + n; const ny = Math.floor(t / 12); const nm = t % 12; const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate(); return new Date(Date.UTC(ny, nm, Math.min(day, last))).toISOString().slice(0, 10); };
function suggestNext(session) { const months = Math.max(1, Math.round((dayNum(session.endDate) - dayNum(session.startDate) + 1) / 30.4375)); const start = addDays(session.endDate, 1); return { startDate: start, endDate: addDays(addMonths(start, months), -1) }; }
const whenOf = (s, today) => (today < s.startDate ? 'future' : today > s.endDate ? 'past' : 'now');

function makeAcademicSessions({ db, HttpsError, Timestamp, text, validDate, todayIST, newId, studentIdRe }) {
  const loadAll = async (ctx) => (await ctx.col('sessions').limit(MAX_SESSIONS + 20).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
  const outS = (s, cur, today) => ({ id: s.id, name: s.name, startDate: s.startDate, endDate: s.endDate, status: s.status, isCurrent: s.id === cur, when: whenOf(s, today), closedAt: s.closedAt || '', note: s.note || '' });
  const need = async (ctx, id) => { const sid = text(id, 30); if (!/^SS-[A-Z0-9]{4,24}$/.test(sid)) throw new HttpsError('invalid-argument', 'Choose a session.'); const d = await ctx.doc('sessions/' + sid).get(); if (!d.exists) throw new HttpsError('not-found', 'Unknown session.'); return { id: sid, ref: d.ref, ...d.data() }; };
  const audit = (ctx, action, extra) => ctx.doc('audit/' + newId('A')).create({ actor: ctx.uid, action, ...extra, at: Timestamp.now() });
  const event = (ctx, sid, type, extra) => ctx.doc('sessions/' + sid + '/events/' + newId('SE')).create({ type, actor: ctx.uid, ...extra, at: Timestamp.now() });
  const guardOpen = (s) => { if (s.status === 'closed') throw new HttpsError('failed-precondition', 'This session is closed. Reopen it first to change it.'); };

  // Adds enrollment rows that are missing. Existing rows are never changed.
  async function enrollStudents(ctx, sessionId, students) {
    const have = new Set((await ctx.col('sessionEnrollments').where('sessionId', '==', sessionId).limit(5000).get()).docs.map((d) => d.data().studentId));
    const todo = students.filter((s) => !have.has(s.id)); let added = 0;
    for (let i = 0; i < todo.length; i += 400) {
      const batch = db.batch();
      for (const s of todo.slice(i, i + 400)) { batch.create(ctx.doc('sessionEnrollments/' + sessionId + '_' + s.id), { sessionId, studentId: s.id, name: s.name || '', className: s.className || '', batchId: s.batchId || '', status: 'enrolled', createdAt: Timestamp.now(), by: ctx.uid }); added++; }
      await batch.commit();
    }
    return { added, already: students.length - todo.length };
  }
  const activeStudents = async (ctx) => (await ctx.col('students').where('status', '==', 'active').limit(1000).get()).docs.map((d) => ({ id: d.id, ...d.data() }));

  return {
    async list(ctx) {
      const today = todayIST(); const cur = ctx.inst.currentSessionId || '';
      const all = (await loadAll(ctx)).sort((a, b) => (a.startDate < b.startDate ? 1 : -1));
      return { today, currentSessionId: cur, items: all.map((s) => outS(s, cur, today)) };
    },
    async get(ctx, data) {
      const s = await need(ctx, data.sessionId); const today = todayIST(); const cur = ctx.inst.currentSessionId || '';
      const [enr, act, ch] = await Promise.all([
        ctx.col('sessionEnrollments').where('sessionId', '==', s.id).limit(5000).get(), activeStudents(ctx),
        ctx.col('feeCharges').where('cycle', '>=', cycleOf(s.startDate)).where('cycle', '<=', cycleOf(s.endDate)).limit(6000).get()]);
      const enrolled = new Set(enr.docs.map((d) => d.data().studentId)); let charged = 0; let collected = 0; let outstanding = 0;
      for (const d of ch.docs) { const c = d.data(); const amt = c.amountPaise || 0; const paid = c.paidPaise || 0; charged += amt; collected += paid; outstanding += c.balancePaise !== undefined ? c.balancePaise : Math.max(0, amt - paid); }
      return { session: outS(s, cur, today), enrolled: enrolled.size, activeNow: act.length, notEnrolled: act.filter((x) => !enrolled.has(x.id)).length, charged, collected, outstanding, charges: ch.docs.length, truncated: ch.docs.length >= 6000 };
    },
    async save(ctx, data) {
      const all = await loadAll(ctx); const editing = text(data.sessionId, 30);
      const others = all.filter((s) => s.id !== editing);
      const c = checkSession(data, others, validDate, text);
      if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
      if (editing) {
        const s = await need(ctx, editing); guardOpen(s);
        await s.ref.update({ ...c.clean, updatedAt: Timestamp.now() }); await audit(ctx, 'session-edit', { sessionId: editing }); return { ok: true, sessionId: editing };
      }
      if (all.length >= MAX_SESSIONS) throw new HttpsError('resource-exhausted', 'You have reached ' + MAX_SESSIONS + ' sessions.');
      const id = newId('SS'); await ctx.doc('sessions/' + id).create({ ...c.clean, status: 'open', createdAt: Timestamp.now(), createdBy: ctx.uid });
      const makeCurrent = data.makeCurrent === true || !ctx.inst.currentSessionId;
      if (makeCurrent) await ctx.ref.update({ currentSessionId: id });
      await audit(ctx, 'session-create', { sessionId: id, current: makeCurrent }); return { ok: true, sessionId: id, current: makeCurrent };
    },
    async setCurrent(ctx, data) {
      const s = await need(ctx, data.sessionId); guardOpen(s);
      if (ctx.inst.currentSessionId === s.id) return { ok: true, unchanged: true };
      await ctx.ref.update({ currentSessionId: s.id }); await audit(ctx, 'session-current', { sessionId: s.id, from: ctx.inst.currentSessionId || '' }); return { ok: true };
    },
    async enroll(ctx, data) {
      const s = await need(ctx, data.sessionId); guardOpen(s);
      let students = await activeStudents(ctx);
      if (Array.isArray(data.studentIds) && data.studentIds.length) { const want = new Set(data.studentIds.filter((x) => studentIdRe.test(String(x)))); students = students.filter((x) => want.has(x.id)); }
      const r = await enrollStudents(ctx, s.id, students); await audit(ctx, 'session-enroll', { sessionId: s.id, added: r.added }); return { ok: true, ...r };
    },
    // Creates the next session and enrolls the students of the old one in it. Dues and history are never touched.
    async rollover(ctx, data) {
      const from = await need(ctx, data.fromSessionId); const all = await loadAll(ctx);
      const id = 'SS-' + require('crypto').createHash('sha1').update(ctx.tenantId + '|' + from.id + '|' + String(data.startDate)).digest('hex').slice(0, 10).toUpperCase();
      const existing = all.find((s) => s.id === id);
      if (!existing) {
        const c = checkSession(data, all, validDate, text);
        if (!c.ok) throw new HttpsError('invalid-argument', Object.values(c.errors)[0], { errors: c.errors });
        if (all.length >= MAX_SESSIONS) throw new HttpsError('resource-exhausted', 'You have reached ' + MAX_SESSIONS + ' sessions.');
        await ctx.doc('sessions/' + id).create({ ...c.clean, status: 'open', rolledFrom: from.id, createdAt: Timestamp.now(), createdBy: ctx.uid });
      } else guardOpen(existing);
      const oldRows = (await ctx.col('sessionEnrollments').where('sessionId', '==', from.id).limit(5000).get()).docs.map((d) => d.data().studentId);
      const act = await activeStudents(ctx); const pool = oldRows.length ? new Set(oldRows) : null;
      const r = await enrollStudents(ctx, id, act.filter((x) => !pool || pool.has(x.id)));
      if (data.makeCurrent === true) await ctx.ref.update({ currentSessionId: id });
      await audit(ctx, 'session-rollover', { sessionId: id, from: from.id, added: r.added, current: data.makeCurrent === true });
      return { ok: true, sessionId: id, ...r, resumed: !!existing };
    },
    async close(ctx, data) {
      const s = await need(ctx, data.sessionId); if (s.status === 'closed') return { ok: true, unchanged: true };
      if (ctx.inst.currentSessionId === s.id) throw new HttpsError('failed-precondition', 'This is the current session. Make another session current first.');
      const note = text(data.note, 200);
      await s.ref.update({ status: 'closed', closedAt: todayIST(), closedBy: ctx.uid, note });
      await event(ctx, s.id, 'close', { note }); await audit(ctx, 'session-close', { sessionId: s.id, note }); return { ok: true };
    },
    async reopen(ctx, data) {
      const s = await need(ctx, data.sessionId); const reason = text(data.reason, 200);
      if (reason.length < 5) throw new HttpsError('invalid-argument', 'Write why the session is being reopened (at least 5 characters).');
      if (s.status !== 'closed') return { ok: true, unchanged: true };
      await s.ref.update({ status: 'open', closedAt: '', reopenedAt: todayIST(), reopenedBy: ctx.uid });
      await event(ctx, s.id, 'reopen', { reason }); await audit(ctx, 'session-reopen', { sessionId: s.id, reason }); return { ok: true };
    },
    // Locks used by attendance and fee-charge edits.
    async assertOpen(ctx, date) {
      const closed = (await ctx.col('sessions').where('status', '==', 'closed').limit(60).get()).docs.map((d) => d.data());
      const hit = closed.find((s) => date >= s.startDate && date <= s.endDate);
      if (hit) throw new HttpsError('failed-precondition', 'This date is inside the closed session "' + hit.name + '". The owner can reopen the session to change it.');
    },
    async assertOpenCycle(ctx, cycle) {
      const closed = (await ctx.col('sessions').where('status', '==', 'closed').limit(60).get()).docs.map((d) => d.data());
      const hit = closed.find((s) => cycle >= cycleOf(s.startDate) && cycle <= cycleOf(s.endDate));
      if (hit) throw new HttpsError('failed-precondition', 'This fee month is inside the closed session "' + hit.name + '". The owner can reopen the session to change it.');
    },
  };
}
module.exports = { checkSession, suggestNext, whenOf, makeAcademicSessions, MAX_SESSIONS };
