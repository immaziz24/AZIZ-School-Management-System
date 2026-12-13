'use strict';
// Authentication Phase 03 (WA013): optional sign-in with a 6-digit code sent to the account's own email. Off until platformConfig/authOptions.emailCode is true.
// The answer to "send" is always the same, so it never shows whether an address has an account. A code lasts 10 minutes, works once, allows 5 wrong tries.
const MINUTES = 10; const MAX_WRONG = 5; const RESEND_SECONDS = 60; const MAX_PER_HOUR = 5; const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
function sendDecision(sends, now) {
  const recent = (sends || []).filter((t) => now - t < 3600000); const last = recent.length ? Math.max(...recent) : 0;
  if (last && now - last < RESEND_SECONDS * 1000) return { ok: false, sends: recent }; if (recent.length >= MAX_PER_HOUR) return { ok: false, sends: recent }; return { ok: true, sends: [...recent, now] };
}
function makeEmailCode({ db, HttpsError, nodeCrypto, sendEmail, lookup, createToken, enabled }) {
  const norm = (e) => { const s = String(e || '').trim().toLowerCase(); if (!EMAIL.test(s) || s.length > 254) throw new HttpsError('invalid-argument', 'Enter a valid email address.'); return s; };
  const key = (e) => nodeCrypto.createHash('sha256').update('ec:' + e).digest('hex');
  const hash = (e, code) => nodeCrypto.createHmac('sha256', 'emailcode:' + e).update(String(code)).digest('hex');
  const same = (a, b) => { const x = Buffer.from(String(a), 'hex'); const y = Buffer.from(String(b), 'hex'); return x.length === y.length && x.length > 0 && nodeCrypto.timingSafeEqual(x, y); };
  const bad = () => new HttpsError('permission-denied', 'That code is not right or has expired. Ask for a new one.');
  return {
    async send({ email, now = Date.now() }) {
      if (!(await enabled())) return { status: 'off' };
      const e = norm(email); const ref = db.doc('emailSignIn/' + key(e)); const old = await ref.get(); const dec = sendDecision(old.exists ? old.data().sends : [], now);
      if (!dec.ok) return { status: 'sent', seconds: RESEND_SECONDS }; // the same answer, nothing sent
      const who = await lookup(e); const code = String(nodeCrypto.randomInt(0, 1000000)).padStart(6, '0');
      if (who && who.eligible) { await ref.set({ hash: hash(e, code), exp: now + MINUTES * 60000, wrong: 0, sends: dec.sends }); const r = await sendEmail({ to: e, subject: code + ' is your AZIZ sign-in code', text: 'Your AZIZ sign-in code is ' + code + '\n\nIt works once, for ' + MINUTES + ' minutes. If you did not ask for it, ignore this email. Nobody at AZIZ will ever ask you for this code.' }); if (!r || !r.ok) await ref.delete(); }
      else await ref.set({ hash: '', exp: 0, wrong: 0, sends: dec.sends });
      return { status: 'sent', seconds: RESEND_SECONDS };
    },
    async verify({ email, code, now = Date.now() }) {
      if (!(await enabled())) throw bad(); const e = norm(email); const c = String(code || '').trim(); if (!/^[0-9]{6}$/.test(c)) throw bad();
      const ref = db.doc('emailSignIn/' + key(e));
      const out = await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists) return 'no'; const d = s.data(); if (!d.hash || d.exp < now || d.wrong >= MAX_WRONG) return 'no'; if (!same(d.hash, hash(e, c))) { tx.update(ref, { wrong: d.wrong + 1 }); return 'no'; } tx.delete(ref); return 'ok'; });
      if (out !== 'ok') throw bad(); const who = await lookup(e); if (!who || !who.eligible) throw bad(); return { token: await createToken(who.uid) };
    },
  };
}
module.exports = { makeEmailCode, sendDecision, MINUTES, MAX_WRONG };
