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
