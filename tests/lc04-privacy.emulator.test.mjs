// Legal & Compliance Mark 02 Phase 04 (LC-010 to LC-013): the data list, a parent's request for their child, the 48-hour / 30-day / 90-day
// deadlines, and the retention deletion job (dry run, 48-hour notice, restore bin, legal hold, restore). Real function code on the Firestore
// emulator; synthetic records only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc04'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp;
const DAY = 86400000; const day = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 30 } }, data: data || {} });
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code; } };
before(async () => {
  if (!host) return; fn = require('./index.js'); ({ Timestamp } = require('firebase-admin/firestore')); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  for (const id of ['abcd-school', 'held-school']) {
    await db.doc('schools/' + id).set({ name: id === 'abcd-school' ? 'ABCD School' : 'Held School' });
    const old = Date.now() - 400 * DAY; const fresh = Date.now() - 10 * DAY;
    await db.doc('schools/' + id + '/staffSelfies/old1').set({ staffUid: 't1', date: day(old), photo: 'x' });
    await db.doc('schools/' + id + '/staffSelfies/new1').set({ staffUid: 't1', date: day(fresh), photo: 'y' });
    await db.doc('schools/' + id + '/visitors/v-old').set({ name: 'Visitor', date: day(old) });
    await db.doc('schools/' + id + '/messages/m-old').set({ text: 'hi', createdAt: Timestamp.fromMillis(Date.now() - 800 * DAY) });
    await db.doc('schools/' + id + '/payments/p1').set({ amount: 100, date: day(old) }); // never touched
  }
  await db.doc('platformHolds/held-school').set({ active: true, caseRef: 'CASE-1' });
  await db.doc('schools/abcd-school/familyAccess/parent1').set({ studentId: 'stu-1', relation: 'parent', active: true });
  await db.doc('schools/abcd-school/familyAccess/kid1').set({ studentId: 'stu-1', relation: 'student', active: true });
  await db.doc('schools/abcd-school/familyAccess/oldparent').set({ studentId: 'stu-2', relation: 'parent', active: false });
});

test('LC-010: every kind of data has purpose, source, recipients, retention, access and deletion; child data and device sign-in are listed', { skip }, async () => {
  const r = await fn.adminPrivacyInventory.run(req('founder', {}));
  for (const x of r.items) for (const f of ['purpose', 'source', 'recipients', 'retention', 'access', 'deletion']) assert.ok(String(x[f]).length > 3, x.key + ' ' + f);
  const by = Object.fromEntries(r.items.map((x) => [x.key, x]));
  assert.equal(by['student-identity'].minors, true); assert.equal(by.attendance.minors, true); assert.ok(by['staff-selfies'] && by.location && by['device-auth'] && by.visitors);
  assert.match(by['device-auth'].recipients, /stays on the device/);
  const one = await fn.adminPrivacyInventory.run(req('founder', { family: 'school', id: 'abcd-school' }));
  assert.equal(one.items.find((x) => x.key === 'staff-selfies').counts[0].count, 2);
});

test('LC-012: a parent asks for their child; AZIZ checks the parent link, the school is told, and the 48 h / 30 d / 90 d dates are kept', { skip }, async () => {
  const r = await fn.accountData.run(req('parent1', { action: 'childRequest', key: 'school:abcd-school', kind: 'correction', details: 'Date of birth is wrong, it is 12-03-2015', guardianConfirm: true }));
  assert.equal(r.route, 'with-school');
  const doc = (await db.doc('platformPrivacyRequests/' + r.id).get()).data();
  assert.equal(doc.onBehalfOf, 'child'); assert.equal(doc.guardianVerified, true); assert.equal(doc.studentId, 'stu-1'); assert.equal(doc.requesterType, 'guardian');
  const created = doc.createdAt.toMillis(); assert.equal(doc.ackDueAtMs - created, 48 * 3600000); assert.equal(doc.dueAtMs - created, 30 * DAY); assert.equal(doc.legalDueAtMs - created, 90 * DAY);
  const inbox = (await db.doc('schools/abcd-school/platformInbox/privacy-' + r.id).get()).data();
  assert.equal(inbox.kind, 'privacy'); assert.doesNotMatch(inbox.body, /stu-1|parent1/, 'no child or parent identity in the school notice');
  // checks: confirmation needed, a second open one refused, a student or an inactive parent link refused, an unknown school refused
  assert.equal(await code(fn.accountData.run(req('parent1', { action: 'childRequest', key: 'school:abcd-school', kind: 'access', details: 'A copy of my child data please', guardianConfirm: false }))), 'failed-precondition');
  assert.equal(await code(fn.accountData.run(req('parent1', { action: 'childRequest', key: 'school:abcd-school', kind: 'correction', details: 'Another correction for the same', guardianConfirm: true }))), 'failed-precondition');
  assert.equal(await code(fn.accountData.run(req('kid1', { action: 'childRequest', key: 'school:abcd-school', kind: 'access', details: 'A copy of my own data please', guardianConfirm: true }))), 'failed-precondition');
  assert.equal(await code(fn.accountData.run(req('oldparent', { action: 'childRequest', key: 'school:abcd-school', kind: 'access', details: 'A copy of my child data please', guardianConfirm: true }))), 'permission-denied');
  assert.equal(await code(fn.accountData.run(req('parent1', { action: 'childRequest', key: 'school:other-school', kind: 'access', details: 'A copy of my child data please', guardianConfirm: true }))), 'permission-denied');
  // the Super Admin list shows the route, the child flag and the deadlines
  const list = await fn.adminPrivacyRequestList.run(req('founder', { status: 'received' }));
  const row = list.items.find((x) => x.id === r.id); assert.equal(row.route, 'with-school'); assert.equal(row.onBehalfOf, 'child'); assert.equal(row.guardianVerified, true); assert.equal(row.ackLate, false); assert.ok(row.legalDueAtMs > row.dueAtMs);
  assert.equal(list.ackHours, 48); assert.equal(list.legalDays, 90);
});

test('LC-013: dry run counts only; "on" needs matrix approval; a school is told 48 hours first, then old records go to the bin; held schools and fees are never touched; restore works', { skip }, async () => {
  const g = await fn.adminRetentionJob.run(req('founder', { action: 'get' })); assert.equal(g.mode, 'dry-run'); assert.equal(g.days.selfies, 365);
  const dry = await fn.adminRetentionJob.run(req('founder', { action: 'dryrun' }));
  assert.equal(dry.mode, 'dry-run'); assert.equal(dry.totals.selfies, 2); assert.equal(dry.totals.deleted, 0);
  assert.equal((await db.collection('schools/abcd-school/staffSelfies').get()).size, 2, 'a dry run deletes nothing');
  assert.equal(await code(fn.adminRetentionJob.run(req('founder', { action: 'set', mode: 'on' }))), 'failed-precondition');
  await fn.adminRetentionJob.run(req('founder', { action: 'set', mode: 'on', approveMatrix: true }));
  const cfg = (await db.doc('platformConfig/retentionJob').get()).data(); assert.equal(cfg.mode, 'on'); assert.equal(cfg.approvedBy, 'founder@example.com');
  // We call the job function the schedule runs: first night = notice only
  const fake = { by: 'test' };
  const run1 = await fn.__retentionJobRunForTests({ ...fake, nowMs: Date.now() });
  assert.equal(run1.totals.noticed, 1, 'only the school without a hold is told'); assert.equal(run1.totals.deleted, 0);
  const held = run1.rows.find((x) => x.schoolId === 'held-school'); assert.equal(held.step, 'skip-held');
  assert.ok((await db.collection('schools/abcd-school/platformInbox').where('kind', '==', 'retention').get()).size === 1);
  // 49 hours later: deleted into the bin; the new selfie and the payment stay
  const run2 = await fn.__retentionJobRunForTests({ ...fake, nowMs: Date.now() + 49 * 3600000 });
  assert.equal(run2.totals.deleted, 3);
  assert.deepEqual((await db.collection('schools/abcd-school/staffSelfies').get()).docs.map((d) => d.id), ['new1']);
  assert.equal((await db.collection('schools/abcd-school/payments').get()).size, 1); assert.equal((await db.collection('schools/held-school/staffSelfies').get()).size, 2);
  assert.equal((await db.collection('schools/abcd-school/retentionBin').get()).size, 3);
  const restored = await fn.adminRetentionJob.run(req('founder', { action: 'restore', schoolId: 'abcd-school', runId: run2.runId }));
  assert.equal(restored.restored, 3); assert.equal((await db.collection('schools/abcd-school/staffSelfies').get()).size, 2); assert.equal((await db.collection('schools/abcd-school/retentionBin').get()).size, 0);
  // every run is saved as evidence, and the actions are audited
  assert.ok((await db.collection('platformRetentionRuns').get()).size >= 3);
  const audit = (await db.collection('platformAudit').get()).docs.map((d) => d.data().action);
  for (const a of ['retention-job-on', 'retention-dry-run', 'retention-restore']) assert.ok(audit.includes(a), a);
  await fn.adminRetentionJob.run(req('founder', { action: 'set', mode: 'dry-run' }));
});
