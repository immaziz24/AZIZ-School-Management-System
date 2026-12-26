'use strict';
// AZIZ One, Mark 01 Phase 03: free independent teacher registration and the 30-field professional profile (ECO031 to ECO045).
// Everything is stored in Functions-only collections (no browser rules):
//   teacherProfiles/{uid}              the profile, one per account
//   teacherProfiles/{uid}/certificates/{id}   certificate records (the file is in Cloud Storage under teacherCerts/{uid}/{id})
//   teacherContacts/{hash}             one document per verified email or mobile, so a second account is never created for the same contact
// The AZIZ ID comes from auid.js and is never changed here.
const nodeCrypto = require('crypto');

const FIELDS = [ // the 30 sections of the Master Blueprint, in order
  'fullName', 'photo', 'dateOfBirth', 'gender', 'mobile', 'email', 'address', 'location', 'highestQualification', 'university',
  'teachingQualifications', 'subjects', 'classes', 'experienceYears', 'languages', 'specialization', 'biography', 'previousEmployment',
  'affiliations', 'qualificationCertificates', 'experienceCertificates', 'achievements', 'training', 'availability', 'modePreference',
  'privateTuition', 'verificationStatus', 'emergencyContact', 'visibility', 'auid'];
// Required to finish the profile. The rest are optional and only raise the completion figure.
const REQUIRED = ['fullName', 'mobile', 'email', 'highestQualification', 'subjects', 'classes'];
// What the owner may choose to show to a centre that looks the teacher up by ID. Everything else is private. The emergency contact and date of birth can never be shown.
const SHAREABLE = ['photo', 'gender', 'location', 'highestQualification', 'university', 'teachingQualifications', 'subjects', 'classes', 'experienceYears', 'languages',
  'specialization', 'biography', 'affiliations', 'achievements', 'training', 'availability', 'modePreference', 'privateTuition'];
const ALWAYS_SHOWN = ['fullName', 'auid', 'verificationStatus']; // the minimal preview (AZ-022)
const NEVER_SHARED = ['dateOfBirth', 'emergencyContact', 'mobile', 'email', 'address'];
const MODES = ['offline', 'online', 'both'];
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HHMM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const str = (x, max) => (typeof x === 'string' ? x.trim().replace(/\s+/g, ' ').slice(0, max) : '');
const list = (x, max, each) => (Array.isArray(x) ? x : String(x == null ? '' : x).split(',')).map((s) => str(String(s), each)).filter(Boolean).filter((s, i, a) => a.indexOf(s) === i).slice(0, max);
function mobileOf(raw) {
  const d = String(raw || '').replace(/[\s-]/g, '');
  if (/^\+[1-9][0-9]{6,14}$/.test(d)) return d;
  if (/^[6-9][0-9]{9}$/.test(d)) return '+91' + d;
  if (/^0[6-9][0-9]{9}$/.test(d)) return '+91' + d.slice(1);
  if (/^91[6-9][0-9]{9}$/.test(d)) return '+' + d;
  return '';
}
const realDate = (s) => /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const hashContact = (kind, value) => nodeCrypto.createHash('sha256').update('teacher-contact:' + kind + ':' + String(value).toLowerCase()).digest('hex').slice(0, 40);
const maskEmail = (e) => { const [a, b] = String(e).split('@'); return (a || '').slice(0, 2) + '***@' + (b || ''); };

// Checks the profile form. "partial" lets a later save send only some fields. Returns { ok, errors, clean }.
function checkProfile(v, { partial = false, nowYear = new Date().getUTCFullYear() } = {}) {
  v = v || {}; const errors = {}; const clean = {};
  const has = (k) => !partial || Object.prototype.hasOwnProperty.call(v, k);
  if (has('fullName')) { const n = str(v.fullName, 80); if (n.length < 2) errors.fullName = 'Enter your full name.'; clean.fullName = n; }
  if (has('mobile')) { const m = mobileOf(v.mobile); if (!m) errors.mobile = 'Enter a mobile number, for example +91 98300 12345.'; clean.mobile = m; }
  if (has('dateOfBirth')) { const d = str(v.dateOfBirth, 10); if (d && (!realDate(d) || Number(d.slice(0, 4)) > nowYear - 16 || Number(d.slice(0, 4)) < 1930)) errors.dateOfBirth = 'Enter a real date of birth.'; clean.dateOfBirth = errors.dateOfBirth ? '' : d; }
  if (has('gender')) { clean.gender = ['', 'female', 'male', 'other'].includes(v.gender) ? v.gender : ''; }
  for (const [k, max] of [['address', 240], ['university', 120], ['highestQualification', 100], ['specialization', 120], ['biography', 600], ['previousEmployment', 400], ['affiliations', 300], ['achievements', 400], ['training', 400], ['teachingQualifications', 200]]) if (has(k)) clean[k] = str(v[k], max);
  if (has('location')) { const l = v.location && typeof v.location === 'object' ? v.location : {}; clean.location = { state: str(l.state, 60), district: str(l.district, 60), locality: str(l.locality, 100) }; }
  if (has('subjects')) { clean.subjects = list(v.subjects, 30, 40); if (!clean.subjects.length) errors.subjects = 'Choose at least one subject.'; }
  if (has('classes')) { clean.classes = list(v.classes, 20, 40); if (!clean.classes.length) errors.classes = 'Choose at least one class.'; }
  if (has('languages')) clean.languages = list(v.languages, 10, 30);
  if (has('experienceYears')) { const e = v.experienceYears === '' || v.experienceYears == null ? null : Number(v.experienceYears); if (e !== null && (!Number.isInteger(e) || e < 0 || e > 60)) errors.experienceYears = 'Enter years of experience from 0 to 60.'; clean.experienceYears = e !== null && Number.isInteger(e) && e >= 0 && e <= 60 ? e : null; }
  if (has('modePreference')) { if (v.modePreference && !MODES.includes(v.modePreference)) errors.modePreference = 'Choose offline, online or both.'; clean.modePreference = MODES.includes(v.modePreference) ? v.modePreference : ''; }
  if (has('privateTuition')) clean.privateTuition = v.privateTuition === true;
  if (has('availability')) {
    const out = [];
    for (const s of (Array.isArray(v.availability) ? v.availability.slice(0, 14) : [])) {
      if (!s || !DAYS.includes(s.day) || !HHMM.test(s.from) || !HHMM.test(s.to) || s.from >= s.to) { errors.availability = 'Each slot needs a day and a start time before the end time.'; continue; }
      out.push({ day: s.day, from: s.from, to: s.to });
    }
    clean.availability = out;
  }
  if (has('emergencyContact')) {
    const e = v.emergencyContact && typeof v.emergencyContact === 'object' ? v.emergencyContact : {}; const m = e.mobile ? mobileOf(e.mobile) : '';
    if (e.mobile && !m) errors.emergencyContact = 'Emergency contact mobile is not valid.';
    clean.emergencyContact = { name: str(e.name, 80), mobile: m };
  }
  if (has('visibility')) {
    const out = {}; const src = v.visibility && typeof v.visibility === 'object' ? v.visibility : {};
    for (const k of SHAREABLE) out[k] = src[k] === true; // choosing "show" is an explicit tick; nothing is shown by default
    for (const k of NEVER_SHARED) if (src[k] === true) errors.visibility = 'That field can never be shown to others.';
    clean.visibility = out;
  }
  return { ok: Object.keys(errors).length === 0, errors, clean };
}

// Verified or self-declared (ECO042). Only a platform check can mark a field "verified"; everything the teacher types is self-declared.
function fieldStatus(profile, certs) {
  const proof = profile.proof || {}; const out = {};
  for (const k of FIELDS) out[k] = proof[k] === 'verified' ? 'verified' : 'self-declared';
  out.email = profile.emailVerified === true ? 'verified' : 'self-declared';
  out.mobile = profile.mobileVerified === true ? 'verified' : 'self-declared';
  out.auid = 'verified'; out.verificationStatus = 'verified';
  out.qualificationCertificates = (certs || []).some((c) => c.kind === 'qualification' && c.status === 'verified') ? 'verified' : 'self-declared';
  out.experienceCertificates = (certs || []).some((c) => c.kind === 'experience' && c.status === 'verified') ? 'verified' : 'self-declared';
  return out;
}

// Profile completion (ECO038): how many of the 30 sections have something in them, and which required ones are missing.
function completion(profile, certs) {
  const p = profile || {}; const c = certs || [];
  const filled = {
    fullName: !!p.fullName, photo: !!p.hasPhoto, dateOfBirth: !!p.dateOfBirth, gender: !!p.gender, mobile: !!p.mobile, email: !!p.email, address: !!p.address,
    location: !!(p.location && (p.location.state || p.location.district || p.location.locality)), highestQualification: !!p.highestQualification, university: !!p.university,
    teachingQualifications: !!p.teachingQualifications, subjects: !!(p.subjects && p.subjects.length), classes: !!(p.classes && p.classes.length), experienceYears: p.experienceYears != null,
    languages: !!(p.languages && p.languages.length), specialization: !!p.specialization, biography: !!p.biography, previousEmployment: !!p.previousEmployment,
    affiliations: !!p.affiliations, qualificationCertificates: c.some((x) => x.kind === 'qualification'), experienceCertificates: c.some((x) => x.kind === 'experience'),
    achievements: !!p.achievements, training: !!p.training, availability: !!(p.availability && p.availability.length), modePreference: !!p.modePreference,
    privateTuition: typeof p.privateTuition === 'boolean', verificationStatus: true, emergencyContact: !!(p.emergencyContact && p.emergencyContact.mobile),
    visibility: !!p.visibility, auid: !!p.auid };
  const done = FIELDS.filter((k) => filled[k]);
  const missingRequired = REQUIRED.filter((k) => !filled[k]);
  return { percent: Math.round(done.length * 100 / FIELDS.length), filled: done.length, total: FIELDS.length, missingRequired, ready: missingRequired.length === 0 };
}

// The minimal preview a centre sees (ECO043, AZ-022): the ID, name and verification status, plus only the fields the teacher ticked.
function previewOf(profile) {
  const p = profile || {}; const vis = p.visibility || {};
  const out = { auid: p.auid, fullName: p.fullName, verificationStatus: p.verificationStatus || 'unverified' };
  for (const k of SHAREABLE) if (vis[k] === true && p[k] !== undefined && !NEVER_SHARED.includes(k)) out[k] = p[k];
  return out;
}

const CERT_KINDS = ['qualification', 'experience', 'training'];
const CERT_TYPES = { pdf: 'application/pdf', jpeg: 'image/jpeg', png: 'image/png' };
function checkCertificate(d, maxBytes = 2 * 1024 * 1024) {
  const kind = CERT_KINDS.includes(d && d.kind) ? d.kind : '';
  if (!kind) return { error: 'Choose qualification, experience or training.' };
  const title = str(d.title, 100); if (title.length < 2) return { error: 'Give the certificate a title.' };
  const m = /^data:(application\/pdf|image\/jpeg|image\/png);base64,([A-Za-z0-9+/=]+)$/.exec(String(d.file || ''));
  if (!m) return { error: 'Upload a PDF, JPG or PNG file.' };
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 100 || buf.length > maxBytes) return { error: 'The file must be under ' + Math.round(maxBytes / 1048576) + ' MB.' };
  const head = buf.subarray(0, 5);
  const magic = m[1] === 'application/pdf' ? head.toString() === '%PDF-' : m[1] === 'image/png' ? head.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : head.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  if (!magic) return { error: 'That file is not a real ' + m[1].split('/')[1].toUpperCase() + ' file.' };
  return { kind, title, contentType: m[1], buf };
}

function makeTeacherRegApi({ db, gate, bucket, reserveAuid, HttpsError, logger, newEventId, now, requireAdmin, sendSms, clock = () => Date.now() }) {
  const need = (request, verified = true) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (verified && request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
    return request.auth.uid;
  };
  async function limit(uid, bucketName) {
    let r; try { r = await gate.takeRate('user:' + uid, bucketName); } catch { throw new HttpsError('unavailable', 'Try again in a minute.'); }
    if (!r.ok) throw new HttpsError('resource-exhausted', 'Too many attempts. Try again later.');
  }
  const profRef = (uid) => db.doc('teacherProfiles/' + uid);
  const certs = async (uid) => { const s = await db.collection('teacherProfiles/' + uid + '/certificates').get(); return s.docs.map((d) => ({ id: d.id, ...d.data() })); };
  const view = async (uid, p) => { const c = await certs(uid); return { profile: p, completion: completion(p, c), status: fieldStatus(p, c), certificates: c.map((x) => ({ id: x.id, kind: x.kind, title: x.title, status: x.status, contentType: x.contentType })) }; };

  // ECO031, ECO032, ECO033: free independent registration. Needs a verified email (code or link). Safe to repeat.
  async function register(request) {
    const uid = need(request); await limit(uid, 'teacher-reg');
    const email = String(request.auth.token.email || '').toLowerCase();
    const checked = checkProfile({ ...(request.data || {}).values, email }, { partial: true });
    // Name and mobile are the registration form. The rest of the profile is filled in afterwards.
    const errors = { ...checked.errors };
    for (const k of ['fullName', 'mobile']) if (!Object.prototype.hasOwnProperty.call(((request.data || {}).values || {}), k)) errors[k] = 'This field is required.';
    if (Object.keys(errors).length) throw new HttpsError('invalid-argument', Object.values(errors)[0], { errors });
    const keys = [hashContact('email', email), hashContact('mobile', checked.clean.mobile)];
    const now0 = now();
    const out = await db.runTransaction(async (tx) => {
      const [mine, ...taken] = await Promise.all([tx.get(profRef(uid)), ...keys.map((k) => tx.get(db.doc('teacherContacts/' + k)))]);
      if (mine.exists) return { created: false };
      // ECO044: a contact already held by another account is never merged by name. The person is told to sign in to that account.
      const other = taken.find((s) => s.exists && s.data().uid !== uid);
      if (other) return { duplicate: true, via: other.data().kind, hint: other.data().kind === 'email' ? maskEmail(email) : '' };
      tx.create(profRef(uid), { uid, fullName: checked.clean.fullName, mobile: checked.clean.mobile, email, emailVerified: true, mobileVerified: false, verificationStatus: (await db.doc('teacherVerification/' + uid).get().then((v) => (v.exists && v.data().status === 'verified' ? 'verified' : 'unverified')).catch(() => 'unverified')) /* Batch 28: keep an earlier verification */, proof: {},
        subjects: [], classes: [], visibility: {}, hasPhoto: false, status: 'active', createdAt: now0, updatedAt: now0 });
      keys.forEach((k, i) => tx.create(db.doc('teacherContacts/' + k), { uid, kind: i === 0 ? 'email' : 'mobile', createdAt: now0 }));
      tx.create(db.doc('teacherProfiles/' + uid + '/audit/' + newEventId('A')), { actor: uid, action: 'teacher-registered', at: now0 });
      return { created: true };
    });
    if (out.duplicate) throw new HttpsError('already-exists', 'An AZIZ teacher account already exists for this ' + out.via + '. Sign in to that account or reset its password instead of creating a new one.', { reason: 'duplicate-contact' });
    const id = await reserveAuid({ db, uid, type: 'teacher', subject: uid, now });
    await profRef(uid).set({ auid: id.auid }, { merge: true });
    return { created: out.created, auid: id.auid };
  }

  async function get(request) {
    const uid = need(request, false); await limit(uid, 'teacher-reg');
    const s = await profRef(uid).get();
    if (!s.exists) return { registered: false };
    return { registered: true, ...(await view(uid, s.data())) };
  }

  // ECO037 to ECO040, ECO043: the teacher edits their own profile. Verification fields and ID cannot be set from here.
  async function save(request) {
    const uid = need(request); await limit(uid, 'teacher-reg');
    const d = request.data || {}; const values = { ...(d.values || {}) };
    for (const k of ['email', 'auid', 'verificationStatus', 'photo', 'qualificationCertificates', 'experienceCertificates', 'previousEmployment_verified']) delete values[k];
    const checked = checkProfile(values, { partial: true });
    if (!checked.ok) throw new HttpsError('invalid-argument', Object.values(checked.errors)[0], { errors: checked.errors });
    const ref = profRef(uid); const s = await ref.get();
    if (!s.exists) throw new HttpsError('failed-precondition', 'Register as a teacher first.');
    const patch = { ...checked.clean, updatedAt: now() };
    // A changed mobile number is unverified again, and so is any earlier proof for the fields the teacher changed.
    if (patch.mobile && patch.mobile !== s.data().mobile) { patch.mobileVerified = false; }
    const proof = { ...(s.data().proof || {}) }; let lost = false;
    for (const k of Object.keys(checked.clean)) if (proof[k]) { delete proof[k]; lost = true; }
    if (lost) patch.proof = proof;
    await ref.set(patch, { merge: true });
    await ref.collection('audit').doc(newEventId('A')).set({ actor: uid, action: 'profile-saved', fields: Object.keys(checked.clean), at: now() });
    return view(uid, { ...s.data(), ...patch });
  }

  // ECO041: certificate upload. The file goes to private storage; only its owner can fetch it through teacherCertificateGet.
  async function certAdd(request) {
    const uid = need(request); await limit(uid, 'teacher-cert');
    const s = await profRef(uid).get(); if (!s.exists) throw new HttpsError('failed-precondition', 'Register as a teacher first.');
    const c = checkCertificate(request.data);
    if (c.error) throw new HttpsError('invalid-argument', c.error);
    const existing = await certs(uid);
    if (existing.length >= 20) throw new HttpsError('resource-exhausted', 'You can keep up to 20 certificates.');
    const id = 'CT-' + nodeCrypto.randomBytes(5).toString('hex').toUpperCase();
    const path = 'teacherCerts/' + uid + '/' + id;
    await bucket().file(path).save(c.buf, { contentType: c.contentType, resumable: false });
    await db.doc('teacherProfiles/' + uid + '/certificates/' + id).set({ kind: c.kind, title: c.title, contentType: c.contentType, bytes: c.buf.length, path, status: 'self-declared', createdAt: now() });
    return { id };
  }
  async function certGet(request) {
    const uid = need(request, false); await limit(uid, 'teacher-cert');
    const id = String((request.data || {}).id || '');
    if (!/^CT-[A-F0-9]{10}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown certificate.');
    const s = await db.doc('teacherProfiles/' + uid + '/certificates/' + id).get(); // the path is built from the caller's own id, so another teacher's file can never be reached
    if (!s.exists) throw new HttpsError('not-found', 'Unknown certificate.');
    const [buf] = await bucket().file(s.data().path).download();
    return { title: s.data().title, contentType: s.data().contentType, data: buf.toString('base64') };
  }
  async function certRemove(request) {
    const uid = need(request, false); const id = String((request.data || {}).id || '');
    if (!/^CT-[A-F0-9]{10}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown certificate.');
    const ref = db.doc('teacherProfiles/' + uid + '/certificates/' + id); const s = await ref.get();
    if (!s.exists) throw new HttpsError('not-found', 'Unknown certificate.');
    await bucket().file(s.data().path).delete().catch(() => {});
    await ref.delete();
    return { ok: true };
  }

  // ECO044: before registering, the page asks whether this contact already belongs to a teacher account. It answers only yes or no and a masked hint, and only for the signed-in person's own email and mobile.
  async function linkCheck(request) {
    const uid = need(request, false); await limit(uid, 'teacher-reg');
    const email = String(request.auth.token.email || '').toLowerCase(); const m = mobileOf((request.data || {}).mobile);
    const found = [];
    for (const [kind, value] of [['email', email], ['mobile', m]]) {
      if (!value) continue; const s = await db.doc('teacherContacts/' + hashContact(kind, value)).get();
      if (s.exists && s.data().uid !== uid) found.push({ kind, hint: kind === 'email' ? maskEmail(value) : '' });
    }
    return { existing: found.length > 0, matches: found };
  }
  // Profile photo: a small PNG or JPEG kept in private storage. The profile only records that one exists.
  async function photoSet(request) {
    const uid = need(request); await limit(uid, 'teacher-cert');
    const m = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/.exec(String((request.data || {}).file || ''));
    if (!m) throw new HttpsError('invalid-argument', 'Choose a PNG or JPEG picture.');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 100 || buf.length > 400 * 1024) throw new HttpsError('invalid-argument', 'The photo must be under 400 KB.');
    const ok = m[1] === 'png' ? buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) : buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
    if (!ok) throw new HttpsError('invalid-argument', 'That file is not a real picture.');
    const s = await profRef(uid).get(); if (!s.exists) throw new HttpsError('failed-precondition', 'Register as a teacher first.');
    await bucket().file('teacherPhotos/' + uid).save(buf, { contentType: 'image/' + m[1], resumable: false });
    await profRef(uid).set({ hasPhoto: true, updatedAt: now() }, { merge: true });
    return { ok: true };
  }

  // ECO042: only a platform administrator can mark a teacher or one certificate verified. Typing a value never does it.
  async function verify(request) {
    const admin = await requireAdmin(request); const d = request.data || {};
    const uid = String(d.uid || ''); if (!uid || uid.includes('/')) throw new HttpsError('invalid-argument', 'Unknown teacher.');
    const ref = profRef(uid); const s = await ref.get(); if (!s.exists) throw new HttpsError('not-found', 'Unknown teacher.');
    const patch = { updatedAt: now() };
    if (['unverified', 'pending', 'verified'].includes(d.status)) patch.verificationStatus = d.status;
    if (Array.isArray(d.fields)) { const proof = { ...(s.data().proof || {}) }; for (const k of d.fields) if (FIELDS.includes(k) && !['auid', 'email', 'mobile'].includes(k)) proof[k] = 'verified'; patch.proof = proof; }
    if (typeof d.mobileVerified === 'boolean') patch.mobileVerified = d.mobileVerified;
    if (d.certificateId && /^CT-[A-F0-9]{10}$/.test(d.certificateId)) await db.doc('teacherProfiles/' + uid + '/certificates/' + d.certificateId).set({ status: d.certificateStatus === 'rejected' ? 'rejected' : 'verified', reviewedAt: now() }, { merge: true });
    await ref.set(patch, { merge: true });
    await ref.collection('audit').doc(newEventId('A')).set({ actor: (admin && admin.uid) || 'admin', action: 'teacher-verification', status: d.status || '', at: now() });
    return { ok: true };
  }
  // The minimal preview for an exact teacher AZIZ ID. It does no sign-in check of its own: teachersearch.js decides who may ask, and nobody else can call this.
  // Returns null for an unknown, retired or non-teacher ID, so all three look the same from outside.
  async function lookupPreview(auid) {
    const reg = await db.doc('auidRegistry/' + auid).get();
    if (!reg.exists || reg.data().type !== 'teacher' || reg.data().status !== 'active') return null;
    const uid0 = reg.data().uid; const p = await profRef(uid0).get();
    // Batch 9d: the picture. The teacher profile photo when the teacher chose to share it; otherwise the photo on their tuition profile card.
    const tuitionPhoto = async () => {
      try {
        const mem = await db.collection('memberships').where('uid', '==', uid0).limit(10).get();
        for (const m of mem.docs) { const x = m.data(); if (x.status !== 'active' || x.role !== 'owner' || typeof x.tenantId !== 'string') continue;
          const ph = await db.doc('institutions/' + x.tenantId + '/config/studioPhoto').get(); const u = ph.exists ? String(ph.data().dataUrl || '') : '';
          if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u) && u.length < 1100000) return u; }
      } catch { /* no tuition photo */ }
      return '';
    };
    if (p.exists) {
      const out = previewOf(p.data()); delete out.photo;
      try { const v = await db.doc('teacherVerification/' + uid0).get(); if (v.exists && v.data().status === 'verified') out.verificationStatus = 'verified'; } catch { /* keep the profile's mark */ }
      if (p.data().visibility && p.data().visibility.photo === true && p.data().hasPhoto) {
        try { const [buf] = await bucket().file('teacherPhotos/' + uid0).download(); const png = buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])); out.photoUrl = 'data:image/' + (png ? 'png' : 'jpeg') + ';base64,' + buf.toString('base64'); } catch { /* no picture stored */ }
      }
      if (!out.photoUrl && !(p.data().visibility && p.data().visibility.photo === false)) { const t = await tuitionPhoto(); if (t) out.photoUrl = t; }
      return out;
    }
    // Batch 9: an ID issued with a tuition account (the teacher has not filled the universal teacher profile yet) is still found.
    // Only the ID and a name are shown; the teacher completes the short teacher profile at /teacher before accepting.
    try {
      const mem = await db.collection('memberships').where('uid', '==', reg.data().uid).limit(10).get();
      for (const m of mem.docs) {
        const x = m.data(); if (x.status !== 'active' || x.role !== 'owner' || typeof x.tenantId !== 'string') continue;
        const inst = await db.doc('institutions/' + x.tenantId).get(); if (!inst.exists || !['tuition', 'coaching'].includes(inst.data().type)) continue;
        const i = inst.data(); const pr = i.profile || {};
        const name = String(pr.ownerName || pr.fullName || pr.teacherName || i.ownerName || i.name || '').trim().slice(0, 80);
        if (name) { let vs = 'unverified'; try { const v = await db.doc('teacherVerification/' + uid0).get(); if (v.exists && v.data().status === 'verified') vs = 'verified'; else if (v.exists && v.data().status === 'pending') vs = 'pending'; } catch { vs = 'unverified'; }
          const out = { auid, fullName: name, verificationStatus: vs, profilePending: true }; const t = await tuitionPhoto(); if (t) out.photoUrl = t; return out; }
      }
    } catch { /* not a tuition owner */ }
    return null;
  }

  // ECO033: mobile ownership. A 6-digit code goes to the teacher's saved mobile number. It is stored only as a hash, lasts 10 minutes, allows 5 wrong tries, and at most 5 codes an hour (one a minute).
  // The code can only be asked for the mobile saved on the profile, and it stops working if that number changes. Delivery uses the platform's SMS provider; until one is set up the call says so and nothing is marked verified.
  const hashCode = (uid, mobile, code) => nodeCrypto.createHmac('sha256', 'teacher-mobile:' + uid + ':' + mobile).update(String(code)).digest('hex');
  const sameHash = (a, b) => { const x = Buffer.from(String(a), 'hex'); const y = Buffer.from(String(b), 'hex'); return x.length === y.length && x.length > 0 && nodeCrypto.timingSafeEqual(x, y); };
  async function mobileSend(request) {
    const uid = need(request); await limit(uid, 'teacher-reg');
    const s = await profRef(uid).get(); if (!s.exists) throw new HttpsError('failed-precondition', 'Register as a teacher first.');
    if (s.data().mobileVerified === true) return { status: 'verified' };
    const mobile = s.data().mobile; const t = clock(); const ref = db.doc('teacherMobileCodes/' + uid); const code = String(nodeCrypto.randomInt(0, 1000000)).padStart(6, '0');
    const decision = await db.runTransaction(async (tx) => {
      const old = await tx.get(ref); const sends = ((old.exists ? old.data().sends : []) || []).filter((x) => t - x < 3600000);
      const last = sends.length ? Math.max(...sends) : 0;
      if (last && t - last < 60000) return { ok: false, status: 'wait', seconds: Math.ceil((60000 - (t - last)) / 1000) };
      if (sends.length >= 5) return { ok: false, status: 'limit' };
      return { ok: true, sends: [...sends, t] };
    });
    if (!decision.ok) return { status: decision.status, seconds: decision.seconds || 0 };
    const sent = await sendSms({ to: mobile, text: code + ' is your AZIZ verification code. It works for 10 minutes. Do not share it with anyone.' });
    if (!sent || !sent.ok) return { status: sent && sent.hint ? 'not-configured' : 'failed' };
    await ref.set({ hash: hashCode(uid, mobile, code), mobile, expiresAtMs: t + 600000, wrong: 0, sends: decision.sends });
    return { status: 'sent', seconds: 60 };
  }
  async function mobileVerify(request) {
    const uid = need(request); await limit(uid, 'teacher-reg');
    const code = String((request.data || {}).code || '').trim();
    if (!/^[0-9]{6}$/.test(code)) throw new HttpsError('invalid-argument', 'Enter the 6-digit code from the message.');
    const s = await profRef(uid).get(); if (!s.exists) throw new HttpsError('failed-precondition', 'Register as a teacher first.');
    const ref = db.doc('teacherMobileCodes/' + uid); const t = clock();
    const outcome = await db.runTransaction(async (tx) => {
      const c = await tx.get(ref);
      if (!c.exists || c.data().expiresAtMs < t || c.data().mobile !== s.data().mobile) return 'expired';
      const d = c.data(); if (d.wrong >= 5) return 'locked';
      if (!sameHash(d.hash, hashCode(uid, d.mobile, code))) { tx.update(ref, { wrong: d.wrong + 1 }); return d.wrong + 1 >= 5 ? 'locked' : 'wrong'; }
      return 'ok';
    });
    if (outcome === 'expired') throw new HttpsError('failed-precondition', 'That code has expired. Ask for a new one.');
    if (outcome === 'locked') throw new HttpsError('resource-exhausted', 'Too many wrong codes. Ask for a new code.');
    if (outcome === 'wrong') throw new HttpsError('invalid-argument', 'That code is not right. Check the message and try again.');
    await ref.delete();
    await profRef(uid).set({ mobileVerified: true, updatedAt: now() }, { merge: true });
    await profRef(uid).collection('audit').doc(newEventId('A')).set({ actor: uid, action: 'mobile-verified', at: now() });
    return { verified: true };
  }
  return { register, get, save, certAdd, certGet, certRemove, linkCheck, photoSet, verify, lookupPreview, mobileSend, mobileVerify };
}

module.exports = { FIELDS, REQUIRED, SHAREABLE, NEVER_SHARED, ALWAYS_SHOWN, checkProfile, completion, fieldStatus, previewOf, checkCertificate, hashContact, mobileOf, makeTeacherRegApi };
