'use strict';
// Authentication Phase 02 (WA007): sensitive actions need a sign-in (or a password/Google/second-factor confirmation) from the last 10 minutes.
// Firebase puts the time of the last real sign-in in the token as auth_time; a refreshed token keeps the old value, so this cannot be dodged by waiting.
const RECENT_SIGNIN_SECONDS = 600;
const NEED = 'RECENT_LOGIN_REQUIRED: Confirm your password again to do this.';
function isRecent(token, nowMs, seconds = RECENT_SIGNIN_SECONDS) { const t = Number(token && token.auth_time); return Number.isFinite(t) && t > 0 && nowMs / 1000 - t <= seconds; }
function requireRecentSignIn(request, HttpsError, nowMs = Date.now()) {
  if (!request || !request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
  if (!isRecent(request.auth.token, nowMs)) throw new HttpsError('failed-precondition', NEED);
}
module.exports = { RECENT_SIGNIN_SECONDS, NEED, isRecent, requireRecentSignIn };
