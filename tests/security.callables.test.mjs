// Mark 1, batch B8 (SA-097, SA-101): security alerts against the Firestore emulator with the REAL function code. Synthetic records only.
// The scan is run through its scheduled entry point, which reads the admin audit trail only. The failed sign-in scan reads Google Cloud Logging, which the
// emulator does not have; its rules are covered by tests/security.test.mjs and its real-world connection must be checked after deploy.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp;
before(async () => { const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); Timestamp = fs.Timestamp; });
async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
const req = (uid, data, token = {}) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, ...token } } : undefined, data });
const run = (name, uid, data, token) => fn[name].run(req(uid, data, token));
const admin = (name, data, token) => run(name, 'admin1', data, token);
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const MIN = 60000;
const audit = (i, actor, action, agoMin) => db.doc('platformAudit/A-T' + String(i).padStart(3, '0')).set({ actor, actorEmail: actor + '@example.com', action, schoolId: '', tenantId: '', reason: 'x', detail: '{}', at: Timestamp.fromMillis(Date.now() - agoMin * MIN) });
const scan = () => fn.securityScanScheduled.run({});
const alerts = async () => (await db.collection('platformSecurityAlerts').get()).docs.map((x) => ({ id: x.id, ...x.data() }));

beforeEach(async () => { await wipe(); await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() }); });

test('every security alert function is for platform administrators only', async () => {
  for (const [name, data] of [['adminSecurityScan', {}], ['adminSecurityAlertList', {}], ['adminSecurityAlertSet', { alertId: 'S-ABCDEF123', to: 'acknowledged' }]]) { assert.equal(await code(run(name, undefined, data)), 'unauthenticated', name); assert.equal(await code(run(name, 'stranger', data)), 'permission-denied', name); }
  assert.equal(await code(admin('adminSecurityAlertList', {})), 'ok');
});
test('SA-101 the scan turns repeated refusals into one high alert and leaves ordinary work alone', async () => {
  await audit(1, 'u1', 'denied-explorer-no-grant', 9); await audit(2, 'u1', 'denied-mfa-x', 8); await audit(3, 'u1', 'denied-explorer-no-grant', 7); await audit(4, 'u2', 'explorer-students', 5); await audit(5, 'u2', 'privacy-request-access', 4);
  await scan(); const a = await alerts(); assert.equal(a.length, 1); assert.equal(a[0].kind, 'repeated-denials'); assert.equal(a[0].severity, 'high'); assert.equal(a[0].status, 'open'); assert.equal(a[0].count, 3);
});
test('a second scan updates the same alert (never a copy); a new refusal raises the count; old records are ignored', async () => {
  for (let i = 1; i <= 3; i++) await audit(i, 'u1', 'denied-x', 20 - i); await audit(9, 'u7', 'denied-x', 3000); await audit(10, 'u7', 'denied-x', 3001); await audit(11, 'u7', 'denied-x', 3002);
  await scan(); await scan(); assert.equal((await alerts()).length, 1); await audit(4, 'u1', 'denied-x', 2); await scan(); const a = await alerts(); assert.equal(a.length, 1); assert.equal(a[0].count, 4);
});
test('bulk reading and night-time sensitive changes are flagged; the alerts list shows newest first, with counts and paging', async () => {
  for (let i = 0; i < 20; i++) await audit(20 + i, 'u3', 'explorer-students', 30 - i * 0.2); await scan(); const bulk = await alerts(); assert.deepEqual(bulk.map((x) => x.kind), ['bulk-record-reading']);
  await new Promise((r) => setTimeout(r, 30)); for (let i = 1; i <= 3; i++) await audit(60 + i, 'u4', 'denied-y', 10 - i); await scan();
  const l = await admin('adminSecurityAlertList', {}); assert.equal(l.items.length, 2); assert.equal(l.items[0].kind, 'repeated-denials'); assert.equal(l.counts.open, 2); assert.equal(l.loginScan, null);
  const p1 = await admin('adminSecurityAlertList', { limit: 1 }); assert.equal(p1.items.length, 1); assert.ok(p1.nextCursor); const p2 = await admin('adminSecurityAlertList', { limit: 1, cursor: p1.nextCursor }); assert.equal(p2.items.length, 1); assert.equal(p2.nextCursor, '');
  assert.equal(await code(admin('adminSecurityAlertList', { status: 'nope' })), 'invalid-argument'); assert.equal(await code(admin('adminSecurityAlertList', { cursor: 'a/b' })), 'invalid-argument');
});
test('alerts move open, acknowledged, resolved; resolving needs a note; each change is audited; the login scan status is shown when it exists', async () => {
  for (let i = 1; i <= 3; i++) await audit(i, 'u1', 'denied-x', 10 - i); await scan(); const id = (await alerts())[0].id; const set = (data) => admin('adminSecurityAlertSet', { alertId: id, ...data });
  assert.equal(await code(set({ to: 'resolved', note: 'short' })), 'invalid-argument'); assert.equal(await code(set({ to: 'open' })), 'failed-precondition'); await set({ to: 'acknowledged' });
  await set({ to: 'resolved', note: 'It was me testing the access passes' }); const done = (await db.doc('platformSecurityAlerts/' + id).get()).data(); assert.equal(done.status, 'resolved'); assert.equal(done.handledBy, 'admin1@example.com'); assert.equal(await code(set({ to: 'acknowledged' })), 'failed-precondition');
  const acts = (await db.collection('platformAudit').get()).docs.map((x) => x.data().action); assert.ok(acts.includes('security-alert-acknowledged') && acts.includes('security-alert-resolved'));
  await db.doc('platformJobs/failedLogins').set({ at: Timestamp.now(), ok: false, attempts: 0, failed: 0, error: 'Logging answered 403', hint: 'Give the server account the Logging Viewer role' });
  const l = await admin('adminSecurityAlertList', {}); assert.equal(l.loginScan.ok, false); assert.match(l.loginScan.hint, /Logging Viewer/); assert.equal(l.counts.resolved, 1);
  assert.equal(await code(admin('adminSecurityAlertSet', { alertId: 'S-NOPE00000', to: 'acknowledged' })), 'not-found');
});
