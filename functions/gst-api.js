'use strict';
// GST settings for the Super Admin: draft, preview, publish, discard, history. Everything lives in platform-only documents that have no browser rules:
//   platformConfig/gst (published)  platformConfig/gstDraft (draft)  platformGstHistory/<id> (one line per publish)
// Nothing here changes an issued invoice. Settings apply to invoices made after the effective date.
const G = require('./gst');
const PUB = 'platformConfig/gst'; const DRAFT = 'platformConfig/gstDraft';

module.exports = function make({ db, Timestamp, requirePlatformAdmin, accessAudit, newEventId, today, HttpsError }) {
  const bad = (m) => { throw new HttpsError('invalid-argument', m); };
  const load = async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null; };
  const strip = (d) => { if (!d) return null; const { enabled, mode, ratePct, overrides, business } = d; return { enabled: enabled === true, mode: mode || 'disabled', ratePct: Number(ratePct) || 0, overrides: overrides || {}, business: { ...G.blank().business, ...(business || {}) } }; };
  const view = async () => {
    const [pub, draft, hist] = await Promise.all([load(PUB), load(DRAFT), db.collection('platformGstHistory').orderBy('at', 'desc').limit(30).get()]);
    const p = strip(pub) || G.blank(); const d = draft ? strip(draft) : null;
    return { published: p, publishedVersion: pub ? Number(pub.version) || 0 : 0, publishedAt: pub && pub.publishedAt && pub.publishedAt.toMillis ? pub.publishedAt.toMillis() : 0, collectingToday: G.collecting(p, today()),
      draft: d, hasDraft: !!d, missingForDraft: G.missing(d || p), missingForPublished: G.missing(p), services: G.SERVICES,
      history: hist.docs.map((x) => { const v = x.data(); return { id: x.id, version: v.version, at: v.at && v.at.toMillis ? v.at.toMillis() : 0, by: v.byEmail || '', changes: v.changes || [], effectiveOn: v.effectiveOn || '' }; }) };
  };
  return {
    async get(request) { await requirePlatformAdmin(request); return view(); },
    async saveDraft(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      const c = G.clean((request.data || {}).config); if (!c.ok) bad(c.error);
      await db.doc(DRAFT).set({ ...c.config, savedBy: email, savedAt: Timestamp.now() });
      return { ok: true, missing: G.missing(c.config) };
    },
    // Works out the tax for an amount using the draft (or the published settings if no draft). Writes nothing.
    async preview(request) {
      await requirePlatformAdmin(request);
      const d = request.data || {}; const draft = await load(DRAFT); const pub = await load(PUB);
      const cfgRaw = d.config ? G.clean(d.config) : { ok: true, config: strip(draft) || strip(pub) || G.blank() }; if (!cfgRaw.ok) bad(cfgRaw.error);
      const cfg = cfgRaw.config; const rows = []; const sample = Number(d.amount);
      if (!(sample >= 0) || sample > 100000000) bad('Give a sample amount in rupees.');
      for (const [key, label] of G.SERVICES) {
        // The preview shows the tax as if GST were on, using the draft's numbers, so you can check them before switching it on.
        const asOn = { ...cfg, enabled: true, mode: cfg.mode === 'disabled' ? 'exclusive' : cfg.mode, business: { ...cfg.business, effectiveOn: cfg.business.effectiveOn || '2000-01-01' } };
        const sc = asOn.business.stateCode || '19'; const filler = { ...asOn.business, gstin: sc + 'AAAAA0000A1Z5', pan: 'AAAAA0000A', legalName: 'x', address: 'x', state: 'x', stateCode: sc, pin: '000000', sac: asOn.business.sac || '9983' };
        const forced = G.compute({ amount: sample, service: key, config: { ...asOn, business: filler }, customerStateCode: String(d.customerStateCode || ''), today: today() });
        rows.push({ service: key, label, ...forced });
      }
      return { ok: true, mode: cfg.mode === 'disabled' ? 'exclusive (shown for checking only)' : cfg.mode, sample, rows, note: cfg.enabled ? 'GST is set to on in this draft.' : 'GST is OFF in this draft. These rows only show what would be charged if you switched it on.' };
    },
    async discard(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      await db.doc(DRAFT).delete(); return { ok: true };
    },
    async publish(request) {
      const { uid, email } = await requirePlatformAdmin(request, { sensitive: true });
      return db.runTransaction(async (tx) => {
        const [dSnap, pSnap] = await Promise.all([tx.get(db.doc(DRAFT)), tx.get(db.doc(PUB))]);
        if (!dSnap.exists) throw new HttpsError('failed-precondition', 'There is no draft to publish. Save a draft first.');
        const c = G.clean(strip(dSnap.data())); if (!c.ok) throw new HttpsError('invalid-argument', c.error);
        const chk = G.publishCheck(c.config); if (!chk.ok) throw new HttpsError('failed-precondition', chk.error);
        const before = pSnap.exists ? strip(pSnap.data()) : G.blank(); const changes = G.diff(before, c.config);
        if (!changes.length) throw new HttpsError('failed-precondition', 'The draft is the same as what is published.');
        const version = (pSnap.exists ? Number(pSnap.data().version) || 0 : 0) + 1; const histId = newEventId('GH');
        const auditId = accessAudit(tx, uid, email, 'gst-publish', '', '', { version, changes });
        tx.set(db.doc(PUB), { ...c.config, version, publishedAt: Timestamp.now(), publishedBy: email, auditId });
        tx.set(db.doc('platformGstHistory/' + histId), { version, at: Timestamp.now(), by: uid, byEmail: email, before, after: c.config, changes, effectiveOn: c.config.business.effectiveOn, auditId });
        tx.delete(db.doc(DRAFT));
        return { ok: true, version, changes };
      });
    },
    // What the public pricing page may know.
    async publicInfo() { const pub = strip(await load(PUB)); return G.publicView(pub || G.blank(), today()); },
    // The tax for an invoice line, read by the nightly billing job and the quote function. Never throws: no tax is the safe answer.
    async forLine({ amount, service, customerStateCode }) {
      try { const raw = await load(PUB); const pub = strip(raw); if (!pub) return null; const r = G.compute({ amount, service, config: pub, customerStateCode, today: today() }); return r.ok && r.collecting ? { ...r, gstin: pub.business.gstin, supplierName: pub.business.legalName, sac: pub.business.sac, version: Number(raw.version) || 0 } : null; } catch (e) { return null; }
    },
  };
};
