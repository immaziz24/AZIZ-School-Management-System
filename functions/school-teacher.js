'use strict';
// Batch 8 (24 Dec 2026): a universal teacher who joined a school by AZIZ ID (identityMemberships, scope 'school') gets the school login
// (schools/{id}/members/{uid}, role teacher) while the membership is live, and loses it when it is paused or ends. Only a member record made
// this way (via: 'aziz-id') is ever changed; an owner, principal or other staff record of the same person is left alone.
const SCHOOL = /^[a-z][a-z0-9-]{2,29}$/;
function makeSchoolTeacherSync({ db, Timestamp, isLive, emailOf = async () => '' }) {
  return async function sync(m) {
    if (!m || m.scope !== 'school' || !SCHOOL.test(String(m.scopeId || '')) || typeof m.uid !== 'string' || !m.uid) return { ok: false };
    const ref = db.doc('schools/' + m.scopeId + '/members/' + m.uid); const cur = await ref.get();
    if (cur.exists && cur.data().via !== 'aziz-id') return { ok: cur.data().active === true, kept: true };
    const live = isLive(m);
    if (!cur.exists && !live) return { ok: false };
    let email = ''; try { email = String((await emailOf(m.uid)) || '').toLowerCase(); } catch { email = ''; }
    await ref.set({ role: 'teacher', active: live, via: 'aziz-id', auid: String(m.auid || ''), email, updatedAt: Timestamp.now() }, { merge: true });
    return { ok: live };
  };
}
module.exports = { makeSchoolTeacherSync };
