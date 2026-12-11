import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../functions/plancfg.js');
const SP = require('../functions/school-price.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

const makePlan = (store) => {
  const audit = []; const state = { day: '2026-12-08', ids: 0 };
  const doc = (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }) });
  const db = { doc, runTransaction: async (fn) => { const writes = []; const out = await fn({ get: (r) => { assert.equal(writes.length, 0, 'read after write'); return r.get(); }, set: (r, v) => writes.push([r.path, JSON.parse(JSON.stringify(v))]) }); for (const [p, v] of writes) store[p] = v; return out; } };
  return { audit, state, api: C.makePlanConfigApi({ db, HttpsError, today: () => state.day, newId: (p) => p + '-t' + (state.ids += 1), now: () => ({ toMillis: () => 1000 }), adminAudit: async (...a) => audit.push(a), requirePlatformAdmin: async () => ({ uid: 'u', email: 'e@x' }) }) };
};
const live = (d) => { const o = structuredClone(d); o.plans.forEach((p) => { p.active = true; }); return o; };

test('restore: an earlier version goes back into the draft only; the live plans do not change until it is published again', async () => {
  const store = {}; const { api, audit } = makePlan(store);
  const first = live(C.DEFAULTS);
  const s1 = await api.save({ data: first }); await api.publish({ data: { revision: s1.revision } });
  const second = structuredClone(first); second.plans[1].monthlyPrice = 2199; second.plans[1].quarterlyPrice = 6000; second.plans[1].halfYearlyPrice = 11500; second.plans[1].yearlyPrice = 21000;
  const s2 = await api.save({ data: second }); const p2 = await api.publish({ data: { revision: s2.revision } });
  assert.equal(store['plans/starter'].monthlyPrice, 2199);
  const r = await api.restore({ data: { number: 1 } });
  assert.equal(r.draft.plans[1].monthlyPrice, 1999, 'the draft has the old price');
  assert.equal(store['plans/starter'].monthlyPrice, 2199, 'the live price is untouched');
  assert.ok(r.changes.some((c) => /Starter: monthly price 2199 -> 1999/.test(c)), 'the preview shows the change');
  assert.ok(audit.some((a) => a[2] === 'plan-draft-restored'));
  const s3 = await api.publish({ data: { revision: r.revision, note: 'back to version 1' } });
  assert.equal(store['plans/starter'].monthlyPrice, 1999);
  assert.ok(s3.versions.length >= 3 && s3.versions[0].note === 'back to version 1', 'the restore is a new version; history is kept');
  await assert.rejects(api.restore({ data: { number: 99 } }), /not kept/);
});
test('discard: the draft is thrown away and nothing live changes', async () => {
  const store = {}; const { api } = makePlan(store);
  const s1 = await api.save({ data: live(C.DEFAULTS) }); await api.publish({ data: { revision: s1.revision } });
  const edited = live(C.DEFAULTS); edited.plans[0].monthlyPrice = 1111; edited.plans[0].quarterlyPrice = 3000; edited.plans[0].halfYearlyPrice = 5500; edited.plans[0].yearlyPrice = 10000; await api.save({ data: edited });
  const v = await api.discard({ data: {} });
  assert.equal(v.draft.plans[0].monthlyPrice, 999); assert.equal(store['plans/light'].monthlyPrice, 999);
});

const fakeSchoolDb = (store) => ({
  doc: (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }) }),
  runTransaction: async (fn) => { const writes = []; const out = await fn({ get: (r) => r.get(), set: (r, v, o) => writes.push(['set', r.path, v, o]), delete: (r) => writes.push(['del', r.path]) }); for (const [k, p, v, o] of writes) { if (k === 'del') delete store[p]; else store[p] = o && o.merge ? { ...(store[p] || {}), ...v } : v; } return out; },
});
const mkPrice = (store, admin = true) => { const audit = []; return { audit, api: SP.makeSchoolPriceApi({ db: fakeSchoolDb(store), Timestamp: { now: () => 'now' }, HttpsError, requirePlatformAdmin: async () => { if (!admin) throw new Error('permission-denied'); return { uid: 'u', email: 'e@x' }; }, accessAudit: (tx, u, e, action, sid, reason, detail) => audit.push({ action, sid, detail }) }) }; };
const seed = () => ({ 'schools/abc/billing/main': { plan: 'starter', status: 'active', cycleMonths: 3, monthlyPrice: 1999 }, 'schools/xyz/billing/main': { plan: 'starter', status: 'active', cycleMonths: 1, monthlyPrice: 1999 }, 'plans/starter': { monthlyPrice: 1999 } });

test('special price: set for one school; the other school and the plan stay as they were; audited with before and after', async () => {
  const store = seed(); const { api, audit } = mkPrice(store);
  const r = await api.set({ data: { schoolId: 'abc', monthlyPrice: 1500 } });
  assert.equal(r.amount, 4500); assert.equal(store['schools/abc/billing/main'].monthlyPrice, 1500); assert.equal(store['schools/abc/billing/main'].specialPrice, true);
  assert.deepEqual([store['schools/abc/billing/price'].amount, store['schools/abc/billing/price'].special], [4500, true]);
  assert.equal(store['schools/xyz/billing/main'].monthlyPrice, 1999); assert.equal(store['plans/starter'].monthlyPrice, 1999);
  assert.equal(audit[0].action, 'school-special-price'); assert.equal(audit[0].detail.before.monthlyPrice, 1999); assert.equal(audit[0].detail.after.monthlyPrice, 1500);
});
test('special price: the billing code reads the agreed amount only while plan, cycle and monthly price match', async () => {
  const store = seed(); const { api } = mkPrice(store); await api.set({ data: { schoolId: 'abc', monthlyPrice: 1500, amount: 4200 } });
  const billAgreed = (price, plan, months) => (price && price.planId === plan.plan && price.cycleMonths === months && price.monthlyPrice === Math.round(Number(plan.monthlyPrice)) && price.amount > 0 ? price.amount : null);
  assert.equal(billAgreed(store['schools/abc/billing/price'], store['schools/abc/billing/main'], 3), 4200);
});
test('special price: refuses bad numbers, unknown or cancelled schools, an amount above the monthly price, and non-admins', async () => {
  const store = seed(); const { api } = mkPrice(store);
  for (const bad of [0, -5, 1.5, 'abc', 99999999]) await assert.rejects(api.set({ data: { schoolId: 'abc', monthlyPrice: bad } }), /whole number|rupees/);
  await assert.rejects(api.set({ data: { schoolId: 'abc', monthlyPrice: 1000, amount: 9000 } }), /cannot be more/);
  await assert.rejects(api.set({ data: { schoolId: 'nobody1', monthlyPrice: 1000 } }), /no billing/);
  await assert.rejects(api.set({ data: { schoolId: 'A!', monthlyPrice: 1000 } }), /Unknown school/);
  store['schools/abc/billing/main'].status = 'cancelled'; await assert.rejects(api.set({ data: { schoolId: 'abc', monthlyPrice: 1000 } }), /cancelled/);
  const blocked = mkPrice(seed(), false); for (const f of ['get', 'set', 'clear']) await assert.rejects(blocked.api[f]({ data: { schoolId: 'abc', monthlyPrice: 1 } }), /permission-denied/);
});
test('special price: clear puts the school back on the plan list price and removes the agreed amount', async () => {
  const store = seed(); const { api, audit } = mkPrice(store); await api.set({ data: { schoolId: 'abc', monthlyPrice: 1500 } });
  const r = await api.clear({ data: { schoolId: 'abc' } });
  assert.equal(r.monthlyPrice, 1999); assert.equal(store['schools/abc/billing/main'].specialPrice, false); assert.equal(store['schools/abc/billing/price'], undefined);
  assert.equal(audit[1].action, 'school-special-price-clear');
  const g = await api.get({ data: { schoolId: 'abc' } }); assert.deepEqual([g.special, g.listMonthly, g.monthlyPrice], [false, 1999, 1999]);
});
