// Tests for Fees & Finance Phase 2: teacher salaries, expenses, categories, recurring templates and other income.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const t = src.match(/\/\/ --- tuition rules begin[\s\S]*?\/\/ --- tuition rules end ---/); const f = src.match(/\/\/ --- finance rules begin[\s\S]*?\/\/ --- finance rules end ---/); assert.ok(t && f, 'rule blocks are missing');
const lib = new Function(t[0] + f[0] + '\n; return { cleanCategory, categoryList, checkMoneyEntry, checkTemplate, templateCycles, salaryFor, salaryCycles, checkSalarySet, salaryAmounts, checkSalaryAdjust, checkSalaryPayment, allocateSalary, sumByCategory, DEFAULT_EXPENSE_CATEGORIES, DEFAULT_INCOME_CATEGORIES };')();
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };
const cats = lib.categoryList(lib.DEFAULT_EXPENSE_CATEGORIES, ['Bus hire']);
const base = { amount: '1200', category: 'rent', title: '', method: 'cash', date: '2026-11-05', idempotencyKey: 'abcdefgh1234' };

test('categories: built-in plus own names, no repeats, odd characters refused', () => {
  assert.deepEqual(lib.categoryList(['Rent', 'Software'], ['rent', 'Bus hire']), ['Rent', 'Software', 'Bus hire']);
  assert.equal(lib.cleanCategory('  Bus   hire ').name, 'Bus hire'); assert.ok(lib.cleanCategory('x').error); assert.ok(lib.cleanCategory('<script>').error);
});
test('expense: amount, category from the list, method, date not in the future; title defaults to the category', () => {
  const ok = lib.checkMoneyEntry(base, 'expense', cats, '2026-11-29'); assert.equal(ok.ok, true); assert.equal(ok.clean.category, 'Rent'); assert.equal(ok.clean.title, 'Rent'); assert.equal(ok.clean.amountPaise, 120000);
  assert.equal(lib.checkMoneyEntry({ ...base, amount: '0' }, 'expense', cats, '2026-11-29').ok, false);
  assert.equal(lib.checkMoneyEntry({ ...base, category: 'Gold bars' }, 'expense', cats, '2026-11-29').ok, false);
  assert.equal(lib.checkMoneyEntry({ ...base, method: 'card' }, 'expense', cats, '2026-11-29').ok, false);
  assert.equal(lib.checkMoneyEntry({ ...base, date: '2026-12-01' }, 'expense', cats, '2026-11-29').ok, false);
  assert.equal(lib.checkMoneyEntry({ ...base, idempotencyKey: 'x' }, 'expense', cats, '2026-11-29').ok, false);
});
test('recurring: months due are counted from the start month to today, 12 at most, never in the future', () => {
  const tpl = { startCycle: '2026-09', dayOfMonth: 5, lastPostedCycle: '' };
  assert.deepEqual(lib.templateCycles(tpl, '2026-11-29').map((x) => x.date), ['2026-09-05', '2026-10-05', '2026-11-05']);
  assert.deepEqual(lib.templateCycles({ ...tpl, lastPostedCycle: '2026-10' }, '2026-11-29').map((x) => x.cycle), ['2026-11']);
  assert.deepEqual(lib.templateCycles({ ...tpl, dayOfMonth: 28 }, '2026-11-20').map((x) => x.cycle), ['2026-09', '2026-10'], 'the 28th has not come yet');
  assert.equal(lib.templateCycles({ startCycle: '2024-01', dayOfMonth: 1, lastPostedCycle: '' }, '2026-11-29').length, 12);
  assert.equal(lib.checkTemplate({ amount: '500', category: 'Rent', title: 'Room rent', dayOfMonth: '5', method: 'bank' }, cats, '2026-11-29').clean.startCycle, '2026-11');
  assert.equal(lib.checkTemplate({ amount: '500', category: 'Rent', title: 'Room rent', dayOfMonth: '31', method: 'bank' }, cats).ok, false);
});
test('salary plan: the last entry that has started applies; none or zero means nothing is billed', () => {
  const plan = [{ from: '2026-08', paise: 1000000 }, { from: '2026-11', paise: 1200000 }];
  assert.equal(lib.salaryFor(plan, '2026-07'), 0); assert.equal(lib.salaryFor(plan, '2026-10'), 1000000); assert.equal(lib.salaryFor(plan, '2026-12'), 1200000); assert.equal(lib.salaryFor([], '2026-12'), 0);
  assert.deepEqual(lib.salaryCycles(plan, '2026-11-29'), ['2026-08', '2026-09', '2026-10', '2026-11']); assert.equal(lib.salaryCycles([{ from: '2020-01', paise: 1 }], '2026-11-29').length, 24); assert.deepEqual(lib.salaryCycles([], '2026-11-29'), []);
  assert.equal(lib.checkSalarySet({ monthlySalary: '12000', fromCycle: '2026-11' }).clean.paise, 1200000); assert.equal(lib.checkSalarySet({ monthlySalary: '0' }, '2026-11-29').ok, true); assert.equal(lib.checkSalarySet({ monthlySalary: 'abc' }).ok, false);
});
test('salary adjust: bonus and deduction need a reason; net can not be negative or below what is already paid', () => {
  assert.deepEqual(lib.salaryAmounts(1000000, 50000, 20000, 300000), { amountPaise: 1030000, balancePaise: 730000 });
  assert.ok(lib.salaryAmounts(1000000, 0, 1100000).error); assert.ok(lib.salaryAmounts(1000000, 0, 800000, 500000).error);
  assert.equal(lib.checkSalaryAdjust({ cycle: '2026-11', bonus: '500', deduction: '', reason: 'Festival bonus' }).ok, true); assert.equal(lib.checkSalaryAdjust({ cycle: '2026-11', bonus: '500', reason: 'x' }).ok, false);
});
test('salary payment: oldest month first, or one month; part payment allowed; more than due is refused', () => {
  const dues = [{ id: 'T_2026-10', cycle: '2026-10', balancePaise: 500000 }, { id: 'T_2026-11', cycle: '2026-11', balancePaise: 1000000 }, { id: 'T_2026-09', cycle: '2026-09', balancePaise: 0 }];
  assert.deepEqual(lib.allocateSalary(dues, 700000).allocations, [{ dueId: 'T_2026-10', cycle: '2026-10', amountPaise: 500000 }, { dueId: 'T_2026-11', cycle: '2026-11', amountPaise: 200000 }]);
  assert.deepEqual(lib.allocateSalary(dues, 300000, '2026-11').allocations, [{ dueId: 'T_2026-11', cycle: '2026-11', amountPaise: 300000 }]);
  assert.ok(lib.allocateSalary(dues, 1600000).error); assert.ok(lib.allocateSalary(dues, 100, '2026-09').error); assert.ok(lib.allocateSalary([], 100).error);
  assert.equal(lib.checkSalaryPayment({ amount: '500', method: 'upi', paidOn: '2026-11-05', idempotencyKey: 'abcdefgh1234', cycle: '2026-11' }, '2026-11-29').ok, true);
  assert.equal(lib.checkSalaryPayment({ amount: '500', method: 'upi', paidOn: '2026-11-05', idempotencyKey: 'abcdefgh1234', cycle: 'nov' }, '2026-11-29').ok, false);
});
test('totals by category are sorted by amount', () => {
  assert.deepEqual(lib.sumByCategory([{ category: 'Rent', amountPaise: 100 }, { category: 'Software', amountPaise: 500 }, { category: 'Rent', amountPaise: 100 }]), [{ category: 'Software', amountPaise: 500, count: 1 }, { category: 'Rent', amountPaise: 200, count: 2 }]);
});
test('every new callable is for the coaching owner only, and the gateway can reach them', () => {
  const names = ['coachingCategoryList', 'coachingCategorySave', 'coachingSalarySet', 'coachingSalaryOverview', 'coachingSalaryLedger', 'coachingSalaryAdjust', 'coachingSalaryPay', 'coachingSalaryReverse', 'coachingSalaryReceipt', 'coachingExpenseList', 'coachingExpenseAdd', 'coachingExpenseReverse', 'coachingIncomeList', 'coachingIncomeAdd', 'coachingIncomeReverse', 'coachingTemplateSave', 'coachingTemplateStatus', 'coachingRecurringRun'];
  const gate = /\/\^\(\?:[^\n]*coaching\[A-Z\]/.test(src) || /coaching\[A-Z\]/.test(src); assert.ok(gate, 'the gateway pattern must cover coaching* names');
  for (const n of names) { const b = bodyOf(n); assert.match(b, /require(?:Coaching|FinanceInst)\(|addEntry\(await require(?:Coaching|FinanceInst)|reverseEntry\(await require(?:Coaching|FinanceInst)/, n + ' must check coaching ownership'); assert.doesNotMatch(b, /\['owner', 'teacher'\]/, n + ' must not allow teachers'); }
});
test('money moves only inside a transaction, receipts count up in the same transaction, and nothing is deleted', () => {
  const pay = bodyOf('coachingSalaryPay'); assert.match(pay, /runTransaction/); assert.match(pay, /counters\.salaryReceipt/); assert.match(pay, /idempotencyKey|paymentId/); assert.doesNotMatch(pay, /\.delete\(/);
  for (const n of ['coachingSalaryReverse', 'coachingExpenseReverse', 'coachingIncomeReverse']) assert.doesNotMatch(bodyOf(n), /\.delete\(/, n);
  const all = src.slice(src.indexOf('Other income. Owner only.'.replace('Other','other')), src.indexOf('exports.institutionProfileSave')); assert.doesNotMatch(all, /\.delete\(\)/, 'no permanent deletion in Phase 2');
});
test('screens: Salaries, Expenses and Other Income are real tabs, not placeholders, and no figure is made up', () => {
  const fees = read('public/fees-ui.mjs'); const acc = read('public/accounts-ui.mjs');
  assert.match(fees, /import \{ accountsTab \} from '\.\/accounts-ui\.mjs/); assert.match(fees, /'Salaries', 'Expenses', 'Other Income'/); assert.doesNotMatch(fees, /const expenses = async/);
  for (const fn of ['coachingSalaryOverview', 'coachingSalaryLedger', 'coachingSalaryPay', 'coachingSalaryReverse', 'coachingSalaryReceipt', 'coachingSalaryAdjust', 'coachingSalarySet', 'coachingExpenseList', 'coachingExpenseAdd', 'coachingExpenseReverse', 'coachingIncomeList', 'coachingIncomeAdd', 'coachingIncomeReverse', 'coachingCategorySave', 'coachingTemplateSave', 'coachingTemplateStatus', 'coachingRecurringRun']) assert.ok(acc.includes("'" + fn + "'"), fn + ' is not used by the screen');
  assert.match(acc, /idempotencyKey/); assert.match(acc, /SALARY RECEIPT/); assert.match(acc, /Powered by AZIZ School Management System/);
  assert.match(read('public/institution.mjs'), /Ledger\|Overview\|Series\|Book(?:\|Intelligence)?\)\$/, 'Overview reads must be cached like other reads');
});
