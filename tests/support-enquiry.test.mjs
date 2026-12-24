// Legal & Compliance Phase 02 (LC-004, LC-005, LC-006): the contact form, the server intake and the ticket work.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const se = require('../functions/support-enquiry.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NOW = 1_800_000_000_000;
const good = (o = {}) => ({ key: 'k-1234567890abcdef', startedMs: NOW - 60_000, website: '', name: 'Rina Das', email: 'Rina@Example.in', mobile: '098300 12345', institution: 'ABCD School',
  role: 'school-owner', category: 'billing', subject: 'Invoice question', message: 'Please explain the setup fee line on my invoice.', privacyAck: true, ...o });
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).toString('base64');

test('LC-005 validation: required fields, Indian mobile, enums, privacy box not pre-ticked, normalised email', () => {
  const r = se.validateEnquiry(good(), NOW); assert.equal(r.ok, true, JSON.stringify(r.errors)); assert.equal(r.spam, false);
  assert.equal(r.value.email, 'rina@example.in'); assert.equal(r.value.mobile, '+919830012345');
  for (const [k, v] of [['name', 'R'], ['email', 'x@'], ['mobile', '12345'], ['role', 'hacker'], ['category', 'x'], ['subject', 'a'], ['message', 'short'], ['privacyAck', 'true'], ['key', 'short']]) {
    assert.equal(se.validateEnquiry(good({ [k]: v }), NOW).ok, false, k);
  }
  assert.equal(se.validateEnquiry(good({ mobile: '' }), NOW).ok, true, 'mobile is optional');
  assert.equal(se.CATEGORIES.length, 12); assert.ok(se.CATEGORIES.some((c) => c[0] === 'privacy') && se.CATEGORIES.some((c) => c[0] === 'demo'));
});

test('LC-005 spam signals: honeypot, too fast, no start time, old form', () => {
  assert.equal(se.validateEnquiry(good({ website: 'http://spam' }), NOW).spam, true);
  assert.equal(se.validateEnquiry(good({ startedMs: NOW - 1000 }), NOW).spam, true);
  assert.equal(se.validateEnquiry(good({ startedMs: 0 }), NOW).spam, true);
  assert.equal(se.validateEnquiry(good({ startedMs: NOW - 3 * 86400000 }), NOW).spam, true);
});

test('LC-005 attachment screening: real type by content, 2 MB, no scripts in PDFs', () => {
  assert.equal(se.screenAttachment(null).ok, true);
  assert.equal(se.screenAttachment({ name: 'a.png', type: 'image/png', data: PNG }).ok, true);
  assert.match(se.screenAttachment({ name: 'a.exe', type: 'application/x-msdownload', data: PNG }).error, /PDF, PNG or JPG/);
  assert.match(se.screenAttachment({ name: 'a.png', type: 'image/png', data: Buffer.from('MZ fake exe').toString('base64') }).error, /not really/);
  assert.match(se.screenAttachment({ name: 'a.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.7 /OpenAction << /JavaScript (app.alert(1)) >>').toString('base64') }).error, /scripts/);
  assert.equal(se.screenAttachment({ name: 'ok.pdf', type: 'application/pdf', data: Buffer.from('%PDF-1.7 plain text').toString('base64') }).ok, true);
  assert.match(se.screenAttachment({ name: 'big.png', type: 'image/png', data: Buffer.alloc(se.ATTACH_MAX + 10).toString('base64') }).error, /2 MB/);
  assert.equal(se.screenAttachment({ name: '../../evil<>.png', type: 'image/png', data: PNG }).file.name.includes('/'), false);
});

test('LC-006 status moves, SLA targets, redaction helpers', () => {
  assert.equal(se.canMove('open', 'assigned'), true); assert.equal(se.canMove('closed', 'resolved'), false); assert.equal(se.canMove('resolved', 'open'), true);
  assert.equal(se.cleanSla({ firstResponseHours: 24, resolveHours: 12 }), null, 'resolve sooner than first reply is refused');
  assert.deepEqual(se.slaFor(se.cleanSla({ firstResponseHours: 24, resolveHours: 120, byCategory: { billing: { firstResponseHours: 8, resolveHours: 48 } } }), 'billing'), { firstResponseHours: 8, resolveHours: 48 });
  assert.equal(se.maskEmail('rina@example.in'), 'ri***@example.in'); assert.equal(se.initials('Rina Das'), 'R. D.');
  assert.equal(se.csvCell('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"', 'spreadsheet formulas are neutralised');
});

test('LC-004 the contact page: real form, all topics, no pre-ticked box, honeypot, no unapproved hours, one email; site.js posts to the server', () => {
  const c = rd('public/site/contact.html');
  assert.match(c, /<form class="contact card reveal" id="enquiry"/);
  for (const n of ['name', 'email', 'mobile', 'institution', 'role', 'category', 'subject', 'message', 'attachment', 'website', 'privacyAck']) assert.match(c, new RegExp('name="' + n + '"'), n);
  for (const [k] of se.CATEGORIES) assert.match(c, new RegExp('<option value="' + k + '">'), k);
  assert.doesNotMatch(c, /checked/); assert.doesNotMatch(c, /within one working day|24\/7/i);
  assert.match(c, /Monday to Saturday, 10:00 AM to 6:00 PM IST/, 'hours approved by the owner on 24 Dec 2026'); assert.match(c, /acknowledged within 48 hours and resolved within 30 days/);
  assert.match(c, /Never send passwords, OTPs/); assert.match(c, /<details><summary>/);
  const s = rd('public/site/site.js');
  assert.match(s, /cloudfunctions\.net\/publicEnquiry/); assert.match(s, /form\.contact:not\(#enquiry\)/, 'the old live form keeps working until the new page is published'); assert.match(s, /AZ-\[0-9\]\{6\}-\[A-Z0-9\]\{5\}/);
});

test('LC-005/006 wiring: public POST endpoint limited to the site, admin callable, mail retry schedule, admin tabs, no new browser rule', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /exports\.publicEnquiry = [\s\S]{0,200}cors: ENQUIRY_ORIGINS[\s\S]{0,200}req\.method !== 'POST'/);
  assert.match(idx, /exports\.adminEnquiries = onCall/); assert.match(idx, /exports\.enquiryMailRetry = onSchedule\(\{ schedule: 'every 30 minutes'/);
  const rules = rd('firestore.rules'); assert.doesNotMatch(rules, /supportEnquir|supportMailOutbox/);
  assert.doesNotMatch(rd('storage.rules'), /supportEnquiries/);
  const mod = rd('public/legal-admin.mjs'); assert.match(mod, /adminEnquiries/); assert.match(mod, /'enquiries', 'Enquiries'/); assert.doesNotMatch(mod, /innerHTML|reason/i);
});

// ----- on the Firestore emulator -----
const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('LC-005/006 on the emulator: intake, dedupe, throttle, attachment, mail retry, assignment, notes, replies, privacy restriction, export', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  for (const c of ['supportEnquiries', 'supportEnquiryKeys', 'supportEnquiryLimits', 'supportMailOutbox']) for (const d of (await db.collection(c).get()).docs) await d.ref.delete();
  const files = new Map(); const bucket = { file: (p) => ({ save: async (b) => { files.set(p, b); }, download: async () => [files.get(p)] }) };
  let clock = NOW; let failMail = 1; const mails = [];
  const desk = se.makeSupport({ db, getBucket: () => bucket, HttpsError, Timestamp, logger: { warn() {}, error() {}, info() {} }, nowMs: () => clock, privacyVersion: '2026-11-1',
    sendEmail: async (m) => { if (failMail > 0) { failMail--; return { ok: false, error: 'Resend down' }; } mails.push(m); return { ok: true }; } });
  await db.doc('platformAdmins/boss').set({ email: 'boss@aziz.in' });
  await db.doc('platformStaff/sup1').set({ email: 'sup1@aziz.in', status: 'active', perms: { support: true } });
  await db.doc('platformStaff/ops1').set({ email: 'ops1@aziz.in', status: 'active', perms: { ops: true } });
  const as = (uid, data) => desk.handle({ auth: { uid, token: { email: uid + '@aziz.in' } }, data });

  const a = await desk.submit({ ...good(), attachment: { name: 'bill.png', type: 'image/png', data: PNG } }, '1.2.3.4');
  assert.match(a.ref, /^AZ-[0-9]{6}-[A-Z0-9]{5}$/); assert.equal(a.duplicate, false);
  const again = await desk.submit({ ...good(), attachment: { name: 'bill.png', type: 'image/png', data: PNG } }, '1.2.3.4');
  assert.deepEqual(again, { ref: a.ref, duplicate: true }, 'a retried submit returns the same reference');
  const doc = (await db.doc('supportEnquiries/' + a.ref).get()).data();
  assert.equal(doc.status, 'open'); assert.equal(doc.privacyVersion, '2026-11-1'); assert.equal(doc.attachment.path, 'supportEnquiries/' + a.ref + '/attachment.png'); assert.ok(files.has(doc.attachment.path));
  assert.equal(doc.mail.ack, 'retry', 'the first email failed and waits for a retry'); assert.equal(doc.mail.staff, 'sent');
  assert.equal(JSON.stringify(doc).includes('1.2.3.4'), false, 'the IP address is not stored');
  clock += 31 * 60000; const rr = await desk.retryMail(); assert.equal(rr.tried, 1);
  assert.equal((await db.doc('supportEnquiries/' + a.ref).get()).data().mail.ack, 'sent'); assert.ok(mails.some((m) => m.to === 'rina@example.in' && m.text.includes(a.ref)));
  await assert.rejects(desk.submit(good({ key: 'k-spam-000000000000', website: 'x' }), '1.2.3.4'), /wait a moment/);
  await assert.rejects(desk.submit(good({ key: 'k-bad-0000000000000', email: 'nope' }), '1.2.3.4'), (e) => !!(e.fields && e.fields.email));
  for (let i = 2; i <= 5; i++) await desk.submit(good({ key: 'k-thr-00000000000' + i, email: 'p' + i + '@x.in' }), '9.9.9.9');
  await desk.submit(good({ key: 'k-thr-000000000006', email: 'p6@x.in' }), '9.9.9.9');
  await assert.rejects(desk.submit(good({ key: 'k-thr-000000000007', email: 'p7@x.in' }), '9.9.9.9'), /Too many/, 'six an hour from one place is refused');
  const priv = await desk.submit(good({ key: 'k-priv-00000000000', category: 'privacy', email: 'q@x.in', subject: 'Delete my data' }), '5.5.5.5');

  await assert.rejects(as('ops1', { action: 'list' }), /Only the Super Admin or support staff/);
  const staffList = await as('sup1', { action: 'list' }); assert.equal(staffList.items.some((x) => x.ref === priv.ref), false, 'support staff without the privacy permission do not see privacy requests');
  await assert.rejects(as('sup1', { action: 'get', ref: priv.ref }), /Unknown reference/);
  const bossList = await as('boss', { action: 'list' }); assert.ok(bossList.items.some((x) => x.ref === priv.ref)); assert.equal(bossList.counts.open, bossList.total);

  let e = await as('boss', { action: 'assign', ref: a.ref, to: 'sup1' }); assert.equal(e.status, 'assigned'); assert.equal(e.assignedEmail, 'sup1@aziz.in');
  await assert.rejects(as('boss', { action: 'assign', ref: a.ref, to: 'ops1' }), /cannot take/);
  e = await as('sup1', { action: 'note', ref: a.ref, text: 'Checked the invoice; setup fee is correct.' });
  await assert.rejects(as('sup1', { action: 'reply', ref: a.ref, text: 'Please send us the OTP you received.' }), /never ask/);
  e = await as('sup1', { action: 'reply', ref: a.ref, text: 'The setup fee is the one-time onboarding charge for your plan.', then: 'waiting' });
  assert.equal(e.status, 'waiting'); assert.ok(e.firstResponseAtMs > 0); assert.equal(e.mailStatus, 'sent');
  assert.ok(e.events.some((v) => v.type === 'note' && v.internal) && e.events.some((v) => v.type === 'reply' && !v.internal));
  await assert.rejects(as('boss', { action: 'status', ref: a.ref, to: 'open' }), /cannot move/);
  e = await as('boss', { action: 'status', ref: a.ref, to: 'resolved' }); e = await as('boss', { action: 'status', ref: a.ref, to: 'closed' });
  await assert.rejects(as('boss', { action: 'reply', ref: a.ref, text: 'One more thing for you here.' }), /Reopen/);
  const f = await as('boss', { action: 'attachment', ref: a.ref }); assert.equal(f.data, PNG);

  await assert.rejects(as('sup1', { action: 'slaSave', firstResponseHours: 4, resolveHours: 48 }), /Only the Super Admin/);
  await as('boss', { action: 'slaSave', firstResponseHours: 4, resolveHours: 48 });
  const later = await desk.submit(good({ key: 'k-sla-000000000000', email: 'z@x.in' }), '7.7.7.7'); const ld = (await db.doc('supportEnquiries/' + later.ref).get()).data();
  assert.equal(ld.dueFirstAtMs - ld.createdAtMs, 4 * 3600000);
  clock += 5 * 3600000; assert.ok((await as('boss', { action: 'list' })).items.find((x) => x.ref === later.ref).overdue, 'past its first-reply target it shows Overdue');

  const ex = await as('boss', { action: 'export', fromMs: 0, toMs: clock });
  assert.ok(ex.count >= 6); assert.doesNotMatch(ex.csv, /Please explain the setup fee|rina@example\.in|Rina Das/, 'no message, no full email, no full name');
  assert.match(ex.csv, /ri\*\*\*@example\.in/); assert.match(ex.csv, /R\. D\./);

  for (const p of ['supportEnquiries/' + a.ref, 'supportMailOutbox/x', 'supportEnquiryKeys/x']) {
    const r = await fetch('http://' + host + '/v1/projects/demo-aziz/databases/(default)/documents/' + p); assert.equal(r.status, 403, p);
  }
});
