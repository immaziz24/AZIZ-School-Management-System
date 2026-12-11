// Mark 2, batch B6 (SA-221 recurring invoice schedule, SA-227 bank reconciliation): pure rules plus the REAL callable code run against an in-memory stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const SUB06 = createRequire(import.meta.url)('../functions/subscription.js');

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const S = new Function(pure('schedule rules') + '\nreturn { scheduleDates, scheduleState, cleanSchedule, schAddMonth, schAddMonths, schAddDays, SCH_RANK };')();
const B = new Function(pure('bank rules') + '\nreturn { cleanBankRow, bankLineIds, suggestMatches, matchCheck };')();
const DAY = 86400000;

test('SA-221: months step like the nightly job: same day next month, or the last day of a shorter month', () => {
  assert.equal(S.schAddMonth('2026-01-15'), '2026-02-15'); assert.equal(S.schAddMonth('2026-01-31'), '2026-02-28'); assert.equal(S.schAddMonth('2028-01-31'), '2028-02-29'); assert.equal(S.schAddMonth('2026-12-10'), '2027-01-10');
  assert.deepEqual(S.scheduleDates('2026-12-20', 3), [{ renewsOn: '2026-12-20', invoiceOn: '2026-12-13', period: '2026-12' }, { renewsOn: '2027-01-20', invoiceOn: '2027-01-13', period: '2027-01' }, { renewsOn: '2027-02-20', invoiceOn: '2027-02-13', period: '2027-02' }]);
  assert.deepEqual(S.scheduleDates('nonsense', 3), []);
});
test('SA-221: the schedule state says where a school stands in the cycle', () => {
  const b = { autoBilling: true, status: 'active', renewsOn: '2026-12-20', monthlyPrice: 500 }; const day = '2026-12-02'; const st = (o, x = {}) => S.scheduleState({ billing: { ...b, ...o }, autoInvoice: x.ai, unpaid: x.unpaid, day }).state;
  assert.equal(st({}), 'scheduled'); assert.equal(st({ renewsOn: '2026-12-09' }), 'invoice-due'); assert.equal(st({ renewsOn: '2026-12-10' }), 'scheduled');
  assert.equal(st({}, { ai: { exists: true, status: 'due' } }), 'waiting-payment'); assert.equal(st({ renewsOn: '2026-12-01' }, { ai: { exists: true, status: 'paid' } }), 'will-renew');
  assert.equal(st({}, { unpaid: [{ dueOn: '2026-12-01' }] }), 'overdue'); assert.equal(st({}, { unpaid: [{ dueOn: '2026-12-02' }] }), 'scheduled', 'due today is not yet overdue');
  assert.equal(st({ autoBilling: false }), 'off'); assert.equal(st({ status: 'suspended' }), 'inactive'); assert.equal(st({ renewsOn: '' }), 'misconfigured'); assert.equal(st({ monthlyPrice: 0 }), 'misconfigured');
  assert.equal(S.scheduleState({ billing: null, day }).state, 'none');
});
test('SA-221: switching on needs an active school, a price, and a renewal date from today to 400 days ahead', () => {
  const b = { status: 'active', monthlyPrice: 500, renewsOn: '2026-12-20' }; const c = (d, bb = b) => S.cleanSchedule(d, bb, '2026-12-02');
  assert.deepEqual(c({ autoBilling: true }), { ok: true, fields: { autoBilling: true } }); assert.deepEqual(c({ autoBilling: true, renewsOn: '2027-01-05', graceDays: 7 }).fields, { autoBilling: true, renewsOn: '2027-01-05', graceDays: 7 });
  assert.equal(c({}).ok, false); assert.equal(c({ autoBilling: 'yes' }).ok, false); assert.equal(c({ autoBilling: true, renewsOn: '2026-12-01' }).ok, false); assert.equal(c({ autoBilling: true, renewsOn: '2028-02-01' }).ok, false); assert.equal(c({ autoBilling: true, renewsOn: '2026-02-30' }).ok, false);
  assert.equal(c({ autoBilling: true, graceDays: 61 }).ok, false); assert.equal(c({ autoBilling: true, graceDays: -1 }).ok, false); assert.equal(c({ autoBilling: true, graceDays: 1.5 }).ok, false);
  assert.equal(c({ autoBilling: true }, { ...b, status: 'suspended' }).ok, false); assert.equal(c({ autoBilling: true }, { ...b, monthlyPrice: 0 }).ok, false); assert.equal(c({ autoBilling: true }, { status: 'active', monthlyPrice: 500 }).ok, false);
  assert.equal(c({ autoBilling: false }, { status: 'suspended' }).ok, true, 'switching off is always allowed');
});
test('SA-227: a statement row needs a real past date, a positive amount and some text; the amount is kept in paise', () => {
  const c = (r) => B.cleanBankRow(r, '2026-12-02');
  assert.deepEqual(c({ date: '2026-12-01', amount: '1,500.50', description: 'NEFT Star School', reference: 'UTR1' }), { ok: true, row: { date: '2026-12-01', amountPaise: 150050, description: 'NEFT Star School', reference: 'UTR1' } });
  assert.equal(c({ date: '2026-12-01', amount: '₹ 500', description: 'x' }).row.amountPaise, 50000);
  for (const bad of [{ date: '2026-12-03', amount: 5, description: 'x' }, { date: '2026-13-01', amount: 5, description: 'x' }, { date: '2026-12-01', amount: 0, description: 'x' }, { date: '2026-12-01', amount: -5, description: 'x' }, { date: '2026-12-01', amount: '5.123', description: 'x' }, { date: '2026-12-01', amount: 'abc', description: 'x' }, { date: '2026-12-01', amount: 5 }, { date: '2026-12-01', description: 'x' }, null]) assert.equal(c(bad).ok, false, JSON.stringify(bad));
});
test('SA-227: line ids are stable, so importing the same file again cannot double anything, and identical rows in one file are all kept', () => {
  const r = { date: '2026-12-01', amountPaise: 50000, description: 'A', reference: 'R' }; const a = B.bankLineIds([r, r, { ...r, reference: 'R2' }]); const b = B.bankLineIds([r, r, { ...r, reference: 'R2' }]);
  assert.deepEqual(a, b); assert.equal(new Set(a).size, 3); assert.ok(a.every((x) => /^BL_[A-Za-z0-9_]{5,70}$/.test(x)));
});
test('SA-227: suggestions rank an exact amount with the school name first and ignore weak guesses', () => {
  const inv = [{ schoolId: 'star-school', schoolName: 'Star Public School', invoiceId: 'INV-AUTO-2026-12', period: '2026-12', owing: 5000 }, { schoolId: 'moon-school', schoolName: 'Moon Academy', invoiceId: 'INV-1', period: '2026-12', owing: 5000 }, { schoolId: 'sun-school', schoolName: 'Sun School', invoiceId: 'INV-2', period: '2026-11', owing: 777 }];
  const line = { amountPaise: 500000, description: 'NEFT from STAR PUBLIC SCHOOL', reference: '' }; const s = B.suggestMatches(line, inv);
  assert.deepEqual(s.map((x) => x.invoiceId), ['INV-AUTO-2026-12', 'INV-1']); assert.ok(s[0].score > s[1].score); assert.ok(s[0].reasons.includes('school name found'));
  assert.deepEqual(B.suggestMatches({ amountPaise: 123400, description: 'unknown', reference: '' }, inv), [], 'no amount match and no name means no suggestion');
  assert.equal(B.suggestMatches({ amountPaise: 500000, description: 'x', reference: 'moon-school INV-1' }, inv)[0].invoiceId, 'INV-1', 'school id and invoice number in the reference lift a match');
});
test('SA-227: a line can only be matched while open, and the matched lines may not exceed what is owing', () => {
  const l = (o) => ({ status: 'open', amountPaise: 300000, ...o });
  assert.equal(B.matchCheck({ line: l(), owing: 3000, alreadyMatchedPaise: 0 }).ok, true); assert.equal(B.matchCheck({ line: l(), owing: 5000, alreadyMatchedPaise: 200000 }).ok, true);
  assert.equal(B.matchCheck({ line: l(), owing: 5000, alreadyMatchedPaise: 200001 }).ok, false); assert.equal(B.matchCheck({ line: l({ status: 'matched' }), owing: 3000, alreadyMatchedPaise: 0 }).ok, false);
  assert.equal(B.matchCheck({ line: l(), owing: 0, alreadyMatchedPaise: 0 }).ok, false); assert.equal(B.matchCheck({ line: null, owing: 3000, alreadyMatchedPaise: 0 }).ok, false);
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
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === 'in' ? v.includes(x) : op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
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

const slice = src.slice(src.indexOf('const billIstDay ='), src.indexOf('const billIstDay =') + 120).split('\n')[0] + '\n' + src.slice(src.indexOf('// --- schedule rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const d = (n) => new Date(Date.now() + 330 * 60000 + n * DAY).toISOString().slice(0, 10);
const seed = () => ({
  'schools/star-school': { name: 'Star Public School' }, 'schools/star-school/billing/main': { autoBilling: true, status: 'active', renewsOn: d(20), monthlyPrice: 5000, graceDays: 7, plan: 'pro' },
  'schools/moon-school': { name: 'Moon Academy' }, 'schools/moon-school/billing/main': { autoBilling: true, status: 'active', renewsOn: d(3), monthlyPrice: 3000, plan: 'basic' },
  'schools/sun-school': { name: 'Sun School' }, 'schools/sun-school/billing/main': { autoBilling: true, status: 'active', renewsOn: d(10), monthlyPrice: 2000, plan: 'basic' }, 'schools/sun-school/invoices/INV-9': { status: 'due', dueOn: d(-3), amount: 2000, period: '2026-11' },
  'schools/off-school': { name: 'Off School' }, 'schools/off-school/billing/main': { autoBilling: false, status: 'active', monthlyPrice: 1000 },
  'schools/old-school': { name: 'Old School', archived: true }, 'schools/old-school/billing/main': { autoBilling: true, status: 'active', renewsOn: d(1), monthlyPrice: 100 },
  'schools/star-school/invoices/INV-A': { status: 'due', dueOn: d(5), amount: 5000, period: '2026-12' }, 'schools/moon-school/invoices/INV-B': { status: 'due', dueOn: d(5), amount: 3000, amountPaid: 1000, period: '2026-12' },
  'schools/sun-school/invoices/INV-P': { status: 'paid', dueOn: d(-20), amount: 2000, period: '2026-10' },
  ['platformJobs/billing-' + today()]: { invoices: 2, overdue: 1, renewed: 0, suspended: 0, failed: [] } });
const rows = () => [{ date: d(-1), amount: '5,000', description: 'NEFT STAR PUBLIC SCHOOL', reference: 'UTR100' }, { date: d(-2), amount: '2000', description: 'cash deposit Moon Academy', reference: '' }, { date: d(-3), amount: '777', description: 'unknown sender', reference: 'UTR300' }];

test('every B6 write needs the recent sign-in check, and the two read functions do not', async () => {
  const { run, seen } = build(seed());
  const all = [['adminBillingScheduleOverview', {}], ['adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: false, reason: 'Switch off for now' }], ['adminBankImport', { rows: rows(), reason: 'Monthly statement' }], ['adminBankList', {}], ['adminBankMatch', { lineId: 'BL_x_1_1_1', schoolId: 'star-school', invoiceId: 'INV-A', reason: 'Matches the UTR' }], ['adminBankRelease', { lineId: 'BL_x_1_1_1', reason: 'Matched by mistake' }]];
  for (const [n, x] of all) { assert.equal(await code(run(n, x, null)), 'unauthenticated', n); assert.equal(await code(run(n, x, 'stranger')), 'permission-denied', n); }
  seen.length = 0; for (const [n, x] of all) await code(run(n, x)); assert.deepEqual(seen.map(Boolean), [false, true, true, false, true, true]);
});
test('SA-221: the overview ranks schools by how much they need attention and lists the next three invoice dates', async () => {
  const { run } = build(seed()); const r = await run('adminBillingScheduleOverview', {});
  assert.deepEqual(r.items.map((x) => [x.id, x.state]), [['sun-school', 'overdue'], ['moon-school', 'invoice-due'], ['star-school', 'scheduled'], ['off-school', 'off']], 'archived schools are left out');
  const star = r.items.find((x) => x.id === 'star-school'); assert.equal(star.next.length, 3); assert.equal(star.next[0].invoiceOn, S.schAddDays(d(20), -7)); assert.deepEqual(r.items.find((x) => x.id === 'off-school').next, []);
  assert.deepEqual(r.counts, { overdue: 1, 'invoice-due': 1, scheduled: 1, off: 1 }); assert.deepEqual(r.lastRun, { day: today(), invoices: 2, overdue: 1, renewed: 0, suspended: 0, failed: 0 }); assert.equal(r.today, today());
});
test('SA-221: a renewal invoice already made turns the state into waiting for payment', async () => {
  const s = seed(); s['schools/moon-school/invoices/INV-AUTO-' + d(3).slice(0, 7)] = { status: 'due', dueOn: d(3), amount: 3000, period: d(3).slice(0, 7) };
  const { run } = build(s); const r = await run('adminBillingScheduleOverview', {}); assert.equal(r.items.find((x) => x.id === 'moon-school').state, 'waiting-payment');
});
test('SA-221: switching the schedule changes only the three schedule fields, needs a reason, and is audited with before and after', async () => {
  const { run, db } = build(seed()); const before = { ...db.store.get('schools/star-school/billing/main') };
  assert.equal(await code(run('adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: false, reason: 'short' })), 'invalid-argument'); assert.equal(await code(run('adminBillingScheduleSet', { schoolId: 'x', autoBilling: false, reason: 'A proper reason here' })), 'invalid-argument'); assert.equal(await code(run('adminBillingScheduleSet', { schoolId: 'nobody-school', autoBilling: false, reason: 'A proper reason here' })), 'not-found');
  assert.equal(await code(run('adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: true, renewsOn: d(-1), reason: 'A proper reason here' })), 'failed-precondition');
  const r = await run('adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: true, renewsOn: d(30), graceDays: 14, reason: 'Owner asked to move the date' }); assert.equal(r.ok, true); assert.equal(r.next.length, 3);
  const after = db.store.get('schools/star-school/billing/main'); assert.deepEqual(after, { ...before, renewsOn: d(30), graceDays: 14 });
  const a = db.store.get('platformAudit/' + r.auditId); assert.equal(a.action, 'billing-schedule'); assert.equal(a.schoolId, 'star-school'); assert.equal(JSON.parse(a.detail).before.renewsOn, d(20)); assert.equal(JSON.parse(a.detail).after.renewsOn, d(30));
  const off = await run('adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: false, reason: 'Owner asked to stop' }); assert.equal(db.store.get('schools/star-school/billing/main').autoBilling, false); assert.deepEqual(off.next, []);
  assert.equal(await code(run('adminBillingScheduleSet', { schoolId: 'off-school', autoBilling: true, reason: 'No renewal date set' })), 'failed-precondition', 'no renewal date');
});
test('SA-227: importing keeps good rows, reports bad rows by number, and importing the same file twice adds nothing', async () => {
  const { run, db } = build(seed()); const bad = [...rows(), { date: d(1), amount: 5, description: 'future' }, { date: d(-1), amount: 'x', description: 'bad' }];
  const r = await run('adminBankImport', { rows: bad, reason: 'December statement' }); assert.deepEqual([r.created, r.duplicates, r.rejectedCount], [3, 0, 2]); assert.deepEqual(r.rejected.map((x) => x.row), [4, 5]);
  const again = await run('adminBankImport', { rows: rows(), reason: 'Uploaded twice by mistake' }); assert.deepEqual([again.created, again.duplicates], [0, 3]);
  const lines = [...db.store.keys()].filter((k) => k.startsWith('platformBankLines/')); assert.equal(lines.length, 3); assert.ok(lines.every((k) => db.store.get(k).status === 'open' && db.store.get(k).invoiceId === ''));
  assert.equal([...db.store.values()].filter((v) => v.action === 'bank-import').length, 2);
  assert.equal(await code(run('adminBankImport', { rows: [], reason: 'Nothing to import' })), 'invalid-argument'); assert.equal(await code(run('adminBankImport', { rows: rows(), reason: 'no' })), 'invalid-argument'); assert.equal(await code(run('adminBankImport', { rows: Array(501).fill(rows()[0]), reason: 'Too many rows' })), 'invalid-argument');
  const same = await run('adminBankImport', { rows: [rows()[0], rows()[0]], reason: 'Two identical receipts' }); assert.deepEqual([same.created, same.duplicates], [1, 1], 'one is the earlier line, the second identical line is new');
});
test('SA-227: the open list suggests invoices and the summary adds the lines up in paise', async () => {
  const { run } = build(seed()); await run('adminBankImport', { rows: rows(), reason: 'December statement' }); const r = await run('adminBankList', {});
  assert.equal(r.items.length, 3); const star = r.items.find((x) => x.reference === 'UTR100'); assert.equal(star.suggestions[0].schoolId, 'star-school'); assert.equal(star.suggestions[0].invoiceId, 'INV-A');
  const moon = r.items.find((x) => x.description.includes('Moon')); assert.equal(moon.suggestions[0].invoiceId, 'INV-B', 'amount equals what is owing after the part payment'); assert.deepEqual(r.items.find((x) => x.reference === 'UTR300').suggestions, []);
  assert.deepEqual(r.summary, { open: { count: 3, paise: 500000 + 200000 + 77700 }, matched: { count: 0, paise: 0 }, ignored: { count: 0, paise: 0 } }); assert.equal(await code(run('adminBankList', { status: 'bogus' })), 'invalid-argument');
});
test('SA-227: matching only records the link: the invoice, the billing record and every payment stay exactly as they were', async () => {
  const { run, db } = build(seed()); await run('adminBankImport', { rows: rows(), reason: 'December statement' }); const open = (await run('adminBankList', {})).items; const star = open.find((x) => x.reference === 'UTR100');
  const snapshot = JSON.stringify([...db.store.entries()].filter(([k]) => k.startsWith('schools/')));
  const r = await run('adminBankMatch', { lineId: star.id, schoolId: 'star-school', invoiceId: 'INV-A', reason: 'UTR100 matches the invoice' }); assert.equal(r.ok, true);
  assert.equal(JSON.stringify([...db.store.entries()].filter(([k]) => k.startsWith('schools/'))), snapshot, 'no school record changed');
  const line = db.store.get('platformBankLines/' + star.id); assert.deepEqual([line.status, line.schoolId, line.invoiceId, line.matchedBy], ['matched', 'star-school', 'INV-A', 'admin1@example.com']); assert.equal(db.store.get('platformAudit/' + r.auditId).action, 'bank-match');
  const m = await run('adminBankList', { status: 'matched' }); assert.equal(m.items.length, 1); assert.equal(m.items[0].invoiceOwing, 5000); assert.equal(m.items[0].paymentRecorded, false, 'the invoice still shows money owing, so a payment must still be recorded by hand');
  assert.deepEqual([m.summary.matched.count, m.summary.open.count], [1, 2]);
});
test('SA-227: a line cannot be matched twice, to a missing invoice, or beyond what is owing', async () => {
  const { run } = build(seed()); await run('adminBankImport', { rows: rows(), reason: 'December statement' }); const open = (await run('adminBankList', {})).items; const star = open.find((x) => x.reference === 'UTR100'); const moon = open.find((x) => x.description.includes('Moon')); const odd = open.find((x) => x.reference === 'UTR300');
  const go = (l, s, i) => code(run('adminBankMatch', { lineId: l.id, schoolId: s, invoiceId: i, reason: 'Checked against the statement' }));
  assert.equal(await go(star, 'star-school', 'INV-A'), 'ok'); assert.equal(await go(star, 'star-school', 'INV-A'), 'failed-precondition', 'already matched');
  assert.equal(await go(moon, 'star-school', 'INV-NONE'), 'not-found'); assert.equal(await go(moon, 'nobody-school', 'INV-A'), 'not-found'); assert.equal(await go(moon, 'moon-school', 'INV-B'), 'ok', '2000 rupees equals the 2000 still owing after the part payment'); assert.equal(await go(odd, 'moon-school', 'INV-B'), 'failed-precondition', 'the invoice is already covered, so 777 more is too much');
});
test('SA-227: two part payments can fill one invoice but not exceed it', async () => {
  const s = seed(); const { run } = build(s); await run('adminBankImport', { rows: [{ date: d(-1), amount: 3000, description: 'part one', reference: 'P1' }, { date: d(-1), amount: 2000, description: 'part two', reference: 'P2' }, { date: d(-1), amount: 1, description: 'one extra rupee', reference: 'P3' }], reason: 'Part payments' });
  const o = (await run('adminBankList', {})).items; const by = (ref) => o.find((x) => x.reference === ref); const go = (ref) => code(run('adminBankMatch', { lineId: by(ref).id, schoolId: 'star-school', invoiceId: 'INV-A', reason: 'Part payment of the invoice' }));
  assert.equal(await go('P1'), 'ok'); assert.equal(await go('P2'), 'ok'); assert.equal(await go('P3'), 'failed-precondition');
});
test('SA-227: a match can be undone, an open line can be ignored, and an ignored line can be reopened', async () => {
  const { run, db } = build(seed()); await run('adminBankImport', { rows: rows(), reason: 'December statement' }); const open = (await run('adminBankList', {})).items; const star = open.find((x) => x.reference === 'UTR100'); const odd = open.find((x) => x.reference === 'UTR300');
  await run('adminBankMatch', { lineId: star.id, schoolId: 'star-school', invoiceId: 'INV-A', reason: 'UTR100 matches the invoice' });
  assert.equal(await code(run('adminBankRelease', { lineId: star.id, ignore: true, reason: 'Trying to ignore a match' })), 'failed-precondition', 'undo the match first');
  assert.equal((await run('adminBankRelease', { lineId: star.id, reason: 'Matched to the wrong invoice' })).unchanged, false); assert.deepEqual([db.store.get('platformBankLines/' + star.id).status, db.store.get('platformBankLines/' + star.id).invoiceId], ['open', '']);
  assert.equal((await run('adminBankRelease', { lineId: star.id, reason: 'Matched to the wrong invoice' })).unchanged, true);
  await run('adminBankRelease', { lineId: odd.id, ignore: true, reason: 'Bank charge, not a school payment' }); assert.equal(db.store.get('platformBankLines/' + odd.id).status, 'ignored'); assert.equal((await run('adminBankList', { status: 'ignored' })).items.length, 1);
  await run('adminBankRelease', { lineId: odd.id, reason: 'It was a school payment after all' }); assert.equal(db.store.get('platformBankLines/' + odd.id).status, 'open');
  assert.equal(await code(run('adminBankRelease', { lineId: 'BL_nothing_1_1_1', reason: 'Line does not exist' })), 'not-found'); assert.equal(await code(run('adminBankRelease', { lineId: 'bad', reason: 'Line id is invalid' })), 'invalid-argument');
});
test('the B6 collections have no rule of their own, so only the server can reach them', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); assert.equal(/platformBankLines/.test(rules), false); assert.equal(/match \/\{document=\*\*\}/.test(rules), false);
});

// ---------- SA-222: quarterly and yearly cycles in the real nightly job ----------
const jobSrc = src.slice(src.indexOf('const addMonths = '), src.indexOf('async function billingRun'));
function runJob(seedData, day) { const db = makeDb(seedData); const f = new Function('db', 'sub06', 'applyPendingUpgrade06', jobSrc + '\nreturn billSchool;')(db, SUB06, async () => false); return f('star-school', day).then((out) => ({ out, db })); }
const bseed = (billing, invoices = {}) => ({ 'schools/star-school/billing/main': { autoBilling: true, status: 'active', monthlyPrice: 1000, graceDays: 7, ...billing }, ...Object.fromEntries(Object.entries(invoices).map(([k, v]) => ['schools/star-school/invoices/' + k, v])) });
test('SA-222: the date step handles several months and clamps to the last day', () => {
  assert.equal(S.schAddMonths('2026-11-30', 3), '2027-02-28'); assert.equal(S.schAddMonths('2027-03-15', 12), '2028-03-15'); assert.equal(S.schAddMonths('2027-11-15', 3), '2028-02-15'); assert.equal(S.schAddMonths('2026-12-31', 1), '2027-01-31');
  assert.deepEqual(S.scheduleDates('2026-12-20', 3, 3).map((x) => x.renewsOn), ['2026-12-20', '2027-03-20', '2027-06-20']); assert.deepEqual(S.scheduleDates('2026-12-20', 2, 12).map((x) => x.period), ['2026-12', '2027-12']); assert.deepEqual(S.scheduleDates('2026-12-20', 2, 7).map((x) => x.renewsOn), ['2026-12-20', '2027-01-20'], 'an unknown cycle is monthly');
});
test('SA-222: the cycle can be set to 1, 3 or 12 months and nothing else', () => {
  const b = { status: 'active', monthlyPrice: 500, renewsOn: '2026-12-20' }; const c = (d) => S.cleanSchedule({ autoBilling: true, ...d }, b, '2026-12-02');
  assert.equal(c({ cycleMonths: 3 }).fields.cycleMonths, 3); assert.equal(c({ cycleMonths: 12 }).fields.cycleMonths, 12); assert.equal(c({ cycleMonths: 1 }).fields.cycleMonths, 1);
  for (const bad of [2, 5, '3', 0, -1, 1.5]) assert.equal(c({ cycleMonths: bad }).ok, false, String(bad)); assert.equal('cycleMonths' in c({}).fields, false);
});
test('SA-222: the real nightly job invoices a quarter or a year at once, and monthly stays exactly as before', async () => {
  const day = '2026-12-14';
  let r = await runJob(bseed({ renewsOn: '2026-12-20' }), day); assert.equal(r.out.invoices, 1); assert.deepEqual(r.db.store.get('schools/star-school/invoices/INV-AUTO-2026-12'), { period: '2026-12', amount: 1000, dueOn: '2026-12-20', status: 'due', note: 'Made automatically' });
  r = await runJob(bseed({ renewsOn: '2026-12-20', cycleMonths: 3 }), day); assert.equal(r.db.store.get('schools/star-school/invoices/INV-AUTO-2026-12').amount, 3000);
  r = await runJob(bseed({ renewsOn: '2026-12-20', cycleMonths: 12 }), day); assert.equal(r.db.store.get('schools/star-school/invoices/INV-AUTO-2026-12').amount, 12000);
  r = await runJob(bseed({ renewsOn: '2026-12-20', cycleMonths: 5 }), day); assert.equal(r.db.store.get('schools/star-school/invoices/INV-AUTO-2026-12').amount, 1000, 'a bad stored value means monthly');
  r = await runJob(bseed({ renewsOn: '2026-12-20', cycleMonths: 3 }), day); const again = await new Function('db', 'sub06', 'applyPendingUpgrade06', jobSrc + '\nreturn billSchool;')(r.db, SUB06, async () => false)('star-school', day); assert.equal(again.invoices, 0, 'the same invoice is never made twice');
});
test('SA-222: a paid quarterly or yearly invoice moves the renewal date on by the whole cycle, never twice in one night', async () => {
  const paid = { 'INV-AUTO-2026-12': { period: '2026-12', amount: 3000, dueOn: '2026-12-20', status: 'paid' } };
  let r = await runJob(bseed({ renewsOn: '2026-12-20', cycleMonths: 3 }, paid), '2026-12-21'); assert.equal(r.db.store.get('schools/star-school/billing/main').renewsOn, '2027-03-20'); assert.equal(r.out.renewed, 1);
  r = await runJob(bseed({ renewsOn: '2026-12-20', cycleMonths: 12 }, paid), '2026-12-21'); assert.equal(r.db.store.get('schools/star-school/billing/main').renewsOn, '2027-12-20');
  r = await runJob(bseed({ renewsOn: '2026-12-20' }, paid), '2026-12-21'); assert.equal(r.db.store.get('schools/star-school/billing/main').renewsOn, '2027-01-20', 'monthly is unchanged');
  r = await runJob(bseed({ renewsOn: '2026-12-31', cycleMonths: 3 }, { 'INV-AUTO-2026-12': { ...paid['INV-AUTO-2026-12'], dueOn: '2026-12-31' } }), '2027-01-01'); assert.equal(r.db.store.get('schools/star-school/billing/main').renewsOn, '2027-03-31');
});
test('SA-222: the overview and the schedule setter carry the cycle, and the audit records it before and after', async () => {
  const { run, db } = build(seed()); const o = await run('adminBillingScheduleOverview', {}); assert.equal(o.items.find((x) => x.id === 'star-school').cycleMonths, 1);
  const r = await run('adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: true, cycleMonths: 3, reason: 'School pays every quarter' }); assert.equal(db.store.get('schools/star-school/billing/main').cycleMonths, 3); assert.equal(r.next[1].renewsOn, S.schAddMonths(d(20), 3));
  const a = JSON.parse(db.store.get('platformAudit/' + r.auditId).detail); assert.equal(a.before.cycleMonths, 1); assert.equal(a.after.cycleMonths, 3);
  assert.equal(await code(run('adminBillingScheduleSet', { schoolId: 'star-school', autoBilling: true, cycleMonths: 2, reason: 'Two months is not offered' })), 'failed-precondition');
  assert.equal((await run('adminBillingScheduleOverview', {})).items.find((x) => x.id === 'star-school').cycleMonths, 3);
});
