// Access Control PDF 05, SA-M04 security gate (ACC152, ACC155): EVERY exported admin* callable, run with the REAL code on the emulator, refuses
// a signed-out caller, a school owner (who may have set any field they like on their own records), a revoked staff member and a suspended one.
// Hidden buttons are not evidence: this calls the functions directly. Synthetic records only.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-gate'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const now = () => Math.floor(Date.now() / 1000);
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: now() - 5, role: 'admin', admin: true, platformAdmin: true } } : undefined, data: data || {}, rawRequest: { ip: '127.0.0.1', headers: {} } });
const REFUSED = new Set(['unauthenticated', 'permission-denied']);
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  // A school owner who has written "admin-looking" fields on their own member record and profile: none of it may matter.
  await db.doc('schools/abcd-school').set({ name: 'ABCD School', platformAdmin: true, role: 'admin' });
  await db.doc('schools/abcd-school/members/owner-abcd').set({ role: 'owner', active: true, admin: true, platformAdmin: true, perms: { ops: true, audit: true, finance: true, support: true } });
  await db.doc('users/owner-abcd').set({ role: 'admin', platformAdmin: true });
  for (const [uid, status] of [['staff-revoked', 'revoked'], ['staff-suspended', 'suspended']]) await db.doc('platformStaff/' + uid).set({ email: uid + '@example.com', role: 'operations', status, perms: { ops: true, audit: true, finance: true, support: true } });
  await db.doc('platformStaffGrants/SGR-OLD').set({ staffUid: 'staff-revoked', op: 'audit.view', startMs: 0, endMs: Date.now() + 86400000 }); // a grant cannot revive a revoked person
});
const adminCallables = () => Object.entries(fn).filter(([k, v]) => /^admin/.test(k) && v && typeof v.run === 'function' && !(v.__endpoint && v.__endpoint.httpsTrigger)).map(([k]) => k).sort();

test('ACC152 every admin* callable refuses signed-out callers, school owners with forged fields, revoked and suspended staff', { skip, timeout: 600000 }, async () => {
  const names = adminCallables(); assert.ok(names.length > 150, 'found ' + names.length + ' admin callables');
  const leaks = [];
  for (const name of names) for (const who of ['', 'owner-abcd', 'staff-revoked', 'staff-suspended']) {
    let outcome;
    try { await fn[name].run(req(who, { action: 'get', schoolId: 'abcd-school', tenantId: 'abcd-school', id: 'abcd-school', reason: 'Gate test of access rules' })); outcome = 'ALLOWED'; }
    catch (e) { outcome = String(e.code || e.message || e).replace(/^functions\//, ''); }
    if (!REFUSED.has(outcome)) leaks.push(name + ' as ' + (who || 'signed out') + ': ' + outcome);
  }
  assert.deepEqual(leaks, [], 'refused for everyone but the platform team');
  console.log('# gate: ' + names.length + ' admin callables x 4 callers = ' + names.length * 4 + ' refusals');
});
