'use strict';
// Unified roadmap Phase 02: dated student lifecycle events (pause, leave, resume, discontinue).
// Each change is saved as an event with who, why, private note and the date it takes effect. Nothing here touches fee charges,
// so earlier dues always stay. Future dates wait in lifecycleDue (server only) and a daily job applies them.
const crypto = require('crypto');
const DAY = 86400000;
const TYPES = ['pause', 'leave', 'resume', 'discontinue', 'archive', 'restore'];
const MAX_PAST_DAYS = 60; const MAX_FUTURE_DAYS = 400;
const dayNum = (s) => Math.round(Date.parse(s + 'T00:00:00Z') / DAY);

// Turns what the owner typed into one or two events. Returns { ok, errors, events }.
function planEvent(input, today, validDate, text) {
  const i = input || {}; const errors = {}; const type = String(i.type || '');
  if (!TYPES.includes(type)) return { ok: false, errors: { type: 'Choose what to do.' }, events: [] };
  const date = i.effectiveDate ? String(i.effectiveDate) : today;
  if (!validDate(date)) errors.effectiveDate = 'Choose a valid date.';
  else if (dayNum(date) < dayNum(today) - MAX_PAST_DAYS) errors.effectiveDate = 'The date cannot be more than ' + MAX_PAST_DAYS + ' days in the past.';
  else if (dayNum(date) > dayNum(today) + MAX_FUTURE_DAYS) errors.effectiveDate = 'The date is too far ahead.';
  const reason = text(i.reason, 200); const note = text(i.note, 500);
  if (type !== 'resume' && type !== 'restore' && reason.length < 3) errors.reason = 'Write a short reason.';
  const events = [{ type, effectiveDate: date, reason, note }];
  const end = i.endDate ? String(i.endDate) : '';
  if (type === 'leave' && !end) errors.endDate = 'Choose the date the leave ends.';
  if (end) {
    if (type !== 'leave' && type !== 'pause') errors.endDate = 'An end date is only for a pause or a leave.';
    else if (!validDate(end)) errors.endDate = 'Choose a valid end date.';
    else if (!errors.effectiveDate && dayNum(end) <= dayNum(date)) errors.endDate = 'The end date must be after the start date.';
    else if (dayNum(end) > dayNum(today) + MAX_FUTURE_DAYS) errors.endDate = 'The end date is too far ahead.';
    else events.push({ type: 'resume', effectiveDate: end, reason: type === 'leave' ? 'Leave ended' : 'Pause ended', note: '', auto: true });
  }
  return Object.keys(errors).length ? { ok: false, errors, events: [] } : { ok: true, errors: {}, events };
}

// The state machine. Repeating the same change is allowed and changes nothing.
function transition(student, type) {
  const st = student.status; const kind = student.lifecycleKind || '';
  if (type === 'pause' || type === 'leave') {
    const want = type === 'pause' ? 'paused' : 'leave';
    if (st === 'archived') return { error: 'This student is archived. Restore the student first.' };
    if (st === 'inactive' && (kind === want || !kind)) return { noop: true };
    if (st === 'inactive') return { patch: { lifecycleKind: want }, delta: 0 };
    return { patch: { status: 'inactive', lifecycleKind: want }, delta: -1 };
  }
  if (type === 'resume') {
    if (st === 'active') return { noop: true };
    if (st === 'archived') return { error: 'This student is archived. Use Restore to bring the student back.' };
    return { patch: { status: 'active', lifecycleKind: '' }, delta: 1 };
  }
  if (type === 'restore') {
    if (st === 'active') return { noop: true };
    if (st !== 'archived') return { error: 'This student is only paused. Use Resume.' };
    return { patch: { status: 'active', lifecycleKind: '' }, delta: 1, rejoin: true };
  }
  if (type === 'archive') {
    if (st === 'archived') return { noop: true };
    return { patch: { status: 'archived', lifecycleKind: 'archived' }, delta: st === 'active' ? -1 : 0 };
  }
  if (type === 'discontinue') {
    if (st === 'archived') return { noop: true };
    return { patch: { status: 'archived', lifecycleKind: 'discontinued' }, delta: st === 'active' ? -1 : 0 };
  }
  return { error: 'Unknown change.' };
}

// The dated periods when a student was away. Attendance uses them so a pause is never counted as absence.
const OPENING = { pause: 'paused', leave: 'leave', discontinue: 'discontinued', archive: 'archived' };
function nextPeriods(prev, type, date) {
  const arr = (Array.isArray(prev) ? prev : []).map((x) => ({ ...x })); const open = arr.length && arr[arr.length - 1].to === null ? arr[arr.length - 1] : null;
  if (OPENING[type]) { if (open) open.kind = OPENING[type]; else arr.push({ from: date, to: null, kind: OPENING[type] }); }
  else if ((type === 'resume' || type === 'restore') && open) open.to = date < open.from ? open.from : date;
  return arr.slice(-50);
}
// Was this student expected to attend on this date? Students paused or archived before periods existed stay left out, as before.
function expectedOn(student, date) {
  const periods = Array.isArray(student.inactivePeriods) ? student.inactivePeriods : [];
  if (periods.some((x) => date >= x.from && (x.to === null || date < x.to))) return false;
  return student.status === 'active' || periods.length > 0;
}
async function studentsExpectedOn(ctx, date) {
  const snaps = await Promise.all(['active', 'inactive', 'archived'].map((st) => ctx.col('students').where('status', '==', st).limit(st === 'active' ? 600 : 300).get()));
  return snaps.flatMap((x) => x.docs).filter((d) => expectedOn(d.data(), date));
}
const eventIdFor = (studentId, key, n) => 'LC-' + crypto.createHash('sha1').update(studentId + '|' + key + '|' + n).digest('hex').slice(0, 16).toUpperCase();

function makeStudentLifecycle({ db, HttpsError, Timestamp, FieldValue, text, validDate, todayIST, studentIdRe }) {
  const eventOut = (id, d) => ({ id, type: d.type, effectiveDate: d.effectiveDate, status: d.status, reason: d.reason || '', note: d.note || '', auto: !!d.auto, actor: d.actor || '', createdAt: d.createdAt && d.createdAt.toMillis ? d.createdAt.toMillis() : 0, appliedOn: d.appliedOn || '', result: d.result || '' });

  // Applies one event inside a transaction. Reads happen first, writes after.
  async function applyTx(tx, { instRef, studentRef, eventRef, auditRef, event, actor, today, create }) {
    const [inst, s, ev] = await Promise.all([tx.get(instRef), tx.get(studentRef), tx.get(eventRef)]);
    if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
    if (create && ev.exists) return { duplicate: true };
    if (!create && (!ev.exists || ev.data().status !== 'scheduled')) return { gone: true };
    const t = transition(s.data(), event.type); const base = { type: event.type, effectiveDate: event.effectiveDate, reason: event.reason || '', note: event.note || '', auto: !!event.auto, actor };
    let result = ''; let status = 'applied';
    if (t.error) { if (create) throw new HttpsError('failed-precondition', t.error); status = 'skipped'; result = t.error; }
    else if (t.noop) { result = 'Already in this state.'; }
    else {
      const limit = ((inst.data() || {}).limits || {}).activeStudents || 0;
      if (t.delta > 0 && (((inst.data() || {}).usage || {}).activeStudents || 0) + 1 > limit) {
        const msg = 'You have reached the free limit of ' + limit + ' active students.';
        if (create) throw new HttpsError('resource-exhausted', msg); status = 'skipped'; result = msg;
      } else {
        tx.update(studentRef, { ...t.patch, ...(t.rejoin ? { rejoinedOn: event.effectiveDate } : {}), inactivePeriods: nextPeriods(s.data().inactivePeriods, event.type, event.effectiveDate), statusReason: event.reason || '', statusEffectiveOn: event.effectiveDate, updatedAt: Timestamp.now() });
        if (t.delta) tx.update(instRef, { 'usage.activeStudents': FieldValue.increment(t.delta) });
      }
    }
    const doc = { ...base, status, result, appliedOn: today, createdAt: create ? Timestamp.now() : ev.data().createdAt };
    if (create) tx.create(eventRef, doc); else tx.update(eventRef, { status, result, appliedOn: today });
    tx.create(auditRef, { actor, action: 'student-lifecycle-' + event.type, studentId: studentRef.id, from: s.data().status, reason: event.reason || '', effectiveDate: event.effectiveDate, result: result || status, at: Timestamp.now() });
    return { status, result };
  }

  return {
    async change(ctx, data) {
      const studentId = text(data.studentId, 30); if (!studentIdRe.test(studentId)) throw new HttpsError('invalid-argument', 'Check the student.');
      const today = todayIST(); const plan = planEvent(data, today, validDate, text);
      if (!plan.ok) throw new HttpsError('invalid-argument', Object.values(plan.errors)[0], { errors: plan.errors });
      const key = text(data.clientKey, 60) || (plan.events[0].type + '|' + plan.events[0].effectiveDate + '|' + (plan.events[1] ? plan.events[1].effectiveDate : ''));
      const studentRef = ctx.doc('students/' + studentId); const out = [];
      for (let n = 0; n < plan.events.length; n++) {
        const ev = plan.events[n]; const id = eventIdFor(studentId, key, n); const eventRef = ctx.doc('students/' + studentId + '/lifecycle/' + id);
        if (ev.effectiveDate <= today) {
          const r = await db.runTransaction((tx) => applyTx(tx, { instRef: ctx.ref, studentRef, eventRef, auditRef: ctx.doc('audit/' + id + '_A'), event: ev, actor: ctx.uid, today, create: true }));
          out.push({ id, when: 'now', ...r });
        } else {
          const r = await db.runTransaction(async (tx) => {
            const [s, e] = await Promise.all([tx.get(studentRef), tx.get(eventRef)]);
            if (!s.exists) throw new HttpsError('not-found', 'Unknown student.');
            if (e.exists) return { duplicate: true };
            tx.create(eventRef, { type: ev.type, effectiveDate: ev.effectiveDate, reason: ev.reason, note: ev.note, auto: !!ev.auto, actor: ctx.uid, status: 'scheduled', createdAt: Timestamp.now() });
            tx.create(db.doc('lifecycleDue/' + ctx.tenantId + '_' + id), { tenantId: ctx.tenantId, studentId, eventId: id, date: ev.effectiveDate });
            return { status: 'scheduled' };
          });
          out.push({ id, when: 'later', ...r });
        }
      }
      return { ok: true, events: out };
    },
    async cancel(ctx, data) {
      const studentId = text(data.studentId, 30); const eventId = text(data.eventId, 30);
      if (!studentIdRe.test(studentId) || !/^LC-[A-F0-9]{16}$/.test(eventId)) throw new HttpsError('invalid-argument', 'Unknown change.');
      const eventRef = ctx.doc('students/' + studentId + '/lifecycle/' + eventId);
      await db.runTransaction(async (tx) => {
        const e = await tx.get(eventRef);
        if (!e.exists) throw new HttpsError('not-found', 'Unknown change.');
        if (e.data().status !== 'scheduled') return;
        tx.update(eventRef, { status: 'cancelled', result: 'Cancelled by the owner.', appliedOn: todayIST() });
        tx.delete(db.doc('lifecycleDue/' + ctx.tenantId + '_' + eventId));
      });
      return { ok: true };
    },
    async history(ctx, data) {
      const studentId = text(data.studentId, 30); if (!studentIdRe.test(studentId)) throw new HttpsError('invalid-argument', 'Check the student.');
      const snap = await ctx.col('students/' + studentId + '/lifecycle').limit(60).get();
      const items = snap.docs.map((d) => eventOut(d.id, d.data())).sort((a, b) => b.createdAt - a.createdAt);
      return { items };
    },
    // Daily: applies every scheduled change whose date has come.
    async runDue(nowMs) {
      const today = todayIST(nowMs); let applied = 0; let skipped = 0; let failed = 0;
      const snap = await db.collection('lifecycleDue').where('date', '<=', today).limit(300).get();
      for (const d of snap.docs) {
        const due = d.data();
        try {
          const studentRef = db.doc('institutions/' + due.tenantId + '/students/' + due.studentId); const eventRef = db.doc('institutions/' + due.tenantId + '/students/' + due.studentId + '/lifecycle/' + due.eventId);
          const ev = await eventRef.get();
          if (!ev.exists) { await d.ref.delete(); continue; }
          const r = await db.runTransaction((tx) => applyTx(tx, { instRef: db.doc('institutions/' + due.tenantId), studentRef, eventRef, auditRef: db.doc('institutions/' + due.tenantId + '/audit/' + due.eventId + '_A'), event: ev.data(), actor: ev.data().actor || 'schedule', today, create: false }));
          if (r.status === 'applied') applied++; else skipped++;
          await d.ref.delete();
        } catch (e) { failed++; }
      }
      return { applied, skipped, failed };
    },
  };
}
module.exports = { TYPES, planEvent, transition, nextPeriods, expectedOn, studentsExpectedOn, eventIdFor, makeStudentLifecycle };
