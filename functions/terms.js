'use strict';
// Plan details the owner types in: longer billing prices, support, setup services, add-on prices and policies.
// Stored in platformConfig/commercialTerms. Written and read only through these functions (no browser rule).
// These are saved as notes of the offer. Billing, invoices and quotes do not use them yet.

const PLAN_IDS = ['light', 'starter', 'elite', 'growth'];
const PLAN_KEYS = ['quarterlyPrice', 'halfYearlyPrice', 'supportTier', 'responseTime', 'setupServices'];
const COMMON_KEYS = ['gst', 'discounts', 'limits', 'addons', 'billing', 'renewalReminders', 'gracePeriod', 'upgradeDowngrade', 'refunds', 'dataExport'];
const MAX = 1000;

const clean = (src, keys) => Object.fromEntries(keys.map((k) => [k, String((src && src[k]) ?? '').trim().slice(0, MAX)]));
const cleanTerms = (data) => ({
  common: clean(data && data.common, COMMON_KEYS),
  plans: Object.fromEntries(PLAN_IDS.map((id) => [id, clean(data && data.plans && data.plans[id], PLAN_KEYS)])),
});

function makeTermsApi({ db, requirePlatformAdmin, adminAudit, now }) {
  const ref = () => db.doc('platformConfig/commercialTerms');
  return {
    async get(request) {
      await requirePlatformAdmin(request);
      const snap = await ref().get();
      return cleanTerms(snap.exists ? snap.data() : {});
    },
    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const terms = cleanTerms(request.data);
      await adminAudit(uid, email, 'commercial-terms-saved', '', '', { filled: Object.values(terms.common).filter(Boolean).length });
      await ref().set({ ...terms, setAt: now(), setBy: uid });
      return terms;
    },
  };
}

module.exports = { PLAN_IDS, PLAN_KEYS, COMMON_KEYS, cleanTerms, makeTermsApi };
