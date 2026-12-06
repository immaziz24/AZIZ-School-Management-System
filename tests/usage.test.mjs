// Mark 4, batch B5 (SA-201 to SA-205): product usage analytics. Pure rules on their own, then the REAL recording and report callables on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const U = new Function(pure('activity rules') + '\n' + pure('usage rules') + '\nreturn { usIds, usId, usFull, usNext, usStats, US_NAV, US_FEATURES, actDay, US_MAX_PER_CALL, US_MAX_CALLS_PER_DAY };')();
const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z'); const A1 = 'ins-aaaaaaaaaaaaaaaaaaaa'; const A2 = 'ins-bbbbbbbbbbbbbbbbbbbb'; const A3 = 'ins-cccccccccccccccccccc';
const day = (n) => U.actDay(NOW - n * DAY);

test('SA-201: only official section names are kept, once each, at most five per call', () => {
  assert.deepEqual(U.usIds(['Fees', 'Fees', 'Students', '<script>', 'Nope', 7, null]), ['Fees', 'Students']);
  assert.deepEqual(U.usIds(['Students', 'Fees'], U.US_NAV.teacher), [], 'a teacher cannot report Students or Fees');
  assert.deepEqual(U.usIds(['Dashboard', 'Students', 'Batches', 'Fees', 'Attendance', 'Reports', 'Settings']), ['Dashboard', 'Students', 'Batches', 'Fees', 'Attendance']);
  assert.deepEqual(U.usIds('Fees'), []); assert.deepEqual(U.usIds(undefined), []);
  assert.deepEqual(U.US_FEATURES.length, 13);
});
test('SA-201: the record adds to the counts, keeps only counts, and the id is the day plus the account', () => {
  assert.equal(U.usId('2026-12-03', 'ins-x/../y'), '2026-12-03_ins-xy');
  const first = U.usNext(null, NOW, { tenantId: A1, type: 'coaching', planId: 'coaching_free' }, ['Fees', 'Students']);
  assert.deepEqual(first, { day: day(0), tenantId: A1, type: 'coaching', planId: 'coaching_free', features: { Fees: 1, Students: 1 }, calls: 1, lastMs: NOW });
  const second = U.usNext(first, NOW + 1000, { tenantId: A1, type: 'coaching', planId: 'coaching_free' }, ['Fees']);
  assert.deepEqual([second.features.Fees, second.features.Students, second.calls, second.lastMs], [2, 1, 2, NOW + 1000]);
  assert.deepEqual(Object.keys(second).sort(), ['calls', 'day', 'features', 'lastMs', 'planId', 'tenantId', 'type']);
});
test('SA-201: an account that has made 2000 calls today is full, 1999 is not', () => {
  assert.equal(U.usFull(null), false); assert.equal(U.usFull({ calls: 1999 }), false); assert.equal(U.usFull({ calls: 2000 }), true); assert.equal(U.usFull({}), false);
});
const T = (tenantId, type, planId) => ({ tenantId, type, planId });
const R = (n, tenantId, features) => ({ day: day(n), tenantId, features });
const TEN = [T(A1, 'coaching', 'coaching_free'), T(A2, 'tuition', 'tuition_free'), T(A3, 'coaching', 'coaching_pro')];
test('SA-201 and SA-202: most used and least used sections are ranked over the last 30 days; the dashboard is never "least used"', () => {
  const rows = [R(0, A1, { Fees: 10, Students: 3, Dashboard: 50 }), R(1, A2, { Fees: 4, Students: 3 }), R(29, A3, { Fees: 1 }), R(30, A1, { Fees: 99 }), R(2, 'ins-gone0000000000000000', { Fees: 1000 })];
  const s = U.usStats(rows, TEN, NOW);
  assert.deepEqual(s.most.map((x) => [x.feature, x.opens, x.accounts]), [['Dashboard', 50, 1], ['Fees', 15, 3], ['Students', 6, 2]], 'day 30 is outside and the removed account is ignored');
  assert.equal(s.least.some((x) => x.feature === 'Dashboard'), false); assert.equal(s.least.length, 10); assert.deepEqual(s.least[0].opens, 0); assert.equal(s.least.at(-1).opens <= 6, true);
  assert.deepEqual(s.least.map((x) => x.feature).slice(0, 3), ['Announcements', 'Attendance', 'Batches'], 'ties are listed by name');
  assert.equal(s.least.some((x) => x.feature === 'Fees'), false);
  assert.deepEqual([s.accounts, s.accountsUsing, s.opens], [3, 3, 71]);
});
test('SA-203: adoption by kind of account is the share of that kind that used each section, using only that kind\'s own menu', () => {
  const rows = [R(0, A1, { Fees: 2, Teachers: 1 }), R(3, A3, { Fees: 1 }), R(5, A2, { Fees: 1, Reports: 5 })];
  const s = U.usStats(rows, TEN, NOW); const co = s.byType.find((x) => x.type === 'coaching'); const tu = s.byType.find((x) => x.type === 'tuition');
  assert.deepEqual([co.accounts, tu.accounts], [2, 1]); assert.deepEqual(co.features.map((x) => x.feature), U.US_NAV.coaching); assert.deepEqual(tu.features.map((x) => x.feature), U.US_NAV.tuition);
  const f = (t, n) => t.features.find((x) => x.feature === n); assert.deepEqual([f(co, 'Fees').accounts, f(co, 'Fees').pct, f(co, 'Teachers').accounts, f(co, 'Teachers').pct, f(co, 'Reports').pct], [2, 100, 1, 50, 0]);
  assert.deepEqual([f(tu, 'Reports').accounts, f(tu, 'Reports').pct], [1, 100]); assert.equal(tu.features.some((x) => x.feature === 'Teachers'), false);
  assert.deepEqual(U.usStats([], [], NOW).byType.map((x) => [x.accounts, x.features.every((y) => y.pct === 0)]), [[0, true], [0, true]]);
});
test('SA-204: adoption by plan lists every plan, sorted, with the share of its accounts using each section; a missing plan is shown as none', () => {
  const rows = [R(0, A1, { Fees: 1 }), R(0, A3, { Students: 1 }), R(0, A2, { Fees: 1 })]; const ten = [...TEN, T('ins-dddddddddddddddddddd', 'tuition', '')];
  const s = U.usStats(rows, ten, NOW); assert.deepEqual(s.byPlan.map((p) => [p.planId, p.accounts]), [['coaching_free', 1], ['coaching_pro', 1], ['none', 1], ['tuition_free', 1]]);
  const p = (id) => s.byPlan.find((x) => x.planId === id); const f = (id, n) => p(id).features.find((x) => x.feature === n).pct;
  assert.deepEqual([f('coaching_free', 'Fees'), f('coaching_pro', 'Fees'), f('coaching_pro', 'Students'), f('none', 'Fees'), f('tuition_free', 'Fees')], [100, 0, 100, 0, 100]); assert.equal(p('none').features.length, 13);
});
test('SA-205: trends give 8 weekly points oldest first with the right edges, and each section compares this 30 days with the 30 before', () => {
  const rows = [R(0, A1, { Fees: 10 }), R(6, A1, { Fees: 5 }), R(7, A2, { Fees: 1 }), R(55, A3, { Fees: 2 }), R(56, A3, { Fees: 100 }), R(35, A1, { Fees: 5 }), R(59, A1, { Fees: 4 }), R(60, A1, { Fees: 9 })];
  const s = U.usStats(rows, TEN, NOW); assert.equal(s.weeks.length, 8); assert.equal(s.weeks[0].from, day(55)); assert.equal(s.weeks[7].from, day(6));
  assert.deepEqual(s.weeks.map((w) => w.opens), [2, 0, 5, 0, 0, 0, 1, 15], 'day 55 is in the first week; day 56 is outside; days 6 to 0 are the last week'); assert.deepEqual(s.weeks.map((w) => w.accounts), [1, 0, 1, 0, 0, 0, 1, 1]); assert.deepEqual(s.weeks.map((w) => w.adoptionPct), [33, 0, 33, 0, 0, 0, 33, 33]);
  const fees = s.features.find((x) => x.feature === 'Fees'); assert.deepEqual([fees.opens, fees.before, fees.changePct], [16, 111, -86], 'before = days 30 to 59: 5 + 2 + 100 + 4; day 60 is outside');
  assert.equal(s.features.find((x) => x.feature === 'Students').changePct, null, 'no earlier use: no percentage');
  assert.equal(U.usStats([R(0, A1, { Fees: 1 })], TEN, NOW).features.find((x) => x.feature === 'Fees').changePct, null);
  const down = U.usStats([R(0, A1, { Fees: 1 }), R(40, A1, { Fees: 4 })], TEN, NOW).features.find((x) => x.feature === 'Fees'); assert.equal(down.changePct, -75);
});
test('a record with a bad day, a bad count or no account is ignored', () => {
  const rows = [{ day: 5, tenantId: A1, features: { Fees: 9 } }, { day: day(0), features: { Fees: 9 } }, R(0, A1, { Fees: -3, Students: 'x', Reports: 2 }), null, { day: day(0), tenantId: A1 }];
  const s = U.usStats(rows, TEN, NOW); assert.deepEqual(s.most.map((x) => [x.feature, x.opens]), [['Reports', 2]]); assert.equal(s.firstDay, day(0)); assert.deepEqual([s.features.find((x) => x.feature === 'Fees').opens, s.opens], [0, 2], 'a negative or text count adds nothing');
});

test('SA-201 and SA-202: ties are broken by the number of accounts using the section, then by name; with no use at all the dashboard is still never listed', () => {
  const s = U.usStats([R(0, A1, { Fees: 2, Reports: 2, Batches: 3 }), R(0, A2, { Reports: 1 }), R(0, A3, { Fees: 1 })], TEN, NOW);
  assert.deepEqual(s.most.map((x) => [x.feature, x.opens, x.accounts]), [['Fees', 3, 2], ['Reports', 3, 2], ['Batches', 3, 1]]);
  const everything = ['Students', 'Teachers', 'Batches', 'Fees', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Reports', 'Settings']; const many = Object.fromEntries(everything.map((f) => [f, 10]));
  const l = U.usStats([R(0, A1, { ...many, Subjects: 2, Expenses: 1 }), R(0, A3, { Expenses: 1 })], TEN, NOW); assert.deepEqual(l.least.slice(0, 2).map((x) => [x.feature, x.opens, x.accounts]), [['Subjects', 2, 1], ['Expenses', 2, 2]], 'same opens: fewer accounts first');
  const e = U.usStats([], TEN, NOW); assert.equal(e.least.some((x) => x.feature === 'Dashboard'), false); assert.equal(e.least.length, 10); assert.deepEqual(e.least.slice(0, 2).map((x) => x.feature), ['Announcements', 'Attendance']);
});
test('SA-205: an account that only used the app more than 30 days ago is not counted as using it now, but still shows in its week', () => {
  const s = U.usStats([R(40, A3, { Fees: 1 }), R(0, A1, { Fees: 1 })], TEN, NOW); assert.deepEqual([s.accounts, s.accountsUsing], [3, 1]); assert.equal(s.weeks[2].accounts, 1);
});

// ---------- the real callable code ----------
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
    }, batch() { const ops = []; return { delete: (r) => ops.push(['d', r.path]), set: (r, v) => ops.push(['s', r.path, v]), commit: async () => { for (const [t, p, v] of ops) { if (t === 'd') store.delete(p); else store.set(p, { ...v }); } } }; } };
  return db;
}
const lineOf = (m) => src.slice(src.indexOf(m), src.indexOf('\n', src.indexOf(m)) + 1);
const slice = lineOf('const TENANT_ID =') + src.slice(src.indexOf('async function requireMember'), src.indexOf('const requireInstitution')) + src.slice(src.indexOf('// --- activity rules begin'), src.indexOf('// --- activity rules end ---')) + src.slice(src.indexOf('const recordActivity'), src.indexOf('exports.adminActivityReport')) + src.slice(src.indexOf('// --- usage rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {};
  const requirePlatformAdmin = async (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.'); return { uid: 'admin1', email: 'admin1@example.com' }; };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  new Function('exports', 'onSchedule', 'onCall', 'db', 'logger', 'HttpsError', 'requirePlatformAdmin', 'text', slice)(exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f }), db, { info() {}, error() {}, warn() {} }, HttpsError, requirePlatformAdmin, text);
  return { db, run: (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }) };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const withNow = async (ms, fn) => { const real = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = real; } };
const seed = () => ({
  ['institutions/' + A1]: { type: 'coaching', name: 'Star Coaching', status: 'active', planId: 'coaching_free' }, ['institutions/' + A2]: { type: 'tuition', name: 'Moon Tuition', status: 'active', planId: 'tuition_free' }, ['institutions/' + A3]: { type: 'coaching', name: 'Sun Coaching', status: 'suspended', planId: 'coaching_pro' },
  ['memberships/own1_' + A1]: { uid: 'own1', tenantId: A1, role: 'owner', status: 'active' }, ['memberships/t1_' + A1]: { uid: 't1', tenantId: A1, role: 'teacher', status: 'active', teacherId: 'tt1' }, ['memberships/own2_' + A2]: { uid: 'own2', tenantId: A2, role: 'owner', status: 'active' },
  ['memberships/old1_' + A1]: { uid: 'old1', tenantId: A1, role: 'owner', status: 'removed' }, ['memberships/own3_' + A3]: { uid: 'own3', tenantId: A3, role: 'owner', status: 'active' },
});
const usageKeys = (db) => [...db.store.keys()].filter((k) => k.startsWith('platformUsage/')).sort();

test('SA-201: an owner opening sections is counted; the record holds only counts and is named day_account', async () => {
  const { db, run } = build(seed()); const r = await run('recordFeatureUse', { tenantId: A1, features: ['Fees', 'Students', 'Fees'] }, 'own1'); assert.deepEqual(r, { ok: true, recorded: 2 });
  await run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 'own1'); assert.deepEqual(usageKeys(db), ['platformUsage/' + U.actDay(Date.now()) + '_' + A1]);
  const rec = db.store.get(usageKeys(db)[0]); assert.deepEqual([rec.features, rec.calls, rec.type, rec.planId, rec.tenantId], [{ Fees: 2, Students: 1 }, 2, 'coaching', 'coaching_free', A1]); assert.deepEqual(Object.keys(rec).sort(), ['calls', 'day', 'features', 'lastMs', 'planId', 'tenantId', 'type']);
});
test('SA-201: a teacher can only report teacher sections; an unknown section records nothing and writes no record', async () => {
  const { db, run } = build(seed()); assert.deepEqual(await run('recordFeatureUse', { tenantId: A1, features: ['Fees', 'Attendance'] }, 't1'), { ok: true, recorded: 1 }); assert.deepEqual(db.store.get(usageKeys(db)[0]).features, { Attendance: 1 });
  const b = build(seed()); assert.deepEqual(await b.run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 't1'), { ok: true, recorded: 0 }); assert.deepEqual(await b.run('recordFeatureUse', { tenantId: A1, features: ['Hack'] }, 'own1'), { ok: true, recorded: 0 }); assert.equal(usageKeys(b.db).length, 0);
  const c = build(seed()); assert.deepEqual(await c.run('recordFeatureUse', { tenantId: A2, features: ['Teachers'] }, 'own2'), { ok: true, recorded: 0 }, 'a tuition app has no Teachers section');
});
test('SA-201: only a signed-in, active member of that account can record; a suspended account and a removed member are refused and nothing is written', async () => {
  const { db, run } = build(seed());
  assert.equal(await code(run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, null)), 'unauthenticated'); assert.equal(await code(run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 'own2')), 'permission-denied', 'a member of another account');
  assert.equal(await code(run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 'old1')), 'permission-denied'); assert.equal(await code(run('recordFeatureUse', { tenantId: A3, features: ['Fees'] }, 'own3')), 'failed-precondition');
  assert.equal(await code(run('recordFeatureUse', { tenantId: 'bad', features: ['Fees'] }, 'own1')), 'invalid-argument'); assert.equal(usageKeys(db).length, 0);
});
test('SA-201: once an account has made 2000 calls today nothing more is written, and a new day starts again', async () => {
  const day0 = U.actDay(Date.now()); const s = seed(); s['platformUsage/' + day0 + '_' + A1] = { day: day0, tenantId: A1, type: 'coaching', planId: 'x', features: { Fees: 5 }, calls: 2000, lastMs: 1 };
  const { db, run } = build(s); assert.deepEqual(await run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 'own1'), { ok: true, recorded: 0 }); assert.equal(db.store.get('platformUsage/' + day0 + '_' + A1).features.Fees, 5);
  const t = seed(); t['platformUsage/' + day0 + '_' + A1] = { day: day0, tenantId: A1, features: { Fees: 5 }, calls: 1999, lastMs: 1 }; const b = build(t); assert.deepEqual(await b.run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 'own1'), { ok: true, recorded: 1 });
  const next = await withNow(Date.now() + DAY, () => b.run('recordFeatureUse', { tenantId: A1, features: ['Fees'] }, 'own1')); assert.equal(next.recorded, 1); assert.equal(usageKeys(b.db).length, 2);
});
test('SA-201 to SA-205: the report is for Super Admin only and builds from the records and the accounts that exist', async () => {
  const s = seed(); const d = (n) => U.actDay(Date.now() - n * DAY);
  s['platformUsage/' + d(0) + '_' + A1] = { day: d(0), tenantId: A1, features: { Fees: 4, Students: 2 } }; s['platformUsage/' + d(1) + '_' + A2] = { day: d(1), tenantId: A2, features: { Fees: 1 } }; s['platformUsage/' + d(70) + '_' + A1] = { day: d(70), tenantId: A1, features: { Fees: 900 } }; s['platformUsage/' + d(2) + '_ins-gone0000000000000000'] = { day: d(2), tenantId: 'ins-gone0000000000000000', features: { Fees: 900 } };
  const { run } = build(s); assert.equal(await code(run('adminUsageAnalytics', {}, 'own1')), 'permission-denied'); assert.equal(await code(run('adminUsageAnalytics', {}, null)), 'unauthenticated');
  const r = await run('adminUsageAnalytics', {}); assert.deepEqual(r.most.map((x) => [x.feature, x.opens, x.accounts]), [['Fees', 5, 2], ['Students', 2, 1]]); assert.deepEqual([r.accounts, r.accountsUsing, r.truncated], [3, 2, false]); assert.deepEqual(r.byPlan.map((p) => p.planId), ['coaching_free', 'coaching_pro', 'tuition_free']); assert.equal(r.weeks.length, 8);
});
test('SA-201: the nightly clean-up removes usage records older than 120 days and keeps newer ones', async () => {
  const s = seed(); const d = (n) => U.actDay(Date.now() - n * DAY); for (const n of [0, 119, 120, 121, 300]) s['platformUsage/' + d(n) + '_' + A1] = { day: d(n), tenantId: A1, features: {} };
  const exportsObj = {}; const { db } = (() => { const b = build(s); return b; })();
  const fn = new Function('exports', 'onSchedule', 'onCall', 'db', 'logger', 'HttpsError', 'requirePlatformAdmin', 'text', slice); const e2 = {}; const db2 = makeDb(s); fn(e2, (o, f) => ({ run: f }), (o, f) => ({ run: f }), db2, { info() {} }, HttpsError, async () => ({}), (v) => v);
  await e2.usagePrune.run(); assert.deepEqual(usageKeys(db2).map((k) => k.slice(14, 24)), [d(119), d(0)].sort());
});
test('SA-201: when there are more than 2000 accounts the report says it is cut short', async () => {
  const s = seed(); for (let i = 0; i < 2001; i++) s['institutions/ins-' + String(i).padStart(20, '0')] = { type: 'tuition', status: 'active', planId: 'tuition_free' };
  const r = await build(s).run('adminUsageAnalytics', {}); assert.equal(r.truncated, true); assert.equal(r.accounts, 2000);
  assert.equal((await build(seed()).run('adminUsageAnalytics', {})).truncated, false);
});
test('the usage records are Functions-only: no rule opens them to a browser, and the new callables are not marked sensitive', () => {
  assert.equal(/platformUsage/.test(rulesText), false, 'default deny'); const body = src.slice(src.indexOf('exports.recordFeatureUse'), src.indexOf('// Old daily usage records')); assert.equal(/sensitive: true/.test(body), false);
  assert.equal(/innerHTML|insertAdjacentHTML|outerHTML/.test(readFileSync(new URL('../public/usage-admin.mjs', import.meta.url), 'utf8')), false);
});
