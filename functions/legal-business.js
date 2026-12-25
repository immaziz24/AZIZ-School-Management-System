'use strict';
// Legal & Compliance LC-002: the one versioned record of AZIZ's public business identity.
// platformConfig/business  = the published version (public read, no browser write; see firestore.rules).
// businessConfigVersions/{version} = every published version, kept for ever (server only).
// platformConfig/businessChecks = the owner's checks: KYC match, mailbox test code, phone check (server only).
// No private KYC document is stored here: the owner only confirms that the details match what Razorpay holds.

const crypto = require('crypto');

const DEFAULTS = Object.freeze({
  displayName: 'AZIZ School Management System',
  legalName: 'AZIZ School Management System',
  proprietor: 'Munna Aziz',
  addressLine: 'Titahipara, Mothabari',
  district: 'Malda',
  state: 'West Bengal',
  pin: '732207',
  country: 'India',
  phone: '+919242298694',
  supportEmail: 'support@azizschoolmanagementsystem.com',
  website: 'https://azizschoolmanagementsystem.com',
  businessType: 'Sole proprietorship',
  businessModel: 'Educational management software as a service',
  gateway: 'Razorpay',
  currency: 'INR',
  appName: 'AZIZ One',
  appStatus: 'coming-soon',
  appUrl: '',
  appLaunchAt: '', // Account Centre ACC121: the one launch date and time (India time) the countdown uses; empty = no date announced
});
const FIELDS = Object.keys(DEFAULTS);
const TEXT_MAX = { displayName: 80, legalName: 120, proprietor: 80, addressLine: 160, district: 60, state: 60, country: 40, businessType: 60, businessModel: 120, gateway: 40, appName: 40 };
const STATES = ['West Bengal']; // the address must stay inside India; the list is only the default suggestion
const APP_STATUS = ['coming-soon', 'beta', 'available'];
// Changing any of these means the Razorpay KYC match has to be confirmed again.
const KYC_FIELDS = ['legalName', 'proprietor', 'addressLine', 'district', 'state', 'pin', 'country', 'businessType'];

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// "+91 92422 98694", "09242298694" or "9242298694" -> "+919242298694". Only Indian mobile and landline numbers.
function normalPhone(v) {
  let d = String(v || '').replace(/[^0-9+]/g, '');
  if (d.startsWith('+91')) d = d.slice(3); else if (d.startsWith('91') && d.length === 12) d = d.slice(2); else if (d.startsWith('0')) d = d.slice(1);
  return /^[1-9][0-9]{9}$/.test(d) ? '+91' + d : '';
}
const phoneText = (e164) => (/^\+91[0-9]{10}$/.test(e164) ? '+91 ' + e164.slice(3) : '');

function validate(input) {
  const src = input && typeof input === 'object' ? input : {};
  const out = {}; const errors = {};
  for (const k of FIELDS) out[k] = clean(src[k] === undefined ? DEFAULTS[k] : src[k], TEXT_MAX[k] || 200);
  for (const k of ['displayName', 'legalName', 'proprietor', 'addressLine', 'district', 'state', 'country']) if (out[k].length < 2) errors[k] = 'This is required.';
  if (!/^[1-9][0-9]{5}$/.test(out.pin)) errors.pin = 'Use the 6-digit PIN code.';
  if (out.country !== 'India') errors.country = 'The business address must be in India.';
  out.phone = normalPhone(src.phone === undefined ? DEFAULTS.phone : src.phone); if (!out.phone) errors.phone = 'Use a 10-digit Indian phone number.';
  out.supportEmail = out.supportEmail.toLowerCase(); if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(out.supportEmail)) errors.supportEmail = 'Use a real email address.';
  if (!/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(out.website)) errors.website = 'Use the https address of the website, without a path.';
  if (out.currency !== 'INR') errors.currency = 'Only Indian rupees are supported.';
  if (!APP_STATUS.includes(out.appStatus)) errors.appStatus = 'Choose coming soon, beta or available.';
  if (out.appUrl && !/^https:\/\/play\.google\.com\/[^\s]{5,180}$/.test(out.appUrl)) errors.appUrl = 'Use the Google Play link (https://play.google.com/...).';
  if (out.appLaunchAt && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(out.appLaunchAt)) errors.appLaunchAt = 'Use a date and time like 2027-03-01T10:00, or leave it empty.';
  if (out.appStatus === 'available' && !out.appUrl) errors.appUrl = 'Add the store link before marking the app available.';
  return { ok: Object.keys(errors).length === 0, value: out, errors };
}

// What visitors see. Built from a validated value, so it never carries anything else.
function publicView(value, meta) {
  const v = value; return {
    ...Object.fromEntries(FIELDS.map((k) => [k, v[k]])),
    phoneDisplay: phoneText(v.phone),
    addressText: [v.addressLine, v.district, v.state + ' – ' + v.pin, v.country].join(', '),
    version: meta.version, status: 'published', effectiveAt: meta.effectiveAt, publishedAt: meta.publishedAt,
  };
}
const changedFields = (a, b) => FIELDS.filter((k) => String((a || {})[k] ?? '') !== String((b || {})[k] ?? ''));
const hashCode = (code, salt) => crypto.createHash('sha256').update(salt + ':' + code).digest('hex');

// The checks that must pass before the identity goes on public policy pages (release blockers register).
function readiness(pub, checks) {
  const c = checks || {}; const v = pub ? pub.version : 0;
  const rows = [
    ['published', 'Business details published', !!pub],
    ['kyc', 'Legal name and address match the Razorpay KYC', !!(c.kyc && c.kyc.confirmed && c.kyc.version === v)],
    ['mailbox', 'Support mailbox receives email', !!(c.mailbox && c.mailbox.verifiedAtMs && pub && c.mailbox.address === pub.supportEmail)],
    ['phone', 'Support phone answered on a test call', !!(c.phone && c.phone.confirmedAtMs && pub && c.phone.number === pub.phone)],
  ];
  return { items: rows.map(([key, label, ok]) => ({ key, label, ok })), ready: rows.every((r) => r[2]) };
}

const MAIL_TRIES = 5; const MAIL_MINUTES = 15; const MAIL_GAP_SECONDS = 60;

function makeBusinessApi({ db, HttpsError, Timestamp, requirePlatformAdmin, adminAudit, sendEmail, nowMs = () => Date.now(), randomCode }) {
  const pubRef = () => db.doc('platformConfig/business');
  const chkRef = () => db.doc('platformConfig/businessChecks');
  const verRef = (n) => db.doc('businessConfigVersions/' + String(n).padStart(6, '0'));
  const code6 = randomCode || (() => String(crypto.randomInt(0, 1000000)).padStart(6, '0'));
  const bad = (m) => new HttpsError('invalid-argument', m);
  const msOf = (t) => (t && t.toMillis ? t.toMillis() : Number(t) || 0);

  async function state() {
    const [p, c, h] = await Promise.all([pubRef().get(), chkRef().get(), db.collection('businessConfigVersions').orderBy('version', 'desc').limit(20).get()]);
    const pub = p.exists ? p.data() : null; const checks = c.exists ? c.data() : {};
    return { pub, checks, history: h.docs.map((d) => { const x = d.data(); return { version: x.version, publishedAtMs: msOf(x.publishedAt), by: x.byEmail || '', changed: x.changed || [] }; }) };
  }
  const summary = (s) => ({
    published: s.pub ? { ...s.pub, effectiveAt: msOf(s.pub.effectiveAt), publishedAt: msOf(s.pub.publishedAt) } : null,
    draft: s.pub ? Object.fromEntries(FIELDS.map((k) => [k, s.pub[k]])) : { ...DEFAULTS },
    defaults: { ...DEFAULTS }, history: s.history, readiness: readiness(s.pub, s.checks),
    kyc: s.checks.kyc ? { confirmed: !!s.checks.kyc.confirmed, version: s.checks.kyc.version || 0, atMs: s.checks.kyc.atMs || 0 } : null,
    phone: s.checks.phone ? { number: s.checks.phone.number || '', confirmedAtMs: s.checks.phone.confirmedAtMs || 0 } : null,
    mailbox: s.checks.mailbox ? { address: s.checks.mailbox.address || '', sentAtMs: s.checks.mailbox.sentAtMs || 0, verifiedAtMs: s.checks.mailbox.verifiedAtMs || 0 } : null,
  });

  const actions = {
    async get() { return summary(await state()); },

    async publish(request, who) {
      const checked = validate(request.data && request.data.values);
      if (!checked.ok) throw bad(Object.entries(checked.errors).map(([k, m]) => k + ': ' + m).join(' '));
      const v = checked.value;
      const result = await db.runTransaction(async (tx) => {
        const [cur, chk] = await Promise.all([tx.get(pubRef()), tx.get(chkRef())]); const prev = cur.exists ? cur.data() : null;
        const changed = prev ? changedFields(prev, v) : [];
        if (prev && !changed.length) return { version: prev.version, unchanged: true };
        const version = (prev ? Number(prev.version) || 0 : 0) + 1; const at = Timestamp.fromMillis(nowMs());
        const pub = publicView(v, { version, effectiveAt: at, publishedAt: at });
        tx.set(verRef(version), { ...pub, changed, previousVersion: prev ? prev.version : 0, byUid: who.uid, byEmail: who.email });
        tx.set(pubRef(), pub);
        // The KYC confirmation and the mailbox and phone checks stay valid only for the details they checked.
        const old = chk.exists ? chk.data() : {};
        const kycStill = !!(prev && old.kyc && old.kyc.confirmed && old.kyc.version === prev.version && !changed.some((k) => KYC_FIELDS.includes(k)));
        tx.set(chkRef(), { kyc: kycStill ? { ...old.kyc, version } : { confirmed: false, version } }, { merge: true });
        return { version, changed };
      });
      if (!result.unchanged) await adminAudit(who.uid, who.email, 'business-identity-published', '', '', { version: result.version, changed: result.changed });
      return { ...result, ...summary(await state()) };
    },

    async kycConfirm(request, who) {
      const d = request.data || {}; const s = await state();
      if (!s.pub) throw new HttpsError('failed-precondition', 'Publish the business details first.');
      if (Number(d.version) !== s.pub.version) throw new HttpsError('failed-precondition', 'The details changed. Reload and check them again.');
      if (d.confirmed !== true) throw bad('Tick the box only after comparing with your Razorpay account.');
      await chkRef().set({ kyc: { confirmed: true, version: s.pub.version, atMs: nowMs(), byUid: who.uid } }, { merge: true });
      await adminAudit(who.uid, who.email, 'business-kyc-confirmed', '', '', { version: s.pub.version });
      return summary(await state());
    },

    async mailboxSend(request, who) {
      const s = await state(); if (!s.pub) throw new HttpsError('failed-precondition', 'Publish the business details first.');
      const m = s.checks.mailbox || {}; const t = nowMs();
      if (m.sentAtMs && t - m.sentAtMs < MAIL_GAP_SECONDS * 1000) throw new HttpsError('resource-exhausted', 'Wait a minute before sending another code.');
      const code = code6(); const salt = crypto.randomBytes(8).toString('hex');
      const sent = await sendEmail({ to: s.pub.supportEmail, subject: 'AZIZ mailbox check code', text: 'Your AZIZ support mailbox check code is ' + code + '.\n\nType it in Super Admin > Legal & Compliance > Business identity within ' + MAIL_MINUTES + ' minutes. If you did not ask for this, ignore this email.' });
      if (!sent || sent.ok !== true) throw new HttpsError('failed-precondition', 'The email could not be sent: ' + String((sent && (sent.error || sent.hint)) || 'unknown reason').slice(0, 200));
      await chkRef().set({ mailbox: { address: s.pub.supportEmail, salt, codeHash: hashCode(code, salt), sentAtMs: t, wrong: 0, verifiedAtMs: 0 } }, { merge: true });
      await adminAudit(who.uid, who.email, 'business-mailbox-code-sent', '', '', { to: s.pub.supportEmail });
      return { sent: true, to: s.pub.supportEmail };
    },

    async mailboxVerify(request, who) {
      const code = String((request.data || {}).code || '').trim(); if (!/^[0-9]{6}$/.test(code)) throw bad('Type the 6-digit code from the email.');
      const ok = await db.runTransaction(async (tx) => {
        const snap = await tx.get(chkRef()); const m = (snap.exists && snap.data().mailbox) || null;
        if (!m || !m.codeHash) throw new HttpsError('failed-precondition', 'Send a code first.');
        if (nowMs() - m.sentAtMs > MAIL_MINUTES * 60000) throw new HttpsError('deadline-exceeded', 'The code has expired. Send a new one.');
        if ((m.wrong || 0) >= MAIL_TRIES) throw new HttpsError('resource-exhausted', 'Too many wrong codes. Send a new one.');
        if (hashCode(code, m.salt) !== m.codeHash) { tx.set(chkRef(), { mailbox: { wrong: (m.wrong || 0) + 1 } }, { merge: true }); return false; }
        tx.set(chkRef(), { mailbox: { codeHash: '', verifiedAtMs: nowMs(), wrong: 0 } }, { merge: true }); return true;
      });
      if (!ok) throw bad('That code is not right.');
      await adminAudit(who.uid, who.email, 'business-mailbox-verified', '', '', {});
      return summary(await state());
    },

    async phoneConfirm(request, who) {
      const s = await state(); if (!s.pub) throw new HttpsError('failed-precondition', 'Publish the business details first.');
      if ((request.data || {}).confirmed !== true) throw bad('Tick the box only after a test call reached the support phone.');
      await chkRef().set({ phone: { number: s.pub.phone, confirmedAtMs: nowMs(), byUid: who.uid } }, { merge: true });
      await adminAudit(who.uid, who.email, 'business-phone-confirmed', '', '', { number: s.pub.phone });
      return summary(await state());
    },
  };
  const SENSITIVE = ['publish', 'kycConfirm'];

  // What the public pages read (no sign-in). Only the published public fields, or the defaults marked as not yet published.
  async function publicGet() {
    const p = await pubRef().get();
    if (!p.exists) return { ...publicView(validate({}).value, { version: 0, effectiveAt: 0, publishedAt: 0 }), status: 'default' };
    const x = p.data(); return { ...Object.fromEntries([...FIELDS, 'phoneDisplay', 'addressText', 'version', 'status'].map((k) => [k, x[k]])), effectiveAt: msOf(x.effectiveAt), publishedAt: msOf(x.publishedAt) };
  }

  async function handle(request) {
    const action = String((request.data || {}).action || 'get');
    if (!Object.prototype.hasOwnProperty.call(actions, action)) throw bad('Unknown action.');
    const who = await requirePlatformAdmin(request, { sensitive: SENSITIVE.includes(action) });
    return actions[action](request, who);
  }
  return { handle, actions, publicGet };
}

module.exports = { DEFAULTS, FIELDS, KYC_FIELDS, STATES, APP_STATUS, validate, normalPhone, phoneText, publicView, changedFields, readiness, makeBusinessApi };
