import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../public/plan-hub-admin.mjs', import.meta.url), 'utf8');
const body = src.slice(src.indexOf('const snap ='), src.indexOf('const labelOf'));
const autoPrices = new Function(body.replace('export function autoPrices', 'function autoPrices') + '; return autoPrices;')();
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
