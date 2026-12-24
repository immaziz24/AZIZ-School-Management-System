// Pricing roadmap, Phase 04: the public pricing page, what the server shows on it, and the sign-up handoff.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../functions/plancfg.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const { cardFacts } = await import('../public/site/pricing.js');

class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const make = (store = {}) => {
  const doc = (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }) });
  const db = { doc, runTransaction: async (fn) => { const w = []; const out = await fn({ get: (r) => r.get(), set: (r, v) => w.push([r.path, JSON.parse(JSON.stringify(v))]) }); for (const [p, v] of w) store[p] = v; return out; } };
  let n = 0;
  const api = C.makePlanConfigApi({ db, HttpsError, today: () => '2026-12-09', newId: (p) => p + '-t' + (n += 1), now: () => ({ toMillis: () => 1 }), adminAudit: async () => {}, requirePlatformAdmin: async () => ({ uid: 'u', email: 'e' }) });
  return { api, store };
};
const publish = async (api, change) => {
  const d = structuredClone(C.DEFAULTS); d.plans.forEach((p) => { p.active = true; }); change?.(d);
  const saved = await api.save({ data: d });
  await api.publish({ data: { revision: saved.revision } });
};

test('pricing page: nothing is shown before publishing, and a draft stays private', async () => {
  const { api } = make();
  await api.save({ data: C.DEFAULTS });
  assert.deepEqual((await api.publicView()).plans, []);
  await publish(api);
  const d = structuredClone(C.DEFAULTS); d.plans[0].monthlyPrice = 1; d.plans[0].quarterlyPrice = 1; d.plans[0].halfYearlyPrice = 1; d.plans[0].yearlyPrice = 1; d.plans[0].name = 'Secret';
  await api.save({ data: d });
  const view = await api.publicView();
  assert.equal(view.plans[0].monthlyPrice, 999); assert.doesNotMatch(JSON.stringify(view), /Secret|setBy|publishedBy|historyId/);
});

test('pricing page: only switched-on plans, with the badge, and no feature list unless the owner turns it on', async () => {
  const { api } = make();
  await publish(api, (d) => { d.plans[3].active = false; });
  const v = await api.publicView();
  assert.deepEqual(v.plans.map((p) => p.id), ['light', 'starter', 'elite']); assert.equal(v.recommended, 'elite'); assert.equal(v.badge, 'Recommended');
  assert.deepEqual(v.features, []); assert.equal(v.plans[0].featureCount, 0); assert.equal(v.plans[0].portals, false); assert.equal(v.plans[2].supportTier, 'Priority');
});

test('pricing page: the feature list leaves out features marked not ready', async () => {
  const { api } = make();
  await publish(api, (d) => { d.showFeatures = true; d.notReady = '1, 158'; });
  const v = await api.publicView();
  assert.equal(v.features.length, 156); assert.ok(!v.features.some((f) => f.id === 1 || f.id === 158)); assert.equal(v.plans[3].featureCount, 156);
});

test('pricing page: the server feature names match the one registry', () => {
  const rows = read('docs/feature-registry-158.csv').trim().split('\n').slice(1);
  const names = require('../functions/feature-names.json').names;
  assert.equal(names.length, 158);
  rows.forEach((line, i) => assert.equal(line.slice(line.indexOf(',') + 1).replace(/^"|"$/g, '').replaceAll('""', '"'), names[i]));
});

test('pricing page: each card shows the charge, the monthly equivalent, savings, setup and first year', async () => {
  const { api } = make();
  await publish(api);
  const light = (await api.publicView()).plans[0];
  assert.deepEqual(cardFacts(light, 'Yearly'), { price: '₹9,999', per: ' / year', monthly: 'Works out to ₹833 a month', savings: 'You save ₹1,989 against monthly',
    setup: 'Setup fee ₹3,999, one time', firstYear: 'First year with setup: ₹13,998', link: '/contact?topic=demo&plan=light&cycle=Yearly' });
  assert.equal(cardFacts(light, 'Monthly').savings, '');
});

test('pricing page: a new trial school records its choice, priced by the server', async () => {
  const { api, store } = make({ 'schools/s/billing/main': { status: 'trial', plan: 'trial' } });
  await publish(api);
  const src = read('functions/index.js');
  const { buildQuote } = new Function(src.slice(src.indexOf('// --- registration rules begin'), src.indexOf('// --- registration rules end')) + '\nreturn { buildQuote };')();
  const out = await api.choose('s', { planId: 'elite', cycle: 'Half-yearly', amount: 1 }, buildQuote);
  assert.equal(out.amount, 13499); assert.equal(store['schools/s/billing/price'].cycleMonths, 6); assert.equal(store['schools/s/billing/price'].planId, 'elite');
  await assert.rejects(api.choose('s', { planId: 'gold', cycle: 'Yearly' }, buildQuote), /Unknown/);
  store['schools/s/billing/main'].status = 'active';
  await assert.rejects(api.choose('s', { planId: 'elite', cycle: 'Yearly' }, buildQuote), /trial/);
});

test('pricing page: no sample prices or contact details, and it is wired up', () => {
  const page = read('public/site/pricing.html');
  assert.doesNotMatch(page, /Sample Street|example-saas|4,999|Basic|Premium plans/);
  assert.match(page, /pricing\.js/); assert.match(read('.htaccess'), /pricing\\\.js/); assert.doesNotMatch(read('public/site/pricing.js'), /innerHTML|insertAdjacentHTML/);
  assert.match(read('public/platform.mjs'), /schoolPlanChoose/); assert.match(read('functions/index.js'), /exports\.publicPlans = onCall/);
});
