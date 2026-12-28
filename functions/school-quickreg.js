'use strict';
// Simple school registration (Batch 1, 24 Dec 2026). Only the Super Admin registers a school, with seven fields:
// school name, school ID, owner name, owner email, owner mobile, password, confirm password. No plan is chosen here.
// The owner's login is created switched off. One email carries a 6-digit code and a confirmation link; either one switches it on.
// ownerEmailChecks/{schoolId} keeps only hashes of the code and the link (server only; no browser rule opens it).
const crypto = require('crypto');

const SCHOOL_ID = /^[a-z][a-z0-9-]{2,29}$/;
const RESERVED = ['www', 'admin', 'api', 'app', 'platform', 'school', 'aziz', 'public', 'support', 'demo', 'mail', 'help', 'login', 'pay', 'billing', 'status', 'coaching', 'tuition', 'teacher', 'verify'];
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
const CODE_MINUTES = 10; const LINK_HOURS = 24; const RESEND_SECONDS = 60; const MAX_WRONG = 5;

const line = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
function mobile(v) { let d = String(v || '').replace(/[^0-9]/g, ''); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d.startsWith('0')) d = d.slice(1); return /^[6-9][0-9]{9}$/.test(d) ? '+91' + d : ''; }
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const mask = (e) => { const [u, d] = String(e || '').split('@'); return u && d ? u.slice(0, 2) + '***@' + d : ''; };

// The seven fields. Returns { ok, value, errors } where errors maps a field name to a sentence.
function validate(input) {
  const d = input && typeof input === 'object' ? input : {}; const e = {};
  const v = { schoolName: line(d.schoolName, 120), schoolId: String(d.schoolId || '').trim().toLowerCase(), ownerName: line(d.ownerName, 80),
    ownerEmail: line(d.ownerEmail, 120).toLowerCase(), ownerMobile: mobile(d.ownerMobile) };
  const password = String(d.password ?? ''); const confirm = String(d.confirmPassword ?? '');
  if (v.schoolName.length < 3) e.schoolName = 'Type the school name.';
  if (!SCHOOL_ID.test(v.schoolId)) e.schoolId = 'Use 3 to 30 small letters, numbers or dashes, starting with a letter (for example green-valley).';
  else if (RESERVED.includes(v.schoolId)) e.schoolId = 'This school ID is reserved. Choose another.';
  if (v.ownerName.length < 2) e.ownerName = 'Type the owner’s full name.';
  if (!EMAIL.test(v.ownerEmail)) e.ownerEmail = 'Type a real email address.';
  if (!v.ownerMobile) e.ownerMobile = 'Type a 10-digit Indian mobile number.';
  if (password.length < 8 || password.length > 128) e.password = 'The password needs at least 8 characters.';
  else if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) e.password = 'Use letters and numbers in the password.';
  if (!e.password && confirm !== password) e.confirmPassword = 'The two passwords are not the same.';
  return { ok: Object.keys(e).length === 0, value: v, password, errors: e };
}

function emailText({ schoolName, ownerName, code, link }) {
  return 'Hello ' + ownerName + ',\n\nYour school "' + schoolName + '" has been registered on AZIZ School Management System.\n\n'
    + 'Confirm your email address in one of two ways:\n\n'
    + '1. Open this link (valid for ' + LINK_HOURS + ' hours, works once):\n' + link + '\n\n'
    + '2. Or give this code to the AZIZ team (valid for ' + CODE_MINUTES + ' minutes): ' + code + '\n\n'
    + 'After that you can sign in with this email and the password you were given. If you forget the password, use "Forgot password?" on the sign-in page.\n\n'
    + 'AZIZ staff never ask for your password, OTP, card number or UPI PIN. If you did not expect this email, ignore it.\n\n'
    + 'AZIZ School Management System\nsupport@azizschoolmanagementsystem.com · +91 9242298694';
}

function makeQuickReg({ db, auth, HttpsError, Timestamp, requirePlatformAdmin, adminAudit, sendEmail, logger, legal = {}, nowMs = () => Date.now(),
  randomCode = () => String(crypto.randomInt(0, 1000000)).padStart(6, '0'), randomToken = () => crypto.randomBytes(24).toString('hex'),
  confirmBase = 'https://asia-south1-aziz-school-management-system.cloudfunctions.net/confirmOwnerEmail', loginBase = 'https://azizschoolmanagementsystem.com/app?school=' }) {
  const fieldError = (code, message, fields) => { const e = new HttpsError(code, message, { fields }); e.fields = fields; return e; };
  const chkRef = (id) => db.doc('ownerEmailChecks/' + id);

  // A new code and a new link. Each new pair cancels the one before. Returns 'sent' or 'failed'.
  async function sendCheck(schoolId, uid, email, schoolName, ownerName) {
    const code = randomCode(); const token = randomToken(); const salt = crypto.randomBytes(8).toString('hex'); const t = nowMs();
    await chkRef(schoolId).set({ schoolId, uid, email, schoolName, ownerName, codeHash: sha(salt + ':' + code), salt, codeExpiresMs: t + CODE_MINUTES * 60000,
      linkHash: sha('link:' + token), linkExpiresMs: t + LINK_HOURS * 3600000, sentAtMs: t, wrong: 0, confirmedAtMs: 0 }, { merge: true });
    const link = confirmBase + '?s=' + encodeURIComponent(schoolId) + '&t=' + token;
    let res; try { res = await sendEmail({ to: email, subject: 'Confirm your email: ' + schoolName + ' on AZIZ', text: emailText({ schoolName, ownerName, code, link }) }); } catch (error) { res = { ok: false, error: String(error && error.message || error) }; }
    const ok = !!(res && res.ok === true);
    await chkRef(schoolId).set({ lastSend: ok ? 'sent' : 'failed', lastError: ok ? '' : String((res && (res.error || res.hint)) || 'unknown').slice(0, 200) }, { merge: true });
    return ok ? 'sent' : 'failed';
  }

  // Switches the owner on. Used by both the code (Super Admin) and the link (owner).
  async function confirm(schoolId, how, byUid) {
    const snap = await chkRef(schoolId).get(); const c = snap.exists ? snap.data() : null;
    if (!c) throw new HttpsError('not-found', 'Unknown school.');
    if (c.confirmedAtMs) return { already: true, schoolId };
    await auth.updateUser(c.uid, { disabled: false, emailVerified: true });
    const t = nowMs();
    await chkRef(schoolId).set({ confirmedAtMs: t, confirmedBy: how, codeHash: '', linkHash: '' }, { merge: true });
    await db.doc('schools/' + schoolId + '/registration/main').set({ emailConfirmed: true, emailConfirmedAt: Timestamp.fromMillis(t), activationStatus: 'Waiting for payment' }, { merge: true });
    try { await adminAudit(byUid || 'owner-link', '', 'owner-email-confirmed', schoolId, '', { how }); } catch (error) { logger && logger.warn('audit failed', error); }
    return { confirmed: true, schoolId };
  }

  const actions = {
    // Register: checks, creates the switched-off login, the school, the owner link, a "pending" billing record, then emails the code and link.
    async create(who, d) {
      const chk = validate(d); if (!chk.ok) throw fieldError('invalid-argument', 'Please fix the fields in red.', chk.errors);
      const v = chk.value;
      try { await auth.getUserByEmail(v.ownerEmail); throw fieldError('already-exists', 'This email is already registered.', { ownerEmail: 'This email is already registered. Use another email.' }); }
      catch (error) { if (error && error.fields) throw error; if (!(error && (error.code === 'auth/user-not-found' || error.errorInfo?.code === 'auth/user-not-found'))) throw error; }
      const [school, hold] = await Promise.all([db.doc('schools/' + v.schoolId).get(), db.doc('schoolReservations/' + v.schoolId).get()]);
      if (school.exists || (hold.exists && hold.data().status !== 'released')) throw fieldError('already-exists', 'This school ID is taken.', { schoolId: 'This school ID is already taken. Choose another.' });
      let user;
      try { user = await auth.createUser({ email: v.ownerEmail, password: chk.password, displayName: v.ownerName, disabled: true, emailVerified: false }); }
      catch (error) { if (error && (error.code === 'auth/email-already-exists' || error.errorInfo?.code === 'auth/email-already-exists')) throw fieldError('already-exists', 'This email is already registered.', { ownerEmail: 'This email is already registered. Use another email.' }); throw error; }
      const now = Timestamp.fromMillis(nowMs());
      try {
        await db.runTransaction(async (tx) => {
          const [s, r] = await Promise.all([tx.get(db.doc('schools/' + v.schoolId)), tx.get(db.doc('schoolReservations/' + v.schoolId))]);
          if (s.exists || (r.exists && r.data().status !== 'released')) throw fieldError('already-exists', 'This school ID is taken.', { schoolId: 'This school ID is already taken. Choose another.' });
          tx.create(db.doc('schools/' + v.schoolId), { name: v.schoolName, contactEmail: v.ownerEmail, phone: v.ownerMobile, address: '', createdBy: who.uid, schemaVersion: 2, registeredVia: 'super-admin' });
          tx.set(db.doc('schools/' + v.schoolId + '/members/' + user.uid), { role: 'owner', active: true });
          tx.set(db.doc('schools/' + v.schoolId + '/billing/main'), { plan: 'none', status: 'pending', note: 'Registered by the Super Admin. No plan yet.' });
          tx.set(db.doc('schools/' + v.schoolId + '/registration/main'), { registeredVia: 'super-admin', schemaVersion: 3, name: v.schoolName, ownerName: v.ownerName, ownerEmail: v.ownerEmail, ownerMobile: v.ownerMobile,
            ownerUid: user.uid, registeredBy: who.uid, registeredAt: now, emailConfirmed: false, activationStatus: 'Email not confirmed', ownerLoginEmail: v.ownerEmail,
            consent: { status: 'pending', requiredTermsVersion: legal.terms || '', requiredPrivacyVersion: legal.privacy || '' } });
          tx.set(db.doc('schoolReservations/' + v.schoolId), { status: 'used', schoolId: v.schoolId, usedAt: now, via: 'super-admin' });
        });
      } catch (error) { try { await auth.deleteUser(user.uid); } catch (e) { logger && logger.error('cleanup of the new login failed', e); } throw error; }
      await adminAudit(who.uid, who.email, 'register-school', v.schoolId, '', { via: 'super-admin', owner: mask(v.ownerEmail) });
      const emailStatus = await sendCheck(v.schoolId, user.uid, v.ownerEmail, v.schoolName, v.ownerName);
      return { schoolId: v.schoolId, schoolName: v.schoolName, ownerEmail: v.ownerEmail, emailStatus, loginUrl: loginBase + v.schoolId };
    },
    async status(who, d) {
      const id = String(d.schoolId || ''); if (!SCHOOL_ID.test(id)) throw new HttpsError('invalid-argument', 'Unknown school.');
      const c = await chkRef(id).get(); if (!c.exists) return { schoolId: id, tracked: false };
      const x = c.data(); return { schoolId: id, tracked: true, email: x.email, schoolName: x.schoolName, confirmed: !!x.confirmedAtMs, confirmedAtMs: x.confirmedAtMs || 0, confirmedBy: x.confirmedBy || '', sentAtMs: x.sentAtMs || 0, lastSend: x.lastSend || '', lastError: x.lastError || '', loginUrl: loginBase + id };
    },
    async pending() {
      const q = await db.collection('ownerEmailChecks').where('confirmedAtMs', '==', 0).limit(100).get();
      return { items: q.docs.map((s) => { const x = s.data(); return { schoolId: x.schoolId, schoolName: x.schoolName, email: x.email, sentAtMs: x.sentAtMs || 0, lastSend: x.lastSend || '' }; }).sort((a, b) => b.sentAtMs - a.sentAtMs) };
    },
    async resend(who, d) {
      const id = String(d.schoolId || ''); const c = await chkRef(id).get(); if (!c.exists) throw new HttpsError('not-found', 'Unknown school.');
      const x = c.data(); if (x.confirmedAtMs) throw new HttpsError('failed-precondition', 'This email is already confirmed.');
      if (nowMs() - (x.sentAtMs || 0) < RESEND_SECONDS * 1000) throw new HttpsError('resource-exhausted', 'Wait a minute before sending again.');
      const emailStatus = await sendCheck(id, x.uid, x.email, x.schoolName, x.ownerName);
      await adminAudit(who.uid, who.email, 'owner-email-resent', id, '', {});
      return { ...(await actions.status(who, { schoolId: id })), emailStatus };
    },
    async confirmCode(who, d) {
      const id = String(d.schoolId || ''); const code = String(d.code || '').trim(); if (!/^[0-9]{6}$/.test(code)) throw fieldError('invalid-argument', 'Type the 6-digit code.', { code: 'Type the 6-digit code.' });
      const verdict = await db.runTransaction(async (tx) => {
        const s = await tx.get(chkRef(id)); if (!s.exists) throw new HttpsError('not-found', 'Unknown school.'); const x = s.data();
        if (x.confirmedAtMs) return 'already';
        if (!x.codeHash) throw new HttpsError('failed-precondition', 'Send a new code first.');
        if (nowMs() > x.codeExpiresMs) throw fieldError('deadline-exceeded', 'The code has expired.', { code: 'The code has expired. Click Resend email.' });
        if ((x.wrong || 0) >= MAX_WRONG) throw fieldError('resource-exhausted', 'Too many wrong codes.', { code: 'Too many wrong codes. Click Resend email.' });
        if (sha(x.salt + ':' + code) !== x.codeHash) { tx.update(chkRef(id), { wrong: (x.wrong || 0) + 1 }); return 'wrong'; }
        return 'ok';
      });
      if (verdict === 'wrong') throw fieldError('invalid-argument', 'That code is not right.', { code: 'That code is not right.' });
      if (verdict === 'ok') await confirm(id, 'code', who.uid);
      return actions.status(who, { schoolId: id });
    },
  };

  async function handle(request) {
    const d = request.data || {}; const action = String(d.action || '');
    const who = await requirePlatformAdmin(request, { sensitive: action === 'create' }); // SA-M04 ACC152: who is calling is checked first
    if (!Object.prototype.hasOwnProperty.call(actions, action)) throw new HttpsError('invalid-argument', 'Unknown action.');
    return actions[action](who, d);
  }

  // The link: GET shows a button (so mail scanners that open links do not confirm by themselves); POST confirms.
  async function linkCheck(schoolId, token) {
    if (!SCHOOL_ID.test(String(schoolId || '')) || !/^[0-9a-f]{48}$/.test(String(token || ''))) return { state: 'bad' };
    const s = await chkRef(schoolId).get(); if (!s.exists) return { state: 'bad' }; const x = s.data();
    if (x.confirmedAtMs) return { state: 'done', schoolName: x.schoolName, schoolId };
    if (!x.linkHash || sha('link:' + token) !== x.linkHash) return { state: 'bad' };
    if (nowMs() > x.linkExpiresMs) return { state: 'expired', schoolName: x.schoolName };
    return { state: 'ok', schoolName: x.schoolName, schoolId, email: mask(x.email) };
  }
  async function linkConfirm(schoolId, token) {
    const c = await linkCheck(schoolId, token); if (c.state !== 'ok') return c;
    await confirm(schoolId, 'link'); return { state: 'done', schoolName: c.schoolName, schoolId };
  }
  return { handle, actions, linkCheck, linkConfirm, confirm, sendCheck };
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// The small page the link opens, in the AZIZ black-and-gold look. Every value is escaped.
function page(c, schoolId, token, loginBase = 'https://azizschoolmanagementsystem.com/app?school=') {
  const body = c.state === 'ok'
    ? '<h1>Confirm your email</h1><p>School: <b>' + esc(c.schoolName) + '</b><br>Email: ' + esc(c.email) + '</p><form method="post"><input type="hidden" name="s" value="' + esc(schoolId) + '"><input type="hidden" name="t" value="' + esc(token) + '"><button type="submit">Confirm my email</button></form>'
    : c.state === 'done'
      ? '<h1>Email confirmed</h1><p>' + esc(c.schoolName || 'Your school') + ' is ready. You can sign in now with your email and password.</p><p><a class="btn" href="' + esc(loginBase + (c.schoolId || '')) + '">Sign in</a></p>'
      : c.state === 'expired'
        ? '<h1>This link has expired</h1><p>Ask the AZIZ team to send a new email: support@azizschoolmanagementsystem.com or +91 9242298694.</p>'
        : '<h1>This link does not work</h1><p>It may have been used already or replaced by a newer email. Ask the AZIZ team for help: support@azizschoolmanagementsystem.com or +91 9242298694.</p>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>AZIZ · Confirm email</title>'
    + '<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070b14;color:#e9e4d6;font-family:system-ui,Segoe UI,Arial,sans-serif}main{max-width:460px;margin:24px;padding:28px;border:1px solid #c9a227;border-radius:16px;background:#0d1424}h1{color:#e8c766;font-size:1.5rem;margin:0 0 12px}p{line-height:1.6}button,.btn{display:inline-block;background:linear-gradient(#e8c766,#c9a227);color:#111;border:0;border-radius:10px;padding:12px 20px;font-weight:700;font-size:1rem;text-decoration:none;cursor:pointer}</style>'
    + '</head><body><main><p style="color:#c9a227;font-weight:700;margin:0 0 14px">AZIZ School Management System</p>' + body + '</main></body></html>';
}

module.exports = { SCHOOL_ID, RESERVED, CODE_MINUTES, LINK_HOURS, validate, mobile, emailText, page, makeQuickReg };
