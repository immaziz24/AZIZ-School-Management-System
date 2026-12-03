// SA-019: activating a school needs a Verified school and the current terms accepted, needs a written reason, and writes the status change and its audit entry together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const a = src.indexOf('exports.activateSchool = '); const body = src.slice(a, src.indexOf('\nexports.', a + 10));
const make = (store, written) => {
  const db = { doc: (p) => ({ get: async () => ({ exists: store.has(p), data: () => store.get(p) }) }), batch: () => { const ops = []; return { set: (ref, data, opt) => ops.push([ref, data, opt]), commit: async () => { written.push(...ops); } }; } };
  const refDb = { ...db, doc: (p) => ({ path: p, get: db.doc(p).get }) };
  const fn = new Function('exports', 'onCall', 'db', 'requirePlatformAdmin', 'text', 'HttpsError', 'NEW_SCHOOL_ID', 'LEGAL_VERSIONS', 'Timestamp', 'nodeCrypto', body);
  class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
  const exp = {}; fn(exp, (o, f) => f, refDb, async () => ({ uid: 'boss', email: 'boss@x.com' }), (v, n) => String(v == null ? '' : v).trim().slice(0, n), HttpsError, /^[a-z0-9-]{3,40}$/, { terms: 'T1', privacy: 'P1' }, { now: () => 'NOW' }, { randomBytes: () => Buffer.from('abc') });
  return exp.activateSchool;
};
const store = (over) => new Map(Object.entries({ 'schools/sch1/registration/main': { verificationStatus: 'Verified', activationStatus: 'Pending' }, 'schools/sch1/registration/consent': { termsVersion: 'T1', privacyVersion: 'P1' }, ...over }));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code; } };
const call = (f, d) => f({ data: d });

test('SA-019: a verified school whose owner accepted the current terms is activated, and the change and the audit entry are written together', async () => {
  const w = []; const f = make(store(), w); assert.deepEqual(await call(f, { schoolId: 'sch1', reason: 'Documents checked on a call' }), { ok: true });
  assert.equal(w.length, 2); const reg = w.find(([r]) => r.path === 'schools/sch1/registration/main'); assert.deepEqual([reg[1].activationStatus, reg[1].activatedBy, reg[2]], ['Active', 'boss', { merge: true }]);
  const au = w.find(([r]) => r.path.startsWith('platformAudit/'))[1]; assert.deepEqual([au.action, au.schoolId, au.actor, au.reason], ['activate-school', 'sch1', 'boss', 'Documents checked on a call']); assert.deepEqual(JSON.parse(au.detail), { before: 'Pending', after: 'Active' });
});
test('SA-019: activation is refused, and nothing is written, for a school that is not verified, has old or missing consent, has no registration, an unknown id or a short reason', async () => {
  const cases = [[store({ 'schools/sch1/registration/main': { verificationStatus: 'Pending' } }), { schoolId: 'sch1', reason: 'long enough reason' }, 'failed-precondition'], [store({ 'schools/sch1/registration/consent': { termsVersion: 'OLD', privacyVersion: 'P1' } }), { schoolId: 'sch1', reason: 'long enough reason' }, 'failed-precondition'], [store({ 'schools/sch1/registration/consent': { termsVersion: 'T1', privacyVersion: 'OLD' } }), { schoolId: 'sch1', reason: 'long enough reason' }, 'failed-precondition'], [new Map(), { schoolId: 'sch1', reason: 'long enough reason' }, 'not-found'], [store(), { schoolId: 'Bad Id!', reason: 'long enough reason' }, 'invalid-argument'], [store(), { schoolId: 'sch1', reason: 'short' }, 'invalid-argument'], [store(), { schoolId: 'sch1', reason: '123456789' }, 'invalid-argument']];
  for (const [s, d, c] of cases) { const w = []; assert.equal(await code(call(make(s, w), d)), c, JSON.stringify(d)); assert.equal(w.length, 0); }
  const w = []; assert.equal(await code(call(make(store(), w), { schoolId: 'sch1', reason: '1234567890' })), 'ok');
});
test('SA-019: the activation function asks for the recent second-factor check', () => { assert.match(body, /requirePlatformAdmin\(request, \{ sensitive: true \}\)/); });
