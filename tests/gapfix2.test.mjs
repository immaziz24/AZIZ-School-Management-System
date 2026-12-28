// Gap fixes, batch 2: the plain rules (pay runs, budgets, bank matching, purchase orders, hostel roll call, canteen diet and balance),
// and checks that every new screen is wired in everywhere a screen must be (page, script, menu, backups, rules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../public/gapfix2.mjs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const lf = (t) => t.replace(/\r\n/g, '\n');
const html = lf(read('public/index.html')); const app = lf(read('public/sign-in.mjs')); const ui = lf(read('public/ui.mjs'));
const rules = read('firestore.rules'); const fns = read('functions/index.js');

test('134: a pay run is summed by month, locking skips records already locked, unlocking removes only the lock', () => {
  const recs = [
    { staffUid: 'a', month: '2026-11', basic: 30000, allowances: 2000, deductions: 1000, paidOn: '2026-12-01' },
    { staffUid: 'b', month: '2026-11', basic: 20000, allowances: 0, deductions: 0 },
    { staffUid: 'a', month: '2026-10', basic: 30000, allowances: 0, deductions: 0, paidOn: '2026-11-01', locked: true, lockedOn: '2026-11-02' }];
  const runs = G.payRunSummary(recs);
  assert.deepEqual(runs.map((r) => [r.month, r.count, r.net, r.state, r.unpaid]), [['2026-11', 2, 51000, 'open', 1], ['2026-10', 1, 30000, 'locked', 0]]);
  const locked = G.lockPayRun(recs, '2026-11', '2026-12-08');
  assert.equal(locked.length, 2); assert.ok(locked.every((r) => r.locked === true && r.lockedOn === '2026-12-08'));
  assert.equal(G.lockPayRun(recs, '2026-10', '2026-12-08').length, 0);
  const open = G.unlockPayRun(recs, '2026-10');
  assert.equal(open.length, 1); assert.ok(!('locked' in open[0]) && !('lockedOn' in open[0]) && open[0].basic === 30000);
  assert.equal(G.payRunSummary([{ ...recs[0], locked: true }, { ...recs[1], locked: true }])[0].state, 'locked');
  assert.equal(G.payRunSummary([{ ...recs[0], locked: true }, recs[1]])[0].state, 'part-locked');
});

test('149: a budget shows spent, left and percent, ignores pending or rejected expenses and other months, and warns near and over', () => {
  const exp = [{ date: '2026-12-02', category: 'Electricity', amount: 6000 }, { date: '2026-12-20', category: ' electricity ', amount: 3000 },
    { date: '2026-12-21', category: 'Electricity', amount: 5000, status: 'pending' }, { date: '2026-11-21', category: 'Electricity', amount: 7000 },
    { date: '2026-12-03', category: 'Water', amount: 100 }];
  assert.deepEqual(G.budgetStatus({ category: 'Electricity', month: '2026-12', amount: 20000 }, exp), { spent: 9000, left: 11000, percent: 45, state: 'ok' });
  assert.equal(G.budgetStatus({ category: 'Electricity', month: '2026-12', amount: 10000 }, exp).state, 'near');
  const over = G.budgetStatus({ category: 'Electricity', month: '2026-12', amount: 8000 }, exp);
  assert.equal(over.state, 'over'); assert.equal(over.left, -1000);
});

test('149: bank dates and lines are read in the common bank formats, and bad lines are reported, not guessed', () => {
  assert.equal(G.parseBankDate('2026-12-05'), '2026-12-05'); assert.equal(G.parseBankDate('05/12/2026'), '2026-12-05');
  assert.equal(G.parseBankDate('5-12-26'), '2026-12-05'); assert.equal(G.parseBankDate('05 Dec 2026'), '2026-12-05');
  assert.equal(G.parseBankDate('31/02/2026'), ''); assert.equal(G.parseBankDate('hello'), ''); assert.equal(G.parseBankDate('2026-13-01'), '');
  const { rows, bad } = G.parseBankLines('2026-12-05, Electricity board, 8400\n05/12/2026,"Sharma, Stationers",Rs 1,250.00\n\nnot a line\n2026-12-06,No amount,abc');
  assert.deepEqual(rows, [{ date: '2026-12-05', description: 'Electricity board', amount: 8400 }, { date: '2026-12-05', description: 'Sharma, Stationers', amount: 1250 }]);
  assert.equal(bad.length, 2);
});

test('149: each bank line takes one closest expense of the same amount within 3 days; cash is never expected; leftovers are listed both ways', () => {
  const expenses = [
    { date: '2026-12-05', category: 'Electricity', amount: 8400, payMode: 'bank' },
    { date: '2026-12-07', category: 'Repairs', amount: 8400, payMode: 'upi' },
    { date: '2026-12-06', category: 'Tea', amount: 500, payMode: 'cash' },
    { date: '2026-12-08', category: 'Stationery', amount: 1250 },
    { date: '2026-12-09', category: 'Water', amount: 900, payMode: 'cheque' },
    { date: '2026-12-04', category: 'Pending thing', amount: 77, payMode: 'bank', status: 'pending' }];
  const bank = [{ date: '2026-12-06', description: 'EB', amount: 8400 }, { date: '2026-12-06', description: 'EB again', amount: 8400 }, { date: '2026-12-08', description: 'Shop', amount: 1250 }, { date: '2026-12-10', description: 'Mystery', amount: 4321 }];
  const r = G.matchBank(bank, expenses);
  assert.equal(r.matched.length, 3);
  assert.deepEqual(r.matched.map((m) => m.expense.category).sort(), ['Electricity', 'Repairs', 'Stationery']);
  assert.deepEqual(r.unmatchedBank.map((b) => b.description), ['Mystery']);
  assert.deepEqual(r.unmatchedExpenses.map((e) => e.category), ['Water']);
  assert.equal(G.matchBank([{ date: '2026-12-20', description: 'Far', amount: 8400 }], expenses).matched.length, 0);
  assert.deepEqual(G.matchBank([], expenses).unmatchedExpenses, []);
});

test('120: purchase order totals, the allowed next steps, the open value, and the stock item a received order adds to', () => {
  const o = { quantity: 20, rate: 45, status: 'draft' };
  assert.equal(G.poTotal(o), 900);
  assert.deepEqual(G.PO_NEXT.draft, ['ordered', 'cancelled']); assert.deepEqual(G.PO_NEXT.ordered, ['received', 'cancelled']);
  assert.deepEqual(G.PO_NEXT.received, []); assert.deepEqual(G.PO_NEXT.cancelled, []);
  assert.deepEqual(G.poSummary([o, { ...o, status: 'ordered', quantity: 1, rate: 100 }, { ...o, status: 'received' }, { ...o, status: 'cancelled' }]), { open: 2, openValue: 1000, received: 900 });
  const inv = [{ id: 'i1', data: { name: 'Chalk Boxes ' } }, { id: 'i2', data: { name: 'Dusters' } }];
  assert.equal(G.stockMatch(inv, 'chalk boxes').id, 'i1'); assert.equal(G.stockMatch(inv, 'Markers'), null);
});

test('144: hostel roll call counts per roll or meal for one date, and lists the boarders still unmarked', () => {
  const recs = [{ date: '2026-12-08', kind: 'Night', status: 'present', studentId: 'a' }, { date: '2026-12-08', kind: 'Night', status: 'absent', studentId: 'b' },
    { date: '2026-12-08', kind: 'Lunch', status: 'leave', studentId: 'a' }, { date: '2026-12-07', kind: 'Night', status: 'present', studentId: 'a' }];
  const s = G.rollSummary(recs, '2026-12-08');
  assert.deepEqual(s.Night, { present: 1, absent: 1, leave: 0 }); assert.deepEqual(s.Lunch, { present: 0, absent: 0, leave: 1 }); assert.deepEqual(s.Dinner, { present: 0, absent: 0, leave: 0 });
  const stays = [{ studentId: 'a', status: 'staying' }, { studentId: 'b', status: 'staying' }, { studentId: 'c', status: 'staying' }, { studentId: 'd', status: 'left' }];
  assert.deepEqual(G.unmarkedBoarders(stays, recs, '2026-12-08', 'Night').map((x) => x.studentId), ['c']);
  assert.deepEqual(G.unmarkedBoarders(stays, recs, '2026-12-08', 'Dinner').map((x) => x.studentId), ['a', 'b', 'c']);
});

test('145: diet rules, allergy matches and stock levels', () => {
  assert.ok(G.dietAllows('veg', 'veg') && G.dietAllows('veg', 'vegan') && !G.dietAllows('veg', 'egg') && !G.dietAllows('veg', 'non-veg'));
  assert.ok(G.dietAllows('egg', 'egg') && !G.dietAllows('egg', 'non-veg') && G.dietAllows('non-veg', 'veg') && G.dietAllows('non-veg', 'non-veg'));
  assert.ok(G.dietAllows('vegan', 'vegan') && !G.dietAllows('vegan', 'veg') && G.dietAllows('jain', 'jain') && !G.dietAllows('jain', 'veg'));
  assert.ok(G.dietAllows('', 'non-veg') && G.dietAllows('veg', ''));
  const plans = [{ studentName: 'Asha', diet: 'veg', active: true }, { studentName: 'Ravi', allergy: 'Peanut, milk', active: true },
    { studentName: 'Old', diet: 'veg', active: false }, { studentName: 'Meena', diet: 'non-veg', active: true }];
  assert.deepEqual(G.dietIssues(plans, { items: 'Chicken curry, rice', diet: 'non-veg' }), ['Asha (veg only)']);
  assert.deepEqual(G.dietIssues(plans, { items: 'Peanut chikki', diet: 'veg' }), ['Ravi (allergy: peanut)']);
  assert.deepEqual(G.dietIssues(plans, { items: 'Kheer', allergens: 'Milk', diet: 'veg' }), ['Ravi (allergy: milk)']);
  assert.equal(G.stockState({}), ''); assert.equal(G.stockState({ stock: 0 }), 'out'); assert.equal(G.stockState({ stock: 10 }), 'low'); assert.equal(G.stockState({ stock: 11 }), 'ok');
});

test('145: prepaid balances are worked out from the entries, lowest first', () => {
  const entries = [{ studentId: 'a', studentName: 'Asha', kind: 'topup', amount: 500 }, { studentId: 'a', studentName: 'Asha', kind: 'spend', amount: 120 },
    { studentId: 'b', studentName: 'Ravi', kind: 'topup', amount: 100 }, { studentId: 'b', studentName: 'Ravi', kind: 'spend', amount: 100 }];
  assert.deepEqual(G.walletBalances(entries).map((r) => [r.studentName, r.balance]), [['Ravi', 0], ['Asha', 380]]);
  assert.equal(G.balanceOf(entries, 'a'), 380); assert.equal(G.balanceOf(entries, 'zzz'), 0);
});

test('every new screen is on the page, loaded by the script, listed in the menu, in the backups and covered by the rules', () => {
  const sections = [['budgets', 'budgets'], ['purchaseorders', 'purchaseOrders'], ['hostelattendance', 'hostelAttendance'], ['canteenwallet', 'canteenWallet']];
  for (const [id, collection] of sections) {
    assert.ok(html.includes('<section id="' + id + '"'), id + ' section'); assert.ok(html.includes('id="' + id + '-list"') && html.includes('id="' + id + '-status"'), id + ' list and status');
    assert.ok(app.includes("id: '" + id + "', collection: '" + collection + "'"), id + ' list'); assert.ok(app.includes("'" + id + "'"), id);
    assert.ok(ui.includes("'" + id + "'"), id + ' menu tile');
    assert.ok(app.split("'" + collection + "'").length > 2, collection + ' in the data pack list');
    assert.ok(app.includes(collection + ': \''), collection + ' has a restore name');
    assert.ok(fns.includes('"' + collection + '"'), collection + ' in the server backup list');
    assert.ok(rules.includes("'" + collection + "'"), collection + ' in the rules');
  }
  for (const id of ['payroll-lock', 'payroll-unlock', 'payroll-runs', 'budgets-bank', 'budgets-match']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.match(html, /sign-in\.mjs\?v=batch-[12][0-9][0-9]/); assert.match(html, /ui\.mjs\?v=batch-(99-acc|10[0-6]-b(4[5-9]|50)|107-b6[7]|107-b7[46])/); assert.ok(html.includes('sign-in.css?v=batch-88'));
});

test('134: the rules refuse a change to a locked salary record and the page hides Edit and Remove on it', () => {
  assert.match(rules, /od\(\)\.get\('locked', false\) != true/); assert.match(rules, /onlyChanges\(\['locked', 'lockedOn'\]\)/);
  assert.match(app, /isLocked: \(item\) => item\.locked === true,\n  canRemove: \(record\) => record\.data\(\)\.locked !== true/);
  assert.match(app, /!cfg\.noEdit && !cfg\.isLocked\?\.\(record\.data\(\)\)/);
});

test('145: the prepaid ledger has no edit or remove, and a purchase over the balance is refused on the page', () => {
  assert.match(rules, /allow create: if coll == 'canteenWallet'/); assert.ok(!/'canteenWallet'[^\n]*\] && ownerAuth/.test(rules.split('\n').filter((l) => l.includes('allow delete')).join('\n')));
  assert.match(app, /id: 'canteenwallet', collection: 'canteenWallet'[^\n]*noEdit: true, noRemove: true/);
  assert.match(app, /has only ' \+ rupees\(have\) \+ ' on the card/);
});

test('the forgot-password link looks like a link, not a gold button', () => {
  assert.match(read('public/sign-in.css'), /#forgot-password\{background:none;border:0/);
});
