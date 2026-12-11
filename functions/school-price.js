'use strict';
// Phase 09 item 17: a special price for one school. Only the Super Admin can set it. It changes nothing for any other school and
// nothing until it is used. "Clear" puts the school back on the plan's list price. Issued invoices are never touched.
const ID = /^[a-z][a-z0-9-]{2,29}$/;
const whole = (v, min, max) => { const n = typeof v === 'number' ? v : /^\d{1,10}$/.test(String(v ?? '').trim()) ? Number(v) : NaN; return Number.isInteger(n) && n >= min && n <= max ? n : NaN; };
function checkSet(d, billing) {
  if (!ID.test(String(d.schoolId || ''))) return { ok: false, error: 'Unknown school.' };
  if (!billing) return { ok: false, error: 'This school has no billing record.' };
  if (['cancelled', 'expired'].includes(billing.status)) return { ok: false, error: 'This school is cancelled. Reactivate it first.' };
  const monthly = whole(d.monthlyPrice, 1, 10000000); if (Number.isNaN(monthly)) return { ok: false, error: 'The monthly price is a whole number of rupees above 0.' };
  const months = [3, 6, 12].includes(Number(billing.cycleMonths)) ? Number(billing.cycleMonths) : 1;
  const amount = d.amount === undefined || d.amount === '' ? monthly * months : whole(d.amount, 1, 100000000);
  if (Number.isNaN(amount)) return { ok: false, error: 'The amount for one billing cycle is a whole number of rupees above 0.' };
  if (amount > monthly * months) return { ok: false, error: 'The cycle amount cannot be more than ' + months + ' months at the monthly price.' };
  return { ok: true, monthly, months, amount };
}
function makeSchoolPriceApi({ db, Timestamp, requirePlatformAdmin, accessAudit, HttpsError }) {
  const base = (id) => 'schools/' + id;
  const idOf = (request) => { const id = String((request.data || {}).schoolId || ''); if (!ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.'); return id; };
  return {
    async get(request) {
      await requirePlatformAdmin(request); const id = idOf(request);
      const [b, price] = await Promise.all([db.doc(base(id) + '/billing/main').get(), db.doc(base(id) + '/billing/price').get()]);
      if (!b.exists) throw new HttpsError('not-found', 'This school has no billing record.');
      const plan = await db.doc('plans/' + b.data().plan).get();
      return { schoolId: id, plan: b.data().plan || '', status: b.data().status || '', cycleMonths: b.data().cycleMonths || 1, monthlyPrice: b.data().monthlyPrice || 0, listMonthly: plan.exists ? plan.data().monthlyPrice : null, special: b.data().specialPrice === true, agreedAmount: price.exists ? price.data().amount : null };
    },
    async set(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const id = idOf(request);
      return db.runTransaction(async (tx) => {
        const b = await tx.get(db.doc(base(id) + '/billing/main')); const c = checkSet(d, b.exists ? b.data() : null);
        if (!c.ok) throw new HttpsError('failed-precondition', c.error);
        const old = b.data();
        tx.set(db.doc(base(id) + '/billing/main'), { monthlyPrice: c.monthly, specialPrice: true }, { merge: true });
        tx.set(db.doc(base(id) + '/billing/price'), { planId: old.plan, cycleMonths: c.months, monthlyPrice: c.monthly, amount: c.amount, discountPercent: 0, special: true, setBy: uid, at: Timestamp.now() });
        accessAudit(tx, uid, email, 'school-special-price', id, '', { before: { monthlyPrice: old.monthlyPrice || 0, special: old.specialPrice === true }, after: { monthlyPrice: c.monthly, amount: c.amount, months: c.months } });
        return { ok: true, monthlyPrice: c.monthly, amount: c.amount, cycleMonths: c.months, note: 'New invoices use this price from the next renewal. Invoices already issued are not changed. If the school pays by autopay, the autopay amount must be set up again.' };
      });
    },
    async clear(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const id = idOf(request);
      return db.runTransaction(async (tx) => {
        const b = await tx.get(db.doc(base(id) + '/billing/main')); if (!b.exists) throw new HttpsError('not-found', 'This school has no billing record.');
        const plan = await tx.get(db.doc('plans/' + b.data().plan)); if (!plan.exists) throw new HttpsError('failed-precondition', 'The school plan was not found.');
        const list = Math.round(Number(plan.data().monthlyPrice));
        tx.set(db.doc(base(id) + '/billing/main'), { monthlyPrice: list, specialPrice: false }, { merge: true }); tx.delete(db.doc(base(id) + '/billing/price'));
        accessAudit(tx, uid, email, 'school-special-price-clear', id, '', { before: { monthlyPrice: b.data().monthlyPrice || 0 }, after: { monthlyPrice: list } });
        return { ok: true, monthlyPrice: list };
      });
    },
  };
}
module.exports = { checkSet, makeSchoolPriceApi };
