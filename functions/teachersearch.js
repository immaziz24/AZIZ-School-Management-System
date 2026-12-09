'use strict';
// AZIZ One Mark 02 Phase 05: finding one teacher by their exact AZIZ ID (ECO061 to ECO075).
// Who may ask: an owner of a coaching centre or tuition (institutionTeacherLookup) or an owner or principal of a school (schoolTeacherLookup).
// What comes back: the minimal preview only (name, ID, verification status, plus fields the teacher chose to show). Never a list, never a search by name.
// Collections written (Functions only): teacherLookups (one line per lookup), lookupStats (recent misses per person), lookupAlerts (suspicious patterns).
const A = require('./auid');

const MISS_WINDOW_MS = 10 * 60000; const MISS_ALERT_AT = 5; const ALERT_EVERY_MS = 3600000;

// ECO062, ECO071: exactly one string of the right shape. Lists, wildcards, partial IDs and anything else are refused before any lookup.
function readAuid(raw) {
  if (typeof raw !== 'string') return { error: 'Enter one AZIZ ID.' };
  const v = raw.trim().toUpperCase();
  if (v.length !== 12) return { error: 'An AZIZ ID has 12 characters, for example TCH7K2M9QXA.' };
  if (!/^[A-Z0-9]+$/.test(v)) return { error: 'An AZIZ ID has only letters and numbers.' };
  if (!A.isAuid(v)) return { error: 'That is not a valid AZIZ ID.' };
  if (A.typeOf(v) !== 'teacher') return { error: 'Enter a teacher ID. It starts with TCH.' };
  return { auid: v };
}

function makeTeacherSearchApi({ db, gate, requireMember, HttpsError, logger, newEventId, now, lookupPreview, clock = () => Date.now() }) {
  // ECO070: the allowance is used up before the ID is looked at, so wrong guesses count too. If the counter fails, nothing is looked up.
  async function limit(uid) {
    let r; try { r = await gate.takeRate('user:' + uid, 'teacher-lookup'); } catch { throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); }
    if (!r.ok) { const m = Math.max(1, Math.ceil((r.retryAfterMs || 60000) / 60000)); throw new HttpsError('resource-exhausted', 'Too many ID checks. Try again in about ' + m + ' minute' + (m === 1 ? '' : 's') + '.'); }
  }
  // ECO072: wrong or unknown IDs in quick succession look like guessing. Recorded, and one alert an hour per person is raised.
  async function noteMiss(uid, scope, scopeId) {
    try {
      const t = clock(); const ref = db.doc('lookupStats/' + uid); const s = await ref.get(); const old = s.exists ? s.data() : {};
      const misses = (old.misses || []).filter((x) => t - x < MISS_WINDOW_MS).concat(t);
      const patch = { misses, updatedAtMs: t };
      if (misses.length >= MISS_ALERT_AT && t - (old.lastAlertMs || 0) > ALERT_EVERY_MS) {
        patch.lastAlertMs = t;
        await db.doc('lookupAlerts/' + newEventId('LA')).set({ actor: uid, scope, scopeId, misses: misses.length, windowMinutes: MISS_WINDOW_MS / 60000, atMs: t, status: 'open' });
        logger.warn('Suspicious teacher lookups', { actor: uid, scope, misses: misses.length });
      }
      await ref.set(patch, { merge: true });
    } catch (error) { logger.warn('Lookup tracking failed'); }
  }
  async function run(uid, scope, scopeId, raw) {
    await limit(uid);
    const r = readAuid(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.auid : raw);
    let out = { found: false };
    if (r.error) { await noteMiss(uid, scope, scopeId); throw new HttpsError('invalid-argument', r.error); }
    const preview = await lookupPreview(r.auid);
    if (preview) out = { found: true, preview };
    else await noteMiss(uid, scope, scopeId); // unknown, retired and not-a-teacher all look the same from outside
    try { await db.doc('teacherLookups/' + newEventId('TL')).set({ actor: uid, scope, scopeId, auid: r.auid, found: out.found, atMs: clock() }); } catch { /* the lookup itself must not fail on a log write */ }
    return out;
  }

  // Coaching centre or tuition owner (the institution gateway has already confirmed the account and its membership through requireMember).
  async function institutionLookup(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
    const data = request.data || {};
    const ctx = await requireMember(request, data, ['owner']); // ECO063, ECO065: the caller's own active membership, never a tenant id taken on trust
    return run(ctx.uid, 'institution', ctx.tenantId, data.auid);
  }
  // School owner or principal.
  async function schoolLookup(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const data = request.data || {}; const schoolId = typeof data.schoolId === 'string' ? data.schoolId : '';
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + schoolId + '/members/' + request.auth.uid).get();
    if (!m.exists || m.data().active !== true || !['owner', 'principal'].includes(m.data().role)) throw new HttpsError('permission-denied', 'Only a school owner or principal can look up a teacher.');
    return run(request.auth.uid, 'school', schoolId, data.auid);
  }
  return { institutionLookup, schoolLookup };
}
module.exports = { readAuid, makeTeacherSearchApi };
