// Access Control PDF 05, SA-M02 (ACC126-ACC135) with the REAL function code on the Firestore emulator: who may read, draft, publish and roll
// back; revision checks; recent sign-in; immutable history; effective dates; impact on real (synthetic) schools; templates; and that no school
// record is ever touched by any of it. Synthetic records only.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-sa03'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => { if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); });
const now = () => Math.floor(Date.now() / 1000);
const req = (uid, data, authAgo = 30) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: now() - authAgo } } : undefined, data: data || {} });
const run = (uid, data, authAgo) => fn.adminAccPolicy.run(req(uid, data, authAgo));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return 'ok'; } catch (e) { return String(e.message); } };
const schoolDocs = async () => { let n = 0; for (const s of (await db.collection('schools').get()).docs) for (const c of await s.ref.listCollections()) n += (await c.get()).size; return n; };
const HW = { 'school.owner.homework-owner': { minPlan: 'elite' } };
beforeEach(async () => {
  if (!host) return; await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  for (const [uid, perms] of [['ops', { ops: true }], ['aud', { audit: true }], ['fin', { finance: true }]]) await db.doc('platformStaff/' + uid).set({ status: 'active', perms });
  await db.doc('plans/custom-x').set({ name: 'Custom X', basedOn: 'starter' });
  for (const [id, bill] of [['s-starter', { plan: 'starter', status: 'active' }], ['s-elite', { plan: 'elite', status: 'active' }], ['s-trial', { plan: 'trial', status: 'trial' }], ['s-old', { plan: 'standard', status: 'active' }], ['s-custom', { plan: 'custom-x', status: 'active' }]]) {
    await db.doc('schools/' + id).set({ name: 'School ' + id }); await db.doc('schools/' + id + '/billing/main').set(bill); await db.doc('schools/' + id + '/members/own-' + id).set({ role: 'owner', active: true });
  }
  await db.doc('schools/s-starter/settings/principalPolicy').set({ levels: { 'homework-owner': false }, revision: 1 });
});

test('ACC129 who may do what: founder all; ops drafts; audit reads; finance staff, school owners and anonymous nothing', { skip }, async () => {
  for (const u of ['founder', 'ops', 'aud']) assert.equal(await code(run(u, { action: 'get' })), 'ok', u);
  for (const u of ['fin', 'own-s-starter']) assert.equal(await code(run(u, { action: 'get' })), 'permission-denied', u);
  assert.equal(await code(run('', { action: 'get' })), 'unauthenticated');
  assert.equal(await code(run('aud', { action: 'draft-save', features: HW, templates: {}, draftRevision: 0 })), 'permission-denied', 'audit cannot change the draft');
  assert.equal(await code(run('ops', { action: 'draft-save', features: HW, templates: {}, draftRevision: 0 })), 'ok', 'ops can');
  assert.equal(await code(run('ops', { action: 'publish', revision: 0, draftRevision: 1 })), 'permission-denied', 'only the founder publishes');
});
test('ACC128 a draft is checked; the impact reads the real schools: who gains, who loses, who is grandfathered; nothing is written to any school', { skip }, async () => {
  const before = await schoolDocs();
  const bad = await run('ops', { action: 'draft-save', features: { 'school.portal.results': { minPlan: 'light' } }, templates: {}, draftRevision: 0 }); assert.equal(bad.saved, false); assert.equal(bad.check.errors[0].reason, 'light-family');
  assert.equal(await code(run('ops', { action: 'draft-save', features: HW, templates: {}, draftRevision: 7 })), 'aborted', 'an old draft version is refused');
  const pv = await run('aud', { action: 'preview', features: HW, templates: {} });
  assert.equal(pv.check.ok, true); assert.equal(pv.counts.after.owner.starter, 35);
  const row = (id) => pv.impact.schools.find((s) => s.id === id);
  assert.deepEqual(row('s-starter').loses, ['school.owner.homework-owner']); assert.deepEqual(row('s-custom').loses, ['school.owner.homework-owner'], 'a custom plan follows its base plan');
  assert.deepEqual(row('s-elite').loses, []); assert.deepEqual(row('s-trial').loses, [], 'no plan lock on a trial'); assert.deepEqual(row('s-old').loses, [], 'no plan lock on the older plan');
  assert.deepEqual(pv.impact.grandfathered.map((g) => g.id).sort(), ['s-custom', 's-old', 's-trial']);
  assert.deepEqual(row('s-starter').grants, ['principal: Homework (all classes)'], 'the owner\'s own saved switch is listed and stays as it is');
  assert.equal(pv.impact.complete, true); assert.equal(await schoolDocs(), before, 'nothing written to any school');
});
test('ACC129 publishing: recent sign-in, revision checks, one immutable record, an audit entry, and "nothing to publish" when unchanged', { skip }, async () => {
  await run('ops', { action: 'draft-save', features: HW, templates: { teacher: { 'teacher-live': false } }, draftRevision: 0 });
  assert.match(await msg(run('founder', { action: 'publish', revision: 0, draftRevision: 1 }, 3600)), /RECENT_LOGIN_REQUIRED/, 'a sign-in from an hour ago is not enough');
  assert.equal(await code(run('founder', { action: 'publish', revision: 3, draftRevision: 1 })), 'aborted');
  assert.equal(await code(run('founder', { action: 'publish', revision: 0, draftRevision: 0 })), 'aborted', 'the draft changed since you looked');
  const p = await run('founder', { action: 'publish', revision: 0, draftRevision: 1 }); assert.equal(p.published, 1); assert.equal(p.latestRevision, 1); assert.equal(p.inForce.revision, 1);
  const r1 = (await db.doc('platformAccPolicyHistory/r000001').get()).data(); assert.deepEqual(r1.features, HW); assert.equal(r1.enforcement, 'recorded-only'); assert.equal(r1.transition, 'renewal'); assert.equal(r1.reason, '', 'no reason needed from the founder');
  assert.ok((await db.collection('platformAudit').where('action', '==', 'acc-policy-publish').get()).size === 1);
  assert.equal(await code(run('founder', { action: 'publish', revision: 1, draftRevision: p.draft.draftRevision })), 'failed-precondition', 'nothing to publish');
  const k = await fn.accPolicyContract.run(req('own-s-starter')); assert.equal(k.revision, 1); assert.equal(k.features['school.owner.homework-owner'].minPlan, 'elite');
  assert.equal(await code(fn.accPolicyContract.run(req(''))), 'unauthenticated');
  assert.equal((await db.doc('schools/s-starter/billing/main').get()).data().plan, 'starter', 'no school billing changed');
});
test('ACC129/ACC130 a future start date keeps the old version in force; going back is a new version, never an edit', { skip }, async () => {
  await run('ops', { action: 'draft-save', features: HW, templates: {}, draftRevision: 0 });
  await run('founder', { action: 'publish', revision: 0, draftRevision: 1 });
  const g = await run('founder', { action: 'get' });
  await run('ops', { action: 'draft-save', features: { ...HW, 'school.owner.calendar': { minPlan: 'growth' } }, templates: {}, draftRevision: g.draft.draftRevision });
  const g2 = await run('founder', { action: 'get' }); const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const p2 = await run('founder', { action: 'publish', revision: 1, draftRevision: g2.draft.draftRevision, effectiveDate: tomorrow, transition: 'immediate' });
  assert.equal(p2.latestRevision, 2); assert.equal(p2.inForce.revision, 1, 'revision 2 starts later; 1 is still in force');
  assert.equal((await fn.accPolicyContract.run(req('own-s-elite'))).features['school.owner.calendar'].minPlan, 'elite');
  const rb = await run('founder', { action: 'rollback', revision: 2, toRevision: 0 }); assert.equal(rb.published, 3); assert.equal((await db.doc('platformAccPolicyHistory/r000003').get()).data().rollbackOf, 0);
  assert.deepEqual((await db.doc('platformAccPolicyHistory/r000003').get()).data().features, {}, 'back to the registry as audited');
  assert.deepEqual((await db.doc('platformAccPolicyHistory/r000001').get()).data().features, HW, 'the old record is unchanged');
  assert.equal(await code(run('founder', { action: 'rollback', revision: 3, toRevision: 9 })), 'invalid-argument');
  assert.equal(await code(run('founder', { action: 'publish', revision: 3, draftRevision: 0, effectiveDate: '2020-01-01' })), 'invalid-argument');
});
test('ACC132 role templates: only switches each role has; the defaults for new schools; existing schools keep what they saved', { skip }, async () => {
  const bad = await run('ops', { action: 'draft-save', features: {}, templates: { teacher: { nope: false }, principal: { backup: 'view' }, accountant: { 'fin-view': 'view' } }, draftRevision: 0 });
  assert.equal(bad.saved, false); assert.deepEqual(bad.check.errors.map((e) => e.feature).sort(), ['accountant:fin-view', 'principal:backup', 'teacher:nope']);
  const ok = await run('ops', { action: 'draft-save', features: {}, templates: { teacher: { 'teacher-live': false }, parent: { 'portal-fees': false } }, draftRevision: 0 }); assert.equal(ok.saved, true);
  await run('founder', { action: 'publish', revision: 0, draftRevision: 1 });
  const g = await run('aud', { action: 'get' }); assert.equal(g.defaults.teacher['teacher-live'], false); assert.equal(g.defaults.parent['portal-fees'], false); assert.equal(g.defaults.teacher['teacher-homework'], true);
  assert.equal((await db.doc('schools/s-starter/settings/principalPolicy').get()).data().levels['homework-owner'], false, 'an existing school keeps its own setting');
  assert.equal((await db.doc('schools/s-elite/settings/familyPolicy').get()).exists, false, 'and nothing was written into schools that never saved');
});
