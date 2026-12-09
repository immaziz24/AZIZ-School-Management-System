import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const A = require('../functions/auid.js');
const { makeAuidApi } = require('../functions/auidapi.js');
const { makeGate, DEFAULT_LIMITS } = require('../functions/gate.js');
const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function fakeDb() {
  const data = new Map();
  const snap = (p) => ({ exists: data.has(p), data: () => data.get(p) });
  const ref = (p) => ({ path: p, async get() { return snap(p); }, async set(v) { data.set(p, v); } });
  let queue = Promise.resolve(); // transactions run one at a time
  return {
    data, doc: ref,
    runTransaction(fn) {
      const run = queue.then(() => fn({ get: async (r) => snap(r.path), create: (r, v) => data.set(r.path, v), set: (r, v) => data.set(r.path, v), update: (r, v) => data.set(r.path, { ...data.get(r.path), ...v }) }));
      queue = run.catch(() => {});
      return run;
    },
  };
}
const TENANT = 'ins-0123456789abcdef0123';
function setup({ type = 'coaching', role = 'owner', gate } = {}) {
  const db = fakeDb(); const logger = { warn() {} }; let n = 0;
  const requireMember = async (request, data, roles) => {
    if (!roles.includes(role)) throw new HttpsError('permission-denied', 'no');
    const uid = request.auth.uid;
    return { uid, tenantId: data.tenantId, role, inst: { type }, doc: (p) => db.doc('institutions/' + data.tenantId + '/' + p) };
  };
  const api = makeAuidApi({ db, gate: gate || makeGate({ db, logger }), requireMember, HttpsError, logger, newEventId: () => 'A-' + (n += 1), now: () => new Date() });
  const req = (uid, data = {}, verified = true) => ({ auth: { uid, token: { email_verified: verified } }, data: { tenantId: TENANT, ...data } });
  return { db, api, req };
}
const audits = (db) => [...db.data.keys()].filter((k) => k.includes('/audit/')).length;

test('a coaching owner gets one centre ID, kept when ownership moves (ECO019, ECO025)', async () => {
  const { db, api, req } = setup();
  const a = await api.get(req('owner1')); const b = await api.get(req('owner1')); const c = await api.get(req('owner2'));
  assert.ok(a.auid.startsWith('COA')); assert.equal(b.auid, a.auid); assert.equal(c.auid, a.auid);
  assert.equal(db.data.get('auidRegistry/' + a.auid).tenantId, TENANT);
  assert.equal(audits(db), 1);
});

test('tuition owners and coaching teachers get their own teacher ID (ECO019)', async () => {
  for (const [type, role] of [['tuition', 'owner'], ['coaching', 'teacher']]) {
    const { db, api, req } = setup({ type, role });
    const a = await api.get(req('u1', { type: 'school' })); const b = await api.get(req('u2'));
    assert.ok(a.auid.startsWith('TCH'), 'the browser cannot choose the type'); assert.notEqual(a.auid, b.auid);
    assert.equal(db.data.get('auidRegistry/' + a.auid).uid, 'u1'); assert.equal(db.data.get('auidRegistry/' + a.auid).tenantId, null);
    assert.deepEqual(Object.keys(a).sort(), ['auid', 'label', 'type']);
  }
});

test('an unverified or signed-out account gets nothing', async () => {
  const { db, api, req } = setup();
  await assert.rejects(api.get(req('u', {}, false)), { code: 'failed-precondition' });
  await assert.rejects(api.get({ data: {} }), { code: 'unauthenticated' });
  await assert.rejects(api.check(req('u', {}, false)), { code: 'failed-precondition' });
  assert.equal(db.data.size, 0);
});

test('check answers with the minimum, and only for owners', async () => {
  const { db, api, req } = setup();
  const mine = await api.get(req('owner1'));
  assert.deepEqual(await api.check(req('owner1', { auid: ' ' + mine.auid.toLowerCase() + ' ' })), { valid: true, type: 'coaching', status: 'active' });
  const t = setup({ role: 'teacher' });
  await assert.rejects(t.api.check(t.req('t1', { auid: mine.auid })), { code: 'permission-denied' });
  assert.ok(!db.data.has('userRates/t1/rateLimits/auid-check'));
});

test('exact-ID checks are limited per account, wrong guesses included (ECO027)', async () => {
  const { db, api, req } = setup(); const max = DEFAULT_LIMITS['auid-check'].max;
  for (let i = 0; i < max; i += 1) await api.check(req('guesser', { auid: i % 2 ? 'nonsense' : A.generate('teacher') }));
  await assert.rejects(api.check(req('guesser', { auid: A.generate('teacher') })), { code: 'resource-exhausted' });
  assert.deepEqual(await api.check(req('someone-else', { auid: 'nonsense' })), { valid: false });
  assert.equal(db.data.get('userRates/guesser/rateLimits/auid-check').blocked, 1);
});

test('if the counter cannot be read, no ID is looked up (ECO027)', async () => {
  const { api, req } = setup({ gate: { takeRate: async () => { throw new Error('down'); } } });
  await assert.rejects(api.check(req('u', { auid: A.generate('teacher') })), { code: 'unavailable' });
});

test('the functions are exported through the institution gateway and the page shows the card (ECO025)', () => {
  const index = read('functions/index.js');
  assert.match(index, /exports\.institutionAuidGet = onCall/); assert.match(index, /exports\.institutionAuidCheck = onCall/);
  const portal = read('public/institution.mjs'); assert.match(portal, /auid-card\.mjs/); assert.match(portal, /mountAuidCard\(/);
  const card = read('public/auid-card.mjs'); assert.match(card, /institutionAuidGet/); assert.match(card, /clipboard/);
});

const school = (db, uid, member) => db.data.set('schools/green-valley/members/' + uid, member);
const sreq = (uid, schoolId = 'green-valley') => ({ auth: { uid, token: {} }, data: { schoolId, type: 'coaching' } });

test('a school owner gets the school ID and a teacher keeps one personal ID everywhere (ECO019)', async () => {
  const { db, api, req } = setup({ role: 'teacher' });
  school(db, 'o1', { active: true, role: 'owner' }); school(db, 'o2', { active: true, role: 'owner' }); school(db, 't1', { active: true, role: 'teacher' });
  const a = await api.schoolGet(sreq('o1')); const b = await api.schoolGet(sreq('o2'));
  assert.ok(a.auid.startsWith('SCH')); assert.equal(b.auid, a.auid, 'the ID stays with the school');
  assert.equal(db.data.get('auidRegistry/' + a.auid).tenantId, 'green-valley');
  const t = await api.schoolGet(sreq('t1')); const same = await api.get(req('t1'));
  assert.ok(t.auid.startsWith('TCH')); assert.equal(same.auid, t.auid, 'same teacher ID in school and coaching');
  assert.equal([...db.data.keys()].filter((k) => k.startsWith('schools/green-valley/auditLog/')).length, 2);
});

test('other school roles, inactive logins and strangers get no ID (ECO019)', async () => {
  const { db, api } = setup();
  for (const [uid, member] of [['p', { active: true, role: 'principal' }], ['s', { active: true, role: 'student' }], ['x', { active: false, role: 'owner' }]]) {
    school(db, uid, member); await assert.rejects(api.schoolGet(sreq(uid)), { code: 'permission-denied' });
  }
  school(db, 'new', { active: true, role: 'teacher', mustChange: true });
  await assert.rejects(api.schoolGet(sreq('new')), { code: 'failed-precondition' });
  await assert.rejects(api.schoolGet(sreq('stranger')), { code: 'permission-denied' });
  await assert.rejects(api.schoolGet(sreq('p', '../x')), { code: 'invalid-argument' });
  await assert.rejects(api.schoolGet({ data: {} }), { code: 'unauthenticated' });
  assert.ok(![...db.data.keys()].some((k) => k.startsWith('auid')));
});

test('the school app shows the card to owners and teachers (ECO025)', () => {
  assert.match(read('functions/index.js'), /exports\.schoolAuidGet = onCall/);
  assert.match(read('public/index.html'), /id="school-auid-owner"[\s\S]*id="school-auid-teacher"/);
  assert.match(read('public/sign-in.mjs'), /mountSchoolAuidCard/);
  assert.match(read('public/auid-card.mjs'), /schoolAuidGet/);
});
