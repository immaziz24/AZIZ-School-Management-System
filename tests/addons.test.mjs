// Pricing roadmap, Phase 07: add-on services.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../functions/addons.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

const school = () => ({ 'schools/s': { name: 'S' }, 'schools/s/billing/main': { plan: 'light', status: 'active', studentLimit: 150, storageMb: 1024 } });
function make(store, day = '2026-12-09') {
  const ref = (path) => ({
    path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]), ref: ref(path) }),
    set: async (v) => { store[path] = structuredClone(v); }, update: async (v) => { store[path] = { ...store[path], ...v }; },
    create: async (v) => { if (path in store) throw Object.assign(new Error('already exists'), { code: 6 }); store[path] = structuredClone(v); },
  });
  const collection = (path) => {
    const list = (test) => ({ docs: Object.keys(store).filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/') && test(store[k])).map((k) => ({ id: k.slice(path.length + 1), data: () => structuredClone(store[k]) })) });
    const q = (test) => ({ get: async () => list(test), limit: () => q(test), select: () => q(test), where: (f, op, v) => q((d) => d[f] === v) });
    return q(() => true);
  };
  const db = { doc: ref, collection, runTransaction: async (fn) => { const w = []; const out = await fn({ get: (r) => r.get(), set: (r, v) => w.push(() => r.set(v)), update: (r, v) => w.push(() => r.update(v)) }); for (const f of w) await f(); return out; } };
  let n = 0;
  return A.makeAddonApi({ db, HttpsError, today: () => day, now: () => 1, newId: (p) => p + '-ABCDEFGH12345' + (n += 1), adminAudit: async () => {}, requirePlatformAdmin: async () => ({ uid: 'u', email: 'e' }) });
}
const invoices = (store) => Object.entries(store).filter(([k]) => k.includes('/invoices/'));

test('addons: the proposed prices, and monthly and one-time are totalled apart', () => {
  assert.deepEqual(A.cleanPrices(null), { students: 199, storage: 149, domain: 999, redesign: 4999, migration: 1999, training: 2999 });
  const billing = { plan: 'light', status: 'active', studentLimit: 150, storageMb: 1024 };
  const q = A.quote([{ key: 'students', qty: 2 }, { key: 'storage', qty: 1 }, { key: 'domain' }, { key: 'redesign', amount: 6000, beyond: true }], { billing, project: null, prices: A.cleanPrices(null) });
  assert.equal(q.monthly, 547); assert.equal(q.once, 6999); assert.equal(q.lines.length, 4);
});

test('addons: refused when not allowed, already included, under the starting price or unexplained', () => {
  const billing = { plan: 'elite', status: 'active', studentLimit: 750, storageMb: 10240 };
  const ask = (items, extra = {}) => A.quote(items, { billing, project: null, prices: A.cleanPrices(null), ...extra }).error || '';
  assert.match(ask([{ key: 'domain' }], { billing: { plan: 'trial' } }), /Light, Starter/);
  assert.match(ask([{ key: 'domain' }], { billing: { ...billing, status: 'suspended' } }), /suspended/);
  assert.match(ask([{ key: 'training', amount: 2999 }], { project: { planId: 'elite', trainings: [{}] } }), /2 training sessions already included/);
  assert.equal(ask([{ key: 'training', amount: 2999 }], { project: { planId: 'elite', trainings: [{}, {}, {}] } }), '');
  assert.match(ask([{ key: 'migration', amount: 1999 }]), /outside what the plan/);
  assert.match(ask([{ key: 'migration', amount: 100, beyond: true }]), /1999 or more/);
  assert.match(ask([{ key: 'hardware', amount: 5000 }]), /what the charge is for/);
  assert.match(ask([{ key: 'domain' }, { key: 'domain' }]), /repeated/);
  assert.match(ask([{ key: '__proto__' }]), /Unknown/);
});

test('addons: applying raises the limits and makes itemised invoices with short ids', async () => {
  const store = school(); const api = make(store);
  await api.apply({ data: { schoolId: 's', items: [{ key: 'students', qty: 2 }, { key: 'storage', qty: 1 }, { key: 'domain' }] } });
  assert.equal(store['schools/s/billing/main'].studentLimit, 350); assert.equal(store['schools/s/billing/main'].storageMb, 6144);
  const made = invoices(store);
  assert.equal(made.length, 3);
  assert.ok(made.every(([k]) => /\/invoices\/[A-Za-z0-9-]{1,40}$/.test(k)));
  assert.deepEqual(made.map(([, v]) => v.amount).sort((a, b) => a - b), [111, 295, 999]); // 23 of 31 days for the monthly ones
});

test('addons: a new month is billed once, ending lowers the limit, and a plan change keeps what is paid for', async () => {
  const store = school(); const api = make(store);
  await api.apply({ data: { schoolId: 's', items: [{ key: 'students', qty: 1 }] } });
  const jan = make(store, '2027-01-01');
  assert.equal((await jan.billMonth()).created, 1); assert.equal((await jan.billMonth()).created, 0);
  assert.deepEqual(await api.reapply('s', { studentLimit: 300, storageMb: 3072 }), { studentLimit: 400 });
  const addonId = Object.keys(store).find((k) => k.includes('/serviceAddons/')).split('/').pop();
  const out = await jan.end({ data: { schoolId: 's', addonId } });
  assert.equal(out.newLimit, 300);
  assert.equal(store['schools/s/invoices/INV-' + addonId + '-202701'].amount, 6);
  await assert.rejects(jan.end({ data: { schoolId: 's', addonId } }), /already ended/);
});

test('addons: wired up; only the server reaches the records; long invoice ids can be marked paid', () => {
  const src = read('functions/index.js');
  for (const name of ['adminAddonList', 'adminAddonGet', 'adminAddonQuote', 'adminAddonApply', 'adminAddonEnd', 'adminAddonPrices', 'serviceAddonBilling']) assert.ok(src.includes('exports.' + name + ' ='), name);
  assert.match(src, /addonApi\.reapply\(schoolId, result\.fields\)/);
  const rules = read('firestore.rules');
  assert.doesNotMatch(rules, /serviceAddons|addonPrices/);
  assert.match(rules, /isPlatformAdmin\(\) && invoiceId\.matches\('\[A-Za-z0-9-\]\{1,40\}'\) && validInvoice/);
  assert.match(read('public/admin.mjs'), /addons-admin\.mjs/); assert.match(read('public/admin.html'), /#\/addons/); assert.match(read('.htaccess'), /addons-admin\\\.mjs/);
  assert.doesNotMatch(read('public/addons-admin.mjs'), /innerHTML|insertAdjacentHTML|prompt\(/);
});
