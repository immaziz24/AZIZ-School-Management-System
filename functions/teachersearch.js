'use strict';
// AZIZ One Mark 02 Phase 05: finding one teacher by their exact AZIZ ID (ECO061 to ECO075).
// Who may ask: an owner of a coaching centre or tuition (institutionTeacherLookup) or an owner or principal of a school (schoolTeacherLookup).
// What comes back: the minimal preview only (name, ID, verification status, plus fields the teacher chose to show).
// 25 Dec 2026 (owner's decision): besides the exact AZIZ ID, an owner may also search by name (a list of at most 20 small previews),
// or by an exact full mobile number or email address. A teacher whose profile says visibility.findable === false is found by ID only.
// Collections written (Functions only): teacherLookups (one line per lookup), lookupStats (recent misses per person), lookupAlerts (suspicious patterns).
const A = require('./auid');

const MISS_WINDOW_MS = 10 * 60000; const MISS_ALERT_AT = 5; const ALERT_EVERY_MS = 3600000;

// ECO062, ECO071: exactly one string of the right shape. Lists, wildcards, partial IDs and anything else are refused before any lookup.
function readAuid(raw) {
  if (typeof raw !== 'string') return { error: 'Enter one AZIZ ID.' };
  const v = raw.trim().toUpperCase();
  if (v.length !== 12) return { error: 'An AZIZ ID has 12 characters, for example TCH7K2M9QXA.' };
  if (!/^[A-Z0-9]+$/.test(v)) return { error: 'An AZIZ ID has only letters and numbers.' };
  if (!A.isAuid(v)) return { error: 'That is not a valid AZIZ ID.' };
  if (A.typeOf(v) !== 'teacher') return { error: 'Enter a teacher ID. It starts with TCH.' };
  return { auid: v };
}

// What kind of search the text is: an AZIZ ID, an email, a mobile number (10 digits, +91 allowed) or a name (at least 3 letters).
function readQuery(raw) {
  if (typeof raw !== 'string') return { error: 'Type an AZIZ ID, a name, a mobile number or an email.' };
  const v = raw.trim().slice(0, 80);
  if (/^tch/i.test(v) && v.replace(/\s/g, '').length === 12) return { kind: 'auid', value: v.replace(/\s/g, '') };
  if (v.includes('@')) return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? { kind: 'email', value: v.toLowerCase() } : { error: 'Type the full email address.' };
  const digits = v.replace(/[\s()+-]/g, '');
  if (/^\d+$/.test(digits)) { const ten = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits.length === 11 && digits.startsWith('0') ? digits.slice(1) : digits; return /^[6-9]\d{9}$/.test(ten) ? { kind: 'mobile', value: ten } : { error: 'Type the full 10-digit mobile number.' }; }
  const name = v.toLowerCase().replace(/[^\p{L}\s.'-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (name.replace(/[^\p{L}]/gu, '').length < 3) return { error: 'Type at least 3 letters of the name.' };
  return { kind: 'name', value: name };
}
const tenOf = (m) => { const d = String(m || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };

function makeTeacherSearchApi({ db, gate, requireMember, HttpsError, logger, newEventId, now, lookupPreview, getAuth, clock = () => Date.now() }) {
  // ECO070: the allowance is used up before the ID is looked at, so wrong guesses count too. If the counter fails, nothing is looked up.
  async function limit(uid) {
    let r; try { r = await gate.takeRate('user:' + uid, 'teacher-lookup'); } catch { throw new HttpsError('unavailable', 'Could not check just now. Try again in a minute.'); }
    if (!r.ok) { const m = Math.max(1, Math.ceil((r.retryAfterMs || 60000) / 60000)); throw new HttpsError('resource-exhausted', 'Too many ID checks. Try again in about ' + m + ' minute' + (m === 1 ? '' : 's') + '.'); }
  }
  // ECO072: wrong or unknown IDs in quick succession look like guessing. Recorded, and one alert an hour per person is raised.
  async function noteMiss(uid, scope, scopeId) {
    try {
      const t = clock(); const ref = db.doc('lookupStats/' + uid); const s = await ref.get(); const old = s.exists ? s.data() : {};
      const misses = (old.misses || []).filter((x) => t - x < MISS_WINDOW_MS).concat(t);
      const patch = { misses, updatedAtMs: t };
      if (misses.length >= MISS_ALERT_AT && t - (old.lastAlertMs || 0) > ALERT_EVERY_MS) {
        patch.lastAlertMs = t;
        await db.doc('lookupAlerts/' + newEventId('LA')).set({ actor: uid, scope, scopeId, misses: misses.length, windowMinutes: MISS_WINDOW_MS / 60000, atMs: t, status: 'open' });
        logger.warn('Suspicious teacher lookups', { actor: uid, scope, misses: misses.length });
      }
      await ref.set(patch, { merge: true });
    } catch (error) { logger.warn('Lookup tracking failed'); }
  }
  // Search by name, mobile or email. Candidates are every teacher AZIZ ID (auidOwners), with the name, email and mobile from the
  // teacher profile and the sign-in account. Names missing from both come from the preview (tuition owners without a profile).
  async function centreMobiles(uid) {
    const out = [];
    try {
      const mem = await db.collection('memberships').where('uid', '==', uid).limit(10).get();
      for (const m of mem.docs) {
        const x = m.data(); if (x.status !== 'active' || x.role !== 'owner' || typeof x.tenantId !== 'string') continue;
        const [inst, studio] = await db.getAll(db.doc('institutions/' + x.tenantId), db.doc('institutions/' + x.tenantId + '/config/studio'));
        const pr = inst.exists ? (inst.data().profile || {}) : {}; const pro = studio.exists ? ((studio.data() || {}).pro || {}) : {};
        for (const v of [pr.mobile, pr.whatsapp, pro.mobile, pro.whatsapp]) { const t = tenOf(v); if (t) out.push(t); }
      }
    } catch { /* not a centre owner */ }
    return out;
  }
  async function search(q) {
    const owners = await db.collection('auidOwners').where('type', '==', 'teacher').limit(5000).get();
    const cands = owners.docs.map((d) => d.data()).filter((x) => typeof x.uid === 'string' && typeof x.auid === 'string');
    const profs = new Map(); const users = new Map();
    for (let i = 0; i < cands.length; i += 100) {
      const part = cands.slice(i, i + 100);
      try { const snaps = await db.getAll(...part.map((c) => db.doc('teacherProfiles/' + c.uid))); for (const sn of snaps) if (sn.exists) profs.set(sn.id, sn.data()); } catch { /* profiles optional */ }
      if (getAuth) { try { const r = await getAuth().getUsers(part.map((c) => ({ uid: c.uid }))); for (const u of r.users) users.set(u.uid, u); } catch { /* accounts optional */ } }
    }
    const hits = []; let previews = 0;
    for (const c of cands) {
      const p = profs.get(c.uid) || {}; const u = users.get(c.uid) || {};
      if (p.visibility && p.visibility.findable === false) continue; // the teacher chose to be found by ID only
      if (p.status && p.status !== 'active') continue;
      let ok = false;
      if (q.kind === 'email') ok = [p.email, u.email].some((e) => String(e || '').toLowerCase() === q.value);
      else if (q.kind === 'mobile') {
        ok = [p.mobile, u.phoneNumber].some((m) => tenOf(m) === q.value);
        // A tuition or coaching owner's number is kept in their centre profile (Settings > Centre Profile), not on the account.
        if (!ok && previews < 300) { previews++; ok = (await centreMobiles(c.uid)).includes(q.value); }
      }
      else {
        let name = String(p.fullName || u.displayName || '').toLowerCase();
        if (!name && previews < 300) { previews++; try { const pv = await lookupPreview(c.auid); name = String((pv && pv.fullName) || '').toLowerCase(); if (pv) c.preview = pv; } catch { /* skip */ } }
        ok = !!name && q.value.split(' ').every((w) => name.includes(w));
      }
      if (ok) hits.push(c);
      if (hits.length >= 20) break;
    }
    const out = [];
    for (const c of hits) { const pv = c.preview || (await lookupPreview(c.auid).catch(() => null)); if (pv) out.push(pv); }
    return out;
  }
  async function run(uid, scope, scopeId, raw, query) {
    if (typeof query === 'string' && query.trim()) {
      await limit(uid);
      const q = readQuery(query);
      if (q.error) throw new HttpsError('invalid-argument', q.error);
      if (q.kind !== 'auid') {
        const results = await search(q);
        if (!results.length) await noteMiss(uid, scope, scopeId);
        try { await db.doc('teacherLookups/' + newEventId('TL')).set({ actor: uid, scope, scopeId, kind: q.kind, count: results.length, atMs: clock() }); } catch { /* the search must not fail on a log write */ }
        return { found: results.length > 0, kind: q.kind, results, ...(results.length === 1 ? { preview: results[0] } : {}) };
      }
      raw = q.value;
    } else await limit(uid);
    const r = readAuid(raw && typeof raw === 'object' && !Array.isArray(raw) ? raw.auid : raw);
    let out = { found: false };
    if (r.error) { await noteMiss(uid, scope, scopeId); throw new HttpsError('invalid-argument', r.error); }
    const preview = await lookupPreview(r.auid);
    if (preview) out = { found: true, preview };
    else await noteMiss(uid, scope, scopeId); // unknown, retired and not-a-teacher all look the same from outside
    try { await db.doc('teacherLookups/' + newEventId('TL')).set({ actor: uid, scope, scopeId, auid: r.auid, found: out.found, atMs: clock() }); } catch { /* the lookup itself must not fail on a log write */ }
    return out;
  }

  // Coaching centre or tuition owner (the institution gateway has already confirmed the account and its membership through requireMember).
  async function institutionLookup(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    if (request.auth.token.email_verified !== true) throw new HttpsError('failed-precondition', 'Verify your email address first.');
    const data = request.data || {};
    const ctx = await requireMember(request, data, ['owner']); // ECO063, ECO065: the caller's own active membership, never a tenant id taken on trust
    return run(ctx.uid, 'institution', ctx.tenantId, data.auid, data.query);
  }
  // School owner or principal.
  async function schoolLookup(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const data = request.data || {}; const schoolId = typeof data.schoolId === 'string' ? data.schoolId : '';
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(schoolId)) throw new HttpsError('invalid-argument', 'Unknown school.');
    const m = await db.doc('schools/' + schoolId + '/members/' + request.auth.uid).get();
    if (!m.exists || m.data().active !== true || !['owner', 'principal'].includes(m.data().role)) throw new HttpsError('permission-denied', 'Only a school owner or principal can look up a teacher.');
    return run(request.auth.uid, 'school', schoolId, data.auid, data.query);
  }
  return { institutionLookup, schoolLookup };
}
module.exports = { readAuid, readQuery, makeTeacherSearchApi };
