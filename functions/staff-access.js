'use strict';
// Access Control PDF 05, SA-M04 (Phases SA-07 and SA-08, ACC146-ACC155): AZIZ's own staff in the Super Admin panel.
// The founder is platformAdmins/{uid} (written only from the Firebase console; no API, rule or screen can add, change or remove one).
// Staff are platformStaff/{uid}: they join only by accepting an invitation (staffInvites, now with an expiry), and have ONE role preset.
// A role preset is a fixed list of operations (OPS). The old four permission boxes (support, finance, audit, ops) still work for the screens that
// read them, and each box also implies its role's operations, so nobody loses or gains anything by this change.
// Individual grants (platformStaffGrants, server-only) add one operation for one person, optionally for one institution, always with an end date.
// Founder-only operations can never be granted to anyone, not even in an emergency.
const DAY = 86400000; const HOUR = 3600000;
const UID = /^[A-Za-z0-9_-]{2,128}$/; const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,100}\.[a-z]{2,}$/; const INST = /^(ins-[0-9a-f]{20}|[a-z][a-z0-9-]{2,29})$/;

// ---- ACC147 / ACC148: the operations, by area. sensitive = only with an end date of at most 7 days; founderOnly = never granted ----------------
const OPS = {
  'tenants.view': { area: 'Schools and centres', label: 'See schools and coaching centres (counts, plan, status)' },
  'tenants.export': { area: 'Schools and centres', label: 'Export the school list', sensitive: true },
  'billing.view': { area: 'AZIZ billing', label: 'See AZIZ invoices and payments' },
  'billing.invoices.manage': { area: 'AZIZ billing', label: 'Manage AZIZ invoices (never a school\'s fees or salaries)', sensitive: true },
  'support.tickets': { area: 'Support', label: 'Work on support tickets' },
  'support.access.use': { area: 'Support', label: 'Open a school with a support pass the founder gave' },
  'sales.leads': { area: 'Sales', label: 'See enquiries and leads' },
  'policy.view': { area: 'Plans and features', label: 'See the feature catalogue and plan policy' },
  'policy.draft': { area: 'Plans and features', label: 'Prepare plan policy drafts' },
  'exceptions.view': { area: 'Plans and features', label: 'See exceptions' },
  'exceptions.request': { area: 'Plans and features', label: 'Ask for an exception' },
  'exceptions.revoke': { area: 'Plans and features', label: 'Revoke an exception' },
  'states.view': { area: 'Plans and features', label: 'See feature states' },
  'states.halt': { area: 'Plans and features', label: 'Stop a rollout' },
  'audit.view': { area: 'Security and audit', label: 'Read the audit log' },
  'audit.export': { area: 'Security and audit', label: 'Export the audit log', sensitive: true },
  'infra.view': { area: 'System', label: 'See system health, backups and incidents' },
  'infra.backups': { area: 'System', label: 'Run backups and restore checks', sensitive: true },
  'policy.publish': { area: 'Founder only', label: 'Publish plan policy', founderOnly: true },
  'exceptions.approve': { area: 'Founder only', label: 'Approve exceptions', founderOnly: true },
  'states.publish': { area: 'Founder only', label: 'Change feature states and emergency blocks', founderOnly: true },
  'support.access.grant': { area: 'Founder only', label: 'Give support passes', founderOnly: true },
  'staff.manage': { area: 'Founder only', label: 'Invite, change, suspend or remove staff; give grants', founderOnly: true },
  'payments.keys': { area: 'Founder only', label: 'Payment keys and payment setup', founderOnly: true },
  'founder.transfer': { area: 'Founder only', label: 'Founder account and recovery', founderOnly: true },
};
// ---- ACC147: the eight presets. The four old roles keep their keys (support, finance, auditor, operations); three are new; the founder is not a staff role.
const ROLES = {
  founder: { label: 'Founder', note: 'Everything. Not a staff role: set only in the Firebase console.', ops: Object.keys(OPS), legacy: null },
  finance: { label: 'Finance Admin', ops: ['tenants.view', 'billing.view', 'billing.invoices.manage'], legacy: 'finance' },
  support: { label: 'Support Admin', ops: ['tenants.view', 'support.tickets', 'support.access.use', 'exceptions.view'], legacy: 'support' },
  operations: { label: 'Technical Admin', ops: ['tenants.view', 'infra.view', 'infra.backups', 'policy.view', 'policy.draft', 'exceptions.view', 'exceptions.request', 'exceptions.revoke', 'states.view', 'states.halt'], legacy: 'ops' },
  sales: { label: 'Sales Manager', ops: ['tenants.view', 'sales.leads', 'billing.view'], legacy: null },
  product: { label: 'Product Manager', ops: ['tenants.view', 'policy.view', 'policy.draft', 'exceptions.view', 'exceptions.request', 'states.view'], legacy: null },
  auditor: { label: 'Security Auditor', ops: ['tenants.view', 'audit.view', 'audit.export', 'policy.view', 'exceptions.view', 'states.view', 'infra.view'], legacy: 'audit' },
  readonly: { label: 'Read-only Admin', ops: ['tenants.view', 'billing.view', 'policy.view', 'exceptions.view', 'states.view', 'audit.view'], legacy: null },
};
const STAFF_ROLES = Object.keys(ROLES).filter((r) => r !== 'founder');
const LEGACY_ROLE = { support: 'support', finance: 'finance', audit: 'auditor', ops: 'operations' }; // an old box implies that role's operations
const legacyPerms = (role) => { const out = { support: false, finance: false, audit: false, ops: false }; const k = ROLES[role] && ROLES[role].legacy; if (k) out[k] = true; return out; };

const grantState = (g, nowMs) => (!g ? 'none' : Number(g.revokedMs) > 0 ? 'revoked' : Number(g.endMs) <= nowMs ? 'expired' : Number(g.startMs) > nowMs ? 'scheduled' : 'active');
// Everything a person may do right now: their role, the old boxes, and active grants. A founder may do everything. Founder-only operations
// never come from a role or a grant, so even a bad record cannot hand them out.
function effectiveOps({ admin, role, perms, grants, nowMs }) {
  if (admin) return { ops: Object.keys(OPS), scoped: {} };
  const set = new Set(ROLES[role] && role !== 'founder' ? ROLES[role].ops : []);
  for (const [k, r] of Object.entries(LEGACY_ROLE)) if (perms && perms[k] === true) for (const o of ROLES[r].ops) set.add(o);
  const scoped = {};
  for (const g of grants || []) { if (grantState(g, nowMs) !== 'active' || !OPS[g.op] || OPS[g.op].founderOnly) continue; if (g.institutionId) (scoped[g.op] = scoped[g.op] || []).push(g.institutionId); else set.add(g.op); }
  for (const o of [...set]) if (!OPS[o] || OPS[o].founderOnly) set.delete(o);
  return { ops: [...set].sort(), scoped };
}
const can = (who, op, institutionId) => !!who && (who.admin === true || (Array.isArray(who.ops) && who.ops.includes(op)) || (!!institutionId && !!who.scoped && (who.scoped[op] || []).includes(institutionId)));

// ---- ACC148 / ACC149: one individual grant, checked before it is saved ---------------------------------------------------------------------
function validateGrant(x, { granterUid, target, nowMs, emergency }) {
  const errors = []; const bad = (reason, detail) => errors.push({ reason, detail });
  if (!target || target.status !== 'active') bad('not-active', 'Grants are only for active staff.');
  if (target && target.uid === granterUid) bad('self-grant', 'Nobody can give themselves access.');
  if (typeof x.op !== 'string' || /[*?]/.test(x.op)) { bad('wildcard', 'One operation at a time; no wildcards.'); return errors; }
  const o = OPS[x.op]; if (!o) { bad('unknown-op', 'Not an operation in the catalogue.'); return errors; }
  if (o.founderOnly) bad('founder-only', 'Founder-only operations are never given to staff.');
  if (x.institutionId && !INST.test(x.institutionId)) bad('bad-institution', 'Use a verified school or coaching ID.');
  const days = Number(x.days); const hours = Number(x.hours);
  if (emergency) { if (!Number.isInteger(hours) || hours < 1 || hours > 4) bad('emergency-too-long', 'Emergency access lasts 1 to 4 hours.'); }
  else if (!Number.isInteger(days) || days < 1 || days > (o.sensitive ? 7 : 90)) bad('too-long', o.sensitive ? 'A sensitive operation is given for at most 7 days.' : 'A grant lasts 1 to 90 days.');
  if (target && ROLES[target.role] && ROLES[target.role].ops.includes(x.op) && !x.institutionId) bad('already-in-role', 'Their role already includes it.');
  void nowMs; return errors;
}
// ---- ACC146: suspend, revoke, restore -------------------------------------------------------------------------------------------------------
function statusPlan(current, wanted) {
  const ok = ['active', 'suspended', 'revoked'];
  if (!ok.includes(wanted)) return { ok: false, error: 'Choose suspend, revoke or restore.' };
  if (!ok.includes(current)) return { ok: false, error: 'This staff record has an unknown status.' };
  if (current === wanted) return { ok: true, change: false, signOut: false };
  return { ok: true, change: true, signOut: wanted !== 'active' };
}
// An invitation lasts until its end date; an old one without a date lasts 14 days from when it was sent (ACC146).
const inviteOpen = (i, nowMs) => !!i && i.status === 'invited' && (i.expiresAt ? i.expiresAt.toMillis() > nowMs : i.at && i.at.toMillis ? i.at.toMillis() + 14 * DAY > nowMs : false);
// ---- ACC151 / ACC153 / ACC154: masking. Emails keep the first letter and the domain; known secret-looking keys are never written or shown --------
const maskEmail = (e) => { const s = String(e || ''); const i = s.indexOf('@'); return i > 0 ? s[0] + '***' + s.slice(i) : s ? s[0] + '***' : ''; };
const SECRET_KEY = /(pass(word)?|secret|token|api[_-]?key|private|otp|pin|mpin|cvv|card|bank|ifsc|refresh)/i;
function scrub(v, depth = 0) {
  if (depth > 4) return '…';
  if (Array.isArray(v)) return v.slice(0, 50).map((x) => scrub(x, depth + 1));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).slice(0, 60).map(([k, x]) => [k, SECRET_KEY.test(k) ? '[removed]' : scrub(x, depth + 1)]));
  return typeof v === 'string' ? v.slice(0, 300) : v;
}

function makeStaffAccess({ db, HttpsError, Timestamp, FieldValue, getAuth, requireRecentSignIn, requireSensitive, logger }) {
  const fail = (code, m) => new HttpsError(code, m);
  const newId = (p) => p + '-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 8).toUpperCase();
  // ACC151: one audit entry, written in the SAME transaction as the change. Who (and in which role), what, on what, before and after, outcome,
  // and one correlation ID that ties the entry to the change it made. Secret-looking fields are removed, and emails are not copied into detail.
  function audit(tx, who, action, { target = '', before = null, after = null, reason = '', correlationId, outcome = 'ok' } = {}) {
    const id = newId('A'); tx.set(db.doc('platformAudit/' + id), { actor: who.uid, actorEmail: who.email, actorRole: who.admin ? 'founder' : who.role || 'staff', action, schoolId: /^[a-z][a-z0-9-]{2,29}$/.test(target) && !target.startsWith('ins-') ? target : '',
      tenantId: target.startsWith('ins-') ? target : '', target, reason: String(reason || '').slice(0, 300), detail: JSON.stringify(scrub({ before, after })).slice(0, 1500), correlationId: correlationId || id, outcome, source: 'super-admin', at: Timestamp.now() });
    return id;
  }
  const alert = (tx, kind, text) => tx.set(db.doc('platformAlerts/' + new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10) + '_' + kind + '_platform'), { kind, schoolId: 'platform', detail: String(text).slice(0, 300), open: true, count: FieldValue.increment(1), at: Timestamp.now() }, { merge: true });
  async function signOut(uid) { try { await getAuth().revokeRefreshTokens(uid); return true; } catch (e) { logger && logger.error('Could not sign the person out everywhere', e); return false; } }
  const founderOnly = (who, request) => { if (!who.admin) throw fail('permission-denied', 'Only the founder can do this.'); requireRecentSignIn(request); return requireSensitive(request, who); };
  async function staffOf(uid) { if (!UID.test(String(uid || ''))) throw fail('invalid-argument', 'Unknown staff member.'); const s = await db.doc('platformStaff/' + uid).get(); if (!s.exists) throw fail('not-found', 'Unknown staff member.'); return { uid, ...s.data() }; }
  const staffRow = (m, grants, nowMs) => { const e = effectiveOps({ admin: false, role: m.role, perms: m.perms, grants, nowMs });
    return { uid: m.uid, email: m.email, role: m.role, roleLabel: ROLES[m.role] ? ROLES[m.role].label : m.role, status: m.status, perms: m.perms || {}, ops: e.ops, scoped: e.scoped, joinedMs: m.joinedAt && m.joinedAt.toMillis ? m.joinedAt.toMillis() : 0,
      grants: grants.map((g) => ({ id: g.id, op: g.op, label: OPS[g.op] ? OPS[g.op].label : g.op, institutionId: g.institutionId || '', startMs: g.startMs, endMs: g.endMs, emergency: g.emergency === true, state: grantState(g, nowMs), note: g.note || '' })) }; };

  return {
    async handle(request, who) { // who: rpWho's answer (founder or active staff, with role, ops and scoped)
      const d = request.data || {}; const a = String(d.action || 'catalogue'); const nowMs = Date.now();
      if (JSON.stringify(d).length > 20000) throw fail('invalid-argument', 'That is too large.');
      const you = { founder: who.admin === true, role: who.admin ? 'founder' : who.role, ops: who.ops };
      if (a === 'catalogue') return { roles: Object.fromEntries(Object.entries(ROLES).map(([k, r]) => [k, { label: r.label, note: r.note || '', ops: r.ops }])), ops: OPS, you };
      if (a === 'list') { // the founder sees everyone; a staff member sees only their own record
        const staffSnap = who.admin ? await db.collection('platformStaff').limit(200).get() : null;
        const people = who.admin ? staffSnap.docs.map((x) => ({ uid: x.id, ...x.data() })) : [{ uid: who.uid, ...(await db.doc('platformStaff/' + who.uid).get()).data() }];
        const gq = who.admin ? await db.collection('platformStaffGrants').limit(500).get() : await db.collection('platformStaffGrants').where('staffUid', '==', who.uid).limit(100).get();
        const grants = gq.docs.map((x) => ({ id: x.id, ...x.data() }));
        const invites = who.admin ? (await db.collection('staffInvites').limit(100).get()).docs.map((x) => { const i = x.data(); return { email: x.id, role: i.role, roleLabel: ROLES[i.role] ? ROLES[i.role].label : i.role, status: i.status === 'invited' && !inviteOpen(i, nowMs) ? 'expired' : i.status,
          expiresMs: i.expiresAt ? i.expiresAt.toMillis() : i.at && i.at.toMillis ? i.at.toMillis() + 14 * DAY : 0 }; }).filter((i) => i.status !== 'accepted') : [];
        return { people: people.map((m) => staffRow(m, grants.filter((g) => g.staffUid === m.uid), nowMs)), invites, you };
      }
      if (a === 'invite') { // ACC146: only the founder, a role preset, an end date (1 to 14 days)
        await founderOnly(who, request);
        const email = String(d.email || '').trim().toLowerCase(); if (!EMAIL.test(email)) throw fail('invalid-argument', 'Enter a valid email address.');
        if (!STAFF_ROLES.includes(d.role)) throw fail('invalid-argument', 'Choose a role.');
        const days = d.days === undefined ? 7 : Number(d.days); if (!Number.isInteger(days) || days < 1 || days > 14) throw fail('invalid-argument', 'An invitation lasts 1 to 14 days.');
        const active = await db.collection('platformStaff').where('email', '==', email).where('status', '==', 'active').limit(1).get(); if (!active.empty) throw fail('already-exists', 'That person is already on the staff.');
        const ref = db.doc('staffInvites/' + email); const expiresAt = Timestamp.fromMillis(nowMs + days * DAY);
        await db.runTransaction(async (tx) => { const cur = await tx.get(ref); const auditId = audit(tx, who, 'staff-invite', { target: '', before: cur.exists ? { role: cur.data().role, status: cur.data().status } : null, after: { role: d.role, days } });
          tx.set(ref, { email, role: d.role, perms: legacyPerms(d.role), status: 'invited', by: who.uid, at: Timestamp.now(), expiresAt, auditId }); });
        return { ok: true, email, expiresMs: expiresAt.toMillis(), you };
      }
      if (a === 'invite-cancel') {
        await founderOnly(who, request); const ref = db.doc('staffInvites/' + String(d.email || '').toLowerCase());
        await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists || s.data().status !== 'invited') throw fail('failed-precondition', 'No open invitation for that address.');
          const auditId = audit(tx, who, 'staff-invite-cancel', { after: { email: ref.id } }); tx.update(ref, { status: 'cancelled', by: who.uid, at: Timestamp.now(), auditId }); });
        return { ok: true, you };
      }
      if (a === 'set-role') { // ACC147: one preset; the old boxes follow the role
        await founderOnly(who, request); const m = await staffOf(d.staffUid); if (!STAFF_ROLES.includes(d.role)) throw fail('invalid-argument', 'Choose a role.');
        if (m.role === d.role) return { ok: true, unchanged: true, you };
        await db.runTransaction(async (tx) => { const auditId = audit(tx, who, 'staff-role-change', { target: '', before: { staff: m.uid, role: m.role }, after: { staff: m.uid, role: d.role } });
          tx.update(db.doc('platformStaff/' + m.uid), { role: d.role, perms: legacyPerms(d.role), changedAt: Timestamp.now(), auditId }); alert(tx, 'staff-privilege-change', 'A staff member\'s role changed to ' + ROLES[d.role].label + '.'); });
        return { ok: true, you };
      }
      if (a === 'set-status') { // ACC146: suspend, revoke or restore, with sign-out everywhere
        await founderOnly(who, request); const m = await staffOf(d.staffUid); const plan = statusPlan(m.status, String(d.status || ''));
        if (!plan.ok) throw fail('invalid-argument', plan.error); if (!plan.change) return { ok: true, unchanged: true, you };
        await db.runTransaction(async (tx) => { const auditId = audit(tx, who, 'staff-' + (d.status === 'active' ? 'restore' : d.status === 'suspended' ? 'suspend' : 'revoke'), { before: { staff: m.uid, status: m.status }, after: { staff: m.uid, status: d.status }, reason: d.reason });
          tx.update(db.doc('platformStaff/' + m.uid), { status: d.status, revokedAt: d.status === 'active' ? FieldValue.delete() : Timestamp.now(), changedAt: Timestamp.now(), auditId }); });
        return { ok: true, signedOut: plan.signOut ? await signOut(m.uid) : false, you };
      }
      if (a === 'grant' || a === 'break-glass') { // ACC148 / ACC149
        await founderOnly(who, request); const m = await staffOf(d.staffUid); const emergency = a === 'break-glass';
        const x = { op: d.op, institutionId: d.institutionId ? String(d.institutionId) : '', days: d.days, hours: d.hours };
        const errors = validateGrant(x, { granterUid: who.uid, target: m, nowMs, emergency }); if (errors.length) return { ok: false, errors, you };
        if (x.institutionId) { const ok = x.institutionId.startsWith('ins-') ? (await db.doc('institutions/' + x.institutionId).get()).exists : (await db.doc('schools/' + x.institutionId).get()).exists; if (!ok) return { ok: false, errors: [{ reason: 'unknown-institution', detail: 'No school or coaching centre has that ID.' }], you }; }
        const id = newId('SGR'); const endMs = nowMs + (emergency ? Number(x.hours) * HOUR : Number(x.days) * DAY);
        await db.runTransaction(async (tx) => { const auditId = audit(tx, who, emergency ? 'staff-emergency-grant' : 'staff-grant', { target: x.institutionId, after: { staff: m.uid, op: x.op, institutionId: x.institutionId, endMs }, reason: d.note, correlationId: id });
          tx.create(db.doc('platformStaffGrants/' + id), { staffUid: m.uid, op: x.op, institutionId: x.institutionId, startMs: nowMs, endMs, emergency, note: String(d.note || '').slice(0, 200), grantedBy: who.uid, auditId, at: Timestamp.now() });
          alert(tx, emergency ? 'staff-emergency-grant' : 'staff-privilege-change', (emergency ? 'Emergency access: ' : 'Grant: ') + OPS[x.op].label + ' until ' + new Date(endMs).toISOString().slice(0, 16).replace('T', ' ') + ' UTC.'); });
        return { ok: true, id, endMs, you };
      }
      if (a === 'grant-revoke') {
        await founderOnly(who, request); const ref = db.doc('platformStaffGrants/' + String(d.id || '').slice(0, 60));
        await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists) throw fail('not-found', 'Unknown grant.'); if (grantState(s.data(), nowMs) === 'revoked' || grantState(s.data(), nowMs) === 'expired') throw fail('failed-precondition', 'That grant has already ended.');
          audit(tx, who, 'staff-grant-revoke', { before: { staff: s.data().staffUid, op: s.data().op }, correlationId: ref.id }); tx.update(ref, { revokedMs: nowMs, revokedBy: who.uid }); });
        return { ok: true, you };
      }
      if (a === 'audit') { // ACC153: filtered, newest first, masked unless founder. Reading the log needs audit.view; the log itself is read only.
        if (!can(who, 'audit.view')) throw fail('permission-denied', 'You need the audit permission to read the log.');
        const lim = Math.min(Math.max(Number(d.limit) || 100, 1), 300); let q = db.collection('platformAudit').orderBy('at', 'desc');
        if (d.fromDate && /^\d{4}-\d{2}-\d{2}$/.test(d.fromDate)) q = q.where('at', '>=', Timestamp.fromMillis(Date.parse(d.fromDate + 'T00:00:00+05:30')));
        if (d.toDate && /^\d{4}-\d{2}-\d{2}$/.test(d.toDate)) q = q.where('at', '<', Timestamp.fromMillis(Date.parse(d.toDate + 'T00:00:00+05:30') + DAY));
        const snap = await q.limit(1000).get(); const act = String(d.actionPrefix || ''); const tgt = String(d.target || ''); const actor = String(d.actor || '');
        // ACC151: an entry written by an older screen or function gets its role, correlation ID and outcome filled in here: the role from who the
        // actor is (founder or their staff role), the correlation ID is the entry's own ID, and the outcome is ok (an entry is only written with its change).
        const roleOf = new Map(); const fill = async (uid) => { if (!uid || roleOf.has(uid)) return; const [a, st] = await Promise.all([db.doc('platformAdmins/' + uid).get(), db.doc('platformStaff/' + uid).get()]);
          roleOf.set(uid, a.exists ? 'founder' : st.exists ? String(st.data().role || 'staff') : 'other'); };
        for (const x of snap.docs.slice(0, 1000)) { const r = x.data().actorRole; if (!r || r === 'platform') await fill(x.data().actor); }
        const rows = snap.docs.map((x) => { const v = { id: x.id, ...x.data() }; if (!v.actorRole || v.actorRole === 'platform') v.actorRole = roleOf.get(v.actor) || 'other'; if (!v.correlationId) v.correlationId = x.id; if (!v.outcome) v.outcome = 'ok'; return v; }).filter((x) => (!act || String(x.action || '').startsWith(act)) && (!tgt || [x.schoolId, x.tenantId, x.target].includes(tgt)) && (!actor || x.actor === actor || x.actorEmail === actor))
          .slice(0, lim).map((x) => ({ id: x.id, atMs: x.at && x.at.toMillis ? x.at.toMillis() : 0, action: x.action, actor: who.admin ? x.actorEmail || x.actor : maskEmail(x.actorEmail) || 'staff', actorRole: x.actorRole || '', target: x.target || x.schoolId || x.tenantId || '',
            reason: x.reason || '', outcome: x.outcome || 'ok', correlationId: x.correlationId || '', source: x.source || 'browser', detail: who.admin ? String(x.detail || '').slice(0, 1500) : String(x.detail || '').replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/g, (e) => maskEmail(e)).slice(0, 1500) }));
        const exportOk = can(who, 'audit.export');
        if (d.export === true) { if (!exportOk) throw fail('permission-denied', 'You may read the log but not export it.');
          await db.runTransaction(async (tx) => { audit(tx, who, 'audit-export', { after: { rows: rows.length, actionPrefix: act, target: tgt } }); }); // exporting is itself logged
          const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
          return { csv: ['when,action,actor,role,target,outcome,correlation,reason'].concat(rows.map((x) => [new Date(x.atMs).toISOString(), x.action, x.actor, x.actorRole, x.target, x.outcome, x.correlationId, x.reason].map(esc).join(','))).join('\n'), rows: rows.length, you }; }
        return { items: rows, exportOk, you };
      }
      throw fail('invalid-argument', 'Unknown action.');
    },
  };
}

module.exports = { OPS, ROLES, STAFF_ROLES, effectiveOps, can, validateGrant, statusPlan, grantState, inviteOpen, legacyPerms, maskEmail, scrub, makeStaffAccess };
