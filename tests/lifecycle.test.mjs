// Pricing roadmap, Phase 08: renewal reminders, upgrade billing, expiry and contract price.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../functions/lifecycle.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

function fakeDb(store) {
  const doc = (path) => ({
    path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]), ref: doc(path) }),
    update: async (v) => { store[path] = { ...store[path], ...v }; },
    create: async (v) => { if (path in store) throw Object.assign(new Error('already exists'), { code: 6 }); store[path] = structuredClone(v); },
  });
  const list = (path, test = () => true) => Object.keys(store).filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/') && test(store[k])).map((k) => ({ id: k.slice(path.length + 1), ref: doc(k), data: () => structuredClone(store[k]) }));
  const collection = (path) => ({ doc: (id) => doc(path + '/' + id), select: () => ({ get: async () => ({ docs: list(path) }) }), where: (f, op, v) => ({ get: async () => ({ docs: list(path, (d) => v.includes(d[f])) }) }) });
  return { doc, collection };
}
const billing = { status: 'active', monthlyPrice: 1000, renewsOn: '2027-01-08', plan: 'starter' };

test('renewal reminders go 30, 7 and 1 day before, each once', async () => {
  assert.deepEqual(['2026-12-08', '2026-12-09', '2026-12-31', '2027-01-01', '2027-01-07', '2027-01-08', '2027-01-09'].map((d) => L.milestone(billing, d)), [0, 30, 30, 7, 1, 1, 0]);
  assert.equal(L.milestone({ ...billing, status: 'suspended' }, '2027-01-07'), 0);
  const store = { 'schools/s': {}, 'schools/s/billing/main': billing };
  let day = ''; const api = L.makeLifecycleApi({ db: fakeDb(store), today: () => day, now: () => 1 });
  let sent = 0;
  for (day of ['2026-12-09', '2026-12-10', '2027-01-01', '2027-01-02', '2027-01-07', '2027-01-08']) sent += (await api.remind()).sent;
  assert.equal(sent, 3);
  const inbox = Object.entries(store).filter(([k]) => k.includes('/platformInbox/'));
  assert.equal(inbox.length, 3);
  assert.deepEqual(Object.keys(inbox[0][1]).sort(), ['at', 'body', 'kind', 'title']);
});

test('upgrade: only the difference for the days left, once; the renewal invoice is corrected', async () => {
  assert.equal(L.upgradeCharge({ renewsOn: '2027-01-09', today: '2026-12-09', months: 1, oldAmount: 1000, newAmount: 4100 }), 3100);
  assert.equal(L.upgradeCharge({ renewsOn: '2026-12-19', today: '2026-12-09', months: 1, oldAmount: 1000, newAmount: 4000 }), 1000);
  assert.equal(L.upgradeCharge({ renewsOn: '2027-01-09', today: '2026-12-09', months: 1, oldAmount: 4000, newAmount: 1000 }), 0, 'no charge or refund on a downgrade');
  assert.equal(L.monthsBefore('2027-03-31', 1), '2027-02-28');
  const store = { 'schools/s/invoices/INV-AUTO-2026-12': { amount: 1000, status: 'due' } };
  const api = L.makeLifecycleApi({ db: fakeDb(store), today: () => '2026-12-14', now: () => 1 });
  const info = { renewsOn: '2026-12-19', months: 1, oldAmount: 1000, newAmount: 4000 };
  const out = await api.billUpgrade('s', 'elite', info); await api.billUpgrade('s', 'elite', info);
  assert.equal(out.amount, 500); assert.equal(out.id, 'INV-UPG-20261214-elite'); assert.equal(out.renewalUpdated, true);
  assert.equal(store['schools/s/invoices/INV-AUTO-2026-12'].amount, 4000);
  assert.equal(Object.keys(store).length, 2);
});

// The nightly billing job, taken from index.js, run against the fake database.
const src = read('functions/index.js');
const job = src.slice(src.indexOf('const addMonths = '), src.indexOf('async function billingRun('));
const nightly = (store) => (day) => new Function('db', job + '\nreturn billSchool;')(fakeDb(store))('s', day);

test('expiry: one invoice, overdue, read-only after the grace days, and nothing is deleted', async () => {
  const store = { 'schools/s/billing/main': { ...billing, autoBilling: true, graceDays: 7, renewsOn: '2026-12-15' }, 'schools/s/students/a': { name: 'A' } };
  const run = nightly(store);
  await run('2026-12-09'); await run('2026-12-10');
  assert.equal(Object.keys(store).filter((k) => k.includes('/invoices/')).length, 1);
  await run('2026-12-16'); assert.equal(store['schools/s/invoices/INV-AUTO-2026-12'].status, 'overdue');
  assert.equal(store['schools/s/billing/main'].status, 'active');
  await run('2026-12-23'); assert.equal(store['schools/s/billing/main'].status, 'suspended');
  assert.ok(store['schools/s/students/a']);
  assert.doesNotMatch(job, /\.delete\(/);
});

test('renewal: the agreed contract price is kept, and paying moves the date on once', async () => {
  const store = { 'schools/s/billing/main': { ...billing, autoBilling: true, graceDays: 7, renewsOn: '2026-12-15', cycleMonths: 12 }, 'schools/s/billing/price': { planId: 'starter', cycleMonths: 12, monthlyPrice: 1000, amount: 9999 } };
  const run = nightly(store);
  await run('2026-12-09');
  assert.equal(store['schools/s/invoices/INV-AUTO-2026-12'].amount, 9999);
  store['schools/s/invoices/INV-AUTO-2026-12'].status = 'paid';
  await run('2026-12-15'); await run('2026-12-16');
  assert.equal(store['schools/s/billing/main'].renewsOn, '2027-12-15');
});

test('lifecycle is wired up: schedule, upgrade, downgrade check and go-live payment check', () => {
  assert.ok(src.includes('exports.renewalMilestones ='));
  assert.match(src, /d\.billUpgrade === true/); assert.match(src, /d\.confirmOverLimit !== true/);
  assert.match(read('public/plans2-admin.mjs'), /billUpgrade: bill\.checked, confirmOverLimit: over\.checked/);
  assert.match(read('functions/setup.js'), /not fully paid/);
});
