'use strict';
// AZIZ One, Mark 01 Phase 02: the two server calls around the AZIZ ID (auid.js).
//   get    the signed-in tuition or coaching account sees its own ID, creating it the first time (ECO019, ECO025).
//   check  an institution owner asks whether one exact ID is real. Limited per account (ECO027).
// requireMember (index.js) has already confirmed the account, its active membership and the institution status.
const A = require('./auid');

// Which ID this membership holds. The browser never chooses: it follows the institution type and the role.
// Schools are not issued IDs here; existing school accounts are handled by the Phase 04 migration.
function planFor(ctx) {
  if (ctx.inst.type === 'coaching' && ctx.role === 'owner') return { type: 'coaching', subject: ctx.tenantId, tenantId: ctx.tenantId, label: 'Coaching centre ID' };
  // A teacher's ID belongs to the person, not to one centre.
  return { type: 'teacher', subject: ctx.uid, tenantId: null, label: 'Teacher ID' };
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
  return { get, check };
}

module.exports = { planFor, makeAuidApi };
