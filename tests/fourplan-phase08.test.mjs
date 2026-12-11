import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ent = require('../functions/entitlement.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const mem = { tenantId: 'A', uid: 'u1', active: true, role: 'owner' };
const base = { tenantId: 'A', uid: 'u1', member: mem, billing: { status: 'active', plan: 'growth' }, action: 'write' };

test('not signed in is refused', () => assert.equal(ent.decide({ ...base, uid: '' }).code, 'unauthenticated'));
test('cross-school id: membership of school A cannot act on school B', () => {
  assert.equal(ent.decide({ ...base, tenantId: 'B' }).code, 'not-a-member');
  assert.equal(ent.decide({ ...base, member: { ...mem, uid: 'other' } }).code, 'not-a-member');
  assert.equal(ent.decide({ ...base, member: null }).code, 'not-a-member');
  assert.equal(ent.decide({ ...base, member: { ...mem, active: false } }).code, 'not-a-member');
});
test('role escalation: a role marked "-" or view-only cannot write', () => {
  const reg = require('../functions/plan-registry.js').registry.features;
  const dash = reg.find((f) => Object.values(f.roles).includes('-')); const role = Object.keys(dash.roles).find((r) => dash.roles[r] === '-');
  assert.equal(ent.decide({ ...base, member: { ...mem, role }, featureId: dash.id }).code, 'role-not-allowed');
  const view = reg.find((f) => Object.values(f.roles).includes('V')); const vr = Object.keys(view.roles).find((r) => view.roles[r] === 'V');
  assert.equal(ent.decide({ ...base, member: { ...mem, role: vr }, featureId: view.id }).code, 'role-view-only');
  assert.equal(ent.decide({ ...base, member: { ...mem, role: vr }, featureId: view.id, action: 'read' }).allow, true);
});
test('subscription state: suspended/cancelled schools are read-only; export and security stay available', () => {
  for (const status of ['read_only', 'cancelled', 'expired']) {
    const b = { status, plan: 'growth' };
    assert.equal(ent.decide({ ...base, billing: b, action: 'write' }).allow, false);
    assert.equal(ent.decide({ ...base, billing: b, action: 'export' }).allow, true);
    assert.equal(ent.decide({ ...base, billing: b, action: 'security' }).allow, true);
  }
  assert.equal(ent.decide({ ...base, billing: { status: 'active', plan: 'growth' } }).allow, true);
});
test('plan: a feature above the plan is refused with upgrade guidance, a grant lets it through', () => {
  const reg = require('../functions/plan-registry.js').registry.features;
  const top = reg.find((f) => f.tier === 'growth' && f.kind !== 'mandatory' && !Object.values(f.roles).every((v) => v === '-'));
  const r = ent.decide({ ...base, billing: { status: 'active', plan: 'light' }, featureId: top.id, action: 'read' });
  assert.equal(r.allow, false); assert.equal(r.code, 'not-in-plan'); assert.equal(r.upgrade, true);
  assert.equal(ent.decide({ ...base, billing: { status: 'active', plan: 'light' }, featureId: top.id, action: 'read', entitlements: { grants: [top.id] } }).allow, true);
  assert.equal(ent.decide({ ...base, featureId: top.id, entitlements: { off: [String(top.id)] } }).code, 'feature-off');
});
test('quota check message', () => assert.equal(ent.decide({ ...base, usage: { used: 100, limit: 100, delta: 1 } }).code, 'quota'));

// Atomic quota reservation: 20 parallel requests for the last 5 slots. In-memory transaction runs one at a time (like Firestore retries).
test('quota race: only the free slots are given out', async () => {
  const store = { used: 95 }; const ref = {};
  let lock = Promise.resolve();
  const runTx = (fn) => { const p = lock.then(async () => fn({ get: async () => ({ exists: true, data: () => ({ students: store.used }) }), set: (_, v) => { store.used = v.students; } })); lock = p.catch(() => {}); return p; };
  const out = await Promise.allSettled(Array.from({ length: 20 }, () => runTx((tx) => ent.reserve(tx, ref, 'students', 1, 100))));
  assert.equal(out.filter((o) => o.status === 'fulfilled').length, 5);
  assert.equal(store.used, 100);
  assert.ok(out.filter((o) => o.status === 'rejected').every((o) => o.reason.code === 'quota'));
});

function fakeDb(docs) { return { reads: 0, doc(p) { const self = this; return { get: async () => { self.reads++; const d = docs[p]; return { exists: !!d, data: () => d }; } }; } }; }
test('stale session: a removed member or changed plan is seen after the short cache, or at once after invalidate', async () => {
  let t = 1000; const docs = { 'schools/A/members/u1': { uid: 'u1', active: true, role: 'owner' }, 'schools/A/billing/main': { status: 'active', plan: 'growth' }, 'schools/A/entitlements/main': { off: [] } };
  const db = fakeDb(docs); const g = ent.makeGuard({ db, now: () => t, ttlMs: 30000 });
  assert.equal((await g.check({ kind: 'school', tenantId: 'A', uid: 'u1', action: 'write' })).allow, true);
  docs['schools/A/members/u1'] = { uid: 'u1', active: false, role: 'owner' };
  assert.equal((await g.check({ kind: 'school', tenantId: 'A', uid: 'u1', action: 'write' })).allow, true, 'inside the TTL');
  g.invalidate('A');
  assert.equal((await g.check({ kind: 'school', tenantId: 'A', uid: 'u1', action: 'write' })).allow, false, 'after invalidate');
  docs['schools/A/members/u1'] = { uid: 'u1', active: true, role: 'owner' }; docs['schools/A/billing/main'] = { status: 'cancelled', plan: 'growth' };
  t += 31000;
  assert.equal((await g.check({ kind: 'school', tenantId: 'A', uid: 'u1', action: 'write' })).allow, false, 'after TTL');
  assert.equal((await g.check({ kind: 'school', tenantId: 'A', uid: 'u1', action: 'write', fresh: true })).code, 'state-cancelled');
});
test('fresh:true re-reads even inside the TTL', async () => {
  const docs = { 'schools/A/members/u1': { uid: 'u1', active: true, role: 'owner' }, 'schools/A/billing/main': { status: 'active', plan: 'growth' } };
  const db = fakeDb(docs); const g = ent.makeGuard({ db }); await g.check({ kind: 'school', tenantId: 'A', uid: 'u1' }); const n = db.reads; await g.check({ kind: 'school', tenantId: 'A', uid: 'u1' }); assert.equal(db.reads, n);
  await g.check({ kind: 'school', tenantId: 'A', uid: 'u1', fresh: true }); assert.ok(db.reads > n);
});
test('modes: off never checks, shadow records but allows, enforce blocks', async () => {
  const docs = { 'schools/A/billing/main': { status: 'cancelled', plan: 'growth' } }; const seen = [];
  const mk = (m) => ent.makeGuard({ db: fakeDb(docs), mode: async () => m, count: async (e) => seen.push(e) });
  const args = { kind: 'school', tenantId: 'A', uid: 'u1', action: 'write' };
  assert.equal((await mk('off').guard(args, HttpsError)).allow, true); assert.equal(seen.length, 0);
  const s = await mk('shadow').guard(args, HttpsError); assert.equal(s.allow, true); assert.equal(s.wouldDeny, true); assert.equal(seen.length, 1);
  await assert.rejects(() => mk('enforce').guard(args, HttpsError), (e) => e.code === 'permission-denied');
});
test('a broken lookup never blocks a school (fail open) and is not counted as a bypass', async () => {
  const db = { doc: () => ({ get: async () => { throw new Error('down'); } }) };
  const r = await ent.makeGuard({ db, mode: async () => 'enforce' }).guard({ kind: 'school', tenantId: 'A', uid: 'u', action: 'write' }, HttpsError);
  assert.equal(r.allow, true); assert.equal(r.error, true);
});
test('institution members: inactive membership refused, suspended institution is read-only', async () => {
  const docs = { 'memberships/u1_I1': { uid: 'u1', status: 'active', role: 'owner' }, 'institutions/I1': { status: 'suspended' } };
  const g = ent.makeGuard({ db: fakeDb(docs) });
  assert.equal((await g.check({ kind: 'institution', tenantId: 'I1', uid: 'u1', action: 'write' })).allow, false);
  assert.equal((await g.check({ kind: 'institution', tenantId: 'I1', uid: 'u1', action: 'export' })).allow, true);
  assert.equal((await g.check({ kind: 'institution', tenantId: 'I1', uid: 'u2', action: 'read' })).code, 'not-a-member');
});
