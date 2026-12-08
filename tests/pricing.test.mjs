// Pricing roadmap, Phase 03: the four billing cycles, quotes, agreed prices and invoices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../functions/plancfg.js');
const ap = require('../functions/autopay.js');
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const between = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
const Q = new Function(between('// --- registration rules begin', '// --- registration rules end') + '\nreturn { buildQuote, BILLING_CYCLES };')();
const jobSrc = between('const addMonths = ', 'async function billingRun');
const S = new Function(between('// --- schedule rules begin', '// --- schedule rules end') + '\nreturn { schListPrice, schCycle };')();

const APPROVED = { light: [999, 2899, 5399, 9999, 3999], starter: [1999, 5799, 10799, 19999, 8999], elite: [2499, 7249, 13499, 24999, 19999], growth: [3999, 11599, 21599, 39999, 49999] };
const plans = Object.fromEntries(C.DEFAULTS.plans.map((p) => [p.id, p]));

test('pricing: all 16 subscription prices and 4 setup fees match the proposal, and quotes use them', () => {
  for (const [id, [m, q, h, y, setup]] of Object.entries(APPROVED)) {
    const p = plans[id];
    assert.deepEqual([p.monthlyPrice, p.quarterlyPrice, p.halfYearlyPrice, p.yearlyPrice, p.setupFee], [m, q, h, y, setup]);
    Q.BILLING_CYCLES.forEach((cycle, i) => {
      const quote = Q.buildQuote(p, id, { billingCycle: cycle, trialEnabled: 'No' });
      assert.equal(quote.recurringMinor, [m, q, h, y][i] * 100); assert.equal(quote.renewalMinor, quote.recurringMinor);
      assert.equal(quote.dueNowMinor, quote.recurringMinor + setup * 100);
    });
  }
});

test('pricing: savings and first-year totals match the proposal', () => {
  const savings = (id) => C.totals(plans[id]).slice(1).map((t) => t.savings);
  assert.deepEqual(savings('light'), [98, 595, 1989]); assert.deepEqual(savings('starter'), [198, 1195, 3989]);
  assert.deepEqual(savings('elite'), [248, 1495, 4989]); assert.deepEqual(savings('growth'), [398, 2395, 7989]);
  assert.deepEqual(Object.keys(APPROVED).map((id) => C.totals(plans[id])[3].firstYear), [13998, 28998, 44998, 89998]);
  assert.equal(Q.buildQuote(plans.light, 'light', { billingCycle: 'Yearly' }).firstYearMinor, 1399800);
  assert.equal(Q.buildQuote(plans.light, 'light', { billingCycle: 'Quarterly' }).firstYearMinor, (4 * 2899 + 3999) * 100);
});

test('pricing: a discounted amount is a whole number of rupees', () => {
  const q = Q.buildQuote(plans.light, 'light', { billingCycle: 'Quarterly', discountPercent: '7' });
  assert.equal(q.recurringMinor % 100, 0); assert.equal(q.listMinor - q.discountMinor, q.recurringMinor);
});

const invoiceFor = async (billing, price) => {
  const store = { 'schools/s/billing/main': { plan: 'light', status: 'active', autoBilling: true, renewsOn: '2026-12-10', ...billing }, ...(price ? { 'schools/s/billing/price': price } : {}) };
  let made = null;
  const db = {
    doc: (path) => ({ get: async () => ({ exists: path in store, data: () => store[path] }), update: async () => {} }),
    collection: () => ({ doc: () => ({ get: async () => ({ exists: false }), create: async (v) => { made = v; } }), where: () => ({ get: async () => ({ docs: [] }) }) }),
  };
  await new Function('db', jobSrc + '\nreturn billSchool;')(db)('s', '2026-12-08');
  return made.amount;
};

test('pricing: a yearly Light school is invoiced Rs 9999, not 12 months of a rounded price', async () => {
  const price = { planId: 'light', cycleMonths: 12, monthlyPrice: 833, amount: 9999 };
  assert.equal(await invoiceFor({ monthlyPrice: 833, cycleMonths: 12 }, price), 9999);
  assert.equal(await invoiceFor({ monthlyPrice: 900, cycleMonths: 6 }, { ...price, cycleMonths: 6, monthlyPrice: 900, amount: 5399 }), 5399);
  // If the price or plan is changed afterwards, the old agreed amount no longer applies.
  assert.equal(await invoiceFor({ monthlyPrice: 1000, cycleMonths: 12 }, price), 12000);
  assert.equal(await invoiceFor({ plan: 'elite', monthlyPrice: 833, cycleMonths: 12 }, price), 9996);
  assert.equal(await invoiceFor({ monthlyPrice: 999 }, null), 999);
});

test('pricing: the list price record and card renewal use the cycle offer', () => {
  assert.deepEqual(S.schListPrice('light', plans.light, 6), { planId: 'light', cycleMonths: 6, monthlyPrice: 999, amount: 5399, discountPercent: 0, planVersion: '' });
  assert.equal(S.schCycle(6), 6);
  const p = ap.planBody({ status: 'active', autoBilling: true, monthlyPrice: 900, cycleMonths: 6 }, 'x', 5399);
  assert.equal(p.amountInr, 5399); assert.equal(p.body.interval, 6); assert.equal(ap.totalCount(6), 20);
});

test('pricing: the billing record only gets fields the browser rule allows, and each purchase is kept', () => {
  assert.doesNotMatch(src, /intendedPlan: planId|billingCycle: quote\.cycle/);
  assert.match(src, /'quote-' \+ newEventId\('Q'\)/);
});
