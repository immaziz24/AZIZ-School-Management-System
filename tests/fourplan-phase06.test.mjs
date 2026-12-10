// Phase 06 / Gate 06: subscriptions and customer protection. Pure tests, no emulator needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/subscription.js');
const reg = require('../functions/plan-registry.js');
const D = 86400000; const NOW = Date.UTC(2026, 11, 10);
const sub = (o = {}) => ({ tenantId: 'A', plan: 'elite', planVersion: 'v1', state: 'active', createdMs: NOW - 400 * D, renewsOnMs: NOW + 20 * D, ...o });

test('lifecycle: allowed transitions only, with audit, actor required, nothing erased', () => {
  const ok = S.transition(sub(), 'past_due', { actor: 'system', now: NOW });
  assert.equal(ok.ok, true); assert.equal(ok.sub.state, 'past_due'); assert.equal(ok.audit.from, 'active'); assert.equal(ok.sub.dataErased, false);
  assert.equal(S.transition(sub(), 'grace', { actor: 'x' }).error, 'not-allowed');
  assert.equal(S.transition(sub({ state: 'expired' }), 'past_due', { actor: 'x' }).error, 'not-allowed');
  assert.equal(S.transition(sub(), 'cancelled', {}).error, 'actor-required');
  assert.equal(S.transition(sub({ state: 'suspended' }), 'active', { actor: 'x' }).ok, true); // old name for read_only
  assert.equal(S.transition(sub(), 'cancelled', { actor: 'owner' }).audit.keepsData, true);
});

test('trial expiry', () => {
  const t = sub({ state: 'trial', trialEndsMs: NOW - D });
  assert.equal(S.nextStep(t, { nowMs: NOW }), 'expired');
  assert.equal(S.nextStep(sub({ state: 'trial', trialEndsMs: NOW + D }), { nowMs: NOW }), null);
  assert.deepEqual(S.accessOf('expired'), { read: false, write: false, export: true });
});

test('failed payment walks past_due -> grace -> read_only and a paid invoice brings it back', () => {
  let s = sub({ unpaidSinceMs: NOW - 2 * D });
  assert.equal(S.nextStep(s, { nowMs: NOW }), 'past_due');
  s = sub({ state: 'past_due', unpaidSinceMs: NOW - 3 * D }); assert.equal(S.nextStep(s, { nowMs: NOW }), 'grace');
  s = sub({ state: 'grace', unpaidSinceMs: NOW - 5 * D }); assert.equal(S.nextStep(s, { nowMs: NOW }), null);
  s = sub({ state: 'grace', unpaidSinceMs: NOW - 9 * D }); assert.equal(S.nextStep(s, { nowMs: NOW }), 'read_only');
  assert.equal(S.accessOf('read_only').write, false); assert.equal(S.accessOf('read_only').read, true);
  assert.equal(S.transition(sub({ state: 'read_only' }), 'active', { actor: 'payment' }).ok, true);
});

test('cancellation keeps records, allows export, and can come back', () => {
  const c = S.transition(sub(), 'cancelled', { actor: 'owner' });
  assert.equal(c.sub.dataErased, false); assert.equal(S.accessOf('cancelled').export, true);
  assert.equal(S.transition(c.sub, 'active', { actor: 'owner' }).ok, true);
});

test('old customers keep the agreed version; new customers get the new one (default policy)', () => {
  const change = { kind: 'commercial', newVersion: 'v2', publishedMs: NOW };
  assert.equal(S.appliesTo(sub(), change, { now: NOW }).apply, 'never');
  assert.equal(S.appliesTo(sub({ createdMs: NOW + D }), change, { now: NOW }).apply, 'now');
  const snap = S.makeSnapshot({ plan: 'light', planVersion: 'v1', price: 999, limits: { students: 150 }, now: NOW });
  assert.equal(snap.features.length, 45);
});

test('renewal migration needs enough notice; immediate needs the agreement', () => {
  const change = { kind: 'commercial', policy: 'renewal', newVersion: 'v2', publishedMs: NOW, noticeSentMs: NOW, noticeDays: 30 };
  assert.equal(S.appliesTo(sub({ renewsOnMs: NOW + 20 * D }), change, { now: NOW }).why, 'notice-too-short');
  const r = S.appliesTo(sub({ renewsOnMs: NOW + 40 * D }), change, { now: NOW });
  assert.equal(r.apply, 'renewal'); assert.equal(r.at, NOW + 40 * D);
  const imm = { kind: 'commercial', policy: 'immediate', newVersion: 'v2', publishedMs: NOW };
  assert.equal(S.appliesTo(sub(), imm, { now: NOW }).apply, 'never');
  assert.equal(S.appliesTo(sub({ agreement: { allowsImmediate: true } }), imm, { now: NOW }).apply, 'now');
});

test('emergency security fix applies to everyone, bulk migration needs preview and approval', () => {
  assert.equal(S.appliesTo(sub(), { kind: 'security', newVersion: 'v1.1' }, { now: NOW }).apply, 'now');
  const change = { kind: 'commercial', policy: 'renewal', newVersion: 'v2', publishedMs: NOW, noticeSentMs: NOW - 60 * D, noticeDays: 30 };
  const subs = [sub({ tenantId: 'A' }), sub({ tenantId: 'B', createdMs: NOW + D }), sub({ tenantId: 'C', renewsOnMs: null })];
  const p = S.migrationPreview(subs, change, { now: NOW });
  assert.equal(p.total, 3); assert.equal(p.atRenewal.length, 1); assert.equal(p.now.length, 1); assert.equal(p.untouched.length, 1);
  assert.equal(S.migrationApply(subs, change, { now: NOW }, {}).error, 'approval-required');
  assert.equal(S.migrationApply(subs, change, { now: NOW }, { approved: true }).updates.length, 2);
});

test('upgrade is quoted and only activates after a settled payment', () => {
  const q = S.quoteUpgrade({ oldMonthly: 2499, newMonthly: 3999, daysLeft: 15 });
  assert.equal(q.amount, 750);
  assert.equal(S.activateUpgrade({ sub: sub(), quote: q, payment: { status: 'pending', amount: 750 }, target: 'growth', now: NOW }).activated, false);
  assert.equal(S.activateUpgrade({ sub: sub(), quote: q, payment: { status: 'settled', amount: 700 }, target: 'growth', now: NOW }).activated, false);
  const ok = S.activateUpgrade({ sub: sub(), quote: q, payment: { status: 'settled', amount: 750 }, target: 'growth', now: NOW });
  assert.equal(ok.activated, true); assert.equal(ok.sub.plan, 'growth');
  assert.equal(S.quoteUpgrade({ oldMonthly: 3999, newMonthly: 2499, daysLeft: 5 }).ok, false);
});

test('downgrade over quota: scheduled at renewal, nothing deleted, export offered, grandfathering allowed', () => {
  const d = S.planDowngrade({ sub: sub({ plan: 'growth' }), target: 'starter', usage: { students: 400, staff: 10, storageMb: 100 }, limits: { students: 300, staff: 30, storageMb: 3000 }, now: NOW });
  assert.equal(d.status, 'needs-remediation'); assert.deepEqual(d.deletes, []); assert.equal(d.exportOffered, true);
  assert.equal(d.historicalRecords, 'kept'); assert.equal(d.over[0].what, 'students'); assert.equal(d.effectiveAt, NOW + 20 * D);
  const g = S.planDowngrade({ sub: sub({ plan: 'growth' }), target: 'starter', usage: { students: 400 }, limits: { students: 300 }, grandfather: true, now: NOW });
  assert.equal(g.status, 'scheduled'); assert.equal(g.grandfathered, true);
  assert.equal(S.planDowngrade({ sub: sub({ plan: 'light' }), target: 'elite', usage: {}, limits: {}, now: NOW }).ok, false);
});

test('overrides: scoped, dated, explicit, baseline cannot be denied, expired ones stop', () => {
  const grow = reg.registry.features.find((f) => f.tier === 'growth' && f.kind === 'school');
  const base = reg.registry.features.find((f) => f.kind === 'mandatory');
  const ov = { tenantId: 'A', planVersion: 'v1', featureId: grow.id, mode: 'grant', effectiveFrom: NOW - D, expiresOn: NOW + D, by: 'superadmin' };
  assert.equal(S.checkOverride(ov).ok, true);
  assert.equal(S.checkOverride({ ...ov, expiresOn: NOW - 2 * D }).error, 'dates-required');
  assert.equal(S.checkOverride({ ...ov, tenantId: '' }).error, 'scope-required');
  assert.equal(S.checkOverride({ ...ov, featureId: base.id, mode: 'deny' }).error, 'protected-baseline');
  const args = { tenantId: 'A', role: 'owner', featureId: grow.id, sub: sub(), overrides: [ov], now: NOW };
  assert.equal(S.resolveAccess(args).reason, 'override-grant');
  assert.equal(S.resolveAccess({ ...args, now: NOW + 2 * D }).allowed, false);                 // expired
  assert.equal(S.resolveAccess({ ...args, overrides: [{ ...ov, planVersion: 'v0' }] }).allowed, false); // other version
  assert.equal(S.resolveAccess({ ...args, overrides: [{ ...ov, tenantId: 'B' }] }).allowed, false);     // other tenant
  const light = reg.registry.features.find((f) => f.tier === 'light' && f.kind === 'school' && f.roles.owner !== '-');
  const den = { ...ov, featureId: light.id, mode: 'deny' };
  assert.equal(S.resolveAccess({ ...args, featureId: light.id, overrides: [den] }).reason, 'override-deny');
  assert.equal(S.resolveAccess({ ...args, featureId: light.id, overrides: [] }).reason, 'contract');
});

test('no cross-tenant access; mandatory baseline stays readable; add-on beats nothing-in-contract', () => {
  const light = reg.registry.features.find((f) => f.tier === 'light' && f.kind === 'school' && f.roles.owner !== '-');
  assert.equal(S.resolveAccess({ tenantId: 'B', role: 'owner', featureId: light.id, sub: sub(), now: NOW }).reason, 'wrong-tenant');
  const base = reg.registry.features.find((f) => f.kind === 'mandatory');
  assert.equal(S.resolveAccess({ tenantId: 'A', role: 'owner', featureId: base.id, sub: sub({ state: 'read_only' }), now: NOW }).allowed, true);
  const grow = reg.registry.features.find((f) => f.tier === 'growth' && f.kind === 'school' && f.roles.owner !== '-');
  assert.equal(S.resolveAccess({ tenantId: 'A', role: 'owner', featureId: grow.id, sub: sub({ plan: 'light' }), addons: [grow.id], now: NOW }).reason, 'add-on');
  assert.equal(S.resolveAccess({ tenantId: 'A', role: 'owner', featureId: grow.id, sub: sub({ plan: 'light' }), now: NOW }).allowed, false);
  assert.equal(S.resolveAccess({ tenantId: 'A', role: 'owner', featureId: light.id, sub: sub({ state: 'expired' }), now: NOW }).allowed, false);
});
