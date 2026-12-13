// Login throttle (WA002). After 5 wrong tries in a row this browser must wait: 30 s, then 1, 2, 5 and 15 minutes. The count starts again after 15 quiet minutes or a good sign-in.
// This slows guessing on this browser; the real server-side limit is Firebase's own "too many requests" block, which the sign-in pages also handle.
export function createLoginLock({ storage, now = () => Date.now(), scope = 'login', freeTries = 5, steps = [30, 60, 120, 300, 900], decayMs = 900000 } = {}) {
  const key = 'aziz-login-lock:' + scope;
  const read = () => { try { const v = JSON.parse((storage && storage.getItem(key)) || 'null'); if (v && Number.isFinite(v.n) && Number.isFinite(v.last)) return { n: v.n, last: v.last, until: Number(v.until) || 0 }; } catch { /* unreadable: start fresh */ } return { n: 0, last: 0, until: 0 }; };
  const write = (s) => { try { if (storage) storage.setItem(key, JSON.stringify(s)); } catch { /* private mode: no memory, no lock */ } };
  return {
    check() { const s = read(); const t = now(); if (s.until > t) return { locked: true, seconds: Math.ceil((s.until - t) / 1000) }; return { locked: false, seconds: 0 }; },
    fail() { let s = read(); const t = now(); if (s.last && t - s.last > decayMs && s.until <= t) s = { n: 0, last: 0, until: 0 }; s.n += 1; s.last = t;
      if (s.n >= freeTries) s.until = t + steps[Math.min(s.n - freeTries, steps.length - 1)] * 1000; write(s); return { tries: s.n, locked: s.until > t, seconds: s.until > t ? Math.ceil((s.until - t) / 1000) : 0 }; },
    success() { write({ n: 0, last: 0, until: 0 }); },
  };
}
export const waitText = (seconds) => 'Too many tries. Wait ' + (seconds >= 60 ? Math.ceil(seconds / 60) + ' minute' + (Math.ceil(seconds / 60) === 1 ? '' : 's') : seconds + ' seconds') + ' and try again, or use Forgot password.';
const store = (() => { try { return globalThis.localStorage; } catch { return null; } })();
export const loginLock = createLoginLock({ storage: store, scope: (globalThis.location && globalThis.location.pathname) || 'login' });
