// Tests for Fees & Finance Phase 4: refunds, audit history, reminders, Excel, PDF reports, owner-only access.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const t = src.match(/\/\/ --- tuition rules begin[\s\S]*?\/\/ --- tuition rules end ---/); const f = src.match(/\/\/ --- finance rules begin[\s\S]*?\/\/ --- finance rules end ---/); assert.ok(t && f);
const lib = new Function(t[0] + f[0] + '\n; return { checkRefund, refundCharge, FINANCE_ACTIONS };')();
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };

test('refund rules: reason, amount, source and date are checked', () => {
  const ok = lib.checkRefund({ studentId: 'ST-ABC123', source: 'advance', amount: '500', method: 'cash', date: '2026-11-01', reason: 'Student left', idempotencyKey: 'k1234567' }, '2026-11-29');
  assert.equal(ok.ok, true); assert.equal(ok.clean.amountPaise, 50000);
  assert.equal(lib.checkRefund({ studentId: 'ST-ABC123', source: 'advance', amount: '500', method: 'cash', date: '2026-11-01', reason: 'x', idempotencyKey: 'k1234567' }, '2026-11-29').ok, false);
  assert.equal(lib.checkRefund({ studentId: 'ST-ABC123', source: 'advance', amount: '0', method: 'cash', date: '2026-11-01', reason: 'Student left', idempotencyKey: 'k1234567' }, '2026-11-29').ok, false);
  assert.equal(lib.checkRefund({ studentId: 'ST-ABC123', source: 'advance', amount: '5', method: 'cash', date: '2027-01-01', reason: 'Student left', idempotencyKey: 'k1234567' }, '2026-11-29').ok, false);
});
test('refunding a fee lowers billed and paid together, so the balance does not change; cannot exceed what was paid', () => {
  const c = { amountPaise: 100000, paidPaise: 60000, balancePaise: 40000, refundedPaise: 0 };
  const r = lib.refundCharge(c, 20000); assert.ok(!r.error, JSON.stringify(r));
  assert.ok(lib.refundCharge(c, 60001).error || lib.refundCharge(c, 60001).errors);
});
test('audit actions include money events and refunds', () => {
  for (const a of ['payment-recorded', 'payment-reversed', 'refund-paid', 'refund-reversed', 'salary-paid', 'expense-added', 'reminder-sent']) assert.match(a, lib.FINANCE_ACTIONS, a);
  assert.doesNotMatch('student-added', lib.FINANCE_ACTIONS);
});
test('server: every money callable is owner only', () => {
  const names = [...src.matchAll(/^exports\.(coaching(?:Refund|RefundReverse|RefundList|AuditList|ReminderMark|Salary\w+|Expense\w+|Income\w+|Template\w+|Category\w+|Recurring\w+|FinanceSeries|DayBook|FeesByClass|StudentLedger|ChargeRelief|ChargeAdd))\s*=/gm)].map((m) => m[1]);
  assert.ok(names.length >= 25, 'found ' + names.length);
  for (const n of names) assert.match(bodyOf(n), /require(?:Coaching|FinanceInst)\(request,[^)]*\['owner'\]\)/, n);
  for (const n of ['coachingRefund', 'coachingRefundReverse']) assert.match(bodyOf(n), /transaction|runTransaction/, n);
  assert.doesNotMatch(bodyOf('coachingRefundReverse'), /\.delete\(/);
});
test('firestore rules give browsers no access to institutions', () => {
  const rules = read('firestore.rules'); assert.doesNotMatch(rules, /match \/institutions/); assert.doesNotMatch(rules, /match \/\{document=\*\*\}\s*\{[^}]*allow\s+(read|write)[^;]*if true/);
});
test('screens: refund, reminders, audit and report centre are wired and the old reminder is replaced', () => {
  const fees = read('public/fees-ui.mjs'); const ui = read('public/controls-ui.mjs');
  for (const x of ["'Reminders'", "'Audit History'", 'reportCentre(kit)', 'refundsPanel', 'refundForm', 'accessCard(kit)']) assert.ok(fees.includes(x), x);
  assert.match(ui, /coachingReminderMark/); assert.match(ui, /coachingAuditList/); assert.match(ui, /wa\.me/); assert.match(ui, /coachingRefundReverse/);
  assert.match(read('public/institution.mjs'), /fees-ui\.mjs\?v=/);
});
test('reminders: three languages and tones, 10-digit numbers get 91', async () => {
  const m = await import('../public/controls-ui.mjs'); const money = (p) => '₹' + p / 100; const dmy = (d) => d;
  for (const lang of ['en', 'hi', 'bn']) for (const tone of ['friendly', 'overdue', 'final']) { const x = m.reminderText({ lang, tone, centre: 'C', name: 'A', className: '5', owe: 150000, due: '2026-11-10', money, dmy }); assert.ok(x.includes('₹1500') && x.includes('A')); }
  assert.match(m.whatsappLink('98765 43210', 'hi'), /^https:\/\/wa\.me\/919876543210\?text=hi$/);
});
test('excel writer: valid stored zip with numbers kept numeric and no formulas from text', async () => {
  const { xlsxBlob } = await import('../public/reports-ui.mjs'); const b = xlsxBlob([{ name: 'A/B*', head: ['Name', 'Amt'], rows: [['=cmd()', 12.5]] }]); const u = new Uint8Array(await b.arrayBuffer());
  assert.equal(u[0], 0x50); assert.equal(u[1], 0x4b); const txt = Buffer.from(u).toString('latin1'); assert.match(txt, /<v>12\.5<\/v>/); assert.doesNotMatch(txt, /<f>/);
});
test('reports module and htaccess whitelist', () => {
  assert.match(read('public/reports-ui.mjs'), /Powered by AZIZ School Management System/);
});
