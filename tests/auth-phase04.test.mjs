// Authentication Phase 04 (WA015-WA019): sign-in history and audit scope, plus negative security tests (XSS, CSRF, session fixation, brute force, wrong-account access, SMS off).
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeAuthAudit, maskIp, deviceLabel, clampDays, DEFAULT_DAYS } = require('../functions/authaudit.js'); const { failStep, waitLeft, PER_ADDRESS, PER_ACCOUNT } = require('../functions/loginlock.js');
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
function fakeDb() { const rows = []; const kept = () => rows; return { rows, collection: () => ({ add: async (d) => { rows.push(d); }, where(f, op, v) { const t = { f, op, v }; return { get: async () => ({ docs: rows.filter((r) => (t.op === '==' ? r[t.f] === t.v : t.op === '>=' ? r[t.f] >= t.v : t.op === 'in' ? t.v.includes(r[t.f]) : false)).map((d) => ({ data: () => d })) }) }; } }) }; }
const mk = (db, extra = {}) => makeAuthAudit({ db, HttpsError, Timestamp: { fromMillis: (n) => ({ ms: n }) }, adminReport: async ({ uid }) => { if (uid !== 'admin') throw new HttpsError('permission-denied', 'Only a platform administrator can see this.'); return { mfaRequired: false, admins: [{ email: 'a@x.com', factors: 0 }] }; }, emailsFor: async (u) => Object.fromEntries(u.map((x) => [x, x + '@x.com'])),
  scopeUids: async ({ uid, scope, id }) => { if (!(scope === 'school' && id === 'S1' && uid === 'own1')) throw new HttpsError('permission-denied', 'Only the owner can see this.'); return [{ uid: 'own1', name: 'o' }, { uid: 't1', name: 't' }]; }, ...extra });
const ev = async (a, rec) => { for (const r of rec) await a.record(r); };
test('WA017 events hold no secret, mask the address and expire after 90 days', async () => {
  const db = fakeDb(); const a = mk(db); await a.record({ uid: 'u1', kind: 'session-start', method: 'password', ip: '203.0.113.77', ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120 Safari/537', now: 1000 });
  const r = db.rows[0]; assert.equal(r.ip, '203.0.x.x'); assert.equal(r.device, 'Chrome on Windows'); assert.ok(r.expireAt.ms > 1000 + 89 * 86400000);
  assert.deepEqual(Object.keys(r).sort(), ['at', 'class', 'device', 'expireAt', 'ip', 'kind', 'method', 'uid']); assert.equal(await a.record({ uid: 'u1', kind: 'drop-table' }), false); assert.equal(db.rows.length, 1);
  assert.equal(maskIp('::ffff:10.20.30.40'), '10.20.x.x'); assert.equal(maskIp('2001:db8:1:2::1'), '2001:db8:1:x'); assert.equal(maskIp('garbage'), ''); assert.equal(deviceLabel('curl/8'), 'Browser');
});
test('WA017 a person sees only their own events and must be signed in', async () => {
  const db = fakeDb(); const a = mk(db); await ev(a, [{ uid: 'u1', kind: 'session-start', now: 5 }, { uid: 'u2', kind: 'session-start', now: 6 }, { kind: 'login-failed', now: 7 }]);
  assert.deepEqual((await a.mine({ auth: { uid: 'u1' } })).events.map((e) => e.uid), ['u1']); await assert.rejects(() => a.mine({ auth: null }), /Sign in/);
});
test('WA017 platform view: administrators only; shows failures, names and the second-factor report', async () => {
  const db = fakeDb(); const a = mk(db); const now = 10 * 86400000; await ev(a, [{ uid: 'u1', kind: 'session-start', now: now - 1000 }, { kind: 'login-failed', now: now - 500 }, { uid: 'u1', kind: 'session-start', now: now - 20 * 86400000 }]);
  await assert.rejects(() => a.report({ auth: { uid: 'u1' }, scope: 'platform', now }), /platform administrator/);
  const r = await a.report({ auth: { uid: 'admin' }, scope: 'platform', now, days: 7 }); assert.equal(r.counts['login-failed'], 1); assert.equal(r.events.length, 2); assert.equal(r.events.find((e) => e.uid === 'u1').who, 'u1@x.com'); assert.equal(r.admins[0].factors, 0);
});
test('WA017 owner view: only that school; other owners, staff and other schools are refused', async () => {
  const db = fakeDb(); const a = mk(db); const now = 5000; await ev(a, [{ uid: 't1', kind: 'session-start', now: 4000 }, { uid: 'zz', kind: 'session-start', now: 4000 }]);
  const r = await a.report({ auth: { uid: 'own1' }, scope: 'school', schoolId: 'S1', now }); assert.deepEqual(r.events.map((e) => e.uid), ['t1']); assert.equal(r.people, 2);
  await assert.rejects(() => a.report({ auth: { uid: 'own2' }, scope: 'school', schoolId: 'S1', now }), /owner/); await assert.rejects(() => a.report({ auth: { uid: 'own1' }, scope: 'school', schoolId: 'S2', now }), /owner/);
  await assert.rejects(() => a.report({ auth: { uid: 'own1' }, scope: 'everything', now }), /Not allowed/); await assert.rejects(() => a.report({ auth: null, scope: 'school', now }), /Sign in/);
});
// ---- WA016 negative security tests (code scans; the live behaviour is in docs/auth-security-tests.md) ----
const src = (f) => fs.readFileSync(f, 'utf8'); const AUTH_UI = ['sign-in.mjs', 'session-policy.mjs', 'session-guard.mjs', 'google-signin.mjs', 'reauth.mjs', 'passwordless-ui.mjs', 'webauthn-browser.mjs', 'login-lock-server.mjs', 'auth-activity.mjs'].map((f) => 'public/' + f);
test('WA016 XSS: no sign-in or session code writes HTML, runs text as code, or reads secrets from the address bar', () => {
  for (const f of AUTH_UI) { const s = src(f); assert.doesNotMatch(s, /\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\(|\beval\(|new Function\(|dangerouslySet/, f + ' writes HTML or runs text'); assert.doesNotMatch(s, /location\.(search|hash)[^;\n]{0,80}(token|session|password|code)/i, f + ' reads a secret from the address'); }
});
test('WA016 CSRF: every auth function is a signed callable (Firebase token header, no cookie login) and the only cookie is a harmless marker', () => {
  const idx = src('functions/index.js'); const names = [...idx.matchAll(/exports\.(auth[A-Za-z]+)\s*=\s*(\w+)\(/g)]; assert.ok(names.length >= 15); for (const [, n, kind] of names) assert.equal(kind, n === 'authEventsCleanup' ? 'onSchedule' : 'onCall', n + ' must be onCall (the clean-up is a timer, not a web address)');
  const sp = src('public/session-policy.mjs'); const cookies = [...sp.matchAll(/document\.cookie\s*=\s*'([^']*)'/g)].map((m) => m[1]); assert.ok(cookies.length >= 2); for (const c of cookies) assert.match(c, /^aziz_live=/); assert.match(cookies[0], /SameSite=Lax/); assert.doesNotMatch(sp, /document\.cookie\s*=\s*[^;]*(token|idToken|refresh)/i);
});
test('WA016 session fixation: the device id is random, made in the browser, never taken from the address, and wiped at sign-out', () => {
  const sp = src('public/session-policy.mjs'); assert.match(sp, /crypto\.getRandomValues|crypto\.randomUUID/); assert.doesNotMatch(sp, /location\.(search|hash)/); assert.match(sp, /signedOutReason|K\.reason/); assert.match(sp, /\.del\(|removeItem/);
  const sess = src('functions/authsessions.js'); assert.match(sess, /ID = \/\^\[a-z0-9\]\{16,40\}\$\//); assert.match(sess, /revokeTokens\(uid\)/);
});
test('WA016 brute force: wrong tries lock the account and the address, with growing waits; counters reset after quiet time', () => {
  let s = null; for (let i = 1; i <= 4; i++) { s = failStep(s, 1000 + i, PER_ADDRESS); assert.equal(waitLeft(s, 1000 + i), 0); } s = failStep(s, 2000, PER_ADDRESS); assert.ok(waitLeft(s, 2000) >= 29); s = failStep(s, 2001, PER_ADDRESS); assert.ok(waitLeft(s, 2001) >= 59);
  let a = null; for (let i = 1; i <= 14; i++) a = failStep(a, 1000 + i, PER_ACCOUNT); assert.equal(waitLeft(a, 1100), 0); a = failStep(a, 1200, PER_ACCOUNT); assert.ok(waitLeft(a, 1200) >= 299);
  const later = failStep(s, 2001 + PER_ADDRESS.decay + 10, PER_ADDRESS); assert.equal(later.n, 1);
  const idx = src('functions/index.js'); assert.match(idx, /async function guarded03[\s\S]{0,400}outcome: 'check'/); assert.match(src('functions/emailcode.js'), /5/);
});
test('WA016 server authorization: audit, sessions, passkeys and re-auth never trust the browser for who or which account', () => {
  const idx = src('functions/index.js'); assert.match(idx, /exports\.authAuditReport[^\n]*requirePlatformAdmin/); assert.match(idx, /exports\.authHistoryMine[^\n]*request\.auth/);
  for (const f of ['functions/authaudit.js', 'functions/authsessions.js', 'functions/passkeys.js']) assert.match(src(f), /unauthenticated/);
  assert.match(src('functions/authsessions.js'), /snap\.data\(\)\.uid !== uid/);
  const rules = src('firestore.rules'); for (const c of ['authEvents', 'authDevices', 'authChallenges', 'authPasskeys', 'emailSignIn', 'loginAttempts']) assert.doesNotMatch(rules, new RegExp('match /' + c + '/'), c + ' must have no browser rules (Cloud Functions only)');
});
test('WA019 SMS one-time passwords and DLT stay switched off: no code path sends or accepts an SMS code', () => {
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]));
  for (const f of [...walk('public'), ...walk('functions')].filter((x) => /\.(m?js|html)$/.test(x))) { const s = src(f); assert.doesNotMatch(s, /signInWithPhoneNumber|PhoneAuthProvider|PhoneMultiFactorGenerator|RecaptchaVerifier|sendSmsOtp|smsOtp|DLT_TEMPLATE|msg91|twilio/i, f + ' touches SMS sign-in'); }
});
test('WA016 the website sends the basic browser security headers', () => {
  const h = src('.htaccess'); assert.match(h, /<IfModule mod_headers\.c>[\s\S]*<\/IfModule>/); for (const x of ['X-Content-Type-Options "nosniff"', 'X-Frame-Options "SAMEORIGIN"', 'Referrer-Policy "strict-origin-when-cross-origin"', 'Strict-Transport-Security "max-age=15552000"']) assert.ok(h.includes(x), x);
  assert.doesNotMatch(h, /Cross-Origin-Opener-Policy/, 'a COOP header would break the Google sign-in popup');
});

// ---- Phase 04b ----
test('retention: routine sign-ins and security events have separate, configurable lives (90 and 365 days by default)', async () => {
  const db = fakeDb(); const a = mk(db); const day = 86400000; await a.record({ uid: 'u', kind: 'session-start', now: 0 }); await a.record({ uid: 'u', kind: 'passkey-added', now: 0 }); await a.record({ kind: 'login-failed', now: 0 });
  assert.equal(db.rows[0].class, 'routine'); assert.equal(db.rows[0].expireAt.ms, 90 * day); assert.equal(db.rows[1].class, 'security'); assert.equal(db.rows[1].expireAt.ms, 365 * day); assert.equal(db.rows[2].expireAt.ms, 365 * day);
  await a.record({ uid: 'u', kind: 'session-start', now: 0, retention: { routineDays: 30, securityDays: 400 } }); assert.equal(db.rows[3].expireAt.ms, 30 * day);
  assert.deepEqual(clampDays({ routineDays: 1, securityDays: 99999 }), { routineDays: 7, securityDays: 1825 }); assert.deepEqual(clampDays({}), DEFAULT_DAYS); assert.deepEqual(clampDays({ routineDays: 200, securityDays: 50 }), { routineDays: 200, securityDays: 200 }, 'security events are never kept shorter than routine ones'); assert.deepEqual(clampDays({ routineDays: 'abc' }), DEFAULT_DAYS);
});
test('retention: the daily clean-up deletes only records past their own expiry, in batches', async () => {
  const rows = [{ id: 1, expireAt: { ms: 10 } }, { id: 2, expireAt: { ms: 500 } }, { id: 3, expireAt: { ms: 20 } }]; let deleted = [];
  const db = { collection: () => ({ where: (f, op, v) => ({ limit: () => ({ get: async () => { const hit = rows.filter((r) => r.expireAt.ms <= v.ms); return { empty: !hit.length, docs: hit.map((r) => ({ ref: r.id })) }; } }) }) }), batch: () => ({ delete: (id) => deleted.push(id), commit: async () => {} }) };
  const a = makeAuthAudit({ db, HttpsError, Timestamp: { fromMillis: (n) => ({ ms: n }) } }); const r = await a.purge({ now: 100 }); assert.equal(r.deleted, 2); assert.deepEqual(deleted, [1, 3]); assert.equal((await a.purge({ now: 5 })).deleted, 0);
  const idx = src('functions/index.js'); assert.match(idx, /exports\.authEventsCleanup = onSchedule/); assert.match(idx, /scope === 'settings'[\s\S]{0,200}requirePlatformAdmin\(request, \{ sensitive: d\.set === true \}\)/);
});
test('Content-Security-Policy is in report-only mode with the safe parts, and never blocks the Google sign-in popup', () => {
  const h = src('.htaccess'); const line = h.split(/\r?\n/).find((l) => l.includes('Content-Security-Policy-Report-Only')); assert.ok(line, 'report-only header missing'); assert.doesNotMatch(h, /Header always set Content-Security-Policy "/, 'must not enforce yet');
  for (const x of ["object-src 'none'", "base-uri 'self'", "frame-ancestors 'self'", "form-action 'self'", 'https://www.gstatic.com', 'https://accounts.google.com', 'https://*.cloudfunctions.net', 'https://*.googleapis.com', 'https://checkout.razorpay.com']) assert.ok(line.includes(x), x);
});
test('the school app shows Devices and Sign-in activity next to Sign out, only when signed in; no change to the sign-in architecture', () => {
  const s = src('public/sign-in.mjs'); assert.match(s, /openDevices \} from '\.\/session-policy\.mjs/); assert.match(s, /accountLinks\.hidden = !user/); assert.match(s, /openActivity\(app, \{ schoolId: SCHOOL_ID/);
  assert.match(s, /signInWithEmailAndPassword|signIn\(/); assert.doesNotMatch(s, /MPIN|mpin/);
});
