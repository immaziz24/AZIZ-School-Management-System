'use strict';
// AZIZ Account Centre, Mark 02 (ACC033-ACC067): security, devices and sessions, workspaces and roles. Reuses what exists:
// Firebase Authentication for passwords, Google and the authenticator app; authPasskeys (passkeys.js); authDevices (authsessions.js);
// authEvents (authaudit.js, sign-in history); identityMemberships, teacherInvites and school members. Nothing here reads or stores a
// password, code secret or token. A change the browser reports (password changed, second factor added) is recorded only after the
// server sees it in the sign-in system itself.
// Records (Functions only): accountRecovery/{uid} (hashed recovery-email code), accountSecurity/{uid} (last seen security snapshot,
// alert throttle), accountEvents (workspace leave / decline lines).
const crypto = require('crypto');
const MS = require('./membership');

const CODE_MINUTES = 10; const MAX_WRONG = 5; const ALERT_GAP_MS = 6 * 3600000;
const hashCode = (uid, email, code) => crypto.createHash('sha256').update(uid + '|' + email + '|' + code).digest('hex');
const normEmail = (v) => String(v || '').trim().toLowerCase();
const goodEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120;

// ACC045: a plain checklist from real settings, never an invented score.
function securityChecklist(s) {
  return [
    { key: 'email', label: 'Email address verified', done: !!s.emailVerified },
    { key: 'mfa', label: 'Authenticator app (two-step sign-in)', done: s.mfa > 0 },
    { key: 'passkey', label: 'A passkey on a device you own', done: s.passkeys > 0 },
    { key: 'recovery', label: 'Recovery email confirmed', done: !!s.recoveryVerified },
    { key: 'devices', label: 'No devices you do not recognise', done: s.unknownDevices === 0, note: 'Review the device list below' },
  ];
}
// ACC065: may this person leave this workspace? The last owner of a school cannot; students, parents and centre owners ask instead.
function leaveRule(w, otherOwners) {
  if (!w) return { ok: false, reason: 'You are not part of that workspace.' };
  if (w.kind === 'admin') return { ok: false, reason: 'Super Admin access is removed by another administrator, not here.' };
  if (w.kind === 'family') return { ok: false, reason: 'Student and parent logins are managed by the school. Ask the school office.' };
  if (w.kind === 'tuition' || w.kind === 'coaching') return w.role === 'owner' ? { ok: false, reason: 'You own this ' + w.kind + ' account. It cannot be left; it stays yours with all its records.' } : { ok: true, via: 'centre' };
  if (w.kind === 'school' && w.role === 'owner' && otherOwners < 1) return { ok: false, reason: 'You are the only owner of this school. Add another owner first, or ask AZIZ support.' };
  return { ok: true, via: w.via === 'aziz-id' ? 'identity' : 'member' };
}

function makeAccountSecurity({ db, getAuth, HttpsError, Timestamp, sendEmail, record, gate, workspacesOf, requireRecentSignIn, revokeAll, clock = () => Date.now() }) {
  const bad = (m) => new HttpsError('invalid-argument', m);
  const need = (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  const limit = async (uid, bucket) => { if (!gate) return; let r; try { r = await gate.takeRate('user:' + uid, bucket || 'account-centre'); } catch { r = { ok: true }; } if (!r.ok) throw new HttpsError('resource-exhausted', 'Too many tries. Wait a few minutes and try again.'); };
  const one = (path) => db.doc(path).get().then((d) => (d.exists ? d.data() : null)).catch(() => null);
  const rows = (q) => q.get().then((s) => s.docs.map((d) => ({ id: d.id, ...d.data() }))).catch(() => []);
  const note = (uid, kind, extra) => db.collection('accountEvents').add({ uid, kind, ...(extra || {}), at: Timestamp.now() }).catch(() => null);
  const snapOf = (user) => ({ providers: (user.providerData || []).map((p) => p.providerId).sort(), mfa: ((user.multiFactor && user.multiFactor.enrolledFactors) || []).length, validAfter: Date.parse(user.tokensValidAfterTime || '') || 0 });

  // Security overview (ACC033-ACC047, ACC048-ACC055). Also notices changes made in the sign-in system since last time (ACC044).
  async function overview(request) {
    const uid = need(request); const user = await getAuth().getUser(uid);
    const [keys, devices, events, rec, sec, acct] = await Promise.all([rows(db.collection('authPasskeys').where('uid', '==', uid)), rows(db.collection('authDevices').where('uid', '==', uid)),
      rows(db.collection('authEvents').where('uid', '==', uid)), one('accountRecovery/' + uid), one('accountSecurity/' + uid), rows(db.collection('accountEvents').where('uid', '==', uid))]);
    const now = snapOf(user); const before = sec && sec.snap;
    if (before) {
      const changes = [];
      for (const p of now.providers) if (!before.providers.includes(p)) changes.push(['provider-linked', p]);
      for (const p of before.providers) if (!now.providers.includes(p)) changes.push(['provider-unlinked', p]);
      if (now.mfa > before.mfa) changes.push(['mfa-added', 'totp']); if (now.mfa < before.mfa) changes.push(['mfa-removed', 'totp']);
      for (const [k, m] of changes) await record(uid, k, m);
    }
    if (!before || JSON.stringify(before) !== JSON.stringify(now)) await db.doc('accountSecurity/' + uid).set({ snap: now, updatedAt: Timestamp.now() }, { merge: true });
    const live = devices.filter((d) => !d.revoked);
    const factors = ((user.multiFactor && user.multiFactor.enrolledFactors) || []).map((f) => ({ uid: f.uid, factorId: f.factorId, name: f.displayName || 'Authenticator app', enrolledAt: Date.parse(f.enrollmentTime || '') || 0 }));
    const recoveryEmail = rec && rec.verified ? rec.email : ''; const pendingRecovery = rec && !rec.verified && rec.exp > clock() ? rec.email : '';
    const status = { emailVerified: !!user.emailVerified, mfa: factors.length, passkeys: keys.length, recoveryVerified: !!recoveryEmail, unknownDevices: 0 };
    const history = events.sort((a, b) => (b.at || 0) - (a.at || 0));
    return {
      email: user.email || '', providers: now.providers, factors, passkeys: keys.map((k) => ({ id: k.id, label: k.label || 'Passkey', createdAt: k.createdAt || k.created || 0, lastUsed: k.lastUsed || 0 })),
      recoveryEmail, pendingRecovery, checklist: securityChecklist(status),
      signIns: history.filter((e) => ['session-start', 'passkey-login', 'email-code-login', 'login-failed'].includes(e.kind)).slice(0, 25).map((e) => ({ kind: e.kind, method: e.method || '', device: e.device || '', ip: e.ip || '', at: e.at || 0 })),
      activity: history.filter((e) => !['session-start', 'passkey-login', 'email-code-login'].includes(e.kind)).slice(0, 40).map((e) => ({ kind: e.kind, method: e.method || '', device: e.device || '', at: e.at || 0 }))
        .concat(acct.filter((e) => /^(workspace|invite|profile|photo|recovery)/.test(e.kind || '')).map((e) => ({ kind: e.kind, method: e.name || '', device: '', at: e.at && e.at.toMillis ? e.at.toMillis() : 0 }))).sort((a, b) => b.at - a.at).slice(0, 50),
      devices: devices.map((d) => ({ deviceId: d.deviceId, label: d.label || 'Unknown browser', first: d.first || 0, last: d.last || 0, revoked: !!d.revoked })).sort((a, b) => b.last - a.last).slice(0, 30),
      liveDevices: live.length, sessionPolicy: 'none', recoveryCodes: 'unsupported', trustedDevices: 'unsupported',
    };
  }

  // ACC044: the browser says it just changed something; the server records it only when the sign-in system shows that change.
  async function confirmChange(request) {
    const uid = need(request); const kind = String((request.data || {}).kind || ''); const user = await getAuth().getUser(uid); const s = snapOf(user);
    const sec = (await one('accountSecurity/' + uid)) || {}; const before = sec.snap || { providers: [], mfa: 0, validAfter: 0 };
    let ok = false;
    if (kind === 'password-changed') ok = s.validAfter > before.validAfter && clock() - s.validAfter < 10 * 60000; // Firebase moves this time when the password changes
    else if (kind === 'mfa-added') ok = s.mfa > before.mfa; else if (kind === 'mfa-removed') ok = s.mfa < before.mfa;
    else if (kind === 'provider-linked') ok = s.providers.some((p) => !before.providers.includes(p)); else if (kind === 'provider-unlinked') ok = before.providers.some((p) => !s.providers.includes(p));
    else throw bad('Unknown change.');
    if (ok) { await record(uid, kind, kind.startsWith('provider') ? 'google' : kind.startsWith('mfa') ? 'totp' : 'password'); await db.doc('accountSecurity/' + uid).set({ snap: s, updatedAt: Timestamp.now() }, { merge: true }); }
    return { recorded: ok };
  }

  // ACC040: a recovery email, confirmed with a 6-digit code sent to it. It is never a way to sign in or to skip the second step.
  async function recoverySend(request) {
    const uid = need(request); requireRecentSignIn(request); await limit(uid, 'account-centre');
    const email = normEmail((request.data || {}).email); if (!goodEmail(email)) throw bad('Type the full recovery email address.');
    const user = await getAuth().getUser(uid); if (normEmail(user.email) === email) throw bad('Choose a different address from your sign-in email.');
    const cur = (await one('accountRecovery/' + uid)) || {}; const now = clock();
    if (cur.lastSent && now - cur.lastSent < 60000) throw new HttpsError('resource-exhausted', 'Wait a minute before asking for another code.');
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const sent = await sendEmail({ to: email, subject: code + ' is your AZIZ recovery email code', text: 'Someone (we hope you) asked to use this address as the recovery email for an AZIZ account.\n\nYour code is ' + code + '. It works for ' + CODE_MINUTES + ' minutes.\n\nIf this was not you, ignore this email.' });
    if (!sent || sent.ok !== true) throw new HttpsError('unavailable', 'The email could not be sent just now. Try again later.');
    await db.doc('accountRecovery/' + uid).set({ ...(cur.verified ? { verifiedEmail: cur.email } : {}), email, verified: false, hash: hashCode(uid, email, code), exp: now + CODE_MINUTES * 60000, wrong: 0, lastSent: now }, { merge: true });
    return { sent: true, email };
  }
  async function recoveryVerify(request) {
    const uid = need(request); await limit(uid, 'account-centre'); const code = String((request.data || {}).code || '').trim();
    if (!/^\d{6}$/.test(code)) throw bad('Type the 6-digit code from the email.');
    const ref = db.doc('accountRecovery/' + uid);
    const out = await db.runTransaction(async (tx) => {
      const s = await tx.get(ref); const r = s.exists ? s.data() : null; const now = clock();
      if (!r || r.verified || !r.hash) return { error: 'Ask for a new code first.' };
      if (r.exp <= now) return { error: 'That code has expired. Ask for a new one.' };
      if ((r.wrong || 0) >= MAX_WRONG) return { error: 'Too many wrong codes. Ask for a new one.' };
      if (hashCode(uid, r.email, code) !== r.hash) { tx.update(ref, { wrong: (r.wrong || 0) + 1 }); return { error: 'That code is not right.' }; }
      tx.set(ref, { email: r.email, verified: true, verifiedAt: now }); return { ok: true, email: r.email };
    });
    if (out.error) throw bad(out.error);
    await record(uid, 'recovery-email-set', 'email'); return { verified: true, email: out.email };
  }
  async function recoveryRemove(request) { const uid = need(request); requireRecentSignIn(request); await db.doc('accountRecovery/' + uid).delete(); await record(uid, 'recovery-email-removed', 'email'); return { removed: true }; }

  // ACC047: "I think someone else used my account": sign out every device, record it, and list the places to review.
  async function recover(request) {
    const uid = need(request); requireRecentSignIn(request);
    const r = await revokeAll(uid); await record(uid, 'account-recovery', 'self');
    const ws = await workspacesOf(uid); return { ok: true, devices: r.devices || 0, review: ws.map((w) => ({ name: w.name, roleName: w.roleName || w.role || w.kind })) };
  }

  // ACC043: a new device signing in to an account that already had another device gets an email, at most once in 6 hours.
  async function newDeviceAlert(uid, label) {
    try {
      const devs = await rows(db.collection('authDevices').where('uid', '==', uid)); if (devs.length < 2) return false;
      const ref = db.doc('accountSecurity/' + uid); const s = (await one('accountSecurity/' + uid)) || {}; const now = clock();
      if (s.lastAlert && now - s.lastAlert < ALERT_GAP_MS) return false;
      await ref.set({ lastAlert: now }, { merge: true }); await record(uid, 'new-device-alert', String(label || '').slice(0, 20));
      const user = await getAuth().getUser(uid); if (!user.email || user.email.endsWith('.login.aziz.school')) return true;
      await sendEmail({ to: user.email, subject: 'New sign-in to your AZIZ account', text: 'Your AZIZ account was just used on a device it has not seen before (' + (label || 'unknown browser') + ').\n\nIf this was you, there is nothing to do.\nIf not, open My account > Security on AZIZ, change your password and press "Sign out everywhere".\n\nThis is a notice, not proof of misuse: a new browser or cleared cookies also count as a new device.' }).catch(() => null);
      return true;
    } catch { return false; }
  }

  // ---- Workspaces (ACC056-ACC067) ----
  async function workspaceView(request) {
    const uid = need(request); const notices = await rows(db.collection('userNotices/' + uid + '/items').orderBy('at', 'desc').limit(10)).catch(() => []); /* Mark 03 ATS081 */ const user = await getAuth().getUser(uid); const email = normEmail(user.email);
    const [ws, idm, tInv, sInv, evs] = await Promise.all([workspacesOf(uid), rows(db.collection('identityMemberships').where('uid', '==', uid).limit(50)), rows(db.collection('teacherInvites').where('teacherUid', '==', uid).limit(50)),
      email ? rows(db.collection('invites').where('email', '==', email).limit(30)) : Promise.resolve([]), rows(db.collection('accountEvents').where('uid', '==', uid))]);
    const names = new Map(); for (const i of sInv) if (!names.has(i.schoolId)) { const s = await one('schools/' + i.schoolId); names.set(i.schoolId, (s && s.name) || i.schoolId); }
    const now = clock();
    const pending = [
      ...tInv.filter((i) => i.status === 'pending').map((i) => ({ kind: 'teacher', id: i.id, place: i.scopeName || i.scopeId, role: i.role, expiresAtMs: i.expiresAtMs || 0, expired: (i.expiresAtMs || 0) <= now })),
      ...sInv.filter((i) => i.status === 'pending' && !ws.some((w) => w.key === 'school:' + i.schoolId)).map((i) => ({ kind: 'school', id: i.id, place: names.get(i.schoolId), schoolId: i.schoolId, role: i.role, url: '/app?school=' + encodeURIComponent(i.schoolId) + '#m=invite-accept' })),
    ];
    const roleSets = new Map(idm.map((m) => ['school:' + m.scopeId, [m.role].concat(m.roles || []).filter((x, i, a) => x && a.indexOf(x) === i)]));
    const history = [
      ...idm.map((m) => ({ at: m.startedAtMs || m.acceptedAtMs || m.createdAtMs || 0, what: 'Joined ' + (m.scopeName || m.scopeId) + ' as ' + (m.role || 'teacher') + (m.status && m.status !== 'active' ? ' · now ' + m.status : '') })),
      ...tInv.filter((i) => i.status !== 'pending').map((i) => ({ at: i.decidedAtMs || i.createdAtMs || 0, what: 'Invitation from ' + (i.scopeName || i.scopeId) + ': ' + i.status })),
      ...evs.filter((e) => /^(workspace|invite)/.test(e.kind || '')).map((e) => ({ at: e.at && e.at.toMillis ? e.at.toMillis() : 0, what: (e.kind === 'workspace-left' ? 'Left ' : 'Declined the invitation from ') + (e.name || e.key || '') })),
    ].sort((a, b) => b.at - a.at).slice(0, 40);
    // Batch 21l: a teaching place (joined with an AZIZ ID invitation) is left by resigning, so the place answers it. Its open resignation is shown on it.
    const seps = await rows(db.collection('teacherSeparations').where('uid', '==', uid).limit(50));
    const live = idm.filter((m) => MS.holdsPlace(m, now));
    const teachOf = (w) => { if (w.role === 'owner' || w.kind === 'family' || w.kind === 'admin') return null; const m = live.find((x) => (x.scope === 'school' ? 'school:' : 'coaching:') + x.scopeId === w.key); if (!m) return null;
      const p = seps.find((x) => x.scopeId === m.scopeId && x.status === 'requested'); return { scopeId: m.scopeId, state: MS.stateOf(m, now), noticeEndsMs: m.noticeEndsMs || 0, pending: p ? { id: p.id, lastDay: p.lastDay || '' } : null }; };
    const usage = { schoolTeaching: 0, coaching: 0 }; for (const m of live) { const c = MS.category(m); if (c && c in usage) usage[c] += 1; }
    let limits = { schoolTeaching: MS.DEFAULT_LIMITS.schoolTeaching, coaching: MS.DEFAULT_LIMITS.coaching };
    try { const e = await MS.makeLimits({ db, clock }).effective(uid); limits = { schoolTeaching: e.limits.schoolTeaching, coaching: e.limits.coaching }; } catch { /* defaults */ }
    const tp = await one('teacherProfiles/' + uid);
    return { timetableNotices: notices.filter((n) => n.kind === 'timetable').map((n) => ({ place: n.place || '', version: n.version, effectiveFrom: n.effectiveFrom || '', atMs: n.at || 0 })),
      timetableDays: notices.filter((n) => n.kind === 'timetable-day').map((n) => ({ id: n.id, place: n.place || '', date: n.date, lines: (n.lines || []).slice(-10), atMs: n.at || 0, ackAt: n.ackAt || 0 })), /* Mark 04 digest */ shareBusyFree: !!(tp && tp.shareBusyFree === true), hasTeacherProfile: !!tp, workspaces: ws.map((w) => { const teach = teachOf(w); return { key: w.key, kind: w.kind, name: w.name, roleName: w.roleName || w.role, roles: roleSets.get(w.key) || [w.roleName || w.role], url: w.url, canLeave: !teach && leaveRule(w, 1).ok, teach }; }), pending, history, places: { usage, limits } };
  }
  async function leave(request) {
    const uid = need(request); requireRecentSignIn(request); await limit(uid, 'account-centre');
    const key = String((request.data || {}).key || ''); if (!/^(school|tuition|coaching|family|admin):?[A-Za-z0-9_-]{0,60}$/.test(key)) throw bad('Unknown workspace.');
    if ((request.data || {}).confirmed !== true) throw bad('Tick the box to confirm.');
    const ws = await workspacesOf(uid); const w = ws.find((x) => x.key === key); // the workspace must be one the server finds for this login: a typed id is never trusted
    let others = 0;
    if (w && w.kind === 'school' && w.role === 'owner') { const m = await rows(db.collection('schools/' + w.id + '/members').where('role', '==', 'owner').where('active', '==', true)); others = m.filter((x) => x.id !== uid).length; }
    const member = w && w.kind === 'school' ? await one('schools/' + w.id + '/members/' + uid) : null;
    const rule = leaveRule(w ? { ...w, via: member && member.via } : null, others); if (!rule.ok) throw new HttpsError('failed-precondition', rule.reason);
    const at = clock();
    if (rule.via === 'identity') await db.doc('identityMemberships/' + uid + '_' + w.id).set({ status: 'ended', active: false, endedAtMs: at, endedBy: 'self' }, { merge: true }); // the existing sync then switches the school login off
    else if (rule.via === 'member') await db.doc('schools/' + w.id + '/members/' + uid).set({ active: false }, { merge: true }); // records, marks and payments stay with the school
    else throw new HttpsError('failed-precondition', 'Ask the owner of this centre to end your place.');
    await note(uid, 'workspace-left', { key, name: w.name }); return { left: true };
  }
  async function declineSchoolInvite(request) {
    const uid = need(request); await limit(uid, 'account-centre'); const id = String((request.data || {}).inviteId || ''); if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw bad('Unknown invitation.');
    const user = await getAuth().getUser(uid); const ref = db.doc('invites/' + id);
    const out = await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists || normEmail(s.data().email) !== normEmail(user.email)) return { error: 'That invitation is not for your email.' };
      if (s.data().status !== 'pending') return { already: s.data().status }; tx.update(ref, { status: 'revoked' }); return { ok: true, schoolId: s.data().schoolId }; });
    if (out.error) throw new HttpsError('permission-denied', out.error);
    if (out.ok) await note(uid, 'invite-declined', { key: 'school:' + out.schoolId, name: out.schoolId });
    return { declined: true };
  }

  async function handle(request) {
    const a = (request.data || {}).action;
    // Academic Scheduling ATS067: the teacher chooses whether their places may see the times they teach elsewhere (times only, never where or what).
    async function busyShare(request) { const uid = need(request); const on = (request.data || {}).on === true; const p = db.doc('teacherProfiles/' + uid); const s0 = await p.get(); if (!s0.exists) throw bad('You do not have a teacher profile yet.');
      await p.set({ shareBusyFree: on, shareBusyFreeAt: clock() }, { merge: true }); await note(uid, on ? 'busy-share-on' : 'busy-share-off', {}); return { on }; }
    // Mark 04 ATS115: "I have seen this" on a timetable notice. It records that the person saw it, nothing more.
    async function noticeAck(request) { const uid = need(request); const id = String((request.data || {}).id || ''); if (!/^day-[a-f0-9]{16}-\d{4}-\d{2}-\d{2}$/.test(id)) throw bad('Unknown notice.');
      const ref = db.doc('userNotices/' + uid + '/items/' + id); const s0 = await ref.get(); if (!s0.exists) throw bad('Unknown notice.'); const at = Date.now(); await ref.update({ ackAt: at, read: true });
      const log = String(s0.data().log || ''); if (/^(schools|institutions)\/[A-Za-z0-9_-]+\/schedNoticeLog\/[A-Za-z0-9_-]+$/.test(log)) { const l = await db.doc(log).get(); if (l.exists && l.data().uid === uid) await l.ref.update({ ackAt: at }); } return { ok: true, ackAt: at }; }
    const map = { security: overview, noticeAck, confirmChange, recoverySend, recoveryVerify, recoveryRemove, recover, workspaces: workspaceView, leave, declineSchoolInvite, busyShare };
    if (!map[a]) throw bad('Unknown action.');
    return map[a](request);
  }
  return { handle, newDeviceAlert };
}

module.exports = { makeAccountSecurity, securityChecklist, leaveRule, hashCode };
