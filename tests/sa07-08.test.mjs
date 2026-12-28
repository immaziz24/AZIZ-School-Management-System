// Access Control PDF 05, SA-M04 (ACC146-ACC155): staff roles, grants and audit. Pure parts and wiring; the server flows are in
// sa07-08-callables.emulator.test.mjs, the rules in batch79.rules.test.mjs and the every-admin-function gate in sa08-gate.emulator.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SA = require('../functions/staff-access.js');
const r = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC147 the eight presets, and founder-only work is in no staff role', () => {
  assert.deepEqual(Object.keys(SA.ROLES), ['founder', 'finance', 'support', 'operations', 'sales', 'product', 'auditor', 'readonly']);
  assert.deepEqual(Object.values(SA.ROLES).map((x) => x.label), ['Founder', 'Finance Admin', 'Support Admin', 'Technical Admin', 'Sales Manager', 'Product Manager', 'Security Auditor', 'Read-only Admin']);
  const founderOnly = Object.entries(SA.OPS).filter(([, o]) => o.founderOnly).map(([k]) => k);
  assert.deepEqual(founderOnly, ['policy.publish', 'exceptions.approve', 'states.publish', 'support.access.grant', 'staff.manage', 'payments.keys', 'founder.transfer']);
  for (const role of SA.STAFF_ROLES) for (const op of SA.ROLES[role].ops) { assert.ok(SA.OPS[op], role + ' ' + op); assert.ok(!SA.OPS[op].founderOnly, role + ' must not have ' + op); }
  assert.ok(!Object.keys(SA.OPS).some((k) => /school.*(fee|salary|payroll)|student/.test(k)), 'no operation opens a school\'s fees, salaries or students');
  assert.deepEqual(SA.legacyPerms('operations'), { support: false, finance: false, audit: false, ops: true }); assert.deepEqual(SA.legacyPerms('product'), { support: false, finance: false, audit: false, ops: false });
});

test('ACC148 effective operations: role + old boxes + active grants; founder-only never; scoped grants only for their school; can()', () => {
  const t = 1000;
  const e = SA.effectiveOps({ admin: false, role: 'readonly', perms: { ops: true }, nowMs: t, grants: [
    { op: 'audit.export', startMs: 0, endMs: 2000 }, { op: 'policy.publish', startMs: 0, endMs: 2000 }, { op: 'billing.invoices.manage', startMs: 0, endMs: 500 },
    { op: 'tenants.export', institutionId: 'abcd-school', startMs: 0, endMs: 2000 }, { op: 'infra.backups', startMs: 0, endMs: 2000, revokedMs: 900 }] });
  assert.ok(e.ops.includes('audit.export') && e.ops.includes('policy.draft'), 'grant and old ops box');
  assert.ok(!e.ops.includes('policy.publish') && !e.ops.includes('billing.invoices.manage') && !e.ops.includes('infra.backups') || e.ops.includes('infra.backups') && SA.ROLES.operations.ops.includes('infra.backups'));
  assert.ok(!e.ops.includes('policy.publish'), 'founder-only never comes from a grant'); assert.ok(!e.ops.includes('billing.invoices.manage'), 'ended grant');
  const who = { admin: false, ...e }; assert.equal(SA.can(who, 'tenants.export', 'abcd-school'), true); assert.equal(SA.can(who, 'tenants.export', 'other-school'), false); assert.equal(SA.can(who, 'tenants.export'), false);
  assert.equal(SA.can({ admin: true }, 'founder.transfer'), true); assert.equal(SA.can(null, 'tenants.view'), false);
  assert.equal(SA.grantState({ startMs: 5, endMs: 10 }, 1), 'scheduled');
});

test('ACC146/ACC149 status, grant and invitation rules', () => {
  assert.deepEqual(SA.statusPlan('active', 'suspended'), { ok: true, change: true, signOut: true }); assert.deepEqual(SA.statusPlan('suspended', 'active'), { ok: true, change: true, signOut: false });
  assert.equal(SA.statusPlan('active', 'deleted').ok, false);
  const target = { uid: 'x1', role: 'readonly', status: 'active' }; const v = (x, o = {}) => SA.validateGrant(x, { granterUid: 'f1', target, nowMs: 0, ...o }).map((e) => e.reason);
  assert.deepEqual(v({ op: 'audit.export', days: 7 }), []); assert.deepEqual(v({ op: 'audit.export', days: 8 }), ['too-long']);
  assert.deepEqual(v({ op: 'staff.manage', days: 1 }), ['founder-only']); assert.deepEqual(v({ op: '*', days: 1 }), ['wildcard']); assert.deepEqual(v({ op: 'nope', days: 1 }), ['unknown-op']);
  assert.deepEqual(SA.validateGrant({ op: 'audit.export', days: 1 }, { granterUid: 'x1', target, nowMs: 0 }).map((e) => e.reason), ['self-grant']);
  assert.deepEqual(v({ op: 'infra.backups', hours: 5 }, { emergency: true }), ['emergency-too-long']); assert.deepEqual(v({ op: 'infra.backups', hours: 4 }, { emergency: true }), []);
  assert.deepEqual(SA.validateGrant({ op: 'audit.export', days: 1 }, { granterUid: 'f1', target: { ...target, status: 'suspended' }, nowMs: 0 }).map((e) => e.reason), ['not-active']);
  const ts = (ms) => ({ toMillis: () => ms });
  assert.equal(SA.inviteOpen({ status: 'invited', expiresAt: ts(Date.now() + 1000) }, Date.now()), true); assert.equal(SA.inviteOpen({ status: 'invited', expiresAt: ts(Date.now() - 1) }, Date.now()), false);
  assert.equal(SA.inviteOpen({ status: 'invited', at: ts(Date.now() - 15 * 86400000) }, Date.now()), false, 'old undated invitation: 14 days'); assert.equal(SA.inviteOpen({ status: 'cancelled', expiresAt: ts(Date.now() + 1000) }, Date.now()), false);
});

test('ACC151/ACC154 masking and secrets: emails keep first letter and domain; secret-looking keys never stored', () => {
  assert.equal(SA.maskEmail('owner.person@gmail.com'), 'o***@gmail.com'); assert.equal(SA.maskEmail(''), '');
  assert.deepEqual(SA.scrub({ refreshToken: 'a', bankAccount: '1', ifsc: 'x', mpin: '1', note: 'fine' }), { refreshToken: '[removed]', bankAccount: '[removed]', ifsc: '[removed]', mpin: '[removed]', note: 'fine' });
});

test('ACC146-ACC153 wiring: staff screen through the server, no reason box for the founder, suspended and ended invitations explained, gate test present', () => {
  const ui = r('public/staff-access-admin.mjs'); const admin = r('public/admin.mjs');
  assert.doesNotMatch(ui, /innerHTML|REASON|reason:\s*v\.reason/); for (const b of ui.match(/h\('button', \{[^}]*\}/g)) assert.match(b, /class: 'btn/, b);
  assert.match(admin, /const m = await import\('\.\/staff-access-admin\.mjs\?v=sa07-1'\); await m\.viewStaffAccess\(\{ h, show, lastLogins \}\);/);
  assert.doesNotMatch(admin.slice(admin.indexOf('async function viewStaff()'), admin.indexOf('// ---------- Audit (action log')), /batch\.set\(doc\(db, 'staffInvites'/, 'invitations are made by the server');
  assert.match(admin, /suspended \? 'Access paused'/); assert.match(admin, /inviteEnded \? 'Invitation ended'/);
  assert.match(r('.htaccess'), /staff-access-admin\\\.mjs/);
  assert.match(r('functions/index.js'), /exports\.adminStaffAccess = onCall/); assert.match(r('functions/index.js'), /SA\.effectiveOps\(\{ admin: false, role: s\.data\(\)\.role/);
  assert.ok(r('tests/sa08-gate.emulator.test.mjs').includes("for (const who of ['', 'owner-abcd', 'staff-revoked', 'staff-suspended'])"));
  for (const x of ['platformStaffGrants']) assert.ok(!r('firestore.rules').includes(x), x + ' is server-only');
});
