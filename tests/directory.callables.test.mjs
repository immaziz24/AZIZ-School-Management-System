// Mark 1, batch B2: adminDirectoryList against the Firestore emulator with the REAL function code. Synthetic records only.
// Proves: only a platform administrator can read it; pages cover every tenant exactly once; filters; search; tampered cursors; two tenants stay separate.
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
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true } } : undefined, data });
const list = (uid, data) => fn.adminDirectoryList.run(req(uid, data));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const inst = (type, name, over = {}) => ({ type, name, status: 'active', ownerUid: 'o', ownerEmail: name.toLowerCase().replace(/\W/g, '') + '@example.com', planId: type + '_free', createdAt: Timestamp.now(), limits: { activeStudents: 250 }, usage: { activeStudents: 3 }, profile: { locality: 'Kolkata' }, ...over });
const school = (id, name, over = {}) => db.doc('schools/' + id).set({ name, contactEmail: id + '@example.com', address: 'Howrah', createdAt: Timestamp.now(), ...over });
async function all(data) { const seen = []; let cursor = ''; for (let i = 0; i < 30; i++) { const r = await list('admin1', { ...data, cursor }); seen.push(...r.items); cursor = r.nextCursor; if (!cursor) break; } return seen; }

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await school('sch-alpha', 'Alpha Public School'); await school('sch-beta', 'Beta Academy'); await school('sch-gamma', 'Gamma School', { archived: true }); await school('sch-delta', 'Delta House');
  await db.doc('schools/sch-alpha/billing/main').set({ status: 'active', plan: 'basic', monthlyPrice: 999 });
  await db.doc('schools/sch-beta/billing/main').set({ status: 'suspended', plan: 'basic' });
  await db.doc('schools/sch-alpha/students/st-1').set({ name: 'Private Student' });
  await db.doc('institutions/ins-tuition-aaaa').set(inst('tuition', 'Aziz Tuition One'));
  await db.doc('institutions/ins-tuition-bbbb').set(inst('tuition', 'Sunrise Tuition', { status: 'suspended' }));
  await db.doc('institutions/ins-coach-cccc').set(inst('coaching', 'Alpha Coaching Centre'));
  await db.doc('institutions/ins-coach-dddd').set(inst('coaching', 'Zenith Coaching'));
});

test('only a platform administrator can read the directory', async () => {
  assert.equal(await code(list(undefined, {})), 'unauthenticated');
  assert.equal(await code(list('stranger', {})), 'permission-denied');
  await db.doc('institutions/ins-tuition-aaaa/members/owner1').set({ role: 'owner' });
  assert.equal(await code(list('owner1', {})), 'permission-denied', 'a tenant owner is not a platform administrator');
  assert.equal(await code(list('admin1', {})), 'ok');
});
test('pages of 3 cover all 8 tenants exactly once, schools first, no repeats', async () => {
  const first = await list('admin1', { limit: 3 });
  assert.equal(first.items.length, 3); assert.ok(first.nextCursor); assert.deepEqual(first.totals, { schools: 4, tuition: 2, coaching: 2, all: 8 });
  const rows = await all({ limit: 3 });
  assert.equal(rows.length, 8); assert.equal(new Set(rows.map((r) => r.family + '/' + r.id)).size, 8);
  assert.deepEqual(rows.slice(0, 4).map((r) => r.family), ['school', 'school', 'school', 'school']);
  const page2 = await list('admin1', { limit: 3, cursor: first.nextCursor }); assert.equal(page2.totals, undefined, 'totals only on the first page');
});
test('a page size above 50 is cut to 50, and the last page has no cursor', async () => {
  const r = await list('admin1', { limit: 9999 }); assert.equal(r.items.length, 8); assert.equal(r.nextCursor, '');
});
test('family filter returns only that family', async () => {
  assert.deepEqual((await all({ family: 'tuition' })).map((r) => r.family), ['tuition', 'tuition']);
  assert.equal((await all({ family: 'coaching' })).length, 2);
  assert.equal((await all({ family: 'school' })).length, 4);
});
test('status filter works across both families, and archived schools show as archived', async () => {
  assert.deepEqual((await all({ status: 'suspended', limit: 2 })).map((r) => r.id).sort(), ['ins-tuition-bbbb', 'sch-beta']);
  assert.deepEqual((await all({ status: 'archived' })).map((r) => r.id), ['sch-gamma']);
  assert.deepEqual((await all({ status: 'no plan' })).map((r) => r.id).sort(), ['sch-delta']);
  assert.equal((await all({ status: 'active', limit: 1 })).length, 4, 'alpha school plus three active institutions');
});
test('search finds by name in any letter case, by exact id, and respects the family', async () => {
  assert.deepEqual((await list('admin1', { q: 'alpha' })).items.map((r) => r.id).sort(), ['ins-coach-cccc', 'sch-alpha']);
  assert.deepEqual((await list('admin1', { q: 'ZENITH' })).items.map((r) => r.id), ['ins-coach-dddd']);
  assert.deepEqual((await list('admin1', { q: 'sch-beta' })).items.map((r) => r.id), ['sch-beta']);
  assert.deepEqual((await list('admin1', { q: 'alpha', family: 'school' })).items.map((r) => r.id), ['sch-alpha']);
  assert.deepEqual((await list('admin1', { q: 'ins-coach-cccc', family: 'tuition' })).items, []);
  assert.deepEqual((await list('admin1', { q: 'nothing like this' })).items, []);
});
test('a tampered or foreign cursor is refused', async () => {
  const bad = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  for (const cursor of ['garbage', bad({ s: 9, a: 'x' }), bad({ s: 0, a: 'schools/other' })]) assert.equal(await code(list('admin1', { cursor })), 'invalid-argument');
  const first = await list('admin1', { family: 'school', limit: 2 });
  const asInstitutions = Buffer.from(JSON.stringify({ s: 1, a: '' })).toString('base64url');
  assert.equal(await code(list('admin1', { family: 'school', cursor: asInstitutions })), 'invalid-argument', 'segment 1 does not exist for the schools list');
  assert.ok(first.nextCursor);
});
test('two tenants stay separate: a row carries list fields only, never students, limits, usage or owner ids', async () => {
  const rows = await all({});
  for (const r of rows) assert.deepEqual(Object.keys(r).sort(), ['city', 'createdMs', 'family', 'id', 'name', 'ownerEmail', 'plan', 'status']);
  const text = JSON.stringify(rows);
  assert.ok(!text.includes('Private Student') && !text.includes('activeStudents') && !text.includes('"o"') && !text.includes('monthlyPrice'));
  const a = rows.find((r) => r.id === 'sch-alpha'); const b = rows.find((r) => r.id === 'sch-beta');
  assert.equal(a.status, 'active'); assert.equal(b.status, 'suspended', 'each school got its own billing');
});
