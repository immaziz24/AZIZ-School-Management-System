'use strict';
// AZIZ One, Mark 01 Phase 02: the two server calls around the AZIZ ID (auid.js).
//   get    the signed-in tuition or coaching account sees its own ID, creating it the first time (ECO019, ECO025).
//   check  an institution owner asks whether one exact ID is real. Limited per account (ECO027).
//   schoolGet  the same as get for a school owner (the school's ID) or school teacher (their own ID).
// requireMember (index.js) has already confirmed the account, its active membership and the institution status.
const A = require('./auid');

// Which ID this membership holds. The browser never chooses: it follows the institution type and the role.
// Schools go through schoolPlanFor; bulk issue to all existing school accounts is the Phase 04 migration.
function planFor(ctx) {
  if (ctx.inst.type === 'coaching' && ctx.role === 'owner') return { type: 'coaching', subject: ctx.tenantId, tenantId: ctx.tenantId, label: 'Coaching centre ID' };
  // A teacher's ID belongs to the person, not to one centre.
  return { type: 'teacher', subject: ctx.uid, tenantId: null, label: 'Teacher ID' };
}

// A school owner sees the school's ID (it stays with the school); a teacher sees the same personal ID as in coaching.
function schoolPlanFor({ role, uid, schoolId }) {
  if (role === 'owner') return { type: 'school', subject: schoolId, tenantId: schoolId, label: 'School ID' };
  return { type: 'teacher', subject: uid, tenantId: null, label: 'Teacher ID' };
}

function makeAuidApi({ db, gate, requireMember, HttpsError, logger, newEventId, now }) {
  function requireVerified(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
  }
  async function get(request) {
    requireVerified(request);
    const ctx = await requireMember(request, request.data, ['owner', 'teacher']);
    const plan = planFor(ctx);
    const out = await A.reserveAuid({ db, uid: ctx.uid, type: plan.type, subject: plan.subject, tenantId: plan.tenantId, now });
    if (out.created) {
      // The ID already exists at this point, so a failed log entry must not hide it from its holder.
      try { await ctx.doc('audit/' + newEventId('A')).set({ actor: ctx.uid, action: 'auid-issued', type: plan.type, at: now() }); }
      catch (error) { logger.warn('AUID audit entry failed', { tenantId: ctx.tenantId }); }
    }
    return { auid: out.auid, type: plan.type, label: plan.label };
  }
  async function check(request) {
    requireVerified(request);
    const ctx = await requireMember(request, request.data, ['owner']);
    // Counted before the ID is looked at, so wrong guesses use up the allowance too. If the counter cannot be read, nothing is looked up.
    let rate;
    try { rate = await gate.takeRate('user:' + ctx.uid, 'auid-check'); }
    catch (error) { logger.warn('AUID check counter unavailable'); throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); }
    if (!rate.ok) {
      logger.warn('AUID check limit reached', { tenantId: ctx.tenantId });
      const minutes = Math.max(1, Math.ceil(rate.retryAfterMs / 60000));
      throw new HttpsError('resource-exhausted', 'Too many ID checks. Try again in about ' + minutes + ' minute' + (minutes === 1 ? '' : 's') + '.');
    }
    return A.verifyAuid({ db, auid: String((request.data || {}).auid || '').trim().toUpperCase() });
  }
  // School logins are created by the school and often have no inbox, so the school's own active membership is the proof here.
  async function schoolGet(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const schoolId = String((request.data || {}).schoolId || '');
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const uid = request.auth.uid;
    const found = await db.doc('schools/' + schoolId + '/members/' + uid).get();
    const m = found.exists ? found.data() : null;
    if (!m || m.active !== true || !['owner', 'teacher'].includes(m.role)) throw new HttpsError('permission-denied', 'You do not have an AZIZ ID here.');
    if (m.mustChange === true) throw new HttpsError('failed-precondition', 'Choose your new password first.');
    const rate = await gate.takeRate('user:' + uid, 'auid-get');
    if (!rate.ok) throw new HttpsError('resource-exhausted', 'Too many requests. Try again later.');
    const plan = schoolPlanFor({ role: m.role, uid, schoolId });
    const out = await A.reserveAuid({ db, uid, type: plan.type, subject: plan.subject, tenantId: plan.tenantId, now });
    if (out.created) {
      try { await db.doc('schools/' + schoolId + '/auditLog/' + newEventId('L')).set({ actor: uid, action: 'auid-issued', target: 'AZIZ ID', docId: plan.type, at: now().toDate ? now().toDate().toISOString() : now().toISOString() }); }
      catch (error) { logger.warn('AUID audit entry failed', { schoolId }); }
    }
    return { auid: out.auid, type: plan.type, label: plan.label };
  }
  return { get, check, schoolGet };
}

module.exports = { planFor, schoolPlanFor, makeAuidApi };
