'use strict';
// Phase 09 item 01: custom plans. The four tiers (Light, Starter, Elite, Growth) stay as they are. A custom plan is another plan the Super Admin
// creates for particular schools: its own name, prices and limits, with the features of one of the four tiers ("based on").
// It is never shown on the public pricing page. Schools already on a plan are not changed by creating or editing a custom plan.
const TIERS = ['light', 'starter', 'elite', 'growth'];
const NUMS = { monthlyPrice: 10000000, quarterlyPrice: 30000000, halfYearlyPrice: 60000000, yearlyPrice: 100000000, setupFee: 10000000, studentLimit: 1000000, staffLimit: 1000000, storageMb: 10000000 };
const LABEL = { monthlyPrice: 'monthly price', quarterlyPrice: 'quarterly price', halfYearlyPrice: 'half-yearly price', yearlyPrice: 'yearly price', setupFee: 'setup fee', studentLimit: 'student limit', staffLimit: 'staff limit', storageMb: 'storage (MB)' };
const whole = (v) => (typeof v === 'number' ? v : /^\d{1,10}$/.test(String(v ?? '').trim()) ? Number(v) : NaN);
const slug = (name) => String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 18);
function check(d) {
  const name = String(d.name || '').trim().slice(0, 60); if (name.length < 2) return { ok: false, error: 'Type a plan name.' };
  if (!TIERS.includes(d.basedOn)) return { ok: false, error: 'Choose which of the four plans this one takes its features from.' };
  const out = { name, description: String(d.description || '').trim().slice(0, 200), basedOn: d.basedOn, active: d.active === true };
  for (const [k, max] of Object.entries(NUMS)) { const n = whole(d[k]); if (!Number.isInteger(n) || n < 0 || n > max) return { ok: false, error: 'The ' + LABEL[k] + ' must be a whole number from 0 to ' + max + '.' }; out[k] = n; }
  if (!(out.monthlyPrice > 0)) return { ok: false, error: 'Set a monthly price above 0.' };
  for (const [k, m] of [['quarterlyPrice', 3], ['halfYearlyPrice', 6], ['yearlyPrice', 12]]) if (out[k] > out.monthlyPrice * m) return { ok: false, error: 'The ' + LABEL[k] + ' is more than ' + m + ' months at the monthly price.' };
  return { ok: true, plan: out };
}
function makeCustomPlanApi({ db, Timestamp, requirePlatformAdmin, accessAudit, newId, HttpsError }) {
  const ref = (id) => db.doc('plans/' + id);
  const idOf = (v) => { const id = String(v || ''); if (!/^c-[a-z0-9-]{2,26}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown custom plan.'); return id; };
  return {
    async list(request) { await requirePlatformAdmin(request); const snap = await db.collection('plans').where('custom', '==', true).limit(100).get(); return { items: snap.docs.map((x) => ({ id: x.id, ...x.data(), updatedAt: undefined })) }; },
    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const c = check(d); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
      const id = d.id ? idOf(d.id) : 'c-' + (slug(c.plan.name) || 'plan') + '-' + Math.random().toString(36).slice(2, 6);
      return db.runTransaction(async (tx) => {
        const old = await tx.get(ref(id)); if (old.exists && old.data().custom !== true) throw new HttpsError('failed-precondition', 'That is not a custom plan.');
        if (d.id && !old.exists) throw new HttpsError('not-found', 'Unknown custom plan.');
        const doc = { ...c.plan, custom: true, features: (old.exists && old.data().features) || [], historyId: newId('H'), updatedBy: uid, updatedAt: Timestamp.now() };
        tx.set(ref(id), doc);
        accessAudit(tx, uid, email, old.exists ? 'custom-plan-edit' : 'custom-plan-create', '', '', { id, before: old.exists ? { monthlyPrice: old.data().monthlyPrice, active: old.data().active } : null, after: { monthlyPrice: c.plan.monthlyPrice, active: c.plan.active, basedOn: c.plan.basedOn }, correlationId: newId('C') });
        return { id, ...c.plan, note: 'Schools already on this plan keep what they have agreed. Use "Change plan" on a school to move it to this plan.' };
      });
    },
  };
}
module.exports = { TIERS, check, makeCustomPlanApi };
