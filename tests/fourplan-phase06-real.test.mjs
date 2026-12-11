// Phase 06 "real data" test: the REAL nightly billing code and the REAL upgrade-after-payment code, run on dummy school records in an in-memory stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const SUB06 = req('../functions/subscription.js'); const makeApi = req('../functions/subscription-api.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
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

const live = src.includes('phase06-gaps');
const skip = live ? false : 'run apply-phase06-wire.mjs and apply-phase06-gaps.mjs first';
const helpers = src.slice(src.indexOf('// phase06-wired'), src.indexOf('const addMonths = ')).replace(/^const sub06 = require[^\n]*$/m, '').replace(/^const sub06api = [^\n]*$/m, '');
const jobSrc = src.slice(src.indexOf('const addMonths = '), src.indexOf('async function billingRun'));
const ts = (ms) => ({ ms, toMillis: () => ms });
function rig(seed) {
  const db = makeDb(seed); const calls = []; const audits = []; const Timestamp = { now: () => ts(Date.now()) }; const logger = { warn() {}, error() {} };
  const addonApi = { reapply: async (id, f) => { calls.push(['reapply', id]); return {}; } }; const entitlementsPublish = async (ids) => { calls.push(['entitlements', ids[0]]); };
  const sub06api = makeApi({ db, Timestamp, logger, HttpsError, reapply: (id, f) => addonApi.reapply(id, f), publish: (ids) => entitlementsPublish(ids), audit: async (uid, email, action, schoolId, detail) => { audits.push({ uid, action, schoolId, detail }); } });
  const env = new Function('db', 'sub06', 'sub06api', 'Timestamp', 'logger', 'addonApi', 'entitlementsPublish', helpers + jobSrc + '\nreturn { billSchool, applyPendingUpgrade06 };')(db, SUB06, sub06api, Timestamp, logger, addonApi, entitlementsPublish);
  return { db, calls, audits, api: sub06api, bill: (day, id = 'dummy-school') => env.billSchool(id, day) };
}
const B = (o = {}) => ({ autoBilling: true, status: 'active', monthlyPrice: 2499, graceDays: 7, renewsOn: '2026-12-20', ...o });
const seedLate = () => ({ 'schools/dummy-school/billing/main': B(), 'schools/dummy-school/invoices/INV-AUTO-2026-12': { period: '2026-12', amount: 2499, dueOn: '2026-12-20', status: 'due' } });
const st = (db) => db.store.get('schools/dummy-school/billing/main').status;

test('failed payment, real nightly code: active -> past_due -> grace -> suspended, one step a night, nothing deleted', { skip }, async () => {
  const r = rig(seedLate());
  await r.bill('2026-12-20'); assert.equal(st(r.db), 'active', 'due today is not late');
  await r.bill('2026-12-21'); assert.equal(st(r.db), 'past_due'); assert.equal(r.db.store.get('schools/dummy-school/invoices/INV-AUTO-2026-12').status, 'overdue');
  await r.bill('2026-12-22'); assert.equal(st(r.db), 'grace');
  await r.bill('2026-12-27'); assert.equal(st(r.db), 'grace', 'still inside the 7 grace days');
  const out = await r.bill('2026-12-28'); assert.equal(st(r.db), 'suspended'); assert.equal(out.suspended, 1);
  assert.ok(r.db.store.has('schools/dummy-school/invoices/INV-AUTO-2026-12'), 'the invoice and every record are still there');
  await r.bill('2026-12-29'); assert.equal(st(r.db), 'suspended', 'a suspended school is left alone');
});
test('payment arrives while past_due or in grace: back to active and renewed', { skip }, async () => {
  const r = rig(seedLate()); await r.bill('2026-12-21'); await r.bill('2026-12-22'); assert.equal(st(r.db), 'grace');
  r.db.store.set('schools/dummy-school/invoices/INV-AUTO-2026-12', { ...r.db.store.get('schools/dummy-school/invoices/INV-AUTO-2026-12'), status: 'paid' });
  const out = await r.bill('2026-12-23'); assert.equal(st(r.db), 'active'); assert.equal(out.renewed, 1); assert.equal(r.db.store.get('schools/dummy-school/billing/main').renewsOn, '2027-01-20');
});
test('upgrade after payment, real code: the plan stays as it is until the invoice is paid, then changes once', { skip }, async () => {
  const fields = { monthlyPrice: 3999, studentLimit: 1500, staffLimit: 150, storageMb: 25600 };
  const r = rig({ 'schools/dummy-school/billing/main': B({ renewsOn: '2027-02-01', studentLimit: 750, staffLimit: 75, storageMb: 10240, monthlyPrice: 2499 }),
    'schools/dummy-school/billing/pendingUpgrade': { plan: 'growth', fields, status: 'waiting', invoiceId: 'INV-UP-1' },
    'schools/dummy-school/invoices/INV-UP-1': { amount: 750, dueOn: '2026-12-30', status: 'due' } });
  await r.bill('2026-12-15'); assert.equal(r.db.store.get('schools/dummy-school/billing/main').studentLimit, 750, 'unpaid: no change');
  assert.equal(r.db.store.get('schools/dummy-school/billing/pendingUpgrade').status, 'waiting'); assert.equal(r.db.store.has('schools/dummy-school/billing/snapshot'), false);
  r.db.store.set('schools/dummy-school/invoices/INV-UP-1', { amount: 750, dueOn: '2026-12-30', status: 'paid' });
  await r.bill('2026-12-16'); const m = r.db.store.get('schools/dummy-school/billing/main');
  assert.deepEqual([m.studentLimit, m.staffLimit, m.storageMb, m.monthlyPrice], [1500, 150, 25600, 3999]);
  const snap = r.db.store.get('schools/dummy-school/billing/snapshot'); assert.equal(snap.plan, 'growth'); assert.equal(snap.features.length, 158); assert.equal(snap.price, 3999);
  assert.equal(r.db.store.get('schools/dummy-school/billing/pendingUpgrade').status, 'applied');
  assert.deepEqual(r.calls.map((c) => c[0]), ['reapply', 'entitlements']);
  await r.bill('2026-12-17'); assert.equal(r.calls.length, 2, 'applied once only');
});
test('upgrade waiting with no invoice id yet is left alone', { skip }, async () => {
  const r = rig({ 'schools/dummy-school/billing/main': B({ studentLimit: 750 }), 'schools/dummy-school/billing/pendingUpgrade': { plan: 'growth', fields: { studentLimit: 1500 }, status: 'waiting', invoiceId: '' } });
  await r.bill('2026-12-15'); assert.equal(r.db.store.get('schools/dummy-school/billing/main').studentLimit, 750);
});

const PLANS = { 'plans/starter': { active: true, monthlyPrice: 1999, studentLimit: 300, staffLimit: 30, storageMb: 3072 }, 'plans/growth': { active: true, monthlyPrice: 3999, studentLimit: 1500, staffLimit: 150, storageMb: 25600 } };
const grow = (o = {}) => ({ ...PLANS, 'schools/dummy-school/billing/main': B({ plan: 'growth', cycleMonths: 1, renewsOn: '2027-01-20', monthlyPrice: 3999, studentLimit: 1500, staffLimit: 150, storageMb: 25600, ...o.main }), 'schools/dummy-school/usage/main': { students: 100, staff: 10, storageMb: 500, ...o.usage } });
const actor = { uid: 'admin1', email: 'admin1@example.com' };
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code; } };

test('downgrade, real code: scheduled for the renewal date, nothing changes before it, then it applies once and a snapshot is saved', { skip }, async () => {
  const r = rig(grow());
  const out = await r.api.scheduleDowngrade({ schoolId: 'dummy-school', plan: 'starter' }, actor, '2026-12-11');
  assert.deepEqual([out.effectiveOn, out.deletes], ['2027-01-20', []]);
  const m = () => r.db.store.get('schools/dummy-school/billing/main');
  assert.equal(m().plan, 'growth'); assert.equal(m().pendingDowngradeOn, '2027-01-20'); assert.equal(r.audits[0].action, 'downgrade-schedule');
  await r.bill('2027-01-19'); assert.equal(m().plan, 'growth', 'before the renewal date nothing changes');
  await r.bill('2027-01-20'); assert.deepEqual([m().plan, m().studentLimit, m().monthlyPrice, m().pendingDowngradeOn], ['starter', 300, 1999, '']);
  assert.equal(r.db.store.get('schools/dummy-school/billing/snapshot').features.length, 70); assert.equal(r.db.store.get('schools/dummy-school/billing/pendingDowngrade').status, 'applied');
  assert.deepEqual(r.calls.map((c) => c[0]), ['reapply', 'entitlements']); await r.bill('2027-01-21'); assert.equal(r.calls.length, 2, 'once only');
});
test('downgrade over quota: refused with advice and nothing written; with grandfathering the school keeps what it has', { skip }, async () => {
  const r = rig(grow({ usage: { students: 400 } }));
  assert.equal(await code(r.api.scheduleDowngrade({ schoolId: 'dummy-school', plan: 'starter' }, actor, '2026-12-11')), 'failed-precondition');
  assert.equal(r.db.store.has('schools/dummy-school/billing/pendingDowngrade'), false); assert.equal(r.db.store.get('schools/dummy-school/billing/main').plan, 'growth');
  await r.api.scheduleDowngrade({ schoolId: 'dummy-school', plan: 'starter', grandfather: true }, actor, '2026-12-11');
  await r.bill('2027-01-20'); assert.equal(r.db.store.get('schools/dummy-school/billing/main').studentLimit, 400, 'the school keeps room for the students it already has');
  assert.ok(r.db.store.has('schools/dummy-school/usage/main'), 'no record deleted');
});
test('downgrade: not for trial, quarterly or yearly schools, not to a bigger plan, not without a future renewal date', { skip }, async () => {
  const bad = async (main, plan = 'starter') => code(rig(grow({ main })).api.scheduleDowngrade({ schoolId: 'dummy-school', plan }, actor, '2026-12-11'));
  assert.equal(await bad({ status: 'trial' }), 'failed-precondition'); assert.equal(await bad({ cycleMonths: 3 }), 'failed-precondition'); assert.equal(await bad({ renewsOn: '2026-12-01' }), 'failed-precondition');
  assert.equal(await code(rig(grow({ main: { plan: 'starter' } })).api.scheduleDowngrade({ schoolId: 'dummy-school', plan: 'growth' }, actor, '2026-12-11')), 'failed-precondition');
});
test('downgrade can be cancelled before it happens', { skip }, async () => {
  const r = rig(grow()); await r.api.scheduleDowngrade({ schoolId: 'dummy-school', plan: 'starter' }, actor, '2026-12-11'); await r.api.cancelDowngrade('dummy-school', actor);
  await r.bill('2027-01-20'); assert.equal(r.db.store.get('schools/dummy-school/billing/main').plan, 'growth');
});
const mig = () => ({ ...PLANS,
  'schools/A': {}, 'schools/B': {}, 'schools/T': {},
  'schools/A/billing/main': B({ plan: 'starter', startedOn: '2026-01-01', renewsOn: '2099-06-01', studentLimit: 300, staffLimit: 30, storageMb: 3072, monthlyPrice: 1999 }),
  'schools/B/billing/main': B({ plan: 'starter', startedOn: '2099-01-01', renewsOn: '2099-07-01', studentLimit: 300, staffLimit: 30, storageMb: 3072, monthlyPrice: 1999 }),
  'schools/T/billing/main': B({ status: 'trial', plan: 'trial' }) });
test('bulk migration: preview changes nothing; apply needs approval and a matching count; old customers move at renewal, new ones tonight, trials are left alone', { skip }, async () => {
  const r = rig(mig()); const d = { policy: 'renewal', newVersion: 'v2', noticeSentOn: '2026-10-01' };
  const before = JSON.stringify([...r.db.store.entries()]);
  const p = await r.api.previewMigration(d); assert.equal(p.total, 2); assert.deepEqual(p.atRenewal, [{ tenantId: 'A', on: '2099-06-01' }]); assert.deepEqual(p.now, ['B']);
  assert.equal(JSON.stringify([...r.db.store.entries()]), before, 'preview wrote nothing');
  assert.equal(await code(r.api.applyMigration(d, actor)), 'failed-precondition'); assert.equal(await code(r.api.applyMigration({ ...d, approved: true, expectedTotal: 5 }, actor)), 'failed-precondition');
  assert.equal(JSON.stringify([...r.db.store.entries()]), before, 'refused calls wrote nothing');
  const out = await r.api.applyMigration({ ...d, approved: true, expectedTotal: 2 }, actor); assert.deepEqual([out.scheduledForTonight, out.scheduledForRenewal], [1, 1]);
  assert.equal(r.db.store.get('schools/A/billing/main').pendingVersionOn, '2099-06-01'); assert.equal(r.audits.at(-1).action, 'plan-version-migration');
  const today = new Date().toISOString().slice(0, 10); await r.bill(today, 'B');
  const b = r.db.store.get('schools/B/billing/main'); assert.equal(b.planVersion, 'v2'); assert.equal(b.monthlyPrice, 1999, 'the price is not touched');
  await r.bill(today, 'A'); assert.equal(r.db.store.get('schools/A/billing/main').planVersion, undefined, 'the old customer keeps the agreed version until renewal');
});
test('a new version never lowers a limit a school already has', { skip }, async () => {
  const seed = mig(); seed['schools/B/billing/main'].studentLimit = 500; const r = rig(seed);
  await r.api.applyMigration({ policy: 'new_only', newVersion: 'v2', approved: true, expectedTotal: 2 }, actor); await r.bill(new Date().toISOString().slice(0, 10), 'B');
  assert.equal(r.db.store.get('schools/B/billing/main').studentLimit, 500);
});
test('no new rules: the new records have no browser rule of their own', { skip }, () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.equal(/pendingDowngrade|pendingVersion|pendingUpgrade/.test(rules), false);
});
