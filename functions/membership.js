'use strict';
// AZIZ One Mark 02 Phase 07: membership model, limits and permissions (ECO091 to ECO105).
// A membership (identityMemberships/{teacherUid}_{scopeId}, Functions only) records: uid, scope ('institution' or 'school'), scopeId (the tenant), type ('school', 'coaching' or 'tuition'),
// role and roles (several roles in one tenant), status ('active' or 'revoked') and active (true or false). The teacher's personal profile (teacherProfiles/{uid}) is a separate record and is never touched by a membership change.
// Limits live in the database (platformConfig/membershipLimits) so they change without a new app release; a per-teacher exception (teacherLimitExceptions/{uid}) can raise them.
// teacherMembershipLocks/{uid} is written by every acceptance, exception change and revocation for that teacher, so those happen one after the other, never in the same instant.
const A = require('./auid');

const DEFAULT_LIMITS = { schoolTeaching: 1, coaching: 3, tuition: 1 }; // ECO094, ECO095, ECO096
const LIMIT_KEYS = Object.keys(DEFAULT_LIMITS); const MAX_LIMIT = 20;
const ROLES = ['teacher', 'head-teacher', 'coordinator']; const TEACHING = new Set(ROLES);
const DAY = 86400000; const SCOPE_ID = /^[A-Za-z0-9_-]{1,60}$/;

const whole = (v) => Number.isInteger(v) && v >= 0 && v <= MAX_LIMIT;
// Only whole numbers 0 to 20 for the three known limits. Anything else in the stored policy is ignored and the default is used.
function cleanLimits(raw, base = DEFAULT_LIMITS) { const out = { ...base }; if (raw && typeof raw === 'object') for (const k of LIMIT_KEYS) if (whole(raw[k])) out[k] = raw[k]; return out; }

const typeOf = (m) => m.type || (m.scope === 'school' ? 'school' : '');
// Phase 08 (ECO107): the state of a membership. 'revoked' is the older name for 'ended'. A notice whose last day has passed counts as ended, with no timer needed.
// Old migrated records with no status are 'active' when switched on and 'ended' when switched off.
const STATES = ['active', 'notice', 'suspended', 'ended', 'archived'];
const stateOf = (m, now = Date.now()) => { const s = m.status; if (s === 'revoked') return 'ended'; if (s === 'notice' && m.noticeEndsMs && m.noticeEndsMs <= now) return 'ended'; if (STATES.includes(s)) return s; return m.active === true ? 'active' : 'ended'; };
const isLive = (m, now = Date.now()) => m.active === true && ['active', 'notice'].includes(stateOf(m, now)); // may open the workspace
const holdsPlace = (m, now = Date.now()) => isLive(m, now) || stateOf(m, now) === 'suspended'; // a suspended teacher keeps the place until the membership ends
const category = (m) => { const t = typeOf(m); if (t === 'school') return TEACHING.has(m.role) || (m.roles || []).some((r) => TEACHING.has(r)) ? 'schoolTeaching' : ''; if (t === 'coaching') return 'coaching'; if (t === 'tuition') return m.role === 'owner' ? 'tuition' : ''; return ''; };

// ECO097: limits are read from the database at the moment of each decision; the app never carries them.
function makeLimits({ db, clock = () => Date.now() }) {
  async function policy() { const s = await db.doc('platformConfig/membershipLimits').get(); return { limits: cleanLimits(s.exists ? s.data() : null), version: (s.exists && s.data().version) || 0 }; }
  async function effective(uid) {
    const p = await policy(); const e = await db.doc('teacherLimitExceptions/' + uid).get(); let exception = false; let limits = p.limits;
    if (e.exists && e.data().status === 'active' && (!e.data().expiresAtMs || e.data().expiresAtMs > clock())) { limits = cleanLimits(e.data().limits, p.limits); exception = true; }
    return { limits, exception, version: p.version };
  }
  async function usage(uid) {
    const snap = await db.collection('identityMemberships').where('uid', '==', uid).limit(100).get(); const u = { schoolTeaching: 0, coaching: 0, tuition: 0 };
    for (const d of snap.docs) if (holdsPlace(d.data(), clock())) { const c = category(d.data()); if (c) u[c] += 1; }
    return u;
  }
  const WORDS = { schoolTeaching: 'You already have an active school teaching membership (1 school at a time). To join this school, resign from your current school first (Your institutions → Resign), or ask AZIZ support for an exception.', tuition: 'You already have your own tuition workspace.' };
  // ECO094 to ECO096: can this teacher take one more membership of this kind right now?
  async function check(uid, { type, role }) {
    const cat = type === 'school' ? (TEACHING.has(role) ? 'schoolTeaching' : '') : type === 'coaching' ? 'coaching' : type === 'tuition' ? 'tuition' : '';
    if (!cat) return { ok: true };
    const [eff, used] = await Promise.all([effective(uid), usage(uid)]); const limit = eff.limits[cat];
    if (used[cat] >= limit) return { ok: false, limit, used: used[cat], reason: cat === 'coaching' ? 'You can be part of ' + limit + ' coaching centre' + (limit === 1 ? '' : 's') + ' at a time and all are taken. To join this one, resign from one first (Your institutions → Resign), or ask AZIZ support for an exception.' : limit === 0 ? 'This kind of membership is not switched on for your account.' : WORDS[cat] };
    return { ok: true, limit, used: used[cat] };
  }
  return { policy, effective, usage, check };
}

function makeMembershipApi({ db, limits, requireMember, requireAdmin, adminAudit, scopeState, HttpsError, logger, newEventId, clock = () => Date.now() }) {
  const needUser = (request, verified = true) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (verified && request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
    return request.auth.uid;
  };
  const bump = async (tx, uid) => { const r = db.doc('teacherMembershipLocks/' + uid); const s = await tx.get(r); return () => tx.set(r, { version: ((s.exists && s.data().version) || 0) + 1, atMs: clock() }); };
  const teacherOf = async (auidRaw) => {
    const r = require('./teachersearch').readAuid(auidRaw); if (r.error) throw new HttpsError('invalid-argument', r.error);
    const reg = await db.doc('auidRegistry/' + r.auid).get(); if (!reg.exists || reg.data().type !== 'teacher' || reg.data().status !== 'active') throw new HttpsError('not-found', 'No active teacher has that AZIZ ID.');
    return { uid: reg.data().uid, auid: r.auid };
  };
  const audit = (tx, event, m, actor, extra) => tx.set(db.doc('teacherInviteAudit/' + newEventId('TE')), { event, scope: m.scope, scopeId: m.scopeId, teacherUid: m.uid, actor, atMs: clock(), ...(extra || {}) });

  // ---- ECO100: one gate for everything a teacher does inside an institution ----
  // active membership + role + the institution's own state/entitlement + the resource must belong to the same institution.
  async function authorize(uid, { scopeId, roles, feature, resourceScopeId }) {
    if (typeof scopeId !== 'string' || !SCOPE_ID.test(scopeId)) throw new HttpsError('invalid-argument', 'Unknown institution.');
    const m = await db.doc('identityMemberships/' + uid + '_' + scopeId).get();
    if (!m.exists || !isLive(m.data(), clock()) || m.data().uid !== uid || m.data().scopeId !== scopeId) throw new HttpsError('permission-denied', 'You do not have access to this institution.');
    const held = [m.data().role].concat(m.data().roles || []); if (!roles.some((r) => held.includes(r))) throw new HttpsError('permission-denied', 'Your role does not allow this.');
    if (resourceScopeId !== undefined && resourceScopeId !== scopeId) throw new HttpsError('permission-denied', 'That belongs to another institution.');
    const st = await scopeState(m.data().scope, scopeId, feature || 'workspace'); if (!st.ok) throw new HttpsError('failed-precondition', st.reason);
    return { uid, scope: m.data().scope, scopeId, role: m.data().role, roles: m.data().roles || [m.data().role], name: st.name || m.data().scopeName || '', membership: m.data() };
  }
  async function workspaceOpen(request) {
    const uid = needUser(request, false); const d = request.data || {};
    const c = await authorize(uid, { scopeId: d.scopeId, roles: ROLES, feature: 'workspace', resourceScopeId: d.resourceScopeId });
    const m = c.membership; return { scope: c.scope, scopeId: c.scopeId, name: c.name, type: typeOf(m), role: m.role, roles: c.roles, employmentType: m.employmentType || '', startDate: m.startDate || '', subjects: m.subjects || [], classes: m.classes || [], batches: m.batches || [] };
  }
  // ECO097, ECO099: the teacher's own limits and use, read live from the database (the Android app calls this instead of carrying numbers).
  async function limitsGet(request) {
    const uid = needUser(request, false); const [eff, used] = await Promise.all([limits.effective(uid), limits.usage(uid)]);
    return { limits: eff.limits, usage: used, hasException: eff.exception, version: eff.version };
  }

  // ---- ECO092 and the inviter's tools: change roles or end a membership. Same authority rule as inviting. ----
  async function instScope(request) { const uid = needUser(request); const data = request.data || {}; const ctx = await requireMember(request, data, ['owner']); return { uid, scope: 'institution', scopeId: ctx.tenantId, data }; }
  async function schoolScope(request) {
    const uid = needUser(request); const data = request.data || {}; const schoolId = typeof data.schoolId === 'string' ? data.schoolId : '';
    if (!SCOPE_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + schoolId + '/members/' + uid).get();
    if (!m.exists || m.data().active !== true || !['owner', 'principal'].includes(m.data().role)) throw new HttpsError('permission-denied', 'Only a school owner or principal can do this.');
    return { uid, scope: 'school', scopeId: schoolId, data };
  }
  const rolesOf = (s) => async (request) => {
    const c = await s(request); const t = await teacherOf(c.data.auid); const want = c.data.roles;
    if (!Array.isArray(want) || !want.length || want.length > 3 || !want.every((r) => ROLES.includes(r)) || new Set(want).size !== want.length) throw new HttpsError('invalid-argument', 'Choose one to three different roles: ' + ROLES.join(', ') + '.');
    return db.runTransaction(async (tx) => {
      const ref = db.doc('identityMemberships/' + t.uid + '_' + c.scopeId); const s1 = await tx.get(ref); const done = await bump(tx, t.uid);
      if (!s1.exists || s1.data().scope !== c.scope || !isLive(s1.data(), clock())) throw new HttpsError('not-found', 'That teacher is not an active member here.');
      tx.update(ref, { role: want[0], roles: want }); done(); audit(tx, 'roles-changed', s1.data(), c.uid, { roles: want });
      return { roles: want };
    });
  };
  // ECO105: ending a membership frees the teacher's place immediately; it is serialised with acceptances for the same teacher.
  const revokeOf = (s) => async (request) => {
    const c = await s(request); const t = await teacherOf(c.data.auid);
    return db.runTransaction(async (tx) => {
      const ref = db.doc('identityMemberships/' + t.uid + '_' + c.scopeId); const s1 = await tx.get(ref); const done = await bump(tx, t.uid);
      if (!s1.exists || s1.data().scope !== c.scope) throw new HttpsError('not-found', 'That teacher is not a member here.');
      if (['ended', 'archived'].includes(stateOf(s1.data(), clock()))) return { status: 'ended', already: true };
      tx.update(ref, { active: false, status: 'ended', endedAtMs: clock(), endedBy: c.uid, endReason: 'removed by the institution' }); done(); audit(tx, 'ended', s1.data(), c.uid);
      return { status: 'ended' };
    });
  };

  // ---- ECO097 to ECO099: the platform administrator sets the default limits and grants or removes a teacher exception ----
  async function adminLimitsGet(request) {
    await requireAdmin(request); const p = await limits.policy(); const ex = await db.collection('teacherLimitExceptions').where('status', '==', 'active').limit(100).get();
    return { limits: p.limits, defaults: DEFAULT_LIMITS, version: p.version, exceptions: ex.docs.map((d) => ({ uid: d.id, auid: d.data().auid, limits: d.data().limits, expiresAtMs: d.data().expiresAtMs, note: d.data().note || '' })) };
  }
  async function adminLimitsSet(request) {
    const who = await requireAdmin(request); const d = request.data || {}; const next = {};
    for (const k of LIMIT_KEYS) { if (d[k] === undefined) continue; if (!whole(d[k])) throw new HttpsError('invalid-argument', k + ' must be a whole number from 0 to ' + MAX_LIMIT + '.'); next[k] = d[k]; }
    if (!Object.keys(next).length) throw new HttpsError('invalid-argument', 'Give at least one limit.');
    const note = typeof d.note === 'string' ? d.note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300) : '';
    const out = await db.runTransaction(async (tx) => {
      const ref = db.doc('platformConfig/membershipLimits'); const s = await tx.get(ref); const before = cleanLimits(s.exists ? s.data() : null); const after = { ...before, ...next };
      const version = ((s.exists && s.data().version) || 0) + 1; tx.set(ref, { ...after, version, updatedAtMs: clock(), updatedBy: who.uid }); return { before, after, version };
    });
    await adminAudit(who.uid, who.email, 'membership-limits-set', '', note, { before: out.before, after: out.after, version: out.version }); // ECO098: who, when, what changed
    return { limits: out.after, version: out.version };
  }
  async function adminExceptionSet(request) {
    const who = await requireAdmin(request); const d = request.data || {}; const t = await teacherOf(d.auid);
    const lim = {}; for (const k of LIMIT_KEYS) { const v = d.limits && d.limits[k]; if (v === undefined) continue; if (!whole(v)) throw new HttpsError('invalid-argument', k + ' must be a whole number from 0 to ' + MAX_LIMIT + '.'); lim[k] = v; }
    if (!Object.keys(lim).length) throw new HttpsError('invalid-argument', 'Give at least one limit for the exception.');
    const days = d.days === undefined ? 90 : d.days; if (!Number.isInteger(days) || days < 1 || days > 365) throw new HttpsError('invalid-argument', 'Days must be a whole number from 1 to 365.');
    const note = typeof d.note === 'string' ? d.note.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 300) : '';
    const at = clock();
    await db.runTransaction(async (tx) => { const done = await bump(tx, t.uid); tx.set(db.doc('teacherLimitExceptions/' + t.uid), { uid: t.uid, auid: t.auid, limits: lim, status: 'active', note, grantedBy: who.uid, grantedAtMs: at, expiresAtMs: at + days * DAY }); done(); });
    await adminAudit(who.uid, who.email, 'membership-exception-granted', '', note, { teacher: t.auid, limits: lim, days });
    return { auid: t.auid, limits: lim, expiresAtMs: at + days * DAY };
  }
  async function adminExceptionRevoke(request) {
    const who = await requireAdmin(request); const t = await teacherOf((request.data || {}).auid);
    const res = await db.runTransaction(async (tx) => { const ref = db.doc('teacherLimitExceptions/' + t.uid); const s = await tx.get(ref); const done = await bump(tx, t.uid); if (!s.exists || s.data().status !== 'active') return { status: 'none' }; tx.update(ref, { status: 'revoked', revokedAtMs: clock(), revokedBy: who.uid }); done(); return { status: 'revoked' }; });
    if (res.status === 'revoked') await adminAudit(who.uid, who.email, 'membership-exception-revoked', '', '', { teacher: t.auid });
    return res;
  }
  return { authorize, workspaceOpen, limitsGet, institutionRoles: rolesOf(instScope), institutionRevoke: revokeOf(instScope), schoolRoles: rolesOf(schoolScope), schoolRevoke: revokeOf(schoolScope), adminLimitsGet, adminLimitsSet, adminExceptionSet, adminExceptionRevoke };
}
module.exports = { DEFAULT_LIMITS, ROLES, STATES, cleanLimits, category, stateOf, isLive, holdsPlace, makeLimits, makeMembershipApi };
