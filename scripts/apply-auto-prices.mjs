// Auto prices on the plan screens: type the monthly price and the other three cycles fill in. Run once: node scripts\apply-auto-prices.mjs
import fs from 'node:fs';
const file = 'public/plan-hub-admin.mjs';
if (!fs.existsSync(file)) { console.error('Run this from the project folder (public\\plan-hub-admin.mjs not found).'); process.exit(1); }
let text = fs.readFileSync(file, 'utf8');
if (text.includes('installAutoPrices')) { console.log('already done: ' + file); process.exit(0); }
const crlf = text.includes('\r\n'); text = text.replace(/\r\n/g, '\n');
const BLOCK = `
// Auto prices: type the monthly price and the other three cycles fill in by themselves (3 months about 3% off, 6 months 10% off, 12 months 2 months free).
// Every price still ends in 49 or 99, and you can overwrite any of them afterwards.
const snap = (x) => (x < 100 ? Math.max(1, Math.round(x)) : Math.max(1, Math.round(x / 50) * 50 - 1));
export function autoPrices(monthly) {
  const m = Number(monthly); if (!Number.isFinite(m) || m <= 0) return null;
  return { quarterly: Math.min(snap(m * 2.9), Math.floor(m * 3)), halfYearly: Math.min(snap(m * 5.4), Math.floor(m * 6)), yearly: Math.min(snap(m * 10), Math.floor(m * 12)) };
}
const labelOf = (input) => ((input.closest('label') || {}).innerText || '').trim();
export function installAutoPrices() {
  if (installAutoPrices.done) return; installAutoPrices.done = true;
  document.addEventListener('input', (e) => {
    const t = e.target; if (!t || t.tagName !== 'INPUT' || t.type !== 'number' || !/^Monthly price/i.test(labelOf(t))) return;
    const box = t.closest('details') || t.closest('form') || t.closest('section') || document;
    const prices = autoPrices(t.value); if (!prices) return;
    const set = (re, v) => { const el = [...box.querySelectorAll('input[type=number]')].find((i) => re.test(labelOf(i))); if (el && el !== t) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
    set(/^Quarterly price/i, prices.quarterly); set(/^Half-yearly price/i, prices.halfYearly); set(/^Yearly price/i, prices.yearly);
  }, true);
}
`;
const mark = '// Puts the bar above every plan screen.';
const call = 'export function installPlanBar(h) {\n';
if (!text.includes(mark) || !text.includes(call)) { console.error('plan-hub-admin.mjs is not the expected version. Nothing changed.'); process.exit(1); }
text = text.replace(mark, BLOCK.replace(/^\n/, '') + mark).replace(call, call + '  installAutoPrices();\n');
fs.writeFileSync(file, crlf ? text.replace(/\n/g, '\r\n') : text);
console.log('edited ' + file);
