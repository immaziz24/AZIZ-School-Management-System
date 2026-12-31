'use strict';
// Website & Database Volume 01, Mark 03 Phase 06 (W021-W023): existing customers get their account origin without losing any access.
// inventory  → what exists now (login providers, roles, memberships, invitations, origins). Read only.
// plan       → dry run: for every UID that registered a tuition/coaching account or an Exam Hub profile, the origin it would get, from its own
//              registration history (never from an email match). A UID with both, and no record of which came first, is quarantined.
// apply      → writes only missing origins (idempotent), marks quarantined UIDs for review, and stores a run record so it can be undone.
//              Owner only, and only after the owner confirms a backup was taken. Nothing else changes: memberships, staff, parent,
//              student and school logins are not touched, so current access stays exactly as it is.
// compare    → counts before (stored with the run) and now, per role. rollback → removes exactly the origins one run wrote.

const ms = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : 0);

function decideOrigin({ inst, exam, stored }) {
  if (stored) return { action: 'keep', origin: stored };
  const instType = inst && ['tuition', 'coaching'].includes(inst.type) ? inst.type : null;
  if (instType && !exam) return { action: 'write', origin: instType, evidence: 'registered ' + instType + ' (institution ' + (inst.id || '') + ')' };
  if (exam && !instType) return { action: 'write', origin: 'exam', evidence: 'registered Exam Hub profile' };
  if (instType && exam) {
    if (exam.activatedFrom === 'tuition' && instType === 'tuition') return { action: 'write', origin: 'tuition', evidence: 'tuition, Exam Hub added by activation' };
    return { action: 'quarantine', reason: 'Has both a ' + instType + ' account and an Exam Hub profile from before Mark 02; which came first must be checked by hand.' };
  }
  return { action: 'skip' };
}

function makeOriginMigration({ db, getAuth, Timestamp, baseTenantId, newId }) {
  async function count(q) { try { return (await q.count().get()).data().count; } catch { return (await q.get()).size; } }

  async function inventory() {
    let providers = {}; let users = 0; let mfa = 0; let token;
    try {
      do { // login methods: password, Google, phone, second factor
        const page = await getAuth().listUsers(1000, token); token = page.pageToken;
        for (const u of page.users) { users += 1; for (const p of u.providerData) providers[p.providerId] = (providers[p.providerId] || 0) + 1; if (u.multiFactor && u.multiFactor.enrolledFactors && u.multiFactor.enrolledFactors.length) mfa += 1; }
      } while (token && users < 50000);
    } catch { providers = { note: 'login list not available here' }; users = null; mfa = null; }
    const by = async (col, field) => { const out = {}; const s = await db.collection(col).select(field).limit(20000).get(); for (const d of s.docs) { const k = String(d.get(field) || 'none'); out[k] = (out[k] || 0) + 1; } return out; };
    const members = {}; const ms2 = await db.collectionGroup('members').select('role', 'active').limit(20000).get();
    for (const d of ms2.docs) { if (!d.ref.parent.parent || d.ref.parent.parent.parent.id !== 'schools') continue; const k = String(d.get('role') || 'none') + (d.get('active') === true ? '' : ' (inactive)'); members[k] = (members[k] || 0) + 1; }
    return {
      atMs: Date.now(), users, providers, usersWithSecondFactor: mfa,
      institutionsByType: await by('institutions', 'type'), institutionsByStatus: await by('institutions', 'status'),
      membershipsByRole: await by('memberships', 'role'), membershipsByStatus: await by('memberships', 'status'),
      schoolMembersByRole: members, familyAccess: await count(db.collectionGroup('familyAccess')),
      identityMembershipsByScope: await by('identityMemberships', 'scope'), teacherProfiles: await count(db.collection('teacherProfiles')),
      examProfiles: await count(db.collection('examProfiles')), originsByOrigin: await by('accountOrigins', 'origin'), originsBySource: await by('accountOrigins', 'source'),
      platformAdmins: await count(db.collection('platformAdmins')), quarantined: await count(db.collection('originQuarantine')),
    };
  }

  // Every UID that registered something: owners of their own first institution, and Exam Hub profiles.
  async function plan() {
    const uids = new Set();
    const owners = await db.collection('memberships').where('role', '==', 'owner').limit(20000).get();
    for (const d of owners.docs) { const x = d.data(); if (x.uid && x.tenantId === baseTenantId(x.uid)) uids.add(x.uid); }
    const exams = await db.collection('examProfiles').select('activatedFrom').limit(20000).get();
    for (const d of exams.docs) uids.add(d.id);
    const rows = [];
    for (const uid of uids) {
      const [o, inst, exam] = await Promise.all([db.doc('accountOrigins/' + uid).get(), db.doc('institutions/' + baseTenantId(uid)).get(), db.doc('examProfiles/' + uid).get()]);
      const d = decideOrigin({ stored: o.exists ? o.data().origin : null, inst: inst.exists ? { id: inst.id, type: inst.data().type, createdAtMs: ms(inst.data().createdAt) } : null, exam: exam.exists ? exam.data() : null });
      rows.push({ uid, ...d });
    }
    const summary = { total: rows.length, keep: 0, write: 0, quarantine: 0, skip: 0, byOrigin: {} };
    for (const r of rows) { summary[r.action] += 1; if (r.action === 'write') summary.byOrigin[r.origin] = (summary.byOrigin[r.origin] || 0) + 1; }
    return { summary, rows };
  }

  async function apply({ by, backupConfirmed, limit, uids }) {
    if (backupConfirmed !== true) return { ok: false, error: 'Take a backup first (Super Admin → Backup), then tick "I have a backup".' };
    const before = await inventory(); const p = await plan(); const runId = newId('OM');
    let rows = p.rows.filter((r) => r.action === 'write' || r.action === 'quarantine');
    if (Array.isArray(uids) && uids.length) rows = rows.filter((r) => uids.includes(r.uid)); // pilot on chosen UIDs
    if (Number.isInteger(limit) && limit > 0) rows = rows.slice(0, limit); // or on the first N
    let written = 0; let quarantined = 0; let skipped = 0; const at = Timestamp.now();
    for (const r of rows) {
      await db.runTransaction(async (tx) => {
        const ref = db.doc('accountOrigins/' + r.uid); const cur = await tx.get(ref);
        if (r.action === 'quarantine') { tx.set(db.doc('originQuarantine/' + r.uid), { uid: r.uid, reason: r.reason, runId, at, resolved: false }, { merge: true }); quarantined += 1; return; }
        if (cur.exists) { skipped += 1; return; } // idempotent: an origin is never overwritten
        tx.create(ref, { uid: r.uid, origin: r.origin, source: 'backfill', evidence: r.evidence, runId, at }); written += 1;
      });
    }
    const record = { runId, by, at, before, planned: p.summary, written, quarantined, skipped, pilot: { limit: limit || null, uids: Array.isArray(uids) ? uids.length : 0 }, rolledBack: false };
    await db.doc('originMigrations/' + runId).set(record);
    return { ok: true, runId, written, quarantined, skipped };
  }

  async function compare(runId) {
    const run = await db.doc('originMigrations/' + runId).get(); if (!run.exists) return { ok: false, error: 'Unknown run.' };
    const now = await inventory(); const before = run.data().before;
    const keys = ['users', 'usersWithSecondFactor', 'institutionsByType', 'institutionsByStatus', 'membershipsByRole', 'membershipsByStatus', 'schoolMembersByRole', 'familyAccess', 'identityMembershipsByScope', 'teacherProfiles', 'examProfiles', 'platformAdmins', 'providers'];
    const changed = keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(now[k]));
    return { ok: true, runId, before, now, accessUnchanged: changed.length === 0, changed };
  }

  async function rollback(runId) {
    const ref = db.doc('originMigrations/' + runId); const run = await ref.get(); if (!run.exists) return { ok: false, error: 'Unknown run.' };
    const s = await db.collection('accountOrigins').where('runId', '==', runId).get(); let removed = 0;
    for (const d of s.docs) { if (d.data().source === 'backfill') { await d.ref.delete(); removed += 1; } }
    const q = await db.collection('originQuarantine').where('runId', '==', runId).get(); for (const d of q.docs) await d.ref.delete();
    await ref.update({ rolledBack: true, rolledBackAt: Timestamp.now(), removed });
    return { ok: true, removed };
  }

  async function quarantine() { const s = await db.collection('originQuarantine').where('resolved', '==', false).limit(200).get(); return { items: s.docs.map((d) => ({ uid: d.id, reason: d.data().reason })) }; }
  // The owner settles a quarantined UID by hand (after checking the history); the origin is written once, like any other.
  async function resolve(uid, origin, by) {
    if (!['tuition', 'coaching', 'exam'].includes(origin)) return { ok: false, error: 'Choose tuition, coaching or exam.' };
    await db.runTransaction(async (tx) => { const ref = db.doc('accountOrigins/' + uid); const cur = await tx.get(ref); if (!cur.exists) tx.create(ref, { uid, origin, source: 'owner-resolved', by, at: Timestamp.now() });
      tx.set(db.doc('originQuarantine/' + uid), { resolved: true, resolvedAs: origin, resolvedBy: by, resolvedAt: Timestamp.now() }, { merge: true }); });
    return { ok: true };
  }
  async function runs() { const s = await db.collection('originMigrations').orderBy('at', 'desc').limit(20).get(); return { items: s.docs.map((d) => { const x = d.data(); return { runId: d.id, atMs: ms(x.at), by: x.by, written: x.written, quarantined: x.quarantined, skipped: x.skipped, rolledBack: !!x.rolledBack }; }) }; }

  return { inventory, plan, apply, compare, rollback, quarantine, resolve, runs };
}

module.exports = { makeOriginMigration, decideOrigin };
