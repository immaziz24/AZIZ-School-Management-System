// Mark 2, batch B4 (SA-037 to SA-039, SA-122, SA-124): plan rules (pure) and the REAL callable code run against an in-memory stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const P = new Function(pure('plan rules') + '\nreturn { planChangePlan, trialExtendPlan, trialProgressOf, limitRowOf, entitlementsOf, plnAddMonths };')();
const NOW = Date.parse('2026-12-02T05:00:00Z'); const today = '2026-12-02';
const plan = (o) => ({ id: 'pro', active: true, monthlyPrice: 3000, studentLimit: 500, staffLimit: 50, storageMb: 5000, ...o });

test('SA-039: a plan change sets limits and price from the plan, starts a trial school as active, and refuses an unavailable or identical plan', () => {
  const t = P.planChangePlan({ billing: { plan: 'trial', status: 'trial' }, plan: plan(), today });
  assert.equal(t.ok, true); assert.deepEqual(t.fields, { plan: 'pro', studentLimit: 500, staffLimit: 50, storageMb: 5000, monthlyPrice: 3000, startedOn: today, status: 'active' });
  const up = P.planChangePlan({ billing: { plan: 'basic', status: 'active', monthlyPrice: 1000, startedOn: '2026-01-01' }, plan: plan(), today }); assert.equal(up.fields.startedOn, undefined); assert.equal(up.fields.status, undefined);
  assert.equal(P.planChangePlan({ billing: null, plan: plan(), today }).fields.startedOn, today);
  assert.equal(P.planChangePlan({ billing: { plan: 'pro', status: 'active' }, plan: plan(), today }).ok, false, 'already on it');
  assert.equal(P.planChangePlan({ billing: { plan: 'pro', status: 'trial' }, plan: plan(), today }).ok, true, 'a trial that carries the same plan id may be converted');
  assert.equal(P.planChangePlan({ billing: {}, plan: plan({ active: false }), today }).ok, false); assert.equal(P.planChangePlan({ billing: {}, plan: null, today }).ok, false);
  assert.equal(P.planChangePlan({ billing: {}, plan: plan({ studentLimit: -1 }), today }).ok, false);
});
test('SA-039: a contract blocks a cheaper plan until confirmed, and a contract length sets the end date', () => {
  const b = { plan: 'big', status: 'active', monthlyPrice: 5000, contractEndsOn: '2027-03-01' };
  const r = P.planChangePlan({ billing: b, plan: plan(), today }); assert.equal(r.ok, false); assert.equal(r.contract, true); assert.match(r.error, /2027-03-01/);
  assert.equal(P.planChangePlan({ billing: b, plan: plan(), today, confirmEarly: true }).early, true);
  assert.equal(P.planChangePlan({ billing: { ...b, monthlyPrice: 1000 }, plan: plan(), today }).ok, true, 'an upgrade is never blocked');
  assert.equal(P.planChangePlan({ billing: { ...b, contractEndsOn: '2026-11-30' }, plan: plan(), today }).ok, true, 'the contract has ended');
  assert.equal(P.planChangePlan({ billing: {}, plan: plan(), today, contractMonths: 12 }).fields.contractEndsOn, '2027-12-02');
  assert.equal(P.plnAddMonths('2026-01-31', 1), '2026-02-28'); assert.equal(P.plnAddMonths('2026-11-30', 3), '2027-02-28'); assert.equal(P.plnAddMonths('2026-12-15', 12), '2027-12-15');
  for (const m of [-1, 37, 1.5, 'x']) assert.equal(P.planChangePlan({ billing: {}, plan: plan(), today, contractMonths: m }).ok, false, String(m));
});
test('SA-037: a plan smaller than current use is allowed but reported', () => {
  const r = P.planChangePlan({ billing: {}, plan: plan({ studentLimit: 100, staffLimit: 10, storageMb: 100 }), today, usage: { students: 150, staff: 5, storageMb: 101 } }); assert.deepEqual(r.overLimit, ['students', 'storage']);
  assert.deepEqual(P.limitRowOf({ billing: { studentLimit: 100, staffLimit: 10, storageMb: 1000 }, usage: { students: 85, staff: 10, storageMb: 10 } }).students, { used: 85, limit: 100, pct: 85, level: 'warn' });
  const l = P.limitRowOf({ billing: { studentLimit: 100, staffLimit: 10, storageMb: 1000 }, usage: { students: 85, staff: 10, storageMb: 10 } }); assert.equal(l.staff.level, 'over'); assert.equal(l.storage.level, 'ok'); assert.equal(l.worst, 'over'); assert.equal(l.worstPct, 100);
  const none = P.limitRowOf({ billing: {}, usage: { students: 5 } }); assert.equal(none.students.level, 'none'); assert.equal(none.worst, 'none'); assert.equal(P.limitRowOf({ billing: { studentLimit: 10 }, usage: { students: 79 } }).students.pct, 790);
});
test('SA-122: a trial can be extended by 1 to 90 days from the later of its end and now, never beyond 120 days from now', () => {
  const day = 86400000;
  assert.deepEqual(P.trialExtendPlan({ status: 'trial', trialEndsMs: NOW + 5 * day, nowMs: NOW, days: 10 }), { ok: true, newEndsMs: NOW + 15 * day });
  assert.equal(P.trialExtendPlan({ status: 'trial', trialEndsMs: NOW - 20 * day, nowMs: NOW, days: 10 }).newEndsMs, NOW + 10 * day, 'an ended trial counts from today');
  assert.equal(P.trialExtendPlan({ status: 'trial', trialEndsMs: 0, nowMs: NOW, days: 7 }).newEndsMs, NOW + 7 * day);
  assert.equal(P.trialExtendPlan({ status: 'trial', trialEndsMs: NOW + 60 * day, nowMs: NOW, days: 61 }).ok, false); assert.equal(P.trialExtendPlan({ status: 'trial', trialEndsMs: NOW + 60 * day, nowMs: NOW, days: 60 }).ok, true);
  for (const d of [0, -3, 91, 1.5, '5', undefined]) assert.equal(P.trialExtendPlan({ status: 'trial', trialEndsMs: NOW, nowMs: NOW, days: d }).ok, false, String(d));
  assert.equal(P.trialExtendPlan({ status: 'active', trialEndsMs: NOW, nowMs: NOW, days: 5 }).ok, false);
});
test('SA-124: onboarding progress has six steps and flags a trial that is close to ending with little done', () => {
  const full = P.trialProgressOf({ school: { contactEmail: 'a@b.c', phone: '1', address: 'x' }, ownerJoined: true, usage: { classes: 1, staff: 1, students: 1, payments: 1 }, trialEndsMs: NOW + 20 * 86400000, nowMs: NOW }); assert.equal(full.done, 6); assert.equal(full.atRisk, false); assert.equal(full.daysLeft, 20);
  const low = P.trialProgressOf({ school: { contactEmail: 'a@b.c' }, ownerJoined: true, usage: { students: 3 }, trialEndsMs: NOW + 3 * 86400000, nowMs: NOW }); assert.equal(low.done, 2); assert.equal(low.atRisk, true); assert.deepEqual(low.steps.map((s) => s.done), [true, false, false, false, true, false]);
  assert.equal(P.trialProgressOf({ school: {}, ownerJoined: false, usage: {}, trialEndsMs: 0, nowMs: NOW }).daysLeft, null); assert.equal(P.trialProgressOf({ school: {}, ownerJoined: false, usage: {}, trialEndsMs: 0, nowMs: NOW }).atRisk, false);
  assert.equal(P.trialProgressOf({ school: {}, ownerJoined: false, usage: {}, trialEndsMs: NOW - 86400000, nowMs: NOW }).atRisk, true, 'already ended with nothing done');
});
test('SA-038: the server decides entitlements exactly as the browser screen does', () => {
  const ui = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8');
  const roll = ui.match(/const rollNum = [^\r\n]+/)[0]; const comp = ui.match(/function computeEntitlements\([\s\S]*?\r?\n\}\r?\n/)[0];
  const B = new Function(roll + '\n' + comp + '\nreturn computeEntitlements;')();
  const features = [{ key: 'a', state: 'live', rollout: 100, plans: [], roles: [] }, { key: 'b', state: 'off', rollout: 100, plans: [], roles: [] }, { key: 'c', state: 'beta', rollout: 100, plans: [], roles: ['owner'] }, { key: 'd', state: 'live', rollout: 100, plans: ['pro'], roles: [] },
    { key: 'e', state: 'live', rollout: 40, plans: [], roles: ['teacher', 'owner'] }, { key: 'f', state: 'beta', rollout: 100, plans: [], roles: [] }, { key: 'g', state: 'off', rollout: 100, plans: [], roles: [] }];
  let differs = 0;
  for (const id of ['abcd', 'school-one', 'xyz-college', 'other', 'q1w2', 'northside']) for (const plan of ['pro', 'basic', 'trial', '']) for (const overrides of [{}, { c: 'on', d: 'off', g: 'on', e: 'off' }]) {
    const want = B({ id, billing: { plan } }, features, overrides); const got = P.entitlementsOf({ schoolId: id, plan, features, overrides }); assert.deepEqual(got, want, id + plan + JSON.stringify(overrides)); if (want.off.length) differs++;
  }
  assert.ok(differs > 10, 'the cases really switch features off');
  assert.ok(P.entitlementsOf({ schoolId: 'abcd', plan: 'basic', features, overrides: {} }).off.includes('d'), 'a plan-only feature is off for another plan');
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
  const mkTs = (ms) => ({ ms, toMillis: () => ms }); const Timestamp = { now: () => mkTs(Date.now()), fromMillis: mkTs };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, HttpsError, newEventId, accessAudit, Timestamp, logger);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const DAY = 86400000; const ist = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); const mkTs2 = (ms) => ({ ms, toMillis: () => ms });
const seed = () => ({
  'plans/basic': { name: 'Basic', active: true, monthlyPrice: 1000, studentLimit: 100, staffLimit: 10, storageMb: 500 }, 'plans/pro': { name: 'Pro', active: true, monthlyPrice: 3000, studentLimit: 500, staffLimit: 50, storageMb: 5000 }, 'plans/old': { name: 'Old', active: false, monthlyPrice: 10, studentLimit: 1, staffLimit: 1, storageMb: 1 },
  'schools/abcd': { name: 'ABCD School', contactEmail: 'a@b.c', phone: '1', address: 'x' }, 'schools/abcd/billing/main': { status: 'active', plan: 'basic', monthlyPrice: 1000, studentLimit: 100, staffLimit: 10, storageMb: 500, startedOn: '2026-01-01' }, 'schools/abcd/usage/main': { students: 90, staff: 4, storageMb: 100 },
  'schools/trial1': { name: 'Trial One', contactEmail: 'a@b.c' }, 'schools/trial1/billing/main': { status: 'trial', plan: 'trial', studentLimit: 50, staffLimit: 10, trialEnds: mkTs2(Date.now() + 3 * DAY) }, 'schools/trial1/usage/main': { students: 5 }, 'schools/trial1/members/u1': { role: 'owner', active: true },
  'schools/trial2': { name: 'Trial Two' }, 'schools/trial2/billing/main': { status: 'trial', plan: 'trial', trialEnds: mkTs2(Date.now() + 25 * DAY) },
  'schools/gone': { name: 'Gone School', archived: true }, 'schools/gone/billing/main': { status: 'cancelled', plan: 'trial' },
  'featureCatalogue/library': { label: 'Library', state: 'live', rollout: 100, plans: ['pro'], roles: [] }, 'featureCatalogue/portal': { label: 'Portal', state: 'live', rollout: 100, plans: [], roles: ['owner'] }, 'schools/abcd/featureOverrides/portal': { mode: 'off' } });
const planOk = { schoolId: 'abcd', plan: 'pro', reason: 'Upgrade agreed by phone' };

test('every B4 function needs a platform administrator, and exactly the three that change data ask for the recent-MFA check', async () => {
  const { run, seen } = build(seed());
  const calls = [['adminSchoolPlanChange', planOk], ['adminTrialExtend', { schoolId: 'trial1', days: 5, reason: 'Needs more time to set up' }], ['adminTrialOverview', {}], ['adminLimitsReport', {}], ['adminPlanList', {}], ['adminEntitlementsPublish', { schoolId: 'abcd', reason: 'Refresh after catalogue change' }]];
  for (const [n, d] of calls) { assert.equal(await code(run(n, d, null)), 'unauthenticated', n); assert.equal(await code(run(n, d, 'stranger')), 'permission-denied', n); }
  seen.length = 0; const flags = {}; for (const [n, d] of calls) { const b = seen.length; await code(run(n, d)); flags[n] = seen[b]; }
  assert.deepEqual(Object.keys(flags).filter((n) => flags[n]).sort(), ['adminEntitlementsPublish', 'adminSchoolPlanChange', 'adminTrialExtend']);
});
test('SA-039: a plan change updates billing, returns the proration, audits, refreshes entitlements and keeps other schools alone', async () => {
  const { run, db } = build(seed());
  assert.equal(await code(run('adminSchoolPlanChange', { ...planOk, reason: 'short' })), 'invalid-argument'); assert.equal(await code(run('adminSchoolPlanChange', { ...planOk, schoolId: 'Bad Id!' })), 'invalid-argument');
  assert.equal(await code(run('adminSchoolPlanChange', { ...planOk, schoolId: 'nope-school' })), 'not-found'); assert.equal(await code(run('adminSchoolPlanChange', { ...planOk, plan: 'missing' })), 'not-found');
  assert.equal(await code(run('adminSchoolPlanChange', { ...planOk, plan: 'old' })), 'failed-precondition', 'inactive plan'); assert.equal(await code(run('adminSchoolPlanChange', { ...planOk, plan: 'basic' })), 'failed-precondition', 'same plan');
  const other = JSON.stringify(db.store.get('schools/trial1/billing/main'));
  const r = await run('adminSchoolPlanChange', { ...planOk, contractMonths: 12 });
  const b = db.store.get('schools/abcd/billing/main'); assert.deepEqual([b.plan, b.monthlyPrice, b.studentLimit, b.storageMb, b.status, b.startedOn], ['pro', 3000, 500, 5000, 'active', '2026-01-01']); assert.ok(b.contractEndsOn > ist);
  assert.equal(r.proration.ok, true); assert.ok(r.proration.net > 0 && r.proration.daysLeft >= 1); assert.equal(r.entitlementsUpdated, true);
  assert.equal(JSON.stringify(db.store.get('schools/trial1/billing/main')), other);
  const ent = db.store.get('schools/abcd/entitlements/main'); assert.deepEqual(ent.off, ['portal'], 'library is on for pro; portal is switched off for this school'); assert.ok(ent.at);
  const a = [...db.store.entries()].filter(([k, v]) => k.startsWith('platformAudit/') && v.action === 'change-plan'); assert.equal(a.length, 1); assert.equal(a[0][1].schoolId, 'abcd'); assert.ok(a[0][1].reason.length >= 10);
  assert.equal(await code(run('adminSchoolPlanChange', { schoolId: 'abcd', plan: 'basic', reason: 'Trying a downgrade now' })), 'failed-precondition', 'the 12 month contract blocks a cheaper plan');
  assert.equal(await code(run('adminSchoolPlanChange', { schoolId: 'abcd', plan: 'basic', reason: 'Customer asked to downgrade', confirmEarly: true })), 'ok');
});
test('SA-039: converting a trial school makes it active with a start date and no proration', async () => {
  const { run, db } = build(seed()); const r = await run('adminSchoolPlanChange', { schoolId: 'trial1', plan: 'pro', reason: 'Trial converted to paid' });
  const b = db.store.get('schools/trial1/billing/main'); assert.equal(b.status, 'active'); assert.equal(b.startedOn, ist); assert.equal(r.proration, null);
  db.store.delete('schools/trial2/billing/main'); const r2 = await run('adminSchoolPlanChange', { schoolId: 'trial2', plan: 'basic', reason: 'No billing record yet' }); assert.equal(db.store.get('schools/trial2/billing/main').status, 'active'); assert.equal(r2.ok, true);
});
test('SA-122: extending a trial moves the end date, is audited, and only works for a school on trial', async () => {
  const { run, db } = build(seed()); const before = db.store.get('schools/trial1/billing/main').trialEnds.ms;
  assert.equal(await code(run('adminTrialExtend', { schoolId: 'trial1', days: 0, reason: 'Needs more time to set up' })), 'failed-precondition'); assert.equal(await code(run('adminTrialExtend', { schoolId: 'abcd', days: 5, reason: 'Needs more time to set up' })), 'failed-precondition', 'active school');
  assert.equal(await code(run('adminTrialExtend', { schoolId: 'trial1', days: 5, reason: 'x' })), 'invalid-argument'); assert.equal(await code(run('adminTrialExtend', { schoolId: 'trial1', days: 100, reason: 'Needs more time to set up' })), 'failed-precondition');
  const r = await run('adminTrialExtend', { schoolId: 'trial1', days: 10, reason: 'Needs more time to set up' }); assert.equal(r.trialEndsMs, before + 10 * DAY); assert.equal(db.store.get('schools/trial1/billing/main').trialEnds.ms, before + 10 * DAY);
  assert.equal([...db.store.values()].filter((v) => v.action === 'trial-extend').length, 1);
  assert.equal(await code(run('adminTrialExtend', { schoolId: 'trial1', days: 90, reason: 'Needs more time to set up' })), 'ok', '13 + 90 = 103 days from now is inside the 120 day cap');
  assert.equal(await code(run('adminTrialExtend', { schoolId: 'trial1', days: 90, reason: 'Needs more time to set up' })), 'failed-precondition', '193 days is over the cap');
});
test('SA-124: the trial overview lists only trial schools, nearest end first, with six steps and conversion numbers', async () => {
  const { run } = build(seed()); const o = await run('adminTrialOverview', {});
  assert.deepEqual(o.items.map((x) => x.id), ['trial1', 'trial2']); assert.equal(o.trialCount, 2); assert.equal(o.converted, 1, 'abcd is paid'); assert.equal(o.lost, 0, 'the archived school is not counted'); assert.equal(o.conversionPct, 33);
  const t1 = o.items[0]; assert.equal(t1.total, 6); assert.deepEqual(t1.steps.map((s) => s.done), [true, false, false, false, true, false]); assert.equal(t1.atRisk, true); assert.equal(o.atRisk, 1);
  assert.equal(o.items[1].done, 0); assert.equal(o.items[1].atRisk, false, '25 days left');
});
test('SA-037: the limits report ranks schools by how full they are and counts warnings', async () => {
  const { run } = build(seed()); const l = await run('adminLimitsReport', {});
  assert.deepEqual(l.items.map((x) => x.id), ['abcd', 'trial1', 'trial2']); assert.equal(l.items[0].students.pct, 90); assert.equal(l.items[0].worst, 'warn'); assert.equal(l.warn, 1); assert.equal(l.over, 0); assert.equal(l.total, 3);
  assert.match(l.note, /Cloud Storage/);
});
test('SA-038: publishing entitlements for one school or all schools writes only live schools and is audited', async () => {
  const { run, db } = build(seed());
  assert.equal(await code(run('adminEntitlementsPublish', { schoolId: 'abcd', reason: 'x' })), 'invalid-argument'); assert.equal(await code(run('adminEntitlementsPublish', { schoolId: 'nope-school', reason: 'Refresh after change' })), 'not-found');
  assert.equal((await run('adminEntitlementsPublish', { schoolId: 'abcd', reason: 'Refresh after change' })).schools, 1); assert.equal(db.store.has('schools/trial1/entitlements/main'), false);
  const all = await run('adminEntitlementsPublish', { reason: 'Refresh every school now' }); assert.equal(all.schools, 3); assert.equal(db.store.has('schools/gone/entitlements/main'), false, 'archived school skipped');
  assert.deepEqual(db.store.get('schools/trial1/entitlements/main').off, ['library'], 'library is for the pro plan only'); assert.deepEqual(db.store.get('schools/abcd/entitlements/main').off, ['library', 'portal']);
  assert.equal([...db.store.values()].filter((v) => v.action === 'entitlements-publish').length, 2);
});
test('the plan list shows every plan with its price and limits, cheapest first', async () => {
  const { run } = build(seed()); const l = await run('adminPlanList', {}); assert.deepEqual(l.items.map((x) => [x.id, x.active, x.monthlyPrice]), [['old', false, 10], ['basic', true, 1000], ['pro', true, 3000]]);
});
