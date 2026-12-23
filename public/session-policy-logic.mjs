// Pure rules for browser sessions (Authentication Phase 02). No browser objects here, so tests can run it directly.
export const POLICY = {
  standard: { idleMin: 30, absoluteHours: 12, rememberDays: 30 },
  privileged: { idleMin: 15, absoluteHours: 8, rememberDays: 7 },
  superadmin: { idleMin: 15, absoluteHours: 8, rememberDays: 0 },
};
export const WARN_MS = 2 * 60000;
// The owner's rule (23 Dec 2026): nobody is signed out automatically - not when the page is idle, not after a fixed time, not when the
// browser is closed. People sign out themselves (Sign out, Sign out everywhere, or signing out a lost device from Devices and sessions).
// The rules below are kept so the timeouts can be switched back on by setting this to true.
export const AUTO_SIGN_OUT = false;
export const REASONS = {
  idle: 'You were signed out because the page was not used for a while. Sign in again.',
  expired: 'Your sign-in time ran out. Sign in again.',
  restart: 'You were signed out because the browser was closed. Tick "Keep me signed in" on your own device to stay signed in.',
  revoked: 'This device was signed out from another device. Sign in again.',
};
export const policyFor = (kind) => POLICY[kind] || POLICY.standard;
export const stricter = (a, b) => (a === 'superadmin' || b === 'superadmin' ? 'superadmin' : a === 'privileged' || b === 'privileged' ? 'privileged' : 'standard');
export const kindFromClaims = (c) => { const x = c || {}; return x.superAdmin || x.platformAdmin || x.role === 'superadmin' ? 'superadmin' : (x.admin === true || ['owner', 'admin', 'principal', 'institution_owner'].includes(String(x.role || ''))) ? 'privileged' : 'standard'; };
// How long a remembered sign-in may last: the person's wish, cut down to the role's limit.
export const rememberUntil = (now, kind) => { const d = policyFor(kind).rememberDays; return d > 0 ? now + d * 86400000 : 0; };
// remember = { until } or null. live = the browser-session marker still exists (it disappears when the browser is closed).
export function sessionState({ now, kind, remember, live, start, lastActive }) {
  const p = policyFor(kind); const kept = p.rememberDays > 0 && remember && remember.until > now;
  if (!kept && !live) return 'restart';
  const limit = kept ? Math.min(remember.until, start + p.rememberDays * 86400000) : start + p.absoluteHours * 3600000;
  if (now > limit) return 'expired';
  const idle = now - (lastActive || start); const max = p.idleMin * 60000;
  if (idle > max) return 'idle'; if (idle > max - WARN_MS) return 'warn';
  return 'ok';
}
