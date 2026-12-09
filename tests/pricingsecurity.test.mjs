// Pricing roadmap, Phase 10: only the Super Admin can reach commercial settings; tampering and duplicate payments change nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const C = require('../functions/plancfg.js');
const src = read('functions/index.js');
const between = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const touched = [];
const trap = new Proxy({}, { get: (_, name) => { touched.push(String(name)); throw new Error('database used: ' + String(name)); } });
const deny = async () => { throw new HttpsError('permission-denied', 'Only the platform administrator can do this.'); };
const base = { db: trap, requirePlatformAdmin: deny, adminAudit: async () => { throw new Error('audit'); }, today: () => '2026-12-09', now: () => 1, newId: (p) => p + '-X', HttpsError };

test('every Super Admin pricing function stops a non-admin before it reads or writes anything', async () => {
  const apis = {
    plans: [C.makePlanConfigApi(base), ['get', 'save', 'publish']],
    terms: [require('../functions/terms.js').makeTermsApi(base), ['get', 'save']],
    setup: [require('../functions/setup.js').makeSetupApi(base), ['list', 'get', 'save']],
    addons: [require('../functions/addons.js').makeAddonApi(base), ['list', 'setPrices', 'get', 'quote', 'apply', 'end']],
    revenue: [require('../functions/pricingrev.js').makeRevenueApi(base), ['get', 'export']],
  };
  let checked = 0;
  for (const [name, [api, methods]] of Object.entries(apis)) {
    for (const method of methods) {
      await assert.rejects(api[method]({ auth: { uid: 'school-owner' }, data: { schoolId: 'abc', plan: 'elite', prices: { students: 1 }, items: [{ key: 'domain' }] } }), (e) => e.code === 'permission-denied', name + '.' + method);
      checked += 1;
    }
  }
  assert.equal(checked, 16); assert.deepEqual(touched, []);
});

test('no new pricing collection can be read or written from a browser', () => {
  const rules = read('firestore.rules');
  for (const name of ['setupProjects', 'serviceAddons', 'addonPrices', 'commercialTerms']) assert.equal(rules.includes('match /' + name), false, name + ' must have no browser rule');
  const estimate = Math.round(rules.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').length * 1.74);
  assert.ok(estimate < 252000, 'rules size estimate ' + estimate);
});

test('a school cannot choose its own price: the server uses the published plan whatever the browser sends', async () => {
  const store = { 'plans/light': { ...C.DEFAULTS.plans.find((p) => p.id === 'light'), active: true }, 'schools/s/billing/main': { status: 'trial' } };
  const db = { doc: (path) => ({ get: async () => ({ exists: path in store, data: () => store[path] }) }), runTransaction: async (fn) => fn({ set: (r, v) => { store[r.path] = v; } }) };
  const withPath = { doc: (path) => ({ ...db.doc(path), path }), runTransaction: db.runTransaction };
  const Q = new Function(between('// --- registration rules begin', '// --- registration rules end') + '\nreturn { buildQuote };')();
  const api = C.makePlanConfigApi({ ...base, db: withPath });
  const out = await api.choose('s', { planId: 'light', cycle: 'Yearly', amount: 1, price: 1, monthlyPrice: 1, discountPercent: 99 }, Q.buildQuote);
  assert.equal(out.amount, 9999);
  assert.equal(store['schools/s/billing/price'].amount, 9999);
  assert.equal(store['schools/s/billing/price'].discountPercent, 0);
  await assert.rejects(api.choose('s', { planId: 'enterprise', cycle: 'Yearly' }, Q.buildQuote), /Unknown plan/);
  await assert.rejects(api.choose('s', { planId: 'light', cycle: 'weekly' }, Q.buildQuote), /Unknown plan or billing cycle/);
  store['schools/s/billing/main'] = { status: 'active' };
  await assert.rejects(api.choose('s', { planId: 'light', cycle: 'Yearly' }, Q.buildQuote), /trial/);
});

// The webhook handler, taken from index.js. The same Razorpay payment sent twice must count once, even when a second invoice is owing.
const handlerSrc = between('async function applyAutopayEvent', '// Razorpay posts here');
function world() {
  const store = { 'schools/s/billing/autopay': { subscriptionId: 'sub1', amountInr: 1000, status: 'active' }, 'schools/s/invoices/INV-AUTO-2026-11': { amount: 1000, status: 'overdue', dueOn: '2026-11-10' }, 'schools/s/invoices/INV-AUTO-2026-12': { amount: 1000, status: 'due', dueOn: '2026-12-10' } };
  const doc = (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }), update: async (v) => { const next = { ...store[path] }; for (const [k, x] of Object.entries(v)) next[k] = x && x.union ? [...(next[k] || []), ...x.union.filter((y) => !(next[k] || []).includes(y))] : x; store[path] = next; }, collection: (n) => ({ doc: (id) => doc(path + '/' + n + '/' + id) }) });
  const db = {
    doc,
    collection: (path) => ({ where: () => ({ get: async () => ({ docs: Object.keys(store).filter((k) => k.startsWith(path + '/') && ['due', 'overdue'].includes(store[k].status)).map((k) => ({ id: k.split('/').pop(), data: () => structuredClone(store[k]) })) }) }) }),
    runTransaction: async (fn) => {
      const writes = [];
      const out = await fn({ get: (r) => r.get(), update: (r, v) => writes.push(() => r.update(v)), create: (r, v) => writes.push(() => { if (r.path in store) throw new Error('exists'); store[r.path] = v; }) });
      writes.forEach((w) => w()); return out;
    },
  };
  const FieldValue = { serverTimestamp: () => 'now', increment: (n) => n, arrayUnion: (...v) => ({ union: v }), delete: () => undefined };
  const apply = new Function('db', 'ap', 'FieldValue', 'logger', 'todayIST', handlerSrc + '\nreturn applyAutopayEvent;')(db, require('../functions/autopay.js'), FieldValue, { warn() {} }, () => '2026-12-09');
  return { store, apply };
}

test('a payment sent twice is counted once, and a second owing invoice is not paid by the repeat', async () => {
  const w = world();
  const event = { type: 'charged', schoolId: 's', subscriptionId: 'sub1', paymentId: 'pay_ABC', amountInr: 1000 };
  await w.apply(event); await w.apply(event);
  assert.equal(w.store['schools/s/invoices/INV-AUTO-2026-11'].status, 'paid');
  assert.equal(w.store['schools/s/invoices/INV-AUTO-2026-12'].status, 'due');
  await w.apply({ ...event, paymentId: 'pay_DEF' });
  assert.equal(w.store['schools/s/invoices/INV-AUTO-2026-12'].status, 'paid');
});
