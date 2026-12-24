// Legal & Compliance Phase 01 (LC-002): the versioned public business identity, its checks, the public endpoint and the pages that print it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const lb = require('../functions/legal-business.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('LC-002 the defaults are the official details and pass validation', () => {
  const r = lb.validate({});
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.value.phone, '+919242298694'); assert.equal(r.value.supportEmail, 'support@azizschoolmanagementsystem.com');
  assert.equal(r.value.proprietor, 'Munna Aziz'); assert.equal(r.value.pin, '732207'); assert.equal(r.value.appStatus, 'coming-soon');
  const v = lb.publicView(r.value, { version: 1, effectiveAt: 0, publishedAt: 0 });
  assert.equal(v.phoneDisplay, '+91 9242298694'); assert.equal(v.addressText, 'Titahipara, Mothabari, Malda, West Bengal – 732207, India');
});

test('LC-002 validation refuses bad details and strips markup', () => {
  for (const [k, val] of [['pin', '73220'], ['phone', '12345'], ['supportEmail', 'not-an-email'], ['website', 'http://x.com'], ['country', 'Nepal'], ['currency', 'USD'], ['appStatus', 'live'], ['proprietor', '']]) {
    assert.equal(lb.validate({ [k]: val }).ok, false, k);
  }
  assert.equal(lb.validate({ appStatus: 'available' }).ok, false, 'an available app needs a store link');
  assert.equal(lb.validate({ displayName: '<script>x</script>AZIZ' }).value.displayName.includes('<'), false);
  for (const p of ['+91 92422 98694', '09242298694', '919242298694', '9242298694']) assert.equal(lb.normalPhone(p), '+919242298694', p);
});

test('LC-002 a changed legal name or address needs a new KYC confirmation; the mailbox and phone checks follow the published values', () => {
  const pub = { version: 2, supportEmail: 'support@azizschoolmanagementsystem.com', phone: '+919242298694' };
  const good = { kyc: { confirmed: true, version: 2 }, mailbox: { verifiedAtMs: 1, address: pub.supportEmail }, phone: { confirmedAtMs: 1, number: pub.phone } };
  assert.equal(lb.readiness(pub, good).ready, true);
  assert.equal(lb.readiness(pub, { ...good, kyc: { confirmed: true, version: 1 } }).ready, false);
  assert.equal(lb.readiness({ ...pub, supportEmail: 'other@x.in' }, good).ready, false);
  assert.equal(lb.readiness({ ...pub, phone: '+919000000000' }, good).ready, false);
  assert.equal(lb.readiness(null, {}).ready, false);
  assert.ok(lb.KYC_FIELDS.includes('legalName') && lb.KYC_FIELDS.includes('addressLine') && !lb.KYC_FIELDS.includes('supportEmail'));
});

test('LC-002 every public page prints the same official details, tagged for refresh, with one support email', () => {
  const pages = ['index', 'features', 'pricing', 'security', 'about', 'contact', 'register', 'privacy', 'terms', 'refund-policy', 'delivery-policy'];
  for (const p of pages) {
    const s = rd('public/site/' + p + '.html');
    assert.match(s, /data-biz="addressText">Titahipara, Mothabari, Malda, West Bengal – 732207, India</, p);
    assert.match(s, /data-biz-tel href="tel:\+919242298694">\+91 9242298694</, p);
    assert.match(s, /data-biz-mail href="mailto:support@azizschoolmanagementsystem\.com">/, p);
    const mails = new Set((s.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || []).map((m) => m.toLowerCase()));
    assert.deepEqual([...mails], ['support@azizschoolmanagementsystem.com'], p + ' uses one public email only');
    assert.doesNotMatch(s, /9830000000|98300 00000|example\.com|plateria/i, p);
  }
});

test('LC-002 the server pieces are wired: admin callable, cached public GET endpoint, admin screen, no new browser rule', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /exports\.adminBusinessIdentity = onCall[\s\S]{0,120}businessApi\.handle/);
  assert.match(idx, /exports\.publicBusiness = [\s\S]{0,200}req\.method !== 'GET'[\s\S]{0,200}Cache-Control/);
  const rules = rd('firestore.rules');
  assert.doesNotMatch(rules, /'business'|businessChecks|businessConfigVersions/, 'the identity records stay server-only');
  const mod = rd('public/legal-admin.mjs');
  assert.match(mod, /adminBusinessIdentity/); assert.doesNotMatch(mod, /reason/i, 'no reason box for the Super Admin');
  assert.match(rd('public/admin.mjs'), /name === 'legal'[\s\S]{0,120}legal-admin\.mjs/);
  assert.match(rd('public/admin.html'), /data-r="legal" href="#\/legal"/);
  assert.match(rd('.htaccess'), /legal-admin\\\.mjs/);
  const site = rd('public/site/site.js');
  assert.match(site, /cloudfunctions\.net\/publicBusiness/); assert.match(site, /status !== 'published'/); assert.doesNotMatch(site, /innerHTML/);
});

// The same api against the Firestore emulator: versioning, history, checks and the public read.
const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('LC-002 on the emulator: publish, version history, KYC, mailbox code, phone, public read and refusals', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  for (const p of ['platformConfig/business', 'platformConfig/businessChecks']) await db.doc(p).delete();
  const old = await db.collection('businessConfigVersions').get(); for (const d of old.docs) await d.ref.delete();
  const audit = []; const mails = []; let clock = 1_800_000_000_000; let sensitiveSeen = [];
  const api = lb.makeBusinessApi({ db, HttpsError, Timestamp, nowMs: () => clock, randomCode: () => '123456',
    requirePlatformAdmin: async (req, o) => { if (!req.auth || req.auth.uid !== 'boss') throw new HttpsError('permission-denied', 'no'); sensitiveSeen.push(o && o.sensitive); return { uid: 'boss', email: 'boss@x.in' }; },
    adminAudit: async (...a) => audit.push(a[2]), sendEmail: async (m) => { mails.push(m); return { ok: true }; } });
  const as = (uid, data) => api.handle({ auth: { uid }, data });

  assert.equal((await api.publicGet()).status, 'default');
  await assert.rejects(as('intruder', { action: 'get' }), /no/);
  await assert.rejects(as('boss', { action: 'publish', values: { ...lb.DEFAULTS, pin: '12' } }), /pin/);
  const v1 = await as('boss', { action: 'publish', values: lb.DEFAULTS });
  assert.equal(v1.version, 1); assert.equal(v1.readiness.items.find((i) => i.key === 'kyc').ok, false);
  assert.deepEqual(sensitiveSeen.slice(-1), [true], 'publishing asks for the sensitive (recent sign-in) check');
  const again = await as('boss', { action: 'publish', values: lb.DEFAULTS }); assert.equal(again.unchanged, true);
  const pub = await api.publicGet(); assert.equal(pub.status, 'published'); assert.equal(pub.version, 1); assert.equal(pub.phoneDisplay, '+91 9242298694');
  assert.equal('byUid' in pub || 'byEmail' in pub, false, 'the public view names no account');

  await assert.rejects(as('boss', { action: 'kycConfirm', version: 0, confirmed: true }), /changed/);
  await as('boss', { action: 'kycConfirm', version: 1, confirmed: true });
  await as('boss', { action: 'mailboxSend' }); assert.equal(mails[0].to, 'support@azizschoolmanagementsystem.com'); assert.match(mails[0].text, /123456/);
  await assert.rejects(as('boss', { action: 'mailboxSend' }), /Wait a minute/);
  await assert.rejects(as('boss', { action: 'mailboxVerify', code: '000000' }), /not right/);
  const chk = (await db.doc('platformConfig/businessChecks').get()).data(); assert.equal(JSON.stringify(chk).includes('123456'), false, 'the code itself is never stored');
  await as('boss', { action: 'mailboxVerify', code: '123456' });
  await assert.rejects(as('boss', { action: 'mailboxVerify', code: '123456' }), /Send a code first/, 'a code works once');
  const done = await as('boss', { action: 'phoneConfirm', confirmed: true }); assert.equal(done.readiness.ready, true);

  // A new email keeps KYC but the mailbox check must be done again; a new address needs KYC again.
  clock += 60_000;
  const v2 = await as('boss', { action: 'publish', values: { ...lb.DEFAULTS, supportEmail: 'help@azizschoolmanagementsystem.com' } });
  assert.equal(v2.version, 2); assert.deepEqual(v2.changed, ['supportEmail']);
  assert.equal(v2.readiness.items.find((i) => i.key === 'kyc').ok, true); assert.equal(v2.readiness.items.find((i) => i.key === 'mailbox').ok, false);
  const v3 = await as('boss', { action: 'publish', values: { ...lb.DEFAULTS, addressLine: 'Titahipara, Mothabari, Ward 3' } });
  assert.equal(v3.readiness.items.find((i) => i.key === 'kyc').ok, false);
  assert.deepEqual(v3.history.map((x) => x.version), [3, 2, 1], 'every version is kept');
  const first = (await db.doc('businessConfigVersions/000001').get()).data(); assert.equal(first.supportEmail, 'support@azizschoolmanagementsystem.com');
  assert.ok(audit.includes('business-identity-published') && audit.includes('business-mailbox-verified') && audit.includes('business-kyc-confirmed'));

  // Browsers cannot read the checks or history, nor write the identity (rules on the emulator; an unsigned request).
  for (const p of ['platformConfig/businessChecks', 'businessConfigVersions/000001', 'platformConfig/business']) {
    const r = await fetch('http://' + host + '/v1/projects/demo-aziz/databases/(default)/documents/' + p); assert.equal(r.status, 403, p);
  }
  const w = await fetch('http://' + host + '/v1/projects/demo-aziz/databases/(default)/documents/platformConfig/business', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { phone: { stringValue: '+910000000000' } } }) });
  assert.equal(w.status, 403);
});
