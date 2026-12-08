import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../functions/plancfg.js');
const map = require('../functions/plan-features.json');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const make = ({ admin = true, store = {} } = {}) => {
  const audit = []; const state = { day: '2026-12-08', ids: 0 };
  const doc = (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }) });
  const db = {
    doc,
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: (r) => { assert.equal(writes.length, 0, 'read after write'); return r.get(); }, set: (r, v) => writes.push([r.path, JSON.parse(JSON.stringify(v))]) });
      for (const [path, v] of writes) store[path] = v;
      return out;
    },
  };
  const api = C.makePlanConfigApi({ db, HttpsError, today: () => state.day, newId: (p) => p + '-test' + (state.ids += 1), now: () => ({ toMillis: () => 1000 }), adminAudit: async (...a) => audit.push(a),
    requirePlatformAdmin: async () => { if (!admin) throw new Error('permission-denied'); return { uid: 'u', email: 'e@x' }; } });
  return { api, store, audit, state };
};
const draftWith = (change) => { const d = structuredClone(C.DEFAULTS); change(d); return d; };

test('plan setup: four stable plans with the owner prices, Elite recommended, all switched off', async () => {
  const { api } = make();
  const v = await api.get({});
  assert.deepEqual(v.draft.plans.map((p) => [p.id, p.monthlyPrice, p.setupFee, p.active]), [['light', 999, 3999, false], ['starter', 1999, 8999, false], ['elite', 2499, 19999, false], ['growth', 3999, 49999, false]]);
  assert.equal(v.draft.recommended, 'elite'); assert.deepEqual(v.problems, []); assert.equal(v.changes.length, 5);
});

test('plan setup: feature counts come from the 158 list', () => {
  assert.deepEqual(C.featureCounts(), { light: 45, starter: 70, elite: 136, growth: 158 });
  const ids = read('docs/feature-registry-158.csv').trim().split(/\r?\n/).slice(1).map((l) => Number(l.split(',')[0]));
  assert.equal(ids.length, 158);
  const used = [...map.light, ...map.starter, ...map.growth];
  assert.equal(new Set(used).size, used.length); assert.ok(used.every((n) => ids.includes(n)));
});

test('plan setup: only the platform administrator, and a bad draft is refused', async () => {
  const blocked = make({ admin: false });
  for (const f of ['get', 'save', 'publish']) await assert.rejects(blocked.api[f]({ data: {} }), /permission-denied/);
  const { api, store } = make();
  await assert.rejects(api.save({ data: draftWith((d) => { d.plans[0].monthlyPrice = -1; }) }), /monthly price/);
  await assert.rejects(api.save({ data: draftWith((d) => { d.plans[0].order = 2; }) }), /Display order/);
  await assert.rejects(api.save({ data: draftWith((d) => { d.plans[1].yearlyPrice = 999999; }) }), /more than 12 months/);
  assert.deepEqual(store, {});
});

test('plan setup: saving a draft changes no plan; publishing does, and no school price changes', async () => {
  const school = { monthlyPrice: 500, plan: 'elite' };
  const { api, store, audit } = make({ store: { 'schools/s1/billing/main': structuredClone(school), 'plans/elite': { name: 'Elite', monthlyPrice: 2000, yearlyPrice: 20000, setupFee: 0, studentLimit: 1, staffLimit: 1, storageMb: 1, features: ['kept'], active: true, historyId: 'H-old1' } } });
  const saved = await api.save({ data: C.DEFAULTS });
  assert.equal(store['plans/elite'].monthlyPrice, 2000); assert.equal(store['plans/light'], undefined);
  await assert.rejects(api.publish({ data: { revision: 99 } }), /Preview it again/);
  await assert.rejects(api.publish({ data: { revision: saved.revision, effectiveFrom: '2026-01-01' } }), /today or later/);
  const out = await api.publish({ data: { revision: saved.revision } });
  assert.equal(store['plans/elite'].monthlyPrice, 2499); assert.deepEqual(store['plans/elite'].features, ['kept']);
  assert.equal(store['plans/light'].active, false); assert.equal(store['planHistory/' + store['plans/light'].historyId].monthlyPrice, 999);
  assert.deepEqual(Object.keys(store['plans/light']).sort(), ['active', 'features', 'halfYearlyPrice', 'historyId', 'monthlyPrice', 'name', 'quarterlyPrice', 'setupFee', 'staffLimit', 'storageMb', 'studentLimit', 'yearlyPrice']);
  assert.deepEqual(store['schools/s1/billing/main'], school);
  assert.equal(out.versions[0].state, 'live'); assert.deepEqual(out.changes, []); assert.equal(audit.length, 2);
});

test('plan setup: a later start date waits, then goes live on that day', async () => {
  const { api, store, state } = make();
  const saved = await api.save({ data: C.DEFAULTS });
  await api.publish({ data: { revision: saved.revision, effectiveFrom: '2027-01-01' } });
  assert.equal(store['plans/light'], undefined); assert.equal(await api.applyDue(), 0);
  state.day = '2027-01-01';
  assert.equal(await api.applyDue(), 1); assert.equal(store['plans/light'].monthlyPrice, 999); assert.equal(await api.applyDue(), 0);
});

test('plan setup: the screen, the server and the website are wired together', () => {
  const index = read('functions/index.js'); const screen = read('public/plan-config-admin.mjs');
  for (const f of ['adminPlanConfigGet', 'adminPlanConfigSave', 'adminPlanConfigPublish']) { assert.match(index, new RegExp('exports\\.' + f + ' = onCall')); assert.match(screen, new RegExp(f)); }
  assert.match(index, /exports\.planConfigApply = onSchedule/);
  assert.match(read('public/admin.mjs'), /plan-config-admin\.mjs/); assert.match(read('.htaccess'), /plan-config-admin\\\.mjs/); assert.doesNotMatch(screen, /innerHTML|insertAdjacentHTML/);
});
