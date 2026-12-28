'use strict';
// Server-side plan gate for school callables (Phase 03). Reads the school's billing record and asks the entitlement engine.
// Never trusts the login token or anything the browser sends.
const { canUse } = require('./entitlements');
const planGate = require('./plan-gate');

async function requireSchoolFeature(db, HttpsError, schoolId, role, featureId) {
  const snap = await db.doc('schools/' + schoolId + '/billing/main').get();
  // No billing record = old school, no restriction (same rule as firestore.rules familyPlan()).
  if (!snap.exists) return { allowed: true, reason: 'no-billing-record' };
  const r = canUse({ billing: snap.data(), role, featureId });
  if (!r.allowed) throw new HttpsError('permission-denied', 'Your school plan does not include this feature.');
  return r;
}
// Family logins (parent/student) are not part of the Light plan.
// Access Control Phase 03 (ACC013, ACC015): read the plan the way the screen does, so a free trial, an older plan such as
// "standard" and a custom plan on a bigger base are no longer refused. Light (or a custom plan based on Light) is still refused.
const requireFamilyPortal = (db, HttpsError, schoolId) => planGate.requireFamilyPortal(db, HttpsError, schoolId);
module.exports = { requireSchoolFeature, requireFamilyPortal };
