'use strict';
// AZIZ One Mark 04 Phase 15 (ECO211 to ECO225): scoped device tokens, alert routing and server-side staff attendance (QR, selfie, fingerprint contract).
// The attendance writes use the school's EXISTING records, so the website sees them at once (ECO225):
//   schools/{id}/settings/location   lat, lng, radiusM, maxAccuracyM, tzMinutes, qrRequired, selfieRequired
//   schools/{id}/settings/qrCode     code, prev, at     (code valid 150 s, the one before it 60 s after a new one)
//   schools/{id}/settings/shift      start, end, graceMin, breakMin
//   schools/{id}/staffCheckins/{date}_{uid}_{in|out}  and  staffSelfies/{same id}
// New: teacherDevices/{uid}/tokens/{hash} now carries scopeIds[] and revoked (ECO211). Nothing else is new.
const nodeCrypto = require('crypto');
const { makeBase } = require('./mark4common');
const FEATURES = require('./plan-features.json');

const PLAN_ORDER = ['light', 'starter', 'elite', 'growth'];
// Feature numbers of the Master Blueprint: 128 selfie with GPS, 129 QR, 131 selfie liveness, 130 geofencing. Hardware fingerprint is a separate quotation (PRC068).
const METHOD_FEATURE = { qr: 129, selfie: 128, fingerprint: 128 };
// Lowest plan that has a feature: the plan list names it, or (when no plan names it) Elite gets it.
function lowestPlan(id) { return FEATURES.light.includes(id) ? 'light' : FEATURES.starter.includes(id) ? 'starter' : FEATURES.growth.includes(id) ? 'growth' : 'elite'; }
const planAllows = (plan, id) => PLAN_ORDER.indexOf(String(plan || '')) >= PLAN_ORDER.indexOf(lowestPlan(id)) && PLAN_ORDER.includes(String(plan || ''));

// Same flat-earth distance as the database rule, so the two never disagree.
function distanceM(loc, lat, lng) {
  const x = loc.lat * Math.PI / 180; const c = Math.cos(x); const dy = (lat - loc.lat) * 111320; const dx = (lng - loc.lng) * 111320 * c; return Math.sqrt(dx * dx + dy * dy);
}
const dayOf = (loc, ms) => new Date(ms + (loc.tzMinutes || 0) * 60000).toISOString().slice(0, 10);
const minutesOf = (loc, ms) => { const d = new Date(ms + (loc.tzMinutes || 0) * 60000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const hm = (s) => Number(String(s).slice(0, 2)) * 60 + Number(String(s).slice(3, 5));
const QR = /^[A-HJ-NP-Z2-9]{8}$/;
function qrValid(q, code, nowMs) {
  if (typeof code !== 'string' || !QR.test(code) || !q) return false; const at = q.at && q.at.toMillis ? q.at.toMillis() : Number(q.at || 0);
  return (code === q.code && nowMs < at + 150000) || (code === (q.prev || '') && nowMs < at + 60000);
}
// ECO219: time and place against the school's own policy. Returns a reason when it must be refused.
function timeProblem(shift, loc, nowMs, kind) {
  if (!shift || !shift.start || !shift.end) return '';
  const m = minutesOf(loc, nowMs); const s = hm(shift.start); const e = hm(shift.end);
  if (kind === 'in' && (m < s - 180 || m > e)) return 'Check-in is open from 3 hours before the shift starts until it ends (' + shift.start + ' to ' + shift.end + ').';
  if (kind === 'out' && m < s) return 'Check-out opens when the shift starts (' + shift.start + ').';
  return '';
}
// ECO220: the contract a fingerprint reader must meet. The reader (or its vendor service) sends { deviceId, templateId, ts, sig } where
// sig = HMAC-SHA256(secret, deviceId|templateId|ts) in hex. The school registers the device and maps each templateId to a teacher.
function fingerprintOk(ev, device, nowMs) {
  if (!ev || !device || typeof ev.sig !== 'string' || !/^[0-9a-f]{64}$/.test(ev.sig)) return { ok: false, reason: 'The fingerprint reading was not valid.' };
  if (!Number.isInteger(ev.ts) || Math.abs(nowMs - ev.ts) > 120000) return { ok: false, reason: 'The fingerprint reading is too old. Try again.' };
  const want = nodeCrypto.createHmac('sha256', String(device.secret || '')).update(ev.deviceId + '|' + ev.templateId + '|' + ev.ts).digest('hex');
  const a = Buffer.from(want); const b = Buffer.from(ev.sig);
  return a.length === b.length && nodeCrypto.timingSafeEqual(a, b) ? { ok: true, uid: device.map && device.map[ev.templateId] } : { ok: false, reason: 'The fingerprint reading was not valid.' };
}
const FALLBACK = 'Fingerprint attendance is not available for this school right now. Use the QR code or selfie check-in instead, or ask the owner to record it by hand.'; // ECO222

function makeAttendanceApi({ db, gate, HttpsError, logger, Timestamp, clock = () => Date.now() }) {
  const base = makeBase({ db, gate, HttpsError, clock });
  const SCHOOL = /^[A-Za-z0-9_-]{3,60}$/;

  // ECO211: register a device for the signed-in account, for the workspaces they hold right now.
  async function deviceScope(request) {
    const uid = base.needUser(request); const d = request.data || {}; await base.limit('user:' + uid, 'teacher-device');
    if (d.action === 'list') { const q = await db.collection('teacherDevices/' + uid + '/tokens').limit(20).get(); return { devices: q.docs.map((x) => ({ id: x.id, scopeIds: x.data().scopeIds || [], revoked: x.data().revoked === true, atMs: x.data().atMs || 0 })) }; }
    if (d.action === 'revoke') { const id = String(d.id || ''); if (!/^[0-9a-f]{40}$/.test(id)) throw new HttpsError('invalid-argument', 'Unknown device.'); const ref = db.doc('teacherDevices/' + uid + '/tokens/' + id); const s = await ref.get(); if (!s.exists) throw new HttpsError('not-found', 'Unknown device.'); await ref.update({ revoked: true, revokedMs: clock() }); return { ok: true }; }
    const t = d.token; if (typeof t !== 'string' || t.length < 20 || t.length > 4096 || /\s/.test(t)) throw new HttpsError('invalid-argument', 'That device code is not valid.');
    const places = await base.livePlaces(uid); const ids = (Array.isArray(d.scopeIds) ? d.scopeIds : []).map(String).filter((s, i, a) => a.indexOf(s) === i).slice(0, 20);
    for (const id of ids) if (!places.has(id)) throw new HttpsError('permission-denied', 'You do not work at one of those places.');
    const key = nodeCrypto.createHash('sha256').update(t).digest('hex').slice(0, 40);
    await db.doc('teacherDevices/' + uid + '/tokens/' + key).set({ token: t, scopeIds: ids, revoked: false, atMs: clock() }); return { ok: true, id: key, scopeIds: ids };
  }
  // ECO212, ECO224: which tokens may receive an alert. An alert for a workplace goes only to devices registered for it, and only while the teacher still works there.
  async function routeTokens(uid, scopeId) {
    const q = await db.collection('teacherDevices/' + uid + '/tokens').limit(20).get(); let docs = q.docs.filter((x) => x.data().revoked !== true);
    if (!scopeId) return docs;
    if (!(await base.livePlaces(uid)).has(scopeId)) return [];
    return docs.filter((x) => (x.data().scopeIds || []).includes(scopeId));
  }

  async function mark(request) {
    const uid = base.needUser(request); const d = request.data || {}; await base.limit('user:' + uid, 'teacher-attendance');
    const schoolId = String(d.schoolId || ''); if (!SCHOOL.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const kind = d.kind; if (!['in', 'out'].includes(kind)) throw new HttpsError('invalid-argument', 'Choose check-in or check-out.');
    const method = d.method; if (!METHOD_FEATURE[method]) throw new HttpsError('invalid-argument', 'Choose QR, selfie or fingerprint.');
    // ECO215, ECO221: a school (not a centre), an active teacher there, and a plan that includes the method.
    const places = await base.livePlaces(uid); const memb = await db.doc('schools/' + schoolId + '/members/' + uid).get();
    const here = places.get(schoolId);
    if (!(here && here.scope === 'school') && !(memb.exists && memb.data().active === true && memb.data().role === 'teacher')) throw new HttpsError('permission-denied', 'You are not a teacher at this school.');
    if (memb.exists && (memb.data().active !== true || memb.data().role !== 'teacher')) throw new HttpsError('permission-denied', 'You are not a teacher at this school.');
    const [school, bill, locS, shiftS] = await Promise.all([db.doc('schools/' + schoolId).get(), db.doc('schools/' + schoolId + '/billing/main').get(), db.doc('schools/' + schoolId + '/settings/location').get(), db.doc('schools/' + schoolId + '/settings/shift').get()]);
    if (!school.exists) throw new HttpsError('not-found', 'Unknown school.');
    const b = bill.exists ? bill.data() : {}; if (['suspended', 'cancelled'].includes(b.status)) throw new HttpsError('failed-precondition', 'This school account is not active.');
    if (!planAllows(b.plan, METHOD_FEATURE[method])) throw new HttpsError('failed-precondition', 'This school\'s plan does not include ' + (method === 'qr' ? 'QR' : method === 'selfie' ? 'selfie' : 'fingerprint') + ' attendance.');
    if (!locS.exists) throw new HttpsError('failed-precondition', 'The school has not set its attendance location yet.');
    const loc = locS.data(); const now = clock(); const date = dayOf(loc, now); const id = date + '_' + uid + '_' + kind;
    const ref = db.doc('schools/' + schoolId + '/staffCheckins/' + id);
    const problem = timeProblem(shiftS.exists ? shiftS.data() : null, loc, now, kind); if (problem) throw new HttpsError('failed-precondition', problem);
    // ECO216: the same check-in twice, or a check-out with no check-in, is refused; the first record stands.
    if ((await ref.get()).exists) return { ok: true, duplicate: true, id, date, kind };
    if (kind === 'out' && !(await db.doc('schools/' + schoolId + '/staffCheckins/' + date + '_' + uid + '_in').get()).exists) throw new HttpsError('failed-precondition', 'Check in first.');
    const rec = { staffUid: uid, date, kind, at: Timestamp.fromMillis(now), status: 'verified' };
    if (method === 'fingerprint') {
      const ev = d.fingerprint || {}; const dev = typeof ev.deviceId === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(ev.deviceId) ? await db.doc('schools/' + schoolId + '/biometricDevices/' + ev.deviceId).get() : null;
      if (!dev || !dev.exists || dev.data().active !== true) throw new HttpsError('failed-precondition', FALLBACK);
      const r = fingerprintOk(ev, dev.data(), now); if (!r.ok) throw new HttpsError('permission-denied', r.reason); if (r.uid !== uid) throw new HttpsError('permission-denied', 'That fingerprint does not belong to you.');
      rec.method = 'fingerprint';
      return write(ref, rec, id, schoolId, uid, date, kind, null);
    }
    // Position (ECO219): too far is refused; weak GPS goes to the owner for review, exactly as the website does.
    const lat = d.lat; const lng = d.lng; const acc = d.accuracy;
    if (typeof lat !== 'number' || typeof lng !== 'number' || typeof acc !== 'number' || !(acc >= 0) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new HttpsError('invalid-argument', 'Location is missing. Turn on location and try again.');
    if (acc > loc.maxAccuracyM) { rec.status = 'review'; rec.reason = 'gps-weak'; rec.lat = lat; rec.lng = lng; rec.accuracy = acc; }
    else if (distanceM(loc, lat, lng) > loc.radiusM) throw new HttpsError('failed-precondition', 'You are outside the school\'s check-in area.');
    else { rec.lat = lat; rec.lng = lng; rec.accuracy = acc; }
    if (method === 'qr' || loc.qrRequired === true || typeof d.qr === 'string') {
      const q = await db.doc('schools/' + schoolId + '/settings/qrCode').get();
      if (!qrValid(q.exists ? q.data() : null, d.qr, now)) { if (method === 'qr' || loc.qrRequired === true) throw new HttpsError('permission-denied', 'That QR code is not valid or has expired. Scan the code on the school screen again.'); }
      else rec.qr = d.qr;
    }
    let selfie = null;
    if (method === 'selfie' || loc.selfieRequired === true) {
      const p = d.selfie; if (typeof p !== 'string' || p.length > 40000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(p)) throw new HttpsError('invalid-argument', 'Take a live selfie (a small JPEG) to check in.');
      if (d.consent !== true) throw new HttpsError('failed-precondition', 'Agree to the selfie being kept for attendance first.'); // ECO218
      selfie = { staffUid: uid, date, kind, photo: p, at: Timestamp.fromMillis(now) }; if (d.liveness === 'moved' || d.liveness === 'still') selfie.liveness = d.liveness;
    }
    return write(ref, rec, id, schoolId, uid, date, kind, selfie);
  }
  async function write(ref, rec, id, schoolId, uid, date, kind, selfie) {
    if (selfie) await db.doc('schools/' + schoolId + '/staffSelfies/' + id).set(selfie); // before the check-in, as the website does; private to the owner and principal
    try { await ref.create(rec); } catch (error) { if (error && (error.code === 6 || error.code === 'already-exists')) return { ok: true, duplicate: true, id, date, kind }; throw error; }
    return { ok: true, duplicate: false, id, date, kind, status: rec.status };
  }
  // ECO225: the teacher's own recent check-ins, from the very records the website shows.
  async function list(request) {
    const uid = base.needUser(request); const schoolId = String((request.data || {}).schoolId || ''); if (!SCHOOL.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    if (!(await base.livePlaces(uid)).has(schoolId)) throw new HttpsError('permission-denied', 'You are not a teacher at this school.');
    const q = await db.collection('schools/' + schoolId + '/staffCheckins').where('staffUid', '==', uid).limit(60).get();
    return { checkins: q.docs.map((x) => ({ id: x.id, date: x.data().date, kind: x.data().kind, status: x.data().status, atMs: x.data().at && x.data().at.toMillis ? x.data().at.toMillis() : 0 })).sort((a, b) => b.atMs - a.atMs) };
  }
  return { deviceScope, routeTokens, mark, list };
}
module.exports = { planAllows, lowestPlan, distanceM, qrValid, timeProblem, fingerprintOk, FALLBACK, makeAttendanceApi };
