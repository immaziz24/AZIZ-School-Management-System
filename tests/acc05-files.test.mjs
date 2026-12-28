// Access Control Centre, Mark 01 Phase 05 (ACC027): e-books and staff documents open only through the server, checked every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { makeSchoolFiles, mayOpen } = require('../functions/school-files.js');
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

function world({ plan = 'growth', token = 'tok-1' } = {}) {
  const docs = new Map(Object.entries({
    'schools/abc-school/billing/main': { plan, status: 'active' },
    'schools/abc-school/members/own': { role: 'owner', active: true }, 'schools/abc-school/members/pri': { role: 'principal', active: true },
    'schools/abc-school/members/tch': { role: 'teacher', active: true }, 'schools/abc-school/members/old': { role: 'teacher', active: false },
    'schools/abc-school/familyAccess/fam': { studentId: 's1', active: true }, 'schools/abc-school/familyAccess/famoff': { studentId: 's1', active: false },
  }));
  const audit = [];
  const db = { doc: (p) => ({ get: async () => ({ exists: docs.has(p), data: () => docs.get(p) }) }), collection: (c) => ({ add: async (d) => audit.push([c, d]) }) };
  const files = new Map([['schools/abc-school/ebooks/EB-1', { size: 10, contentType: 'application/pdf', metadata: { firebaseStorageDownloadTokens: token } }],
    ['schools/abc-school/staffDocs/SD-1', { size: 10, contentType: 'image/png', metadata: { firebaseStorageDownloadTokens: token } }]]);
  const bucket = () => ({ file: (p) => ({
    getMetadata: async () => { if (!files.has(p)) throw new Error('No such object'); return [files.get(p)]; },
    download: async () => [Buffer.from('%PDF-demo')],
    setMetadata: async (m) => { files.get(p).metadata = { ...files.get(p).metadata, ...m.metadata }; },
  }) });
  const api = makeSchoolFiles({ db, bucket, HttpsError, Timestamp: { now: () => 1 }, rateGate: null });
  const open = (uid, data) => api.open({ auth: uid ? { uid } : null, data: { schoolId: 'abc-school', ...data } });
  return { open, files, audit };
}
const code = (p) => p.then(() => 'ok', (e) => e.code);

test('ACC027 staff documents: only the owner and principal open them; teachers, families and others are refused', async () => {
  const w = world();
  assert.equal(await code(w.open('own', { kind: 'staffDoc', id: 'SD-1' })), 'ok');
  assert.equal(await code(w.open('pri', { kind: 'staffDoc', id: 'SD-1' })), 'ok');
  for (const who of ['tch', 'fam', 'old', 'stranger']) assert.equal(await code(w.open(who, { kind: 'staffDoc', id: 'SD-1' })), 'permission-denied', who);
  assert.equal(await code(w.open(null, { kind: 'staffDoc', id: 'SD-1' })), 'unauthenticated');
});
test('ACC027 e-books: owner, principal, teachers and active families; never an inactive member or another school\'s family', async () => {
  const w = world();
  for (const who of ['own', 'pri', 'tch', 'fam']) assert.equal(await code(w.open(who, { kind: 'ebook', id: 'EB-1' })), 'ok', who);
  for (const who of ['old', 'famoff', 'stranger']) assert.equal(await code(w.open(who, { kind: 'ebook', id: 'EB-1' })), 'permission-denied', who);
  assert.equal(await code(world({ plan: 'light' }).open('fam', { kind: 'ebook', id: 'EB-1' })), 'permission-denied', 'no family access on Light');
});
test('ACC027 no arbitrary paths: only known kinds and file ids, inside the school\'s own folder', async () => {
  const w = world();
  for (const data of [{ kind: 'ebook', id: '../staffDocs/SD-1' }, { kind: 'ebook', id: 'SD-1' }, { kind: 'backup', id: 'x' }, { kind: '__proto__', id: 'x' }, { kind: 'constructor', id: 'x' }, { kind: 'staffDoc', id: 'SD-1/../../x' }, { schoolId: '../other', kind: 'ebook', id: 'EB-1' }]) {
    assert.equal(await code(w.open('own', data)), 'invalid-argument', JSON.stringify(data));
  }
  assert.equal(await code(w.open('own', { kind: 'ebook', id: 'EB-9' })), 'not-found');
});
test('ACC027 the file comes back itself, old download links stop working, and opening a staff document is logged', async () => {
  const w = world();
  const r = await w.open('own', { kind: 'staffDoc', id: 'SD-1' });
  assert.equal(Buffer.from(r.data, 'base64').toString(), '%PDF-demo'); assert.equal(r.contentType, 'image/png');
  assert.ok(!('url' in r), 'no link is handed out');
  assert.equal(w.files.get('schools/abc-school/staffDocs/SD-1').metadata.firebaseStorageDownloadTokens, null, 'the permanent token is gone');
  assert.equal(w.audit.length, 1); assert.equal(w.audit[0][1].kind, 'file-opened');
});
test('ACC027 the browser cannot read these folders directly, and the website no longer makes download links', () => {
  const s = read('storage.rules');
  assert.match(s, /match \/schools\/\{schoolId\}\/staffDocs\/\{docId\} \{[\s\S]{0,400}allow read: if false;/);
  assert.match(s, /match \/schools\/\{schoolId\}\/ebooks\/\{docId\} \{\s*allow read: if false;/);
  assert.ok(!/getDownloadURL/.test(read('public/sign-in.mjs')), 'no getDownloadURL left in the school app');
  assert.match(read('public/sign-in.mjs'), /restoreCall\('schoolFileOpen'/);
  assert.equal(mayOpen('staffDoc', { role: 'teacher', active: true }, null, false), false);
});
