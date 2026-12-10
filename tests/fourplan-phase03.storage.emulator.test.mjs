// Four-plan Phase 03: Light schools: parent and student cannot read e-library PDFs by direct link. Synthetic data only.
// Run: firebase emulators:exec --only firestore,storage --project demo-aziz "node --test --test-concurrency=1 tests/fourplan-phase03.storage.emulator.test.mjs"
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
const fsHost = process.env.FIRESTORE_EMULATOR_HOST; const stHost = process.env.FIREBASE_STORAGE_EMULATOR_HOST || process.env.STORAGE_EMULATOR_HOST;
const skip = fsHost && stHost ? false : 'the Firestore and Storage emulators are not both running';
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!skip && !project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const bucket = project + '.appspot.com'; const stBase = 'http://' + String(stHost).replace(/^https?:\/\//, '') + '/v0/b/' + bucket + '/o';
const fsBase = `http://${fsHost}/v1/projects/${project}/databases/(default)/documents`;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const enc = (v) => { if (v && typeof v === 'object') return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) } }; if (typeof v === 'boolean') return { booleanValue: v }; return { stringValue: String(v) }; };
const seed = async (path, data) => { const r = await fetch(fsBase + '/' + path, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)])) }) }); await r.arrayBuffer(); assert.equal(r.status, 200, 'seed ' + path); };
const auth = (who) => (who ? { Authorization: 'Firebase ' + tokenFor(who) } : {});
const put = async (who, name, bytes, type) => { const r = await fetch(stBase + '?name=' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': type, ...auth(who) }, body: Buffer.alloc(bytes, 1) }); await r.arrayBuffer(); return r.status; };
const read = async (who, name) => { const r = await fetch(stBase + '/' + encodeURIComponent(name) + '?alt=media', { headers: auth(who) }); await r.arrayBuffer(); return r.status; };
const remove = async (who, name) => { const r = await fetch(stBase + '/' + encodeURIComponent(name), { method: 'DELETE', headers: auth(who) }); await r.arrayBuffer(); return r.status; };
const A = 'schools/school-a'; const B = 'schools/school-b'; const MB = 1024 * 1024;

const members = [[A + '/members/own-a', { role: 'owner', active: true }], [A + '/members/prin-a', { role: 'principal', active: true }], [A + '/members/teach-a', { role: 'teacher', active: true }], [A + '/familyAccess/parent-a', { studentId: 's1', relation: 'parent', active: true }], [A + '/familyAccess/stud-a', { studentId: 's1', relation: 'student', active: true }]];
const setup = async (plan, name) => {
  assert.equal((await fetch(`http://${fsHost}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  for (const [p, d] of members) await seed(p, d);
  if (plan) await seed(A + '/billing/main', { plan });
  assert.equal(await put('own-a', A + '/ebooks/' + name, 2000, 'application/pdf'), 200);
};
test('Light: parent and student are refused the library PDF, staff still read it', { skip }, async () => {
  await setup('light', 'EB-P3L'); const f = A + '/ebooks/EB-P3L';
  for (const who of ['parent-a', 'stud-a']) assert.equal(await read(who, f), 403, who + ' refused on Light');
  for (const who of ['own-a', 'prin-a', 'teach-a']) assert.equal(await read(who, f), 200, who + ' can read');
});
test('Starter: parent and student still read the library PDF', { skip }, async () => {
  await setup('starter', 'EB-P3S'); const f = A + '/ebooks/EB-P3S';
  for (const who of ['parent-a', 'stud-a', 'own-a', 'teach-a']) assert.equal(await read(who, f), 200, who);
});
test('No billing record: old schools keep their access', { skip }, async () => {
  await setup(null, 'EB-P3N'); assert.equal(await read('parent-a', A + '/ebooks/EB-P3N'), 200);
});
