'use strict';
// Account Centre Mark 05, Phase 15 (ACC143-ACC150): the Super Admin's controls for personal AZIZ accounts.
// Every call checks the Super Admin; anything that changes an account also needs his recent two-step sign-in (sensitive).
// Nothing here shows a password, a reset link, a secret key, a refresh token or a passkey. School and money records are never touched.
const UID_RE = /^[A-Za-z0-9]{20,40}$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const AUID_RE = /^(USR|SCH|TCH|COA)[A-Z0-9]{9}$/;
const DEFAULT_KEYS = ['lang', 'timeZone', 'dateFormat', 'clock', 'region', 'theme', 'density', 'motion', 'fontScale'];
const line = (v, n) => String(v ?? '').replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const msOf = (t) => (t && typeof t.toMillis === 'function' ? t.toMillis() : Number(t) || 0);
const timeOf = (s) => (s ? Date.parse(s) || 0 : 0);
// The few things the directory shows about a person (ACC143): no phone numbers, no addresses, no tokens.
function rowOf(u) {
  return { uid: u.uid, email: u.email || '', name: line(u.displayName, 80), disabled: u.disabled === true, verified: !!u.emailVerified,
    createdMs: timeOf(u.metadata && u.metadata.creationTime), lastSignInMs: timeOf(u.metadata && u.metadata.lastSignInTime), updatedMs: timeOf(u.metadata && u.metadata.lastRefreshTime) || timeOf(u.metadata && u.metadata.lastSignInTime),
    methods: (u.providerData || []).map((p) => p.providerId), twoStep: ((u.multiFactor && u.multiFactor.enrolledFactors) || []).length > 0 };
}
const maskEmail = (e) => { const [a, b] = String(e || '').split('@'); return a && b ? a.slice(0, 2) + '***@' + b : ''; };

function makeAccountAdmin(deps) {
  const { db, Timestamp, HttpsError, getAuth, requirePlatformAdmin, workspacesOf, impactOf, revokeAll, record, accessAudit, sendEmail, bucket, nowMs = () => Date.now() } = deps;
  const bad = (m) => new HttpsError('invalid-argument', m);
  const no = (m) => new HttpsError('failed-precondition', m);
  const one = async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null; };
  const audit = (who, action, target, detail) => db.runTransaction(async (tx) => { accessAudit(tx, who.uid, who.email, action, '', '', { target, ...(detail || {}) }); });
  const uidOf = (d) => { const u = String((d || {}).uid || ''); if (!UID_RE.test(u)) throw bad('Unknown account.'); return u; };
  async function guardTarget(who, uid) {
    if (uid === who.uid) throw no('You cannot do this to your own account here.');
    if (await one('platformAdmins/' + uid)) throw no('This is a Super Admin account. Change Super Admins in Security and access first.');
  }

  // ACC143: search by email, account number or AZIZ ID, or page through everyone (newest first within the page).
  async function search(request) {
    await requirePlatformAdmin(request); const d = request.data || {}; const q = line(d.q, 120); const auth = getAuth();
    if (q) {
      let u = null;
      try {
        if (EMAIL_RE.test(q)) u = await auth.getUserByEmail(q.toLowerCase());
        else if (UID_RE.test(q)) u = await auth.getUser(q);
        else if (AUID_RE.test(q.toUpperCase())) { const s = await db.collection('auidOwners').where('auid', '==', q.toUpperCase()).limit(1).get(); if (!s.empty) u = await auth.getUser(s.docs[0].data().uid); }
        else throw bad('Search by the full email address, the account number or an AZIZ ID (USR..., SCH..., TCH...).');
      } catch (e) { if (e && e.code === 'invalid-argument') throw e; u = null; }
      return { items: u ? [rowOf(u)] : [], next: '' };
    }
    const page = await auth.listUsers(50, d.next ? String(d.next).slice(0, 200) : undefined);
    return { items: page.users.map(rowOf).sort((a, z) => z.createdMs - a.createdMs), next: page.pageToken || '' };
  }
  // ACC144-ACC147: one person, with the facts needed to decide (places, devices, security events, recovery state, open requests).
  async function detail(request) {
    await requirePlatformAdmin(request); const uid = uidOf(request.data); const u = await getAuth().getUser(uid).catch(() => null); if (!u) throw new HttpsError('not-found', 'Unknown account.');
    const [ws, devs, ev, rec, reqs, admin] = await Promise.all([workspacesOf(uid), db.collection('authDevices').where('uid', '==', uid).limit(50).get().catch(() => ({ docs: [] })),
      db.collection('authEvents').where('uid', '==', uid).limit(200).get().catch(() => ({ docs: [] })), one('accountRecovery/' + uid),
      db.collection('platformPrivacyRequests').where('createdByUid', '==', uid).limit(20).get().catch(() => ({ docs: [] })), one('platformAdmins/' + uid)]);
    const events = ev.docs.map((x) => x.data()).sort((a, z) => (Number(z.at) || 0) - (Number(a.at) || 0));
    const dayAgo = nowMs() - 86400000; const failed = events.filter((e) => e.kind === 'login-failed' && Number(e.at) > dayAgo).length;
    const alerts = [];
    if (failed >= 5) alerts.push(failed + ' wrong sign-in attempts in the last 24 hours.');
    if (devs.docs.filter((x) => x.data().revoked !== true && Number(x.data().first) > dayAgo).length >= 3) alerts.push('Three or more new devices in the last 24 hours.');
    return {
      account: rowOf(u), superAdmin: !!admin, impact: impactOf(ws),
      places: ws.map((w) => ({ name: w.name, kind: w.kind, role: w.roleName || w.role || w.relation || '' })),
      devices: devs.docs.map((x) => x.data()).map((x) => ({ label: line(x.label, 60), firstMs: Number(x.first) || 0, lastMs: Number(x.last) || 0, signedOut: x.revoked === true })).sort((a, z) => z.lastMs - a.lastMs),
      events: events.slice(0, 40).map((e) => ({ kind: e.kind, device: line(e.device, 60), network: line(e.ip, 30), atMs: Number(e.at) || 0 })), alerts,
      recovery: { verified: !!(rec && rec.verified), email: rec && rec.verified ? maskEmail(rec.email) : '' },
      requests: reqs.docs.map((x) => ({ id: x.id, kind: x.data().kind, status: x.data().status, createdAtMs: msOf(x.data().createdAt) })),
    };
  }
  // ACC144: switch sign-in off (and back on). Memberships, school records and money stay exactly as they are.
  async function suspend(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const uid = uidOf(request.data); await guardTarget(who, uid); const note = line((request.data || {}).note, 300);
    await getAuth().updateUser(uid, { disabled: true }); try { await revokeAll(uid); } catch { /* sign-in is already off */ }
    try { await record(uid, 'account-suspended', 'admin'); } catch { /* the audit line below is the record */ }
    await audit(who, 'admin-account-suspended', uid, { note }); return { ok: true };
  }
  async function reactivate(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const uid = uidOf(request.data); await guardTarget(who, uid);
    await getAuth().updateUser(uid, { disabled: false }); try { await record(uid, 'account-reactivated', 'admin'); } catch { /* audit below */ }
    await audit(who, 'admin-account-reactivated', uid, { note: line((request.data || {}).note, 300) }); return { ok: true };
  }
  // ACC145: Firebase ends every sign-in of the person at once; it cannot end just one device. Said plainly on the screen.
  async function revoke(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const uid = uidOf(request.data); await guardTarget(who, uid);
    await revokeAll(uid); try { await record(uid, 'signed-out-everywhere', 'admin'); } catch { /* audit below */ }
    await audit(who, 'admin-account-signed-out', uid, {}); return { ok: true };
  }
  // ACC147: help someone who cannot get in. The reset link goes only to the account's own email; the Super Admin never sees it.
  async function sendReset(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const uid = uidOf(request.data); await guardTarget(who, uid);
    const u = await getAuth().getUser(uid); if (!u.email) throw no('This account has no email address.');
    if (!(u.providerData || []).some((p) => p.providerId === 'password')) throw no('This account signs in with Google or a passkey, not a password. Ask them to use that, or remove the authenticator app below if that is what they lost.');
    const link = await getAuth().generatePasswordResetLink(u.email);
    await sendEmail({ to: u.email, subject: 'Reset your AZIZ password', text: 'Hello,\n\nAZIZ support sent you this link to choose a new password:\n\n' + link + '\n\nIf you did not ask for help, ignore this email; your password stays the same.\n\nAZIZ never asks for your password, OTP or PIN.\n\nAZIZ School Management System' });
    await audit(who, 'admin-account-reset-link-sent', uid, {}); return { ok: true, sentTo: maskEmail(u.email) };
  }
  async function removeTwoStep(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const uid = uidOf(d); await guardTarget(who, uid);
    if (d.checked !== true) throw no('Tick the box once you have checked it is really them (for example a reply from their confirmed recovery email).');
    await getAuth().updateUser(uid, { multiFactor: { enrolledFactors: null } }); try { await record(uid, 'mfa-removed', 'admin'); } catch { /* audit below */ }
    await audit(who, 'admin-account-two-step-removed', uid, { how: line(d.how, 200) }); return { ok: true };
  }
  // ACC148: carry out a deletion request that the privacy list has in progress. Only personal account data is removed;
  // school records, invoices, payments and audit lines stay. The request is then closed with what was done.
  async function deletePersonal(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const uid = uidOf(d); await guardTarget(who, uid);
    const rid = String(d.requestId || ''); if (!/^P-[A-Z0-9]{6,24}$/.test(rid)) throw bad('Unknown request.');
    const r = await one('platformPrivacyRequests/' + rid);
    if (!r || r.createdByUid !== uid || r.kind !== 'deletion') throw no('That is not a deletion request from this person.');
    if (r.status !== 'in-progress') throw no('Move the request to In progress in Legal and privacy > Privacy first (after checking it is them).');
    const imp = impactOf(await workspacesOf(uid)); if (imp.blockers.length) throw no(imp.blockers[0]);
    if (d.checked !== true) throw no('Tick the box to confirm the records that must be kept were checked.');
    const paths = ['accountProfiles/', 'userPrefs/', 'notifyPrefs/', 'accountConsents/', 'accountLegal/', 'accountRecovery/', 'accountSecurity/'].map((p) => p + uid);
    const batch = db.batch(); for (const p of paths) batch.delete(db.doc(p));
    for (const col of ['authDevices', 'authPasskeys', 'auidOwners']) { const s = await db.collection(col).where('uid', '==', uid).limit(100).get(); for (const x of s.docs) if (col !== 'auidOwners' || x.data().type === 'person') batch.delete(x.ref); }
    await batch.commit();
    try { if (bucket) await bucket().file('accountPhotos/' + uid).delete(); } catch { /* no photo */ }
    for (const w of (await workspacesOf(uid)).filter((x) => x.kind === 'family' || x.kind === 'school')) { await db.doc('schools/' + w.id + '/pushTokens/' + uid).delete().catch(() => {}); }
    await getAuth().deleteUser(uid);
    const t = nowMs();
    await db.doc('platformPrivacyRequests/' + rid).update({ status: 'completed', events: [...(r.events || []), { status: 'completed', atMs: t, by: who.email, note: 'Personal AZIZ account deleted: sign-in, profile, photo, settings, choices, devices and passkeys. School records, invoices, payments and audit lines were kept as the law needs.' }].slice(-40) });
    await audit(who, 'admin-account-deleted', uid, { requestId: rid }); return { ok: true };
  }
  // ACC149: AZIZ-wide starting values for people who have not chosen their own. A person's own choice always wins.
  async function defaultsGet(request) {
    await requirePlatformAdmin(request); const c = await one('platformConfig/accountDefaults');
    const v = await db.collection('accountDefaultsVersions').orderBy('version', 'desc').limit(10).get().catch(() => ({ docs: [] }));
    return { values: (c && c.values) || {}, version: (c && c.version) || 0, history: v.docs.map((x) => ({ version: x.data().version, atMs: msOf(x.data().at), by: x.data().byEmail || '', values: x.data().values || {} })) };
  }
  async function defaultsSave(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {};
    const c = deps.cleanPrefs ? deps.cleanPrefs(d.values || {}, []) : { ok: true, prefs: {} }; if (!c.ok) throw bad('Check the highlighted values: ' + Object.keys(c.errors).join(', '));
    const values = Object.fromEntries(Object.entries(c.prefs).filter(([k]) => DEFAULT_KEYS.includes(k)));
    const out = await db.runTransaction(async (tx) => {
      const ref = db.doc('platformConfig/accountDefaults'); const s = await tx.get(ref); const version = (s.exists ? Number(s.data().version) || 0 : 0) + 1;
      tx.set(ref, { values, version, at: Timestamp.fromMillis(nowMs()), by: who.uid }); tx.set(db.doc('accountDefaultsVersions/v' + version), { values, version, at: Timestamp.fromMillis(nowMs()), by: who.uid, byEmail: who.email });
      accessAudit(tx, who.uid, who.email, 'admin-account-defaults-saved', '', '', { version, values }); return { version };
    });
    return { ok: true, version: out.version, values };
  }
  // ACC150: the account actions in the append-only audit trail (written only by the server, never by a browser).
  async function auditList(request) {
    await requirePlatformAdmin(request); const d = request.data || {}; const uid = d.uid ? uidOf(d) : '';
    const s = await db.collection('platformAudit').orderBy('at', 'desc').limit(400).get();
    const rows = s.docs.map((x) => ({ id: x.id, ...x.data() })).filter((x) => /^(admin-account-|account-|privacy-|refund-requested-by-owner|school-renewal-|owner-data-export|billing-profile-saved)/.test(String(x.action || '')))
      .map((x) => { let det = {}; try { det = JSON.parse(x.detail || '{}'); } catch { det = {}; } return { id: x.id, atMs: msOf(x.at), actorEmail: x.actorEmail || '', action: x.action, target: det.target || '', schoolId: x.schoolId || '', note: line(det.note || x.reason || '', 200) }; })
      .filter((x) => !uid || x.target === uid);
    return { items: rows.slice(0, 150) };
  }

  const ACTIONS = { search, detail, suspend, reactivate, revoke, sendReset, removeTwoStep, deletePersonal, defaultsGet, defaultsSave, auditList };
  async function handle(request) {
    const a = String((request.data || {}).action || ''); if (!Object.prototype.hasOwnProperty.call(ACTIONS, a)) { await requirePlatformAdmin(request); throw bad('Unknown action.'); } // SA-M04 ACC152: who is calling is checked first
    return ACTIONS[a](request);
  }
  return { handle };
}

module.exports = { makeAccountAdmin, rowOf, maskEmail, DEFAULT_KEYS };
