'use strict';
// Server-side plan gate for school callables (Phase 03). Reads the school's billing record and asks the entitlement engine.
// Never trusts the login token or anything the browser sends.
const { canUse } = require('./entitlements');

async function requireSchoolFeature(db, HttpsError, schoolId, role, featureId) {
  const snap = await db.doc('schools/' + schoolId + '/billing/main').get();
  // No billing record = old school, no restriction (same rule as firestore.rules familyPlan()).
  if (!snap.exists) return { allowed: true, reason: 'no-billing-record' };
  const r = canUse({ billing: snap.data(), role, featureId });
  if (!r.allowed) throw new HttpsError('permission-denied', 'Your school plan does not include this feature.');
  return r;
}
// Family logins (parent/student) are not part of the Light plan. 057 = parent dashboard, 056 = student dashboard.
const requireFamilyPortal = (db, HttpsError, schoolId, relation) => requireSchoolFeature(db, HttpsError, schoolId, relation === 'student' ? 'student' : 'parent', relation === 'student' ? 56 : 57);
module.exports = { requireSchoolFeature, requireFamilyPortal };
