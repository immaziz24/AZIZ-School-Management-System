// Legal & Compliance Mark 05 Phase 13 (LC-044): isolation on the real Firestore rules (emulator, synthetic records only).
// Cross-school access, writes nobody may make, private configuration, privilege escalation, and the server-only collections
// added for legal, payments and support (no browser can read or write them, not even a platform administrator).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc13'; const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const encode = (v) => { if (v && typeof v === 'object' && !Array.isArray(v)) return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } }; if (Number.isInteger(v)) return { integerValue: String(v) }; throw new Error('Unsupported'); };
const call = async (method, who, path, data) => { const r = await fetch(base + '/' + path, { method, headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: 'Bearer ' + (who === 'SEED' ? 'owner' : tokenFor(who)) } : {}) }, ...(data ? { body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)])) }) } : {}) }); await r.arrayBuffer(); return r.status; };
const set = (who, p, d) => call('PATCH', who, p, d); const get = (who, p) => call('GET', who, p); const del = (who, p) => call('DELETE', who, p);
const SERVER_ONLY = ['policyDrafts/terms__en', 'policyVersions/terms__en__v1', 'policyPointers/terms__en', 'policyAcceptances/u1__self__terms__k__accept__', 'policyNotices/terms__en__v2',
  'platformQuotes/Q-1', 'platformPayOrders/order_X1', 'feeOrders/order_F1', 'platformRefunds/RF-1', 'platformDisputes/disp_1', 'platformWebhookEvents/evt_1', 'platformActivations/a__INV-1',
  'invoiceSnapshots/a__INV-1__issued', 'payGateways/S_school-a', 'supportEnquiries/AZ-261230-AAAAA', 'platformPrivacyRequests/P-AAAAAA', 'platformConfig/business', 'platformConfig/payments', 'platformConfig/retentionJob', 'platformConfig/policyNotify'];

before(async () => {
  if (!host) return;
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const seed = [['platformAdmins/admin1', { email: 'admin1@example.com' }], ['platformStaff/staff1', { email: 'staff1@example.com', role: 'support', perms: { support: true }, status: 'active', joinedAt: 'x', auditId: 'A-0001' }],
    ['schools/school-a', { name: 'A' }], ['schools/school-a/members/own-a', { role: 'owner', active: true }], ['schools/school-b', { name: 'B' }], ['schools/school-b/members/own-b', { role: 'owner', active: true }],
    ['schools/school-a/students/s1', { name: 'Kid A' }], ['schools/school-b/students/s2', { name: 'Kid B' }],
    ['schools/school-a/invoices/INV-1', { period: '2026-12', amount: 100, dueOn: '2026-12-01', status: 'paid', amountPaid: 100 }],
    ['platformAudit/A-1', { action: 'x' }], ['schools/school-a/invoices/INV-1/payments/PAY-1', { kind: 'payment', amount: 100, method: 'gateway', status: 'verified', by: 'razorpay', at: 'x', auditId: 'online' }]];
  for (const p of SERVER_ONLY) seed.push([p, { note: 'seed' }]);
  for (const [p, d] of seed) assert.equal(await set('SEED', p, d), 200, p);
});

test('LC-044 server-only records: nobody reads or writes them from a browser, not anonymous, not an owner, not the platform administrator', { skip }, async () => {
  for (const p of SERVER_ONLY) for (const who of [null, 'own-a', 'staff1', 'admin1']) {
    assert.equal(await get(who, p), 403, 'read ' + p + ' as ' + who);
    assert.equal(await set(who, p, { note: 'x' }), 403, 'write ' + p + ' as ' + who);
  }
});

test('LC-044 audit log: the platform administrator reads it, nobody can change or remove it, others cannot read it', { skip }, async () => {
  assert.equal(await get('admin1', 'platformAudit/A-1'), 200); assert.equal(await set('admin1', 'platformAudit/A-1', { action: 'changed' }), 403); assert.equal(await del('admin1', 'platformAudit/A-1'), 403);
  for (const who of [null, 'own-a']) assert.equal(await get(who, 'platformAudit/A-1'), 403, String(who));
});

test('LC-044 cross-school: an owner cannot read or write another school\'s students, invoices or members', { skip }, async () => {
  assert.equal(await get('own-a', 'schools/school-a/students/s1'), 200); assert.equal(await get('own-a', 'schools/school-b/students/s2'), 403);
  assert.equal(await set('own-a', 'schools/school-b/students/s9', { name: 'x' }), 403); assert.equal(await get('own-b', 'schools/school-a/invoices/INV-1'), 403);
  assert.equal(await set('own-a', 'schools/school-b/members/own-a', { role: 'owner', active: true }), 403, 'no joining another school as owner');
});

test('LC-044 privilege escalation: nobody makes themselves an administrator, gives themselves legal roles or permissions, or edits payment history', { skip }, async () => {
  assert.equal(await set('own-a', 'platformAdmins/own-a', { email: 'own-a@example.com' }), 403);
  assert.equal(await set('admin1', 'platformAdmins/admin1', { email: 'admin1@example.com', legalRoles: [] }), 403, 'roles change only through the server');
  assert.equal(await get('admin1', 'platformAdmins/admin1'), 200, 'an administrator may read only their own record'); assert.equal(await get('admin1', 'platformAdmins/someone'), 403);
  assert.equal(await set('staff1', 'platformStaff/staff1', { email: 'staff1@example.com', role: 'support', perms: { support: true, privacy: true }, status: 'active', joinedAt: 'x', auditId: 'A-0001' }), 403, 'no self-granted privacy permission');
  assert.equal(await set('own-a', 'schools/school-a/invoices/INV-1/payments/PAY-1', { kind: 'payment', amount: 1, method: 'gateway', status: 'verified', by: 'x', at: 'x', auditId: 'online' }), 403, 'payment history is never rewritten');
  assert.equal(await del('admin1', 'schools/school-a/invoices/INV-1/payments/PAY-1'), 403); assert.equal(await del('admin1', 'schools/school-a/invoices/INV-1'), 403, 'a paid invoice is never deleted');
  assert.equal(await set('own-a', 'schools/school-a/invoices/INV-1', { period: '2026-12', amount: 1, dueOn: '2026-12-01', status: 'paid' }), 403, 'an owner cannot rewrite an invoice');
});

test('LC-044 public configuration: only the documents meant to be public can be read without signing in', { skip }, async () => {
  for (const p of ['platformConfig/business', 'platformConfig/payments', 'platformConfig/retentionJob', 'platformConfig/security', 'platformConfig/email']) assert.equal(await get(null, p), 403, p);
});
