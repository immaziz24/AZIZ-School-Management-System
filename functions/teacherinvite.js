'use strict';
// AZIZ One Mark 02 Phase 06: inviting a teacher to an institution and the teacher's acceptance (ECO076 to ECO090).
// The inviter (coaching or tuition owner, school owner or principal) invites one teacher by exact AZIZ ID. The teacher must accept; nothing is created before that.
// Collections (Functions only, no browser rules): teacherInvites/{TI..}, teacherInviteLocks/{scopeId}_{teacherUid} (one pending invitation per pair),
// teacherSeatLocks/{scopeId} (makes two acceptances for one centre happen one after the other), teacherInviteAudit/{TE..}, teacherAlerts/{uid}/items/{TA..}, teacherDevices/{uid}/tokens/{..}.
// Membership written on acceptance: identityMemberships/{teacherUid}_{scopeId}  (same shape the migration uses).
const A = require('./auid'); const MS = require('./membership');

const DAY = 86400000; const EXPIRY_MS = 14 * DAY;
const ROLES = ['teacher', 'head-teacher', 'coordinator'];
const EMPLOYMENT = ['full-time', 'part-time', 'visiting', 'contract'];
const ROLE_LABEL = { teacher: 'Teacher', 'head-teacher': 'Head teacher', coordinator: 'Coordinator' };
const { hashContact } = require('./teacherreg');
const SCOPE_ID = /^[A-Za-z0-9_-]{1,60}$/; const INVITE_ID = /^TI-?[A-Za-z0-9]{4,40}$/; // Batch 21m: real ids are "TI-" + letters (newEventId adds a dash)

const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
function list(v, maxItems, maxLen, label) {
  if (v === undefined || v === null) return { value: [] };
  if (!Array.isArray(v)) return { error: label + ' must be a list.' };
  if (v.length > maxItems) return { error: 'Add at most ' + maxItems + ' ' + label.toLowerCase() + '.' };
  const out = []; for (const x of v) { if (typeof x !== 'string') return { error: label + ' must be text.' }; const t = text(x, maxLen); if (t && !out.includes(t)) out.push(t); }
  return { value: out };
}
const validDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + 'T00:00:00Z')) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;

// ECO076, ECO077: role, employment type, subjects, classes, batches, start date and terms. Everything else in the request is ignored.
function checkInvite(d, nowMs) {
  if (!ROLES.includes(d.role)) return { error: 'Choose a role: ' + ROLES.join(', ') + '.' };
  if (!EMPLOYMENT.includes(d.employmentType)) return { error: 'Choose an employment type: ' + EMPLOYMENT.join(', ') + '.' };
  const subjects = list(d.subjects, 10, 40, 'Subjects'); if (subjects.error) return subjects;
  const classes = list(d.classes, 20, 30, 'Classes'); if (classes.error) return classes;
  const batches = list(d.batches, 20, 60, 'Batches'); if (batches.error) return batches;
  if (!subjects.value.length) return { error: 'Add at least one subject.' };
  if (!validDate(d.startDate)) return { error: 'Enter the start date as YYYY-MM-DD.' };
  const t = Date.parse(d.startDate + 'T00:00:00Z');
  if (t < nowMs - 30 * DAY || t > nowMs + 366 * DAY) return { error: 'The start date must be within the next year.' };
  const terms = text(d.terms, 1000); if (!terms) return { error: 'Write the terms of the invitation (pay, hours, conditions).' };
  return { clean: { role: d.role, employmentType: d.employmentType, subjects: subjects.value, classes: classes.value, batches: batches.value, startDate: d.startDate, terms } };
}

function makeTeacherInviteApi({ db, gate, requireMember, eligibility, push, limits = { check: async () => ({ ok: true }) }, HttpsError, logger, newEventId, clock = () => Date.now() }) {
  async function limit(uid, bucket) {
    let r; try { r = await gate.takeRate('user:' + uid, bucket); } catch { throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); }
    if (!r.ok) { const m = Math.max(1, Math.ceil((r.retryAfterMs || 60000) / 60000)); throw new HttpsError('resource-exhausted', 'Too many requests. Try again in about ' + m + ' minute' + (m === 1 ? '' : 's') + '.'); }
  }
  const needUser = (request, verified = true) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (verified && request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
    return request.auth.uid;
  };
  const audit = (tx, event, inv, actor, extra) => tx.set(db.doc('teacherInviteAudit/' + newEventId('TE')), { event, inviteId: inv.id, scope: inv.scope, scopeId: inv.scopeId, teacherUid: inv.teacherUid, actor, atMs: clock(), ...(extra || {}) });
  const dueNow = (inv) => inv.status === 'pending' && inv.expiresAtMs <= clock();
  const out = (id, inv) => ({ id, scope: inv.scope, scopeId: inv.scopeId, scopeName: inv.scopeName, role: inv.role, employmentType: inv.employmentType, subjects: inv.subjects, classes: inv.classes, batches: inv.batches,
    startDate: inv.startDate, terms: inv.terms, status: dueNow(inv) ? 'expired' : inv.status, createdAtMs: inv.createdAtMs, expiresAtMs: inv.expiresAtMs, decidedAtMs: inv.decidedAtMs || 0, teacherAuid: inv.auid });

  // ECO079 to ECO083: the invitation, the one-pending rule, the alert and the optional push.
  async function create(uid, scope, scopeId, data) {
    await limit(uid, 'teacher-invite');
    const r = require('./teachersearch').readAuid(data.auid); if (r.error) throw new HttpsError('invalid-argument', r.error);
    const checked = checkInvite(data, clock()); if (checked.error) throw new HttpsError('invalid-argument', checked.error);
    const reg = await db.doc('auidRegistry/' + r.auid).get();
    // Unknown, retired and not-a-teacher answer the same, so nobody can use invitations to probe the ID list.
    if (!reg.exists || reg.data().type !== 'teacher' || reg.data().status !== 'active') throw new HttpsError('not-found', 'No active teacher has that AZIZ ID.');
    const teacherUid = reg.data().uid; const prof = await db.doc('teacherProfiles/' + teacherUid).get();
    // Batch 9: an ID that came with a tuition account can be invited before the teacher fills the teacher profile; accepting still needs it (ECO086).
    if (!prof.exists && !(await db.collection('memberships').where('uid', '==', teacherUid).where('role', '==', 'owner').limit(1).get()).size) throw new HttpsError('not-found', 'No active teacher has that AZIZ ID.');
    if (teacherUid === uid) throw new HttpsError('failed-precondition', 'You cannot invite yourself.');
    // Optional: the hand-added teacher record this AZIZ ID belongs to. When the teacher accepts, the ID is attached to that record.
    const legacyId = scope === 'institution' && typeof data.teacherRecordId === 'string' && data.teacherRecordId ? data.teacherRecordId : '';
    if (legacyId && !/^TC-[A-Z0-9]{6,20}$/.test(legacyId)) throw new HttpsError('invalid-argument', 'Choose a teacher from your list.');
    const id = newEventId('TI'); const at = clock(); let scopeName = '';
    await db.runTransaction(async (tx) => {
      const el = await eligibility(scope, scopeId, { teacherUid, forInvite: true }); // ECO078: the centre is active, has room, and the teacher is not already in
      if (!el.ok) throw new HttpsError('failed-precondition', el.reason); scopeName = el.name || '';
      const lockRef = db.doc('teacherInviteLocks/' + scopeId + '_' + teacherUid); const lock = await tx.get(lockRef);
      if (legacyId) { const rec = await tx.get(db.doc('institutions/' + scopeId + '/teachers/' + legacyId)); if (!rec.exists) throw new HttpsError('not-found', 'That teacher is not in your list.'); if (rec.data().auid) throw new HttpsError('failed-precondition', 'That teacher already has an AZIZ ID.'); }
      if (lock.exists) {
        const old = await tx.get(db.doc('teacherInvites/' + lock.data().inviteId));
        if (old.exists && old.data().status === 'pending') {
          if (old.data().expiresAtMs > at) throw new HttpsError('already-exists', 'This teacher already has a pending invitation from you. Cancel it first or wait for a reply.'); // ECO080
          tx.update(old.ref, { status: 'expired', decidedAtMs: at }); audit(tx, 'expired', { id: old.id, ...old.data() }, 'system');
        }
      }
      const inv = { scope, scopeId, scopeName, inviterUid: uid, teacherUid, auid: r.auid, ...checked.clean, status: 'pending', createdAtMs: at, expiresAtMs: at + EXPIRY_MS, decidedAtMs: 0, ...(legacyId ? { legacyTeacherId: legacyId } : {}) };
      tx.set(db.doc('teacherInvites/' + id), inv); tx.set(lockRef, { inviteId: id, scope, scopeId, teacherUid, expiresAtMs: inv.expiresAtMs });
      audit(tx, 'created', { id, ...inv }, uid);
      // ECO082: an alert only the invited teacher can read. It carries the headline, never the terms.
      tx.set(db.doc('teacherAlerts/' + teacherUid + '/items/' + newEventId('TA')), { kind: 'invitation', inviteId: id, title: 'Invitation from ' + (scopeName || 'an institution'), body: ROLE_LABEL[inv.role] + ', ' + inv.employmentType + '. Open it to read the terms.', atMs: at, read: false });
    });
    let pushed = 0; try { pushed = (await push(teacherUid, { kind: 'invitation', inviteId: id, title: 'New invitation', body: 'You have a new invitation. Open AZIZ to read it.' })) || 0; } catch { logger.warn('Invitation push failed'); } // ECO083: optional, never blocks the invitation
    return { id, status: 'pending', expiresAtMs: at + EXPIRY_MS, pushed };
  }

  async function instScope(request) {
    const uid = needUser(request); const data = request.data || {};
    const ctx = await requireMember(request, data, ['owner']); // ECO078: the caller's own active membership, never a tenant id taken on trust
    return { uid, scope: 'institution', scopeId: ctx.tenantId, data };
  }
  async function schoolScope(request) {
    const uid = needUser(request); const data = request.data || {}; const schoolId = typeof data.schoolId === 'string' ? data.schoolId : '';
    if (!SCOPE_ID.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + schoolId + '/members/' + uid).get();
    if (!m.exists || m.data().active !== true || !['owner', 'principal'].includes(m.data().role)) throw new HttpsError('permission-denied', 'Only a school owner or principal can invite a teacher.');
    return { uid, scope: 'school', scopeId: schoolId, data };
  }
  const inviteOf = (s) => async (request) => { const c = await s(request); return create(c.uid, c.scope, c.scopeId, c.data); };
  const listOf = (s) => async (request) => {
    const c = await s(request); const snap = await db.collection('teacherInvites').where('scopeId', '==', c.scopeId).limit(100).get();
    const items = snap.docs.filter((d) => d.data().scope === c.scope).map((d) => ({ ...out(d.id, d.data()), teacherAuid: d.data().auid })).sort((a, b) => b.createdAtMs - a.createdAtMs);
    return { items };
  };
  // ECO081: the inviter withdraws a pending invitation.
  const cancelOf = (s) => async (request) => {
    const c = await s(request); const id = c.data.inviteId; if (typeof id !== 'string' || !INVITE_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown invitation.');
    await limit(c.uid, 'teacher-invite');
    return db.runTransaction(async (tx) => {
      const ref = db.doc('teacherInvites/' + id); const s1 = await tx.get(ref);
      if (!s1.exists || s1.data().scopeId !== c.scopeId || s1.data().scope !== c.scope) throw new HttpsError('not-found', 'Unknown invitation.');
      const inv = s1.data(); if (inv.status === 'cancelled') return { status: 'cancelled' };
      if (inv.status !== 'pending') throw new HttpsError('failed-precondition', 'This invitation was already ' + inv.status + '.');
      tx.update(ref, { status: 'cancelled', decidedAtMs: clock() }); tx.delete(db.doc('teacherInviteLocks/' + c.scopeId + '_' + inv.teacherUid)); audit(tx, 'cancelled', { id, ...inv }, c.uid);
      return { status: 'cancelled' };
    });
  };

  // ---- the teacher's side ----
  async function myInvite(uid, id) {
    if (typeof id !== 'string' || !INVITE_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown invitation.');
    const s = await db.doc('teacherInvites/' + id).get();
    if (!s.exists || s.data().teacherUid !== uid) throw new HttpsError('not-found', 'Unknown invitation.'); // someone else's invitation looks the same as none
    return s;
  }
  async function inviteList(request) {
    const uid = needUser(request, false); const snap = await db.collection('teacherInvites').where('teacherUid', '==', uid).limit(50).get();
    return { items: snap.docs.map((d) => { const o = out(d.id, d.data()); return { id: o.id, scopeName: o.scopeName, role: o.role, employmentType: o.employmentType, status: o.status, expiresAtMs: o.expiresAtMs, createdAtMs: o.createdAtMs }; }).sort((a, b) => b.createdAtMs - a.createdAtMs) };
  }
  // ECO084: the full detail with terms, for the invited teacher only.
  async function inviteGet(request) {
    const uid = needUser(request, false); const s = await myInvite(uid, (request.data || {}).inviteId);
    return out(s.id, s.data());
  }
  async function alertList(request) {
    const uid = needUser(request, false); const snap = await db.collection('teacherAlerts/' + uid + '/items').limit(50).get();
    return { items: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.atMs - a.atMs) };
  }
  // ECO085 to ECO087, ECO089: accept (explicit) or decline. Everything is rechecked inside one transaction; a retry of the same answer is harmless.
  async function inviteRespond(request) {
    const uid = needUser(request); const d = request.data || {}; await limit(uid, 'teacher-invite-reply');
    const s0 = await myInvite(uid, d.inviteId); const id = s0.id;
    if (d.decision !== 'accept' && d.decision !== 'decline') throw new HttpsError('invalid-argument', 'Choose accept or decline.');
    if (d.decision === 'accept' && d.confirmed !== true) throw new HttpsError('failed-precondition', 'Tick the box to confirm you accept these terms.'); // ECO085
    return db.runTransaction(async (tx) => {
      const ref = db.doc('teacherInvites/' + id); const s = await tx.get(ref); const inv = s.data(); const at = clock();
      if (inv.status === 'accepted' && d.decision === 'accept') return { status: 'accepted', already: true };
      if (inv.status === 'declined' && d.decision === 'decline') return { status: 'declined', already: true };
      if (inv.status !== 'pending') throw new HttpsError('failed-precondition', 'This invitation was ' + inv.status + '.');
      const lockRef = db.doc('teacherInviteLocks/' + inv.scopeId + '_' + uid);
      if (inv.expiresAtMs <= at) { tx.update(ref, { status: 'expired', decidedAtMs: at }); tx.delete(lockRef); audit(tx, 'expired', { id, ...inv }, 'system'); return { status: 'expired', expired: true }; }
      if (d.decision === 'decline') { tx.update(ref, { status: 'declined', decidedAtMs: at }); tx.delete(lockRef); audit(tx, 'declined', { id, ...inv }, uid); return { status: 'declined' }; }
      // Accept. Two acceptances for the same centre touch this one record, so they are handled one after the other.
      const seat = db.doc('teacherSeatLocks/' + inv.scopeId); const seatSnap = await tx.get(seat);
      // ECO086, Batch 21n: a teacher profile is needed to teach. If this account has none yet (a tuition owner, say), a basic one is made here from the account, so Accept just works.
      // Its name comes from the account; the mobile can be added later in the teacher profile. An email that already has a teacher profile on another account is never merged.
      const profRef = db.doc('teacherProfiles/' + uid); const prof = await tx.get(profRef); let newProf = null;
      if (!prof.exists) {
        const email = String((request.auth.token || {}).email || '').toLowerCase(); const acc = await tx.get(db.doc('accountProfiles/' + uid)); const a = acc.exists ? acc.data() : {};
        const cRef = email ? db.doc('teacherContacts/' + hashContact('email', email)) : null; const c = cRef ? await tx.get(cRef) : null;
        if (c && c.exists && c.data().uid !== uid) throw new HttpsError('failed-precondition', 'This email already has a teacher profile on another AZIZ account. Sign in to that account to accept.');
        const fullName = String(a.fullName || a.displayName || (request.auth.token || {}).name || email.split('@')[0] || 'Teacher').trim().slice(0, 80);
        newProf = { profRef, cRef: c && !c.exists ? cRef : null, data: { uid, fullName, mobile: '', email, emailVerified: true, mobileVerified: false, verificationStatus: (await db.doc('teacherVerification/' + uid).get().then((v) => (v.exists && v.data().status === 'verified' ? 'verified' : 'unverified')).catch(() => 'unverified')) /* Batch 28: keep an earlier verification */, proof: {}, subjects: [], classes: [], visibility: {}, hasPhoto: false, status: 'active', createdAt: at, updatedAt: at, madeBy: 'invite-accept' } };
      }
      const reg = await tx.get(db.doc('auidRegistry/' + inv.auid)); if (!reg.exists || reg.data().status !== 'active' || reg.data().uid !== uid) throw new HttpsError('failed-precondition', 'Your AZIZ ID is not active.');
      const el = await eligibility(inv.scope, inv.scopeId, { teacherUid: uid, forInvite: false }); if (!el.ok) throw new HttpsError('failed-precondition', el.reason);
      const memRef = db.doc('identityMemberships/' + uid + '_' + inv.scopeId); const mem = await tx.get(memRef);
      const legRef = inv.legacyTeacherId && inv.scope === 'institution' ? db.doc('institutions/' + inv.scopeId + '/teachers/' + inv.legacyTeacherId) : null; const leg = legRef ? await tx.get(legRef) : null;
      if (mem.exists && MS.holdsPlace(mem.data(), at)) throw new HttpsError('already-exists', 'You are already part of this institution.');
      // Phase 07 (ECO094 to ECO096): this teacher's own place limits. Every acceptance for this teacher writes the same lock record, so two at once are handled one after the other.
      const mine = db.doc('teacherMembershipLocks/' + uid); const mineSnap = await tx.get(mine); const type = el.type || (inv.scope === 'school' ? 'school' : 'coaching');
      const lim = await limits.check(uid, { type, role: inv.role }); if (!lim.ok) throw new HttpsError('failed-precondition', lim.reason);
      if (newProf) { tx.create(newProf.profRef, newProf.data); if (newProf.cRef) tx.create(newProf.cRef, { uid, kind: 'email', createdAt: at }); }
      tx.set(memRef, { uid, scope: inv.scope, scopeId: inv.scopeId, scopeName: inv.scopeName, type, role: inv.role, roles: [inv.role], employmentType: inv.employmentType, subjects: inv.subjects, classes: inv.classes, batches: inv.batches, startDate: inv.startDate, status: 'active', active: true, epoch: 1, auid: inv.auid, terms: inv.terms, inviteId: id, createdAt: at }); // ECO087, ECO091
      if (leg && leg.exists && !leg.data().auid) tx.update(legRef, { auid: inv.auid, linkedUid: uid, linkedAtMs: at }); // the hand-added record now shows this teacher's AZIZ ID
      tx.set(mine, { version: ((mineSnap.exists && mineSnap.data().version) || 0) + 1, atMs: at });
      tx.set(seat, { version: ((seatSnap.exists && seatSnap.data().version) || 0) + 1, lastInviteId: id });
      tx.update(ref, { status: 'accepted', decidedAtMs: at, membershipId: uid + '_' + inv.scopeId }); tx.delete(lockRef); audit(tx, 'accepted', { id, ...inv }, uid, { membershipId: uid + '_' + inv.scopeId });
      return { status: 'accepted', membershipId: uid + '_' + inv.scopeId };
    });
  }
  // ECO090: a workspace is listed only for an active membership, and a membership exists only after an acceptance went through.
  async function workspaces(request) {
    const uid = needUser(request, false); const snap = await db.collection('identityMemberships').where('uid', '==', uid).limit(50).get();
    // Phase 08 (ECO113): an ended or archived workspace is not listed. A suspended one is listed with its state but cannot be opened.
    return { items: snap.docs.filter((d) => MS.holdsPlace(d.data(), clock())).map((d) => ({ scope: d.data().scope, scopeId: d.data().scopeId, name: d.data().scopeName || '', role: d.data().role, employmentType: d.data().employmentType || '', startDate: d.data().startDate || '', state: MS.stateOf(d.data(), clock()), noticeEndsMs: d.data().noticeEndsMs || 0 })) };
  }
  // ECO083: the teacher chooses to receive pushes on this device. Only the signed-in teacher can add a token for themselves.
  async function deviceRegister(request) {
    const uid = needUser(request, false); const t = (request.data || {}).token;
    if (typeof t !== 'string' || t.length < 20 || t.length > 4096 || /\s/.test(t)) throw new HttpsError('invalid-argument', 'That device code is not valid.');
    await limit(uid, 'teacher-invite-reply'); const key = require('crypto').createHash('sha256').update(t).digest('hex').slice(0, 40);
    await db.doc('teacherDevices/' + uid + '/tokens/' + key).set({ token: t, atMs: clock() }); return { ok: true };
  }
  return { institutionInvite: inviteOf(instScope), institutionInviteList: listOf(instScope), institutionInviteCancel: cancelOf(instScope), schoolInvite: inviteOf(schoolScope), schoolInviteList: listOf(schoolScope), schoolInviteCancel: cancelOf(schoolScope),
    inviteList, inviteGet, alertList, inviteRespond, workspaces, deviceRegister };
}
module.exports = { checkInvite, makeTeacherInviteApi, ROLES, EMPLOYMENT, EXPIRY_MS };
