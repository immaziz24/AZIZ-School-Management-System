'use strict';
// AZIZ One Mark 02 Phase 08: the employment lifecycle (ECO106 to ECO120).
// A membership moves through: active, notice (leaving on a set last day), suspended (no access, keeps the place), ended (no access, place freed), archived (ended and tucked away).
// Ending a membership changes only the membership, the access marker and the history. Nothing the institution owns (attendance, marks, payroll, records) and nothing of the teacher's
// (account, AZIZ ID, profile, other memberships) is touched.
// Collections (Functions only): teacherEmploymentEvents/{TV..} (history), teacherAccess/{uid} (access marker with a counter that changes on every state change),
// teacherSeparations/{TS..}, teacherSeparationLocks/{uid}_{scopeId} (one open request), separationDisputes/{SD..}, disputeLocks/{uid}_{scopeId} (one open dispute).
const MS = require('./membership');
const DAY = 86400000; const SCOPE_ID = /^[A-Za-z0-9_-]{1,60}$/; const ID = /^(TS|SD)-?[A-Za-z0-9]{4,40}$/; // Batch 21m: real ids carry a dash
const EMPLOYMENT = ['full-time', 'part-time', 'visiting', 'contract'];
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const list = (v, max, len, label) => { if (v === undefined) return { skip: true }; if (!Array.isArray(v) || v.length > max || !v.every((x) => typeof x === 'string')) return { error: label + ': give a list of at most ' + max + ' items.' }; return { value: [...new Set(v.map((x) => clean(x, len)).filter(Boolean))] }; };
const validDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const needReason = (r, HttpsError) => { const t = clean(r, 500); if (t.length < 5) throw new HttpsError('invalid-argument', 'Write the reason (at least 5 letters).'); return t; };

// action: [states it may start from, state it goes to, needs a reason]
const ACTIONS = { notice: [['active'], 'notice', true], 'withdraw-notice': [['notice'], 'active', false], suspend: [['active', 'notice'], 'suspended', true], reactivate: [['suspended'], 'active', false], end: [['active', 'notice', 'suspended'], 'ended', true], archive: [['ended'], 'archived', false] };
const ALERT = { notice: 'Your notice period has started.', 'withdraw-notice': 'Your notice period was withdrawn.', suspend: 'Your access was suspended.', reactivate: 'Your access was restored.', end: 'Your membership has ended.', archive: '' };

function makeEmploymentApi({ db, gate, limits, requireMember, requireAdmin, adminAudit, HttpsError, logger, newEventId, clock = () => Date.now() }) {
  const need = (request, verified = true) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (verified && request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.'); return request.auth.uid; };
  const rate = async (uid, bucket) => { let r; try { r = await gate.takeRate('user:' + uid, bucket); } catch { throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); } if (!r.ok) throw new HttpsError('resource-exhausted', 'Too many requests. Try again in a few minutes.'); };
  async function instScope(request) { const uid = need(request); const data = request.data || {}; const ctx = await requireMember(request, data, ['owner']); return { uid, scope: 'institution', scopeId: ctx.tenantId, data }; }
  async function schoolScope(request) {
    const uid = need(request); const data = request.data || {}; const sid = typeof data.schoolId === 'string' ? data.schoolId : ''; if (!SCOPE_ID.test(sid)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + sid + '/members/' + uid).get(); if (!m.exists || m.data().active !== true || !['owner', 'principal'].includes(m.data().role)) throw new HttpsError('permission-denied', 'Only a school owner or principal can do this.');
    return { uid, scope: 'school', scopeId: sid, data };
  }
  const teacherOf = async (raw) => {
    const r = require('./teachersearch').readAuid(raw); if (r.error) throw new HttpsError('invalid-argument', r.error);
    const reg = await db.doc('auidRegistry/' + r.auid).get(); if (!reg.exists || reg.data().type !== 'teacher') throw new HttpsError('not-found', 'No teacher has that AZIZ ID.');
    return { uid: reg.data().uid, auid: r.auid };
  };
  // Everything a state change writes, in one transaction: the membership, the history line, the access marker (ECO114), the teacher's lock (so it is ordered with acceptances) and an alert.
  async function prep(tx, uid) { const [lock, acc] = await Promise.all([tx.get(db.doc('teacherMembershipLocks/' + uid)), tx.get(db.doc('teacherAccess/' + uid))]); return { lock, acc }; }
  function write(tx, p, m, ref, to, patch, ev, alert) {
    const at = clock(); const epoch = (m.epoch || 0) + 1; const from = MS.stateOf(m, at);
    tx.update(ref, { status: to, active: to === 'active' || to === 'notice', epoch, stateAtMs: at, ...patch });
    tx.set(db.doc('teacherEmploymentEvents/' + newEventId('TV')), { membershipId: ref.path.split('/')[1], uid: m.uid, scope: m.scope, scopeId: m.scopeId, from, to, atMs: at, ...ev });
    const scopes = { ...((p.acc.exists && p.acc.data().scopes) || {}), [m.scopeId]: { state: to, epoch, atMs: at } };
    tx.set(db.doc('teacherAccess/' + m.uid), { epoch: ((p.acc.exists && p.acc.data().epoch) || 0) + 1, scopes, atMs: at });
    tx.set(db.doc('teacherMembershipLocks/' + m.uid), { version: ((p.lock.exists && p.lock.data().version) || 0) + 1, atMs: at });
    if (alert) tx.set(db.doc('teacherAlerts/' + m.uid + '/items/' + newEventId('TA')), { kind: 'employment', title: alert, body: (m.scopeName || 'An institution') + '. Open your institutions to see the details.', atMs: at, read: false });
  }
  const memRef = (uid, scopeId) => db.doc('identityMemberships/' + uid + '_' + scopeId);

  // ---- ECO107, ECO110, ECO112, ECO118: the institution moves a teacher between states. A reason is needed for notice, suspension and ending. ----
  const setOf = (s) => async (request) => {
    const c = await s(request); const a = ACTIONS[c.data.action]; if (!a) throw new HttpsError('invalid-argument', 'Choose: ' + Object.keys(ACTIONS).join(', ') + '.');
    const t = await teacherOf(c.data.auid); const reason = a[2] ? needReason(c.data.reason, HttpsError) : clean(c.data.reason, 500);
    let days = 0; if (c.data.action === 'notice') { days = c.data.noticeDays === undefined ? 30 : c.data.noticeDays; if (!Number.isInteger(days) || days < 1 || days > 90) throw new HttpsError('invalid-argument', 'Notice must be 1 to 90 days.'); }
    await rate(c.uid, 'teacher-invite');
    return db.runTransaction(async (tx) => {
      const ref = memRef(t.uid, c.scopeId); const s1 = await tx.get(ref); const p = await prep(tx, t.uid);
      if (!s1.exists || s1.data().scope !== c.scope) throw new HttpsError('not-found', 'That teacher is not a member here.');
      const m = s1.data(); const from = MS.stateOf(m, clock());
      if (!a[0].includes(from)) throw new HttpsError('failed-precondition', 'This teacher is ' + from + '; that cannot be done now.');
      if (a[1] === 'active' && from === 'suspended') { /* the place was kept, so no limit check is needed */ }
      const patch = c.data.action === 'notice' ? { noticeEndsMs: clock() + days * DAY } : c.data.action === 'withdraw-notice' || c.data.action === 'reactivate' ? { noticeEndsMs: 0 } : a[1] === 'ended' ? { endedAtMs: clock(), endedBy: c.uid, endReason: reason, noticeEndsMs: 0 } : {};
      write(tx, p, m, ref, a[1], patch, { event: c.data.action, actor: c.uid, actorKind: 'institution', reason }, ALERT[c.data.action]);
      return { state: a[1], ...(patch.noticeEndsMs ? { noticeEndsMs: patch.noticeEndsMs } : {}) };
    });
  };
  // ECO106: record the employment terms and what the teacher is assigned to. The teacher is told.
  const updateOf = (s) => async (request) => {
    const c = await s(request); const t = await teacherOf(c.data.auid); const d = c.data; const patch = {};
    if (d.employmentType !== undefined) { if (!EMPLOYMENT.includes(d.employmentType)) throw new HttpsError('invalid-argument', 'Choose an employment type: ' + EMPLOYMENT.join(', ') + '.'); patch.employmentType = d.employmentType; }
    if (d.terms !== undefined) { const x = clean(d.terms, 1000); if (!x) throw new HttpsError('invalid-argument', 'The terms cannot be empty.'); patch.terms = x; }
    if (d.startDate !== undefined) { if (!validDay(d.startDate)) throw new HttpsError('invalid-argument', 'Enter the start date as YYYY-MM-DD.'); patch.startDate = d.startDate; }
    for (const [k, max, len, label] of [['subjects', 10, 40, 'Subjects'], ['classes', 20, 30, 'Classes'], ['batches', 20, 60, 'Batches'], ['resources', 30, 60, 'Assigned resources']]) { const r = list(d[k], max, len, label); if (r.error) throw new HttpsError('invalid-argument', r.error); if (!r.skip) patch[k] = r.value; }
    if (!Object.keys(patch).length) throw new HttpsError('invalid-argument', 'Nothing to change.');
    await rate(c.uid, 'teacher-invite');
    return db.runTransaction(async (tx) => {
      const ref = memRef(t.uid, c.scopeId); const s1 = await tx.get(ref); const p = await prep(tx, t.uid);
      if (!s1.exists || s1.data().scope !== c.scope || !['active', 'notice', 'suspended'].includes(MS.stateOf(s1.data(), clock()))) throw new HttpsError('not-found', 'That teacher is not a current member here.');
      const m = s1.data(); const before = {}; for (const k of Object.keys(patch)) before[k] = m[k] === undefined ? null : m[k];
      write(tx, p, m, ref, MS.stateOf(m, clock()) === 'suspended' ? 'suspended' : MS.stateOf(m, clock()), { ...patch }, { event: 'terms-updated', actor: c.uid, actorKind: 'institution', reason: '', before, after: patch }, 'Your employment terms were updated.');
      return { updated: Object.keys(patch) };
    });
  };
  // ECO108, ECO116: the institution's own view of everyone who has worked there, kept after they leave. Archived ones are listed only when asked for.
  const listOf = (s) => async (request) => {
    const c = await s(request); const snap = await db.collection('identityMemberships').where('scopeId', '==', c.scopeId).limit(300).get(); const at = clock(); const items = [];
    for (const d of snap.docs) { const m = d.data(); if (m.scope !== c.scope) continue; const st = MS.stateOf(m, at); if (st === 'archived' && c.data.includeArchived !== true) continue; const pr = await db.doc('teacherProfiles/' + m.uid).get();
      items.push({ auid: m.auid || (pr.exists && pr.data().auid) || '', name: pr.exists ? String(pr.data().fullName || '') : '', role: m.role, roles: m.roles || [m.role], employmentType: m.employmentType || '', startDate: m.startDate || '', terms: m.terms || '', subjects: m.subjects || [], classes: m.classes || [], batches: m.batches || [], resources: m.resources || [], state: st, noticeEndsMs: m.noticeEndsMs || 0, endedAtMs: m.endedAtMs || 0, endReason: m.endReason || '' }); }
    const order = { active: 0, notice: 1, suspended: 2, ended: 3, archived: 4 }; items.sort((a, b) => order[a.state] - order[b.state] || (a.name < b.name ? -1 : 1));
    const rq = await db.collection('teacherSeparations').where('scopeId', '==', c.scopeId).limit(100).get();
    return { members: items, requests: rq.docs.filter((d) => d.data().scope === c.scope).map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.requestedAtMs - a.requestedAtMs) };
  };
  const historyOf = (s) => async (request) => {
    const c = await s(request); const t = await teacherOf(c.data.auid); const snap = await db.collection('teacherEmploymentEvents').where('uid', '==', t.uid).limit(200).get();
    return { events: snap.docs.map((d) => d.data()).filter((e) => e.scopeId === c.scopeId).sort((a, b) => a.atMs - b.atMs).map((e) => ({ event: e.event, from: e.from, to: e.to, atMs: e.atMs, reason: e.reason || '', actorKind: e.actorKind })) };
  };

  // ---- ECO109: the teacher asks to leave. The institution answers; the teacher then serves the notice up to the agreed last day. ----
  async function sepRequest(request) {
    const uid = need(request); const d = request.data || {}; if (typeof d.scopeId !== 'string' || !SCOPE_ID.test(d.scopeId)) throw new HttpsError('invalid-argument', 'Unknown institution.');
    await rate(uid, 'teacher-invite-reply'); const note = clean(d.note, 500); const at = clock();
    let lastDay = d.lastDay; if (lastDay === undefined) lastDay = new Date(at + 30 * DAY).toISOString().slice(0, 10);
    if (!validDay(lastDay)) throw new HttpsError('invalid-argument', 'Enter the last day as YYYY-MM-DD.'); const lastMs = Date.parse(lastDay + 'T00:00:00Z');
    if (lastMs < Date.parse(new Date(at).toISOString().slice(0, 10) + 'T00:00:00Z') || lastMs > at + 90 * DAY) throw new HttpsError('invalid-argument', 'The last day must be within the next 90 days.');
    const id = newEventId('TS');
    await db.runTransaction(async (tx) => {
      const ref = memRef(uid, d.scopeId); const s1 = await tx.get(ref); const lockRef = db.doc('teacherSeparationLocks/' + uid + '_' + d.scopeId); const lock = await tx.get(lockRef);
      if (!s1.exists || MS.stateOf(s1.data(), at) !== 'active') throw new HttpsError('failed-precondition', 'You can ask to leave only while your membership is active and not already in notice.');
      if (lock.exists) { const old = await tx.get(db.doc('teacherSeparations/' + lock.data().requestId)); if (old.exists && old.data().status === 'requested') throw new HttpsError('already-exists', 'You already have a request waiting for an answer.'); }
      tx.set(db.doc('teacherSeparations/' + id), { uid, scope: s1.data().scope, scopeId: d.scopeId, scopeName: s1.data().scopeName || '', teacherAuid: s1.data().auid || '', kind: 'resignation', requestedAtMs: at, lastDay, lastDayMs: lastMs, note, status: 'requested', decidedAtMs: 0 });
      tx.set(lockRef, { requestId: id });
      tx.set(db.doc('teacherEmploymentEvents/' + newEventId('TV')), { membershipId: uid + '_' + d.scopeId, uid, scope: s1.data().scope, scopeId: d.scopeId, from: 'active', to: 'active', event: 'separation-requested', actor: uid, actorKind: 'teacher', reason: note, atMs: at });
    });
    return { id, status: 'requested', lastDay };
  }
  async function sepWithdraw(request) {
    const uid = need(request); const id = (request.data || {}).id; if (typeof id !== 'string' || !ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown request.');
    return db.runTransaction(async (tx) => { const ref = db.doc('teacherSeparations/' + id); const s1 = await tx.get(ref); if (!s1.exists || s1.data().uid !== uid) throw new HttpsError('not-found', 'Unknown request.');
      if (s1.data().status === 'withdrawn') return { status: 'withdrawn' }; if (s1.data().status !== 'requested') throw new HttpsError('failed-precondition', 'This request was already ' + s1.data().status + '.');
      tx.update(ref, { status: 'withdrawn', decidedAtMs: clock() }); tx.delete(db.doc('teacherSeparationLocks/' + uid + '_' + s1.data().scopeId)); return { status: 'withdrawn' }; });
  }
  // The institution answers a request: accept (notice until the last day, or a different last day) or decline with a reason.
  const respondOf = (s) => async (request) => {
    const c = await s(request); const id = c.data.id; if (typeof id !== 'string' || !ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown request.');
    if (c.data.decision !== 'accept' && c.data.decision !== 'decline') throw new HttpsError('invalid-argument', 'Choose accept or decline.');
    const reason = c.data.decision === 'decline' ? needReason(c.data.reason, HttpsError) : clean(c.data.reason, 500); await rate(c.uid, 'teacher-invite');
    return db.runTransaction(async (tx) => {
      const ref = db.doc('teacherSeparations/' + id); const r = await tx.get(ref); if (!r.exists || r.data().scopeId !== c.scopeId || r.data().scope !== c.scope) throw new HttpsError('not-found', 'Unknown request.');
      const q = r.data(); if (q.status !== 'requested') { if (q.status === c.data.decision + (c.data.decision === 'accept' ? 'ed' : 'd')) return { status: q.status, already: true }; throw new HttpsError('failed-precondition', 'This request was already ' + q.status + '.'); }
      const mRef = memRef(q.uid, c.scopeId); const s1 = await tx.get(mRef); const p = await prep(tx, q.uid); const at = clock();
      if (c.data.decision === 'decline') { tx.update(ref, { status: 'declined', decidedAtMs: at, decidedBy: c.uid, responseNote: reason }); tx.delete(db.doc('teacherSeparationLocks/' + q.uid + '_' + c.scopeId));
        tx.set(db.doc('teacherAlerts/' + q.uid + '/items/' + newEventId('TA')), { kind: 'employment', title: 'Your request to leave was declined.', body: (q.scopeName || 'The institution') + ' gave a reason. You can raise a dispute from your institutions.', atMs: at, read: false }); return { status: 'declined' }; }
      if (!s1.exists || MS.stateOf(s1.data(), at) !== 'active') throw new HttpsError('failed-precondition', 'This teacher is no longer active here.');
      let endMs = q.lastDayMs + DAY; if (c.data.lastDay !== undefined) { if (!validDay(c.data.lastDay)) throw new HttpsError('invalid-argument', 'Enter the last day as YYYY-MM-DD.'); endMs = Date.parse(c.data.lastDay + 'T00:00:00Z') + DAY; if (endMs <= at) throw new HttpsError('invalid-argument', 'The last day cannot be in the past.'); }
      tx.update(ref, { status: 'accepted', decidedAtMs: at, decidedBy: c.uid, responseNote: reason, noticeEndsMs: endMs }); tx.delete(db.doc('teacherSeparationLocks/' + q.uid + '_' + c.scopeId));
      write(tx, p, s1.data(), mRef, 'notice', { noticeEndsMs: endMs }, { event: 'notice', actor: c.uid, actorKind: 'institution', reason: 'Accepted the teacher\'s request to leave.', requestId: id }, 'Your request to leave was accepted.');
      return { status: 'accepted', noticeEndsMs: endMs };
    });
  };

  // ---- ECO111: disputes go to the platform Super Admin, who decides ----
  async function raise(uid, side, scope, scopeId, teacherUid, note, bucket) {
    const text = clean(note, 1000); if (text.length < 10) throw new HttpsError('invalid-argument', 'Describe the problem (at least 10 letters).'); await rate(uid, bucket); const id = newEventId('SD'); const at = clock();
    await db.runTransaction(async (tx) => {
      const m = await tx.get(memRef(teacherUid, scopeId)); const lockRef = db.doc('disputeLocks/' + teacherUid + '_' + scopeId); const lock = await tx.get(lockRef);
      if (!m.exists || m.data().scope !== scope) throw new HttpsError('not-found', 'No membership found.');
      if (lock.exists) { const old = await tx.get(db.doc('separationDisputes/' + lock.data().disputeId)); if (old.exists && old.data().status === 'open') throw new HttpsError('already-exists', 'A dispute is already open for this membership.'); }
      tx.set(db.doc('separationDisputes/' + id), { scope, scopeId, scopeName: m.data().scopeName || '', teacherUid, teacherAuid: m.data().auid || '', raisedBy: side, raisedByUid: uid, note: text, status: 'open', state: MS.stateOf(m.data(), at), createdAtMs: at }); tx.set(lockRef, { disputeId: id });
      tx.set(db.doc('teacherEmploymentEvents/' + newEventId('TV')), { membershipId: teacherUid + '_' + scopeId, uid: teacherUid, scope, scopeId, from: MS.stateOf(m.data(), at), to: MS.stateOf(m.data(), at), event: 'dispute-raised', actor: uid, actorKind: side, reason: text, atMs: at });
    });
    return { id, status: 'open' };
  }
  async function teacherDispute(request) { const uid = need(request); const d = request.data || {}; if (typeof d.scopeId !== 'string' || !SCOPE_ID.test(d.scopeId)) throw new HttpsError('invalid-argument', 'Unknown institution.'); const m = await db.doc('identityMemberships/' + uid + '_' + d.scopeId).get(); if (!m.exists) throw new HttpsError('not-found', 'No membership found.'); return raise(uid, 'teacher', m.data().scope, d.scopeId, uid, d.note, 'teacher-invite-reply'); }
  const instDispute = (s) => async (request) => { const c = await s(request); const t = await teacherOf(c.data.auid); return raise(c.uid, 'institution', c.scope, c.scopeId, t.uid, c.data.note, 'teacher-invite'); };
  async function adminDisputes(request) { await requireAdmin(request); const snap = await db.collection('separationDisputes').where('status', '==', 'open').limit(100).get(); return { items: snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => a.createdAtMs - b.createdAtMs) }; }
  async function adminResolve(request) {
    const who = await requireAdmin(request); const d = request.data || {}; if (typeof d.id !== 'string' || !ID.test(d.id)) throw new HttpsError('invalid-argument', 'Unknown dispute.'); if (!['restore', 'confirm-end', 'dismiss'].includes(d.outcome)) throw new HttpsError('invalid-argument', 'Choose restore, confirm-end or dismiss.');
    const note = clean(d.note, 500); const dRef = db.doc('separationDisputes/' + d.id); const pre = await dRef.get(); if (!pre.exists) throw new HttpsError('not-found', 'Unknown dispute.');
    if (d.outcome === 'restore') { const m = await db.doc('identityMemberships/' + pre.data().teacherUid + '_' + pre.data().scopeId).get(); const chk = await limits.check(pre.data().teacherUid, { type: m.exists ? (m.data().type || (m.data().scope === 'school' ? 'school' : 'coaching')) : 'coaching', role: m.exists ? m.data().role : 'teacher' }); if (m.exists && MS.stateOf(m.data(), clock()) !== 'suspended' && !chk.ok) throw new HttpsError('failed-precondition', chk.reason); }
    const res = await db.runTransaction(async (tx) => {
      const r = await tx.get(dRef); if (!r.exists) throw new HttpsError('not-found', 'Unknown dispute.'); if (r.data().status !== 'open') return { status: r.data().status, already: true };
      const q = r.data(); const ref = memRef(q.teacherUid, q.scopeId); const s1 = await tx.get(ref); const p = await prep(tx, q.teacherUid); const at = clock(); const st = s1.exists ? MS.stateOf(s1.data(), at) : '';
      if (d.outcome === 'restore') { if (!s1.exists) throw new HttpsError('not-found', 'No membership found.'); if (st !== 'active') write(tx, p, s1.data(), ref, 'active', { noticeEndsMs: 0, endReason: '' }, { event: 'restored-by-platform', actor: who.uid, actorKind: 'platform', reason: note }, 'Your access was restored after a review.'); }
      else if (d.outcome === 'confirm-end' && s1.exists && !['ended', 'archived'].includes(st)) write(tx, p, s1.data(), ref, 'ended', { endedAtMs: at, endedBy: who.uid, endReason: note || 'confirmed after a review', noticeEndsMs: 0 }, { event: 'end-confirmed-by-platform', actor: who.uid, actorKind: 'platform', reason: note }, 'Your membership end was confirmed after a review.');
      tx.update(dRef, { status: 'resolved', outcome: d.outcome, resolvedAtMs: at, resolvedBy: who.uid, resolutionNote: note }); tx.delete(db.doc('disputeLocks/' + q.teacherUid + '_' + q.scopeId)); return { status: 'resolved', outcome: d.outcome };
    });
    if (!res.already) await adminAudit(who.uid, who.email, 'separation-dispute-resolved', '', note, { dispute: d.id, outcome: d.outcome }); // the note is optional for the Super Admin
    return res;
  }

  // ---- ECO113, ECO114: what the teacher's app asks. Answers come from the live membership each time, so an old session or listener learns at once. ----
  async function accessState(request) {
    const uid = need(request, false); const at = clock(); const snap = await db.collection('identityMemberships').where('uid', '==', uid).limit(100).get(); const scopes = {};
    for (const d of snap.docs) { const st = MS.stateOf(d.data(), at); if (st === 'archived') continue; scopes[d.data().scopeId] = { state: st, canOpen: MS.isLive(d.data(), at), epoch: d.data().epoch || 0, noticeEndsMs: d.data().noticeEndsMs || 0 }; }
    const a = await db.doc('teacherAccess/' + uid).get(); return { epoch: (a.exists && a.data().epoch) || 0, scopes };
  }
  async function myHistory(request) {
    const uid = need(request, false); const d = request.data || {}; if (typeof d.scopeId !== 'string' || !SCOPE_ID.test(d.scopeId)) throw new HttpsError('invalid-argument', 'Unknown institution.');
    const snap = await db.collection('teacherEmploymentEvents').where('uid', '==', uid).limit(200).get(); const rq = await db.collection('teacherSeparations').where('uid', '==', uid).limit(50).get();
    return { events: snap.docs.map((x) => x.data()).filter((e) => e.scopeId === d.scopeId).sort((a, b) => a.atMs - b.atMs).map((e) => ({ event: e.event, to: e.to, atMs: e.atMs, reason: e.reason || '' })), requests: rq.docs.filter((x) => x.data().scopeId === d.scopeId).map((x) => ({ id: x.id, status: x.data().status, lastDay: x.data().lastDay, responseNote: x.data().responseNote || '' })) };
  }
  return { institutionEmploymentSet: setOf(instScope), institutionEmploymentUpdate: updateOf(instScope), institutionEmploymentList: listOf(instScope), institutionEmploymentHistory: historyOf(instScope), institutionSeparationRespond: respondOf(instScope), institutionDisputeRaise: instDispute(instScope),
    schoolEmploymentSet: setOf(schoolScope), schoolEmploymentUpdate: updateOf(schoolScope), schoolEmploymentList: listOf(schoolScope), schoolEmploymentHistory: historyOf(schoolScope), schoolSeparationRespond: respondOf(schoolScope), schoolDisputeRaise: instDispute(schoolScope),
    teacherSeparationRequest: sepRequest, teacherSeparationWithdraw: sepWithdraw, teacherDisputeRaise: teacherDispute, teacherAccessState: accessState, teacherEmploymentHistory: myHistory, adminDisputeList: adminDisputes, adminDisputeResolve: adminResolve };
}
module.exports = { ACTIONS, EMPLOYMENT, makeEmploymentApi };
