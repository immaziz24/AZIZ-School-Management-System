// Mark 2, batch B2 (SA-044, SA-222 to SA-226, SA-229, SA-230): billing rules (pure) and the REAL callable code run against an in-memory stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const R = new Function(pure('billing rules') + '\nreturn { invReceived, invState, buildStatement, prorate, gstSplit, cleanCoupon, couponPlan, noteCheck, periodPlan, cleanTax };')();
const REV = new Function(pure('revenue rules') + '\nreturn { revAggregate, revMonthCollected };')();
const DASH = new Function(pure('dashboard rules') + '\nreturn { dashAggregate };')();
const NOW = Date.parse('2026-12-02T05:00:00Z');

test('SA-044: an invoice with no amountPaid but status paid counts as paid in full; the real state comes from the due date', () => {
  assert.equal(R.invReceived({ amount: 4999, status: 'paid' }), 4999);
  assert.equal(R.invReceived({ amount: 4999, status: 'due' }), 0);
  assert.equal(R.invReceived({ amount: 4999, status: 'due', amountPaid: 1000 }), 1000);
  assert.deepEqual(R.invState({ amount: 4999, dueOn: '2026-11-05', status: 'due' }, '2026-12-02'), { amount: 4999, received: 0, owing: 4999, state: 'overdue', daysLate: 27 });
  assert.equal(R.invState({ amount: 1000, dueOn: '2026-12-20', status: 'due', amountPaid: 400 }, '2026-12-02').state, 'part');
  assert.equal(R.invState({ amount: 1000, dueOn: '2026-12-20', status: 'due' }, '2026-12-02').state, 'due');
  assert.equal(R.invState({ amount: 1000, dueOn: '2026-11-20', status: 'paid' }, '2026-12-02').owing, 0);
});
test('the three copies of the received-money rule (billing, revenue, dashboard) agree', () => {
  const cases = [{ amount: 500, status: 'paid' }, { amount: 500, status: 'due' }, { amount: 500, status: 'due', amountPaid: 120 }, { amount: 500, status: 'paid', amountPaid: 500 }, { amount: 'x', status: 'paid' }, { amount: 500, status: 'due', amountPaid: 0 }];
  for (const c of cases) {
    const a = R.invReceived(c);
    const rev = REV.revAggregate({ schools: [{ id: 'a', billing: { plan: 'p', status: 'active', monthlyPrice: 1 }, invoices: [{ ...c, paidOn: '2026-12-01' }] }], institutions: [], nowMs: NOW });
    assert.equal(rev.totalRevenue, a, JSON.stringify(c) + ' revenue');
    const dash = DASH.dashAggregate({ schools: [{ id: 'a', name: 'A', billing: { status: 'active' }, usage: {}, unpaid: [], paid: [c] }], institutions: [], nowMs: NOW });
    assert.equal(dash.money.collectedThisMonth, a, JSON.stringify(c) + ' dashboard');
  }
});
test('the dashboard counts a past-due invoice as overdue and takes part payments off what is outstanding', () => {
  const d = DASH.dashAggregate({ schools: [{ id: 'a', name: 'A', billing: { status: 'active', monthlyPrice: 1 }, usage: {}, paid: [], unpaid: [
    { amount: 4999, status: 'overdue', dueOn: '2026-10-05' }, { amount: 4999, status: 'due', dueOn: '2026-11-05' }, { amount: 1000, status: 'due', dueOn: '2999-01-01', amountPaid: 300 }] }], institutions: [], nowMs: NOW });
  assert.equal(d.money.overdueCount, 2); assert.equal(d.money.outstanding, 4999 + 4999 + 700);
});
test('revenue counts old paid invoices that have no amountPaid, and forecasts the next month plainly', () => {
  const r = REV.revAggregate({ nowMs: NOW, institutions: [], schools: [
    { id: 'a', billing: { plan: 'basic', status: 'active', monthlyPrice: 1000 }, invoices: [{ amount: 4999, status: 'paid', paidOn: '2026-11-04', dueOn: '2026-11-05' }, { amount: 4999, status: 'due', dueOn: '2026-11-05' }] },
    { id: 'b', billing: { plan: 'trial', status: 'trial' }, invoices: [] }, { id: 'c', billing: { plan: 'basic', status: 'active', monthlyPrice: 3000, startedOn: '2026-01-01' }, invoices: [] }] });
  assert.equal(r.totalRevenue, 4999); assert.equal(r.months[4].collected, 4999); assert.equal(r.receivable, 4999);
  assert.equal(r.mrr, 4000); assert.equal(r.trial.ratePct, 67, '2 paid, 1 in trial');
  assert.equal(r.forecast.nextMonthMrr, 4000 + Math.round(1 * 0.67 * 2000)); assert.equal(r.forecast.next12Months, r.forecast.nextMonthMrr * 12);
  assert.equal(REV.revMonthCollected([{ invoices: [{ amount: 100, status: 'paid', paidOn: '2026-10-02' }, { amount: 100, amountPaid: 100, refunded: 30, paidOn: '2026-10-09' }, { amount: 5, status: 'paid', paidOn: '2026-11-01' }] }], '2026-10'), 170);
});
test('SA-226: a statement lists invoices, payments, refunds and notes in date order with a running balance', () => {
  const s = R.buildStatement({
    invoices: [{ id: 'inv-1', period: '2026-10', amount: 1000, status: 'paid', dueOn: '2026-10-05', paidOn: '2026-10-04' }, { id: 'inv-2', period: '2026-11', amount: 1000, status: 'due', dueOn: '2026-11-05', amountPaid: 300 }, { id: 'inv-3', period: '2026-12', amount: 500, amountPaid: 500, refunded: 100, status: 'paid', dueOn: '2026-12-05' }],
    notes: [{ id: 'N-1', kind: 'credit', amount: 200, date: '2026-11-10', invoiceId: 'inv-2', couponCode: 'WELCOME' }, { id: 'N-2', kind: 'debit', amount: 50, date: '2026-11-11' }] });
  assert.deepEqual(s.lines.map((l) => [l.date, l.type, l.debit, l.credit, l.balance]), [
    ['2026-10-04', 'payment', 0, 1000, -1000], ['2026-10-05', 'invoice', 1000, 0, 0], ['2026-11-05', 'invoice', 1000, 0, 1000], ['2026-11-05', 'payment', 0, 300, 700, ],
    ['2026-11-10', 'credit-note', 0, 200, 500], ['2026-11-11', 'debit-note', 50, 0, 550], ['2026-12-05', 'invoice', 500, 0, 1050], ['2026-12-05', 'refund', 100, 0, 1150], ['2026-12-05', 'payment', 0, 500, 650]]);
  assert.equal(s.closing, 650); assert.equal(s.debits, 2650); assert.equal(s.credits, 2000);
  const part = R.buildStatement({ invoices: [{ id: 'inv-1', period: '2026-10', amount: 1000, status: 'due', dueOn: '2026-10-05' }, { id: 'inv-2', period: '2026-11', amount: 1000, status: 'due', dueOn: '2026-11-05' }, { id: 'inv-3', period: '2026-12', amount: 7, status: 'due', dueOn: '2026-12-05' }], notes: [], from: '2026-11-01', to: '2026-11-30' });
  assert.equal(part.opening, 1000, 'the unpaid October invoice is carried in as the opening balance'); assert.deepEqual(part.lines.map((l) => l.type), ['invoice']); assert.equal(part.closing, 2000, 'December is after the range');
  assert.equal(R.buildStatement({ invoices: [{ id: 'x', period: '2026-10', amount: 1000, status: 'paid', dueOn: '2026-10-05' }], notes: [], from: '2026-11-01' }).opening, 0);
  assert.match(R.buildStatement({ invoices: [{ id: 'x', period: '2026-10', amount: 10, status: 'paid', dueOn: '2026-10-05' }], notes: [] }).lines[1].text, /date not recorded/);
});
test('SA-222: proration credits the unused days of the old price and charges them at the new price', () => {
  assert.deepEqual(R.prorate({ oldMonthly: 1000, newMonthly: 2000, changeOn: '2026-12-16' }), { ok: true, daysInMonth: 31, daysLeft: 16, credit: 516, charge: 1032, net: 516, from: '2026-12-16', to: '2026-12-31' });
  const first = R.prorate({ oldMonthly: 900, newMonthly: 600, changeOn: '2026-02-01' }); assert.equal(first.daysLeft, 28); assert.equal(first.net, -300, 'a full month: credit 900, charge 600');
  assert.equal(R.prorate({ oldMonthly: 1000, newMonthly: 1000, changeOn: '2026-11-30' }).net, 0);
  for (const bad of [{ changeOn: '2026-13-01' }, { changeOn: '2026-02-30' }, { changeOn: 'tomorrow' }, { changeOn: '2026-12-01', newMonthly: -5 }]) assert.equal(R.prorate({ oldMonthly: 1, newMonthly: 2, ...bad }).ok, false, JSON.stringify(bad));
});
test('SA-224: GST is split into CGST and SGST inside the state and IGST outside, with and without tax already in the price', () => {
  assert.deepEqual(R.gstSplit({ amount: 1000, ratePct: 18, inclusive: false, sameState: true }), { base: 1000, tax: 180, total: 1180, cgst: 90, sgst: 90, igst: 0 });
  assert.deepEqual(R.gstSplit({ amount: 1180, ratePct: 18, inclusive: true, sameState: false }), { base: 1000, tax: 180, total: 1180, cgst: 0, sgst: 0, igst: 180 });
  const odd = R.gstSplit({ amount: 101, ratePct: 5, inclusive: false, sameState: true }); assert.equal(odd.cgst + odd.sgst, odd.tax); assert.equal(odd.total, 101 + 5);
  assert.equal(R.cleanTax({ gstin: '19ABCDE1234F1Z5', stateCode: '19', ratePct: 18 }).ok, true);
  for (const bad of [{ gstin: '19ABCDE1234F1Z', stateCode: '19', ratePct: 18 }, { gstin: '29ABCDE1234F1Z5', stateCode: '19', ratePct: 18 }, { stateCode: '1', ratePct: 18 }, { stateCode: '19', ratePct: 40 }, { stateCode: '19', ratePct: 'x' }, { stateCode: '19', ratePct: 18, sac: 'AB' }]) assert.equal(R.cleanTax(bad).ok, false, JSON.stringify(bad));
});
test('SA-223: coupon rules - code shape, percent or fixed, expiry, use limit, never more than is owed', () => {
  assert.deepEqual(R.cleanCoupon({ code: ' welcome10 ', kind: 'percent', value: 10, maxUses: 5, expiresOn: '2027-01-31' }), { ok: true, coupon: { code: 'WELCOME10', kind: 'percent', value: 10, maxUses: 5, expiresOn: '2027-01-31' } });
  for (const bad of [{ code: 'ab', kind: 'percent', value: 10 }, { code: 'GOOD1', kind: 'other', value: 10 }, { code: 'GOOD1', kind: 'percent', value: 101 }, { code: 'GOOD1', kind: 'percent', value: 10.5 }, { code: 'GOOD1', kind: 'fixed', value: 0 }, { code: 'GOOD1', kind: 'fixed', value: 5, maxUses: -1 }, { code: 'GOOD1', kind: 'fixed', value: 5, expiresOn: '2027-02-30' }]) assert.equal(R.cleanCoupon(bad).ok, false, JSON.stringify(bad));
  const inv = { amount: 1000, owing: 600 }; const c = { active: true, kind: 'percent', value: 50, maxUses: 2, uses: 1, expiresOn: '2026-12-31' };
  assert.deepEqual(R.couponPlan(c, inv, '2026-12-02'), { ok: true, amount: 500 });
  assert.equal(R.couponPlan({ ...c, value: 100 }, inv, '2026-12-02').amount, 600, 'capped at what is owed');
  assert.equal(R.couponPlan({ ...c, kind: 'fixed', value: 5000 }, inv, '2026-12-02').amount, 600);
  for (const [co, iv, day] of [[{ ...c, active: false }, inv, '2026-12-02'], [c, inv, '2027-01-01'], [{ ...c, uses: 2 }, inv, '2026-12-02'], [c, { amount: 1000, owing: 0 }, '2026-12-02'], [{ ...c, value: 1 }, { amount: 10, owing: 10 }, '2026-12-02']]) assert.equal(R.couponPlan(co, iv, day).ok, false);
  assert.equal(R.couponPlan({ ...c, maxUses: 0, uses: 99999 }, inv, '2026-12-02').ok, true, '0 means no limit');
});
test('SA-225 and SA-230: note rules and period rules', () => {
  const ok = { kind: 'credit', amount: 100, date: '2026-12-02', invoiceOwing: 100, closedMonths: ['2026-09'] };
  assert.equal(R.noteCheck(ok).ok, true);
  for (const bad of [{ kind: 'refund' }, { amount: 0 }, { amount: 1.5 }, { amount: 10000001 }, { date: '2026-12-32' }, { date: '2026-09-15' }, { invoiceOwing: 99 }]) assert.equal(R.noteCheck({ ...ok, ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(R.noteCheck({ ...ok, kind: 'debit', invoiceOwing: 1 }).ok, true, 'a debit note is not limited by what is owed');
  assert.equal(R.noteCheck({ ...ok, invoiceOwing: null }).ok, true, 'a note not tied to an invoice has no cap');
  assert.deepEqual(R.periodPlan({ month: '2026-11', wantClosed: true, existingClosed: false, nowMs: NOW }), { ok: true, change: true });
  assert.equal(R.periodPlan({ month: '2026-12', wantClosed: true, existingClosed: false, nowMs: NOW }).ok, false, 'the current month cannot be closed');
  assert.equal(R.periodPlan({ month: '2027-01', wantClosed: true, existingClosed: false, nowMs: NOW }).ok, false);
  assert.equal(R.periodPlan({ month: '2026-11', wantClosed: true, existingClosed: true, nowMs: NOW }).change, false);
  assert.equal(R.periodPlan({ month: '2026-11', wantClosed: false, existingClosed: true, nowMs: NOW }).change, true);
  for (const bad of [{ month: '2026-13' }, { month: '26-11' }, { wantClosed: 'yes' }]) assert.equal(R.periodPlan({ month: '2026-11', wantClosed: true, existingClosed: false, nowMs: NOW, ...bad }).ok, false);
});

// ---------- the real callable code against an in-memory database ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    where: (f, op, v) => query(path, [...filters, [f, v]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v]) => store.get(k)[f] === v));
      if (ord) keys.sort((a, b) => { const x = store.get(a)[ord[0]]; const y = store.get(b)[ord[0]]; const xv = x && x.ms !== undefined ? x.ms : x; const yv = y && y.ms !== undefined ? y.ms : y; return (xv < yv ? -1 : xv > yv ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
      const docs = keys.slice(0, lim).map(live); return { docs, size: docs.length };
    } });
  const ref = (p) => ({ path: p, async get() { return live(p); } });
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
  return { db, run, seen };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const seed = () => ({
  'schools/abcd': { name: 'ABCD School' }, 'schools/other': { name: 'Other School' },
  'schools/abcd/billing/main': { status: 'active', plan: 'basic', monthlyPrice: 4999 }, 'schools/other/billing/main': { status: 'active', plan: 'basic', monthlyPrice: 1000 },
  'schools/abcd/invoices/inv-2026-09': { period: '2026-09', amount: 4999, dueOn: '2026-09-05', paidOn: '2026-09-04', status: 'paid' },
  'schools/abcd/invoices/inv-2026-10': { period: '2026-10', amount: 4999, dueOn: '2026-10-05', status: 'overdue' },
  'schools/abcd/invoices/inv-2026-11': { period: '2026-11', amount: 4999, dueOn: '2026-11-05', status: 'due' },
  'schools/other/invoices/o-1': { period: '2026-10', amount: 1000, dueOn: '2026-10-05', status: 'due' },
  'platformConfig/tax': undefined,
}); delete seed.x;
const fresh = () => { const s = seed(); for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k]; return build(s); };

test('every new billing function needs a platform administrator, and exactly the changing ones ask for the recent-MFA check', async () => {
  const { run, seen } = fresh();
  const calls = [['adminAccountStatement', { schoolId: 'abcd' }], ['adminBillingNoteCreate', { schoolId: 'abcd', kind: 'credit', amount: 5, reason: 'goodwill credit' }], ['adminBillingNoteList', {}], ['adminCouponSave', {}], ['adminCouponList', {}], ['adminCouponApply', {}],
    ['adminPlanChangeQuote', { schoolId: 'abcd', newMonthly: 100 }], ['adminTaxGet', {}], ['adminTaxSet', {}], ['adminPeriodList', {}], ['adminPeriodSet', {}]];
  for (const [n, d] of calls) { assert.equal(await code(run(n, d, null)), 'unauthenticated', n); assert.equal(await code(run(n, d, 'stranger')), 'permission-denied', n); }
  seen.length = 0;
  const flags = {}; for (const [n, d] of calls) { const before = seen.length; await code(run(n, d)); flags[n] = seen[before]; }
  assert.deepEqual(Object.keys(flags).filter((n) => flags[n]).sort(), ['adminBillingNoteCreate', 'adminCouponApply', 'adminCouponSave', 'adminPeriodSet', 'adminTaxSet']);
});
test('SA-226: the statement of a real-looking school reconciles, counts the old paid invoice, and is limited to one school', async () => {
  const { run } = fresh(); const s = await run('adminAccountStatement', { schoolId: 'abcd' });
  assert.equal(s.school.name, 'ABCD School'); assert.equal(s.debits, 3 * 4999); assert.equal(s.credits, 4999); assert.equal(s.closing, 2 * 4999);
  assert.ok(s.lines.some((l) => l.type === 'payment' && l.date === '2026-09-04'));
  assert.equal((await run('adminAccountStatement', { schoolId: 'other' })).closing, 1000);
  assert.equal(await code(run('adminAccountStatement', { schoolId: 'nope-school' })), 'not-found'); assert.equal(await code(run('adminAccountStatement', { schoolId: 'abcd', from: 'x' })), 'invalid-argument');
});
test('SA-225: credit and debit notes need a reason, respect what is owed, are audited, and change the statement, not the invoice', async () => {
  const { run, db } = fresh(); const base = { schoolId: 'abcd', invoiceId: 'inv-2026-11', kind: 'credit', amount: 1000, reason: 'Goodwill credit for downtime' };
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, reason: 'short' })), 'invalid-argument');
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, invoiceId: 'inv-none' })), 'not-found');
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, amount: 5000 })), 'failed-precondition', 'more than the 4999 owed');
  const before = JSON.stringify(db.store.get('schools/abcd/invoices/inv-2026-11'));
  const a = await run('adminBillingNoteCreate', base); assert.ok(a.id);
  assert.equal(JSON.stringify(db.store.get('schools/abcd/invoices/inv-2026-11')), before, 'the invoice is untouched');
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, amount: 4000 })), 'failed-precondition', '1000 already credited, only 3999 left');
  assert.equal(await code(run('adminBillingNoteCreate', { ...base, amount: 3999 })), 'ok');
  const audits = [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v);
  assert.equal(audits.filter((x) => x.action === 'billing-credit-note').length, 2); assert.ok(audits.every((x) => x.reason.length >= 10));
  assert.equal((await run('adminAccountStatement', { schoolId: 'abcd' })).closing, 2 * 4999 - 4999);
  await run('adminBillingNoteCreate', { schoolId: 'abcd', kind: 'debit', amount: 250, reason: 'Late fee for October' });
  const list = await run('adminBillingNoteList', { schoolId: 'abcd' }); assert.equal(list.items.length, 3); assert.equal((await run('adminBillingNoteList', { schoolId: 'other' })).items.length, 0);
});
test('SA-223: a coupon is saved, applied once per invoice as a credit note, counted, and limited by its rules', async () => {
  const { run, db } = fresh(); const mk = (o) => run('adminCouponSave', { reason: 'Launch offer for new schools', code: 'WELCOME', kind: 'percent', value: 10, maxUses: 2, ...o });
  assert.equal(await code(mk({ reason: 'x' })), 'invalid-argument'); assert.equal(await code(mk({ value: 500 })), 'invalid-argument'); assert.equal((await mk({})).code, 'WELCOME');
  const apply = (o) => run('adminCouponApply', { schoolId: 'abcd', invoiceId: 'inv-2026-11', code: 'welcome', reason: 'Welcome coupon applied', ...o });
  const r = await apply({}); assert.equal(r.amount, 499, '10 percent of 4999, rounded down');
  assert.equal(db.store.get('platformCoupons/WELCOME').uses, 1);
  assert.equal(await code(apply({})), 'already-exists', 'once per invoice'); assert.equal(db.store.get('platformCoupons/WELCOME').uses, 1);
  assert.equal(await code(apply({ code: 'NOPE1' })), 'not-found'); assert.equal(await code(apply({ invoiceId: 'inv-2026-09' })), 'failed-precondition', 'already paid');
  assert.equal(await code(apply({ invoiceId: 'inv-2026-10' })), 'ok'); assert.equal(await code(apply({ schoolId: 'other', invoiceId: 'o-1' })), 'failed-precondition', 'used the most times allowed');
  await mk({ code: 'OLDONE', value: 5, maxUses: 0, expiresOn: '2020-01-01' }); assert.equal(await code(apply({ schoolId: 'other', invoiceId: 'o-1', code: 'OLDONE' })), 'failed-precondition', 'expired');
  await mk({ code: 'OFFFF', value: 5, maxUses: 0, active: false }); assert.equal(await code(apply({ schoolId: 'other', invoiceId: 'o-1', code: 'OFFFF' })), 'failed-precondition', 'switched off');
  const notes = (await run('adminBillingNoteList', {})).items; assert.equal(notes.filter((n) => n.couponCode === 'WELCOME').length, 2);
  const list = await run('adminCouponList', {}); assert.deepEqual(list.items.map((c) => [c.code, c.uses]), [['OFFFF', 0], ['OLDONE', 0], ['WELCOME', 2]]);
});
test('SA-222: a plan-change quote writes nothing', async () => {
  const { run, db } = fresh(); const keys = db.store.size;
  const q = await run('adminPlanChangeQuote', { schoolId: 'other', newMonthly: 2000, changeOn: '2026-12-16' });
  assert.equal(q.oldMonthly, 1000); assert.equal(q.net, 516); assert.equal(db.store.size, keys);
  assert.equal(await code(run('adminPlanChangeQuote', { schoolId: 'other', newMonthly: 'x' })), 'invalid-argument'); assert.equal(await code(run('adminPlanChangeQuote', { schoolId: 'other', newMonthly: 5, changeOn: '2026-02-30' })), 'invalid-argument');
});
test('SA-224: tax settings are checked, saved, audited, and used for the GST line of a statement', async () => {
  const { run, db } = fresh(); assert.equal((await run('adminTaxGet', {})).tax, null);
  assert.equal(await code(run('adminTaxSet', { reason: 'Set our GST details', gstin: 'BAD', stateCode: '19', ratePct: 18 })), 'invalid-argument');
  assert.equal(await code(run('adminTaxSet', { reason: 'x', stateCode: '19', ratePct: 18 })), 'invalid-argument');
  await run('adminTaxSet', { reason: 'Set our GST details', gstin: '19ABCDE1234F1Z5', stateCode: '19', ratePct: 18, legalName: 'AZIZ', inclusive: false });
  assert.equal((await run('adminTaxGet', {})).tax.ratePct, 18); assert.ok([...db.store.values()].some((v) => v && v.action === 'tax-settings'));
  const s = await run('adminAccountStatement', { schoolId: 'abcd' }); assert.equal(s.gst.base, 3 * 4999); assert.equal(s.gst.tax, Math.round(3 * 4999 * 0.18)); assert.equal(s.gst.placeKnown, false); assert.equal(s.gst.igst, 0);
  db.store.set('schools/abcd', { name: 'ABCD School', stateCode: '29' });
  const far = await run('adminAccountStatement', { schoolId: 'abcd' }); assert.equal(far.gst.cgst, 0); assert.equal(far.gst.igst, far.gst.tax); assert.equal(far.gst.placeKnown, true);
});
test('SA-230: closing a period saves a snapshot and blocks notes dated inside it; reopening allows them again; both are audited', async () => {
  const { run, db } = fresh();
  assert.equal(await code(run('adminPeriodSet', { month: today.slice(0, 7), closed: true, reason: 'Month end close' })), 'invalid-argument', 'the current month cannot be closed');
  assert.equal(await code(run('adminPeriodSet', { month: '2026-09', closed: true, reason: 'x' })), 'invalid-argument');
  const r = await run('adminPeriodSet', { month: '2026-09', closed: true, reason: 'Month end close for September' });
  assert.equal(r.snapshot.collected, 4999, 'the old paid invoice with no amountPaid counts'); assert.equal(r.snapshot.receivableAtClose, 4999 * 2 + 1000);
  assert.equal((await run('adminPeriodSet', { month: '2026-09', closed: true, reason: 'Month end close for September' })).unchanged, true);
  assert.equal(await code(run('adminBillingNoteCreate', { schoolId: 'abcd', kind: 'debit', amount: 10, date: '2026-09-20', reason: 'Late adjustment in closed month' })), 'failed-precondition');
  assert.equal(await code(run('adminBillingNoteCreate', { schoolId: 'abcd', kind: 'debit', amount: 10, date: '2026-10-20', reason: 'Adjustment in an open month' })), 'ok');
  assert.deepEqual((await run('adminPeriodList', {})).items.map((p) => [p.month, p.closed]), [['2026-09', true]]);
  await run('adminPeriodSet', { month: '2026-09', closed: false, reason: 'Reopen to fix a mistake' });
  assert.equal(await code(run('adminBillingNoteCreate', { schoolId: 'abcd', kind: 'debit', amount: 10, date: '2026-09-20', reason: 'Adjustment after reopening' })), 'ok');
  const actions = [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v.action); assert.ok(actions.includes('period-close') && actions.includes('period-reopen'));
});
test('the revenue callable counts the old paid invoices and shows credit and debit notes beside the receivable', async () => {
  const { run } = fresh(); await run('adminBillingNoteCreate', { schoolId: 'abcd', invoiceId: 'inv-2026-11', kind: 'credit', amount: 1000, reason: 'Goodwill credit for downtime' });
  const r = await run('adminRevenueAnalytics', {});
  assert.equal(r.totalRevenue, 4999); assert.equal(r.receivable, 4999 * 2 + 1000); assert.deepEqual(r.notes, { credits: 1000, debits: 0 }); assert.equal(r.receivableAfterNotes, 4999 * 2 + 1000 - 1000);
  assert.equal(r.mrr, 4999 + 1000); assert.ok(r.forecast.nextMonthMrr >= r.mrr);
});
test('the new functions never write to invoices, and the note, coupon, tax and period collections have no browser rules', () => {
  const calls = src.slice(src.indexOf('// Mark 2 batch B2'), src.indexOf('// --- tenant 360 rules begin'));
  assert.ok(!/schools\/' \+ schoolId \+ '\/invoices[^;]*\.(set|update|create)\(/.test(calls), 'no invoice writes');
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  for (const c of ['platformBillingNotes', 'platformCoupons', 'platformPeriods']) assert.ok(!rules.includes(c), c + ' has no browser rules');
  assert.ok(!/'tax'/.test(rules) && !/docId == 'tax'/.test(rules), 'platformConfig/tax is not reachable from the browser');
});
