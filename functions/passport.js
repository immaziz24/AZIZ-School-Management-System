'use strict';
// AZIZ One Mark 04 Phase 14, identity side (ECO202 to ECO207, ECO210). New Functions-only collections (no browser rules):
//   passportShares/{hash}          one QR link: uid, expiresMs, revoked. Only the hash of the secret is stored.
//   teacherPortfolioConsent/{uid}  who may see the portfolio: { mode: 'private' | 'selected', scopeIds[], showWorkplaces }
//   employmentCertRequests/{id}    a teacher's request for an employment certificate, and the institution's answer
// The passport shows only what the teacher already approved in the profile (previewOf). The notice that this is not a government document is always sent.
const nodeCrypto = require('crypto');
const { makeBase } = require('./mark4common');
const REG = require('./teacherreg');

const NOTICE = 'This is an AZIZ platform credential. It is not a government-issued document or licence.';
const DAY = 86400000;
const SHARE_DAYS = { min: 1, max: 90, def: 30 };
const hashOf = (t) => nodeCrypto.createHash('sha256').update(String(t)).digest('hex').slice(0, 40);

// ECO202, ECO203: pure. The passport is the approved preview plus the status, the notice and (when the teacher allows) the places where they work now.
function passportOf(profile, workplaces, consent) {
  const p = profile || {}; const pv = REG.previewOf(p);
  const out = { ...pv, verificationStatus: p.verificationStatus || 'unverified', notice: NOTICE, hasPhoto: p.hasPhoto === true };
  if (consent && consent.showWorkplaces === true) out.workplaces = workplaces.map((w) => ({ name: w.name, role: w.role }));
  return out;
}
// ECO205: the minimum a scan may show.
const minimalOf = (profile, valid) => (valid ? { valid: true, fullName: profile.fullName || '', auid: profile.auid || '', verificationStatus: profile.verificationStatus || 'unverified', notice: NOTICE } : { valid: false });
const cleanConsent = (d) => {
  const mode = d && d.mode === 'selected' ? 'selected' : 'private';
  const ids = Array.isArray(d && d.scopeIds) ? d.scopeIds.filter((s) => typeof s === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(s)).filter((s, i, a) => a.indexOf(s) === i).slice(0, 20) : [];
  return { mode, scopeIds: mode === 'selected' ? ids : [], showWorkplaces: !!(d && d.showWorkplaces === true) };
};

function makePassportApi({ db, gate, HttpsError, logger, newId, clock = () => Date.now(), requireScopeOwner, requireMember }) {
  const base = makeBase({ db, gate, HttpsError, clock });
  const profileOf = async (uid) => { const s = await db.doc('teacherProfiles/' + uid).get(); if (!s.exists) throw new HttpsError('failed-precondition', 'Finish your teacher profile first.'); return s.data(); };
  async function workplacesOf(uid) {
    const out = []; for (const p of (await base.livePlaces(uid)).values()) {
      const doc = await db.doc((p.scope === 'school' ? 'schools/' : 'institutions/') + p.id).get(); if (doc.exists) out.push({ name: String(doc.data().name || ''), role: p.role || '' });
    } return out;
  }
  const consentOf = async (uid) => { const s = await db.doc('teacherPortfolioConsent/' + uid).get(); return s.exists ? cleanConsent(s.data()) : cleanConsent({}); };

  async function passport(request) {
    const uid = base.needUser(request); const prof = await profileOf(uid); const c = await consentOf(uid);
    const live = await db.collection('passportShares').where('uid', '==', uid).limit(20).get(); const now = clock();
    return { passport: passportOf(prof, c.showWorkplaces ? await workplacesOf(uid) : [], c), share: { active: live.docs.filter((d) => d.data().revoked !== true && d.data().expiresMs > now).length } };
  }
  // ECO204, ECO205: make or cancel the QR link. The secret is shown once; only its hash is kept.
  async function share(request) {
    const uid = base.needUser(request); await base.limit('user:' + uid, 'passport-share'); const d = request.data || {};
    if (d.action === 'revoke') { const all = await db.collection('passportShares').where('uid', '==', uid).limit(50).get(); let n = 0; for (const x of all.docs) if (x.data().revoked !== true) { await x.ref.update({ revoked: true, revokedMs: clock() }); n++; } return { ok: true, revoked: n }; }
    const prof = await profileOf(uid); if (!prof.auid) throw new HttpsError('failed-precondition', 'Your AZIZ ID is not ready yet.');
    const days = Number.isInteger(d.days) ? d.days : SHARE_DAYS.def; if (days < SHARE_DAYS.min || days > SHARE_DAYS.max) throw new HttpsError('invalid-argument', 'Choose between 1 and 90 days.');
    const token = nodeCrypto.randomBytes(18).toString('base64url'); const now = clock();
    await db.doc('passportShares/' + hashOf(token)).set({ uid, createdMs: now, expiresMs: now + days * DAY, revoked: false });
    return { ok: true, token, expiresMs: now + days * DAY, url: 'https://azizschoolmanagementsystem.com/verify.html?c=' + token, passport: passportOf(prof, [], await consentOf(uid)) };
  }
  // Anyone with the code may check it; limited per address. Only the minimum comes back, and an unknown, expired or cancelled code looks the same.
  async function verify(request) {
    const ip = (request.rawRequest && (request.rawRequest.ip || (request.rawRequest.headers || {})['x-forwarded-for'])) || 'unknown';
    await base.limit('ip:' + String(ip).split(',')[0].trim(), 'passport-verify');
    const t = (request.data || {}).code; if (typeof t !== 'string' || !/^[A-Za-z0-9_-]{20,40}$/.test(t)) return minimalOf({}, false);
    const s = await db.doc('passportShares/' + hashOf(t)).get(); if (!s.exists || s.data().revoked === true || s.data().expiresMs <= clock()) return minimalOf({}, false);
    const prof = await db.doc('teacherProfiles/' + s.data().uid).get(); if (!prof.exists || prof.data().suspended === true) return minimalOf({}, false);
    return minimalOf(prof.data(), true);
  }
  // ECO206
  async function consent(request) {
    const uid = base.needUser(request); const d = request.data || {};
    if (d.action === 'set') {
      const c = cleanConsent(d); const places = await base.livePlaces(uid); const ever = await base.everPlaces(uid);
      for (const id of c.scopeIds) if (!places.has(id) && !ever.has(id)) { const hit = await db.doc('institutions/' + id).get(); if (!hit.exists) throw new HttpsError('invalid-argument', 'One of the chosen places is not known.'); }
      await db.doc('teacherPortfolioConsent/' + uid).set({ ...c, updatedMs: clock() }); return { ok: true, consent: c };
    }
    return { consent: await consentOf(uid) };
  }
  // An institution asks to see a teacher's portfolio by AZIZ ID. Shown only while the teacher's consent names this place.
  async function institutionPortfolio(request, data) {
    const ctx = await requireMember(request, data, ['owner']); const id = String((data || {}).auid || '').toUpperCase();
    if (!/^TCH[A-Z2-9]{9}$/.test(id)) throw new HttpsError('invalid-argument', 'Enter a teacher AZIZ ID.');
    await base.limit('user:' + ctx.uid, 'teacher-lookup'); const none = new HttpsError('not-found', 'No portfolio is shared with you for that ID.');
    const reg = await db.doc('auidRegistry/' + id).get(); if (!reg.exists || reg.data().type !== 'teacher' || reg.data().status === 'suspended') throw none;
    const tuid = reg.data().uid; const c = await consentOf(tuid); if (c.mode !== 'selected' || !c.scopeIds.includes(ctx.tenantId)) throw none;
    const prof = await db.doc('teacherProfiles/' + tuid).get(); if (!prof.exists) throw none;
    return { portfolio: passportOf(prof.data(), c.showWorkplaces ? await workplacesOf(tuid) : [], c) };
  }
  // ECO207: the teacher asks a place they worked at; that place's owner answers.
  const CERT_ID = /^EC-[A-Z0-9]{10,24}$/;
  async function certRequest(request) {
    const uid = base.needUser(request); const d = request.data || {}; await base.limit('user:' + uid, 'teacher-cert-request');
    if (d.action === 'list') { const q = await db.collection('employmentCertRequests').where('uid', '==', uid).limit(50).get(); return { requests: q.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => b.createdMs - a.createdMs) }; }
    const scopeId = String(d.scopeId || ''); const ever = await base.everPlaces(uid); const place = ever.get(scopeId);
    if (!place) throw new HttpsError('permission-denied', 'You have not worked at that place on AZIZ.');
    const open = await db.collection('employmentCertRequests').where('uid', '==', uid).limit(100).get(); const dup = open.docs.find((x) => x.data().scopeId === scopeId && x.data().status === 'pending');
    if (dup) return { ok: true, duplicate: true, id: dup.id };
    const prof = await profileOf(uid); const id = 'EC-' + nodeCrypto.randomBytes(8).toString('hex').toUpperCase();
    const doc = await db.doc((place.scope === 'school' ? 'schools/' : 'institutions/') + scopeId).get();
    await db.doc('employmentCertRequests/' + id).set({ uid, auid: prof.auid || '', teacherName: prof.fullName || '', scope: place.scope, scopeId, scopeName: doc.exists ? String(doc.data().name || '') : '', role: place.role, startedMs: place.startedMs, endedMs: place.endedMs, status: 'pending', createdMs: clock(), note: String(d.note || '').slice(0, 300) });
    return { ok: true, id };
  }
  // The owner of the place lists and answers. Only requests for their own place are visible.
  async function ownerOf(request) { return requireScopeOwner(request); }
  async function certList(request) {
    const o = await ownerOf(request); const q = await db.collection('employmentCertRequests').where('scopeId', '==', o.scopeId).limit(100).get();
    return { requests: q.docs.map((x) => ({ id: x.id, ...x.data() })).sort((a, b) => b.createdMs - a.createdMs) };
  }
  async function certDecide(request) {
    const o = await ownerOf(request); const d = request.data || {}; if (!CERT_ID.test(String(d.id || ''))) throw new HttpsError('invalid-argument', 'Unknown request.');
    if (!['approve', 'decline'].includes(d.decision)) throw new HttpsError('invalid-argument', 'Choose approve or decline.');
    const ref = db.doc('employmentCertRequests/' + d.id);
    return db.runTransaction(async (tx) => {
      const s = await tx.get(ref); if (!s.exists || s.data().scopeId !== o.scopeId) throw new HttpsError('not-found', 'Unknown request.');
      if (s.data().status !== 'pending') throw new HttpsError('failed-precondition', 'This request was already answered.');
      tx.update(ref, { status: d.decision === 'approve' ? 'approved' : 'declined', decidedMs: clock(), decidedBy: o.uid, answer: String(d.answer || '').slice(0, 300) });
      return { ok: true, status: d.decision === 'approve' ? 'approved' : 'declined' };
    });
  }
  return { passport, share, verify, consent, institutionPortfolio, certRequest, certList, certDecide };
}
module.exports = { NOTICE, passportOf, minimalOf, cleanConsent, hashOf, makePassportApi };
