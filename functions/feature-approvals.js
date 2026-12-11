'use strict';
// Phase 09 item 09: where the owner approves the dependency list and marks each feature ready or not ready. Records who and when. Server-only document.
const reg = require('./plan-registry');
const FEATURES = reg.registry.features.map((f) => ({ id: f.id, name: f.name, category: f.category, tier: f.tier }));
function makeApprovalApi({ db, Timestamp, requirePlatformAdmin, accessAudit, newId, today, HttpsError }) {
  const ref = () => db.doc('platformConfig/featureApprovals');
  const summary = (d) => { const ready = d.ready || {}; const readyCount = FEATURES.filter((f) => ready[f.id] === true).length; return { total: FEATURES.length, ready: readyCount, notReady: FEATURES.length - readyCount }; };
  return {
    async get(request) {
      await requirePlatformAdmin(request); const s = await ref().get(); const d = s.exists ? s.data() : {};
      return { features: FEATURES.map((f) => ({ ...f, ready: (d.ready || {})[f.id] === true })), dependenciesApproved: d.dependenciesApproved === true, approvedBy: d.approvedBy || '', approvedOn: d.approvedOn || '', version: d.version || 0, summary: summary(d) };
    },
    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {};
      const ready = {}; for (const f of FEATURES) ready[f.id] = !!(d.ready && d.ready[f.id] === true);
      if (d.ready && Object.keys(d.ready).some((k) => !FEATURES.some((f) => String(f.id) === String(k)))) throw new HttpsError('invalid-argument', 'Unknown feature number.');
      return db.runTransaction(async (tx) => {
        const s = await tx.get(ref()); const old = s.exists ? s.data() : {}; const approved = d.dependenciesApproved === true;
        const next = { ready, dependenciesApproved: approved, approvedBy: approved ? (old.dependenciesApproved ? old.approvedBy : email) : '', approvedOn: approved ? (old.dependenciesApproved ? old.approvedOn : today()) : '', version: (old.version || 0) + 1, at: Timestamp.now() };
        tx.set(ref(), next);
        accessAudit(tx, uid, email, 'feature-approvals', '', '', { before: { dependenciesApproved: old.dependenciesApproved === true, ready: summary(old).ready }, after: { dependenciesApproved: approved, ready: summary(next).ready }, correlationId: newId('C') });
        return { ok: true, summary: summary(next), dependenciesApproved: approved };
      });
    },
  };
}
module.exports = { FEATURES, makeApprovalApi };
