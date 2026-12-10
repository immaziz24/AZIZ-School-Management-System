'use strict';
// Four-plan Phase 04: Feature Manager draft (Rev 2). Saves the minimum plan of each feature as a DRAFT only.
// Stored in platformConfig/featureDraft (no browser rule: only these functions read and write it).
// Publishing a tier change is NOT here: it affects customers, so it needs the owner's approval and a later phase.
const reg = require('./plan-registry');
const ORDER = reg.ORDER;
const DEP = {}; // { featureId: [prerequisite ids] }. Empty until the owner approves a dependency list; the checks below already work.

const LOCKED_KINDS = new Set(['mandatory', 'platform']);
const rows = () => reg.registry.features;
const rank = (t) => ORDER.indexOf(t);

function defaults() { const m = {}; for (const f of rows()) m[f.id] = f.tier; return m; }
// A draft is { tiers: { id: 'light'|... } }. Anything missing falls back to the Rev 2 draft tier.
function merge(saved) { const m = defaults(); for (const [k, v] of Object.entries(saved || {})) if (m[k] !== undefined && ORDER.includes(v)) m[k] = v; return m; }

function counts(tiers) { return ORDER.map((p, i) => rows().filter((f) => rank(tiers[f.id]) <= i).length); }

function findCycle(dep) {
  const state = {}; const visit = (n, path) => { if (state[n] === 1) return path.concat(n); if (state[n] === 2) return null; state[n] = 1; for (const d of dep[n] || []) { const c = visit(d, path.concat(n)); if (c) return c; } state[n] = 2; return null; };
  for (const n of Object.keys(dep)) { const c = visit(n, []); if (c) return c; } return null;
}

// Returns { errors, warnings } in plain words. Errors block saving; warnings are shown.
function check(tiers, dep = DEP) {
  const errors = []; const warnings = [];
  for (const f of rows()) {
    const t = tiers[f.id];
    if (!ORDER.includes(t)) { errors.push(String(f.id).padStart(3, '0') + ' ' + f.name + ': choose Light, Starter, Elite or Growth.'); continue; }
    if (f.kind === 'mandatory' && t !== 'light') errors.push(String(f.id).padStart(3, '0') + ' ' + f.name + ' is shared security or infrastructure. It must stay in every plan (Light).');
    if (f.kind === 'platform' && t !== f.tier) errors.push(String(f.id).padStart(3, '0') + ' ' + f.name + ' is an AZIZ-only tool. Its plan cannot be changed here.');
    if (f.kind === 'mixed' && t !== f.tier) warnings.push(String(f.id).padStart(3, '0') + ' ' + f.name + ' mixes shared and premium parts. Split it into parts before moving it.');
  }
  const cyc = findCycle(dep); if (cyc) errors.push('These features depend on each other in a circle: ' + cyc.join(' > ') + '.');
  for (const [id, pre] of Object.entries(dep)) for (const p of pre) if (tiers[p] !== undefined && tiers[id] !== undefined && rank(tiers[p]) > rank(tiers[id])) warnings.push(String(id).padStart(3, '0') + ' needs ' + String(p).padStart(3, '0') + ', which sits in a higher plan. Schools on ' + tiers[id] + ' would not get it working.');
  return { errors, warnings };
}

// What changed against the Rev 2 draft file (the registry as shipped).
function diff(tiers) { return rows().filter((f) => tiers[f.id] !== f.tier).map((f) => ({ id: f.id, name: f.name, from: f.tier, to: tiers[f.id] })); }

function view(saved, revision) {
  const tiers = merge(saved); const c = check(tiers);
  return { revision: revision || 0, published: false, counts: counts(tiers), target: [45, 70, 136, 158], errors: c.errors, warnings: c.warnings, changed: diff(tiers),
    rows: rows().map((f) => ({ id: f.id, name: f.name, category: f.category, kind: f.kind, locked: LOCKED_KINDS.has(f.kind), today: f.currentTier, rev2: f.tier, tier: tiers[f.id] })) };
}

function makeFeatureManagerApi({ db, requirePlatformAdmin, adminAudit, now, HttpsError }) {
  const ref = () => db.doc('platformConfig/featureDraft');
  return {
    async get(request) {
      await requirePlatformAdmin(request);
      const s = await ref().get(); const d = s.exists ? s.data() : {};
      return view(d.tiers, d.revision);
    },
    async save(request) {
      const { uid, email } = await requirePlatformAdmin(request);
      const incoming = (request.data && request.data.tiers) || {};
      if (typeof incoming !== 'object' || Array.isArray(incoming)) throw new HttpsError('invalid-argument', 'Send the plan for each feature.');
      const keys = Object.keys(incoming);
      if (keys.length > 158) throw new HttpsError('invalid-argument', 'Too many features.');
      for (const k of keys) if (!/^\d{1,3}$/.test(k) || !rows().some((f) => String(f.id) === String(Number(k)))) throw new HttpsError('invalid-argument', 'Unknown feature number ' + String(k).slice(0, 10) + '.');
      const clean = {}; for (const k of keys) { if (!ORDER.includes(incoming[k])) throw new HttpsError('invalid-argument', 'Feature ' + k + ': choose Light, Starter, Elite or Growth.'); clean[Number(k)] = incoming[k]; }
      const tiers = merge(clean); const c = check(tiers);
      if (c.errors.length) throw new HttpsError('invalid-argument', c.errors[0]);
      const only = {}; for (const f of rows()) if (tiers[f.id] !== f.tier) only[f.id] = tiers[f.id]; // keep only the differences from Rev 2
      const out = await db.runTransaction(async (tx) => {
        const s = await tx.get(ref()); const rev = ((s.exists && s.data().revision) || 0) + 1;
        tx.set(ref(), { tiers: only, revision: rev, setBy: uid, setAt: now() });
        return view(only, rev);
      });
      await adminAudit(uid, email, 'feature-draft-saved', '', '', { revision: out.revision, changed: out.changed.length });
      return out;
    },
  };
}
module.exports = { makeFeatureManagerApi, check, merge, counts, diff, view, findCycle, ORDER };
