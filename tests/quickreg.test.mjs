// Batch 1 (24 Dec 2026): only the Super Admin registers a school (7 fields, no plan); the owner's login starts switched off and one
// email with a 6-digit code and a link switches it on; the website has no school signup any more.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const qr = require('../functions/school-quickreg.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const good = (o = {}) => ({ schoolName: 'Green Valley School', schoolId: 'green-valley', ownerName: 'Rina Das', ownerEmail: 'Rina@Example.in', ownerMobile: '98300 12345', password: 'school2026', confirmPassword: 'school2026', ...o });

test('the 7 fields are checked on the server', () => {
  const r = qr.validate(good()); assert.equal(r.ok, true, JSON.stringify(r.errors)); assert.equal(r.value.ownerEmail, 'rina@example.in'); assert.equal(r.value.ownerMobile, '+919830012345');
  const bad = [['schoolName', 'GV'], ['schoolId', 'Green_Valley'], ['schoolId', 'admin'], ['ownerName', 'R'], ['ownerEmail', 'nope'], ['ownerMobile', '12345'], ['password', 'short1'], ['password', 'onlyletters']];
  for (const [k, v] of bad) assert.ok(qr.validate(good({ [k]: v })).errors[k], k + '=' + v);
  assert.equal(qr.validate(good({ confirmPassword: 'school2027' })).errors.confirmPassword, 'The two passwords are not the same.');
});

test('the email holds the code and the link; the link page escapes everything and confirms only on a button press', () => {
  const t = qr.emailText({ schoolName: 'GV', ownerName: 'Rina', code: '482913', link: 'https://x/confirm?s=gv&t=abc' });
  assert.match(t, /482913/); assert.match(t, /https:\/\/x\/confirm\?s=gv&t=abc/); assert.match(t, /never ask for your password, OTP/);
  const p = qr.page({ state: 'ok', schoolName: '<script>x</script>', email: 'ri***@example.in' }, 'gv', 'a'.repeat(48));
  assert.doesNotMatch(p, /<script>x/); assert.match(p, /<form method="post">/); assert.match(p, /Confirm my email/);
  assert.match(qr.page({ state: 'expired' }), /expired/); assert.match(qr.page({ state: 'bad' }), /does not work/);
});

test('wiring: admin page, functions, closed signup rules, no signup on the website, friendly sign-in message', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /exports\.adminQuickRegister = onCall/); assert.match(idx, /exports\.confirmOwnerEmail = [\s\S]{0,400}Content-Security-Policy/);
  const rules = rd('firestore.rules'); assert.doesNotMatch(rules, /ownerEmailChecks/); assert.doesNotMatch(rules, /nd\(\)\.plan == 'trial' && nd\(\)\.status == 'trial'/);
  assert.doesNotMatch(rules, /\/\/ The signup user becomes the owner/);
  const adm = rd('public/admin.mjs'); assert.match(adm, /import\('\.\/quickreg-admin\.mjs\?v=qr1-1'\)/); assert.doesNotMatch(adm, /onboarding\.mjs\?v=/);
  const mod = rd('public/quickreg-admin.mjs'); assert.doesNotMatch(mod, /innerHTML|reason/i); assert.match(mod, /'confirmPassword', 'Confirm password'/); assert.doesNotMatch(mod, /plan(Id|s)\b.*select/i);
  assert.match(rd('.htaccess'), /quickreg-admin\\\.mjs/);
  const app = rd('public/index.html'); assert.doesNotMatch(app, /id="signup-form"|<details id="signup"/); assert.match(app, /id="forgot-password"/);
  assert.match(rd('public/sign-in.mjs'), /auth\/user-disabled' \? 'This login is not switched on yet/);
  for (const f of ['index', 'features', 'pricing', 'security', 'about', 'contact', 'register', 'privacy', 'terms', 'refund-policy', 'delivery-policy']) {
    const s = rd('public/site/' + f + '.html'); assert.doesNotMatch(s, /\/app#signup|Start free trial|Start 30-day free trial|Start your 30-day free trial/, f);
  }
  const pj = rd('public/site/pricing.js'); assert.doesNotMatch(pj, /#signup|Start free trial|30-day free trial/); assert.match(pj, /\/contact\?topic=demo/);
});

// On the Firestore emulator, with a stand-in for the sign-in service.
const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: register, refusals, email, code, link, resend, cleanup, browsers locked out', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }
  for (const id of ['green-valley', 'blue-hill', 'taken-one']) { for (const sub of ['members/u1', 'members/u2', 'billing/main', 'registration/main']) await db.doc('schools/' + id + '/' + sub).delete(); await db.doc('schools/' + id).delete(); await db.doc('schoolReservations/' + id).delete(); await db.doc('ownerEmailChecks/' + id).delete(); }
  await db.doc('schools/taken-one').set({ name: 'Taken' });
  const users = new Map([['old@x.in', { uid: 'u0', disabled: false }]]); let n = 0;
  const auth = { getUserByEmail: async (e) => { if (users.has(e)) return users.get(e); const x = new Error('no'); x.code = 'auth/user-not-found'; throw x; },
    createUser: async (o) => { const u = { uid: 'u' + (++n), ...o }; users.set(o.email, u); return u; },
    updateUser: async (uid, o) => { for (const u of users.values()) if (u.uid === uid) Object.assign(u, o); }, deleteUser: async (uid) => { for (const [k, u] of users) if (u.uid === uid) users.delete(k); } };
  const mails = []; let clock = 1_800_000_000_000; const codes = ['111111', '222222', '333333']; let ci = 0; const tokens = ['a'.repeat(48), 'b'.repeat(48), 'c'.repeat(48)]; let ti = 0;
  const audit = [];
  const api = qr.makeQuickReg({ db, auth, HttpsError, Timestamp, logger: { warn() {}, error() {} }, legal: { terms: 't1', privacy: 'p1' }, nowMs: () => clock,
    randomCode: () => codes[ci++], randomToken: () => tokens[ti++], requirePlatformAdmin: async (req, o) => { if (req.auth?.uid !== 'boss') throw new HttpsError('permission-denied', 'no'); assert.equal(o.sensitive, req.data.action === 'create'); return { uid: 'boss', email: 'boss@aziz.in' }; },
    adminAudit: async (...a) => audit.push(a[2]), sendEmail: async (m) => { mails.push(m); return { ok: true }; } });
  const as = (data) => api.handle({ auth: { uid: 'boss' }, data });

  await assert.rejects(api.handle({ auth: { uid: 'x' }, data: { action: 'create', ...good() } }), /no/);
  await assert.rejects(as({ action: 'create', ...good({ ownerEmail: 'old@x.in' }) }), (e) => e.details.fields.ownerEmail === 'This email is already registered. Use another email.');
  await assert.rejects(as({ action: 'create', ...good({ schoolId: 'taken-one', ownerEmail: 'n1@x.in' }) }), (e) => /already taken/.test(e.details.fields.schoolId));
  await assert.rejects(as({ action: 'create', ...good({ confirmPassword: 'nope1234' }) }), (e) => !!e.details.fields.confirmPassword);
  assert.equal(users.size, 1, 'no login is left behind by a refused registration');

  const r = await as({ action: 'create', ...good() });
  assert.equal(r.schoolId, 'green-valley'); assert.equal(r.emailStatus, 'sent'); assert.match(r.loginUrl, /\?school=green-valley$/);
  const u = users.get('rina@example.in'); assert.equal(u.disabled, true, 'the login starts switched off'); assert.equal(u.password, 'school2026');
  assert.equal((await db.doc('schools/green-valley/members/' + u.uid).get()).data().role, 'owner');
  assert.deepEqual((await db.doc('schools/green-valley/billing/main').get()).data().status, 'pending');
  const reg = (await db.doc('schools/green-valley/registration/main').get()).data(); assert.equal(reg.emailConfirmed, false); assert.equal(reg.activationStatus, 'Email not confirmed'); assert.equal(reg.consent.requiredTermsVersion, 't1');
  assert.equal(mails[0].to, 'rina@example.in'); assert.match(mails[0].text, /111111/); assert.match(mails[0].text, /confirmOwnerEmail\?s=green-valley&t=a{48}/);
  const chk = (await db.doc('ownerEmailChecks/green-valley').get()).data(); assert.equal(JSON.stringify(chk).includes('111111') || JSON.stringify(chk).includes('a'.repeat(48)), false, 'only hashes are stored');
  await assert.rejects(as({ action: 'create', ...good({ ownerEmail: 'other@x.in' }) }), (e) => /already taken/.test(e.details.fields.schoolId), 'the same school ID twice');

  await assert.rejects(as({ action: 'resend', schoolId: 'green-valley' }), /Wait a minute/);
  clock += 61_000; await as({ action: 'resend', schoolId: 'green-valley' }); assert.match(mails[1].text, /222222/);
  assert.equal((await api.linkCheck('green-valley', 'a'.repeat(48))).state, 'bad', 'the old link stops working after a resend');
  await assert.rejects(as({ action: 'confirmCode', schoolId: 'green-valley', code: '111111' }), (e) => e.details.fields.code === 'That code is not right.', 'the old code too');
  assert.equal((await api.linkCheck('green-valley', 'b'.repeat(48))).state, 'ok', 'GET only shows the button');
  assert.equal(users.get('rina@example.in').disabled, true, 'opening the link does not confirm by itself');
  const done = await api.linkConfirm('green-valley', 'b'.repeat(48)); assert.equal(done.state, 'done');
  assert.equal(users.get('rina@example.in').disabled, false); assert.equal(users.get('rina@example.in').emailVerified, true);
  const reg2 = (await db.doc('schools/green-valley/registration/main').get()).data(); assert.equal(reg2.emailConfirmed, true); assert.equal(reg2.activationStatus, 'Waiting for payment');
  assert.equal((await api.linkConfirm('green-valley', 'b'.repeat(48))).state, 'done', 'a second press just says it is done');

  // A second school confirmed by code; wrong codes run out; expiry.
  const r2 = await as({ action: 'create', ...good({ schoolName: 'Blue Hill', schoolId: 'blue-hill', ownerEmail: 'bh@x.in' }) }); assert.equal(r2.schoolId, 'blue-hill');
  for (let i = 0; i < 5; i++) await assert.rejects(as({ action: 'confirmCode', schoolId: 'blue-hill', code: '000000' }), /not right/);
  await assert.rejects(as({ action: 'confirmCode', schoolId: 'blue-hill', code: '333333' }), (e) => /Too many wrong codes/.test(e.details.fields.code));
  const pend = await as({ action: 'pending' }); assert.deepEqual(pend.items.map((x) => x.schoolId), ['blue-hill']);
  clock += 11 * 60_000; await assert.rejects(as({ action: 'confirmCode', schoolId: 'blue-hill', code: '333333' }), /expired/);
  assert.ok(audit.includes('register-school') && audit.includes('owner-email-confirmed') && audit.includes('owner-email-resent'));

  const res = await fetch('http://' + host + '/v1/projects/demo-aziz/databases/(default)/documents/ownerEmailChecks/green-valley'); assert.equal(res.status, 403);
});
