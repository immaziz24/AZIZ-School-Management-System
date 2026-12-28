// Access Control PDF 05, SA-M04 (ACC146-ACC153) with the REAL function code on the Firestore emulator: invitations with an end date, role
// presets, suspend and revoke, individual grants and emergency access (no self-grant, no founder-only, time-limited, revocable), the audit
// entries those write (role, correlation ID, outcome, no secrets), the audit search (masked for staff, export only with permission and itself
// logged), and support passes (masked email, expired pass refused). Synthetic records only.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-sa07'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => { if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); });
const now = () => Math.floor(Date.now() / 1000);
const req = (uid, data, authAgo = 30) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: now() - authAgo } } : undefined, data: data || {} });
const run = (uid, data, authAgo) => fn.adminStaffAccess.run(req(uid, data, authAgo));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return 'ok'; } catch (e) { return String(e.message); } };
const PERMS = (p = {}) => ({ support: false, finance: false, audit: false, ops: false, ...p });
beforeEach(async () => {
  if (!host) return; await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  for (const [uid, role, perms] of [['sup', 'support', PERMS({ support: true })], ['aud', 'auditor', PERMS({ audit: true })], ['ro', 'readonly', PERMS()], ['pm', 'product', PERMS()], ['fin', 'finance', PERMS({ finance: true })]])
    await db.doc('platformStaff/' + uid).set({ email: uid + '@example.com', role, perms, status: 'active', joinedAt: new Date(), auditId: 'A-SEED' });
  await db.doc('schools/abcd-school').set({ name: 'ABCD School' }); await db.doc('schools/abcd-school/billing/main').set({ plan: 'starter', status: 'active' });
  await db.doc('institutions/ins-0123456789abcdef0123').set({ type: 'coaching', name: 'Coach Point', ownerEmail: 'owner.person@gmail.com', status: 'active' });
});

test('ACC146 invitations: founder only, recent sign-in, 1-14 days, a role preset; staff cannot invite; cancel works; an expired one shows as expired', { skip }, async () => {
  assert.equal(await code(run('sup', { action: 'invite', email: 'new@example.com', role: 'support' })), 'permission-denied');
  assert.match(await msg(run('founder', { action: 'invite', email: 'new@example.com', role: 'support' }, 3600)), /RECENT_LOGIN_REQUIRED/);
  assert.equal(await code(run('founder', { action: 'invite', email: 'new@example.com', role: 'boss' })), 'invalid-argument');
  assert.equal(await code(run('founder', { action: 'invite', email: 'new@example.com', role: 'support', days: 30 })), 'invalid-argument');
  const r = await run('founder', { action: 'invite', email: 'New@Example.com', role: 'product', days: 3 }); assert.equal(r.email, 'new@example.com');
  const inv = (await db.doc('staffInvites/new@example.com').get()).data(); assert.equal(inv.role, 'product'); assert.deepEqual(inv.perms, PERMS()); assert.ok(inv.expiresAt.toMillis() > Date.now());
  await db.doc('staffInvites/old@example.com').set({ email: 'old@example.com', role: 'support', perms: PERMS({ support: true }), status: 'invited', at: new Date(Date.now() - 20 * 86400000) });
  const list = await run('founder', { action: 'list' }); assert.equal(list.invites.find((i) => i.email === 'old@example.com').status, 'expired');
  await run('founder', { action: 'invite-cancel', email: 'new@example.com' }); assert.equal((await db.doc('staffInvites/new@example.com').get()).data().status, 'cancelled');
  assert.equal(await code(run('founder', { action: 'invite', email: 'sup@example.com', role: 'support' })), 'already-exists');
});

test('ACC147 presets: Finance manages AZIZ invoices only; Product cannot publish or touch the founder account; old boxes still mean the same', { skip }, async () => {
  const SA = require('./staff-access');
  const fin = await fn.adminAccPolicy.run(req('fin', { action: 'get' })).catch((e) => e.code); assert.equal(fin, 'permission-denied', 'Finance does not see plan policy');
  const pm = await fn.adminAccPolicy.run(req('pm', { action: 'get' })); assert.equal(pm.you.canDraft, true, 'Product prepares drafts'); assert.equal(pm.you.founder, false);
  assert.equal(await code(fn.adminAccPolicy.run(req('pm', { action: 'publish', revision: 0, draftRevision: 0 }))), 'permission-denied', 'but never publishes');
  assert.ok(!SA.ROLES.product.ops.includes('founder.transfer') && !SA.ROLES.finance.ops.some((o) => /fee|salary|payroll/.test(o)));
  assert.equal((await fn.adminAccCatalogue.run(req('ro', {}))).ok, true, 'Read-only Admin can look at the catalogue');
  assert.equal(await code(fn.adminAccLifecycle.run(req('ro', { action: 'request', institutionId: 'abcd-school', type: 'feature', feature: 'school.owner.pushlog', kind: 'trial', startDate: '2099-01-01', days: 3, purpose: 'x x x x' }))), 'permission-denied', 'but cannot ask for exceptions');
});

test('ACC146/ACC149 role change, suspend, revoke: founder only, audited with role and correlation ID, an alert raised, suspended staff locked out at once', { skip }, async () => {
  assert.equal(await code(run('sup', { action: 'set-role', staffUid: 'sup', role: 'auditor' })), 'permission-denied', 'no self-promotion');
  await run('founder', { action: 'set-role', staffUid: 'sup', role: 'auditor' }); const s = (await db.doc('platformStaff/sup').get()).data(); assert.equal(s.role, 'auditor'); assert.deepEqual(s.perms, PERMS({ audit: true }));
  assert.equal((await run('sup', { action: 'audit' })).items.length > 0, true, 'the new role works at once');
  const a = (await db.collection('platformAudit').where('action', '==', 'staff-role-change').get()).docs[0].data();
  assert.equal(a.actorRole, 'founder'); assert.equal(a.outcome, 'ok'); assert.ok(a.correlationId); assert.equal(a.source, 'super-admin'); assert.match(a.detail, /"role":"support"/);
  assert.ok((await db.collection('platformAlerts').get()).docs.some((d) => d.data().kind === 'staff-privilege-change'));
  await run('founder', { action: 'set-status', staffUid: 'sup', status: 'suspended' });
  assert.equal(await code(run('sup', { action: 'catalogue' })), 'permission-denied', 'suspended: out at once');
  await run('founder', { action: 'set-status', staffUid: 'sup', status: 'active' }); assert.equal(await code(run('sup', { action: 'catalogue' })), 'ok', 'restored');
  await run('founder', { action: 'set-status', staffUid: 'sup', status: 'revoked' }); assert.equal(await code(run('sup', { action: 'catalogue' })), 'permission-denied');
  assert.equal(await code(run('founder', { action: 'set-status', staffUid: 'founder', status: 'revoked' })), 'not-found', 'the founder is not a staff record: no API removes a founder');
});

test('ACC148/ACC149 grants: one operation, time-limited, never founder-only, never a wildcard, never to oneself; view never means export; emergency up to 4 hours with an alert', { skip }, async () => {
  const g = (body) => run('founder', { action: 'grant', ...body });
  const reasons = async (body) => ((await g(body)).errors || []).map((e) => e.reason);
  assert.deepEqual(await reasons({ staffUid: 'ro', op: 'policy.publish', days: 1 }), ['founder-only']);
  assert.deepEqual(await reasons({ staffUid: 'ro', op: 'audit.*', days: 1 }), ['wildcard']);
  assert.deepEqual(await reasons({ staffUid: 'ro', op: 'audit.export', days: 30 }), ['too-long'], 'sensitive: 7 days at most');
  assert.deepEqual(await reasons({ staffUid: 'ro', op: 'audit.view', days: 1 }), ['already-in-role']);
  assert.equal(await code(run('aud', { action: 'grant', staffUid: 'aud', op: 'billing.view', days: 1 })), 'permission-denied', 'staff cannot grant, not even to themselves');
  // read-only can read the log but not export it, until an export grant
  assert.equal((await run('ro', { action: 'audit' })).exportOk, false); assert.equal(await code(run('ro', { action: 'audit', export: true })), 'permission-denied', 'view is not export');
  const r = await g({ staffUid: 'ro', op: 'audit.export', days: 2, note: 'Quarter review' }); assert.equal(r.ok, true);
  const ex = await run('ro', { action: 'audit', export: true }); assert.match(ex.csv, /^when,action,actor/); assert.ok((await db.collection('platformAudit').where('action', '==', 'audit-export').get()).size === 1, 'exporting is itself logged');
  await run('founder', { action: 'grant-revoke', id: r.id }); assert.equal(await code(run('ro', { action: 'audit', export: true })), 'permission-denied', 'revoked at once');
  await db.doc('platformStaffGrants/SGR-PAST').set({ staffUid: 'ro', op: 'audit.export', startMs: 0, endMs: Date.now() - 1000 }); assert.equal(await code(run('ro', { action: 'audit', export: true })), 'permission-denied', 'an ended grant counts for nothing');
  await db.doc('platformStaffGrants/SGR-BAD').set({ staffUid: 'ro', op: 'policy.publish', startMs: 0, endMs: Date.now() + 86400000 });
  assert.equal(await code(fn.adminAccPolicy.run(req('ro', { action: 'publish', revision: 0, draftRevision: 0 }))), 'permission-denied', 'even a bad record cannot hand out founder-only work');
  assert.deepEqual(((await run('founder', { action: 'break-glass', staffUid: 'pm', op: 'infra.backups', hours: 8 })).errors || []).map((e) => e.reason), ['emergency-too-long']);
  const bg = await run('founder', { action: 'break-glass', staffUid: 'pm', op: 'infra.backups', hours: 2 }); assert.ok(bg.endMs - Date.now() <= 2 * 3600000 + 5000);
  assert.ok((await db.collection('platformAlerts').get()).docs.some((d) => d.data().kind === 'staff-emergency-grant'));
  const sc = await g({ staffUid: 'sup', op: 'billing.view', institutionId: 'abcd-school', days: 3 }); assert.equal(sc.ok, true, 'scoped to one school');
  assert.deepEqual(((await g({ staffUid: 'sup', op: 'billing.view', institutionId: 'nope-school', days: 3 })).errors || []).map((e) => e.reason), ['unknown-institution']);
});

test('ACC153 audit search: masked for staff, full for the founder; filters; no secret-looking fields stored', { skip }, async () => {
  await run('founder', { action: 'grant', staffUid: 'ro', op: 'tenants.export', days: 1, note: 'password=hunter2' });
  const staffView = await run('ro', { action: 'audit', actionPrefix: 'staff-' }); assert.ok(staffView.items.length >= 1); assert.ok(staffView.items.every((x) => !/founder@example\.com/.test(x.actor + x.detail)), 'emails masked');
  assert.match(staffView.items[0].actor, /^f\*\*\*@example\.com$/);
  const full = await run('founder', { action: 'audit', actionPrefix: 'staff-grant' }); assert.equal(full.items[0].actor, 'founder@example.com');
  assert.equal((await run('founder', { action: 'audit', actionPrefix: 'nothing-' })).items.length, 0);
  const SA = require('./staff-access'); assert.deepEqual(SA.scrub({ password: 'x', nested: { apiKey: 'y', fine: 'z' } }), { password: '[removed]', nested: { apiKey: '[removed]', fine: 'z' } });
  assert.equal(await code(run('fin', { action: 'audit' })), 'permission-denied', 'no audit permission, no log');
});

test('ACC150 support passes: masked owner email, only the named staff member, ended pass refused, every view logged', { skip }, async () => {
  const t = Date.now(); const base = { staffUid: 'sup', staffEmail: 'sup@example.com', schoolId: 'ins-0123456789abcdef0123', schoolName: 'Coach Point', areas: ['profile'], hours: 2, grantedMs: t, expiresMs: t + 3600000 };
  await db.doc('platformSupportGrants/SG-TEST1').set(base); await db.doc('platformSupportGrants/SG-OLD1').set({ ...base, expiresMs: t - 1000 });
  const v = await fn.adminSupportView.run(req('sup', { id: 'SG-TEST1' })); assert.equal(v.data.profile.ownerEmail, 'o***@gmail.com');
  assert.equal(await code(fn.adminSupportView.run(req('aud', { id: 'SG-TEST1' }))), 'permission-denied', 'another staff member cannot use it');
  assert.equal(await code(fn.adminSupportView.run(req('sup', { id: 'SG-OLD1' }))), 'failed-precondition', 'ended pass');
  assert.ok((await db.collection('platformAudit').where('action', '==', 'support-view').get()).size === 1, 'the read is logged');
});
