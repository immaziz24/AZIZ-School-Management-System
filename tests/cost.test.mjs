// Mark 3, batch B4 (SA-251 to SA-255): cost attribution per tuition and coaching account. Pure rules, and the REAL report and setting on a stand-in database. Synthetic figures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const C = new Function(pure('cost attribution rules') + '\nreturn { caShares, caServiceCosts, costAttribution, CA_RATES };')();
const DAY = 86400000;
const two = [{ tenantId: 'A', name: 'Alpha', type: 'coaching', opens: 30, users: 3, records: 100 }, { tenantId: 'B', name: 'Beta', type: 'tuition', opens: 10, users: 1, records: 300 }];

test('SA-251: each account gets a share worked out from app opens; with no opens at all it falls back to stored records, and with nothing it is zero', () => {
  const s = C.caShares(two); assert.deepEqual(s.map((x) => [x.tenantId, x.usage, x.people, x.basis]), [['A', 0.75, 0.75, 'activity'], ['B', 0.25, 0.25, 'activity']]);
  const f = C.caShares(two.map((t) => ({ ...t, opens: 0, users: 0 }))); assert.deepEqual(f.map((x) => [x.usage, x.basis]), [[0.25, 'records'], [0.75, 'records']]);
  assert.deepEqual(C.caShares([{ tenantId: 'Z' }]).map((x) => [x.usage, x.basis]), [[0, 'none']]); assert.deepEqual(C.caShares([]), []); assert.deepEqual(C.caShares(null), []);
});
test('SA-254, SA-255: the bill lines for Firestore, Functions and sign-in are picked out by name; everything else is ignored', () => {
  const c = C.caServiceCosts([{ name: 'Cloud Firestore', cost: 10.005 }, { name: 'Cloud Functions', cost: 4 }, { name: 'Cloud Run', cost: 1 }, { name: 'Identity Platform', cost: 2 }, { name: 'Firebase Authentication', cost: 1 }, { name: 'Cloud Storage', cost: 99 }]);
  assert.deepEqual(c, { firestore: 10.01, functions: 5, auth: 3 }); assert.deepEqual(C.caServiceCosts([]), { firestore: 0, functions: 0, auth: 0 }); assert.deepEqual(C.caServiceCosts(undefined), { firestore: 0, functions: 0, auth: 0 });
});
const usage = { reads: 1000, writes: 200, deletes: 100 }; const services = [{ name: 'Cloud Firestore', cost: 100 }, { name: 'Cloud Functions', cost: 40 }, { name: 'Identity Platform', cost: 8 }];
test('SA-251 to SA-253, SA-254, SA-255: reads, writes, deletes, Functions and sign-in costs are shared out by use and by people, after the tuition and coaching share is applied', () => {
  const r = C.costAttribution({ tenants: two, usage, services, tcPct: 50 }); const a = r.rows.find((x) => x.tenantId === 'A'); const b = r.rows.find((x) => x.tenantId === 'B');
  assert.deepEqual([a.reads, a.writes, a.deletes], [375, 75, 38]); assert.deepEqual([b.reads, b.writes, b.deletes], [125, 25, 13]);
  assert.deepEqual([a.readCost, a.writeCost, a.deleteCost, a.functionsCost, a.authCost, a.totalCost], [22.96, 13.78, 0.77, 15, 3, 55.51]); assert.equal(a.sharePct, 75);
  assert.deepEqual(r.rows.map((x) => x.tenantId), ['A', 'B'], 'biggest cost first'); assert.equal(r.tcPct, 50); assert.equal(r.basis, 'activity');
  assert.ok(Math.abs(a.totalCost + b.totalCost - r.allocated.cost) < 0.011); assert.ok(r.allocated.cost <= (100 + 40 + 8) * 0.5 + 0.02, 'never more than the tuition and coaching part of the bill');
  assert.deepEqual([r.project.reads, r.project.firestoreCost, r.project.functionsCost, r.project.authCost], [1000, 100, 40, 8]);
});
test('the tuition and coaching share is 100 unless it is a whole number from 1 to 100; no bill means counts only; no accounts means no rows', () => {
  for (const bad of [undefined, null, 0, 101, 5.5, '50', -1]) assert.equal(C.costAttribution({ tenants: two, usage, services, tcPct: bad }).tcPct, 100, String(bad));
  const n = C.costAttribution({ tenants: two, usage, services: [], tcPct: 100 }).rows[0]; assert.deepEqual([n.totalCost, n.reads > 0], [0, true]);
  const e = C.costAttribution({ tenants: [], usage, services, tcPct: 100 }); assert.deepEqual([e.rows.length, e.basis, e.allocated.reads], [0, 'none', 0]);
  const z = C.costAttribution({ tenants: two, usage: {}, services, tcPct: 100 }); assert.ok(z.rows.every((x) => x.reads === 0 && x.readCost === 0 && x.writeCost === 0), 'no operations counted means nothing to split');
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
    }, batch() { const ops = []; return { delete: (r) => ops.push(r.path), commit: async () => { ops.forEach((p) => store.delete(p)); } }; } };
  return db;
}

const slice = src.slice(src.indexOf('const checkReason ='), src.indexOf('\n', src.indexOf('const checkReason =')) + 1) + src.slice(src.indexOf('function estimateRecords'), src.indexOf('const CONVERSION_STATES')) + src.slice(src.indexOf('// --- activity rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {}, info() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^ins-[0-9a-f]{20}$/, HttpsError, newEventId, accessAudit, Timestamp, logger);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid, token: { email_verified: true } }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const T1 = 'ins-aaaaaaaaaaaaaaaaaaaa'; const T2 = 'ins-bbbbbbbbbbbbbbbbbbbb'; const T3 = 'ins-cccccccccccccccccccc'.slice(0, 24);
const dk = (n) => new Date(Date.now() + 330 * 60000 - n * DAY).toISOString().slice(0, 10);
const act = (n, uid, t, opens) => ['platformActivity/' + dk(n) + '_' + t + '_' + uid, { day: dk(n), uid, tenantId: t, role: 'owner', type: 'x', firstMs: 1, lastMs: 1, opens, sessions: 1 }];
const seed = (extra = {}) => ({
  ['institutions/' + T1]: { type: 'coaching', name: 'Star Coaching', usage: { activeStudents: 10 } }, ['institutions/' + T2]: { type: 'tuition', name: 'Moon Tuition', usage: { activeStudents: 30 } }, ['institutions/' + T3]: { type: 'school', name: 'Not counted', usage: {} },
  'platformJobs/usage': { ok: true, days: [{ date: dk(1), reads: 600, writes: 100, deletes: 50 }, { date: dk(2), reads: 400, writes: 100, deletes: 50 }] },
  'platformJobs/cost': { ok: true, months: [{ month: '2026-12', cost: 150, currency: 'INR' }], services },
  ...Object.fromEntries([act(1, 'a', T1, 6), act(2, 'b', T1, 2), act(1, 'c', T2, 2), act(45, 'z', T1, 500)]), ...extra });

test('SA-251 to SA-255: the report needs an administrator, asks for no recent sign-in check, uses tuition and coaching accounts only and the last 30 days of activity', async () => {
  const { run, seen } = build(seed()); assert.equal(await code(run('adminCostAttribution', {}, null)), 'unauthenticated'); assert.equal(await code(run('adminCostAttribution', {}, 'stranger')), 'permission-denied');
  seen.length = 0; const r = await run('adminCostAttribution', {}); assert.deepEqual(seen.map(Boolean), [false]); assert.equal(r.accounts, 2, 'the school is left out');
  const a = r.rows.find((x) => x.tenantId === T1); const b = r.rows.find((x) => x.tenantId === T2); assert.deepEqual([a.sharePct, b.sharePct], [80, 20], '8 and 2 opens; the 45-day-old record is outside');
  assert.deepEqual([a.reads, b.reads, a.writes, a.deletes], [800, 200, 160, 80]); assert.deepEqual([r.haveUsage, r.haveCost, r.usageDays, r.currency, r.tcPctSet, r.tcPct, r.basis], [true, true, 2, 'INR', false, 100, 'activity']);
  assert.ok(a.functionsCost === 32 && b.functionsCost === 8, 'Functions bill 40 shared 80 and 20'); assert.deepEqual([a.authCost, b.authCost], [5.33, 2.67], 'sign-in bill 8 shared by people: 2 and 1');
});
test('when the bill or the counts are missing the report still answers, and says what is missing', async () => {
  const s = seed(); s['platformJobs/cost'] = { ok: false, hint: 'Turn on the billing export.' }; delete s['platformJobs/usage']; const r = await build(s).run('adminCostAttribution', {});
  assert.deepEqual([r.haveCost, r.haveUsage, r.costHint, r.rows[0].totalCost, r.rows[0].reads], [false, false, 'Turn on the billing export.', 0, 0]);
});
test('SA-251: setting the tuition and coaching share is a sensitive action with a reason, a whole number 1 to 100, an audit entry, and it changes the report', async () => {
  const { db, run, seen } = build(seed()); assert.equal(await code(run('adminCostAttributionSet', { tuitionCoachingPct: 50, reason: 'Schools use half' }, 'stranger')), 'permission-denied');
  for (const bad of [0, 101, 5.5, '50', undefined]) assert.equal(await code(run('adminCostAttributionSet', { tuitionCoachingPct: bad, reason: 'Schools use half' })), 'invalid-argument', String(bad));
  assert.equal(await code(run('adminCostAttributionSet', { tuitionCoachingPct: 50, reason: 'x' })), 'invalid-argument'); assert.equal(db.store.has('platformConfig/costAttribution'), false);
  seen.length = 0; assert.deepEqual(await run('adminCostAttributionSet', { tuitionCoachingPct: 50, reason: 'Schools use half' }), { tuitionCoachingPct: 50 }); assert.deepEqual(seen, [true]);
  assert.equal(db.store.get('platformConfig/costAttribution').tuitionCoachingPct, 50); const audits = [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v); assert.deepEqual(audits.map((x) => [x.action, x.reason]), [['cost-share-set', 'Schools use half']]);
  const r = await run('adminCostAttribution', {}); assert.deepEqual([r.tcPct, r.tcPctSet, r.rows.find((x) => x.tenantId === T1).reads], [50, true, 400]);
});
test('the report code never writes anything', () => {
  const rep = src.slice(src.indexOf('exports.adminCostAttribution = '), src.indexOf('// The share of the project')); for (const bad of ['tx.', '.update(', '.create(', '.delete(', 'runTransaction', 'batch()', 'accessAudit']) assert.equal(rep.includes(bad), false, bad);
  assert.doesNotMatch(rep, /\)\.set\(/, 'no database set (the Map set on opens and people is only in memory)');
});
