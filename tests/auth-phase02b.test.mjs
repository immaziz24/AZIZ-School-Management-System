import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { isRecent, requireRecentSignIn, NEED } = require('../functions/recentsignin.js');
class HttpsError extends Error { constructor(c, m) { super(m); this.code = c; } }
const now = 1.7e12; const at = (agoSec) => ({ auth: { uid: 'u', token: { auth_time: now / 1000 - agoSec } } });
test('WA007 recent sign-in: allowed within 10 minutes, refused after, refused when the time is missing or not signed in', () => {
  assert.equal(isRecent({ auth_time: now / 1000 - 100 }, now), true); assert.equal(isRecent({ auth_time: now / 1000 - 601 }, now), false); assert.equal(isRecent({}, now), false); assert.equal(isRecent(null, now), false);
  requireRecentSignIn(at(30), HttpsError, now);
  assert.throws(() => requireRecentSignIn(at(3600), HttpsError, now), (e) => e.code === 'failed-precondition' && e.message === NEED && /^RECENT_LOGIN_REQUIRED/.test(e.message));
  assert.throws(() => requireRecentSignIn({}, HttpsError, now), /Sign in first/);
});
test('WA007 wiring: sensitive actions are guarded on the server and the pages repeat the action after confirming', () => {
  if (fs.existsSync('functions/index.js')) { const s = fs.readFileSync('functions/index.js', 'utf8');
    for (const k of ['tuitionPaymentUpdate = onCall', 'tuitionPaymentReverse = onCall', 'coachingTeacherSave = onCall', 'resetFamilyPassword = onCall', 'promoteStudents = onCall']) { const i = s.indexOf(k); assert.ok(i > 0, k); assert.ok(s.slice(i, i + 700).includes('requireRecentSignIn(request)'), k + ' is not guarded'); }
    for (const k of ['RECENT_SIGNIN_NAMES', 'institutionInvite(request)', 'institutionInviteCancel(request)', 'schoolInvite(request)', 'schoolRevoke(request)', 'institutionRevoke(request)']) assert.ok(s.includes(k), k); assert.ok(/schoolRevoke\(request\)/.test(s) && /requireRecentSignIn\(request\); return membershipApi\.schoolRevoke/.test(s)); }
  for (const f of ['public/institution.mjs', 'public/admission-desk.mjs']) if (fs.existsSync(f)) assert.ok(fs.readFileSync(f, 'utf8').includes('./reauth.mjs'), f + ' does not use reauth.mjs');
  assert.ok(!/innerHTML|alert\(|confirm\(|prompt\(/.test(fs.readFileSync('public/reauth.mjs', 'utf8')));
});
