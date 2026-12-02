// Mark 1, batch B7 (SA-261 to SA-265): privacy workflows against the Firestore emulator with the REAL function code. Synthetic records only.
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
const base = { kind: 'access', family: 'school', id: 'sch-alpha', requesterType: 'guardian', subjectRef: 'ADM-2025-017', summary: 'Parent wants a copy of the records held' };
const actions = async () => (await db.collection('platformAudit').get()).docs.map((x) => x.data().action).sort();

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await db.doc('schools/sch-alpha').set({ name: 'Alpha School' }); await db.doc('schools/sch-beta').set({ name: 'Beta School' }); await db.doc('schools/sch-old').set({ name: 'Old School' });
  await db.doc('schools/sch-alpha/registration/main').set({ consent: { status: 'accepted' } }); await db.doc('schools/sch-alpha/registration/consent').set({ termsVersion: '2026-11-1', privacyVersion: '2026-11-1', acceptedEmail: 'owner@example.com', at: Timestamp.now() });
  await db.doc('schools/sch-beta/registration/main').set({ consent: { status: 'pending' } }); await db.doc('schools/sch-beta/registration/consent').set({ termsVersion: '2025-01-1', privacyVersion: '2025-01-1', acceptedEmail: 'b@example.com', at: Timestamp.now() });
  await db.doc('schools/sch-gamma').set({ name: 'Gamma School' }); await db.doc('schools/sch-gamma/registration/main').set({ consent: { status: 'pending' } });
  for (let i = 1; i <= 4; i++) await db.doc('schools/sch-alpha/students/adm-00' + i).set({ name: 'Alphastudent' + i });
  await db.doc('institutions/ins-t1').set({ type: 'tuition', name: 'Tuition One', ownerEmail: 'teacher@example.com', consent: { terms: '2026-11-1', privacy: '2026-11-1', acceptedAt: Timestamp.now() } });
  await db.doc('institutions/ins-c1').set({ type: 'coaching', name: 'Coaching One', ownerEmail: 'coach@example.com' });
});

test('every privacy function is for platform administrators only', async () => {
  const calls = [['adminPrivacyInventory', {}], ['adminConsentList', { family: 'school' }], ['adminPrivacyRequestCreate', base], ['adminPrivacyRequestList', {}]];
  for (const [name, data] of calls) { assert.equal(await code(run(name, undefined, data)), 'unauthenticated', name); assert.equal(await code(run(name, 'stranger', data)), 'permission-denied', name); assert.equal(await code(admin(name, data)), 'ok', name); }
  const made = await admin('adminPrivacyRequestCreate', base); assert.equal(await code(run('adminPrivacyRequestUpdate', undefined, { requestId: made.id, to: 'verified' })), 'unauthenticated'); assert.equal(await code(run('adminPrivacyRequestUpdate', 'stranger', { requestId: made.id, to: 'verified' })), 'permission-denied');
});
test('SA-263 to 265 a request is logged, due in 30 days, audited, and listed newest first with counts; nothing else is touched', async () => {
  const a = await admin('adminPrivacyRequestCreate', base); await new Promise((r) => setTimeout(r, 1100)); const b = await admin('adminPrivacyRequestCreate', { ...base, kind: 'deletion', subjectRef: 'ADM-2025-018' }); await new Promise((r) => setTimeout(r, 50)); const c = await admin('adminPrivacyRequestCreate', { ...base, kind: 'correction', family: 'tuition', id: 'ins-t1' });
  const doc = (await db.doc('platformPrivacyRequests/' + a.id).get()).data(); assert.equal(doc.status, 'received'); assert.equal(doc.dueAtMs - doc.events[0].atMs, 30 * 86400000);
  const all = await admin('adminPrivacyRequestList', {}); assert.equal(all.items.length, 3); assert.deepEqual(all.items.map((x) => x.id), [c.id, b.id, a.id]); assert.equal(all.counts.received, 3);
  assert.deepEqual((await admin('adminPrivacyRequestList', { kind: 'deletion' })).items.map((x) => x.id), [b.id]);
  const p1 = await admin('adminPrivacyRequestList', { limit: 2 }); assert.equal(p1.items.length, 2); assert.ok(p1.nextCursor); const p2 = await admin('adminPrivacyRequestList', { limit: 2, cursor: p1.nextCursor }); assert.equal(p2.items.length, 1); assert.equal(p2.nextCursor, '');
  assert.deepEqual(await actions(), ['privacy-request-access', 'privacy-request-correction', 'privacy-request-deletion']);
  assert.equal((await db.doc('schools/sch-alpha/students/adm-001').get()).data().name, 'Alphastudent1', 'the workflow never edits records');
  for (const bad of [{ kind: 'erase' }, { requesterType: 'x' }, { id: 'sch-zzz' }, { family: 'tuition' }, { subjectRef: 'a' }, { summary: 'tiny' }]) assert.notEqual(await code(admin('adminPrivacyRequestCreate', { ...base, ...bad })), 'ok', JSON.stringify(bad));
  assert.equal(await code(admin('adminPrivacyRequestList', { cursor: 'a/b' })), 'invalid-argument'); assert.equal(await code(admin('adminPrivacyRequestList', { status: 'nope' })), 'invalid-argument');
});
test('the flow is enforced on the server, each step is audited, and a deletion needs the retention check', async () => {
  const r = await admin('adminPrivacyRequestCreate', { ...base, kind: 'deletion' }); const up = (data, token) => admin('adminPrivacyRequestUpdate', { requestId: r.id, ...data }, token); const note = 'Removed the record; fee receipts kept as required';
  assert.equal(await code(up({ to: 'completed', note, retentionChecked: true })), 'failed-precondition'); assert.equal(await code(up({ to: 'rejected', note: 'no' })), 'failed-precondition');
  await up({ to: 'verified' }); await up({ to: 'in-progress' }); assert.equal(await code(up({ to: 'completed', note })), 'failed-precondition'); assert.equal(await code(up({ to: 'completed', note, retentionChecked: true })), 'ok');
  const done = (await db.doc('platformPrivacyRequests/' + r.id).get()).data(); assert.equal(done.status, 'completed'); assert.deepEqual(done.events.map((e) => e.status), ['received', 'verified', 'in-progress', 'completed']); assert.ok(done.closedAt);
  assert.equal(await code(up({ to: 'in-progress' })), 'failed-precondition'); assert.equal(await code(admin('adminPrivacyRequestUpdate', { requestId: 'P-NOPE0000', to: 'verified' })), 'not-found');
  assert.deepEqual(await actions(), ['privacy-deletion-completed', 'privacy-deletion-in-progress', 'privacy-deletion-verified', 'privacy-request-deletion']);
});
test('with the second-factor switch on, changing a request needs a recent second factor; logging one does not', async () => {
  const r = await admin('adminPrivacyRequestCreate', base); await db.doc('platformConfig/security').set({ requireMfa: true });
  assert.equal(await code(admin('adminPrivacyRequestCreate', base)), 'ok');
  assert.equal(await code(admin('adminPrivacyRequestUpdate', { requestId: r.id, to: 'verified' }, { auth_time: Math.floor(Date.now() / 1000), firebase: {} })), 'failed-precondition');
  assert.equal((await db.doc('platformPrivacyRequests/' + r.id).get()).data().status, 'received');
  assert.equal(await code(admin('adminPrivacyRequestUpdate', { requestId: r.id, to: 'verified' }, { auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_second_factor: 'totp' } })), 'ok');
});
test('SA-262 consent console: current, out of date, pending and not required; emails masked; paged; institutions too', async () => {
  const s = await admin('adminConsentList', { family: 'school' }); const by = Object.fromEntries(s.items.map((x) => [x.id, x]));
  assert.equal(by['sch-alpha'].status, 'current'); assert.equal(by['sch-beta'].status, 'outdated'); assert.equal(by['sch-gamma'].status, 'pending'); assert.equal(by['sch-old'].status, 'not-required');
  assert.equal(by['sch-alpha'].acceptedBy, 'o***@example.com'); assert.ok(!JSON.stringify(s).includes('owner@example.com'));
  const p1 = await admin('adminConsentList', { family: 'school', limit: 3 }); assert.equal(p1.items.length, 3); assert.ok(p1.nextCursor); const p2 = await admin('adminConsentList', { family: 'school', limit: 3, cursor: p1.nextCursor }); assert.equal(p2.items.length, 1);
  const t = await admin('adminConsentList', { family: 'tuition' }); assert.deepEqual(t.items.map((x) => [x.id, x.status]), [['ins-t1', 'current']]); const c = await admin('adminConsentList', { family: 'coaching' }); assert.deepEqual(c.items.map((x) => [x.id, x.status]), [['ins-c1', 'pending']]);
  assert.equal(await code(admin('adminConsentList', { family: 'other' })), 'invalid-argument'); assert.equal(await code(admin('adminConsentList', { family: 'school', cursor: 'a/b' })), 'invalid-argument');
});
test('SA-261 inventory: the list for everyone, counts (never content) for one account, and the right kind of account', async () => {
  const all = await admin('adminPrivacyInventory', {}); assert.ok(all.items.length >= 10 && !all.scope); assert.ok(all.items.every((x) => !x.counts));
  const one = await admin('adminPrivacyInventory', { family: 'school', id: 'sch-alpha' }); const stu = one.items.find((x) => x.key === 'student-identity'); assert.deepEqual(stu.counts, [{ collection: 'students', count: 4 }]); assert.ok(!JSON.stringify(one).includes('Alphastudent'));
  const ins = await admin('adminPrivacyInventory', { family: 'tuition', id: 'ins-t1' }); assert.ok(!ins.items.some((x) => x.key === 'health' || x.key === 'payroll')); assert.equal(await code(admin('adminPrivacyInventory', { family: 'coaching', id: 'ins-t1' })), 'not-found'); assert.equal(await code(admin('adminPrivacyInventory', { family: 'school', id: '../x' })), 'invalid-argument');
});
