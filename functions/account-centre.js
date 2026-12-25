'use strict';
const MS = require('./membership');
// AZIZ Account Centre, Mark 01 (ACC001-ACC032): one personal account for every role (school owner, principal, teacher, student,
// parent, tuition teacher, coaching centre). Personal identity and preferences belong to the sign-in account (UID); nothing here
// changes a school, a centre, a membership or another person's record.
// Records (Functions only, no browser rules):
//   accountProfiles/{uid}   fullName, displayName, mobile (contact only, never a sign-in method), bio, hasPhoto, rev, updatedAt
//   userPrefs/{uid}         versioned preferences (language, time zone, formats, landing, default workspace, region, theme, text
//                           size, density, motion, favourites), rev + updatedAt; a save with an old rev is refused as a conflict
//   accountEvents/{auto}    one line per change (kind and field names only, never values)
//   Storage accountPhotos/{uid}   the profile photograph (private: storage.rules deny every browser read and write)
const A = require('./auid');

const LANGS = ['en', 'hi', 'bn'];
const DATE_FORMATS = ['DD-MM-YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD', 'D MMM YYYY'];
const REGIONS = ['en-IN', 'hi-IN', 'bn-IN', 'en-GB', 'en-US'];
const THEMES = ['system', 'royal-dark', 'royal-light', 'midnight-blue', 'pure-black'];
const FONT = [90, 100, 112, 125];
const DENSITY = ['comfortable', 'compact'];
const MOTION = ['system', 'reduce', 'full'];
const DASHES = ['owner-dashboard', 'teacher-dashboard', 'portal'];
const MODULE_ID = /^[a-z0-9][a-z0-9 -]{0,39}$/;
const SCHOOL_RE = /^[A-Za-z0-9_-]{1,60}$/; const TENANT_RE = /^ins-[0-9a-f]{20}$/;
const DEFAULTS = Object.freeze({ lang: 'en', timeZone: 'Asia/Kolkata', dateFormat: 'DD-MM-YYYY', clock: '12', landing: '', defaultWorkspace: '', region: 'en-IN',
  theme: 'royal-dark', fontScale: 100, density: 'comfortable', motion: 'system', favourites: {} });
const ROLE_NAME = { owner: 'School owner', principal: 'Principal', teacher: 'Teacher', accountant: 'Fee office', office: 'Admission office', staff: 'Staff' };
const MAX_PHOTO = 2 * 1024 * 1024;

const str = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const validZone = (z) => { if (typeof z !== 'string' || z.length > 64 || !/^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(z)) return false; try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };

// ACC006: a contact mobile, stored as +<country><number>. Indian 10-digit numbers get +91. Not a sign-in method.
function normalMobile(raw) {
  const t = String(raw || '').trim(); if (!t) return { value: '' };
  const d = t.replace(/[\s().-]/g, '');
  if (/^[6-9]\d{9}$/.test(d)) return { value: '+91' + d };
  if (/^0[6-9]\d{9}$/.test(d)) return { value: '+91' + d.slice(1) };
  if (/^\+91[6-9]\d{9}$/.test(d)) return { value: d };
  if (/^91[6-9]\d{9}$/.test(d)) return { value: '+' + d };
  if (/^\+[1-9]\d{7,14}$/.test(d)) return { value: d };
  return { error: 'Enter a valid mobile number, for example 98765 43210 or +44 7700 900123.' };
}
// ACC002, ACC003: a person's name. Letters (any language), spaces and . ' - only, 2 to 80 characters.
function cleanName(raw, label, required) {
  const v = str(raw, 80);
  if (!v) return required ? { error: label + ' is required.' } : { value: '' };
  if (v.length < 2) return { error: label + ' needs at least 2 letters.' };
  if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]*$/u.test(v)) return { error: label + ' can use letters, spaces, full stops, hyphens and apostrophes only.' };
  return { value: v };
}

// ACC013-ACC032: check every preference; unknown keys are ignored, wrong values are refused with a clear message.
function cleanPrefs(input, allowedWorkspaces) {
  const p = input && typeof input === 'object' ? input : {}; const out = {}; const errors = {};
  const pick = (k, list) => { if (p[k] === undefined) return; if (list.includes(p[k])) out[k] = p[k]; else errors[k] = 'Choose one of the options.'; };
  pick('lang', LANGS); pick('dateFormat', DATE_FORMATS); pick('region', REGIONS); pick('theme', THEMES); pick('density', DENSITY); pick('motion', MOTION);
  if (p.clock !== undefined) { if (p.clock === '12' || p.clock === '24') out.clock = p.clock; else errors.clock = 'Choose 12-hour or 24-hour.'; }
  if (p.fontScale !== undefined) { const n = Number(p.fontScale); if (FONT.includes(n)) out.fontScale = n; else errors.fontScale = 'Choose a text size.'; }
  if (p.timeZone !== undefined) { if (validZone(p.timeZone)) out.timeZone = p.timeZone; else errors.timeZone = 'Choose a valid time zone.'; }
  if (p.landing !== undefined) { const v = String(p.landing || ''); if (!v || MODULE_ID.test(v)) out.landing = v; else errors.landing = 'Choose a module.'; }
  if (p.defaultWorkspace !== undefined) { const v = String(p.defaultWorkspace || ''); if (!v || (allowedWorkspaces || []).includes(v)) out.defaultWorkspace = v; else errors.defaultWorkspace = 'You can only choose a workspace you belong to.'; }
  if (p.favourites !== undefined) {
    const f = p.favourites && typeof p.favourites === 'object' && !Array.isArray(p.favourites) ? p.favourites : null;
    if (!f) errors.favourites = 'Favourites are not valid.';
    else { const c = {}; for (const [dash, ids] of Object.entries(f)) { if (!DASHES.includes(dash) || !Array.isArray(ids)) continue; c[dash] = [...new Set(ids.filter((x) => typeof x === 'string' && MODULE_ID.test(x)))].slice(0, 24); } out.favourites = c; }
  }
  return { ok: !Object.keys(errors).length, prefs: out, errors };
}

// ACC012: completion from the fields that apply to this person only. Students do not need a mobile or a professional line.
function completion(profile, user, roles) {
  const staff = roles.some((r) => ['owner', 'principal', 'teacher', 'accountant', 'office', 'staff', 'tuition', 'coaching'].includes(r.role || r.kind));
  const student = !staff && roles.some((r) => r.kind === 'family' && r.relation === 'student');
  const items = [['Profile photo', !!profile.hasPhoto], ['Full name', !!profile.fullName], ['Display name', !!profile.displayName], ['Email verified', !!user.emailVerified]];
  if (!student) items.push(['Mobile number', !!profile.mobile]);
  if (staff) items.push(['Professional line', !!profile.bio]);
  const done = items.filter((x) => x[1]).length;
  return { percent: Math.round((done * 100) / items.length), items: items.map(([label, ok]) => ({ label, done: ok })) };
}

// Image check (ACC001): PNG, JPEG or WEBP by their first bytes, at most 2 MB. JPEG metadata blocks (EXIF, XMP, comments) are removed.
function checkPhoto(dataUrl) {
  const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m) return { error: 'Choose a PNG, JPG or WEBP picture.' };
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_PHOTO) return { error: 'The picture must be smaller than 2 MB.' };
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isWebp = buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP';
  if (!isPng && !isJpg && !isWebp) return { error: 'That file is not a real picture.' };
  return { buf: isJpg ? stripJpeg(buf) : buf, type: isPng ? 'image/png' : isJpg ? 'image/jpeg' : 'image/webp' };
}
function stripJpeg(buf) {
  const parts = [buf.subarray(0, 2)]; let i = 2;
  while (i + 4 <= buf.length && buf[i] === 0xff) {
    const marker = buf[i + 1]; if (marker === 0xda) { parts.push(buf.subarray(i)); return Buffer.concat(parts); } // start of image data: copy the rest
    const len = buf.readUInt16BE(i + 2); const seg = buf.subarray(i, i + 2 + len);
    if (!(marker >= 0xe1 && marker <= 0xef) && marker !== 0xfe) parts.push(seg); // keep APP0 (JFIF) and image tables; drop APP1-APP15 and comments
    i += 2 + len;
  }
  return buf; // unusual file: keep as is (the browser already re-drew it without metadata)
}

function makeAccountCentre({ db, getAuth, bucket, HttpsError, Timestamp, gate }) {
  const bad = (m, errors) => new HttpsError('invalid-argument', m, errors ? { errors } : undefined);
  const need = (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); return request.auth.uid; };
  const limit = async (uid) => { if (!gate) return; let r; try { r = await gate.takeRate('user:' + uid, 'account-centre'); } catch { r = { ok: true }; } if (!r.ok) throw new HttpsError('resource-exhausted', 'Too many changes in a short time. Try again in a few minutes.'); };
  const note = (uid, kind, fields) => db.collection('accountEvents').add({ uid, kind, fields: fields || [], at: Timestamp.now() }).catch(() => null);
  const one = (path) => db.doc(path).get().then((d) => (d.exists ? d.data() : null)).catch(() => null);
  // Account Centre ACC149: AZIZ-wide starting values set by the Super Admin. They sit under each person's own choices, never over them.
  async function globalDefaults() { const g = await one('platformConfig/accountDefaults'); if (!g || !g.values) return {}; const c = cleanPrefs(g.values, []); return c.prefs || {}; }

  // Every workspace this login really belongs to, read from the server records (ACC020 uses this list; Mark 02 lists it in full).
  async function workspaces(uid) {
    const out = [];
    const [mem, idm, admin] = await Promise.all([db.collection('memberships').where('uid', '==', uid).limit(10).get().catch(() => ({ docs: [] })),
      db.collection('identityMemberships').where('uid', '==', uid).limit(50).get().catch(() => ({ docs: [] })), one('platformAdmins/' + uid)]);
    for (const d of mem.docs) { const x = d.data(); if (x.status !== 'active' || !TENANT_RE.test(String(x.tenantId || ''))) continue; const i = await one('institutions/' + x.tenantId); if (!i) continue;
      out.push({ key: (i.type === 'coaching' ? 'coaching:' : 'tuition:') + x.tenantId, kind: i.type === 'coaching' ? 'coaching' : 'tuition', id: x.tenantId, name: String(i.name || (i.type === 'coaching' ? 'Coaching centre' : 'Tuition')).slice(0, 120), role: x.role || 'owner', url: '/' + (i.type === 'coaching' ? 'coaching' : 'tuition') }); }
    const schools = await db.collection('schools').select('name').limit(1000).get().catch(() => ({ docs: [] }));
    const names = new Map(schools.docs.map((s) => [s.id, String((s.data() || {}).name || s.id).slice(0, 120)]));
    const refs = []; for (const s of schools.docs) refs.push(db.doc('schools/' + s.id + '/members/' + uid), db.doc('schools/' + s.id + '/familyAccess/' + uid));
    for (let i = 0; i < refs.length; i += 200) {
      const got = await db.getAll(...refs.slice(i, i + 200)).catch(() => []);
      for (const g of got) { if (!g.exists) continue; const sid = g.ref.parent.parent.id; const x = g.data();
        if (g.ref.parent.id === 'members' && x.active === true) out.push({ key: 'school:' + sid, kind: 'school', id: sid, name: names.get(sid) || sid, role: x.role, roleName: ROLE_NAME[x.role] || x.role, url: '/app?school=' + encodeURIComponent(sid) });
        if (g.ref.parent.id === 'familyAccess' && x.active !== false && !out.some((o) => o.key === 'school:' + sid)) out.push({ key: 'school:' + sid, kind: 'family', id: sid, name: names.get(sid) || sid, relation: x.relation === 'student' ? 'student' : 'parent', roleName: x.relation === 'student' ? 'Student' : 'Parent', url: '/app?school=' + encodeURIComponent(sid) }); }
    }
    for (const d of idm.docs) { const x = d.data(); if (x.scope === 'school' && SCHOOL_RE.test(String(x.scopeId || '')) && !out.some((o) => o.key === 'school:' + x.scopeId) && ['active', 'accepted'].includes(String(x.status || 'active'))) out.push({ key: 'school:' + x.scopeId, kind: 'school', id: x.scopeId, name: String(x.scopeName || x.scopeId).slice(0, 120), role: 'teacher', roleName: 'Teacher', url: '/app?school=' + encodeURIComponent(x.scopeId) }); }
    // Batch 21l: a coaching centre you joined as a teacher (AZIZ ID invitation) is a workspace too, so it shows in Workspaces with Resign.
    for (const d of idm.docs) { const x = d.data(); if (x.scope === 'institution' && TENANT_RE.test(String(x.scopeId || '')) && !out.some((o) => o.key === 'coaching:' + x.scopeId) && MS.holdsPlace(x, Date.now())) out.push({ key: 'coaching:' + x.scopeId, kind: 'coaching', id: x.scopeId, name: String(x.scopeName || 'Coaching centre').slice(0, 120), role: x.role || 'teacher', roleName: 'Teacher', via: 'aziz-id', url: '/coaching' }); }
    if (admin) out.push({ key: 'admin', kind: 'admin', id: 'admin', name: 'AZIZ Super Admin', role: 'superadmin', roleName: 'Super Admin', url: '/admin' });
    return out.slice(0, 40);
  }

  async function photoOf(uid) {
    if (!bucket) return '';
    try { const f = bucket().file('accountPhotos/' + uid); const [buf] = await f.download(); const [meta] = await f.getMetadata(); return 'data:' + (meta.contentType || 'image/jpeg') + ';base64,' + buf.toString('base64'); } catch { return ''; }
  }

  async function get(request) {
    const uid = need(request);
    const [user, prof, prefsDoc, ws, ids] = await Promise.all([getAuth().getUser(uid), one('accountProfiles/' + uid), one('userPrefs/' + uid), workspaces(uid),
      db.collection('auidOwners').where('uid', '==', uid).limit(20).get().catch(() => ({ docs: [] }))]);
    const p = prof || {};
    // ACC008: everyone has one personal AZIZ ID (USR), made once and never changed. IDs of schools, centres and teacher profiles are shown too.
    let personal = ids.docs.map((d) => d.data()).find((x) => x.type === 'person');
    if (!personal) { try { personal = { auid: (await A.reserveAuid({ db, uid, type: 'person' })).auid, type: 'person' }; } catch { personal = null; } }
    const others = ids.docs.map((d) => d.data()).filter((x) => x.type !== 'person' && A.isAuid(x.auid)).map((x) => ({ auid: x.auid, type: x.type }));
    const roles = ws.map((w) => ({ kind: w.kind, role: w.role || w.kind, relation: w.relation }));
    const student = ws.length > 0 && ws.every((w) => w.kind === 'family' && w.relation === 'student');
    const hasPhoto = !!p.hasPhoto;
    return {
      profile: { uid, email: user.email || '', emailVerified: !!user.emailVerified, providers: (user.providerData || []).map((x) => x.providerId),
        fullName: p.fullName || (student ? '' : user.displayName || ''), displayName: p.displayName || '', mobile: p.mobile || '', bio: p.bio || '', hasPhoto,
        photo: hasPhoto ? await photoOf(uid) : '', rev: p.rev || 0,
        createdAt: user.metadata && user.metadata.creationTime ? new Date(user.metadata.creationTime).toISOString() : '', lastSignIn: user.metadata && user.metadata.lastSignInTime ? new Date(user.metadata.lastSignInTime).toISOString() : '',
        personalId: personal ? personal.auid : '', otherIds: others, nameLocked: student, mobileVerification: 'unavailable' },
      workspaces: ws.map((w) => ({ key: w.key, kind: w.kind, name: w.name, roleName: w.roleName || ROLE_NAME[w.role] || (w.kind === 'tuition' ? 'Tuition teacher' : w.kind === 'coaching' ? 'Coaching centre' : w.role), url: w.url })),
      completion: completion({ ...p, fullName: p.fullName || (student ? '' : user.displayName || '') }, user, roles),
      prefs: { ...DEFAULTS, ...(await globalDefaults()), ...((prefsDoc && prefsDoc.prefs) || {}), rev: (prefsDoc && prefsDoc.rev) || 0, updatedAt: prefsDoc && prefsDoc.updatedAt && prefsDoc.updatedAt.toMillis ? prefsDoc.updatedAt.toMillis() : 0 },
      options: { langs: LANGS, dateFormats: DATE_FORMATS, regions: REGIONS, themes: THEMES, fontScales: FONT },
    };
  }

  // ACC002, ACC003, ACC006, ACC010: personal fields only. A student's name belongs to the school record and cannot be changed here.
  async function saveProfile(request) {
    const uid = need(request); await limit(uid); const d = request.data || {}; const errors = {}; const patch = {};
    const ws = await workspaces(uid); const student = ws.length > 0 && ws.every((w) => w.kind === 'family' && w.relation === 'student');
    if (d.fullName !== undefined) { if (student) errors.fullName = 'Your name is kept by your school. Ask the school office to correct it.'; else { const r = cleanName(d.fullName, 'Full name', true); if (r.error) errors.fullName = r.error; else patch.fullName = r.value; } }
    if (d.displayName !== undefined) { const r = cleanName(d.displayName, 'Display name', false); if (r.error) errors.displayName = r.error; else patch.displayName = r.value; }
    if (d.mobile !== undefined) { const r = normalMobile(d.mobile); if (r.error) errors.mobile = r.error; else patch.mobile = r.value; }
    if (d.bio !== undefined) { const v = str(d.bio, 160); if (/\d[\d\s-]{9,}\d/.test(v)) errors.bio = 'Do not put phone or ID numbers in the professional line.'; else patch.bio = v; }
    if (Object.keys(errors).length) throw bad(Object.values(errors)[0], errors);
    if (!Object.keys(patch).length) throw bad('Nothing to save.');
    const ref = db.doc('accountProfiles/' + uid);
    const rev = await db.runTransaction(async (tx) => {
      const cur = await tx.get(ref); const now = cur.exists ? cur.data() : {};
      if (Number.isInteger(d.baseRev) && (now.rev || 0) !== d.baseRev) throw new HttpsError('aborted', 'Your profile was changed in another window. Reload and try again.');
      const next = (now.rev || 0) + 1; tx.set(ref, { ...patch, rev: next, updatedAt: Timestamp.now() }, { merge: true }); return next;
    });
    const shown = patch.displayName !== undefined || patch.fullName !== undefined;
    if (shown) { const cur = (await one('accountProfiles/' + uid)) || {}; try { await getAuth().updateUser(uid, { displayName: (cur.displayName || cur.fullName || '').slice(0, 80) || null }); } catch { /* the profile record is the source; the account name is a copy */ } }
    note(uid, 'profile-save', Object.keys(patch));
    return { ok: true, rev };
  }

  async function savePhoto(request) {
    const uid = need(request); await limit(uid); const d = request.data || {};
    if (!bucket) throw new HttpsError('unavailable', 'Photo storage is not available.');
    if (d.remove === true) {
      try { await bucket().file('accountPhotos/' + uid).delete(); } catch { /* already gone */ }
      await db.doc('accountProfiles/' + uid).set({ hasPhoto: false, updatedAt: Timestamp.now() }, { merge: true }); note(uid, 'photo-remove'); return { ok: true, hasPhoto: false };
    }
    const c = checkPhoto(d.dataUrl); if (c.error) throw bad(c.error);
    await bucket().file('accountPhotos/' + uid).save(c.buf, { contentType: c.type, resumable: false, metadata: { cacheControl: 'private, max-age=0' } });
    await db.doc('accountProfiles/' + uid).set({ hasPhoto: true, updatedAt: Timestamp.now() }, { merge: true }); note(uid, 'photo-save');
    return { ok: true, hasPhoto: true };
  }

  // ACC022: versioned preferences. A save carries the rev it started from; if another window saved first, the newer copy is returned.
  async function savePrefs(request) {
    const uid = need(request); await limit(uid); const d = request.data || {};
    const ws = d.prefs && d.prefs.defaultWorkspace ? (await workspaces(uid)).map((w) => w.key) : [];
    const c = cleanPrefs(d.prefs, ws); if (!c.ok) throw bad(Object.values(c.errors)[0], c.errors);
    const ref = db.doc('userPrefs/' + uid); const gd = await globalDefaults();
    return db.runTransaction(async (tx) => {
      const cur = await tx.get(ref); const now = cur.exists ? cur.data() : { prefs: {}, rev: 0 };
      if (Number.isInteger(d.baseRev) && d.baseRev !== (now.rev || 0) && !d.force) return { ok: false, conflict: true, prefs: { ...DEFAULTS, ...gd, ...(now.prefs || {}), rev: now.rev || 0 } };
      const merged = { ...(now.prefs || {}), ...c.prefs }; const rev = (now.rev || 0) + 1;
      tx.set(ref, { prefs: merged, rev, updatedAt: Timestamp.now() });
      return { ok: true, prefs: { ...DEFAULTS, ...merged, rev } };
    }).then((r) => { if (r.ok) note(uid, 'prefs-save', Object.keys(c.prefs)); return r; });
  }

  async function getPrefs(request) {
    const uid = need(request); const p = await one('userPrefs/' + uid);
    return { prefs: { ...DEFAULTS, ...(await globalDefaults()), ...((p && p.prefs) || {}), rev: (p && p.rev) || 0 } };
  }

  async function handle(request) {
    const a = (request.data || {}).action;
    if (a === 'get') return get(request);
    if (a === 'prefs') return getPrefs(request);
    if (a === 'saveProfile') return saveProfile(request);
    if (a === 'savePhoto') return savePhoto(request);
    if (a === 'savePrefs') return savePrefs(request);
    throw bad('Unknown action.');
  }
  return { handle, workspaces };
}

module.exports = { makeAccountCentre, normalMobile, cleanName, cleanPrefs, completion, checkPhoto, stripJpeg, DEFAULTS, THEMES, LANGS };
