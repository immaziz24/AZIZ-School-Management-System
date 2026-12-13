'use strict';
// WA002: server-side login lock. The sign-in pages ask this service before a sign-in and report wrong tries, so the wait follows the account and the network address, not just one browser.
// Two counters: per account + address (5 free tries, then 30 s, 1, 2, 5, 15 min) and per account across all addresses (15 free tries, then 5, 15, 30 min).
// Every name is counted the same way, whether or not it has an account, so nothing here shows which accounts exist. If this service is down the page lets people sign in (fail open).
// Limit: someone who calls Firebase directly, not through the AZIZ pages, is not counted here. Blocking that needs Identity Platform blocking functions (a billing and console change that needs approval).
const PER_ADDRESS = { free: 5, steps: [30, 60, 120, 300, 900], decay: 15 * 60000 };
const PER_ACCOUNT = { free: 15, steps: [300, 900, 1800], decay: 30 * 60000 };
const SCOPE = /^[a-z0-9:_/.-]{1,40}$/;
function failStep(state, now, cfg) {
  let s = { n: Number(state && state.n) || 0, last: Number(state && state.last) || 0, until: Number(state && state.until) || 0 };
  if (s.last && now - s.last > cfg.decay && s.until <= now) s = { n: 0, last: 0, until: 0 };
  s.n += 1; s.last = now; if (s.n >= cfg.free) s.until = now + cfg.steps[Math.min(s.n - cfg.free, cfg.steps.length - 1)] * 1000; return s;
}
const waitLeft = (s, now) => (s && s.until > now ? Math.ceil((s.until - now) / 1000) : 0);
function makeLoginLock({ db, HttpsError, nodeCrypto, Timestamp }) {
  const hash = (v) => nodeCrypto.createHash('sha256').update(v).digest('hex').slice(0, 40);
  const clean = (v) => String(typeof v === 'string' ? v : '').trim().toLowerCase().slice(0, 120);
  return {
    failStep, waitLeft,
    async attempt({ outcome, identifier, scope, ip, authEmail, now = Date.now() }) {
      const id = clean(identifier); if (!id || !SCOPE.test(String(scope || ''))) throw new HttpsError('invalid-argument', 'Not allowed.');
      if (!['check', 'fail', 'ok'].includes(outcome)) throw new HttpsError('invalid-argument', 'Not allowed.');
      const aRef = db.doc('loginAttempts/' + hash('a|' + scope + '|' + id)); const iRef = db.doc('loginAttempts/' + hash('i|' + scope + '|' + id + '|' + String(ip || '')));
      const [a, i] = await Promise.all([aRef.get(), iRef.get()]); const sa = a.exists ? a.data() : null; const si = i.exists ? i.data() : null;
      if (outcome === 'ok') { // only the signed-in owner of this name can clear it
        if (!authEmail || clean(authEmail) !== id) return { ok: false };
        await Promise.all([aRef.set({ n: 0, last: 0, until: 0, at: Timestamp.now() }), iRef.set({ n: 0, last: 0, until: 0, at: Timestamp.now() })]); return { ok: true, locked: false, seconds: 0 };
      }
      if (outcome === 'check') { const w = Math.max(waitLeft(sa, now), waitLeft(si, now)); return { locked: w > 0, seconds: w }; }
      const na = failStep(sa, now, PER_ACCOUNT); const ni = failStep(si, now, PER_ADDRESS);
      await Promise.all([aRef.set({ ...na, at: Timestamp.now() }), iRef.set({ ...ni, at: Timestamp.now() })]);
      const w = Math.max(waitLeft(na, now), waitLeft(ni, now)); return { locked: w > 0, seconds: w };
    },
  };
}
module.exports = { makeLoginLock, failStep, waitLeft, PER_ADDRESS, PER_ACCOUNT };
