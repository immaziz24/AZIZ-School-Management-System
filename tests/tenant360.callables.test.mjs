// Mark 1, batch B5 (SA-154 to SA-160): Institution 360 against the Firestore emulator with the REAL function code. Synthetic records only.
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
const inst = (type, name, over = {}) => ({ type, name, status: 'active', ownerUid: 'o-' + name.length, ownerEmail: 'x@example.com', planId: type + '_free', createdAt: Timestamp.now(), limits: { activeStudents: 100 }, usage: { activeStudents: 10 }, profile: {}, ...over });
const REASON = 'Checked and agreed with the owner';

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  await db.doc('schools/sch-alpha').set({ name: 'Alpha School', contactEmail: 'owner@example.com', phone: '9830012345', createdAt: Timestamp.now() });
  await db.doc('schools/sch-alpha/billing/main').set({ status: 'active', plan: 'basic', studentLimit: 100 }); await db.doc('schools/sch-alpha/usage/main').set({ students: 40, staff: 5 });
  await db.doc('schools/sch-alpha/invoices/i1').set({ amount: 500, status: 'overdue' }); await db.doc('schools/sch-alpha/invoices/i2').set({ amount: 300, status: 'due' }); await db.doc('schools/sch-alpha/invoices/i3').set({ amount: 900, status: 'paid' });
  await db.doc('schools/sch-beta').set({ name: 'Alpha School', contactEmail: 'beta@example.com', phone: '+91 98300 12345' });
  await db.doc('institutions/ins-t1').set(inst('tuition', 'Tuition One', { ownerEmail: 'owner@example.com', ownerUid: 'uid-shared' }));
  await db.doc('institutions/ins-c1').set(inst('coaching', 'Coaching One', { ownerUid: 'uid-shared', status: 'suspended' }));
});

test('every Institution 360 function is for platform administrators only', async () => {
  const one = { family: 'school', id: 'sch-alpha' };
  const calls = [['adminTenantProfile', one], ['adminTenantTagsSet', { ...one, tags: ['vip'] }], ['adminTenantNoteAdd', { ...one, text: 'A note here' }], ['adminTenantCompare', { items: [one, { family: 'tuition', id: 'ins-t1' }] }], ['adminDuplicateScan', {}], ['adminBulkStatus', { items: [one], status: 'suspended', reason: REASON, dryRun: true }]];
  for (const [name, data] of calls) { assert.equal(await code(run(name, undefined, data)), 'unauthenticated', name); assert.equal(await code(run(name, 'stranger', data)), 'permission-denied', name); assert.equal(await code(admin(name, data)), 'ok', name); }
});
test('SA-154 tags: saved per account, filter the directory, never mix families, audited', async () => {
  await admin('adminTenantTagsSet', { family: 'school', id: 'sch-alpha', tags: ['VIP', 'follow up'] });
  await admin('adminTenantTagsSet', { family: 'tuition', id: 'ins-t1', tags: ['vip'] });
  assert.equal(await code(admin('adminTenantTagsSet', { family: 'coaching', id: 'ins-t1', tags: ['vip'] })), 'not-found');
  const all = await admin('adminDirectoryList', { tag: 'vip' }); assert.deepEqual(all.items.map((r) => r.id).sort(), ['ins-t1', 'sch-alpha']);
  assert.deepEqual((await admin('adminDirectoryList', { tag: 'vip', family: 'tuition' })).items.map((r) => r.id), ['ins-t1']);
  assert.deepEqual((await admin('adminDirectoryList', { tag: 'follow-up' })).items.map((r) => r.id), ['sch-alpha']);
  assert.deepEqual((await admin('adminDirectoryList', { tag: 'nothing' })).items, []);
  assert.equal((await admin('adminDirectoryList', { tag: 'vip', status: 'suspended' })).items.length, 0);
  assert.ok((await db.collection('platformAudit').get()).docs.some((d) => d.data().action === 'tenant-tags'));
  await admin('adminTenantTagsSet', { family: 'school', id: 'sch-alpha', tags: [] }); assert.deepEqual((await admin('adminDirectoryList', { tag: 'vip' })).items.map((r) => r.id), ['ins-t1']);
});
test('SA-155 notes: stored, newest first, with who wrote them', async () => {
  await admin('adminTenantNoteAdd', { family: 'school', id: 'sch-alpha', text: 'First call done.' }); await new Promise((r) => setTimeout(r, 15)); await admin('adminTenantNoteAdd', { family: 'school', id: 'sch-alpha', text: 'Second call done.' });
  const p = await admin('adminTenantProfile', { family: 'school', id: 'sch-alpha' }); assert.deepEqual(p.notes.map((n) => n.text), ['Second call done.', 'First call done.']); assert.equal(p.notes[0].by, 'admin1@example.com');
  assert.equal(await code(admin('adminTenantNoteAdd', { family: 'school', id: 'sch-alpha', text: 'x' })), 'invalid-argument');
  assert.equal(await code(admin('adminTenantNoteAdd', { family: 'school', id: 'sch-zzz', text: 'Hello there' })), 'not-found');
  const other = await admin('adminTenantProfile', { family: 'school', id: 'sch-beta' }); assert.deepEqual(other.notes, [], 'notes belong to one account only');
});
test('SA-156 and SA-157: profile and comparison carry numbers, health and tags', async () => {
  await admin('adminTenantTagsSet', { family: 'school', id: 'sch-alpha', tags: ['vip'] });
  const p = await admin('adminTenantProfile', { family: 'school', id: 'sch-alpha' });
  assert.equal(p.outstanding, 800); assert.equal(p.overdueCount, 1); assert.equal(p.students, 40); assert.equal(p.health.score, 85); assert.equal(p.health.band, 'Healthy'); assert.deepEqual(p.tags, ['vip']);
  const c = await admin('adminTenantCompare', { items: [{ family: 'school', id: 'sch-alpha' }, { family: 'tuition', id: 'ins-t1' }, { family: 'coaching', id: 'ins-c1' }] });
  assert.deepEqual(c.items.map((x) => x.health.score), [85, 85, 35]); assert.deepEqual(c.items.map((x) => x.health.band), ['Healthy', 'Healthy', 'At risk']);
  assert.equal(await code(admin('adminTenantCompare', { items: [{ family: 'school', id: 'sch-alpha' }] })), 'invalid-argument');
  assert.ok(!JSON.stringify(c).includes('uid-shared'), 'owner sign-in ids are not returned');
});
test('SA-158 duplicates: same name, same owner email and same phone found across families, phone shown only by its last four digits', async () => {
  const r = await admin('adminDuplicateScan', {}); const kinds = r.groups.map((g) => g.kind).sort();
  assert.deepEqual(kinds, ['name', 'owner-email', 'phone']);
  const byKind = (k) => r.groups.find((g) => g.kind === k);
  assert.deepEqual(byKind('name').members.map((m) => m.id).sort(), ['sch-alpha', 'sch-beta']); assert.deepEqual(byKind('owner-email').members.map((m) => m.id).sort(), ['ins-t1', 'sch-alpha']);
  assert.equal(byKind('phone').key, '...2345'); assert.ok(!JSON.stringify(r).includes('98300'));
});
test('SA-159 relationships: accounts sharing an owner email or sign-in appear on the profile, across families', async () => {
  const p = await admin('adminTenantProfile', { family: 'school', id: 'sch-alpha' }); assert.deepEqual(p.related.map((x) => x.id), ['ins-t1']); assert.deepEqual(p.related[0].why, ['same owner email']);
  const t = await admin('adminTenantProfile', { family: 'tuition', id: 'ins-t1' }); const ids = t.related.map((x) => x.id).sort(); assert.deepEqual(ids, ['ins-c1', 'sch-alpha']);
  assert.ok(t.related.find((x) => x.id === 'ins-c1').why.includes('same owner sign-in'));
});
test('SA-160 bulk: preview changes nothing, wrong phrase refused, confirmed run changes schools and institutions, reports each, audits each', async () => {
  const items = [{ family: 'school', id: 'sch-alpha' }, { family: 'tuition', id: 'ins-t1' }, { family: 'coaching', id: 'ins-c1' }];
  const prev = await admin('adminBulkStatus', { items, status: 'suspended', reason: REASON, dryRun: true }); assert.equal(prev.phrase, 'SUSPEND 3'); assert.deepEqual(prev.items.map((i) => i.willChange), [true, true, false]);
  assert.equal((await db.doc('schools/sch-alpha/billing/main').get()).data().status, 'active');
  assert.equal(await code(admin('adminBulkStatus', { items, status: 'suspended', reason: REASON, confirm: 'SUSPEND 2' })), 'failed-precondition');
  assert.equal(await code(admin('adminBulkStatus', { items, status: 'suspended', reason: REASON })), 'failed-precondition');
  const r = await admin('adminBulkStatus', { items, status: 'suspended', reason: REASON, confirm: 'SUSPEND 3' });
  assert.deepEqual(r.results.map((x) => x.result), ['changed', 'changed', 'unchanged']);
  assert.equal((await db.doc('schools/sch-alpha/billing/main').get()).data().status, 'suspended'); assert.equal((await db.doc('institutions/ins-t1').get()).data().status, 'suspended');
  assert.equal((await db.doc('schools/sch-beta').get()).data().name, 'Alpha School', 'accounts not chosen are untouched');
  const actions = (await db.collection('platformAudit').get()).docs.map((d) => d.data().action).sort();
  assert.deepEqual(actions, ['bulk-status', 'institution-suspended', 'suspend-school']);
  const back = await admin('adminBulkStatus', { items, status: 'active', reason: REASON, confirm: 'ACTIVATE 3' }); assert.deepEqual(back.results.map((x) => x.result), ['changed', 'changed', 'changed']);
  assert.equal((await db.doc('institutions/ins-c1').get()).data().status, 'active');
});
test('SA-160 bulk asks for a recent second factor when the switch is on, and does nothing without it', async () => {
  await db.doc('platformConfig/security').set({ requireMfa: true });
  const items = [{ family: 'school', id: 'sch-alpha' }];
  const stale = { auth_time: Math.floor(Date.now() / 1000), firebase: {} };
  assert.equal(await code(admin('adminBulkStatus', { items, status: 'suspended', reason: REASON, confirm: 'SUSPEND 1' }, stale)), 'failed-precondition');
  assert.equal((await db.doc('schools/sch-alpha/billing/main').get()).data().status, 'active');
  const good = { auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_second_factor: 'totp' } };
  assert.equal(await code(admin('adminBulkStatus', { items, status: 'suspended', reason: REASON, confirm: 'SUSPEND 1' }, good)), 'ok');
});
