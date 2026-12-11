// Phase 08 Gate 08 on the REAL Firestore emulator. Synthetic data only; refuses any project that is not demo-*.
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test --test-concurrency=1 tests/fourplan-phase08.emulator.test.mjs"
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const fsHost = process.env.FIRESTORE_EMULATOR_HOST;
const skip = fsHost ? false : 'the Firestore emulator is not running';
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!skip && !project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const fsBase = `http://${fsHost}/v1/projects/${project}/databases/(default)/documents`;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, exp: now + 3600, firebase: { sign_in_provider: 'password' } }) + '.'; };
let admin = null; let db = null; let ent = null;
if (!skip) {
  const fr = createRequire(new URL('../functions/package.json', import.meta.url));
  const app = fr('firebase-admin/app'); const fst = fr('firebase-admin/firestore');
  admin = app.initializeApp({ projectId: project }, 'phase08'); db = fst.getFirestore(admin); ent = fr('./entitlement.js');
}
const toFs = (v) => typeof v === 'string' ? { stringValue: v } : typeof v === 'boolean' ? { booleanValue: v } : typeof v === 'number' ? { integerValue: String(v) } : Array.isArray(v) ? { arrayValue: { values: v.map(toFs) } } : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toFs(x)])) } };
const client = async (who, method, path, body) => { const r = await fetch(fsBase + '/' + path, { method, headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: 'Bearer ' + tokenFor(who) } : {}) }, body: body ? JSON.stringify({ fields: toFs(body).mapValue.fields }) : undefined }); await r.arrayBuffer(); return r.status; };
const HttpsError = class extends Error { constructor(c, m) { super(m); this.code = c; } };

beforeEach(async () => {
  if (skip) return;
  assert.equal((await fetch(`http://${fsHost}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  await db.doc('schools/school-a/members/own-a').set({ uid: 'own-a', role: 'owner', active: true });
  await db.doc('schools/school-a/members/teach-a').set({ uid: 'teach-a', role: 'teacher', active: true });
  await db.doc('schools/school-b/members/own-b').set({ uid: 'own-b', role: 'owner', active: true });
  await db.doc('schools/school-a/billing/main').set({ status: 'active', plan: 'growth' });
  await db.doc('schools/school-b/billing/main').set({ status: 'active', plan: 'growth' });
  await db.doc('schools/school-a/entitlements/main').set({ off: [], beta: [], roles: {} });
});

test('real db, cross-school: owner of B cannot act on school A; owner of A can', { skip }, async () => {
  const g = ent.makeGuard({ db, ttlMs: 0 });
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-a', uid: 'own-b', action: 'write' })).code, 'not-a-member');
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-b', uid: 'own-a', action: 'read' })).code, 'not-a-member');
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-a', uid: 'own-a', action: 'write' })).allow, true);
});
test('real db, stale session: removed member and cancelled school are seen at once with invalidate, and within the TTL window', { skip }, async () => {
  const g = ent.makeGuard({ db, ttlMs: 1500 });
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-a', uid: 'teach-a', action: 'read' })).allow, true);
  await db.doc('schools/school-a/members/teach-a').update({ active: false });
  g.invalidate('school-a');
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-a', uid: 'teach-a', action: 'read' })).allow, false);
  await db.doc('schools/school-a/billing/main').update({ status: 'cancelled' });
  await new Promise((r) => setTimeout(r, 1700));
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-a', uid: 'own-a', action: 'write' })).allow, false, 'after TTL');
  assert.equal((await g.check({ kind: 'school', tenantId: 'school-a', uid: 'own-a', action: 'export' })).allow, true, 'export still open');
});
test('real transactions, quota race: 40 parallel requests for the last 5 slots give out exactly 5', { skip }, async () => {
  const ref = db.doc('schools/school-a/usage/main'); await ref.set({ students: 95 });
  const out = await Promise.allSettled(Array.from({ length: 40 }, () => db.runTransaction((tx) => ent.reserve(tx, ref, 'students', 1, 100))));
  assert.equal(out.filter((o) => o.status === 'fulfilled').length, 5);
  assert.equal((await ref.get()).data().students, 100);
  assert.ok(out.filter((o) => o.status === 'rejected').every((o) => o.reason.code === 'quota'));
});
test('rules: a school member reads their own entitlements, another school and strangers cannot; nobody in a browser can write them', { skip }, async () => {
  assert.equal(await client('own-a', 'GET', 'schools/school-a/entitlements/main'), 200);
  assert.equal(await client('teach-a', 'GET', 'schools/school-a/entitlements/main'), 200);
  assert.equal(await client('own-b', 'GET', 'schools/school-a/entitlements/main'), 403, 'cross-school read');
  assert.equal(await client(null, 'GET', 'schools/school-a/entitlements/main'), 403, 'signed out');
  for (const who of ['own-a', 'teach-a', 'own-b']) assert.equal(await client(who, 'PATCH', 'schools/school-a/entitlements/main', { off: [], beta: [], roles: {}, at: 'x' }), 403, who + ' write');
});
test('rules: role escalation - a member cannot make themselves owner or change billing, and cannot read or write another school', { skip }, async () => {
  assert.equal(await client('teach-a', 'PATCH', 'schools/school-a/members/teach-a', { uid: 'teach-a', role: 'owner', active: true }), 403);
  assert.equal(await client('own-a', 'PATCH', 'schools/school-a/billing/main', { status: 'active', plan: 'growth' }), 403);
  assert.equal(await client('own-b', 'PATCH', 'schools/school-a/members/own-b', { uid: 'own-b', role: 'owner', active: true }), 403);
  assert.equal(await client('own-b', 'GET', 'schools/school-a/members/own-a'), 403);
});
test('rules: server-only collections cannot be read or written from a browser', { skip }, async () => {
  for (const p of ['platformEntitlementStats/2026-12-11', 'platformConfig/entitlementMode', 'platformAudit/x', 'platformGstHistory/x']) {
    assert.equal(await client('own-a', 'GET', p), 403, p + ' read'); assert.equal(await client('own-a', 'PATCH', p, { mode: 'off' }), 403, p + ' write');
  }
});
