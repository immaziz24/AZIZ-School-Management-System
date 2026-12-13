// Authentication Phase 04 (WA015-WA019): sign-in history, audit view, second-factor report. Safe to run twice. Run after apply-unified-auth03.mjs.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
var jobs = [];
const read = (f) => { const prev = [...jobs].reverse().find((j) => j.f === f); if (prev) return { f, crlf: prev.crlf, s: prev.out }; if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [, a, b, what] of steps) { if (s.includes(b)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
for (const f of ['functions/authsessions.js', 'functions/authaudit.js', 'public/session-guard.mjs', 'public/auth-activity.mjs', 'functions/passkeys.js']) if (!fs.existsSync(f)) stop(f + ' is missing.');
patch('functions/authsessions.js', [
  ['ps', "await ref.set({ uid, deviceId: id, label: clean(label), first: now, last: now, revoked: false }); return { revoked: false }; }", "await ref.set({ uid, deviceId: id, label: clean(label), first: now, last: now, revoked: false }); return { revoked: false, started: true }; }", 'the new-device ping'],
  ['ps', "      if (now - Number(d.last || 0) > 60000) await ref.update({ last: now, label: clean(label) });\n      return { revoked: false };", "      const gap = now - Number(d.last || 0); if (gap > 60000) await ref.update({ last: now, label: clean(label) });\n      return { revoked: false, started: gap > 1800000 };", 'the repeat ping'],
]);
{ const r = read('functions/index.js'); let s = r.s;
  for (const name of ['onCall', 'HttpsError', 'getAuth', 'logger', 'Timestamp', 'requirePlatformAdmin', 'authSessions02', 'authOpts03', 'guarded03', 'SCHOOL_ID_PATTERN', 'TENANT_ID']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js (run apply-unified-auth03.mjs first).');
  const rep = (a, b, what) => { if (s.includes(b)) return; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in functions/index.js (found ' + n + ').'); s = s.replace(a, () => b); };
  rep("return authSessions02.ping({ auth: request.auth, deviceId: d.deviceId, label: d.label }); });", "const r = await authSessions02.ping({ auth: request.auth, deviceId: d.deviceId, label: d.label }); if (r && r.started === true) await record04(request, 'session-start', ''); return r; });", 'authSessionPing');
  rep("return authSessions02.revoke({ auth: request.auth, deviceId: d.deviceId }); });", "const r = await authSessions02.revoke({ auth: request.auth, deviceId: d.deviceId }); await record04(request, 'device-revoked', ''); return r; });", 'authSessionRevoke');
  rep("async (request) => authSessions02.everywhere({ auth: request.auth }));", "async (request) => { const r = await authSessions02.everywhere({ auth: request.auth }); await record04(request, 'signed-out-everywhere', ''); return r; });", 'authSignOutEverywhere');
  rep("return loginLock01.attempt({ outcome: d.outcome, identifier: d.identifier, scope: d.scope, ip, authEmail: request.auth && request.auth.token && request.auth.token.email });", "const out = await loginLock01.attempt({ outcome: d.outcome, identifier: d.identifier, scope: d.scope, ip, authEmail: request.auth && request.auth.token && request.auth.token.email }); if (d.outcome === 'fail') await record04(request, 'login-failed', String(d.scope || '').slice(0, 12)); return out;", 'authLoginAttempt');
  rep("try { return await fn(); } catch (error) { if (error && error.code !== 'resource-exhausted') { try {", "try { const out = await fn(); await recordLogin04(request, scope, out); return out; } catch (error) { if (error && error.code !== 'resource-exhausted') { if (scope === 'passkey' || scope === 'emailcode') await record04(request, 'login-failed', scope); try {", 'guarded03');
  rep("return passkeys03.registerVerify({ auth: request.auth, challengeId: d.challengeId, response: d.response, label: d.label }); });", "const r = await passkeys03.registerVerify({ auth: request.auth, challengeId: d.challengeId, response: d.response, label: d.label }); await record04(request, 'passkey-added', 'passkey'); return r; });", 'authPasskeyRegisterVerify');
  rep("return passkeys03.remove({ auth: request.auth, id: (request.data || {}).id }); });", "const r = await passkeys03.remove({ auth: request.auth, id: (request.data || {}).id }); await record04(request, 'passkey-removed', 'passkey'); return r; });", 'authPasskeyRemove');
  if (!s.includes('const authAudit04 =')) { s = s.replace(/\n*$/, '\n') + `
// ---- Authentication Phase 04: sign-in history and a permission-scoped audit view. See authaudit.js ----
const emailsFor04 = async (uids) => { const out = {}; const ids = (uids || []).filter(Boolean).slice(0, 100); if (!ids.length) return out; try { const r = await getAuth().getUsers(ids.map((uid) => ({ uid }))); for (const u of r.users) out[u.uid] = u.email || ''; } catch (error) { logger.warn('Could not look up names for the audit view', error); } return out; };
const authAudit04 = require('./authaudit').makeAuthAudit({ db, HttpsError, Timestamp,
  emailsFor: emailsFor04,
  adminReport: async ({ uid }) => {
    if (!(await db.doc('platformAdmins/' + uid).get()).exists) throw new HttpsError('permission-denied', 'Only a platform administrator can see this.');
    const cfg = await db.doc('platformConfig/security').get(); const snap = await db.collection('platformAdmins').limit(50).get(); let admins = [];
    try { const r = await getAuth().getUsers(snap.docs.map((d) => ({ uid: d.id }))); admins = r.users.map((u) => ({ email: u.email || '', factors: ((u.multiFactor && u.multiFactor.enrolledFactors) || []).length })); } catch (error) { logger.warn('Could not read the administrator accounts', error); }
    return { mfaRequired: cfg.exists && cfg.data().requireMfa === true, admins };
  },
  scopeUids: async ({ uid, scope, id }) => {
    const deny = () => new HttpsError('permission-denied', 'Only the owner can see this.'); let uids = [];
    if (scope === 'school') {
      if (typeof id !== 'string' || !SCHOOL_ID_PATTERN.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.');
      const me = await db.doc('schools/' + id + '/members/' + uid).get(); if (!me.exists || me.data().active !== true || me.data().role !== 'owner') throw deny();
      uids = (await db.collection('schools/' + id + '/members').where('active', '==', true).limit(150).get()).docs.map((m) => m.id);
    } else {
      if (typeof id !== 'string' || !TENANT_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown institution.');
      const me = await db.doc('memberships/' + uid + '_' + id).get(); if (!me.exists || me.data().status !== 'active' || me.data().role !== 'owner') throw deny();
      uids = (await db.collection('memberships').where('tenantId', '==', id).limit(150).get()).docs.filter((m) => m.data().status === 'active').map((m) => String(m.data().uid || ''));
    }
    const names = await emailsFor04(uids); return uids.filter(Boolean).map((u) => ({ uid: u, name: names[u] || '' }));
  } });
async function record04(request, kind, method, uidOverride) {
  try { const h = (request.rawRequest && request.rawRequest.headers) || {}; await authAudit04.record({ uid: uidOverride || (request.auth && request.auth.uid) || '', kind, method, ip: String((request.rawRequest && request.rawRequest.ip) || ''), ua: String(h['user-agent'] || '') }); } catch (error) { logger.warn('Could not write a sign-in event', error); }
}
async function recordLogin04(request, scope, out) { // a passkey or email-code sign-in that handed out a token: the token names the account
  try { const kind = scope === 'passkey' ? 'passkey-login' : scope === 'emailcode' ? 'email-code-login' : ''; if (!kind || !out || typeof out.token !== 'string') return; const uid = JSON.parse(Buffer.from(out.token.split('.')[1], 'base64url').toString('utf8')).uid; if (uid) await record04(request, kind, scope, String(uid)); } catch { /* the history is best effort */ }
}
exports.authHistoryMine = onCall(authOpts03, async (request) => authAudit04.mine({ auth: request.auth }));
exports.authAuditReport = onCall(authOpts03, async (request) => { const d = request.data || {}; if (d.scope === 'platform') await requirePlatformAdmin(request); return authAudit04.report({ auth: request.auth, scope: d.scope, schoolId: d.schoolId, tenantId: d.tenantId, days: d.days }); });
`; }
  jobs.push({ ...r, out: s }); }
patch('public/session-guard.mjs', [['sg', "m.openPasskeys(app, auth); }); })];", "m.openPasskeys(app, auth); }); }), go('Sign-in activity', () => { import('./auth-activity.mjs?v=aa-1').then(async (m) => { const { app } = await loadAuth(); m.openActivity(app, { isAdmin: path === '/admin', tenantId: sigNow(), isOwner: true }); }); })];", 'the account details list']]);
patch('.htaccess', [['hd', "AddType text/javascript .mjs\n", "# Authentication Phase 04 (WA016): browser security headers. Plain Header lines inside IfModule, so a server without the module just skips them.\n<IfModule mod_headers.c>\nHeader always set X-Content-Type-Options \"nosniff\"\nHeader always set X-Frame-Options \"SAMEORIGIN\"\nHeader always set Referrer-Policy \"strict-origin-when-cross-origin\"\nHeader always set Strict-Transport-Security \"max-age=15552000\"\n</IfModule>\nAddType text/javascript .mjs\n", 'the first line of .htaccess']]);
let c = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); const o = h.s; const s = o.replace(/session-guard\.mjs\?v=sg-5/g, () => { c++; return 'session-guard.mjs?v=sg-6'; }); if (s !== o) jobs.push({ ...h, out: s }); }
if (!c && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('session-guard.mjs?v=sg-6'))) stop('could not find a page that loads session-guard.mjs?v=sg-5.');
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (!h.s.includes('auth-activity\\.mjs')) { const k = 'reauth\\.mjs'; if (!h.s.includes(k)) stop('could not find the file whitelist in ' + f + '.'); jobs.push({ ...h, out: h.s.replace(k, k + '|auth-activity\\.mjs') }); } }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
