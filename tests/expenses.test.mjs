// Mark 2, batch B3 (SA-211 to SA-220): expense and profit-and-loss rules (pure) and the REAL callable code run against an in-memory stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const X = new Function(pure('expense rules') + '\nreturn { cleanExpense, cleanRecurring, recurringDue, plAggregate, expMonthsBetween, EXP_CATEGORIES };')();
const today = '2026-12-02';
const good = { date: '2026-11-20', category: 'hosting', vendor: 'Hostinger', amount: 2400, note: 'Annual plan', product: '' };

test('SA-211: an expense needs a real date, a category, a payee and whole rupees; nothing is dated in the future or in a closed month', () => {
  const ok = X.cleanExpense(good, today, []); assert.equal(ok.ok, true); assert.equal(ok.expense.month, '2026-11'); assert.equal(ok.expense.ratePct, 0);
  const bad = [{ date: '2026-02-30' }, { date: '2026-12-03' }, { date: 'x' }, { category: 'tea' }, { vendor: '  ' }, { amount: 0 }, { amount: 12.5 }, { amount: '500' }, { amount: 100000001 }, { product: 'cinema' }];
  for (const b of bad) assert.equal(X.cleanExpense({ ...good, ...b }, today, []).ok, false, JSON.stringify(b));
  assert.equal(X.cleanExpense(good, today, ['2026-11']).ok, false, 'closed month');
  assert.equal(X.cleanExpense({ ...good, date: '2026-12-02' }, today, []).ok, true, 'today is allowed');
  assert.equal(X.cleanExpense({ ...good, note: 'n'.repeat(500), vendor: 'v'.repeat(500) }, today, []).expense.note.length, 200);
});
test('SA-217: a commission with a rate must equal rate x sales; without a rate any amount is accepted', () => {
  const c = { ...good, category: 'commission', vendor: 'Agent Rahim', basis: 50000, ratePct: 10, amount: 5000, schoolId: 'abcd' };
  assert.equal(X.cleanExpense(c, today, []).ok, true); assert.equal(X.cleanExpense(c, today, []).expense.basis, 50000);
  assert.equal(X.cleanExpense({ ...c, amount: 4999 }, today, []).ok, false); assert.equal(X.cleanExpense({ ...c, basis: 0 }, today, []).ok, false);
  assert.equal(X.cleanExpense({ ...c, ratePct: 0 }, today, []).ok, false); assert.equal(X.cleanExpense({ ...c, ratePct: 101 }, today, []).ok, false);
  assert.equal(X.cleanExpense({ ...c, ratePct: undefined, basis: undefined, amount: 777 }, today, []).ok, true);
  assert.equal(X.cleanExpense({ ...c, basis: 333, ratePct: 10, amount: 33 }, today, []).ok, true, '33.3 rounds to 33');
});
test('SA-212: recurring rules are validated, and an entry falls due only on or after its day, inside its months, while active', () => {
  const r = { category: 'domain', vendor: 'GoDaddy', amount: 100, dayOfMonth: 5, startMonth: '2026-10', endMonth: '2027-01', product: '' };
  assert.equal(X.cleanRecurring(r).ok, true);
  for (const b of [{ dayOfMonth: 0 }, { dayOfMonth: 29 }, { dayOfMonth: 1.5 }, { startMonth: '2026-13' }, { endMonth: '2026-09' }, { amount: 0 }, { category: 'x' }, { vendor: '' }]) assert.equal(X.cleanRecurring({ ...r, ...b }).ok, false, JSON.stringify(b));
  assert.equal(X.cleanRecurring({ ...r, endMonth: '' }).ok, true);
  const rec = { ...r, active: true };
  assert.equal(X.recurringDue(rec, '2026-12', '2026-12-05'), '2026-12-05'); assert.equal(X.recurringDue(rec, '2026-12', '2026-12-04'), '', 'not yet the 5th');
  assert.equal(X.recurringDue(rec, '2026-09', '2026-12-05'), '', 'before the start'); assert.equal(X.recurringDue(rec, '2027-02', '2027-03-01'), '', 'after the end');
  assert.equal(X.recurringDue({ ...rec, active: false }, '2026-12', '2026-12-31'), ''); assert.equal(X.recurringDue(rec, '2026-12', '2026-12-31'), '2026-12-05');
  assert.equal(X.recurringDue({ ...rec, endMonth: '' }, '2030-01', '2030-01-09'), '2030-01-05', 'no end month runs on');
});
test('SA-218 to SA-220: profit and loss splits direct and operating costs, gives margins, ignores voided entries and out-of-range months', () => {
  const months = ['2026-10', '2026-11'];
  const expenses = [{ month: '2026-10', category: 'hosting', amount: 1000, product: 'schools' }, { month: '2026-10', category: 'marketing', amount: 3000, product: '' }, { month: '2026-11', category: 'firebase', amount: 500, product: 'schools' },
    { month: '2026-11', category: 'payroll', amount: 2000, product: 'tuition' }, { month: '2026-11', category: 'commission', amount: 700, product: '' }, { month: '2026-11', category: 'tools', amount: 99999, voided: true }, { month: '2026-09', category: 'tools', amount: 8888 }, { month: '2026-11', category: 'mystery', amount: 5 }];
  const p = X.plAggregate({ months, expenses, revenueByMonth: { '2026-10': 10000, '2026-11': 5000 }, revenueByPlan: { basic: 12000, pro: 3000 } });
  assert.deepEqual(p.months.map((m) => [m.revenue, m.direct, m.operating, m.gross, m.net]), [[10000, 1000, 3000, 9000, 6000], [5000, 500, 2700, 4500, 1800]]);
  assert.deepEqual(p.totals, { revenue: 15000, direct: 1500, operating: 5700, gross: 13500, net: 7800, grossMarginPct: 90, operatingMarginPct: 52 });
  assert.equal(p.categories.find((c) => c.key === 'tools').amount, 0); assert.equal(p.categories.find((c) => c.key === 'marketing').amount, 3000);
  assert.deepEqual(p.products.map((x) => [x.key, x.revenue, x.expenses, x.profit]), [['schools', 15000, 1500, 13500], ['tuition', 0, 2000, -2000], ['coaching', 0, 0, 0]]);
  assert.equal(p.sharedExpenses, 3700); assert.deepEqual(p.plans.map((x) => x.plan), ['basic', 'pro']);
  const none = X.plAggregate({ months: ['2026-10'], expenses: [{ month: '2026-10', category: 'hosting', amount: 100 }], revenueByMonth: {}, revenueByPlan: {} });
  assert.equal(none.totals.grossMarginPct, null); assert.equal(none.totals.net, -100); assert.equal(none.months[0].net, -100);
  assert.equal(X.plAggregate({ months: ['2026-10'], expenses: [{ month: '2026-10', category: 'hosting', amount: -50 }], revenueByMonth: {}, revenueByPlan: {} }).totals.direct, 0, 'a negative amount is ignored');
});
test('month ranges: inclusive, ordered, capped', () => {
  assert.deepEqual(X.expMonthsBetween('2026-11', '2027-02', 24), ['2026-11', '2026-12', '2027-01', '2027-02']); assert.deepEqual(X.expMonthsBetween('2026-05', '2026-05', 24), ['2026-05']);
  assert.equal(X.expMonthsBetween('2026-05', '2026-04', 24), null); assert.equal(X.expMonthsBetween('2024-01', '2026-12', 24), null); assert.equal(X.expMonthsBetween('2026-1', '2026-12', 24), null);
  assert.equal(X.expMonthsBetween('2025-01', '2026-12', 24).length, 24);
});

// ---------- the real callable code on a stand-in database ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    where: (f, op, v) => query(path, [...filters, [f, v, op]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
      if (ord) keys.sort((a, b) => { const x = store.get(a)[ord[0]]; const y = store.get(b)[ord[0]]; const xv = x && x.ms !== undefined ? x.ms : x; const yv = y && y.ms !== undefined ? y.ms : y; return (xv < yv ? -1 : xv > yv ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
      const docs = keys.slice(0, lim).map(live); return { docs, size: docs.length };
    } });
  const ref = (p) => ({ path: p, async get() { return live(p); },
    async create(v) { if (store.has(p)) throw Object.assign(new Error('exists'), { code: 6 }); store.set(p, { ...v }); }, async set(v) { store.set(p, { ...v }); } });
  const writeSet = (p, v, merge) => { store.set(p, merge ? { ...(store.get(p) || {}), ...v } : { ...v }); };
  const db = {
    store, collection: (p) => query(p), doc: ref, getAll: async (...r) => r.map((x) => live(x.path)),
    async runTransaction(fn) {
      const writes = []; const tx = {
        get: async (x) => (x.path ? live(x.path) : x.get()),
        create: (r, v) => { if (store.has(r.path) || writes.some((w) => w[1] === r.path && w[0] === 'create')) throw Object.assign(new Error('exists'), { code: 'already-exists' }); writes.push(['create', r.path, v]); },
        set: (r, v) => writes.push(['set', r.path, v]), update: (r, v) => writes.push(['update', r.path, v]) };
      const out = await fn(tx);
      for (const [kind, p, v] of writes) { if (kind === 'update') writeSet(p, v, true); else writeSet(p, v, false); }
      return out;
    } };
  return db;
}
const slice = src.slice(src.indexOf('// --- revenue rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.');
    seen.push(options && options.sensitive === true); return { uid: 'admin1', email: 'admin1@example.com' };
  };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, actorEmail: email, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const Timestamp = { now: () => ({ ms: Date.now(), toMillis: () => Date.now() }) };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, HttpsError, newEventId, accessAudit, Timestamp, logger);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const ist = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const thisMonth = ist.slice(0, 7);
const prev = (m, n) => { let y = +m.slice(0, 4); let k = +m.slice(5) - n; while (k < 1) { k += 12; y--; } while (k > 12) { k -= 12; y++; } return y + '-' + String(k).padStart(2, '0'); };
const m1 = prev(thisMonth, 1); const m2 = prev(thisMonth, 2);
const seed = () => ({
  'schools/abcd': { name: 'ABCD School' }, 'schools/abcd/billing/main': { status: 'active', plan: 'basic', monthlyPrice: 4999 },
  'schools/abcd/invoices/i1': { period: m1, amount: 4999, dueOn: m1 + '-05', paidOn: m1 + '-04', status: 'paid' },
  'schools/abcd/invoices/i2': { period: m2, amount: 4999, dueOn: m2 + '-05', paidOn: m2 + '-04', status: 'paid', refunded: 999 },
  'schools/abcd/invoices/i3': { period: thisMonth, amount: 4999, dueOn: '2999-01-01', status: 'due' } });
const ex = (o) => ({ date: m1 + '-10', category: 'hosting', vendor: 'Hostinger', amount: 2000, note: '', reason: 'Monthly hosting bill', ...o });

test('every B3 function needs a platform administrator, and exactly the four that change data ask for the recent-MFA check', async () => {
  const { run, seen } = build(seed());
  const calls = [['adminExpenseSave', ex()], ['adminExpenseVoid', { id: 'E-000001', reason: 'Entered by mistake' }], ['adminExpenseList', {}], ['adminRecurringSave', { reason: 'Monthly domain renewal' }], ['adminRecurringList', {}], ['adminRecurringRun', { month: thisMonth, reason: 'Month start run' }], ['adminProfitLoss', {}]];
  for (const [n, d] of calls) { assert.equal(await code(run(n, d, null)), 'unauthenticated', n); assert.equal(await code(run(n, d, 'stranger')), 'permission-denied', n); }
  seen.length = 0; const flags = {}; for (const [n, d] of calls) { const b = seen.length; await code(run(n, d)); flags[n] = seen[b]; }
  assert.deepEqual(Object.keys(flags).filter((n) => flags[n]).sort(), ['adminExpenseSave', 'adminExpenseVoid', 'adminRecurringRun', 'adminRecurringSave']);
});
test('SA-211: saving an expense needs a reason, is audited, keeps the month, and the list shows it with a total', async () => {
  const { run, db } = build(seed());
  assert.equal(await code(run('adminExpenseSave', ex({ reason: 'short' }))), 'invalid-argument'); assert.equal(await code(run('adminExpenseSave', ex({ amount: 0 }))), 'invalid-argument');
  assert.equal(await code(run('adminExpenseSave', ex({ date: '2999-01-01' }))), 'invalid-argument');
  const a = await run('adminExpenseSave', ex()); await run('adminExpenseSave', ex({ category: 'marketing', vendor: 'Ads', amount: 500 })); await run('adminExpenseSave', ex({ date: m2 + '-03', amount: 40 }));
  const saved = db.store.get('platformExpenses/' + a.id); assert.equal(saved.month, m1); assert.equal(saved.voided, false); assert.ok(saved.auditId);
  assert.equal([...db.store.keys()].filter((k) => k.startsWith('platformAudit/')).length, 3);
  const l = await run('adminExpenseList', { month: m1 }); assert.equal(l.count, 2); assert.equal(l.total, 2500);
  assert.equal((await run('adminExpenseList', { month: m1, category: 'marketing' })).items.length, 1); assert.equal(await code(run('adminExpenseList', { month: '2026-13' })), 'invalid-argument');
});
test('SA-211: voiding keeps the entry, needs a reason, leaves it out of the total, and a second void changes nothing', async () => {
  const { run, db } = build(seed()); const a = await run('adminExpenseSave', ex());
  assert.equal(await code(run('adminExpenseVoid', { id: a.id, reason: 'no' })), 'invalid-argument'); assert.equal(await code(run('adminExpenseVoid', { id: 'E-999999', reason: 'Not there at all' })), 'not-found');
  assert.equal((await run('adminExpenseVoid', { id: a.id, reason: 'Entered twice by mistake' })).unchanged, false);
  assert.equal(db.store.get('platformExpenses/' + a.id).voided, true); assert.equal(db.store.get('platformExpenses/' + a.id).amount, 2000, 'the record stays');
  assert.equal((await run('adminExpenseVoid', { id: a.id, reason: 'Entered twice by mistake' })).unchanged, true);
  const l = await run('adminExpenseList', { month: m1 }); assert.equal(l.items.length, 1); assert.equal(l.total, 0); assert.equal(l.count, 0);
});
test('SA-212: a recurring rule runs once per month even if run twice, skips months before its start, and a closed month is refused', async () => {
  const { run, db } = build(seed());
  const rec = (o) => run('adminRecurringSave', { reason: 'Monthly hosting plan', category: 'hosting', vendor: 'Hostinger', amount: 300, dayOfMonth: 1, startMonth: m2, ...o });
  assert.equal(await code(rec({ dayOfMonth: 31 })), 'invalid-argument'); const r = await rec({}); await rec({ category: 'domain', vendor: 'GoDaddy', amount: 50, startMonth: thisMonth, dayOfMonth: 28 });
  assert.equal((await run('adminRecurringList', {})).items.length, 2);
  const first = await run('adminRecurringRun', { month: m1, reason: 'Catch up last month' }); assert.deepEqual([first.created, first.existing], [1, 0]);
  const again = await run('adminRecurringRun', { month: m1, reason: 'Catch up last month' }); assert.deepEqual([again.created, again.existing], [0, 1], 'no doubling');
  assert.equal([...db.store.keys()].filter((k) => k.startsWith('platformExpenses/RX_')).length, 1);
  assert.equal(await code(run('adminRecurringRun', { month: prev(thisMonth, -1), reason: 'Run a future month' })), 'invalid-argument');
  db.store.set('platformPeriods/' + m2, { closed: true }); const closed = await run('adminRecurringRun', { month: m2, reason: 'Try a closed month' }); assert.equal(closed.created, 0);
  assert.equal(await code(run('adminExpenseSave', ex({ date: m2 + '-03' }))), 'invalid-argument', 'closed month refuses new expenses');
  const changed = await run('adminRecurringSave', { id: r.id, reason: 'Switch this rule off now', category: 'hosting', vendor: 'Hostinger', amount: 300, dayOfMonth: 1, startMonth: m2, active: false });
  assert.equal(db.store.get('platformRecurring/' + changed.id).active, false); assert.equal(await code(run('adminRecurringSave', { id: 'R-nope1', reason: 'Edit a missing rule', category: 'hosting', vendor: 'v', amount: 1, dayOfMonth: 1, startMonth: m2 })), 'not-found');
});
test('the nightly job makes the due entries once and writes a job record', async () => {
  const { fns, db } = build(seed()); db.store.set('platformRecurring/R-1', { category: 'tools', vendor: 'Figma', amount: 120, dayOfMonth: 1, startMonth: m2, endMonth: '', product: '', active: true });
  await fns.expenseRecurringScheduled.run(); await fns.expenseRecurringScheduled.run();
  assert.equal(db.store.has('platformExpenses/RX_R-1_' + thisMonth), true); assert.equal([...db.store.keys()].filter((k) => k.startsWith('platformExpenses/RX_R-1_')).length, 1);
  assert.equal(db.store.get('platformJobs/expenses-' + ist).existing, 1, 'the second run found it');
});
test('SA-218 to SA-220: profit and loss uses real invoices after refunds, the saved expenses, and refuses bad ranges', async () => {
  const { run } = build(seed());
  await run('adminExpenseSave', ex({ amount: 1000 })); await run('adminExpenseSave', ex({ category: 'marketing', vendor: 'Ads', amount: 500 })); const gone = await run('adminExpenseSave', ex({ amount: 9999 })); await run('adminExpenseVoid', { id: gone.id, reason: 'Entered by mistake' });
  const p = await run('adminProfitLoss', { from: m2, to: m1 });
  assert.deepEqual(p.months.map((m) => [m.month, m.revenue, m.direct, m.operating]), [[m2, 4999 - 999, 0, 0], [m1, 4999, 1000, 500]]);
  assert.equal(p.totals.revenue, 8999); assert.equal(p.totals.net, 8999 - 1500); assert.equal(p.plans[0].plan, 'basic'); assert.equal(p.plans[0].revenue, 8999);
  assert.equal(p.products.find((x) => x.key === 'schools').revenue, 8999); assert.equal(p.sharedExpenses, 1500);
  assert.equal(await code(run('adminProfitLoss', { from: m1, to: m2 })), 'invalid-argument'); assert.equal(await code(run('adminProfitLoss', { from: '2020-01', to: m1 })), 'invalid-argument');
  assert.equal(await code(run('adminProfitLoss', { from: m1, to: prev(thisMonth, -1) })), 'invalid-argument', 'future');
  const dflt = await run('adminProfitLoss', {}); assert.ok(dflt.months.length >= 1 && dflt.to === thisMonth);
});
