// Pricing roadmap, Phase 09: revenue report.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('../functions/pricingrev.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

const paid = (id, amount, extra = {}) => ({ id, amount, status: 'paid', paidOn: '2026-12-05', dueOn: '2026-12-05', ...extra });
const schools = [
  { id: 'a', name: '=Alpha', billing: { plan: 'elite', status: 'active', monthlyPrice: 2499, cycleMonths: 12, renewsOn: '2026-12-20' }, price: { planId: 'elite', cycleMonths: 12, monthlyPrice: 2499, amount: 24999 }, addons: [199],
    invoices: [paid('INV-AUTO-2026-12', 24999), paid('S1', 19999, { kind: 'setup' }), paid('INV-A-X-202612', 199, { refunded: 99 }), paid('OLD', 500, { paidOn: '2026-10-01' }), { id: 'DUE', amount: 1000, amountPaid: 400, status: 'overdue', dueOn: '2026-12-01' }] },
  { id: 'b', name: 'Beta', billing: { plan: 'light', status: 'active', monthlyPrice: 999, renewsOn: '2027-02-01' }, addons: [], invoices: [paid('INV-ADD-ADD-S-1-202612', 149, { kind: 'storage' })] },
  { id: 'c', name: 'Gone', archived: true, billing: { plan: 'growth', status: 'active', monthlyPrice: 3999 }, invoices: [] },
];
const out = R.report({ schools, notes: [{ kind: 'credit', amount: 100, date: '2026-12-02', couponCode: 'X' }, { kind: 'debit', amount: 5, date: '2026-12-02' }], from: '2026-12-01', to: '2026-12-09', today: '2026-12-09' });

test('the two 100-school examples match the proposal', () => {
  const s = R.scenarios();
  assert.deepEqual(s.monthly, { perMonth: 219900, annual: 2638800, setup: 1649900, firstYear: 4288700 });
  assert.deepEqual(s.prepaid, { annual: 2199900, setup: 1649900, firstYear: 3849800 });
});

test('collected money is split and reconciles with the invoice rows', () => {
  assert.deepEqual([out.collected.subscription, out.collected.setup, out.collected.addon], [24999, 19999, 348]);
  assert.equal(out.collected.refunds, 99);
  assert.equal(out.rows.reduce((t, r) => t + r.net, 0), out.collected.net);
  assert.equal(out.collected.undatedPartPayments, 400);
  assert.deepEqual(out.discounts, { creditNotes: 100, coupons: 100 });
});

test('MRR spreads a yearly price over 12 months, counts add-ons, and leaves out archived schools', () => {
  assert.equal(out.projected.mrr, Math.round(24999 / 12 + 199 + 999));
  assert.equal(out.projected.arr, Math.round((24999 / 12 + 199 + 999) * 12));
  assert.deepEqual(out.plans.map((p) => [p.plan, p[1], p[12]]), [['light', 1, 0], ['elite', 0, 1]]);
  assert.equal(out.outstanding, 600); assert.equal(out.overdue, 600);
  assert.deepEqual(out.pipeline.map((p) => [p.count, p.amount]), [[0, 0], [1, 24999], [1, 999], [0, 0]]);
});

test('the CSV has a total line and cannot run a spreadsheet formula', () => {
  const csv = R.toCsv(out);
  assert.match(csv, /"'=Alpha"/);
  assert.ok(csv.endsWith('"","Total","","","' + out.collected.gross + '","99","' + out.collected.net + '"'));
});

test('revenue report is wired up and read only', () => {
  const src = read('functions/index.js');
  assert.ok(src.includes('exports.adminPricingRevenue =') && src.includes('exports.adminPricingRevenueExport ='));
  assert.doesNotMatch(read('functions/pricingrev.js'), /\.(set|update|create|delete)\(/);
  assert.match(read('public/admin.mjs'), /pricing-revenue-admin\.mjs/); assert.match(read('public/admin.html'), /#\/pricingrev/); assert.match(read('.htaccess'), /pricing-revenue-admin\\\.mjs/);
  assert.doesNotMatch(read('public/pricing-revenue-admin.mjs'), /innerHTML|insertAdjacentHTML|prompt\(/);
  assert.match(read('public/site/pricing.html'), /onboarding fee is refunded in full if you ask within 7 days of paying and setup has not started/i);
});
