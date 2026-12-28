'use strict';
// Access Control Centre, Mark 01 Phase 03 (ACC013-ACC018): the one server reader of a school's plan, and plan checks by registry feature.
// Owner decision (28 Dec 2026): the server reads the plan exactly as the screen does (public/plan-modules.mjs gateOf):
//   growth / elite / starter / light -> that plan; a custom plan -> its base plan (plans/{id}.basedOn, else billing/price.basedOn);
//   free trial, registered-not-paid, no plan, or an older plan with no base (like "standard") -> no plan lock ('').
// Read-only and suspended schools are handled elsewhere (canChange / assertWritable); this only decides what a plan includes.
// The plan always comes from the school's server records, never from the request or a login token.
const reg = require('./acc-registry');

const RANK = ['light', 'starter', 'elite', 'growth'];
const SCHOOL_RE = /^[a-z][a-z0-9-]{2,29}$/;

// The same decision as plan-modules.mjs gateOf: '' means "no plan lock".
function gateOf(billing, basedOn = '') {
  const b = billing || {};
  if (b.status === 'trial' || b.status === 'pending' || !b.plan) return '';
  const p = String(b.plan).toLowerCase();
  if (RANK.includes(p)) return p;
  return RANK.includes(basedOn) ? basedOn : '';
}
const opens = (gate, tier) => !tier || !gate || RANK.indexOf(gate) >= RANK.indexOf(tier);

async function resolveSchoolPlan(db, schoolId) {
  if (!SCHOOL_RE.test(String(schoolId || ''))) return { gate: '', known: false };
  const snap = await db.doc('schools/' + schoolId + '/billing/main').get();
  const b = snap.exists ? snap.data() : null;
  let basedOn = '';
  if (b && b.plan && !RANK.includes(String(b.plan).toLowerCase()) && b.status !== 'trial' && b.status !== 'pending') {
    const [pd, price] = await Promise.all([db.doc('plans/' + String(b.plan)).get(), db.doc('schools/' + schoolId + '/billing/price').get()]);
    basedOn = String((pd.exists && pd.data().basedOn) || (price.exists && price.data().basedOn) || '');
  }
  return { gate: gateOf(b, basedOn), known: true, plan: b ? String(b.plan || '') : '', status: b ? String(b.status || '') : '' };
}

// ACC014: is this feature in the plan? Unknown features are refused (fail closed); coaching and always-open entries have no plan.
function featureOpen(gate, name) {
  const f = reg.resolve(name);
  if (!f) return { open: false, reason: 'unknown-feature' };
  if (!f.plan) return { open: true, reason: 'not-plan-controlled', feature: f.id };
  if (!opens(gate, f.plan)) return { open: false, reason: 'not-in-plan', minPlan: f.plan, feature: f.id };
  return { open: true, reason: 'in-plan', feature: f.id };
}

const LOCK_TEXT = 'Your school plan does not include this feature. The owner can upgrade in Plan and billing.';
async function requireSchoolPlan(db, HttpsError, schoolId, name) {
  const p = await resolveSchoolPlan(db, schoolId);
  if (!p.known) throw new HttpsError('invalid-argument', 'Unknown school.'); // never open for a school we could not read
  const r = featureOpen(p.gate, name);
  if (!r.open) throw new HttpsError('permission-denied', r.reason === 'unknown-feature' ? 'This feature is not available.' : LOCK_TEXT);
  return { ...r, gate: p.gate };
}

// For a plan feature that sits inside a screen every plan has (for example AI drafting on the Website screen): check the tier itself.
async function requireSchoolTier(db, HttpsError, schoolId, tier) {
  const p = await resolveSchoolPlan(db, schoolId);
  if (!p.known) throw new HttpsError('invalid-argument', 'Unknown school.');
  if (!RANK.includes(tier) || !opens(p.gate, tier)) throw new HttpsError('permission-denied', LOCK_TEXT);
  return { open: true, gate: p.gate };
}

// ACC015: no parent or student logins on AZIZ Light (a custom plan based on Light counts as Light).
async function familyAllowed(db, schoolId) { const p = await resolveSchoolPlan(db, schoolId); return p.known && p.gate !== 'light'; }
async function requireFamilyPortal(db, HttpsError, schoolId) {
  if (!(await familyAllowed(db, schoolId))) throw new HttpsError('permission-denied', 'Your school plan does not include this feature.');
  return { allowed: true };
}

// ACC018: what a signed-in member may see as open or locked. No other school's data, no prices, no keys.
function contract(gate, { policyRevision = '' } = {}) {
  const s = reg.summary();
  const features = {};
  for (const f of reg.DATA.features) {
    if (!f.institutions.includes('school')) continue;
    const r = featureOpen(gate, f.id);
    features[f.id] = r.open ? { open: true } : { open: false, lock: r.reason, ...(r.minPlan ? { minPlan: r.minPlan } : {}) };
  }
  return { schema: s.schema, registryVersion: s.version, policyRevision, plan: gate || 'open', features };
}

module.exports = { RANK, gateOf, opens, resolveSchoolPlan, featureOpen, requireSchoolPlan, requireSchoolTier, familyAllowed, requireFamilyPortal, contract, LOCK_TEXT };
