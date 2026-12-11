'use strict';
// GST for AZIZ's own subscription billing (not school tuition). Pure rules: no database here.
// Off by default. Collected only when the published settings say enabled AND the method is not "disabled" AND the effective date has come.
// Money is worked in whole paise and rounded half-up once per line, so the same input always gives the same answer.
const SERVICES = [['monthly', 'Monthly subscriptions'], ['quarterly', 'Quarterly subscriptions'], ['halfyearly', 'Half-yearly subscriptions'], ['yearly', 'Yearly subscriptions'], ['onboarding', 'One-time onboarding and implementation'], ['extraStudents', 'Additional student capacity'], ['extraStaff', 'Additional staff capacity'], ['extraStorage', 'Additional storage'], ['messaging', 'SMS and WhatsApp credits'], ['addons', 'Other paid add-ons'], ['custom', 'Custom services']];
const KEYS = SERVICES.map((s) => s[0]);
const MODES = ['disabled', 'exclusive', 'inclusive'];
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/; const PAN = /^[A-Z]{5}\d{4}[A-Z]$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/; const isDay = (v) => DAY.test(String(v || '')) && Number.isFinite(Date.parse(v));
const MAX_RATE = 28;
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);

const blank = () => ({ enabled: false, mode: 'disabled', ratePct: 0, overrides: {}, business: { gstin: '', legalName: '', tradeName: '', address: '', state: '', stateCode: '', pin: '', pan: '', sac: '', effectiveOn: '' } });

// Clean what the screen sends. Returns { ok, config } or { ok:false, error }. A draft may be incomplete; publishing checks completeness.
function clean(d) {
  const x = d || {}; const out = blank();
  out.enabled = x.enabled === true;
  out.mode = MODES.includes(x.mode) ? x.mode : 'disabled';
  const rate = x.ratePct === '' || x.ratePct == null ? 0 : Number(x.ratePct);
  if (!Number.isFinite(rate) || rate < 0 || rate > MAX_RATE) return { ok: false, error: 'The GST rate must be a number from 0 to ' + MAX_RATE + '.' };
  if (Math.round(rate * 100) !== rate * 100 && Math.abs(Math.round(rate * 100) - rate * 100) > 1e-9) return { ok: false, error: 'Use at most two decimal places in a GST rate.' };
  out.ratePct = rate;
  const ov = x.overrides && typeof x.overrides === 'object' ? x.overrides : {};
  for (const k of Object.keys(ov)) {
    if (!KEYS.includes(k)) return { ok: false, error: 'Unknown service: ' + str(k, 30) + '.' };
    if (ov[k] === '' || ov[k] === null || ov[k] === undefined) continue;
    const r = Number(ov[k]); if (!Number.isFinite(r) || r < 0 || r > MAX_RATE) return { ok: false, error: 'The rate for ' + k + ' must be from 0 to ' + MAX_RATE + '.' };
    out.overrides[k] = r;
  }
  const b = x.business || {};
  out.business = { gstin: str(b.gstin, 15).toUpperCase(), legalName: str(b.legalName, 120), tradeName: str(b.tradeName, 120), address: str(b.address, 300), state: str(b.state, 60), stateCode: str(b.stateCode, 2), pin: str(b.pin, 6), pan: str(b.pan, 10).toUpperCase(), sac: str(b.sac, 8), effectiveOn: str(b.effectiveOn, 10) };
  const c = out.business;
  if (c.gstin && !GSTIN.test(c.gstin)) return { ok: false, error: 'The GSTIN is not in the right shape (15 characters, for example 19ABCDE1234F1Z5).' };
  if (c.stateCode && !/^\d{2}$/.test(c.stateCode)) return { ok: false, error: 'The state code is two digits, for example 19.' };
  if (c.pin && !/^\d{6}$/.test(c.pin)) return { ok: false, error: 'The PIN code is six digits.' };
  if (c.pan && !PAN.test(c.pan)) return { ok: false, error: 'The PAN is not in the right shape (for example ABCDE1234F).' };
  if (c.sac && !/^\d{4,8}$/.test(c.sac)) return { ok: false, error: 'The SAC code is 4 to 8 digits.' };
  if (c.effectiveOn && !isDay(c.effectiveOn)) return { ok: false, error: 'The effective date must be YYYY-MM-DD.' };
  return { ok: true, config: out };
}

// What is still missing before GST may be collected. Empty list = ready.
function missing(config) {
  const c = config.business || {}; const m = [];
  if (!c.gstin) m.push('GSTIN'); if (!c.legalName) m.push('Registered legal business name'); if (!c.address) m.push('Registered business address'); if (!c.state) m.push('State');
  if (!c.stateCode) m.push('State code'); else if (c.gstin && c.gstin.slice(0, 2) !== c.stateCode) m.push('State code must match the first two digits of the GSTIN');
  if (!c.pin) m.push('PIN code'); if (!c.pan) m.push('PAN'); else if (c.gstin && c.gstin.slice(2, 12) !== c.pan) m.push('PAN must match the GSTIN (characters 3 to 12)');
  if (!c.sac) m.push('SAC code'); if (!c.effectiveOn) m.push('GST effective date');
  if (config.mode === 'disabled') m.push('A pricing method (exclusive or inclusive)');
  return m;
}
// Publishing rule: GST may be switched on only when nothing is missing.
function publishCheck(config) {
  if (!config.enabled) return { ok: true };
  const m = missing(config); return m.length ? { ok: false, error: 'GST cannot be switched on yet. Still needed: ' + m.join('; ') + '.' } : { ok: true };
}
const collecting = (config, today) => !!(config && config.enabled === true && config.mode !== 'disabled' && config.business && config.business.effectiveOn && (!today || config.business.effectiveOn <= today) && missing(config).length === 0);
const rateFor = (config, service) => (Object.prototype.hasOwnProperty.call(config.overrides || {}, service) ? config.overrides[service] : config.ratePct);

// The tax on one line. amount in rupees (may have paise). customerStateCode: where the school is; unknown means the supplier's own state.
function compute({ amount, service, config, customerStateCode, today }) {
  const a = Math.round(Number(amount) * 100);
  if (!Number.isFinite(a) || a < 0) return { ok: false, error: 'The amount must be zero or more.' };
  if (!KEYS.includes(service)) return { ok: false, error: 'Unknown service.' };
  if (!collecting(config, today)) return { ok: true, collecting: false, service, mode: 'none', ratePct: 0, taxable: a / 100, cgst: 0, sgst: 0, igst: 0, tax: 0, total: a / 100 };
  const rate = rateFor(config, service); const bp = Math.round(rate * 100);
  let taxable; let tax; let total;
  if (config.mode === 'inclusive') { const d = 10000 + bp; taxable = Math.floor((2 * a * 10000 + d) / (2 * d)); tax = a - taxable; total = a; }
  else { taxable = a; tax = Math.floor((a * bp + 5000) / 10000); total = a + tax; }
  const here = config.business.stateCode; const there = String(customerStateCode || '') || here; const inside = there === here;
  const cgst = inside ? Math.floor(tax / 2) : 0; const sgst = inside ? tax - cgst : 0; const igst = inside ? 0 : tax;
  return { ok: true, collecting: true, service, mode: config.mode, ratePct: rate, taxable: taxable / 100, cgst: cgst / 100, sgst: sgst / 100, igst: igst / 100, tax: tax / 100, total: total / 100, placeOfSupply: there, supplierState: here };
}
const serviceForCycle = (months) => (months === 12 ? 'yearly' : months === 6 ? 'halfyearly' : months === 3 ? 'quarterly' : 'monthly');

// The slice of the settings that is safe to show the public: whether tax applies and how, never the business details.
function publicView(config, today) {
  if (!collecting(config, today)) return { collecting: false };
  const rates = {}; for (const k of KEYS) rates[k] = rateFor(config, k);
  return { collecting: true, mode: config.mode, ratePct: config.ratePct, rates, effectiveOn: config.business.effectiveOn };
}
// Which fields changed, for the history.
function diff(before, after) {
  const out = []; const b = before || blank(); const a = after || blank();
  for (const k of ['enabled', 'mode', 'ratePct']) if (b[k] !== a[k]) out.push({ field: k, from: b[k], to: a[k] });
  for (const k of KEYS) { const x = (b.overrides || {})[k]; const y = (a.overrides || {})[k]; if (x !== y) out.push({ field: 'rate:' + k, from: x === undefined ? 'global' : x, to: y === undefined ? 'global' : y }); }
  for (const k of Object.keys(a.business || {})) if ((b.business || {})[k] !== a.business[k]) out.push({ field: 'business:' + k, from: (b.business || {})[k] || '', to: a.business[k] });
  return out;
}
module.exports = { SERVICES, KEYS, MODES, blank, clean, missing, publishCheck, collecting, rateFor, compute, serviceForCycle, publicView, diff };
