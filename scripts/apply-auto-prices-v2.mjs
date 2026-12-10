// Auto prices on the plan screens: change the monthly price and the other three cycles move by the same percentage.
// Run from the project folder: node scripts\apply-auto-prices-v2.mjs  (safe to run again; it also upgrades the first version)
import fs from 'node:fs';
const file = 'public/plan-hub-admin.mjs';
if (!fs.existsSync(file)) { console.error('Run this from the project folder (public\\plan-hub-admin.mjs not found).'); process.exit(1); }
const TEST = `import test from 'node:test';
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
  assert.match(src, /installAutoPrices\\(\\);/); assert.match(src, /\\^Monthly price/); assert.match(src, /\\^Quarterly price/); assert.match(src, /\\^Half-yearly price/); assert.match(src, /\\^Yearly price/);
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
test('the focus step records the starting prices', () => assert.match(src, /addEventListener\\('focusin'/));
`;
fs.mkdirSync('tests', { recursive: true }); fs.writeFileSync('tests/fourplan-autoprice.test.mjs', TEST); console.log('wrote tests/fourplan-autoprice.test.mjs');
let text = fs.readFileSync(file, 'utf8');
const crlf = text.includes('\r\n'); text = text.replace(/\r\n/g, '\n');
if (text.includes('scalePrices')) { console.log('already done: ' + file); process.exit(0); }
const BLOCK = `// Auto prices: change the monthly price and the other three cycles move by the same percentage (a 60% rise in the monthly price raises them 60%).
// Each price is rounded so it ends in 49 or 99. You can still type over any of them afterwards.
const snap = (x) => (x < 100 ? Math.max(1, Math.round(x)) : Math.max(1, Math.round(x / 50) * 50 - 1));
export function autoPrices(monthly) {
  const m = Number(monthly); if (!Number.isFinite(m) || m <= 0) return null;
  return { quarterly: Math.min(snap(m * 2.9), Math.floor(m * 3)), halfYearly: Math.min(snap(m * 5.4), Math.floor(m * 6)), yearly: Math.min(snap(m * 10), Math.floor(m * 12)) };
}
export function scalePrices(base, monthly) {
  const m = Number(monthly); if (!Number.isFinite(m) || m <= 0) return null;
  const b = base || {}; const bm = Number(b.monthly);
  if (!(bm > 0) || !(Number(b.quarterly) > 0) || !(Number(b.halfYearly) > 0) || !(Number(b.yearly) > 0)) return autoPrices(m);
  const k = m / bm;
  return { quarterly: Math.min(snap(b.quarterly * k), Math.floor(m * 3)), halfYearly: Math.min(snap(b.halfYearly * k), Math.floor(m * 6)), yearly: Math.min(snap(b.yearly * k), Math.floor(m * 12)) };
}
const labelOf = (input) => ((input.closest('label') || {}).innerText || '').trim();
export function installAutoPrices() {
  if (installAutoPrices.done) return; installAutoPrices.done = true;
  const boxOf = (t) => t.closest('details') || t.closest('form') || t.closest('section') || document;
  const find = (box, re) => [...box.querySelectorAll('input[type=number]')].find((i) => re.test(labelOf(i)));
  const isMonthly = (t) => t && t.tagName === 'INPUT' && t.type === 'number' && /^Monthly price/i.test(labelOf(t));
  const bases = new WeakMap();
  // The prices as they are when you click into the monthly box. Every key you type is worked out from these, so nothing drifts.
  document.addEventListener('focusin', (e) => {
    const t = e.target; if (!isMonthly(t)) return; const box = boxOf(t);
    const v = (re) => { const el = find(box, re); return el ? Number(el.value) : 0; };
    bases.set(t, { monthly: Number(t.value), quarterly: v(/^Quarterly price/i), halfYearly: v(/^Half-yearly price/i), yearly: v(/^Yearly price/i) });
  }, true);
  document.addEventListener('input', (e) => {
    const t = e.target; if (!isMonthly(t)) return; const box = boxOf(t);
    const prices = scalePrices(bases.get(t), t.value); if (!prices) return;
    const set = (re, v) => { const el = find(box, re); if (el && el !== t) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
    set(/^Quarterly price/i, prices.quarterly); set(/^Half-yearly price/i, prices.halfYearly); set(/^Yearly price/i, prices.yearly);
  }, true);
}
`;
const mark = '// Puts the bar above every plan screen.';
const call = 'export function installPlanBar(h) {\n';
const start = text.indexOf('// Auto prices:');
if (start >= 0) { const end = text.indexOf(mark); if (end < start) { console.error('Unexpected layout. Nothing changed.'); process.exit(1); } text = text.slice(0, start) + BLOCK + text.slice(end); }
else {
  if (!text.includes(mark) || !text.includes(call)) { console.error('plan-hub-admin.mjs is not the expected version. Nothing changed.'); process.exit(1); }
  text = text.replace(mark, BLOCK + mark).replace(call, call + '  installAutoPrices();\n');
}
fs.writeFileSync(file, crlf ? text.replace(/\n/g, '\r\n') : text);
console.log('edited ' + file);
