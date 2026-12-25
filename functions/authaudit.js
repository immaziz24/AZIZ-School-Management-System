'use strict';
// Authentication Phase 04 (WA017): sign-in history and a permission-scoped audit view. Records are written and read by Cloud Functions only (no browser rules).
// An event holds: who (uid, or nothing for a failed try), what (kind, method), a masked network address, a short device label and the time. Never a password, code, token or full address.
// Who sees what: every account sees its own events; a school or institution owner sees only the people in that school or institution; the platform administrator sees all.
const KINDS = ['session-start', 'passkey-login', 'email-code-login', 'login-failed', 'passkey-added', 'passkey-removed', 'device-revoked', 'signed-out-everywhere',
  // Account Centre Mark 02 (ACC043, ACC044): security changes seen in the sign-in system, recovery email, self-recovery and new-device notices.
  'password-changed', 'mfa-added', 'mfa-removed', 'provider-linked', 'provider-unlinked', 'recovery-email-set', 'recovery-email-removed', 'account-recovery', 'new-device-alert',
  // Mark 04 (ACC102, ACC105, ACC106): the person's own export, deletion request and deactivation.
  'data-export', 'deletion-requested', 'account-deactivated',
  // Mark 05 (ACC144): the Super Admin switched sign-in off or on.
  'account-suspended', 'account-reactivated'];
// Two retention classes, each configurable (platformConfig/authOptions: routineDays, securityDays). Routine sign-ins are kept 90 days by default;
// security events (wrong tries, passkey changes, devices signed out) are kept 365 days by default, because an investigation needs them longer.
const ROUTINE_KINDS = ['session-start', 'passkey-login', 'email-code-login'];
const DEFAULT_DAYS = { routineDays: 90, securityDays: 365 };
const LIMITS = { routineDays: [7, 365], securityDays: [30, 1825] };
const clampDays = (v) => { const out = {}; for (const k of Object.keys(DEFAULT_DAYS)) { const n = Math.round(Number(v && v[k])); out[k] = Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, LIMITS[k][0]), LIMITS[k][1]) : DEFAULT_DAYS[k]; } if (out.securityDays < out.routineDays) out.securityDays = out.routineDays; return out; };
const KEEP_MS = DEFAULT_DAYS.routineDays * 86400000;
const maskIp = (ip) => { const s = String(ip || '').replace(/^::ffff:/, ''); if (/^\d{1,3}(\.\d{1,3}){3}$/.test(s)) return s.split('.').slice(0, 2).join('.') + '.x.x'; if (s.includes(':')) return s.split(':').slice(0, 3).join(':') + ':x'; return ''; };
function deviceLabel(ua) {
  const s = String(ua || ''); const br = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'Browser';
  const os = /Android/.test(s) ? 'Android' : /iPhone|iPad/.test(s) ? 'iOS' : /Windows/.test(s) ? 'Windows' : /Mac OS X/.test(s) ? 'Mac' : /Linux/.test(s) ? 'Linux' : '';
  return br + (os ? ' on ' + os : '');
}
function makeAuthAudit({ db, HttpsError, Timestamp, scopeUids, adminReport, emailsFor }) {
  const uidOf = (auth) => { if (!auth || !auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.'); return String(auth.uid); };
  const shape = (d) => ({ kind: d.kind, method: d.method || '', ip: d.ip || '', device: d.device || '', at: Number(d.at) || 0, uid: d.uid || '' });
  const byTime = (a, b) => b.at - a.at;
  return {
    KINDS, maskIp, deviceLabel, clampDays, DEFAULT_DAYS,
    async purge({ now = Date.now(), limit = 400 } = {}) { // deletes events whose own expiry has passed; called once a day
      const r = await db.collection('authEvents').where('expireAt', '<=', Timestamp.fromMillis(now)).limit(limit).get(); if (r.empty) return { deleted: 0 };
      const batch = db.batch(); for (const d of r.docs) batch.delete(d.ref); await batch.commit(); return { deleted: r.docs.length };
    },
    async record({ uid, kind, method, ip, ua, now = Date.now(), retention }) {
      if (!KINDS.includes(kind)) return false;
      const doc = { kind, method: String(method || '').slice(0, 20), ip: maskIp(ip), device: deviceLabel(ua), at: now };
      const days = clampDays(retention); doc.class = ROUTINE_KINDS.includes(kind) ? 'routine' : 'security';
      if (uid) doc.uid = String(uid); if (Timestamp && Timestamp.fromMillis) doc.expireAt = Timestamp.fromMillis(now + (doc.class === 'routine' ? days.routineDays : days.securityDays) * 86400000);
      await db.collection('authEvents').add(doc); return true;
    },
    async mine({ auth }) {
      const uid = uidOf(auth); const r = await db.collection('authEvents').where('uid', '==', uid).get();
      return { events: r.docs.map((x) => shape(x.data())).sort(byTime).slice(0, 25) };
    },
    async report({ auth, scope, schoolId, tenantId, days = 7, now = Date.now() }) {
      const me = uidOf(auth); const from = now - Math.min(Math.max(Number(days) || 7, 1), 30) * 86400000;
      if (scope === 'platform') {
        const extra = await adminReport({ uid: me }); // throws unless the caller is a platform administrator
        const r = await db.collection('authEvents').where('at', '>=', from).get(); const all = r.docs.map((x) => shape(x.data())).sort(byTime);
        const counts = {}; for (const e of all) counts[e.kind] = (counts[e.kind] || 0) + 1;
        const events = all.slice(0, 80); const names = await emailsFor([...new Set(events.map((e) => e.uid).filter(Boolean))]);
        return { scope, days, counts, events: events.map((e) => ({ ...e, who: names[e.uid] || '' })), ...extra };
      }
      if (scope !== 'school' && scope !== 'institution') throw new HttpsError('invalid-argument', 'Not allowed.');
      const people = await scopeUids({ uid: me, scope, id: scope === 'school' ? schoolId : tenantId }); // throws unless the caller owns that school or institution
      const uids = people.map((p) => p.uid); const nameOf = {}; for (const p of people) nameOf[p.uid] = p.name || '';
      const out = []; for (let i = 0; i < uids.length && i < 150; i += 30) { const r = await db.collection('authEvents').where('uid', 'in', uids.slice(i, i + 30)).get(); for (const x of r.docs) { const e = shape(x.data()); if (e.at >= from) out.push({ ...e, who: nameOf[e.uid] || '' }); } }
      out.sort(byTime); const counts = {}; for (const e of out) counts[e.kind] = (counts[e.kind] || 0) + 1;
      return { scope, days, counts, people: uids.length, events: out.slice(0, 80) };
    },
  };
}
module.exports = { makeAuthAudit, maskIp, deviceLabel, clampDays, DEFAULT_DAYS, ROUTINE_KINDS, KINDS, KEEP_MS };
