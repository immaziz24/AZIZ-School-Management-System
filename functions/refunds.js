'use strict';
// Phase 09 item 25: refund management. Settings default: manual refunds on, card-service (Razorpay API) refunds OFF, second approval OFF, automatic refunds OFF.
// A refund never moves money by itself. "Manual" means the Super Admin paid it outside and records the bank reference. The API path only runs when the setting is on
// AND an administrator presses Process on an approved refund. Money is counted in paise inside; screens show rupees.
const TYPES = ['full', 'partial', 'setup', 'subscription', 'addon', 'goodwill'];
const STATUSES = ['requested', 'approved', 'processing', 'pending', 'completed', 'rejected', 'failed', 'cancelled']; // LC-022: 'pending' = Razorpay accepted it but has not sent the money yet
const commerce = require('./commerce');
const DEFAULTS = { enabled: true, manual: true, apiRefund: false, dualApproval: false, auto: false, policy: '' };
const SCHOOL = /^[a-z][a-z0-9-]{2,29}$/; const INVOICE = /^[A-Za-z0-9_-]{1,60}$/;
const paise = (v) => Math.round(Number(v) * 100);
const rupees = (p) => Math.round(p) / 100;
const received = (i) => (i.amountPaid !== undefined && i.amountPaid !== null && i.amountPaid !== '' && Number.isFinite(Number(i.amountPaid)) ? Math.max(0, Number(i.amountPaid)) : i.status === 'paid' ? Math.max(0, Number(i.amount) || 0) : 0);
const cleanSettings = (d) => ({ enabled: d.enabled !== false, manual: d.manual !== false, apiRefund: d.apiRefund === true, dualApproval: d.dualApproval === true, auto: false, policy: String(d.policy || '').slice(0, 1500) });
// What can still be refunded on an invoice: what was received, minus refunds done, minus refunds waiting.
const refundable = (inv) => Math.max(0, paise(received(inv)) - paise(inv.refunded || 0) - paise(inv.refundHold || 0));
function check(d, inv, settings) {
  if (!settings.enabled) return { ok: false, error: 'Refund management is switched off in the settings.' };
  if (!SCHOOL.test(String(d.schoolId || ''))) return { ok: false, error: 'Unknown school.' };
  if (!INVOICE.test(String(d.invoiceId || ''))) return { ok: false, error: 'Unknown invoice.' };
  if (!inv) return { ok: false, error: 'That invoice was not found.' };
  if (!TYPES.includes(d.type)) return { ok: false, error: 'Choose a refund type.' };
  const room = refundable(inv); if (room <= 0) return { ok: false, error: 'Nothing is left to refund on this invoice.' };
  const full = d.type === 'full'; const amount = full ? room : paise(d.amount);
  if (!Number.isInteger(amount) || amount <= 0) return { ok: false, error: 'Type the amount to refund in rupees.' };
  if (amount > room) return { ok: false, error: 'The most you can refund on this invoice is Rs ' + rupees(room) + '.' };
  const mode = d.mode === 'api' ? 'api' : 'manual';
  if (mode === 'api' && !settings.apiRefund) return { ok: false, error: 'Card-service refunds are switched off in the settings.' };
  if (mode === 'manual' && !settings.manual) return { ok: false, error: 'Manual refunds are switched off in the settings.' };
  const total = paise(inv.amount); const tax = inv.gst && Number(inv.gst.tax) > 0 && total > 0 ? Math.round(paise(inv.gst.tax) * amount / total) : 0;
  return { ok: true, amount, mode, taxPaise: tax };
}
const csvCell = (v) => { const s = String(v ?? ''); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s; };
const toCsv = (rows) => [['Refund', 'School', 'Invoice', 'Type', 'Status', 'Mode', 'Amount (Rs)', 'Tax part (Rs)', 'Reference', 'Created', 'Completed'], ...rows.map((r) => [r.id, r.schoolId, r.invoiceId, r.type, r.status, r.mode, r.amount, r.tax, r.reference || '', r.createdOn || '', r.completedOn || ''])].map((r) => r.map(csvCell).join(',')).join('\n');

function makeRefundApi({ db, Timestamp, requirePlatformAdmin, accessAudit, today, newId, HttpsError, rzpRefund, rzpPayment = null, rzpRefundsOf = null, rzpRefundGet = null }) {
  const settingsRef = () => db.doc('platformConfig/refundSettings'); const refundRef = (id) => db.doc('platformRefunds/' + id);
  const invRef = (s, i) => db.doc('schools/' + s + '/invoices/' + i);
  const getSettings = async (get) => { const s = await get(settingsRef()); return { ...DEFAULTS, ...(s.exists ? cleanSettings(s.data()) : {}) }; };
  const idOf = (v) => { const id = String(v || ''); if (!/^RF-[A-Za-z0-9-]{4,40}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown refund.'); return id; };
  // The Razorpay payment a card refund goes back to: the one typed in, else the bill's own online payment (the latest verified one).
  const paymentOf = async (tx, schoolId, invoiceId, typed) => { const t = String(typed || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40); if (t) return t;
    const q = await tx.get(invRef(schoolId, invoiceId).collection('payments').where('method', '==', 'gateway'));
    const ok = q.docs.map((x) => x.data()).filter((v) => v.status === 'verified' && /^pay_[A-Za-z0-9]{6,30}$/.test(String(v.reference || '')))
      .sort((a, b) => (Number(b.at && b.at.toMillis ? b.at.toMillis() : 0) - Number(a.at && a.at.toMillis ? a.at.toMillis() : 0)));
    return ok.length ? String(ok[0].reference) : ''; };
  const trail = (r, by, what, extra = {}) => [...(r.history || []), { at: today(), by, what, ...extra }].slice(-30);
  const view = (id, r) => ({ id, schoolId: r.schoolId, invoiceId: r.invoiceId, type: r.type, status: r.status, mode: r.mode, amount: rupees(r.amountPaise), tax: rupees(r.taxPaise || 0), reason: r.reason || '', reference: r.reference || '', createdOn: r.createdOn || '', completedOn: r.completedOn || '', createdBy: r.createdByEmail || '', approvedBy: r.approvedByEmail || '', creditNote: r.creditNote || '', error: r.error || '', history: r.history || [] });
  return {
    async settings(request) { await requirePlatformAdmin(request); return { ...(await getSettings((r) => r.get())), defaults: DEFAULTS }; },
    async saveSettings(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const next = cleanSettings(request.data || {});
      await db.runTransaction(async (tx) => { const old = await getSettings((r) => tx.get(r)); tx.set(settingsRef(), next); accessAudit(tx, uid, email, 'refund-settings', '', '', { before: old, after: next, correlationId: newId('C') }); });
      return next;
    },
    async create(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {};
      const id = d.key && /^[A-Za-z0-9-]{6,40}$/.test(String(d.key)) ? 'RF-' + d.key : newId('RF');
      return db.runTransaction(async (tx) => {
        const [settings, old] = [await getSettings((r) => tx.get(r)), await tx.get(refundRef(id))];
        if (old.exists) return view(id, old.data()); // the same request sent twice
        const invSnap = SCHOOL.test(String(d.schoolId || '')) && INVOICE.test(String(d.invoiceId || '')) ? await tx.get(invRef(d.schoolId, d.invoiceId)) : null;
        const inv = invSnap && invSnap.exists ? invSnap.data() : null; const c = check(d, inv, settings); if (!c.ok) throw new HttpsError('failed-precondition', c.error);
        const payRef = c.mode === 'api' ? await paymentOf(tx, d.schoolId, d.invoiceId, d.paymentRef) : String(d.paymentRef || '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40);
        if (c.mode === 'api' && !payRef) throw new HttpsError('failed-precondition', 'This bill has no online (Razorpay) payment to refund. Use a manual refund, or type the payment id (pay_...).');
        const rec = { schoolId: d.schoolId, invoiceId: d.invoiceId, type: d.type, status: 'requested', mode: c.mode, amountPaise: c.amount, taxPaise: c.taxPaise, reason: String(d.reason || '').slice(0, 300), paymentRef: payRef, createdBy: uid, createdByEmail: email, createdOn: today(), at: Timestamp.now(), history: [{ at: today(), by: email, what: 'requested' }] };
        tx.set(refundRef(id), rec); tx.set(invRef(d.schoolId, d.invoiceId), { refundHold: rupees(paise(inv.refundHold || 0) + c.amount) }, { merge: true });
        accessAudit(tx, uid, email, 'refund-requested', d.schoolId, '', { id, amount: rupees(c.amount), type: d.type, mode: c.mode, correlationId: newId('C') });
        return view(id, rec);
      });
    },
    async approve(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const id = idOf((request.data || {}).id);
      return db.runTransaction(async (tx) => {
        const [settings, s] = [await getSettings((r) => tx.get(r)), await tx.get(refundRef(id))]; if (!s.exists) throw new HttpsError('not-found', 'Unknown refund.');
        const r = s.data(); if (r.status !== 'requested') throw new HttpsError('failed-precondition', 'Only a requested refund can be approved.');
        if (settings.dualApproval && r.createdBy === uid) throw new HttpsError('permission-denied', 'A second administrator must approve this refund.');
        const next = { ...r, status: 'approved', approvedBy: uid, approvedByEmail: email, history: trail(r, email, 'approved') }; tx.set(refundRef(id), next);
        accessAudit(tx, uid, email, 'refund-approved', r.schoolId, '', { id, correlationId: newId('C') }); return view(id, next);
      });
    },
    // Release the money held on the invoice again.
    async close(request, to) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const id = idOf((request.data || {}).id);
      return db.runTransaction(async (tx) => {
        const s = await tx.get(refundRef(id)); if (!s.exists) throw new HttpsError('not-found', 'Unknown refund.'); const r = s.data();
        if (!['requested', 'approved', 'failed'].includes(r.status)) throw new HttpsError('failed-precondition', 'This refund can no longer be ' + to + '.');
        const inv = await tx.get(invRef(r.schoolId, r.invoiceId)); const next = { ...r, status: to, history: trail(r, email, to, { note: String((request.data || {}).note || '').slice(0, 200) }) };
        tx.set(refundRef(id), next); if (inv.exists) tx.set(invRef(r.schoolId, r.invoiceId), { refundHold: Math.max(0, rupees(paise(inv.data().refundHold || 0) - r.amountPaise)) }, { merge: true });
        accessAudit(tx, uid, email, 'refund-' + to, r.schoolId, '', { id, correlationId: newId('C') }); return view(id, next);
      });
    },
    reject(request) { return this.close(request, 'rejected'); },
    cancel(request) { return this.close(request, 'cancelled'); },
    // Manual: the administrator paid it outside the system and types the bank reference.
    async complete(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const id = idOf(d.id); const reference = String(d.reference || '').trim().slice(0, 80);
      if (reference.length < 3) throw new HttpsError('invalid-argument', 'Type the bank or transfer reference of the refund you paid.');
      return db.runTransaction(async (tx) => {
        const s = await tx.get(refundRef(id)); if (!s.exists) throw new HttpsError('not-found', 'Unknown refund.'); const r = s.data();
        if (r.status !== 'approved' || r.mode !== 'manual') throw new HttpsError('failed-precondition', 'Only an approved manual refund can be completed here.');
        const inv = await tx.get(invRef(r.schoolId, r.invoiceId)); if (!inv.exists) throw new HttpsError('failed-precondition', 'The invoice is missing.');
        const i = inv.data(); const next = { ...r, status: 'completed', reference, completedOn: today(), creditNote: 'CN-' + id.slice(3), history: trail(r, email, 'completed', { reference }) };
        tx.set(refundRef(id), next);
        tx.set(invRef(r.schoolId, r.invoiceId), { refunded: rupees(paise(i.refunded || 0) + r.amountPaise), refundHold: Math.max(0, rupees(paise(i.refundHold || 0) - r.amountPaise)) }, { merge: true });
        accessAudit(tx, uid, email, 'refund-completed', r.schoolId, '', { id, amount: rupees(r.amountPaise), reference, correlationId: newId('C') }); return view(id, next);
      });
    },
    // Card-service refund. Off unless the setting is on; runs only when an administrator presses Process on an approved refund.
    async process(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const id = idOf((request.data || {}).id);
      const r = await db.runTransaction(async (tx) => {
        const [settings, s] = [await getSettings((x) => tx.get(x)), await tx.get(refundRef(id))]; if (!s.exists) throw new HttpsError('not-found', 'Unknown refund.'); const x = s.data();
        if (!settings.apiRefund) throw new HttpsError('failed-precondition', 'Card-service refunds are switched off in the settings.');
        if (x.status !== 'approved' || x.mode !== 'api') throw new HttpsError('failed-precondition', 'Only an approved card-service refund can be processed.');
        const payRef = await paymentOf(tx, x.schoolId, x.invoiceId, x.paymentRef); // a refund made before the id was filled in by itself
        if (!payRef) throw new HttpsError('failed-precondition', 'This refund has no payment id to refund against.');
        tx.set(refundRef(id), { ...x, paymentRef: payRef, status: 'processing', history: trail(x, email, 'processing') }); return { ...x, paymentRef: payRef };
      });
      let result; try {
        // LC-022: Razorpay's own figures cap the refund (captured amount minus what was already refunded there), and a refund
        // that Razorpay already made for this request (a retry after a time-out) is used instead of asking twice.
        if (rzpRefundsOf) { const list = await rzpRefundsOf(r.paymentRef); const hit = ((list && list.items) || []).find((x) => x.notes && x.notes.refundId === id); if (hit) result = hit; }
        if (!result && rzpPayment) { const pay = await rzpPayment(r.paymentRef); const room = commerce.providerRoom(pay);
          if (r.amountPaise > room) { const e = new HttpsError('failed-precondition', 'Razorpay shows only Rs ' + rupees(room) + ' left to refund on this payment.'); e.keepApproved = true; throw e; } }
        if (!result) result = await rzpRefund(r.paymentRef, r.amountPaise, id);
      } catch (caught) { let error = caught;
        // Razorpay pays refunds from the account balance; a refund bigger than the balance (a new payment counts only once it settles)
        // comes back as a bare "invalid request sent". Nothing was sent, so the refund stays approved to try again later.
        if (error && /invalid request sent/i.test(String(error.message || ''))) { const e = new HttpsError('failed-precondition', 'Razorpay did not take this refund. This usually means the Razorpay balance is lower than the refund: refunds are paid from the balance, and a new payment counts only after it settles. Check the balance in the Razorpay dashboard and press Process again later, or refund a smaller amount.'); e.keepApproved = true; error = e; }
        if (error && error.keepApproved) { await refundRef(id).set({ ...r, status: 'approved', history: trail(r, email, 'refused by the Razorpay check') }); throw error; }
        await refundRef(id).set({ ...r, status: 'failed', error: String(error && error.message || 'failed').slice(0, 200), history: trail(r, email, 'failed') }); throw error;
      }
      const state = commerce.refundStateOf(result && result.status ? result.status : 'processed');
      if (state !== 'completed') {
        const next = { ...r, status: state, razorpayRefundId: String(result && result.id || ''), reference: String(result && result.id || '').slice(0, 60), history: trail(r, email, state === 'pending' ? 'sent to Razorpay, waiting' : 'Razorpay failed it') };
        await refundRef(id).set(next); return view(id, next);
      }
      return db.runTransaction(async (tx) => {
        const s = await tx.get(refundRef(id)); const x = s.data(); const inv = await tx.get(invRef(x.schoolId, x.invoiceId)); const i = inv.exists ? inv.data() : {};
        const next = { ...x, status: 'completed', reference: String(result && result.id || '').slice(0, 60), razorpayRefundId: String(result && result.id || ''), completedOn: today(), creditNote: 'CN-' + id.slice(3), history: trail(x, email, 'completed', { reference: String(result && result.id || '') }) };
        tx.set(refundRef(id), next);
        if (inv.exists) tx.set(invRef(x.schoolId, x.invoiceId), { refunded: rupees(paise(i.refunded || 0) + x.amountPaise), refundHold: Math.max(0, rupees(paise(i.refundHold || 0) - x.amountPaise)) }, { merge: true });
        accessAudit(tx, uid, email, 'refund-completed', x.schoolId, '', { id, amount: rupees(x.amountPaise), reference: next.reference, correlationId: newId('C') }); return view(id, next);
      });
    },
    // LC-022: Razorpay's later word on a refund (webhook refund.processed / refund.failed, or the sync). Runs once; a finished refund never changes.
    async providerUpdate({ refundId, razorpayRefundId, status }) {
      let id = refundId && /^RF-[A-Za-z0-9-]{4,40}$/.test(refundId) ? refundId : '';
      if (!id && razorpayRefundId) { const q = await db.collection('platformRefunds').where('razorpayRefundId', '==', String(razorpayRefundId)).limit(1).get(); if (!q.empty) id = q.docs[0].id; }
      if (!id) return { ok: false, why: 'not ours' };
      const to = commerce.refundStateOf(status); if (to === 'pending') return { ok: true, unchanged: true };
      return db.runTransaction(async (tx) => {
        const s = await tx.get(refundRef(id)); if (!s.exists) return { ok: false, why: 'unknown' }; const x = s.data();
        if (!['pending', 'processing'].includes(x.status)) return { ok: true, unchanged: true };
        const inv = await tx.get(invRef(x.schoolId, x.invoiceId)); const i = inv.exists ? inv.data() : {};
        if (to === 'failed') { tx.set(refundRef(id), { ...x, status: 'failed', error: 'Razorpay failed this refund', history: trail(x, 'razorpay', 'failed') }); return { ok: true, status: 'failed' }; }
        tx.set(refundRef(id), { ...x, status: 'completed', completedOn: today(), creditNote: 'CN-' + id.slice(3), razorpayRefundId: String(razorpayRefundId || x.razorpayRefundId || ''), history: trail(x, 'razorpay', 'completed') });
        if (inv.exists) tx.set(invRef(x.schoolId, x.invoiceId), { refunded: rupees(paise(i.refunded || 0) + x.amountPaise), refundHold: Math.max(0, rupees(paise(i.refundHold || 0) - x.amountPaise)) }, { merge: true });
        accessAudit(tx, 'razorpay', '', 'refund-completed', x.schoolId, '', { id, amount: rupees(x.amountPaise), reference: String(razorpayRefundId || ''), correlationId: newId('C') });
        return { ok: true, status: 'completed' };
      });
    },
    async sync(request) {
      await requirePlatformAdmin(request); if (!rzpRefundGet) return { checked: 0, changed: 0 };
      const q = await db.collection('platformRefunds').where('status', '==', 'pending').limit(50).get(); let changed = 0;
      for (const d of q.docs) { const x = d.data(); if (!x.razorpayRefundId) continue; try { const r = await rzpRefundGet(x.razorpayRefundId); const u = await this.providerUpdate({ refundId: d.id, razorpayRefundId: x.razorpayRefundId, status: r && r.status });
        if (u.status) changed++; } catch (error) { /* tried again next time */ } }
      return { checked: q.size, changed };
    },
    async list(request) {
      await requirePlatformAdmin(request); const snap = await db.collection('platformRefunds').limit(500).get();
      const items = snap.docs.map((x) => view(x.id, x.data())).sort((a, b) => String(b.createdOn).localeCompare(String(a.createdOn)));
      const by = { status: {}, type: {}, month: {} }; let done = 0;
      for (const r of items) { by.status[r.status] = (by.status[r.status] || 0) + 1; by.type[r.type] = (by.type[r.type] || 0) + (r.status === 'completed' ? r.amount : 0); if (r.status === 'completed') { done += r.amount; const m = String(r.completedOn).slice(0, 7); by.month[m] = (by.month[m] || 0) + r.amount; } }
      return { items, summary: { by, completedTotal: Math.round(done * 100) / 100 }, csv: toCsv(items) };
    },
  };
}
module.exports = { TYPES, STATUSES, DEFAULTS, cleanSettings, refundable, check, toCsv, makeRefundApi };
