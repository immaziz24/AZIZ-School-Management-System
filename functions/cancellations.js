'use strict';
// Phase 09 item 25: school cancellation and reactivation. Nothing is deleted, no refund is started, no card authorisation is cancelled by this code.
// Cancelling stops the school's automatic billing and sets the status to cancelled on the effective date. The school's records stay.
const SCHOOL = /^[a-z][a-z0-9-]{2,29}$/;
const TYPES = ['immediate', 'end_of_period', 'scheduled'];
const DEFAULT_REASONS = ['Closed the school', 'Too expensive', 'Moved to another product', 'Not using it', 'Payment problem', 'Other'];
const day = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v)) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const cleanReasons = (list) => { const out = [...new Set((Array.isArray(list) ? list : []).map((x) => String(x || '').trim().slice(0, 60)).filter(Boolean))].slice(0, 20); return out.length ? out : DEFAULT_REASONS; };
// Works out what a cancel request does. billing is billing/main.
function plan(d, billing, today) {
  if (!SCHOOL.test(String(d.schoolId || ''))) return { ok: false, error: 'Unknown school.' };
  if (!billing) return { ok: false, error: 'This school has no billing record.' };
  if (billing.status === 'cancelled') return { ok: false, error: 'This school is already cancelled.' };
  if (billing.cancelOn) return { ok: false, error: 'A cancellation is already scheduled for ' + billing.cancelOn + '. Withdraw it first.' };
  if (!TYPES.includes(d.type)) return { ok: false, error: 'Choose when the cancellation takes effect.' };
  let effectiveOn = today;
  if (d.type === 'end_of_period') { if (!day(billing.renewsOn) || billing.renewsOn <= today) return { ok: false, error: 'This school has no future renewal date. Use immediate or choose a date.' }; effectiveOn = billing.renewsOn; }
  if (d.type === 'scheduled') { if (!day(d.date) || d.date < today) return { ok: false, error: 'Choose a date that is today or later.' }; effectiveOn = d.date; }
  return { ok: true, effectiveOn, now: effectiveOn <= today };
}
function makeCancelApi({ db, Timestamp, requirePlatformAdmin, accessAudit, today, newId, HttpsError }) {
  const bRef = (s) => db.doc('schools/' + s + '/billing/main'); const cRef = (id) => db.doc('platformCancellations/' + id); const setRef = () => db.doc('platformConfig/cancelSettings');
  const sid = (request) => { const id = String((request.data || {}).schoolId || ''); if (!SCHOOL.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.'); return id; };
  const reasons = async (get) => { const s = await get(setRef()); return cleanReasons(s.exists ? s.data().reasons : null); };
  const finish = (tx, id, c, billing, by, at) => {
    tx.set(bRef(c.schoolId), { status: 'cancelled', autoBilling: false, cancelledOn: at, cancelOn: '', cancelType: c.type, cancelReason: c.reason, prevAutoBilling: billing.autoBilling === true }, { merge: true });
    tx.set(cRef(id), { ...c, status: 'effective', effectiveOn: at, appliedBy: by }, { merge: true });
  };
  return {
    async settings(request) { await requirePlatformAdmin(request); return { reasons: await reasons((r) => r.get()), types: TYPES }; },
    async saveSettings(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const next = { reasons: cleanReasons((request.data || {}).reasons) };
      await db.runTransaction(async (tx) => { const old = await reasons((r) => tx.get(r)); tx.set(setRef(), next); accessAudit(tx, uid, email, 'cancel-settings', '', '', { before: old, after: next.reasons, correlationId: newId('C') }); }); return next;
    },
    async cancel(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const schoolId = sid(request); const t = today();
      return db.runTransaction(async (tx) => {
        const [b, list] = [await tx.get(bRef(schoolId)), await reasons((r) => tx.get(r))]; const billing = b.exists ? b.data() : null; const p = plan(d, billing, t);
        if (!p.ok) throw new HttpsError('failed-precondition', p.error);
        const reason = list.includes(d.reason) ? d.reason : 'Other'; const id = newId('CN');
        const c = { schoolId, type: d.type, reason, note: String(d.note || '').slice(0, 300), requestedOn: t, effectiveOn: p.effectiveOn, status: 'scheduled', plan: billing.plan || '', by: email, at: Timestamp.now(), autopayToCancel: billing.autoBilling === true || !!billing.autopayId };
        if (p.now) finish(tx, id, c, billing, email, t);
        else { tx.set(cRef(id), c); tx.set(bRef(schoolId), { cancelOn: p.effectiveOn, cancelId: id, autoBilling: false, prevAutoBilling: billing.autoBilling === true }, { merge: true }); }
        accessAudit(tx, uid, email, 'school-cancel', schoolId, '', { before: { status: billing.status }, after: { status: p.now ? 'cancelled' : billing.status, effectiveOn: p.effectiveOn }, type: d.type, reason, correlationId: newId('C') });
        return { id, effectiveOn: p.effectiveOn, status: p.now ? 'effective' : 'scheduled', note: 'No data was deleted and no refund was started.' + (c.autopayToCancel ? ' Cancel the card autopay authorisation for this school separately.' : '') };
      });
    },
    async withdraw(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const schoolId = sid(request);
      return db.runTransaction(async (tx) => {
        const b = await tx.get(bRef(schoolId)); if (!b.exists || !b.data().cancelOn) throw new HttpsError('failed-precondition', 'No cancellation is scheduled for this school.');
        const x = b.data(); tx.set(bRef(schoolId), { cancelOn: '', cancelId: '', autoBilling: x.prevAutoBilling === true }, { merge: true });
        if (x.cancelId) tx.set(cRef(x.cancelId), { status: 'withdrawn', withdrawnOn: today(), withdrawnBy: email }, { merge: true });
        accessAudit(tx, uid, email, 'school-cancel-withdrawn', schoolId, '', { before: { cancelOn: x.cancelOn }, after: { cancelOn: '' }, correlationId: newId('C') }); return { ok: true };
      });
    },
    // Daily job: makes due scheduled cancellations effective.
    async applyDue() {
      const t = today(); const snap = await db.collection('platformCancellations').where('status', '==', 'scheduled').limit(200).get(); let n = 0;
      for (const doc of snap.docs) { const c = doc.data(); if (!c.effectiveOn || c.effectiveOn > t) continue;
        await db.runTransaction(async (tx) => { const [s, b] = [await tx.get(cRef(doc.id)), await tx.get(bRef(c.schoolId))]; if (!s.exists || s.data().status !== 'scheduled' || !b.exists || b.data().status === 'cancelled' || b.data().cancelId !== doc.id) return; finish(tx, doc.id, s.data(), b.data(), 'system', t); n += 1; }); }
      return n;
    },
    async reactivate(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const schoolId = sid(request); const t = today();
      return db.runTransaction(async (tx) => {
        const b = await tx.get(bRef(schoolId)); if (!b.exists || !['cancelled', 'expired'].includes(b.data().status)) throw new HttpsError('failed-precondition', 'Only a cancelled or expired school can be reactivated.');
        const x = b.data(); const months = [3, 6, 12].includes(Number(x.cycleMonths)) ? Number(x.cycleMonths) : 1; const id = newId('RA');
        tx.set(bRef(schoolId), { status: 'active', cancelledOn: '', cancelOn: '', reactivatedOn: t, autoBilling: false }, { merge: true });
        tx.set(db.doc('platformReactivations/' + id), { schoolId, on: t, by: email, previousStatus: x.status, cancelledOn: x.cancelledOn || '', cycleMonths: months, note: String((request.data || {}).note || '').slice(0, 300), at: Timestamp.now() });
        accessAudit(tx, uid, email, 'school-reactivate', schoolId, '', { before: { status: x.status, cancelledOn: x.cancelledOn || '' }, after: { status: 'active' }, correlationId: newId('C') });
        return { id, note: 'The school is open again with all its records. Automatic billing is off: create its invoice from Billing and invoices, then switch automatic billing on.' };
      });
    },
    // For a school cancelled before dates were kept: the Super Admin types the real date.
    async setDate(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const schoolId = sid(request); const date = String((request.data || {}).date || '');
      if (!day(date) || date > today()) throw new HttpsError('invalid-argument', 'Type a real date that is not in the future.');
      return db.runTransaction(async (tx) => {
        const b = await tx.get(bRef(schoolId)); if (!b.exists || b.data().status !== 'cancelled') throw new HttpsError('failed-precondition', 'Only a cancelled school can be given a cancellation date.');
        const x = b.data(); tx.set(bRef(schoolId), { cancelledOn: date }, { merge: true });
        accessAudit(tx, uid, email, 'school-cancel-date', schoolId, '', { before: { cancelledOn: x.cancelledOn || '' }, after: { cancelledOn: date }, correlationId: newId('C') }); return { ok: true, cancelledOn: date };
      });
    },
    async list(request) {
      await requirePlatformAdmin(request); const snap = await db.collection('platformCancellations').limit(500).get();
      const items = snap.docs.map((x) => ({ id: x.id, ...x.data(), at: undefined })).sort((a, b) => String(b.requestedOn).localeCompare(String(a.requestedOn)));
      const by = { reason: {}, type: {}, month: {}, status: {} };
      for (const c of items) { by.status[c.status] = (by.status[c.status] || 0) + 1; if (c.status === 'effective') { by.reason[c.reason] = (by.reason[c.reason] || 0) + 1; by.type[c.type] = (by.type[c.type] || 0) + 1; const m = String(c.effectiveOn).slice(0, 7); by.month[m] = (by.month[m] || 0) + 1; } }
      return { items, summary: by };
    },
  };
}
module.exports = { TYPES, DEFAULT_REASONS, cleanReasons, plan, makeCancelApi };
