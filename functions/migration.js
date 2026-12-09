'use strict';
// AZIZ One, Mark 01 Phase 04: moving existing accounts onto the shared identity model (ECO046 to ECO060).
// The old records are never changed or deleted. This module only READS them, works out a plan, and (when allowed) ADDS new records:
//   identityMemberships/{uid}_{scopeId}   one record per existing staff role, pointing back at the old record
//   identityLinks/{uid}                   an approved link between two accounts of the same person
//   duplicateCases/{id}                   accounts that share an email or mobile and need a person to decide
//   migrationRuns/{runId}                 what each dry run or apply did, so it can be checked and undone
// None of these has a browser rule (Functions only). AZIZ IDs are issued through auid.js and are never removed.
const nodeCrypto = require('crypto');

const STAFF_ROLES = ['owner', 'principal', 'teacher', 'accountant', 'staff', 'office']; // parents and students keep their existing login and are not moved
const PRODUCTION_PROJECT = 'aziz-school-management-system';
const COUNTED = ['students', 'attendance', 'marks', 'homework', 'payroll', 'staff', 'members']; // legacy history that must come out of a migration exactly as it went in
const norm = (e) => String(e || '').trim().toLowerCase();
const normPhone = (p) => { const d = String(p || '').replace(/[^0-9+]/g, ''); return d.length >= 7 ? d.slice(-10) : ''; };
const maskEmail = (e) => { const [a, b] = String(e || '').trim().toLowerCase().split('@'); return a ? a.slice(0, 2) + '***@' + (b || '') : ''; };
const caseIdFor = (uids) => 'DC-' + nodeCrypto.createHash('sha256').update([...uids].sort().join('|')).digest('hex').slice(0, 14).toUpperCase();
const memberId = (uid, scopeId) => uid + '_' + scopeId;

// records: [{ source: 'school'|'institution', scopeId, uid, role, active }]   users: { uid: { email, emailVerified, phone, name } }
// Returns the whole plan. Nothing here touches a database.
function buildPlan(records, users) {
  const person = {};
  const roles = [];
  let parentsAndStudents = 0;
  for (const r of records) {
    if (!r || !r.uid || !r.scopeId) continue;
    if (!STAFF_ROLES.includes(r.role)) { parentsAndStudents += 1; continue; }
    roles.push({ id: memberId(r.uid, r.scopeId), uid: r.uid, scope: r.source, scopeId: r.scopeId, role: r.role, active: r.active === true, teacherId: r.teacherId || '' });
    (person[r.uid] = person[r.uid] || { uid: r.uid, roles: [] }).roles.push(r.role);
  }
  // ECO048: different accounts that share an email or mobile are never merged here. They become a case for a person to review.
  const byContact = new Map();
  for (const uid of Object.keys(person)) {
    const u = users[uid] || {};
    for (const key of [norm(u.email) && 'e:' + norm(u.email), normPhone(u.phone) && 'p:' + normPhone(u.phone)].filter(Boolean)) { if (!byContact.has(key)) byContact.set(key, new Set()); byContact.get(key).add(uid); }
  }
  const cases = new Map();
  for (const [key, set] of byContact) if (set.size > 1) { const uids = [...set].sort(); const id = caseIdFor(uids); if (!cases.has(id)) cases.set(id, { id, uids, via: key[0] === 'e' ? 'email' : 'mobile' }); }
  const ambiguous = new Set([...cases.values()].flatMap((c) => c.uids));
  // ECO046/ECO049: a legacy teacher gets an AZIZ ID only if the account exists, its email is verified, and it is not in a duplicate case.
  const eligible = []; const skipped = [];
  for (const uid of Object.keys(person)) {
    if (!person[uid].roles.includes('teacher')) continue;
    const u = users[uid];
    if (!u) skipped.push({ uid, reason: 'no-account' });
    else if (u.emailVerified !== true) skipped.push({ uid, reason: 'email-not-verified' });
    else if (ambiguous.has(uid)) skipped.push({ uid, reason: 'duplicate-review' });
    else eligible.push(uid);
  }
  return { people: Object.keys(person).length, roles, cases: [...cases.values()], eligibleTeachers: eligible, skipped, parentsAndStudents,
    summary: { people: Object.keys(person).length, memberships: roles.length, teachersEligible: eligible.length, teachersSkipped: skipped.length, duplicateCases: cases.size, parentsAndStudentsLeftAlone: parentsAndStudents } };
}

// ECO051/ECO056: the old records must be exactly as they were. Returns the differences, or [] when nothing changed.
function compareCounts(before, after) {
  const diffs = [];
  for (const k of new Set([...Object.keys(before || {}), ...Object.keys(after || {})])) if ((before || {})[k] !== (after || {})[k]) diffs.push({ key: k, before: (before || {})[k] ?? null, after: (after || {})[k] ?? null });
  return diffs;
}

function makeMigrationApi({ db, auth, adapters, reserveAuid, HttpsError, requireAdmin, adminAudit, now, projectId, newId, logger }) {
  const flagRef = db.doc('platformConfig/migration');
  const flags = async () => { const s = await flagRef.get(); return s.exists ? s.data() : {}; };
  const ms = (t) => (t && t.toMillis ? t.toMillis() : +t);
  const ok = (cond, code, msg) => { if (!cond) throw new HttpsError(code, msg); };
  const schoolFilter = (d) => (Array.isArray(d.schoolIds) ? d.schoolIds.map(String).filter((x) => /^[A-Za-z0-9_-]{1,60}$/.test(x)).slice(0, 50) : []);

  async function gather(schoolIds) {
    const records = await adapters.records(schoolIds);
    const uids = [...new Set(records.map((r) => r.uid))];
    const users = await adapters.users(uids);
    const counts = await adapters.counts(schoolIds);
    return { records, users, counts };
  }

  // Read-only. Safe on live data: it writes only a report and the review cases.
  async function dryRun(request) {
    const who = await requireAdmin(request); const d = request.data || {};
    const ids = schoolFilter(d); const g = await gather(ids); const plan = buildPlan(g.records, g.users);
    const runId = newId('MR'); const at = now();
    await db.doc('migrationRuns/' + runId).set({ mode: 'dry-run', status: 'dry-run', schoolIds: ids, summary: plan.summary, counts: g.counts, by: who.uid, at });
    for (const c of plan.cases) await db.doc('duplicateCases/' + c.id).set({ uids: c.uids, via: c.via, status: 'open', createdAt: at }, { merge: true }).catch(() => {});
    await adminAudit(who.uid, who.email, 'migration-dry-run', '', 'Migration dry run', { runId, ...plan.summary });
    return { runId, summary: plan.summary, skipped: plan.skipped.slice(0, 50).map((s) => ({ ...s, email: maskEmail((g.users[s.uid] || {}).email) })), cases: plan.cases.length };
  }

  // Adds records only. Refuses unless the switch is on, a recent dry run exists, and (on the live project) production approval was recorded.
  async function apply(request) {
    const who = await requireAdmin(request); const d = request.data || {}; const f = await flags();
    ok(f.enabled === true && f.allowApply === true, 'failed-precondition', 'Migration is switched off.');
    ok(projectId !== PRODUCTION_PROJECT || f.productionApproved === true, 'failed-precondition', 'Migration on the live project has not been approved yet.');
    const run = await db.doc('migrationRuns/' + String(d.runId || '')).get();
    ok(run.exists && run.data().status === 'dry-run' && run.data().mode === 'dry-run', 'failed-precondition', 'Run a dry run first.');
    ok(ms(now()) - ms(run.data().at) < 86400000, 'failed-precondition', 'That dry run is more than a day old. Run it again.');
    const ids = run.data().schoolIds || []; const g = await gather(ids); const plan = buildPlan(g.records, g.users);
    const runId = newId('MA'); const runRef = db.doc('migrationRuns/' + runId); const at = now(); const created = [];
    await runRef.set({ mode: 'apply', status: 'running', basedOn: String(d.runId), schoolIds: ids, before: g.counts, by: who.uid, at });
    let newMemberships = 0; let newIds = 0;
    for (const r of plan.roles) {
      const made = await adapters.create('identityMemberships/' + r.id, { uid: r.uid, scope: r.scope, scopeId: r.scopeId, role: r.role, active: r.active, teacherId: r.teacherId, migratedBy: runId, createdAt: at });
      if (made) { created.push('identityMemberships/' + r.id); newMemberships += 1; }
    }
    for (const uid of plan.eligibleTeachers) { const out = await reserveAuid({ db, uid, type: 'teacher', subject: uid, now }); if (out.created) newIds += 1; }
    const after = await adapters.counts(ids);
    const legacyDiffs = compareCounts(g.counts, after);
    const status = legacyDiffs.length === 0 ? 'applied' : 'needs-review';
    await runRef.set({ status, after, legacyDiffs, createdMemberships: newMemberships, issuedIds: newIds, expected: plan.summary, createdPaths: created.slice(0, 5000) }, { merge: true });
    await adminAudit(who.uid, who.email, 'migration-apply', '', 'Migration applied', { runId, status, newMemberships, newIds });
    return { runId, status, createdMemberships: newMemberships, issuedIds: newIds, legacyDiffs };
  }

  // Undo: removes only what this run added. Old records are untouched, AZIZ IDs stay (an issued ID is never reused or deleted).
  async function rollback(request) {
    const who = await requireAdmin(request); const id = String((request.data || {}).runId || '');
    const run = await db.doc('migrationRuns/' + id).get(); ok(run.exists && run.data().mode === 'apply', 'not-found', 'Unknown migration run.');
    ok(run.data().status !== 'rolled-back', 'failed-precondition', 'Already rolled back.');
    let removed = 0; for (const p of run.data().createdPaths || []) { if (!/^identityMemberships\/[A-Za-z0-9_-]{1,200}$/.test(p)) continue; await adapters.remove(p); removed += 1; }
    await db.doc('migrationRuns/' + id).set({ status: 'rolled-back', rolledBackAt: now(), removed }, { merge: true });
    await adminAudit(who.uid, who.email, 'migration-rollback', '', 'Migration rolled back', { runId: id, removed });
    return { removed };
  }

  async function cases(request) {
    await requireAdmin(request); const rows = await adapters.openCases();
    const users = await adapters.users([...new Set(rows.flatMap((c) => c.uids))]);
    return { items: rows.map((c) => ({ id: c.id, via: c.via, accounts: c.uids.map((uid) => ({ uid, email: maskEmail((users[uid] || {}).email), emailVerified: (users[uid] || {}).emailVerified === true })) })) };
  }

  // ECO052 to ECO054: link two accounts of one person. Needs both owners proven, an explicit approval, and nothing is moved or deleted: the second account simply points to the first.
  async function resolve(request) {
    const who = await requireAdmin(request); const d = request.data || {};
    const ref = db.doc('duplicateCases/' + String(d.caseId || '')); const c = await ref.get(); ok(c.exists && c.data().status === 'open', 'not-found', 'Unknown or closed case.');
    const decision = d.decision === 'link' ? 'link' : d.decision === 'keep-separate' ? 'keep-separate' : '';
    ok(decision, 'invalid-argument', 'Choose link or keep separate.'); ok(d.approve === true, 'failed-precondition', 'Tick the approval box first.');
    const uids = c.data().uids; const at = now();
    if (decision === 'link') {
      ok(uids.includes(d.primaryUid), 'invalid-argument', 'Choose which account is the main one.');
      const users = await adapters.users(uids); const confirmed = Array.isArray(d.ownershipConfirmed) ? d.ownershipConfirmed : [];
      const unproven = uids.filter((u) => !((users[u] || {}).emailVerified === true || confirmed.includes(u)));
      ok(unproven.length === 0, 'failed-precondition', 'Ownership of every account must be proven first: verified email, or you confirm it after checking with the person.');
      for (const u of uids.filter((x) => x !== d.primaryUid)) await adapters.create('identityLinks/' + u, { primaryUid: d.primaryUid, caseId: ref.id, approvedBy: who.uid, at });
    }
    await ref.collection('audit').doc(newId('A')).set({ actor: who.uid, decision, primaryUid: decision === 'link' ? d.primaryUid : '', at });
    await ref.set({ status: decision === 'link' ? 'linked' : 'kept-separate', decidedBy: who.uid, decidedAt: at }, { merge: true });
    await adminAudit(who.uid, who.email, 'migration-duplicate-' + decision, '', 'Duplicate case decided', { caseId: ref.id });
    return { ok: true, decision };
  }
  // ECO060: the owner's approval for the live project. Typing the exact words is the approval; "revoke" switches it off again. Apply still needs the switches and a fresh dry run.
  async function approve(request) {
    const who = await requireAdmin(request); const d = request.data || {};
    if (d.revoke === true) { await flagRef.set({ productionApproved: false, revokedBy: who.uid, revokedAt: now() }, { merge: true }); await adminAudit(who.uid, who.email, 'migration-approval-revoked', '', 'Production migration approval revoked', {}); return { productionApproved: false }; }
    ok(d.confirm === 'APPROVE PRODUCTION MIGRATION', 'failed-precondition', 'Type APPROVE PRODUCTION MIGRATION exactly to approve.');
    await flagRef.set({ productionApproved: true, approvedBy: who.uid, approvedAt: now() }, { merge: true });
    await adminAudit(who.uid, who.email, 'migration-approved', '', 'Production migration approved', {});
    return { productionApproved: true };
  }
  return { dryRun, apply, rollback, cases, resolve, approve };
}

module.exports = { STAFF_ROLES, PRODUCTION_PROJECT, COUNTED, buildPlan, compareCounts, caseIdFor, memberId, makeMigrationApi };
