// Access Control PDF 05 SA-02 (ACC125) with the REAL function code on the Firestore emulator: who may open the Feature catalogue, the
// draft check, and that it writes nothing. Synthetic records only.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-sa02'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => { if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); });
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) } } : undefined, data: data || {} });
const run = (uid, data) => fn.adminAccCatalogue.run(req(uid, data));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const docs = async () => { let n = 0; for (const c of await db.listCollections()) n += (await c.get()).size; return n; };
beforeEach(async () => {
  if (!host) return; await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  await db.doc('platformStaff/aud').set({ status: 'active', perms: { audit: true } });
  await db.doc('platformStaff/ops').set({ status: 'active', perms: { ops: true } });
  await db.doc('platformStaff/fin').set({ status: 'active', perms: { finance: true } });
  await db.doc('platformStaff/gone').set({ status: 'revoked', perms: { audit: true } });
  await db.doc('schools/school-a/members/own-a').set({ role: 'owner', active: true });
});

test('ACC125 the founder and staff with ops or audit may open it; finance staff, revoked staff, school owners and anonymous may not', { skip }, async () => {
  for (const uid of ['founder', 'aud', 'ops']) assert.equal(await code(run(uid)), 'ok', uid);
  assert.equal(await code(run('fin')), 'permission-denied'); assert.equal(await code(run('gone')), 'permission-denied');
  assert.equal(await code(run('own-a')), 'permission-denied'); assert.equal(await code(run('')), 'unauthenticated');
});
test('ACC121-ACC125 it returns the registry, the healthy baseline and the 30 decision checks, and writes nothing', { skip }, async () => {
  const before = await docs(); const c = await run('founder'); assert.equal(await docs(), before, 'nothing written');
  assert.equal(c.ok, true); assert.equal(c.entries.length, 171); assert.deepEqual(c.baseline, { ok: true, errors: [] }); assert.deepEqual(c.fixtures.failed, []); assert.equal(c.fixtures.total, 30);
  assert.deepEqual(c.counts.owner, { light: 29, starter: 36, elite: 82, growth: 113 }); assert.equal(c.contract.publishedRevision, 0); assert.equal(c.check, null);
  assert.ok(!JSON.stringify(c).includes('@'), 'no email addresses');
});
test('ACC123 a draft is checked and its impact shown; an invalid draft is refused with reasons; a huge draft is refused; still nothing written', { skip }, async () => {
  const before = await docs();
  const ok = await run('aud', { draft: { features: { 'school.owner.homework-owner': { minPlan: 'elite' } } } });
  assert.equal(ok.check.ok, true); assert.deepEqual(ok.check.impact.moved.map((m) => m.id), ['school.owner.homework-owner']); assert.equal(ok.check.impact.after.owner.starter, 35);
  const bad = await run('aud', { draft: { features: { 'school.portal.results': { minPlan: 'light' }, 'school.owner.backup': { roles: { owner: 'on', principal: 'view' } } } } });
  assert.equal(bad.check.ok, false); assert.deepEqual(bad.check.errors.map((e) => e.reason).sort(), ['light-family', 'unsupported-role']); assert.equal(bad.check.impact, null);
  assert.equal(await code(run('aud', { draft: { features: Object.fromEntries(Array.from({ length: 600 }, (_, i) => ['school.owner.x' + i, { minPlan: 'growth' }])) } })), 'invalid-argument');
  assert.equal(await docs(), before, 'checking never saves a draft');
  assert.equal((await run('founder')).counts.owner.starter, 36, 'the live counts did not move');
});
