'use strict';
// Authentication Phase 03 (WA010-WA012, WA014): passkeys (WebAuthn). The server makes and checks every challenge, the origin, the RP ID, the signature and
// user verification; the browser only talks to the device's own authenticator, so no fingerprint or face data ever reaches AZIZ.
// Records live in authPasskeys and authChallenges and are read and written by Cloud Functions only (no browser rules).
const RP = { id: 'azizschoolmanagementsystem.com', name: 'AZIZ School Management System', origins: ['https://azizschoolmanagementsystem.com', 'https://www.azizschoolmanagementsystem.com'] };
const CHALLENGE_MS = 5 * 60000; const MAX_PASSKEYS = 10; const ID = /^[a-f0-9]{32}$/;
function makePasskeys({ db, HttpsError, nodeCrypto, webauthn, createToken, blockedReason, rp = RP }) {
  const sha = (v) => nodeCrypto.createHash('sha256').update(v).digest('hex');
  const uidOf = (auth) => { if (!auth || !auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.'); return String(auth.uid); };
  const fail = () => new HttpsError('permission-denied', 'Passkey sign-in failed. Try again, or use your password.');
  const clean = (v) => String(v || 'Passkey').replace(/[^\w .,()-]/g, '').slice(0, 40) || 'Passkey';
  const cid = () => nodeCrypto.randomBytes(16).toString('hex');
  async function keep(kind, uid, challenge, now) { const id = cid(); await db.doc('authChallenges/' + id).set({ kind, uid, challenge, exp: now + CHALLENGE_MS }); return id; }
  // A challenge works once: it is deleted the moment it is read, even when the answer turns out to be wrong.
  async function take(id, kind, uid, now) {
    if (!ID.test(String(id || ''))) throw fail(); const ref = db.doc('authChallenges/' + id);
    const got = await db.runTransaction(async (tx) => { const s = await tx.get(ref); if (!s.exists) return null; tx.delete(ref); return s.data(); });
    if (!got || got.kind !== kind || got.exp < now || got.uid !== uid) throw fail(); return got.challenge;
  }
  const listOf = async (uid) => (await db.collection('authPasskeys').where('uid', '==', uid).get()).docs;
  return {
    async registerOptions({ auth, email, now = Date.now() }) {
      const uid = uidOf(auth); const have = await listOf(uid); if (have.length >= MAX_PASSKEYS) throw new HttpsError('failed-precondition', 'You already have ' + MAX_PASSKEYS + ' passkeys. Remove one first.');
      const options = await webauthn.generateRegistrationOptions({ rpName: rp.name, rpID: rp.id, userName: String(email || uid), userDisplayName: String(email || 'AZIZ user'), userID: Buffer.from(sha('u:' + uid), 'hex'), attestationType: 'none',
        excludeCredentials: have.map((d) => ({ id: d.data().credentialId, transports: d.data().transports || [] })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
      return { challengeId: await keep('reg', uid, options.challenge, now), options };
    },
    async registerVerify({ auth, challengeId, response, label, now = Date.now() }) {
      const uid = uidOf(auth); const expected = await take(challengeId, 'reg', uid, now); let v;
      try { v = await webauthn.verifyRegistrationResponse({ response, expectedChallenge: expected, expectedOrigin: rp.origins, expectedRPID: rp.id, requireUserVerification: true }); } catch { throw new HttpsError('permission-denied', 'That passkey could not be added. Try again.'); }
      if (!v.verified || !v.registrationInfo) throw new HttpsError('permission-denied', 'That passkey could not be added. Try again.');
      const c = v.registrationInfo.credential; const id = sha(c.id); const ref = db.doc('authPasskeys/' + id);
      if ((await ref.get()).exists) throw new HttpsError('already-exists', 'This passkey is already registered.');
      await ref.set({ uid, credentialId: c.id, publicKey: Buffer.from(c.publicKey).toString('base64url'), counter: c.counter || 0, transports: (response.response && response.response.transports) || [], deviceType: v.registrationInfo.credentialDeviceType || '', backedUp: !!v.registrationInfo.credentialBackedUp, label: clean(label), created: now, lastUsed: 0 });
      return { ok: true, id };
    },
    async loginOptions({ now = Date.now() }) {
      const options = await webauthn.generateAuthenticationOptions({ rpID: rp.id, userVerification: 'required' });
      return { challengeId: await keep('auth', '', options.challenge, now), options };
    },
    async loginVerify({ challengeId, response, now = Date.now() }) {
      const expected = await take(challengeId, 'auth', '', now); const credId = response && typeof response.id === 'string' ? response.id : ''; if (!credId) throw fail();
      const ref = db.doc('authPasskeys/' + sha(credId)); const snap = await ref.get(); if (!snap.exists || snap.data().credentialId !== credId) throw fail();
      const d = snap.data(); let v;
      try { v = await webauthn.verifyAuthenticationResponse({ response, expectedChallenge: expected, expectedOrigin: rp.origins, expectedRPID: rp.id, requireUserVerification: true,
        credential: { id: d.credentialId, publicKey: Buffer.from(d.publicKey, 'base64url'), counter: d.counter || 0, transports: d.transports || [] } }); } catch { throw fail(); }
      if (!v.verified) throw fail();
      const why = await blockedReason(d.uid); if (why) throw new HttpsError('permission-denied', why);
      await ref.update({ counter: v.authenticationInfo.newCounter, lastUsed: now }); return { token: await createToken(d.uid) };
    },
    async list({ auth }) { const uid = uidOf(auth); return { passkeys: (await listOf(uid)).map((x) => ({ id: x.ref ? x.ref.id : x.id, label: x.data().label, created: x.data().created, lastUsed: x.data().lastUsed, backedUp: !!x.data().backedUp })).sort((a, b) => b.created - a.created) }; },
    async remove({ auth, id }) {
      const uid = uidOf(auth); if (!/^[a-f0-9]{64}$/.test(String(id || ''))) throw new HttpsError('invalid-argument', 'Not allowed.');
      const ref = db.doc('authPasskeys/' + id); const s = await ref.get(); if (!s.exists || s.data().uid !== uid) throw new HttpsError('not-found', 'Not found.'); await ref.delete(); return { ok: true };
    },
  };
}
module.exports = { makePasskeys, RP, CHALLENGE_MS, MAX_PASSKEYS };
