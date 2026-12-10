// AZIZ One Mark 05 Phase 18 (ECO257): real Cloud Storage rules checks on the Storage and Firestore emulators. Synthetic files only.
// Run: firebase emulators:exec --only firestore,storage --project demo-aziz "node --test --test-concurrency=1 tests/mark5-storage.emulator.test.mjs"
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

beforeEach(async () => {
  if (skip) return; assert.equal((await fetch(`http://${fsHost}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' })).status, 200);
  for (const [p, d] of [[A + '/members/own-a', { role: 'owner', active: true }], [A + '/members/prin-a', { role: 'principal', active: true }], [A + '/members/teach-a', { role: 'teacher', active: true }], [A + '/members/ex-teach', { role: 'teacher', active: false }], [B + '/members/own-b', { role: 'owner', active: true }], [A + '/familyAccess/parent-a', { studentId: 's1', relation: 'parent', active: true }]]) await seed(p, d);
});

test('ECO257 staff documents: only the school\'s owner adds one (a PDF or picture up to 5 MB, new name only); only owner and principal read; nobody else, ever', { skip }, async () => {
  const f = A + '/staffDocs/SD-1';
  assert.equal(await put('own-a', f, 1000, 'application/pdf'), 200, 'owner adds a PDF'); assert.equal(await put('own-a', A + '/staffDocs/SD-2', 5 * MB + 1, 'application/pdf'), 403, 'over 5 MB'); assert.equal(await put('own-a', A + '/staffDocs/SD-3', 1000, 'text/plain'), 403, 'wrong type');
  assert.equal(await put('own-a', A + '/staffDocs/badname', 1000, 'application/pdf'), 403, 'name must look like SD-...'); assert.equal(await put('own-a', f, 1000, 'application/pdf'), 403, 'a file is never replaced');
  for (const who of ['prin-a', 'teach-a', 'ex-teach', 'parent-a', 'own-b', 'stranger']) assert.equal(await put(who, A + '/staffDocs/SD-9', 1000, 'application/pdf'), 403, who + ' cannot add'); assert.equal(await put(null, A + '/staffDocs/SD-9', 1000, 'application/pdf'), 403, 'nobody signed in cannot add');
  for (const who of ['own-a', 'prin-a']) assert.equal(await read(who, f), 200, who + ' can read');
  for (const who of ['teach-a', 'ex-teach', 'parent-a', 'own-b', 'stranger', null]) assert.equal(await read(who, f), 403, (who || 'nobody') + ' cannot read'); assert.equal(await remove('prin-a', f), 403, 'a principal cannot delete'); assert.equal(await remove('own-b', f), 403); assert.ok([200, 204].includes(await remove('own-a', f)), 'the owner deletes (the emulator answers 204, no content)');
});

test('ECO257 e-library: the owner adds one PDF up to 20 MB; the owner, principal, active teachers and active families read; other schools and former staff cannot', { skip }, async () => {
  const f = A + '/ebooks/EB-1';
  assert.equal(await put('own-a', f, 2000, 'application/pdf'), 200); assert.equal(await put('own-a', A + '/ebooks/EB-2', 20 * MB + 1, 'application/pdf'), 403, 'over 20 MB'); assert.equal(await put('own-a', A + '/ebooks/EB-3', 1000, 'image/png'), 403, 'only PDF'); assert.equal(await put('teach-a', A + '/ebooks/EB-4', 1000, 'application/pdf'), 403, 'a teacher cannot add');
  for (const who of ['own-a', 'prin-a', 'teach-a', 'parent-a']) assert.equal(await read(who, f), 200, who + ' can read');
  for (const who of ['ex-teach', 'own-b', 'stranger', null]) assert.equal(await read(who, f), 403, (who || 'nobody') + ' cannot read'); assert.equal(await remove('teach-a', f), 403); assert.equal(await remove('own-b', f), 403);
});

test('ECO257 every other path is closed: no file can be written or read outside the two named folders', { skip }, async () => {
  for (const name of [A + '/other/x1', A + '/selfies/x1', 'schools/x1', 'root1', B + '/staffDocs/../x']) { assert.equal(await put('own-a', name, 100, 'application/pdf'), 403, 'write ' + name); assert.equal(await read('own-a', name), 403, 'read ' + name); }
});
