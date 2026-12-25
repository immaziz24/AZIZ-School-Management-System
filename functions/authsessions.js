'use strict';
// Authentication Phase 02: device list and session revocation. Records are written and read by Cloud Functions only (no browser rules).
const ID = /^[a-z0-9]{16,40}$/;
function makeAuthSessions({ db, HttpsError, revokeTokens }) {
  const uidOf = (auth) => { if (!auth || !auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.'); return String(auth.uid); };
  const devId = (v) => { const s = String(v || ''); if (!ID.test(s)) throw new HttpsError('invalid-argument', 'Not allowed.'); return s; };
  const clean = (v) => String(v || 'Browser').replace(/[^\w .,()-]/g, '').slice(0, 60) || 'Browser';
  const refOf = (uid, id) => db.doc('authDevices/' + uid + '_' + id);
  return {
    async ping({ auth, deviceId, label, now = Date.now() }) {
      const uid = uidOf(auth); const id = devId(deviceId); const ref = refOf(uid, id); const snap = await ref.get();
      if (!snap.exists) { await ref.set({ uid, deviceId: id, label: clean(label), first: now, last: now, revoked: false }); return { revoked: false, started: true, created: true }; } // created: a device this account has not used before (ACC043)
      const d = snap.data(); if (d.revoked) return { revoked: true };
      const gap = now - Number(d.last || 0); if (gap > 60000) await ref.update({ last: now, label: clean(label) });
      return { revoked: false, started: gap > 1800000 };
    },
    async list({ auth }) {
      const uid = uidOf(auth); const r = await db.collection('authDevices').where('uid', '==', uid).get();
      return { devices: r.docs.map((x) => { const d = x.data(); return { deviceId: d.deviceId, label: d.label, first: d.first, last: d.last, revoked: !!d.revoked }; }).sort((a, b) => b.last - a.last).slice(0, 30) };
    },
    async revoke({ auth, deviceId, now = Date.now() }) {
      const uid = uidOf(auth); const ref = refOf(uid, devId(deviceId)); const snap = await ref.get();
      if (!snap.exists || snap.data().uid !== uid) throw new HttpsError('not-found', 'Not found.');
      await ref.update({ revoked: true, revokedAt: now }); return { ok: true };
    },
    async everywhere({ auth, now = Date.now() }) {
      const uid = uidOf(auth); const r = await db.collection('authDevices').where('uid', '==', uid).get();
      await Promise.all(r.docs.map((x) => x.ref.update({ revoked: true, revokedAt: now }))); await revokeTokens(uid); return { ok: true, devices: r.docs.length };
    },
  };
}
module.exports = { makeAuthSessions };
