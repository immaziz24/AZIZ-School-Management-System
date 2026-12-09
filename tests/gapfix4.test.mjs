// Gap-fix batch 4 unit tests: storage add-on billing and chargeback (feature 157).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const sb = require('../functions/storagebill.js');
const A = { mb: 1024, priceInr: 300, startedOn: '2026-12-01' };

test('157: days in a month, including February in a leap and a normal year', () => {
  assert.equal(sb.daysInMonth('2026-12'), 31);
  assert.equal(sb.daysInMonth('2026-02'), 28);
  assert.equal(sb.daysInMonth('2028-02'), 29);
  assert.equal(sb.daysInMonth('2026-13'), null);
  assert.equal(sb.daysInMonth('december'), null);
});

test('157: an add-on is checked for whole numbers, real dates and a sensible end date', () => {
  assert.equal(sb.validAddon(A), true);
  assert.equal(sb.validAddon({ ...A, mb: 0 }), false);
  assert.equal(sb.validAddon({ ...A, mb: 1.5 }), false);
  assert.equal(sb.validAddon({ ...A, priceInr: -1 }), false);
  assert.equal(sb.validAddon({ ...A, startedOn: '2026-02-30' }), false);
  assert.equal(sb.validAddon({ ...A, endedOn: '2026-11-30' }), false, 'cannot end before it starts');
  assert.equal(sb.validAddon({ ...A, priceInr: 0 }), true, 'a free add-on is allowed');
});

test('157: a full month is the whole price; a part month is in proportion to the days of service, both ends counted', () => {
  assert.equal(sb.addonCharge(A, '2026-12'), 300);
  assert.equal(sb.addonCharge({ ...A, startedOn: '2026-12-16' }, '2026-12'), Math.round(300 * 16 / 31), 'starts on the 16th: 16 days');
  assert.equal(sb.activeDays({ ...A, startedOn: '2026-12-31' }, '2026-12'), 1);
  assert.equal(sb.addonCharge(A, '2026-11'), 0, 'not started yet');
  assert.equal(sb.addonCharge(A, '2027-01'), 300);
  assert.equal(sb.addonCharge({ ...A, endedOn: '2026-12-10' }, '2026-12'), Math.round(300 * 10 / 31));
  assert.equal(sb.addonCharge({ ...A, endedOn: '2026-12-10' }, '2027-01'), 0, 'nothing after it ended');
  assert.equal(sb.addonCharge({ ...A, priceInr: 0 }, '2026-12'), 0);
  assert.equal(sb.addonCharge({ ...A, startedOn: '2026-12-01', endedOn: '2026-12-01' }, '2026-12'), Math.round(300 / 31), 'one day');
});

test('157: the invoice has a fixed id, so the same month is never billed twice, and a free month raises none', () => {
  const inv = sb.addonInvoice(A, 'ADD-X1', '2026-12', '2026-12-01');
  assert.equal(inv.id, 'INV-ADD-ADD-X1-202612');
  assert.deepEqual([inv.data.amount, inv.data.status, inv.data.kind, inv.data.period, inv.data.dueOn], [300, 'due', 'storage', '2026-12', '2026-12-08']);
  assert.ok(!/part month/.test(inv.data.note));
  const part = sb.addonInvoice({ ...A, startedOn: '2026-12-16' }, 'ADD-X1', '2026-12', '2026-12-16');
  assert.match(part.data.note, /part month/);
  assert.equal(sb.addonInvoice({ ...A, priceInr: 0 }, 'ADD-X1', '2026-12', '2026-12-01'), null);
  assert.equal(sb.addonInvoice(A, 'ADD-X1', '2026-11', '2026-12-01'), null);
  assert.equal(sb.addonInvoice(A, 'ADD-X1', '2027-01', '2026-12-31').data.dueOn, '2027-01-07', 'due date rolls into the next month');
});

test('157: ending an add-on with the month unpaid lowers the invoice to the days used', () => {
  const ended = { ...A, endedOn: '2026-12-10' };
  const r = sb.endAdjustment(ended, { amount: 300, status: 'due' }, '2026-12');
  assert.deepEqual([r.action, r.newAmount, r.creditInr], ['reduce', Math.round(300 * 10 / 31), 0]);
  assert.equal(sb.endAdjustment(ended, { amount: 300, status: 'overdue' }, '2026-12').action, 'reduce');
  assert.equal(sb.endAdjustment({ ...A, endedOn: '2026-12-31' }, { amount: 300, status: 'due' }, '2026-12').action, 'none', 'ended on the last day: nothing changes');
});

test('157: ending an add-on with the month already paid records the difference as a credit owed to the school', () => {
  const ended = { ...A, endedOn: '2026-12-10' };
  const used = Math.round(300 * 10 / 31);
  const r = sb.endAdjustment(ended, { amount: 300, status: 'paid', amountPaid: 300 }, '2026-12');
  assert.deepEqual([r.action, r.creditInr, r.newAmount], ['credit', 300 - used, null]);
  assert.equal(sb.endAdjustment(ended, { amount: 300, status: 'paid' }, '2026-12').creditInr, 300 - used, 'paid in full when no amount is recorded');
  assert.equal(sb.endAdjustment(ended, { amount: 300, status: 'paid', amountPaid: 300, refunded: 100 }, '2026-12').creditInr, 300 - used - 100, 'a refund already given is not paid back twice');
  assert.equal(sb.endAdjustment(ended, { amount: 300, status: 'paid', amountPaid: 50 }, '2026-12').creditInr, 0, 'paid less than the days used: nothing owed back');
  assert.deepEqual(sb.endAdjustment(ended, null, '2026-12'), { action: 'none', newAmount: null, creditInr: 0 });
});

test('157: the allowance goes up and down with add-ons, never below 1, and an unlimited school is left alone', () => {
  assert.deepEqual(sb.allowanceAfter(5120, 1024, 'add'), { ok: true, allowance: 6144 });
  assert.deepEqual(sb.allowanceAfter(6144, 1024, 'remove'), { ok: true, allowance: 5120 });
  assert.equal(sb.allowanceAfter(500, 1024, 'remove').allowance, 1, 'never zero, which would mean no limit');
  assert.equal(sb.allowanceAfter(0, 1024, 'add').ok, false, 'no limit set: nothing to add to');
  assert.equal(sb.allowanceAfter(9999999, 1024, 'add').allowance, 10000000, 'capped');
});

test('157: the summary counts only active add-ons and adds up credits owed', () => {
  const s = sb.addonSummary([{ status: 'active', mb: 1024, priceInr: 300 }, { status: 'active', mb: 512, priceInr: 200 }, { status: 'ended', mb: 2048, priceInr: 900, creditInr: 120 }]);
  assert.deepEqual(s, { active: 2, mb: 1536, monthlyInr: 500, creditInr: 120 });
});

test('157: wiring - the server functions, the monthly job, the rules and the screen are all in place', () => {
  const idx = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  assert.match(idx, /require\('\.\/storagebill'\)/);
  for (const name of ['adminStorageAddonGrant', 'adminStorageAddonEnd', 'adminStorageAddonList', 'adminStorageAddonBillNow']) assert.match(idx, new RegExp('exports\\.' + name + ' = onCall'), name);
  assert.match(idx, /exports\.storageAddonBilling = onSchedule\(\{ schedule: '10 3 1 \* \*'/);
  const grant = idx.slice(idx.indexOf('exports.adminStorageAddonGrant'), idx.indexOf('exports.adminStorageAddonEnd'));
  assert.match(grant, /requirePlatformAdmin\(request, \{ sensitive: true \}\)/);
  assert.match(grant, /checkReasonOptional/, 'no reason box for the Super Admin');
  assert.match(grant, /accessAudit\(tx/, 'audited in the same step');
  assert.match(grant, /runTransaction/);
  const bill = idx.slice(idx.indexOf('async function billStorageAddons'), idx.indexOf('exports.storageAddonBilling'));
  assert.match(bill, /\.create\(inv\.data\)/, 'created, never overwritten');
  assert.match(idx, /inv\.kind === 'storage' \? 'Extra storage'/);
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/storageAddons\/\{addonId\} \{\s*allow get, list: if \(isStaffViewer\(schoolId\) \|\| isPlatformAdmin\(\)\);\s*\}/);
  assert.ok(rules.includes("optIn(item, 'kind', ['subscription', 'setup', 'storage'])"));
  const ui = readFileSync(new URL('../public/storage-admin.mjs', import.meta.url), 'utf8');
  assert.ok(ui.includes("['addons', 'Add-ons and billing']"));
  for (const name of ['adminStorageAddonGrant', 'adminStorageAddonEnd', 'adminStorageAddonList', 'adminStorageAddonBillNow']) assert.ok(ui.includes(name), name);
  const admin = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8');
  assert.ok(admin.includes('storage-admin.mjs?v=gf4-1'));
});
