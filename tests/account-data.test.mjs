// AZIZ Account Centre, Mark 04 (ACC102-ACC129): data controls, privacy and legal, AZIZ One (website side).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ad = require('../functions/account-data.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC105-ACC106: the impact preview blocks what would leave a school without an owner, and never removes school records', () => {
  const own = ad.impactOf([{ kind: 'school', role: 'owner', name: 'Green' }]); assert.equal(own.blockers.length, 1); assert.match(own.keeps[0], /stays with the school/);
  assert.match(ad.impactOf([{ kind: 'family', relation: 'student', name: 'Green' }]).blockers[0], /parent or the school/);
  const par = ad.impactOf([{ kind: 'family', relation: 'parent', name: 'Green' }]); assert.equal(par.blockers.length, 0); assert.match(par.keeps[0], /belong to the school and stay/);
  assert.equal(ad.impactOf([{ kind: 'admin' }]).blockers.length, 1); assert.equal(ad.impactOf([{ kind: 'tuition', role: 'owner', name: 'T' }]).blockers.length, 1);
  assert.ok(ad.impactOf([]).removes.every((x) => !/fee|invoice|attendance/i.test(x)), 'deletion removes only personal things');
});
test('ACC108: optional choices are separate and default off; tracking stays off', () => {
  assert.deepEqual(ad.cleanConsents({}), { marketing: false, earlyAccess: false, analytics: false });
  assert.deepEqual(ad.cleanConsents({ marketing: true, analytics: true }), { marketing: true, earlyAccess: false, analytics: false });
});
test('ACC111: export areas only take records from the school copy; nothing secret is listed', () => {
  const all = Object.values(ad.ORG_AREAS).flat(); for (const bad of ['pushTokens', 'billing', 'invoices', 'platformInbox']) assert.ok(!all.includes(bad), bad);
  assert.deepEqual(Object.keys(ad.ORG_AREAS), Object.keys(ad.ORG_AREA_NAMES));
});
test('wiring: one call, existing privacy list reused, launch date setting, sections shown, no tracking scripts', () => {
  const idx = rd('functions/index.js'); assert.match(idx, /exports\.accountData = onCall/); assert.match(idx, /PRIVACY_KINDS = \['access', 'correction', 'deletion', 'deactivation', 'grievance'\]/);
  assert.match(idx, /newPrivacyId: \(\) => privacyNewId\(\)/); assert.match(idx, /legalHoldOn:/);
  for (const k of ['data-export', 'deletion-requested', 'account-deactivated']) assert.match(rd('functions/authaudit.js'), new RegExp("'" + k + "'"));
  assert.match(rd('functions/legal-business.js'), /appLaunchAt: ''/); assert.match(rd('public/legal-admin.mjs'), /'appLaunchAt'/); assert.match(rd('public/privacy-admin.mjs'), /grievance: 'Privacy complaint'/);
  const page = rd('public/account.mjs'); assert.match(page, /'notifications', 'data', 'privacy', 'aziz-one'\]\)/);
  assert.match(page, /acceptSchoolConsent/); assert.match(page, /reauth\.mjs\?v=ra-2/); assert.match(rd('public/reauth.mjs'), /background:#131b29/);
  for (const a of ["action: 'acceptPolicies'", "action: 'exportMine'", "action: 'activityCsv'", "action: 'correction'", "action: 'deletionRequest'", "action: 'deactivate'", "action: 'withdraw'", "action: 'consentSave'", "action: 'orgExport'", "action: 'legal'", "action: 'grievance'", "action: 'app'"]) assert.ok(page.includes(a), a);
  assert.match(page, /setInterval\(tick, 1000\)/, 'the countdown runs in the browser'); assert.doesNotMatch(page, /mpin\s*[:=]\s*['"0-9]/i);
  for (const f of ['public/site/index.html', 'public/account.html', 'public/index.html']) assert.doesNotMatch(rd(f), /googletagmanager|gtag\(|fbq\(|clarity\.ms/, f);
  assert.match(rd('public/account-menu.mjs'), /item\('AZIZ One app', go\('aziz-one'\)\)/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: export, activity, correction, deletion with blockers, withdraw, deactivation, consent, school export, legal, complaint, app', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const now = Date.parse('2026-12-25T06:00:00Z'); let n = 0; const disabled = []; const revoked = []; const recorded = []; const audits = [];
  const users = { own: { uid: 'own', email: 'own@x.in', emailVerified: true, providerData: [{ providerId: 'password' }], metadata: {} }, par: { uid: 'par', email: 'par@x.in', providerData: [], metadata: {} }, stu: { uid: 'stu', email: 'stu@x.in', providerData: [], metadata: {} } };
  const ws = { own: [{ key: 'school:green', kind: 'school', id: 'green', name: 'Green', role: 'owner', roleName: 'School owner' }], par: [{ key: 'school:green', kind: 'family', id: 'green', name: 'Green', relation: 'parent', roleName: 'Parent' }], stu: [{ key: 'school:green', kind: 'family', id: 'green', name: 'Green', relation: 'student', roleName: 'Student' }] };
  let held = false;
  const api = ad.makeAccountData({ db, Timestamp, HttpsError, nowMs: () => now, getAuth: () => ({ getUser: async (u) => users[u], updateUser: async (u, x) => { if (x.disabled) disabled.push(u); } }),
    workspacesOf: async (u) => ws[u] || [], requireRecentSignIn: (r) => { if (!r.auth.token.recent) throw new HttpsError('failed-precondition', 'RECENT_LOGIN_REQUIRED'); },
    revokeAll: async (u) => { revoked.push(u); }, record: async (u, k) => { recorded.push([u, k]); }, accessAudit: (tx, uid, email, action, schoolId) => audits.push([action, schoolId]),
    newPrivacyId: () => 'P-TEST' + String(++n).padStart(4, '0'), privacyDueMs: (ms) => ms + 30 * 86400000, legalVersions: () => ({ terms: '2026-11-1', privacy: '2026-11-1' }),
    retention: async () => ({ published: false, rows: [{ what: 'Messages', days: 730 }], keptByLaw: 'x' }),
    latestBackup: async (id, read) => (read ? { date: '2026-12-24', collections: { students: [{ id: 's1', data: { name: 'Asha' } }], payments: [{ id: 'p1', data: { amount: 500 } }], pushTokens: [{ id: 't', data: { token: 'secret' } }] } } : { date: '2026-12-24' }),
    legalHoldOn: async () => held, businessConfig: async () => ({ appName: 'AZIZ One', appStatus: 'coming-soon', appLaunchAt: '2027-03-01T10:00', appUrl: 'https://play.google.com/store/apps/details?id=x' }) });
  const call = (uid, data, recent) => api.handle({ auth: { uid, token: { email: uid + '@x.in', ...(recent ? { recent: true } : {}) } }, data });
  await db.doc('accountProfiles/own').set({ fullName: 'Munna Aziz', rev: 3 }); await db.doc('authEvents/e1').set({ uid: 'own', kind: 'session-start', device: 'Chrome on Windows', ip: '49.37.x.x', at: now - 1000 });
  await db.doc('authEvents/e2').set({ uid: 'par', kind: 'session-start', at: now });
  // ACC102-ACC103
  await assert.rejects(call('own', { action: 'exportMine' }), /RECENT_LOGIN/);
  const ex = JSON.parse(Buffer.from((await call('own', { action: 'exportMine' }, true)).base64, 'base64').toString()); assert.equal(ex.profile.fullName, 'Munna Aziz'); assert.equal(ex.signInHistory.length, 1, 'only my own events'); assert.ok(recorded.some((r) => r[1] === 'data-export'));
  const csv = Buffer.from((await call('own', { action: 'activityCsv' })).base64, 'base64').toString(); assert.match(csv, /49\.37\.x\.x/); assert.doesNotMatch(csv, /par/);
  // ACC104: school detail goes to that school's review in the privacy list
  await assert.rejects(call('par', { action: 'correction', key: 'school:other', what: 'class', wanted: 'Class 5 B' }), /not part/);
  const c = await call('par', { action: 'correction', key: 'school:green', what: 'Date of birth', wanted: '2015-04-02' }); const cr = (await db.doc('platformPrivacyRequests/' + c.id).get()).data();
  assert.equal(cr.kind, 'correction'); assert.equal(cr.family, 'school'); assert.equal(cr.tenantId, 'green'); assert.equal(cr.requesterType, 'guardian');
  // ACC105: owner and student blocked; parent can ask once; can withdraw while received
  await assert.rejects(call('own', { action: 'deletionRequest', confirmed: true }, true), /You own Green/);
  await assert.rejects(call('stu', { action: 'deletionRequest', confirmed: true }, true), /parent or the school/);
  await assert.rejects(call('par', { action: 'deletionRequest' }, true), /Tick the box/);
  const d1 = await call('par', { action: 'deletionRequest', confirmed: true, reason: 'Moving away' }, true); assert.equal(d1.ok, true);
  await assert.rejects(call('par', { action: 'deletionRequest', confirmed: true }, true), /already open/);
  const ov = await call('par', { action: 'overview' }); assert.deepEqual(ov.requests.map((r) => r.kind).sort(), ['correction', 'deletion']); assert.equal(ov.requests.find((r) => r.kind === 'deletion').canWithdraw, true);
  await call('par', { action: 'withdraw', id: d1.id }); assert.equal((await db.doc('platformPrivacyRequests/' + d1.id).get()).data().status, 'rejected');
  await assert.rejects(call('own', { action: 'withdraw', id: c.id }), /Unknown request/, 'someone else\'s request');
  // ACC108-ACC109: marketing off switches AZIZ news off everywhere; history kept with version
  await db.doc('notifyPrefs/par').set({ cats: { announcements: { inapp: true, push: true, email: true } }, rev: 2 });
  await call('par', { action: 'consentSave', consents: { marketing: true, earlyAccess: true } }); await call('par', { action: 'consentSave', consents: { marketing: false, earlyAccess: true } });
  const cs = (await db.doc('accountConsents/par').get()).data(); assert.equal(cs.marketing, false); assert.equal(cs.version, ad.CONSENT_VERSION); assert.equal(cs.history.length, 3);
  assert.deepEqual((await db.doc('notifyPrefs/par').get()).data().cats.announcements, { inapp: false, push: false, email: false });
  // ACC111: owner only, purpose, chosen areas, legal hold respected, nothing secret
  await assert.rejects(call('par', { action: 'orgExport', key: 'school:green', areas: ['students'], purpose: 'x', confirmed: true }, true), /Only the school owner/);
  await assert.rejects(call('own', { action: 'orgExport', key: 'school:green', areas: ['students'], purpose: 'short', confirmed: true }, true), /at least 10/);
  const oe = JSON.parse(Buffer.from((await call('own', { action: 'orgExport', key: 'school:green', areas: ['students'], purpose: 'Moving records to a new office', confirmed: true }, true)).base64, 'base64').toString());
  assert.deepEqual(Object.keys(oe.areas), ['students']); assert.equal(oe.areas.students.students[0].data.name, 'Asha'); assert.doesNotMatch(JSON.stringify(oe), /secret|"amount"/);
  held = true; await assert.rejects(call('own', { action: 'orgExport', key: 'school:green', areas: ['students'], purpose: 'Moving records to a new office', confirmed: true }, true), /legal hold/); held = false;
  assert.ok(audits.some((a) => a[0] === 'owner-data-export' && a[1] === 'green'));
  // ACC116-ACC118: only recorded acceptances; a newer version is flagged; complaint into the privacy list; a student needs a guardian
  await db.doc('schools/green/registration/consent').set({ termsVersion: '2026-10-1', privacyVersion: '2026-11-1', at: Timestamp.fromMillis(now - 86400000) });
  const lg = await call('own', { action: 'legal' }); assert.equal(lg.accepted.length, 2); assert.equal(lg.accepted[0].personal, true); assert.equal(lg.accepted[0].pending, true, 'nothing filled in for the person');
  assert.equal(lg.accepted[1].current, false); assert.equal(lg.accepted[1].canAccept, true); assert.equal(lg.policies.length, 4);
  const pl = await call('par', { action: 'legal' }); assert.deepEqual(pl.accepted.map((a) => [a.personal, a.pending]), [[true, true]], 'no made-up acceptance for a parent');
  // ACC116: accepting records the versions and time; an old version cannot be accepted
  await assert.rejects(call('par', { action: 'acceptPolicies', terms: true, privacy: false, termsVersion: '2026-11-1', privacyVersion: '2026-11-1' }), /Tick both/);
  await assert.rejects(call('par', { action: 'acceptPolicies', terms: true, privacy: true, termsVersion: '2026-01-1', privacyVersion: '2026-11-1' }), /updated/);
  await call('par', { action: 'acceptPolicies', terms: true, privacy: true, termsVersion: '2026-11-1', privacyVersion: '2026-11-1' });
  const pa = (await call('par', { action: 'legal' })).accepted[0]; assert.equal(pa.current, true); assert.equal(pa.atMs, now);
  // a school with no record yet is listed with an Accept, not hidden
  await db.doc('schools/green/registration/consent').delete(); const ns = (await call('own', { action: 'legal' })).accepted[1]; assert.equal(ns.pending, true); assert.equal(ns.canAccept, true);
  await assert.rejects(call('stu', { action: 'grievance', key: 'school:green', summary: 'My photo was shown to other parents in a group.' }), /parent or guardian/);
  const g = await call('stu', { action: 'grievance', key: 'school:green', summary: 'My photo was shown to other parents in a group.', guardianAware: true }); assert.equal((await db.doc('platformPrivacyRequests/' + g.id).get()).data().kind, 'grievance');
  // ACC121, ACC129: launch time from the one setting; no download link until the app is released
  const ap = await call('par', { action: 'app' }); assert.equal(ap.launchMs, Date.parse('2027-03-01T10:00:00+05:30')); assert.equal(ap.url, '', 'coming soon: no link even with a URL set'); assert.deepEqual(ap.mobiles, []); assert.equal(ap.admin, false);
  // ACC106: switches sign-in off and signs out everywhere; records a completed request
  await assert.rejects(call('own', { action: 'deactivate', confirmed: true }, true), /You own Green/);
  const dz = await call('par', { action: 'deactivate', confirmed: true }, true); assert.deepEqual(disabled, ['par']); assert.deepEqual(revoked, ['par']);
  assert.equal((await db.doc('platformPrivacyRequests/' + dz.id).get()).data().status, 'completed');
});
