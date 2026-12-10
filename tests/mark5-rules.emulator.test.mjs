// AZIZ One Mark 05 Phase 18 (ECO256, ECO257, ECO258, ECO268): real Firestore rules checks on the emulator. Synthetic records only.
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/mark5-rules.emulator.test.mjs"
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (host && !project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const ADMIN = 'owner'; // emulator-only token that bypasses rules, used for seeding
const encode = (v) => { if (v && typeof v === 'object' && !Array.isArray(v)) return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (Array.isArray(v)) return { arrayValue: { values: v.map(encode) } }; if (Number.isInteger(v)) return { integerValue: String(v) }; throw new Error('Unsupported value'); };
const fields = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, encode(v)]));
const headers = (who) => ({ 'Content-Type': 'application/json', ...(who ? { Authorization: 'Bearer ' + (who === ADMIN ? ADMIN : tokenFor(who)) } : {}) });
const call = async (method, who, path, data) => { const r = await fetch(base + '/' + path, { method, headers: headers(who), ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}) }); await r.arrayBuffer(); return r.status; };
const set = (who, path, data) => call('PATCH', who, path, data); const get = (who, path) => call('GET', who, path); const del = (who, path) => call('DELETE', who, path);
const A = 'schools/school-a'; const B = 'schools/school-b';
const SERVER_ONLY = ['passportShares/h1', 'teacherPortfolioConsent/u1', 'employmentCertRequests/EC-1', 'identityMemberships/u1_ins-aaaaaaaaaaaaaaaaaaaa', 'memberships/u1_ins-aaaaaaaaaaaaaaaaaaaa', 'auidRegistry/TCHABCDEFGHJ', 'teacherInviteAudit/TE-1', 'teacherInvites/TI-1', 'teacherProfiles/u1', 'institutions/ins-aaaaaaaaaaaaaaaaaaaa', 'platformConfig/fairUse', 'platformConfig/pilot', 'platformConfig/membershipLimits', A + '/biometricDevices/R1'];

beforeEach(async () => {
  if (!host) return;
  assert.equal((await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  const seed = [[A + '/members/own-a', { role: 'owner', active: true }], [A + '/members/teach-a', { role: 'teacher', active: true }], [B + '/members/own-b', { role: 'owner', active: true }], [A + '/students/a1', { admissionNo: 'A1', name: 'Pupil A', status: 'active' }], [B + '/students/b1', { admissionNo: 'B1', name: 'Pupil B', status: 'active' }], [A + '/staffCheckins/2026-12-09_teach-a_in', { staffUid: 'teach-a', date: '2026-12-09', kind: 'in', status: 'verified' }], [B + '/staffCheckins/2026-12-09_t-b_in', { staffUid: 't-b', date: '2026-12-09', kind: 'in', status: 'verified' }]];
  for (const p of SERVER_ONLY) seed.push([p, { note: 'seed' }]);
  for (const [path, data] of seed) assert.equal(await set(ADMIN, path, data), 200, 'seed ' + path);
});

test('ECO256 tenant isolation: the owner of one school reads and writes their own school but not another school', { skip }, async () => {
  assert.equal(await get('own-a', A + '/students/a1'), 200, 'own school'); assert.equal(await get('own-b', B + '/students/b1'), 200);
  assert.equal(await get('own-a', B + '/students/b1'), 403, 'another school\'s students'); assert.equal(await get('own-b', A + '/students/a1'), 403);
  assert.equal(await get('own-a', B + '/staffCheckins/2026-12-09_t-b_in'), 403, 'another school\'s check-ins'); assert.equal(await set('own-a', B + '/students/b9', { admissionNo: 'X', name: 'Intruder', status: 'active' }), 403, 'cannot add to another school');
  assert.equal(await get('stranger', A + '/students/a1'), 403, 'a signed-in stranger'); assert.equal(await get(null, A + '/students/a1'), 403, 'nobody signed in');
});

test('ECO256 an existing check-in record is never edited by the teacher, and a stranger or another school\'s owner cannot read it', { skip }, async () => {
  const p = A + '/staffCheckins/2026-12-09_teach-a_in'; assert.equal(await set('teach-a', p, { staffUid: 'teach-a', date: '2026-12-09', kind: 'in', status: 'approved' }), 403, 'an edit by the teacher is refused');
  assert.equal(await get('stranger', p), 403); assert.equal(await get('own-b', p), 403);
});

test('ECO258 the new Mark 4 and Mark 5 records and settings are for server code only: nobody signed in or signed in can read, write or delete them from the browser', { skip }, async () => {
  for (const path of SERVER_ONLY) for (const who of [null, 'stranger', 'own-a', 'teach-a']) {
    assert.equal(await get(who, path), 403, 'read ' + path + ' as ' + (who || 'nobody')); assert.equal(await set(who, path, { note: 'x' }), 403, 'write ' + path + ' as ' + (who || 'nobody')); assert.equal(await del(who, path), 403, 'delete ' + path + ' as ' + (who || 'nobody'));
  }
});

test('ECO257 sanity: the seed itself was written (the emulator bypass token works), so the refusals above are real refusals', { skip }, async () => {
  for (const path of SERVER_ONLY) assert.equal(await get(ADMIN, path), 200, path);
});
