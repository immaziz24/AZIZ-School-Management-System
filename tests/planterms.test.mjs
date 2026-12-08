import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const T = require('../functions/terms.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

const make = (admin = true) => {
  const store = {}; const audit = [];
  const db = { doc: (path) => ({ get: async () => ({ exists: path in store, data: () => store[path] }), set: async (v) => { store[path] = v; } }) };
  const api = T.makeTermsApi({ db, now: () => 'now', adminAudit: async (...a) => audit.push(a), requirePlatformAdmin: async () => { if (!admin) throw new Error('permission-denied'); return { uid: 'u', email: 'e' }; } });
  return { api, store, audit };
};

test('plan details: only the platform administrator can read or save', async () => {
  const { api, store } = make(false);
  await assert.rejects(api.get({}), /permission-denied/);
  await assert.rejects(api.save({ data: { common: { gst: 'x' } } }), /permission-denied/);
  assert.deepEqual(store, {});
});

test('plan details: saved text comes back, unknown fields are dropped, long text is cut', async () => {
  const { api, store, audit } = make();
  await api.save({ data: { common: { gst: ' 18% extra ', refunds: 'a'.repeat(5000), hack: 'x' }, plans: { elite: { quarterlyPrice: 7249 }, other: { quarterlyPrice: 1 } } } });
  const got = await api.get({});
  assert.equal(got.common.gst, '18% extra'); assert.equal(got.common.refunds.length, 1000); assert.equal(got.plans.elite.quarterlyPrice, '7249');
  assert.equal(got.common.hack, undefined); assert.equal(got.plans.other, undefined); assert.equal(audit.length, 1);
  assert.deepEqual(Object.keys(store), ['platformConfig/commercialTerms']);
});

test('plan details: the screen, the server and the website are wired together', () => {
  const index = read('functions/index.js'); const screen = read('public/plan-terms-admin.mjs'); const admin = read('public/admin.mjs');
  for (const f of ['adminCommercialTermsGet', 'adminCommercialTermsSave']) { assert.match(index, new RegExp('exports\\.' + f + ' = onCall')); assert.match(screen, new RegExp(f)); }
  for (const k of [...T.PLAN_KEYS, ...T.COMMON_KEYS]) assert.match(screen, new RegExp("\\['" + k + "'"));
  assert.match(admin, /plan-terms-admin\.mjs/); assert.match(read('.htaccess'), /plan-terms-admin\\\.mjs/); assert.doesNotMatch(screen, /innerHTML|insertAdjacentHTML/);
  assert.match(admin, /active: false, historyId/);
});
