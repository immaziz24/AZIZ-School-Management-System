// Access Control PDF 05, the eight partial items (ACC124, ACC132, ACC143, ACC145, ACC151, ACC154, ACC157) with the REAL function code on the
// Firestore emulator. Synthetic records only.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-partials'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let C;
before(async () => { if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); C = require('./acc-catalogue'); });
const now = () => Math.floor(Date.now() / 1000);
const req = (uid, data, authAgo = 30) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: now() - authAgo } } : undefined, data: data || {} });
const eff = (uid, id, extra) => fn.accEffective.run(req(uid, { institutionId: id, client: { app: 'web', version: 1 }, ...(extra || {}) }));
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const HW = 'school.owner.homework-owner';
beforeEach(async () => {
  if (!host) return; await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  for (const p of ['light', 'starter', 'elite', 'growth']) await db.doc('plans/' + p).set({ name: p, studentLimit: 300, staffLimit: 30, storageMb: 1024 });
  for (const id of ['abcd-school', 'other-school']) { await db.doc('schools/' + id).set({ name: id }); await db.doc('schools/' + id + '/billing/main').set({ plan: 'starter', status: 'active' });
    for (const [u, r] of [['own', 'owner'], ['tea', 'teacher'], ['pri', 'principal']]) await db.doc('schools/' + id + '/members/' + u + '-' + id).set({ role: r, active: true }); }
});

test('ACC143 an emergency block works at once, even with enforcement off: writes gone, reading stays; the school apps get the block and its notice', { skip }, async () => {
  const L = (d) => fn.adminAccLifecycle.run(req('founder', d));
  const off = await eff('own-abcd-school', 'abcd-school', { ping: true }); assert.deepEqual(off, { mode: 'off', blocks: [], checkedAtMs: off.checkedAtMs }, 'nothing blocked: the two-read answer');
  await L({ action: 'block', feature: HW, notice: 'Back by evening' });
  const a = await eff('own-abcd-school', 'abcd-school', { ping: true }); assert.equal(a.mode, 'off');
  assert.deepEqual(a.blocks, [{ id: HW, key: C.lookup(HW).key, state: 'maintenance', notice: 'Back by evening' }]);
  assert.deepEqual(a.features[HW].filter((x) => !['view', 'print', 'export'].includes(x)), [], 'no write action'); assert.ok(a.features[HW].includes('view'), 'reading stays');
  const t = await eff('tea-abcd-school', 'abcd-school', { ping: true }); assert.deepEqual(t.blocks, [], 'a teacher does not get an owner-screen block');
  await L({ action: 'block', feature: HW, mode: 'all' }); assert.ok(!(await eff('own-abcd-school', 'abcd-school')).features[HW], 'switched off: gone');
  await L({ action: 'unblock', feature: HW }); const b = await eff('own-abcd-school', 'abcd-school', { ping: true }); assert.equal(b.features, undefined, 'lifted: back to the two-read answer');
});

test('ACC145 notices reach the owner\'s in-app inbox once: exception approved, revoked, ended; a block reaches every school', { skip }, async () => {
  const L = (d) => fn.adminAccLifecycle.run(req('founder', d)); const inbox = async (id) => (await db.collection('schools/' + id + '/platformInbox').get()).docs.map((d) => d.data());
  const x = await L({ action: 'request', institutionId: 'abcd-school', type: 'feature', feature: 'school.owner.pushlog', kind: 'trial', startDate: today(), days: 5, approveNow: true });
  await L({ action: 'revoke', id: x.id });
  const mine = await inbox('abcd-school'); assert.equal(mine.length, 2); assert.ok(mine.every((m) => m.source === 'access-control' && m.kind === 'targeted')); assert.match(mine.map((m) => m.body).join(' '), /approved.*|ended early/);
  assert.equal((await inbox('other-school')).length, 0, 'only that school');
  await L({ action: 'block', feature: HW, notice: 'Back soon' }); for (const id of ['abcd-school', 'other-school']) assert.ok((await inbox(id)).some((m) => m.kind === 'maintenance' && /Back soon/.test(m.body)), id);
  const n = (await db.collection('platformAccNotices').get()).docs.map((d) => d.data().delivery); assert.ok(n.includes('in-app'));
  // an ended exception: one notice, however often the list is opened
  await db.doc('platformAccExceptions/X-OLD').set({ id: 'X-OLD', institutionId: 'other-school', institutionName: 'other', type: 'feature', feature: 'school.owner.pushlog', kind: 'trial', status: 'approved', startMs: 0, endMs: Date.now() - 1000 });
  await L({ action: 'exceptions' }); await L({ action: 'exceptions' }); assert.equal((await inbox('other-school')).filter((m) => /has ended/.test(m.body)).length, 1, 'no spam');
});

test('ACC132 templates: a NEW school gets the published templates through the owner\'s save code, only with enforcement on, never over an owner\'s save', { skip }, async () => {
  const P = (d) => fn.adminAccPolicy.run(req('founder', d)); const hwT = C.lookup('school.teacher.teacher-homework').key;
  const g = await P({ action: 'get' }); await P({ action: 'draft-save', features: {}, templates: { teacher: { [hwT]: false } }, draftRevision: g.draft.draftRevision });
  const g2 = await P({ action: 'get' }); await P({ action: 'publish', revision: g2.latestRevision, draftRevision: g2.draft.draftRevision, effectiveDate: today() });
  const run = (id) => fn.accTemplatesOnSchoolCreate.run({ params: { schoolId: id }, data: null });
  await db.doc('schools/new-one').set({ name: 'New One' }); await run('new-one'); assert.equal((await db.doc('schools/new-one/settings/rolePermissions').get()).exists, false, 'enforcement off: nothing applied');
  await db.doc('platformConfig/accEnforcement').set({ mode: 'on' });
  await db.doc('schools/new-two').set({ name: 'New Two' }); await run('new-two');
  const rp = (await db.doc('schools/new-two/settings/rolePermissions').get()).data(); assert.equal(rp.teacher[hwT], false); assert.equal(rp.revision, 1);
  const log = (await db.collection('schools/new-two/auditLog').get()).docs.map((d) => d.data()); assert.equal(log[0].actor, 'acc-template'); assert.equal(log[0].source, 'server', 'the owner\'s own save code wrote it');
  await db.doc('schools/abcd-school/settings/rolePermissions').set({ teacher: { [hwT]: true }, revision: 4 }); await run('abcd-school');
  assert.equal((await db.doc('schools/abcd-school/settings/rolePermissions').get()).data().revision, 4, 'an owner\'s save is never overwritten');
});

test('ACC124/ACC157 with enforcement on the answer is what the screens use: keys for every screen, an exception opens above the plan, the owner can still switch off', { skip }, async () => {
  await db.doc('platformConfig/accEnforcement').set({ mode: 'on' });
  const a = await eff('own-abcd-school', 'abcd-school'); assert.equal(a.keys[HW], C.lookup(HW).key); assert.ok(Object.keys(a.keys).length > Object.keys(a.features).length, 'keys include screens the person may not open');
  await fn.adminAccLifecycle.run(req('founder', { action: 'request', institutionId: 'abcd-school', type: 'feature', feature: 'school.owner.pushlog', kind: 'trial', startDate: today(), days: 5, approveNow: true }));
  assert.ok((await eff('own-abcd-school', 'abcd-school')).features['school.owner.pushlog'], 'opened above the plan');
  assert.deepEqual((await eff('pri-abcd-school', 'abcd-school')).features['school.owner.pushlog'], ['view'], 'principal: look only (the client switches its forms off)');
});

test('ACC151 every server audit entry has role, target, correlation ID, outcome and source; older entries are filled in when read; secrets removed', { skip }, async () => {
  await db.doc('platformAudit/A-OLDONE').set({ actor: 'founder', actorEmail: 'founder@example.com', action: 'edit-school', reason: '', detail: '{}', at: new Date() });
  await fn.adminStaffAccess.run(req('founder', { action: 'invite', email: 'x@example.com', role: 'support' }));
  const items = (await fn.adminStaffAccess.run(req('founder', { action: 'audit' }))).items;
  for (const i of items) { assert.ok(i.actorRole && i.correlationId && i.outcome, JSON.stringify(i)); } assert.equal(items.find((i) => i.id === 'A-OLDONE').actorRole, 'founder');
  const src = require('node:fs').readFileSync(fileURLToPath(new URL('../functions/index.js', import.meta.url)), 'utf8');
  assert.match(src, /const adminAudit = \(uid, email, action, tenantId, reason, detail\) => \{ const id = newEventId\('A'\); return db\.doc\('platformAudit\/' \+ id\)\.set\(\{ actor: uid, actorEmail: email, actorRole: 'platform', action, schoolId: '', tenantId, target: String\(tenantId \|\| ''\), reason: String\(reason \|\| ''\)\.slice\(0, 300\), detail: JSON\.stringify\(typeof auditScrub === 'function' \? auditScrub\(detail\) : detail \|\| \{\}\)/);
});

test('ACC154 retention: old shadow counters and notices go; a legal hold keeps them; the audit log and history are never touched', { skip }, async () => {
  const R = require('./acc-release'); void R; const old = new Date(Date.now() - 400 * 86400000);
  await db.doc('platformAccShadow/2025-01-01').set({ day: '2025-01-01', answers: 1 }); await db.doc('platformAccShadow/' + today()).set({ day: today(), answers: 1 });
  await db.doc('platformAccNotices/n-old').set({ text: 'x', at: old }); await db.doc('platformAccNotices/n-held').set({ text: 'y', institutionId: 'abcd-school', at: old }); await db.doc('platformAccNotices/n-new').set({ text: 'z', at: new Date() });
  await db.doc('platformAudit/A-ANCIENT').set({ actor: 'x', action: 'y', at: old }); await db.doc('platformHolds/abcd-school').set({ active: true });
  await fn.accRetention.run({});
  const ids = async (c) => (await db.collection(c).get()).docs.map((d) => d.id).sort();
  assert.deepEqual(await ids('platformAccShadow'), [today()]); assert.deepEqual(await ids('platformAccNotices'), ['n-held', 'n-new']); assert.ok((await db.doc('platformAudit/A-ANCIENT').get()).exists, 'audit kept');
  const job = (await db.collection('platformJobs').get()).docs[0].data(); assert.deepEqual([job.shadowRemoved, job.noticesRemoved, job.keptByHold], [1, 1, 1]);
  await db.doc('platformHolds/platform').set({ active: true }); await db.doc('platformAccShadow/2025-01-02').set({ day: '2025-01-02' }); await fn.accRetention.run({}); assert.ok((await db.doc('platformAccShadow/2025-01-02').get()).exists, 'platform hold keeps counters');
});

test('ACC143 the block freezes the feature\'s collections in every school\'s billing record (merge only); lifting clears it; a rewritten record is put back nightly', { skip }, async () => {
  const L = (d) => fn.adminAccLifecycle.run(req('founder', d)); const NOTICES = 'school.owner.notices';
  await db.doc('schools/no-bill').set({ name: 'No bill' });
  const r = await L({ action: 'block', feature: NOTICES }); assert.deepEqual(r.frozen.collections, ['notices']); assert.equal(r.frozen.schoolsChanged, 2); assert.equal(r.frozen.schoolsWithoutBilling, 1);
  const b = (await db.doc('schools/abcd-school/billing/main').get()).data(); assert.deepEqual(b.accFrozen, ['notices']); assert.equal(b.plan, 'starter', 'nothing else on the bill changes');
  await db.doc('schools/abcd-school/billing/main').set({ plan: 'starter', status: 'active' }); // e.g. a payment rewrote it
  const job = await fn.accRetention.run({}); void job; assert.deepEqual((await db.doc('schools/abcd-school/billing/main').get()).data().accFrozen, ['notices'], 'put back at night');
  await L({ action: 'state-set', feature: 'school.owner.visitors', state: 'beta', tenants: ['abcd-school'] });
  assert.deepEqual((await db.doc('schools/abcd-school/billing/main').get()).data().accFrozen, ['notices'], 'a non-emergency state freezes nothing');
  await L({ action: 'states-rollback', toRevision: 0 }); assert.deepEqual((await db.doc('schools/other-school/billing/main').get()).data().accFrozen, ['notices'], 'rollback keeps the block');
  const u = await L({ action: 'unblock', feature: NOTICES }); assert.deepEqual(u.frozen.collections, []); assert.deepEqual((await db.doc('schools/abcd-school/billing/main').get()).data().accFrozen, []);
});
