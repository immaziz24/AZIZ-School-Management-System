// AZIZ Account Centre, Mark 05 (ACC130-ACC150): help and support, accessibility, Super Admin account controls.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sup = require('../functions/support-enquiry.js');
const aa = require('../functions/account-admin.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC135: a message holding a card number, PIN, OTP or password is refused', () => {
  const api = sup.makeSupport({ db: {}, getBucket: () => null, HttpsError: Error, Timestamp: {}, sendEmail: async () => ({}), logger: null });
  for (const t of ['my card 4111 1111 1111 1111', 'OTP is 482913', 'cvv: 123', 'password: hunter2', 'UPI PIN 1234']) assert.equal(api.holdsSecret(t), true, t);
  for (const t of ['Bill INV-START-20261224-F8B7BF was charged twice', 'pay_QX12ab34CD payment id', 'class 10 has 45 students']) assert.equal(api.holdsSecret(t), false, t);
  assert.ok(sup.CATEGORIES.some((c) => c[0] === 'feedback'), 'feedback uses the same ticket list');
});
test('ACC143: the directory row has only minimal fields', () => {
  const r = aa.rowOf({ uid: 'u1', email: 'a@b.in', displayName: 'A', disabled: false, emailVerified: true, phoneNumber: '+919999999999', passwordHash: 'x', metadata: { creationTime: 'Thu, 24 Dec 2026 07:40:16 GMT', lastSignInTime: 'Fri, 25 Dec 2026 06:32:25 GMT' }, providerData: [{ providerId: 'password' }], multiFactor: { enrolledFactors: [{}] } });
  assert.deepEqual(Object.keys(r).sort(), ['createdMs', 'disabled', 'email', 'lastSignInMs', 'methods', 'name', 'twoStep', 'uid', 'updatedMs', 'verified']); assert.equal(r.twoStep, true);
  assert.equal(aa.maskEmail('munna.aziz11@gmail.com'), 'mu***@gmail.com');
});
test('wiring and accessibility: calls, screen, menu, focus ring, skip link, light theme contrast, focus return', () => {
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.accountSupport = onCall/); assert.match(idx, /exports\.adminAccounts = onCall/); assert.match(idx, /supportApi\.submitSignedIn/);
  assert.match(rd('public/admin.mjs'), /name === 'people'.*accounts-admin\.mjs\?v=pa-1/); assert.match(rd('public/admin-nav.mjs'), /\['People accounts', '#\/people'\]/); assert.match(rd('.htaccess'), /\|accounts-admin\\\.mjs\|/);
  const page = rd('public/account.mjs'); for (const a of ["action: 'mine'", "action: 'submit'", "action: 'reply'"]) assert.ok(page.includes(a), a); assert.equal((page.match(/action: 'submit'/g) || []).length, 1, 'one send handler');
  assert.match(page, /setAttribute\('role', 'alert'\)/); assert.match(page, /const back = document\.activeElement/);
  const html = rd('public/account.html'); assert.match(html, /class="skip" href="#main"/); assert.match(html, /button:focus-visible.*box-shadow:0 0 0 2px #0b111c/);
  const pa = rd('public/prefs-apply.mjs'); assert.match(pa, /royal-light\] :is\(button\.gold,\.cat-tab\.on,\.ph-tabs button\.on\)\{background:#d7b66c!important;color:#120d02!important\}/); assert.doesNotMatch(pa, /#b48a38!important;color:#ffffff/);
  for (const f of ['public/reauth.mjs', 'public/mfa-step.mjs']) assert.match(rd(f), /const back = document\.activeElement/, f);
  assert.match(rd('functions/account-centre.js'), /\.\.\.DEFAULTS, \.\.\.\(await globalDefaults\(\)\), \.\.\./, 'AZIZ defaults sit under the person\'s own choice');
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: own tickets with a reference, no internal notes shown, replies; Super Admin controls with audit and safeguards', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const mails = []; let t = Date.parse('2026-12-25T06:00:00Z');
  const S = sup.makeSupport({ db, getBucket: () => null, HttpsError, Timestamp, sendEmail: async (m) => { mails.push(m); return { ok: true }; }, logger: null, nowMs: () => t, privacyVersion: '2026-11-1' });
  const who = (uid, email) => ({ auth: { uid, token: { email } } });
  // ACC131, ACC135-ACC137
  await assert.rejects(S.submitSignedIn({ ...who('par', 'par@x.in'), data: { category: 'billing', subject: 'Charged twice', message: 'My card 4111 1111 1111 1111 was charged twice for the bill', key: 'k-0000000000000001' } }, {}), /card number/);
  await assert.rejects(S.submitSignedIn({ ...who('par', 'par@x.in'), data: { category: 'billing', subject: 'Charged twice', message: 'I was charged twice for the same bill this month', reference: '4111111111111111', key: 'k-0000000000000002' } }, {}), /card number|bill number/);
  const a = await S.submitSignedIn({ ...who('par', 'par@x.in'), data: { category: 'billing', subject: 'Charged twice', message: 'I was charged twice for the same bill this month', reference: 'INV-START-20261224-F8B7BF', key: 'k-0000000000000003' } }, { name: 'Parent', place: 'Green', role: 'parent' });
  assert.match(a.ref, /^AZ-261225-[A-Z0-9]{5}$/); assert.equal((await S.submitSignedIn({ ...who('par', 'par@x.in'), data: { category: 'billing', subject: 'Charged twice', message: 'I was charged twice for the same bill this month', key: 'k-0000000000000003' } }, {})).duplicate, true, 'the same press twice is one ticket');
  const e = (await db.doc('supportEnquiries/' + a.ref).get()).data(); assert.equal(e.uid, 'par'); assert.equal(e.source, 'account'); assert.equal(e.reference, 'INV-START-20261224-F8B7BF'); assert.equal(e.diagnostics, null);
  const tech = await S.submitSignedIn({ ...who('par', 'par@x.in'), data: { category: 'technical', subject: 'Page slow', message: 'The attendance page takes a minute to open', key: 'k-0000000000000004', shareDiagnostics: true, diagnostics: { browser: 'Chrome on Android', screen: '412x915', page: '/app', language: 'en-IN', timeZone: 'Asia/Kolkata', online: true, cookie: 'SECRET' } } }, {});
  assert.deepEqual(Object.keys((await db.doc('supportEnquiries/' + tech.ref).get()).data().diagnostics).sort(), ['browser', 'language', 'online', 'page', 'screen', 'timeZone']);
  assert.ok(mails.some((m) => m.to === 'par@x.in' && /never ask for passwords/.test(m.text)), 'acknowledgement email');
  // ACC132-ACC133: the team replies and leaves an internal note; the person sees the reply and the status, never the note or the team member
  const me = { uid: 'adm', email: 'team@aziz.in', admin: true, privacy: true };
  await S.actions.note(me, { ref: a.ref, text: 'Check Razorpay settlement report first' }); await S.actions.status(me, { ref: a.ref, to: 'assigned' }); t += 60000;
  await S.actions.reply(me, { ref: a.ref, text: 'We found the second charge and refunded it.', then: 'resolved' });
  const mine = await S.mine(who('par', 'par@x.in')); const tk = mine.items.find((x) => x.ref === a.ref);
  assert.equal(tk.status, 'resolved'); assert.ok(tk.events.some((x) => x.type === 'reply' && /refunded/.test(x.text))); assert.ok(tk.events.some((x) => x.type === 'status' && x.status === 'assigned'));
  assert.doesNotMatch(JSON.stringify(tk), /settlement|team@aziz\.in/, 'no internal note, no staff email');
  assert.equal((await S.mine(who('own', 'own@x.in'))).items.length, 0, 'only my own tickets');
  await assert.rejects(S.customerReply({ ...who('own', 'own@x.in'), data: { ref: a.ref, text: 'hi' } }), /Unknown reference/);
  await S.customerReply({ ...who('par', 'par@x.in'), data: { ref: a.ref, text: 'Thank you, it shows now.' } }); assert.equal((await db.doc('supportEnquiries/' + a.ref).get()).data().status, 'open', 'a reply reopens it');

  // ---------- Phase 15 ----------
  const users = { victim: { uid: 'victimUid000000000000001', email: 'v@x.in', emailVerified: true, disabled: false, metadata: { creationTime: 'Thu, 24 Dec 2026 07:40:16 GMT' }, providerData: [{ providerId: 'password' }], multiFactor: { enrolledFactors: [{ uid: 'f' }] } },
    boss: { uid: 'bossUid00000000000000001', email: 'boss@x.in', metadata: {}, providerData: [{ providerId: 'password' }] }, other: { uid: 'otherUid0000000000000001', email: 'o@x.in', metadata: {}, providerData: [] } };
  const byUid = Object.fromEntries(Object.values(users).map((u) => [u.uid, u])); const deleted = []; const revoked = []; const sent = [];
  const fakeAuth = { getUser: async (u) => { if (!byUid[u]) throw new Error('no user'); return byUid[u]; }, getUserByEmail: async (e) => { const u = Object.values(byUid).find((x) => x.email === e); if (!u) throw new Error('no user'); return u; },
    listUsers: async () => ({ users: Object.values(byUid), pageToken: '' }), updateUser: async (u, x) => { if ('disabled' in x) byUid[u].disabled = x.disabled; if (x.multiFactor) byUid[u].multiFactor = { enrolledFactors: [] }; },
    deleteUser: async (u) => { deleted.push(u); delete byUid[u]; }, generatePasswordResetLink: async (e) => 'https://reset.example/?for=' + e };
  const ws = { victimUid000000000000001: [{ key: 'school:green', kind: 'family', id: 'green', name: 'Green', relation: 'parent' }], otherUid0000000000000001: [{ key: 'school:green', kind: 'school', id: 'green', name: 'Green', role: 'owner' }] };
  await db.doc('platformAdmins/' + users.boss.uid).set({ ok: true });
  const A = aa.makeAccountAdmin({ db, Timestamp, HttpsError, getAuth: () => fakeAuth, sendEmail: async (m) => { sent.push(m); }, bucket: null, nowMs: () => t,
    requirePlatformAdmin: async (r, o) => { const x = await db.doc('platformAdmins/' + r.auth.uid).get(); if (!x.exists) throw new HttpsError('permission-denied', 'Only a platform administrator.'); if (o && o.sensitive && !r.auth.token.mfa) throw new HttpsError('failed-precondition', 'This action needs a recent sign-in with your authenticator app.'); return { uid: r.auth.uid, email: r.auth.token.email }; },
    workspacesOf: async (u) => ws[u] || [], impactOf: (w) => require('../functions/account-data.js').impactOf(w), revokeAll: async (u) => { revoked.push(u); }, record: async () => {},
    accessAudit: (tx, uid, email, action, schoolId, reason, detail) => tx.set(db.collection('platformAudit').doc(), { actor: uid, actorEmail: email, action, schoolId, reason, detail: JSON.stringify(detail), at: Timestamp.fromMillis(t) }),
    cleanPrefs: (v, w) => require('../functions/account-centre.js').cleanPrefs(v, w) });
  const boss = (data, mfa = true) => A.handle({ auth: { uid: users.boss.uid, token: { email: 'boss@x.in', mfa } }, data });
  await assert.rejects(A.handle({ auth: { uid: users.victim.uid, token: {} }, data: { action: 'search' } }), /platform administrator/, 'not a Super Admin');
  assert.equal((await boss({ action: 'search', q: 'v@x.in' })).items[0].uid, users.victim.uid); assert.equal((await boss({ action: 'search' })).items.length, 3);
  await assert.rejects(boss({ action: 'search', q: 'v@x' }), /full email/);
  // ACC144-ACC145: suspend needs a recent two-step sign-in; never self or another Super Admin; memberships untouched; audited
  await assert.rejects(boss({ action: 'suspend', uid: users.victim.uid }, false), /authenticator app/);
  await assert.rejects(boss({ action: 'suspend', uid: users.boss.uid }), /your own account/);
  await boss({ action: 'suspend', uid: users.victim.uid, note: 'Reported stolen phone' }); assert.equal(byUid[users.victim.uid].disabled, true); assert.deepEqual(revoked, [users.victim.uid]);
  await boss({ action: 'reactivate', uid: users.victim.uid }); assert.equal(byUid[users.victim.uid].disabled, false);
  // ACC146-ACC147: events and alerts; reset link goes to their email only; two-step removal needs the check
  for (let i = 0; i < 5; i++) await db.collection('authEvents').add({ uid: users.victim.uid, kind: 'login-failed', at: t - 1000 * i, ip: '1.2.x.x', device: 'Chrome' });
  const dt = await boss({ action: 'detail', uid: users.victim.uid }); assert.match(dt.alerts[0], /5 wrong sign-in/); assert.equal(dt.account.twoStep, true); assert.doesNotMatch(JSON.stringify(dt), /reset\.example/);
  const rs = await boss({ action: 'sendReset', uid: users.victim.uid }); assert.equal(rs.sentTo, 'v***@x.in'); assert.equal(sent[0].to, 'v@x.in'); assert.equal(rs.link, undefined, 'the link is never returned');
  await assert.rejects(boss({ action: 'removeTwoStep', uid: users.victim.uid }), /Tick the box/); await boss({ action: 'removeTwoStep', uid: users.victim.uid, checked: true }); assert.equal(byUid[users.victim.uid].multiFactor.enrolledFactors.length, 0);
  // ACC148: only an in-progress deletion request of this person; school owners blocked; only personal data goes
  await db.doc('platformPrivacyRequests/P-TESTDEL01').set({ kind: 'deletion', status: 'received', createdByUid: users.victim.uid, events: [] });
  await db.doc('accountProfiles/' + users.victim.uid).set({ fullName: 'V' }); await db.doc('schools/green/payments/p1').set({ uid: users.victim.uid, amount: 500 });
  await assert.rejects(boss({ action: 'deletePersonal', uid: users.victim.uid, requestId: 'P-TESTDEL01', checked: true }), /In progress/);
  await db.doc('platformPrivacyRequests/P-TESTDEL01').update({ status: 'in-progress' });
  await assert.rejects(boss({ action: 'deletePersonal', uid: users.victim.uid, requestId: 'P-TESTDEL01' }), /Tick the box/);
  await boss({ action: 'deletePersonal', uid: users.victim.uid, requestId: 'P-TESTDEL01', checked: true });
  assert.deepEqual(deleted, [users.victim.uid]); assert.equal((await db.doc('accountProfiles/' + users.victim.uid).get()).exists, false); assert.equal((await db.doc('schools/green/payments/p1').get()).exists, true, 'school money record kept');
  assert.equal((await db.doc('platformPrivacyRequests/P-TESTDEL01').get()).data().status, 'completed');
  await db.doc('platformPrivacyRequests/P-TESTDEL02').set({ kind: 'deletion', status: 'in-progress', createdByUid: users.other.uid, events: [] });
  await assert.rejects(boss({ action: 'deletePersonal', uid: users.other.uid, requestId: 'P-TESTDEL02', checked: true }), /You own Green/);
  // ACC149: versioned starting values, only allowed keys
  await assert.rejects(boss({ action: 'defaultsSave', values: { theme: 'neon' } }), /Check/);
  assert.equal((await boss({ action: 'defaultsSave', values: { theme: 'royal-light', lang: 'bn', favourites: { x: 1 } } })).version, 1);
  const df = await boss({ action: 'defaultsGet' }); assert.deepEqual(df.values, { lang: 'bn', theme: 'royal-light' }); assert.equal(df.history.length, 1);
  // ACC150: every action is in the audit trail
  const au = await boss({ action: 'auditList' }); for (const k of ['admin-account-suspended', 'admin-account-reactivated', 'admin-account-reset-link-sent', 'admin-account-two-step-removed', 'admin-account-deleted', 'admin-account-defaults-saved']) assert.ok(au.items.some((x) => x.action === k), k);
});
