'use strict';
// Batch 10 (24 Dec 2026): free teacher verification ("green tick").
// The teacher uploads ONE government photo ID (PDF, JPG or PNG, up to 2 MB) from their tuition Settings, and asks to be verified.
// The Super Admin opens the request, looks at the document and marks the teacher verified or not verified (an optional note for the teacher).
// teacherVerification/{uid} (Functions only): status ('pending' | 'verified' | 'rejected'), idType, file size and type, note, times.
// The file itself is private (storage teacherIdProofs/{uid}); only the Super Admin's request opens it. No ID number is ever stored.
const ID_TYPES = { 'aadhaar-masked': 'Aadhaar (masked: only the last 4 digits visible)', pan: 'PAN card', voter: 'Voter ID', passport: 'Passport', driving: 'Driving licence' };
const MAX_BYTES = 2 * 1024 * 1024;
const TYPES = { pdf: 'application/pdf', jpeg: 'image/jpeg', png: 'image/png' };
const MAGIC = { pdf: [0x25, 0x50, 0x44, 0x46], png: [0x89, 0x50, 0x4e, 0x47], jpeg: [0xff, 0xd8, 0xff] };

function checkUpload(d) {
  const idType = String((d && d.idType) || '');
  if (!Object.prototype.hasOwnProperty.call(ID_TYPES, idType)) return { error: 'Choose which government ID you are uploading.' };
  const m = /^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/.exec(String((d && d.file) || ''));
  if (!m) return { error: 'Upload a PDF, JPG or PNG file.' };
  const kind = Object.keys(TYPES).find((k) => TYPES[k] === m[1]); const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100 || buf.length > MAX_BYTES) return { error: 'The file must be under 2 MB.' };
  if (!buf.subarray(0, MAGIC[kind].length).equals(Buffer.from(MAGIC[kind]))) return { error: 'That file is not a real ' + kind.toUpperCase() + '.' };
  return { ok: true, idType, kind, contentType: m[1], buf };
}

function makeTeacherVerify({ db, bucket, HttpsError, requirePlatformAdmin, audit = async () => {}, nowMs = () => Date.now(), takeRate = async () => true }) {
  const ref = (uid) => db.doc('teacherVerification/' + uid);
  const file = (uid) => bucket().file('teacherIdProofs/' + uid);
  const need = (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  async function auidOf(uid) { const o = await db.doc('auidOwners/' + uid + '_teacher').get(); return o.exists ? String(o.data().auid || '') : ''; }
  const view = (x) => ({ status: x.status || 'none', idType: x.idType || '', idTypeName: ID_TYPES[x.idType] || '', note: x.note || '', requestedAtMs: x.requestedAtMs || 0, decidedAtMs: x.decidedAtMs || 0 });

  // The teacher's own state.
  async function status(request) {
    const uid = need(request); const [s, auid] = await Promise.all([ref(uid).get(), auidOf(uid)]);
    return { auid, idTypes: Object.entries(ID_TYPES).map(([id, name]) => ({ id, name })), ...(s.exists ? view(s.data()) : { status: 'none' }) };
  }
  // Upload the ID and ask. A verified teacher does not need to ask again; a new upload while pending replaces the file.
  async function requestIt(request) {
    const uid = need(request);
    if (request.auth.token && request.auth.token.email_verified === false) throw new HttpsError('failed-precondition', 'Confirm your email address first.');
    if (!(await takeRate(uid))) throw new HttpsError('resource-exhausted', 'Too many tries. Wait a few minutes.');
    const auid = await auidOf(uid); if (!auid) throw new HttpsError('failed-precondition', 'Your account has no teacher AZIZ ID yet.');
    const s = await ref(uid).get(); if (s.exists && s.data().status === 'verified') throw new HttpsError('failed-precondition', 'You are already verified.');
    const c = checkUpload(request.data || {}); if (c.error) throw new HttpsError('invalid-argument', c.error);
    await file(uid).save(c.buf, { contentType: c.contentType, resumable: false });
    let name = ''; let email = '';
    try { const p = await db.doc('teacherProfiles/' + uid).get(); if (p.exists) name = String(p.data().fullName || ''); } catch { name = ''; }
    email = String((request.auth.token && request.auth.token.email) || '').toLowerCase();
    await ref(uid).set({ uid, auid, name: name.slice(0, 80), email: email.slice(0, 254), status: 'pending', idType: c.idType, fileKind: c.kind, fileBytes: c.buf.length, note: '', requestedAtMs: nowMs(), decidedAtMs: 0 }, { merge: true });
    await audit(uid, email, 'teacher-verify-requested', '', { auid, idType: c.idType });
    return { status: 'pending' };
  }
  // ---- Super Admin ----
  async function adminList(request) {
    await requirePlatformAdmin(request); const want = String((request.data || {}).status || 'pending');
    const q = ['pending', 'verified', 'rejected'].includes(want) ? db.collection('teacherVerification').where('status', '==', want) : db.collection('teacherVerification');
    const snap = await q.limit(200).get();
    return { items: snap.docs.map((d) => ({ uid: d.id, auid: d.data().auid || '', name: d.data().name || '', email: d.data().email || '', ...view(d.data()) })).sort((a, b) => a.requestedAtMs - b.requestedAtMs) };
  }
  async function adminGet(request) {
    await requirePlatformAdmin(request, { sensitive: true }); const uid = String((request.data || {}).uid || '');
    if (!uid || uid.includes('/')) throw new HttpsError('invalid-argument', 'Unknown teacher.');
    const s = await ref(uid).get(); if (!s.exists) throw new HttpsError('not-found', 'No request from this teacher.');
    let dataUrl = '';
    try { const [buf] = await file(uid).download(); dataUrl = 'data:' + (TYPES[s.data().fileKind] || 'application/pdf') + ';base64,' + buf.toString('base64'); } catch { dataUrl = ''; }
    return { uid, auid: s.data().auid || '', name: s.data().name || '', email: s.data().email || '', ...view(s.data()), fileKind: s.data().fileKind || '', dataUrl };
  }
  // No reason box for the Super Admin; the note is optional and is shown to the teacher when the request is not accepted.
  async function adminDecide(request) {
    const who = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; const uid = String(d.uid || '');
    if (!uid || uid.includes('/')) throw new HttpsError('invalid-argument', 'Unknown teacher.');
    const decision = d.decision === 'verified' ? 'verified' : d.decision === 'rejected' ? 'rejected' : d.decision === 'unverified' ? 'unverified' : '';
    if (!decision) throw new HttpsError('invalid-argument', 'Choose verified or not verified.');
    const s = await ref(uid).get(); if (!s.exists) throw new HttpsError('not-found', 'No request from this teacher.');
    const note = String(d.note || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, 300);
    await ref(uid).update({ status: decision === 'unverified' ? 'rejected' : decision, note: decision === 'verified' ? '' : note, decidedAtMs: nowMs(), decidedBy: who.uid });
    // The universal teacher profile (if there is one) carries the same mark, so every place that already reads it agrees.
    const p = db.doc('teacherProfiles/' + uid); if ((await p.get()).exists) await p.set({ verificationStatus: decision === 'verified' ? 'verified' : 'unverified' }, { merge: true });
    await audit(who.uid, who.email || '', 'teacher-verify-' + decision, '', { uid, auid: s.data().auid || '' });
    return adminGet(request);
  }
  // Used by the AZIZ ID search: is this teacher verified?
  async function isVerified(uid) { const s = await ref(uid).get(); return s.exists && s.data().status === 'verified'; }
  return { status, requestIt, adminList, adminGet, adminDecide, isVerified };
}
module.exports = { ID_TYPES, checkUpload, makeTeacherVerify };
