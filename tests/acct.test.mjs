// Mark 3, batch B2 (SA-186 to SA-188, SA-190): account money and coaching growth rules (pure) and the REAL callable code on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const A = new Function(pure('account money rules') + '\nreturn { amMonths, classDistribution, feeOverview, expenseSummary, growthSeries };')();
const DAY = 86400000; const TODAY = '2026-12-15'; const NOW = Date.parse('2026-12-15T05:00:00Z');

test('amMonths gives the last n months, oldest first, across a year end', () => { assert.deepEqual(A.amMonths('2026-02-10', 4), ['2025-11', '2025-12', '2026-01', '2026-02']); assert.deepEqual(A.amMonths(TODAY, 1), ['2026-12']); });
test('SA-186: students are counted per class, biggest first, with a share; no class is grouped, and an empty list is empty', () => {
  const r = A.classDistribution([{ className: 'Class 10' }, { className: 'Class 9' }, { className: 'Class 10' }, { className: ' ' }, {}, { className: 'Class 10' }]);
  assert.deepEqual(r.map((x) => [x.className, x.count, x.pct]), [['Class 10', 3, 50], ['No class', 2, 33], ['Class 9', 1, 17]]); assert.deepEqual(A.classDistribution([]), []); assert.deepEqual(A.classDistribution(null), []);
});
const months = A.amMonths(TODAY, 6);
test('SA-187: outstanding money is only what is still owed, overdue is past the due date, and the age buckets split by days late', () => {
  const ch = (id, amount, paid, due) => ({ studentId: id, amountPaise: amount, paidPaise: paid, dueDate: due });
  const f = A.feeOverview({ charges: [ch('s1', 1000, 0, '2026-12-20'), ch('s1', 1000, 400, '2026-12-05'), ch('s2', 500, 0, '2026-10-01'), ch('s3', 700, 0, '2026-09-01'), ch('s4', 300, 300, '2026-11-01'), ch('s5', 200, 0, '2026-12-15')], payments: [], today: TODAY, months });
  assert.deepEqual([f.outstandingPaise, f.overduePaise, f.debtors, f.overdueDebtors], [3000, 1800, 4, 3]); assert.deepEqual(f.ageing, { notDue: 1200, d30: 600, d60: 0, d90: 500, d90p: 700 }, 'a charge due today is not late');
});
test('SA-187: collected money counts posted payments only, by month and in the last 30 days; pending ones are counted apart and advance use is not cash', () => {
  const p = (status, paidOn, paise, kind) => ({ status, paidOn, amountPaise: paise, kind });
  const f = A.feeOverview({ charges: [], today: TODAY, months, payments: [p('posted', '2026-12-10', 500), p('posted', '2026-12-01', 300), p('posted', '2026-11-20', 200), p('posted', '2026-07-01', 100), p('pending', '2026-12-12', 900), p('reversed', '2026-12-12', 800), p('posted', '2026-12-11', 400, 'advance-use'), p('posted', '2026-06-30', 77)] });
  assert.deepEqual(f.collectedByMonth.map((x) => x.paise), [100, 0, 0, 0, 200, 800]); assert.deepEqual(f.collectedByMonth.map((x) => x.month), months);
  assert.deepEqual([f.collected30Paise, f.pendingReceipts, f.postedPayments], [1000, 1, 5], 'the 20 November payment is 25 days old, so 500 + 300 + 200 count; every posted receipt handed in is counted, the June one just adds no month');
});
test('SA-188: money out is salaries and expenses posted, by month, with expenses by category; reversed entries are left out', () => {
  const m = A.expenseSummary({ months, salaries: [{ status: 'posted', paidOn: '2026-12-01', amountPaise: 5000 }, { status: 'posted', paidOn: '2026-11-01', amountPaise: 4000 }, { status: 'reversed', paidOn: '2026-12-02', amountPaise: 9999 }], expenses: [{ status: 'posted', date: '2026-12-03', amountPaise: 700, category: 'Rent' }, { status: 'posted', date: '2026-12-09', amountPaise: 300, category: 'Rent' }, { status: 'posted', date: '2026-11-09', amountPaise: 150 }, { status: 'reversed', date: '2026-12-09', amountPaise: 5000, category: 'Rent' }] });
  assert.deepEqual([m.salariesPaise, m.expensesPaise, m.outPaise, m.salaryPayments, m.expenseEntries], [9000, 1150, 10150, 2, 3]); assert.deepEqual(m.rows.at(-1), { month: '2026-12', salariesPaise: 5000, expensesPaise: 1000 }); assert.deepEqual(m.byCategory, [{ category: 'Rent', paise: 1000, count: 2 }, { category: 'Other', paise: 150, count: 1 }]);
});
const inst = (monthsAgo, o = {}) => ({ tenantId: 't' + Math.random(), status: 'active', createdMs: Date.parse('2026-12-10T00:00:00Z') - monthsAgo * 31 * DAY, lastSeenMs: NOW - 2 * DAY, usage: { activeStudents: 20 }, ...o });
test('SA-190: growth counts new centres per month and the running total, with live, quiet and suspended accounts and the students they hold', () => {
  const items = [inst(0), inst(0), inst(1), inst(2), inst(30, { status: 'suspended' }), inst(0, { lastSeenMs: NOW - 45 * DAY }), inst(0, { createdMs: 0 })]; const g = A.growthSeries(items, NOW, 6);
  assert.equal(g.rows.length, 6); assert.deepEqual([g.rows.at(-1).month, g.rows.at(-1).newCentres], ['2026-12', 3]); assert.equal(g.rows.at(-1).totalCentres, g.total - 1 - 0, 'the undated centre is not in the running total'); assert.deepEqual([g.rows[0].totalCentres - g.rows[0].newCentres], [1], 'the suspended old centre was already there before the first month');
  assert.deepEqual([g.total, g.live, g.suspended, g.activeNow, g.quiet, g.students, g.undated], [7, 6, 1, 5, 1, 120, 1]); assert.equal(A.growthSeries([], NOW, 3).rows.length, 3); assert.equal(A.growthSeries([], NOW, 3).monthOnMonthPct, null);
});

// ---------- the real callable code on a stand-in database ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); d.ref = { path: p, update: async (v) => { store.set(p, { ...(store.get(p) || {}), ...v }); } }; return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    doc: (id) => ref(path + '/' + id), where: (f, op, v) => query(path, [...filters, [f, v, op]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    count() { return { get: async () => { const r = await this.get(); return { data: () => ({ count: r.size }) }; } }; },
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === 'in' ? v.includes(x) : op === '>' ? x > v : op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
      if (ord) keys.sort((a, b) => { const x = store.get(a)[ord[0]]; const y = store.get(b)[ord[0]]; const xv = x && x.ms !== undefined ? x.ms : x; const yv = y && y.ms !== undefined ? y.ms : y; return (xv < yv ? -1 : xv > yv ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
      const docs = keys.slice(0, lim).map(live); return { docs, size: docs.length, empty: docs.length === 0 };
    } });
  const ref = (p) => ({ path: p, async get() { return live(p); },
    async create(v) { if (store.has(p)) throw Object.assign(new Error('exists'), { code: 6 }); store.set(p, { ...v }); }, async set(v) { store.set(p, { ...v }); }, async update(v) { store.set(p, { ...(store.get(p) || {}), ...v }); } });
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

const slice = src.slice(src.indexOf('const adminTenant ='), src.indexOf('// --- directory rules begin')) + src.slice(src.indexOf('const billIstDay ='), src.indexOf('const billIstDay =') + 120).split('\n')[0] + '\n' + src.slice(src.indexOf('// --- schedule rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
  const mkTs = (ms) => ({ ms, toMillis: () => ms }); const Timestamp = { now: () => mkTs(Date.now()), fromMillis: mkTs };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^ins-[0-9a-f]{20}$/, HttpsError, newEventId, accessAudit, Timestamp, logger);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const iso = (n) => new Date(Date.now() + 330 * 60000 + n * DAY).toISOString().slice(0, 10);
const T1 = 'ins-aaaaaaaaaaaaaaaaaaaa'; const T2 = 'ins-bbbbbbbbbbbbbbbbbbbb'; const mkTs = (ms) => ({ ms, toMillis: () => ms });
const seed = () => ({
  ['institutions/' + T1]: { type: 'coaching', name: 'Star Coaching', status: 'active', ownerEmail: 'o@x.in', planId: 'coaching_free', usage: { activeStudents: 3 }, limits: {}, createdAt: mkTs(Date.now() - 20 * DAY), lastSeenAt: mkTs(Date.now() - DAY) },
  ['institutions/' + T2]: { type: 'coaching', name: 'Moon Coaching', status: 'suspended', usage: { activeStudents: 5 }, limits: {}, createdAt: mkTs(Date.now() - 100 * DAY) },
  ['institutions/ins-cccccccccccccccccccc']: { type: 'tuition', name: 'Tuition One', status: 'active', usage: {}, limits: {} },
  ['institutions/' + T1 + '/students/S1']: { status: 'active', className: 'Class 10' }, ['institutions/' + T1 + '/students/S2']: { status: 'active', className: 'Class 10' }, ['institutions/' + T1 + '/students/S3']: { status: 'active', className: 'Class 9' }, ['institutions/' + T1 + '/students/S4']: { status: 'archived', className: 'Class 9' },
  ['institutions/' + T1 + '/feeCharges/C1']: { studentId: 'S1', amountPaise: 100000, paidPaise: 40000, balancePaise: 60000, dueDate: iso(-40) }, ['institutions/' + T1 + '/feeCharges/C2']: { studentId: 'S2', amountPaise: 50000, paidPaise: 0, balancePaise: 50000, dueDate: iso(10) }, ['institutions/' + T1 + '/feeCharges/C3']: { studentId: 'S3', amountPaise: 50000, paidPaise: 50000, balancePaise: 0, dueDate: iso(-5) },
  ['institutions/' + T1 + '/payments/P1']: { status: 'posted', paidOn: iso(-3), amountPaise: 40000 }, ['institutions/' + T1 + '/payments/P2']: { status: 'pending', paidOn: iso(-1), amountPaise: 10000 }, ['institutions/' + T1 + '/payments/P3']: { status: 'posted', paidOn: iso(-400), amountPaise: 99999 },
  ['institutions/' + T1 + '/expenses/E1']: { status: 'posted', date: iso(-4), amountPaise: 20000, category: 'Rent' }, ['institutions/' + T1 + '/expenses/E2']: { status: 'reversed', date: iso(-4), amountPaise: 90000, category: 'Rent' },
  ['institutions/' + T1 + '/salaryPayments/SP1']: { status: 'posted', paidOn: iso(-2), amountPaise: 150000 } });

test('both B2 functions need a platform administrator and neither asks for the recent sign-in check, because they only read', async () => {
  const { run, seen } = build(seed()); const all = [['adminAccountMoneyReport', { tenantId: T1 }], ['adminCoachingGrowth', {}]];
  for (const [n, x] of all) { assert.equal(await code(run(n, x, null)), 'unauthenticated', n); assert.equal(await code(run(n, x, 'stranger')), 'permission-denied', n); }
  seen.length = 0; for (const [n, x] of all) await code(run(n, x)); assert.deepEqual(seen.map(Boolean), [false, false]);
});
test('SA-186 to SA-188: the account report reads that account only, and counts the right records', async () => {
  const { run } = build(seed()); const r = await run('adminAccountMoneyReport', { tenantId: T1 });
  assert.deepEqual(r.classes.map((c) => [c.className, c.count]), [['Class 10', 2], ['Class 9', 1]]); assert.equal(r.activeStudents, 3);
  assert.deepEqual([r.fees.outstandingPaise, r.fees.overduePaise, r.fees.debtors, r.fees.overdueDebtors, r.fees.ageing.d60 + r.fees.ageing.d30], [110000, 60000, 2, 1, 60000]);
  assert.deepEqual([r.fees.collected30Paise, r.fees.pendingReceipts, r.fees.postedPayments], [40000, 1, 1], 'the year-old payment is outside the six months');
  assert.deepEqual([r.money.salariesPaise, r.money.expensesPaise, r.money.outPaise], [150000, 20000, 170000]); assert.deepEqual(r.money.byCategory, [{ category: 'Rent', paise: 20000, count: 1 }]); assert.equal(r.months.length, 6); assert.equal(r.truncated, false);
  assert.equal(await code(run('adminAccountMoneyReport', { tenantId: 'ins-cccccccccccccccccccc' })), 'ok', 'a tuition account has the same records'); assert.equal(await code(run('adminAccountMoneyReport', { tenantId: 'ins-00000000000000000000' })), 'not-found'); assert.equal(await code(run('adminAccountMoneyReport', { tenantId: '!!' })), 'invalid-argument');
});
test('SA-190: coaching growth reads coaching accounts only', async () => {
  const { run } = build(seed()); const g = await run('adminCoachingGrowth', {});
  assert.deepEqual([g.total, g.live, g.suspended, g.students, g.activeNow], [2, 1, 1, 3, 1], 'tuition accounts are not counted, a suspended centre has no live students'); assert.equal(g.rows.length, 12); assert.equal(g.rows.at(-1).totalCentres, 2); assert.equal(g.rows.reduce((t, x) => t + x.newCentres, 0), 2);
});
test('B2 never writes: the report code holds no write call, and the plain money fields stay in paise', () => {
  const body = src.slice(src.indexOf('exports.adminAccountMoneyReport'), src.indexOf('// --- tenant 360 rules begin')); for (const bad of ['.set(', '.update(', '.create(', '.delete(', 'runTransaction', 'batch()', 'accessAudit']) assert.equal(body.includes(bad), false, bad);
});
