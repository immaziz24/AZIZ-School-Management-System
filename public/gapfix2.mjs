// Gap fixes, batch 2: the plain rules behind locked pay runs, budgets and bank matching, purchase orders, hostel roll call,
// canteen diet checks and the prepaid canteen balance. No screen or database code is in here, so each rule can be tested alone.

const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const rupee = (n) => 'Rs ' + Number(n).toLocaleString('en-IN');

// ---- 134: pay runs ----------------------------------------------------------------------------------------------
// A pay run is every salary record of one month. Locking a month stops any later change or removal of those records.
export function payRunSummary(records) {
  const byMonth = new Map();
  for (const r of records) {
    const row = byMonth.get(r.month) ?? { month: r.month, count: 0, net: 0, locked: 0, unpaid: 0 };
    row.count += 1;
    row.net += (r.basic ?? 0) + (r.allowances ?? 0) - (r.deductions ?? 0);
    if (r.locked === true) row.locked += 1;
    if (!r.paidOn) row.unpaid += 1;
    byMonth.set(r.month, row);
  }
  return [...byMonth.values()].sort((a, b) => b.month.localeCompare(a.month)).map((row) => ({
    ...row, state: row.locked === row.count ? 'locked' : row.locked ? 'part-locked' : 'open' }));
}
export function lockPayRun(records, month, today) {
  return records.filter((r) => r.month === month && r.locked !== true).map((r) => ({ ...r, locked: true, lockedOn: today }));
}
export function unlockPayRun(records, month) {
  return records.filter((r) => r.month === month && r.locked === true).map((r) => {
    const { locked, lockedOn, ...rest } = r; return rest; });
}

// ---- 149: budgets and bank matching ----------------------------------------------------------------------------
const counts = (e) => e.status !== 'pending' && e.status !== 'rejected';
export function budgetStatus(budget, expenses) {
  const spent = expenses.filter((e) => counts(e) && e.date.startsWith(budget.month) && e.category.trim().toLowerCase() === budget.category.trim().toLowerCase())
    .reduce((s, e) => s + e.amount, 0);
  const percent = budget.amount ? Math.round(spent / budget.amount * 100) : 0;
  return { spent, left: budget.amount - spent, percent, state: spent > budget.amount ? 'over' : percent >= 80 ? 'near' : 'ok' };
}

// A date as the bank prints it: 2026-12-08, 08/12/2026, 8-12-26, or 08 Dec 2026. Returns YYYY-MM-DD or ''.
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
export function parseBankDate(raw) {
  const s = String(raw).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let y; let mo; let d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/))) { d = +m[1]; mo = +m[2]; y = +m[3]; if (y < 100) y += 2000; }
  else if ((m = s.match(/^(\d{1,2})[ -]([A-Za-z]{3})[a-z]*[ -,]*(\d{2}|\d{4})$/))) { d = +m[1]; mo = MONTHS.indexOf(m[2].toLowerCase()) + 1; y = +m[3]; if (y < 100) y += 2000; }
  else return '';
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return '';
  const out = String(y).padStart(4, '0') + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const check = new Date(out + 'T00:00:00Z');
  return Number.isNaN(check.getTime()) || check.getUTCDate() !== d ? '' : out;
}
// Lines of: date, description, amount (money out). Commas inside quotes are kept. Amounts may have Rs, spaces or commas.
export function parseBankLines(textBlock) {
  const rows = []; const bad = [];
  for (const raw of String(textBlock).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // The date is everything before the first comma. The amount is the number at the end, which may be written Rs 1,250.00.
    const cut = line.indexOf(',');
    const date = cut < 0 ? '' : parseBankDate(line.slice(0, cut));
    const rest = cut < 0 ? '' : line.slice(cut + 1);
    const m = rest.match(/(?:Rs\.?|INR|\u20B9)?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*"?\s*$/i);
    const amount = m ? Math.round(Number(m[1].replace(/,/g, ''))) : NaN;
    if (!date || !(amount >= 1)) { bad.push(line); continue; }
    rows.push({ date, description: rest.slice(0, m.index).replace(/^[\s"]+|[\s",]+$/g, '').trim(), amount });
  }
  return { rows, bad };
}
const dayNumber = (d) => Math.round(new Date(d + 'T00:00:00Z').getTime() / 86400000);
// Each bank line takes the closest unused expense of the same amount within `window` days. Cash expenses are never expected in a bank.
export function matchBank(bankRows, expenses, window = 3) {
  const pool = expenses.filter((e) => counts(e) && e.payMode !== 'cash').map((e, index) => ({ ...e, index }));
  const used = new Set(); const matched = []; const unmatchedBank = [];
  for (const row of bankRows) {
    let best = null;
    for (const e of pool) {
      if (used.has(e.index) || e.amount !== row.amount) continue;
      const gap = Math.abs(dayNumber(e.date) - dayNumber(row.date));
      if (gap <= window && (!best || gap < best.gap)) best = { e, gap };
    }
    if (best) { used.add(best.e.index); matched.push({ bank: row, expense: best.e, gap: best.gap }); } else unmatchedBank.push(row);
  }
  const from = bankRows.length ? bankRows.map((r) => r.date).sort()[0] : '';
  const to = bankRows.length ? bankRows.map((r) => r.date).sort().slice(-1)[0] : '';
  const unmatchedExpenses = pool.filter((e) => !used.has(e.index) && from && e.date >= from && e.date <= to);
  return { matched, unmatchedBank, unmatchedExpenses };
}

// ---- 120: purchase orders --------------------------------------------------------------------------------------
export const PO_NEXT = { draft: ['ordered', 'cancelled'], awaiting: ['ordered', 'cancelled'], ordered: ['received', 'cancelled'], received: [], cancelled: [] };
// A rule (feature 156) can make a large order wait for approval before it is sent. `rules` are the saved approval rules.
export function needsApproval(rules, kind, amount) {
  return rules.some((r) => r.kind === kind && r.active !== false && amount >= r.over);
}
export const approvalLimit = (rules, kind) => Math.min(Infinity, ...rules.filter((r) => r.kind === kind && r.active !== false).map((r) => r.over));
export const poTotal = (po) => po.quantity * po.rate;
export function poSummary(orders) {
  const open = orders.filter((o) => o.status === 'draft' || o.status === 'awaiting' || o.status === 'ordered');
  return { open: open.length, openValue: open.reduce((s, o) => s + poTotal(o), 0),
    received: orders.filter((o) => o.status === 'received').reduce((s, o) => s + poTotal(o), 0) };
}
// The inventory item a received order should add to: same name, ignoring case and spaces.
export function stockMatch(inventory, itemName) {
  const want = String(itemName).trim().toLowerCase();
  return inventory.find((r) => String(r.data.name).trim().toLowerCase() === want) ?? null;
}

// ---- 144: hostel roll call -------------------------------------------------------------------------------------
export const HOSTEL_SESSIONS = ['Night', 'Breakfast', 'Lunch', 'Snacks', 'Dinner'];
export function rollSummary(records, date) {
  const out = {};
  for (const s of HOSTEL_SESSIONS) out[s] = { present: 0, absent: 0, leave: 0 };
  for (const r of records) if (r.date === date && out[r.kind]) out[r.kind][r.status] += 1;
  return out;
}
// Boarders still to be marked for one session: staying students with no record that day and session.
export function unmarkedBoarders(stays, records, date, kind) {
  const done = new Set(records.filter((r) => r.date === date && r.kind === kind).map((r) => r.studentId));
  return stays.filter((s) => s.status === 'staying' && !done.has(s.studentId));
}

// ---- 145: canteen stock, diet and prepaid balance -------------------------------------------------------------
export const DIETS = ['veg', 'egg', 'non-veg', 'vegan', 'jain'];
const OK_FOR = { veg: ['veg', 'vegan', 'jain'], egg: ['veg', 'vegan', 'jain', 'egg'], 'non-veg': DIETS, vegan: ['vegan'], jain: ['jain'] };
export const dietAllows = (studentDiet, itemDiet) => !studentDiet || !itemDiet || OK_FOR[studentDiet].includes(itemDiet);
// Students on a meal plan who should not be served this menu item, with the reason.
export function dietIssues(plans, menuItem) {
  const out = [];
  for (const p of plans) {
    if (p.active === false) continue;
    if (!dietAllows(p.diet, menuItem.diet)) { out.push(p.studentName + ' (' + p.diet + ' only)'); continue; }
    const allergy = String(p.allergy ?? '').toLowerCase().split(/[,;/]+/).map((x) => x.trim()).filter((x) => x.length >= 3);
    const hay = (String(menuItem.items ?? '') + ' ' + String(menuItem.allergens ?? '')).toLowerCase();
    const hit = allergy.find((a) => hay.includes(a));
    if (hit) out.push(p.studentName + ' (allergy: ' + hit + ')');
  }
  return out;
}
export const stockState = (item) => (item.stock === undefined ? '' : item.stock === 0 ? 'out' : item.stock <= 10 ? 'low' : 'ok');
export function walletBalances(entries) {
  const by = new Map();
  for (const e of entries) {
    const row = by.get(e.studentId) ?? { studentId: e.studentId, studentName: e.studentName, balance: 0 };
    row.balance += e.kind === 'topup' ? e.amount : -e.amount;
    by.set(e.studentId, row);
  }
  return [...by.values()].sort((a, b) => a.balance - b.balance || a.studentName.localeCompare(b.studentName));
}
export const balanceOf = (entries, studentId) => entries.filter((e) => e.studentId === studentId)
  .reduce((s, e) => s + (e.kind === 'topup' ? e.amount : -e.amount), 0);
export { rupee, DATE };
