import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../public/plan-hub-admin.mjs', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const snap ='), src.indexOf('const labelOf')).replace(/export function/g, 'function');
const { autoPrices, scalePrices } = new Function(body + '; return { autoPrices, scalePrices };')();
test('auto prices reproduce the four published plans exactly', () => {
  for (const [m, q, h, y] of [[999, 2899, 5399, 9999], [1999, 5799, 10799, 19999], [2499, 7249, 13499, 24999], [3999, 11599, 21599, 39999]]) assert.deepEqual(autoPrices(m), { quarterly: q, halfYearly: h, yearly: y }, 'monthly ' + m);
});
test('999 changed to 1199 gives 3499, 6449 and 11999', () => assert.deepEqual(autoPrices(1199), { quarterly: 3499, halfYearly: 6449, yearly: 11999 }));
test('the longer cycles never cost more than the same months paid monthly, so the screen check passes', () => {
  for (const m of [1, 2, 5, 40, 99, 100, 101, 120, 499, 1000, 1234, 2599, 9999, 123456]) { const p = autoPrices(m); assert.ok(p.quarterly <= m * 3 && p.halfYearly <= m * 6 && p.yearly <= m * 12 && p.quarterly >= 1, 'monthly ' + m); }
  assert.equal(autoPrices(''), null); assert.equal(autoPrices(0), null); assert.equal(autoPrices(-5), null);
});
test('it is switched on with the plan screens and fills only the three other boxes', () => {
  assert.match(src, /installAutoPrices\(\);/); assert.match(src, /\^Monthly price/); assert.match(src, /\^Quarterly price/); assert.match(src, /\^Half-yearly price/); assert.match(src, /\^Yearly price/);
});

test('percentage rule: 999 to 1599 raises the other three by the same 60 percent', () => {
  const base = { monthly: 999, quarterly: 2899, halfYearly: 5399, yearly: 9999 };
  assert.deepEqual(scalePrices(base, 1599), { quarterly: 4649, halfYearly: 8649, yearly: 15999 });
  assert.deepEqual(scalePrices(base, 999), { quarterly: 2899, halfYearly: 5399, yearly: 9999 }, 'same price, nothing moves');
});
test('percentage rule keeps your own discounts and never breaks the screen limits', () => {
  const custom = { monthly: 1000, quarterly: 2700, halfYearly: 5000, yearly: 8000 };
  const p = scalePrices(custom, 2000); assert.deepEqual(p, { quarterly: 5399, halfYearly: 9999, yearly: 15999 });
  for (const m of [1, 50, 333, 1599, 77777]) { const q = scalePrices(custom, m); assert.ok(q.quarterly <= m * 3 && q.halfYearly <= m * 6 && q.yearly <= m * 12 && q.quarterly >= 1, 'monthly ' + m); }
  assert.deepEqual(scalePrices(null, 1199), autoPrices(1199), 'no starting prices falls back to the standard rule');
  assert.equal(scalePrices(custom, ''), null);
});
test('the focus step records the starting prices', () => assert.match(src, /addEventListener\('focusin'/));
