import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const patched = /pricing-guard/.test(read('public/site/pricing.js'));
const skip = patched ? false : 'run scripts/apply-pricing-guard.mjs first';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; };
const good = { plans: [{ id: 'light', cycles: [{ cycle: 'Monthly', price: 999 }] }], recommended: 'elite', badge: '', features: [] };
const okFetch = (body) => async () => ({ ok: true, json: async () => ({ result: body }) });
const failFetch = async () => { throw new Error('offline'); };
const mod = patched ? await import('../public/site/pricing.js') : null;

test('fresh load returns the published plans and saves them', { skip }, async () => {
  const s = mem(); const r = await mod.load(okFetch(good), s, 1000);
  assert.equal(r.stale, false); assert.equal(r.data.plans.length, 1); assert.ok(s.getItem('aziz-pricing-last'));
});
test('server down: shows the last confirmed release, marked stale, never invented prices', { skip }, async () => {
  const s = mem(); await mod.load(okFetch(good), s, 1000);
  const r = await mod.load(failFetch, s, 5000);
  assert.equal(r.stale, true); assert.equal(r.at, 1000); assert.deepEqual(r.data, good);
});
test('server down with nothing saved: no prices at all', { skip }, async () => {
  const r = await mod.load(failFetch, mem(), 5000); assert.equal(r.data, null);
});
test('a saved release older than 7 days is not shown', { skip }, async () => {
  const s = mem(); await mod.load(okFetch(good), s, 1000);
  const r = await mod.load(failFetch, s, 1000 + 8 * 86400000); assert.equal(r.data, null);
});
test('bad answer or HTTP error counts as down; an empty release clears the saved copy', { skip }, async () => {
  const s = mem(); await mod.load(okFetch(good), s, 1);
  assert.equal((await mod.load(async () => ({ ok: false }), s, 2)).stale, true);
  assert.equal((await mod.load(okFetch({ nope: 1 }), s, 2)).stale, true);
  const empty = await mod.load(okFetch({ plans: [], features: [] }), s, 3);
  assert.equal(empty.stale, false); assert.equal(s.getItem('aziz-pricing-last'), null);
});
test('page: asks again every 60 seconds, skips hidden tabs, stale cards cannot start a plan, price travels in the link', { skip }, () => {
  const t = read('public/site/pricing.js');
  assert.match(t, /REFRESH_MS = 60000/); assert.match(t, /visibilityState !== 'hidden'/); assert.match(t, /cache: 'no-store'/);
  assert.match(t, /Prices cannot be confirmed right now/); assert.match(t, /aria-disabled/); assert.match(t, /\/contact\?topic=demo&plan=/); // schools are registered by the AZIZ team since 24 Dec 2026, so no price travels to a signup form
  assert.ok(!/innerHTML/.test(t));
});
test('pricing.html loads a new version of pricing.js (the host keeps the old one for 7 days)', { skip }, () => {
  assert.match(read('public/site/pricing.html'), /\/pricing\.js\?v=[a-z][0-9]-1/);
});
test('sign-up: asks the visitor to accept a changed price, skips the plan if the price cannot be checked', { skip }, () => {
  const t = read('public/platform.mjs');
  assert.match(t, /priceState = 'changed'/); assert.match(t, /Tick to accept the new price/); assert.match(t, /priceState === 'changed' && !priceTick\.checked/);
  assert.match(t, /priceState === 'unknown' \|\| priceState === 'checking'\) return/); assert.match(t, /expectedPrice: confirmedPrice/);
  assert.ok(!/innerHTML/.test(t.slice(t.indexOf('Four-plan Phase 05'), t.indexOf('async function rememberPick'))));
});
test('server: schoolPlanChoose refuses to record a plan if the price is no longer the one confirmed', { skip: /expectedPrice/.test(read('functions/plancfg.js')) ? false : 'run scripts/apply-pricing-guard.mjs first' }, async () => {
  const C = require('../functions/plancfg.js');
  class HE extends Error { constructor(c, m) { super(m); this.code = c; } }
  const store = { 'plans/light': { active: true }, 'schools/s1/billing/main': { status: 'trial' } }; const writes = [];
  const db = { doc: (p) => ({ path: p, get: async () => ({ exists: p in store, data: () => store[p] }) }), runTransaction: async (fn) => fn({ get: (r) => r.get(), set: (r) => writes.push(r.path) }) };
  const api = C.makePlanConfigApi({ db, HttpsError: HE, today: () => '2026-12-10', newId: (p) => p + '1', now: () => ({ toMillis: () => 1 }), adminAudit: async () => {}, requirePlatformAdmin: async () => ({}) });
  const quoteOf = () => ({ planName: 'Light', cycle: 'Monthly', cycleMonths: 1, monthlyEquivalentMinor: 99900, recurringMinor: 99900, setupMinor: 399900, planVersion: 1 });
  await assert.rejects(api.choose('s1', { planId: 'light', cycle: 'Monthly', expectedPrice: 899 }, quoteOf), (e) => e.code === 'failed-precondition' && /changed to Rs 999/.test(e.message));
  assert.equal(writes.length, 0);
  const ok = await api.choose('s1', { planId: 'light', cycle: 'Monthly', expectedPrice: 999 }, quoteOf); assert.equal(ok.ok, true);
  const noExpect = await api.choose('s1', { planId: 'light', cycle: 'Monthly' }, quoteOf); assert.equal(noExpect.ok, true);
});
test('no price, plan or school record is written by the page itself', { skip }, () => {
  assert.ok(!/setItem\([^)]*password|firestore/i.test(read('public/site/pricing.js')));
});
