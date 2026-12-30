'use strict';
// Legal & Compliance Phase 02 (LC-004, LC-005, LC-006): website enquiries with a support reference, and the platform team's ticket work.
// supportEnquiries/{ref}            one enquiry (server only; browsers never read or write it)
// supportEnquiries/{ref}/events/{id} its timeline: created, assigned, status, internal note, customer reply, mail result
// supportEnquiryKeys/{hash}        the form's one-time key -> ref, so a retried submit never makes a second enquiry
// supportEnquiryLimits/{key}       per-IP (hashed) and per-email counters for throttling
// supportMailOutbox/{id}           every email this sends; failures are retried by a schedule
// platformConfig/enquirySla        internal response targets (not a public promise)
// Attachments: Storage supportEnquiries/{ref}/attachment.<ext> (no Storage rule opens this path, so only the server reaches it).

const crypto = require('crypto');

const CATEGORIES = [
  ['general', 'General enquiry'], ['technical', 'Technical support'], ['billing', 'Billing and payment'], ['refund', 'Refund and cancellation'],
  ['school-registration', 'School registration'], ['tuition', 'Tuition teacher help'], ['coaching', 'Coaching centre help'], ['aziz-one', 'AZIZ One app'],
  ['demo', 'Book a demo'], ['partnership', 'Partnership'], ['privacy', 'Data privacy or grievance'], ['existing-customer', 'Existing customer support'],
  ['feedback', 'Feature request or feedback'], // Account Centre ACC137: same ticket list, no second store
];
const ROLES = [['school-owner', 'School owner'], ['principal', 'Principal'], ['teacher', 'Teacher or staff'], ['parent', 'Parent or guardian'], ['student', 'Student'],
  ['tuition-teacher', 'Tuition teacher'], ['coaching-centre', 'Coaching centre'], ['prospective', 'Thinking of joining'], ['other', 'Other']];
const CAT = new Set(CATEGORIES.map((c) => c[0])); const ROLE = new Set(ROLES.map((r) => r[0]));
const STATUS = ['open', 'assigned', 'waiting', 'resolved', 'closed'];
const NEXT = { open: ['assigned', 'waiting', 'resolved', 'closed'], assigned: ['open', 'waiting', 'resolved', 'closed'], waiting: ['assigned', 'resolved', 'closed'], resolved: ['closed', 'open'], closed: ['open'] };
const compliance = require('./compliance'); // LC-036, LC-042, LC-043
const RESTRICTED = new Set(['privacy']); // privacy requests: only the Super Admin or staff with the privacy permission (LC-042)
const ATTACH = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' };
const ATTACH_MAX = 2 * 1024 * 1024;
const LIMITS = { ipHour: 5, ipDay: 15, emailDay: 5 };
const MAIL_TRIES = 5;
const DEFAULT_SLA = { firstResponseHours: 24, resolveHours: 120 };
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const text = (v, max) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const line = (v, max) => text(v, max).replace(/\n/g, ' ');
const EMAIL = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;
function mobile(v) { let d = String(v || '').replace(/[^0-9]/g, ''); if (d.length === 12 && d.startsWith('91')) d = d.slice(2); if (d.length === 11 && d.startsWith('0')) d = d.slice(1); return /^[6-9][0-9]{9}$/.test(d) ? '+91' + d : ''; }
const istDay = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const istHour = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 13);

// The form as the server sees it. Returns { ok, value, errors, spam }.
function validateEnquiry(input, nowMs) {
  const d = input && typeof input === 'object' ? input : {}; const errors = {};
  const v = {
    name: line(d.name, 80), email: line(d.email, 120).toLowerCase(), mobile: '', institution: line(d.institution, 120),
    role: String(d.role || ''), category: String(d.category || ''), subject: line(d.subject, 120), message: text(d.message, 3000),
  };
  if (v.name.length < 2) errors.name = 'Write your full name.';
  if (!EMAIL.test(v.email)) errors.email = 'Write a real email address so we can reply.';
  if (d.mobile) { v.mobile = mobile(d.mobile); if (!v.mobile) errors.mobile = 'Write a 10-digit Indian mobile number, or leave it empty.'; }
  if (!ROLE.has(v.role)) errors.role = 'Choose who you are.';
  if (!CAT.has(v.category)) errors.category = 'Choose what your enquiry is about.';
  if (v.subject.length < 3) errors.subject = 'Write a short subject.';
  if (v.message.length < 20) errors.message = 'Tell us a little more (at least 20 characters).';
  if (d.privacyAck !== true) errors.privacyAck = 'Tick the box to confirm you have read the privacy policy.';
  const key = String(d.key || ''); if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) errors.key = 'Reload the page and try again.';
  // Spam signals: the hidden "website" box is filled, or the form was sent less than 3 seconds after it opened (or from a stale/odd clock).
  const started = Number(d.startedMs) || 0; const spam = !!String(d.website || '').trim() || !started || nowMs - started < 3000 || nowMs - started > 2 * 86400000;
  return { ok: Object.keys(errors).length === 0, value: v, errors, spam, key };
}

// Attachment screening (LC-005): type by content (not by name), size, and no active content in a PDF.
// This is a basic screen, not an antivirus scan; files are kept private and only the platform team downloads them.
function screenAttachment(att) {
  if (!att) return { ok: true, file: null };
  const type = String(att.type || ''); const ext = ATTACH[type]; if (!ext) return { ok: false, error: 'Attach a PDF, PNG or JPG file only.' };
  const b64 = String(att.data || ''); if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length > Math.ceil(ATTACH_MAX / 3) * 4 + 4) return { ok: false, error: 'The file is larger than 2 MB.' };
  const buf = Buffer.from(b64, 'base64'); if (!buf.length || buf.length > ATTACH_MAX) return { ok: false, error: 'The file is larger than 2 MB.' };
  const head = buf.subarray(0, 8);
  const magic = ext === 'pdf' ? head.subarray(0, 5).toString('latin1') === '%PDF-' : ext === 'png' ? head.equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) : head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (!magic) return { ok: false, error: 'The file is not really a ' + ext.toUpperCase() + '.' };
  if (ext === 'pdf' && /\/(JavaScript|JS|Launch|EmbeddedFile|RichMedia|XFA)\b/.test(buf.toString('latin1'))) return { ok: false, error: 'This PDF has scripts or embedded files. Print it to a plain PDF and try again.' };
  const name = line(att.name, 80).replace(/[^A-Za-z0-9 ._()-]/g, '_') || 'attachment.' + ext;
  return { ok: true, file: { buf, ext, type, name, size: buf.length, sha256: sha(buf) } };
}

function makeRef(rand) { const b = rand(5); let s = ''; for (let i = 0; i < 5; i++) s += REF_ALPHABET[b[i] % REF_ALPHABET.length]; return s; }
function canMove(from, to) { return (NEXT[from] || []).includes(to); }
const maskEmail = (e) => { const [u, dmn] = String(e || '').split('@'); return u && dmn ? u.slice(0, 2) + '***@' + dmn : ''; };
const initials = (n) => String(n || '').split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase() + '.').join(' ');
const csvCell = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
function slaFor(cfg, category) { const c = (cfg && cfg.byCategory && cfg.byCategory[category]) || {}; return { firstResponseHours: c.firstResponseHours || (cfg && cfg.firstResponseHours) || DEFAULT_SLA.firstResponseHours, resolveHours: c.resolveHours || (cfg && cfg.resolveHours) || DEFAULT_SLA.resolveHours }; }
function cleanSla(d) {
  const n = (v, lo, hi) => { const x = Math.round(Number(v)); return Number.isFinite(x) && x >= lo && x <= hi ? x : null; };
  const out = { firstResponseHours: n(d && d.firstResponseHours, 1, 720), resolveHours: n(d && d.resolveHours, 1, 2160), byCategory: {} };
  if (!out.firstResponseHours || !out.resolveHours) return null; if (out.resolveHours < out.firstResponseHours) return null;
  for (const [k] of CATEGORIES) { const c = d && d.byCategory && d.byCategory[k]; if (!c) continue; const f = n(c.firstResponseHours, 1, 720); const r = n(c.resolveHours, 1, 2160); if (f && r && r >= f) out.byCategory[k] = { firstResponseHours: f, resolveHours: r }; }
  return out;
}

function makeSupport(deps) {
  const { db, getBucket, HttpsError, Timestamp, sendEmail, logger, nowMs = () => Date.now(), randomBytes = (n) => crypto.randomBytes(n), privacyVersion = '' } = deps;
  const enq = (ref) => db.doc('supportEnquiries/' + ref);
  const msOf = (t) => (t && t.toMillis ? t.toMillis() : Number(t) || 0);
  const catLabel = (k) => (CATEGORIES.find((c) => c[0] === k) || [k, k])[1];
  async function supportAddress() { const b = await db.doc('platformConfig/business').get(); return (b.exists && EMAIL.test(b.data().supportEmail)) ? b.data().supportEmail : 'support@azizschoolmanagementsystem.com'; }
  async function slaCfg() { const s = await db.doc('platformConfig/enquirySla').get(); return s.exists ? s.data() : {}; }

  // Every email goes through the outbox so a failure is retried, never lost.
  async function mail(ref, kind, to, subject, body) {
    const id = ref + '-' + kind + '-' + nowMs().toString(36) + '-' + randomBytes(2).toString('hex'); const row = db.doc('supportMailOutbox/' + id);
    await row.set({ ref, kind, to, subject, text: body, status: 'sending', tries: 0, createdAtMs: nowMs() });
    return deliver(row);
  }
  async function deliver(row) {
    const snap = await row.get(); const m = snap.data(); let res;
    try { res = await sendEmail({ to: m.to, subject: m.subject, text: m.text }); } catch (error) { res = { ok: false, error: String(error && error.message || error) }; }
    const tries = (m.tries || 0) + 1; const ok = !!(res && res.ok === true);
    const status = ok ? 'sent' : tries >= MAIL_TRIES ? 'failed' : 'retry';
    await row.update({ status, tries, lastError: ok ? '' : String((res && (res.error || res.hint)) || 'unknown').slice(0, 200), nextAtMs: ok ? 0 : nowMs() + tries * 30 * 60000, ...(ok ? { sentAtMs: nowMs() } : {}) });
    await db.collection('supportEnquiries/' + m.ref + '/events').add({ type: 'mail', internal: true, text: m.kind + ' email to ' + maskEmail(m.to) + ': ' + status + (ok ? '' : ' (' + String((res && (res.error || res.hint)) || '').slice(0, 120) + ')'), by: 'system', atMs: nowMs() });
    await enq(m.ref).set({ mail: { [m.kind]: status } }, { merge: true });
    return status;
  }
  async function retryMail() {
    const due = await db.collection('supportMailOutbox').where('status', '==', 'retry').limit(50).get(); let tried = 0;
    for (const d of due.docs) { if ((d.data().nextAtMs || 0) > nowMs()) continue; tried++; try { await deliver(d.ref); } catch (error) { logger && logger.warn('mail retry failed', error); } }
    return { tried };
  }

  // Counts one submission against the per-IP and per-email limits. Throws when a limit is reached.
  async function throttle(ip, email) {
    const t = nowMs(); const day = istDay(t); const hour = istHour(t);
    const ipKey = sha('ip|' + ip + '|' + day); const emKey = sha('em|' + email + '|' + day);
    await db.runTransaction(async (tx) => {
      const [a, b] = await Promise.all([tx.get(db.doc('supportEnquiryLimits/' + ipKey)), tx.get(db.doc('supportEnquiryLimits/' + emKey))]);
      const ia = a.exists ? a.data() : { day: 0, hours: {} }; const eb = b.exists ? b.data() : { day: 0 };
      if ((ia.hours && ia.hours[hour] || 0) >= LIMITS.ipHour || (ia.day || 0) >= LIMITS.ipDay || (eb.day || 0) >= LIMITS.emailDay) throw new HttpsError('resource-exhausted', 'Too many messages from here today. Please email or call us instead.');
      tx.set(db.doc('supportEnquiryLimits/' + ipKey), { day: (ia.day || 0) + 1, hours: { [hour]: ((ia.hours && ia.hours[hour]) || 0) + 1 }, expiresAtMs: t + 2 * 86400000 }, { merge: true });
      tx.set(db.doc('supportEnquiryLimits/' + emKey), { day: (eb.day || 0) + 1, expiresAtMs: t + 2 * 86400000 }, { merge: true });
    });
    return ipKey.slice(0, 16);
  }

  // LC-005: one website submission -> one enquiry with a reference. Same form key again -> the same reference, nothing new.
  async function submit(data, ip) {
    const t = nowMs(); const chk = validateEnquiry(data, t);
    if (!chk.ok) { const e = new HttpsError('invalid-argument', 'Please fix the highlighted fields.'); e.fields = chk.errors; throw e; }
    if (chk.spam) throw new HttpsError('failed-precondition', 'Please wait a moment and send the form again.');
    const keyRef = db.doc('supportEnquiryKeys/' + sha('key|' + chk.key));
    const seen = await keyRef.get(); if (seen.exists) return { ref: seen.data().ref, duplicate: true };
    const att = screenAttachment(data && data.attachment); if (!att.ok) { const e = new HttpsError('invalid-argument', att.error); e.fields = { attachment: att.error }; throw e; }
    const ipTag = await throttle(String(ip || 'unknown'), chk.value.email);
    const sla = slaFor(await slaCfg(), chk.value.category);
    let ref = ''; const v = chk.value;
    for (let i = 0; i < 6 && !ref; i++) {
      const cand = 'AZ-' + istDay(t).slice(2).replace(/-/g, '') + '-' + makeRef(randomBytes);
      try {
        await db.runTransaction(async (tx) => {
          const k = await tx.get(keyRef); if (k.exists) { ref = k.data().ref; return; }
          const doc = { ref: cand, status: 'open', ...v, source: 'website', ipTag, privacyAckAtMs: t, privacyVersion, attachment: null, assignedTo: '', assignedEmail: '',
            createdAt: Timestamp.fromMillis(t), createdAtMs: t, updatedAtMs: t, firstResponseAtMs: 0, resolvedAtMs: 0,
            dueFirstAtMs: t + sla.firstResponseHours * 3600000, dueResolveAtMs: t + sla.resolveHours * 3600000, mail: {} };
          tx.create(enq(cand), doc); tx.set(keyRef, { ref: cand, atMs: t });
          tx.set(db.doc('supportEnquiries/' + cand + '/events/0-created'), { type: 'created', internal: false, text: 'Enquiry received from the website (' + catLabel(v.category) + ').', by: 'customer', atMs: t });
          ref = cand;
        });
      } catch (error) { if (error && (error.code === 6 || /already exists/i.test(String(error.message)))) continue; throw error; }
    }
    if (!ref) throw new HttpsError('unavailable', 'Could not save your enquiry. Please try again.');
    if (att.file) {
      const path = 'supportEnquiries/' + ref + '/attachment.' + att.file.ext;
      try { await getBucket().file(path).save(att.file.buf, { resumable: false, contentType: att.file.type, metadata: { contentDisposition: 'attachment', metadata: { ref, sha256: att.file.sha256 } } });
        await enq(ref).update({ attachment: { path, name: att.file.name, type: att.file.type, size: att.file.size, sha256: att.file.sha256, screen: 'type, size and active-content checks passed' } }); }
      catch (error) { logger && logger.error('attachment save failed', error); await enq(ref).update({ attachment: { failed: true, name: att.file.name } }); }
    }
    const support = await supportAddress();
    await mail(ref, 'ack', v.email, 'We received your enquiry ' + ref, 'Hello ' + v.name + ',\n\nThank you for contacting AZIZ School Management System. Your support reference is ' + ref + '.\n\nSubject: ' + v.subject
      + '\n\nOur team will reply to this email address. Please quote ' + ref + ' if you write or call us.\n\nWe never ask for passwords, OTPs, card PINs, CVVs or UPI PINs.\n\nAZIZ School Management System\n' + support + ' · +91 9242298694');
    await mail(ref, 'staff', support, '[' + ref + '] ' + catLabel(v.category) + ': ' + v.subject, 'New website enquiry ' + ref + '\nCategory: ' + catLabel(v.category) + '\nFrom: ' + v.name + (v.institution ? ' (' + v.institution + ')' : '')
      + '\nRole: ' + v.role + '\n\nOpen it in Super Admin > Legal & Compliance > Enquiries. Personal details are kept there, not in this email.');
    return { ref, duplicate: false };
  }

  // ----- the platform team's side (LC-006) -----
  async function who(request) {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
    const uid = request.auth.uid; const email = String(request.auth.token?.email || '');
    const [a, s] = await Promise.all([db.doc('platformAdmins/' + uid).get(), db.doc('platformStaff/' + uid).get()]);
    // LC-036 and LC-042: the owner sees everything; others see only what their roles allow (privacy tickets, payment tickets).
    const acc = compliance.deskAccess({ admin: a.exists ? a.data() : null, staff: s.exists ? s.data() : null });
    if (acc.ok) return { uid, email, admin: a.exists && acc.owner, privacy: acc.privacy, payments: acc.payments };
    throw new HttpsError('permission-denied', 'Only the Super Admin or support staff can open enquiries.');
  }
  const allowed = (me, e) => compliance.deskAllowed({ privacy: me.privacy, payments: me.payments !== false }, e.category);
  async function load(me, ref) {
    if (!/^AZ-[0-9]{6}-[A-Z0-9]{5}$/.test(String(ref || ''))) throw new HttpsError('invalid-argument', 'Unknown reference.');
    const s = await enq(ref).get(); if (!s.exists || !allowed(me, s.data())) throw new HttpsError('not-found', 'Unknown reference.'); return s.data();
  }
  const row = (e, t) => ({ ref: e.ref, status: e.status, category: e.category, categoryLabel: catLabel(e.category), subject: e.subject, name: e.name, institution: e.institution || '',
    assignedEmail: e.assignedEmail || '', createdAtMs: e.createdAtMs, updatedAtMs: e.updatedAtMs, firstResponseAtMs: e.firstResponseAtMs || 0,
    overdue: !['resolved', 'closed'].includes(e.status) && ((!e.firstResponseAtMs && t > e.dueFirstAtMs) || t > e.dueResolveAtMs), hasAttachment: !!(e.attachment && e.attachment.path), mail: e.mail || {} });
  async function event(ref, ev) { await db.collection('supportEnquiries/' + ref + '/events').add({ ...ev, atMs: nowMs() }); }

  const actions = {
    async list(me, d) {
      // No composite index: one status is filtered alone and sorted here; "all" uses the single-field date order.
      const st = String(d.status || '');
      const snap = STATUS.includes(st) ? await db.collection('supportEnquiries').where('status', '==', st).limit(500).get() : await db.collection('supportEnquiries').orderBy('createdAtMs', 'desc').limit(300).get(); const t = nowMs(); const cat = String(d.category || ''); const words = line(d.q, 60).toLowerCase();
      const items = snap.docs.map((x) => x.data()).sort((x, y) => y.createdAtMs - x.createdAtMs).filter((e) => allowed(me, e) && (!cat || e.category === cat) && (!words || [e.ref, e.subject, e.name, e.email, e.institution].some((f) => String(f || '').toLowerCase().includes(words))));
      const counts = Object.fromEntries(STATUS.map((s) => [s, 0])); items.forEach((e) => { counts[e.status] = (counts[e.status] || 0) + 1; });
      return { items: items.slice(0, 100).map((e) => row(e, t)), counts, total: items.length, categories: CATEGORIES, statuses: STATUS };
    },
    async get(me, d) {
      const e = await load(me, d.ref); const ev = await db.collection('supportEnquiries/' + e.ref + '/events').orderBy('atMs').limit(200).get();
      return { ...row(e, nowMs()), email: e.email, mobile: e.mobile || '', role: e.role, message: e.message, attachment: e.attachment && e.attachment.path ? { name: e.attachment.name, type: e.attachment.type, size: e.attachment.size, screen: e.attachment.screen } : null,
        dueFirstAtMs: e.dueFirstAtMs, dueResolveAtMs: e.dueResolveAtMs, resolvedAtMs: e.resolvedAtMs || 0, verifiedAtMs: e.verifiedAtMs || 0, verifiedBy: e.verifiedBy || '', privacyRequestId: e.privacyRequestId || '', next: NEXT[e.status] || [], source: e.source || 'website', reference: e.reference || '', diagnostics: e.diagnostics || null,
        events: ev.docs.map((x) => { const v = x.data(); return { type: v.type, internal: !!v.internal, text: v.text, by: v.by, atMs: v.atMs }; }) };
    },
    async attachment(me, d) {
      const e = await load(me, d.ref); if (!e.attachment || !e.attachment.path) throw new HttpsError('not-found', 'No file with this enquiry.');
      const [buf] = await getBucket().file(e.attachment.path).download(); await event(e.ref, { type: 'note', internal: true, text: 'Attachment opened by ' + me.email, by: me.email });
      return { name: e.attachment.name, type: e.attachment.type, data: buf.toString('base64') };
    },
    async staff() {
      const [a, s] = await Promise.all([db.collection('platformAdmins').limit(20).get(), db.collection('platformStaff').limit(200).get()]);
      return { people: [...a.docs.map((x) => ({ uid: x.id, email: String(x.data().email || 'Super Admin') })), ...s.docs.filter((x) => x.data().status === 'active' && x.data().perms && x.data().perms.support).map((x) => ({ uid: x.id, email: String(x.data().email || x.id) }))] };
    },
    async assign(me, d) {
      const e = await load(me, d.ref); const to = String(d.to || '');
      let email = '';
      if (to) { const [a, s] = await Promise.all([db.doc('platformAdmins/' + to).get(), db.doc('platformStaff/' + to).get()]);
        if (a.exists) email = String(a.data().email || 'Super Admin'); else if (s.exists && s.data().status === 'active' && s.data().perms && s.data().perms.support) email = String(s.data().email || to); else throw new HttpsError('invalid-argument', 'That person cannot take enquiries.'); }
      const status = to ? (e.status === 'open' ? 'assigned' : e.status) : (e.status === 'assigned' ? 'open' : e.status);
      await enq(e.ref).update({ assignedTo: to, assignedEmail: email, status, updatedAtMs: nowMs() });
      await event(e.ref, { type: 'assigned', internal: true, text: to ? 'Assigned to ' + email : 'Unassigned', by: me.email });
      return actions.get(me, d);
    },
    async status(me, d) {
      const e = await load(me, d.ref); const to = String(d.to || ''); if (!canMove(e.status, to)) throw new HttpsError('failed-precondition', 'An enquiry that is ' + e.status + ' cannot move to ' + to + '.');
      const t = nowMs(); await enq(e.ref).update({ status: to, updatedAtMs: t, ...(to === 'resolved' ? { resolvedAtMs: t } : {}), ...(to === 'open' ? { resolvedAtMs: 0 } : {}) });
      await event(e.ref, { type: 'status', internal: true, text: 'Status: ' + e.status + ' -> ' + to, by: me.email });
      return actions.get(me, d);
    },
    async note(me, d) {
      const e = await load(me, d.ref); const body = text(d.text, 2000); if (body.length < 1) throw new HttpsError('invalid-argument', 'Write the note.');
      await enq(e.ref).update({ updatedAtMs: nowMs() }); await event(e.ref, { type: 'note', internal: true, text: body, by: me.email });
      return actions.get(me, d);
    },
    // A reply the customer sees: emailed to them and kept in the timeline. Never asks for passwords or PINs.
    async reply(me, d) {
      const e = await load(me, d.ref); const body = text(d.text, 4000); if (body.length < 1) throw new HttpsError('invalid-argument', 'Write the reply.');
      if (/\b(otp|cvv|upi pin|password|card pin)\b/i.test(body) && /\b(send|share|tell|give)\b/i.test(body)) throw new HttpsError('invalid-argument', 'A reply must never ask for an OTP, CVV, UPI PIN, card PIN or password.');
      const then = ['waiting', 'resolved'].includes(d.then) ? d.then : 'waiting'; const t = nowMs();
      if (e.status === 'closed') throw new HttpsError('failed-precondition', 'Reopen the enquiry before replying.');
      await event(e.ref, { type: 'reply', internal: false, text: body, by: me.email });
      await enq(e.ref).update({ status: then, updatedAtMs: t, ...(e.firstResponseAtMs ? {} : { firstResponseAtMs: t }), ...(then === 'resolved' ? { resolvedAtMs: t } : {}) });
      const support = await supportAddress();
      const sent = await mail(e.ref, 'reply', e.email, 'Re: [' + e.ref + '] ' + e.subject, 'Hello ' + e.name + ',\n\n' + body + '\n\nReference: ' + e.ref + '\nAZIZ School Management System · ' + support + ' · +91 9242298694');
      return { ...(await actions.get(me, d)), mailStatus: sent };
    },
    // LC-042: who is asking is checked before a privacy ticket is acted on, and the check is kept in the timeline.
    async verify(me, d) {
      const e = await load(me, d.ref); if (e.category !== 'privacy') throw new HttpsError('failed-precondition', 'Only privacy tickets need an identity check.');
      const m = compliance.VERIFY_METHODS.find((x) => x[0] === d.method); if (!m) throw new HttpsError('invalid-argument', 'Choose how the identity was checked.');
      const t = nowMs(); await enq(e.ref).update({ verifiedAtMs: t, verifiedBy: me.email, verifiedHow: m[0], updatedAtMs: t });
      await event(e.ref, { type: 'note', internal: true, text: 'Identity checked: ' + m[1] + (d.note ? ' · ' + text(d.note, 200) : ''), by: me.email });
      if (deps.audit) await deps.audit(me, 'privacy-identity-checked', { ref: e.ref, method: m[0] });
      return actions.get(me, d);
    },
    // LC-042: a privacy ticket becomes a tracked data request (with its 48-hour, 30-day and 90-day dates), apart from the payment desk.
    async toPrivacy(me, d) {
      const e = await load(me, d.ref); if (e.category !== 'privacy') throw new HttpsError('failed-precondition', 'Only privacy tickets move to data requests.');
      if (!e.verifiedAtMs) throw new HttpsError('failed-precondition', 'Check who is asking first (Identity check).');
      if (e.privacyRequestId) return { ...(await actions.get(me, d)), privacyRequestId: e.privacyRequestId };
      if (!['access', 'correction', 'deletion', 'grievance'].includes(d.kind)) throw new HttpsError('invalid-argument', 'Choose the kind of request.');
      if (!deps.privacyCreate) throw new HttpsError('unavailable', 'Data requests are not available here.');
      const id = await deps.privacyCreate({ kind: d.kind, enquiryRef: e.ref, by: me, summary: 'From website enquiry ' + e.ref + ': ' + String(e.subject || '').slice(0, 200) });
      await enq(e.ref).update({ privacyRequestId: id, updatedAtMs: nowMs() });
      await event(e.ref, { type: 'note', internal: true, text: 'Moved to data request ' + id + ' (' + d.kind + ')', by: me.email });
      return { ...(await actions.get(me, d)), privacyRequestId: id };
    },
    // LC-043: counts, reply and resolution times and backlog for a date range in India time. No names, emails or messages.
    async report(me, d) {
      const rg = compliance.rangeOf(d.from, d.to, nowMs()); if (rg.error) throw new HttpsError('invalid-argument', rg.error);
      const snap = await db.collection('supportEnquiries').orderBy('createdAtMs', 'desc').limit(5000).get();
      const tickets = snap.docs.map((x) => x.data()).filter((x) => allowed(me, x)).map((x) => ({ category: x.category, status: x.status, createdAtMs: x.createdAtMs, firstResponseAtMs: x.firstResponseAtMs || 0, resolvedAtMs: x.resolvedAtMs || 0 }));
      const r = compliance.supportReport(tickets, rg, nowMs()); return { ...r, csv: compliance.reportCsv(r, catLabel), limited: snap.size >= 5000, seesPrivacy: !!me.privacy, seesPayments: me.payments !== false };
    },
    async slaGet() { const c = await slaCfg(); return { ...DEFAULT_SLA, ...c, byCategory: c.byCategory || {}, categories: CATEGORIES }; },
    async slaSave(me, d) {
      if (!me.admin) throw new HttpsError('permission-denied', 'Only the Super Admin changes the targets.');
      const c = cleanSla(d); if (!c) throw new HttpsError('invalid-argument', 'Use whole hours: first reply 1 to 720, resolution 1 to 2160 and not shorter than the first reply.');
      await db.doc('platformConfig/enquirySla').set({ ...c, setAtMs: nowMs(), setBy: me.email }); return actions.slaGet();
    },
    // Redacted export: no message text, masked email, initials only.
    async export(me, d) {
      const from = Number(d.fromMs) || 0; const to = Number(d.toMs) || nowMs(); if (to < from) throw new HttpsError('invalid-argument', 'The end date is before the start date.');
      const snap = await db.collection('supportEnquiries').where('createdAtMs', '>=', from).where('createdAtMs', '<=', to).orderBy('createdAtMs').limit(5000).get();
      const iso = (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ') + ' IST' : '');
      const rows = [['Reference', 'Created', 'Category', 'Status', 'From', 'Email', 'Assigned', 'First reply', 'Resolved', 'Hours to first reply']];
      snap.docs.map((x) => x.data()).filter((e) => allowed(me, e)).forEach((e) => rows.push([e.ref, iso(e.createdAtMs), catLabel(e.category), e.status, initials(e.name), maskEmail(e.email), e.assignedEmail || '', iso(e.firstResponseAtMs), iso(e.resolvedAtMs), e.firstResponseAtMs ? ((e.firstResponseAtMs - e.createdAtMs) / 3600000).toFixed(1) : '']));
      return { csv: rows.map((r) => r.map(csvCell).join(',')).join('\r\n'), count: rows.length - 1 };
    },
  };

  // ---------- Account Centre Mark 05 (ACC131-ACC137): the signed-in person's own tickets, in the same list the team works from ----------
  // Never a password, OTP, card PIN, CVV or UPI PIN: a message that seems to hold a card number or such a secret is refused, not stored.
  const SECRET = [/\b(?:\d[ -]?){13,19}\b/, /\b(otp|cvv|cvc|upi pin|card pin|mpin)\b\s*(is|:|=|-)?\s*\d{3,8}\b/i, /\bpassword\s*(is|:|=)\s*\S+/i];
  const holdsSecret = (t) => SECRET.some((r) => r.test(String(t || '')));
  const ACCOUNT_CATS = ['technical', 'billing', 'refund', 'demo', 'feedback', 'aziz-one', 'existing-customer', 'general'];
  async function submitSignedIn(request, info) {
    if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const uid = request.auth.uid; const email = String(request.auth.token?.email || '').toLowerCase(); const d = request.data || {}; const t = nowMs();
    if (!EMAIL.test(email)) throw new HttpsError('failed-precondition', 'Your account has no email address to reply to.');
    const category = ACCOUNT_CATS.includes(d.category) ? d.category : ''; if (!category) throw new HttpsError('invalid-argument', 'Choose what it is about.');
    const subject = line(d.subject, 120); const message = text(d.message, 3000);
    // Signed-in people are not spam: any non-empty subject and message is fine (the public website form keeps its own spam checks).
    if (subject.length < 1) throw new HttpsError('invalid-argument', 'Write a subject.'); if (message.length < 1) throw new HttpsError('invalid-argument', 'Write your message.');
    if (holdsSecret(subject) || holdsSecret(message) || holdsSecret(d.reference)) throw new HttpsError('invalid-argument', 'Please remove the card number, PIN, OTP or password from your message. AZIZ never needs them.');
    // ACC135: only short references a person can safely share (bill number, Razorpay payment or order id).
    let reference = '';
    if (d.reference) { reference = line(d.reference, 60); if (!/^(INV-[A-Za-z0-9-]{3,50}|pay_[A-Za-z0-9]{6,30}|order_[A-Za-z0-9]{6,30})$/.test(reference)) throw new HttpsError('invalid-argument', 'Use the bill number (INV-...) or the Razorpay payment id (pay_...), or leave it empty.'); }
    // ACC134: a few safe facts about the browser, only when the person ticks the box. Never cookies, passwords or page content.
    let diag = null;
    if (d.diagnostics && typeof d.diagnostics === 'object' && d.shareDiagnostics === true) { const g = d.diagnostics; diag = { browser: line(g.browser, 80), screen: line(g.screen, 20), page: line(g.page, 80), language: line(g.language, 20), timeZone: line(g.timeZone, 40), online: g.online === true }; }
    const key = String(d.key || ''); if (!/^[A-Za-z0-9-]{16,64}$/.test(key)) throw new HttpsError('invalid-argument', 'Reload the page and try again.');
    const keyRef = db.doc('supportEnquiryKeys/' + sha('acct|' + uid + '|' + key)); const seen = await keyRef.get(); if (seen.exists) return { ref: seen.data().ref, duplicate: true };
    const day = istDay(t); const lim = db.doc('supportEnquiryLimits/acct-' + sha(uid).slice(0, 24) + '-' + day);
    await db.runTransaction(async (tx) => { const l = await tx.get(lim); const n = l.exists ? Number(l.data().n) || 0 : 0; if (n >= 10) throw new HttpsError('resource-exhausted', 'You have sent 10 requests today. AZIZ will answer those first.'); tx.set(lim, { n: n + 1, day }); });
    const sla = slaFor(await slaCfg(), category); let ref = '';
    for (let i = 0; i < 6 && !ref; i++) {
      const cand = 'AZ-' + day.slice(2).replace(/-/g, '') + '-' + makeRef(randomBytes);
      try {
        await db.runTransaction(async (tx) => {
          const k = await tx.get(keyRef); if (k.exists) { ref = k.data().ref; return; }
          tx.create(enq(cand), { ref: cand, status: 'open', name: line(info.name || email.split('@')[0], 80), email, mobile: '', institution: line(info.place, 120), role: info.role || 'other', category, subject, message,
            reference, diagnostics: diag, uid, source: 'account', privacyAckAtMs: t, privacyVersion, attachment: null, assignedTo: '', assignedEmail: '', createdAt: Timestamp.fromMillis(t), createdAtMs: t, updatedAtMs: t,
            firstResponseAtMs: 0, resolvedAtMs: 0, dueFirstAtMs: t + sla.firstResponseHours * 3600000, dueResolveAtMs: t + sla.resolveHours * 3600000, mail: {} });
          tx.set(keyRef, { ref: cand, atMs: t });
          tx.set(db.doc('supportEnquiries/' + cand + '/events/0-created'), { type: 'created', internal: false, text: 'Request sent from the Account Centre (' + catLabel(category) + ').', by: 'customer', atMs: t });
          ref = cand;
        });
      } catch (error) { if (error && (error.code === 6 || /already exists/i.test(String(error.message)))) continue; throw error; }
    }
    if (!ref) throw new HttpsError('unavailable', 'Could not save your request. Please try again.');
    const support = await supportAddress();
    await mail(ref, 'ack', email, 'We received your request ' + ref, 'Hello,\n\nYour AZIZ support reference is ' + ref + '.\nSubject: ' + subject + '\n\nYou can follow it in My account > Help and support. We reply to this email too.\n\nWe never ask for passwords, OTPs, card PINs, CVVs or UPI PINs.\n\nAZIZ School Management System\n' + support);
    await mail(ref, 'staff', support, '[' + ref + '] ' + catLabel(category) + ': ' + subject, 'New request ' + ref + ' from the Account Centre.\nCategory: ' + catLabel(category) + '\n\nOpen it in Super Admin > Legal & Compliance > Enquiries.');
    return { ref, duplicate: false };
  }
  // ACC132-ACC133: only the person's own tickets, and only what they may see: never internal notes or who on the team did what.
  // A status change is shown as its new status only (the team member's name and email stay private).
  const publicEvent = (e) => ({ type: e.type, text: e.type === 'status' ? '' : String(e.text || '').slice(0, 4000), status: e.type === 'status' ? String((/-> *([a-z]+)/.exec(String(e.text || '')) || [])[1] || '') : '', byCustomer: e.by === 'customer', atMs: Number(e.atMs) || 0 });
  async function mine(request) {
    if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const snap = await db.collection('supportEnquiries').where('uid', '==', request.auth.uid).limit(50).get();
    const items = snap.docs.map((x) => x.data()).sort((a, z) => z.createdAtMs - a.createdAtMs);
    const out = [];
    for (const e of items.slice(0, 30)) {
      const ev = await db.collection('supportEnquiries/' + e.ref + '/events').limit(60).get();
      const events = ev.docs.map((x) => x.data()).filter((x) => (x.type === 'status' || x.internal !== true) && ['created', 'reply', 'status', 'customer'].includes(x.type)).sort((a, z) => (a.atMs || 0) - (z.atMs || 0)).map(publicEvent);
      out.push({ ref: e.ref, status: e.status, category: e.category, categoryLabel: catLabel(e.category), subject: e.subject, createdAtMs: e.createdAtMs, updatedAtMs: e.updatedAtMs, reference: e.reference || '', events });
    }
    return { items: out, categories: CATEGORIES.filter((c) => ACCOUNT_CATS.includes(c[0])) };
  }
  // The person adds to their own ticket; a resolved one opens again.
  async function customerReply(request) {
    if (!request.auth || !request.auth.uid) throw new HttpsError('unauthenticated', 'Sign in first.');
    const d = request.data || {}; const ref = String(d.ref || ''); if (!/^AZ-[0-9]{6}-[A-Z0-9]{5}$/.test(ref)) throw new HttpsError('invalid-argument', 'Unknown reference.');
    const s = await enq(ref).get(); if (!s.exists || s.data().uid !== request.auth.uid) throw new HttpsError('not-found', 'Unknown reference.');
    const body = text(d.text, 3000); if (body.length < 1) throw new HttpsError('invalid-argument', 'Write your message.'); if (holdsSecret(body)) throw new HttpsError('invalid-argument', 'Please remove the card number, PIN, OTP or password. AZIZ never needs them.');
    const e = s.data(); if (e.status === 'closed') throw new HttpsError('failed-precondition', 'This request is closed. Start a new one and mention ' + ref + '.');
    await event(ref, { type: 'customer', internal: false, text: body, by: 'customer' });
    await enq(ref).update({ status: ['resolved', 'waiting'].includes(e.status) ? 'open' : e.status, updatedAtMs: nowMs() });
    const support = await supportAddress(); await mail(ref, 'staff', support, '[' + ref + '] New message from the customer', 'The customer added a message to ' + ref + '. Open it in Super Admin > Legal & Compliance > Enquiries.');
    return { ok: true };
  }

  async function handle(request) {
    const d = request.data || {}; const action = String(d.action || 'list');
    if (!Object.prototype.hasOwnProperty.call(actions, action)) throw new HttpsError('invalid-argument', 'Unknown action.');
    const me = await who(request); return actions[action](me, d);
  }
  return { submit, handle, retryMail, actions, deliver, submitSignedIn, mine, customerReply, holdsSecret };
}

module.exports = { CATEGORIES, ROLES, STATUS, NEXT, LIMITS, ATTACH_MAX, DEFAULT_SLA, validateEnquiry, screenAttachment, mobile, canMove, maskEmail, initials, csvCell, cleanSla, slaFor, makeSupport };
