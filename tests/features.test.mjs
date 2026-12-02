// Mark 3, batch B5 (SA-074 to SA-080): feature access decided on the server. The rules are checked against the browser's own copy, and the REAL callables run on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const admin = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const F = new Function(pure('feature access rules') + '\nreturn { FC_ROLES, fcRoll, fcEval, fcEntitlements, fcDiff, fcCleanDraft, fcPreview };')();
const browser = new Function(admin.match(/const rollNum = [^\n]*\n/)[0] + admin.slice(admin.indexOf('function computeEntitlements'), admin.indexOf('async function overridesOf')) + '\nreturn { rollNum, computeEntitlements };')();

test('SA-074 to SA-079: the server decides exactly as the browser screen does, for every state, plan, rollout, role list and override', () => {
  let seedN = 12345; const rnd = (n) => { seedN = (seedN * 1103515245 + 12345) % 2147483648; return seedN % n; };
  const states = ['live', 'beta', 'off']; const plansAll = ['trial', 'basic', 'pro', 'premium', '']; const ids = ['demo', 'school-1', 'abc-xyz', 'north-star-academy', 'x1', 'greenfield', 'k12-delhi', 'sunrise'];
  let checked = 0;
  for (let t = 0; t < 400; t++) {
    const features = Array.from({ length: 1 + rnd(4) }, (_, i) => ({ key: 'f' + i, label: 'F' + i, state: states[rnd(3)], rollout: [0, 10, 33, 50, 99, 100][rnd(6)], plans: rnd(2) ? [] : plansAll.slice(0, 1 + rnd(4)).filter(Boolean), roles: rnd(2) ? [] : ['teacher', 'owner'].slice(0, 1 + rnd(2)) }));
    const id = ids[rnd(ids.length)]; const plan = plansAll[rnd(5)]; const ov = {}; for (const f of features) { const r = rnd(4); if (r === 1) ov[f.key] = 'on'; if (r === 2) ov[f.key] = 'off'; }
    assert.equal(F.fcRoll(id), browser.rollNum(id)); assert.deepEqual(F.fcEntitlements({ id, plan }, features, ov), browser.computeEntitlements({ id, billing: { plan } }, features, ov)); checked++;
  }
  assert.equal(checked, 400); assert.deepEqual(F.fcEntitlements({ id: 'a', plan: '' }, [], {}), { off: [], beta: [], roles: {} });
});
const school = { id: 'north-star-academy', plan: 'basic' }; const feat = (o) => ({ key: 'finance', label: 'Finance', state: 'live', rollout: 100, plans: [], roles: [], ...o });
test('each reason is explained in plain words, in the order the rules apply them: global off, override, beta, plan, rollout', () => {
  const pos = F.fcRoll(school.id);
  assert.deepEqual(F.fcEval(school, feat({ state: 'off' }), 'on').code, 'global-off', 'off beats an override');
  assert.equal(F.fcEval(school, feat({}), 'off').code, 'override-off'); assert.match(F.fcEval(school, feat({ state: 'beta' }), 'on').why, /beta access/);
  assert.equal(F.fcEval(school, feat({ state: 'beta' }), undefined).code, 'beta-no-access'); assert.equal(F.fcEval(school, feat({ plans: ['pro'] }), undefined).code, 'plan'); assert.match(F.fcEval(school, feat({ plans: ['pro'] }), undefined).why, /basic.*Included in: pro/);
  assert.equal(F.fcEval(school, feat({ plans: ['basic'], rollout: pos }), undefined).code, 'rollout', 'position equal to the percentage is not reached'); assert.equal(F.fcEval(school, feat({ rollout: pos + 1 }), undefined).on, true);
  assert.match(F.fcEval(school, feat({ rollout: 0 }), undefined).why, new RegExp('position ' + pos)); assert.equal(F.fcEval(school, feat({ plans: ['basic'] }), undefined).why, 'Included.');
});
test('SA-080: a stored copy that differs is described: features to switch on or off, beta and role changes; a missing copy is flagged', () => {
  const fs = [feat({ key: 'a', state: 'off' }), feat({ key: 'b', roles: ['teacher'] }), feat({ key: 'c', state: 'beta' })]; const now = F.fcEntitlements(school, fs, {}); assert.deepEqual(now, { off: ['a', 'c'], beta: ['c'], roles: { b: ['teacher'] } });
  assert.equal(F.fcDiff(now, now).same, true); assert.equal(F.fcDiff({ off: ['c', 'a'], beta: ['c'], roles: { b: ['teacher'] } }, now).same, true, 'order does not matter');
  const d = F.fcDiff({ off: ['c'], beta: [], roles: {} }, now); assert.deepEqual([d.same, d.turnOff, d.turnOn, d.beta, d.roles], [false, ['a'], [], ['c'], ['b']]); assert.deepEqual(F.fcDiff({ off: ['a', 'c', 'z'], beta: ['c'], roles: { b: ['teacher'] } }, now).turnOn, ['z']);
  assert.equal(F.fcDiff(null, now).missing, true); assert.equal(F.fcDiff(null, now).same, false);
});
test('SA-078: a draft is checked, and the preview counts schools that would gain or lose a feature without writing anything', () => {
  assert.equal(F.fcCleanDraft({ key: 'Bad Key', state: 'live', rollout: 10, plans: [], roles: [] }).ok, false); for (const bad of [{ state: 'x' }, { rollout: 101 }, { rollout: 5.5 }, { rollout: -1 }, { roles: ['god'] }, { plans: 'pro' }]) assert.equal(F.fcCleanDraft({ key: 'abc', state: 'live', rollout: 10, plans: [], roles: [], ...bad }).ok, false, JSON.stringify(bad));
  const ok = F.fcCleanDraft({ key: ' abc ', state: 'live', rollout: 50, plans: ['pro', ' '], roles: ['teacher'] }); assert.deepEqual(ok.feature, { key: 'abc', label: 'abc', state: 'live', rollout: 50, plans: ['pro'], roles: ['teacher'] });
  const schools = Array.from({ length: 200 }, (_, i) => ({ id: 'school-' + i, plan: 'pro' })); const before = feat({ key: 'abc', rollout: 20 }); const after = feat({ key: 'abc', rollout: 60 });
  const p = F.fcPreview(schools, {}, before, after); assert.equal(p.lose, 0); assert.equal(p.gain + p.unchanged, 200); assert.equal(p.onAfter, schools.filter((s) => F.fcRoll(s.id) < 60).length); assert.equal(p.gain, schools.filter((s) => F.fcRoll(s.id) >= 20 && F.fcRoll(s.id) < 60).length);
  const off = F.fcPreview(schools, {}, before, feat({ key: 'abc', state: 'off' })); assert.equal(off.onAfter, 0); assert.equal(off.lose, schools.filter((s) => F.fcRoll(s.id) < 20).length); const nw = F.fcPreview(schools, { 'school-1': { abc: 'off' } }, null, after); assert.equal(nw.schools, 200);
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
    }, batch() { const ops = []; return { delete: (r) => ops.push(['d', r.path]), set: (r, v) => ops.push(['s', r.path, v]), commit: async () => { for (const [t, p, v] of ops) { if (t === 'd') store.delete(p); else store.set(p, { ...v }); } } }; } };
  return db;
}

const slice = src.slice(src.indexOf('const checkReason ='), src.indexOf('\n', src.indexOf('const checkReason =')) + 1) + src.slice(src.indexOf('// --- feature access rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
const mkTs2 = (ms) => ({ ms, toMillis: () => ms });
const seed = () => ({
  'schools/north-star': { name: 'North Star' }, 'schools/green-fields': { name: 'Green Fields' }, 'schools/old-one': { name: 'Old', archived: true },
  'schools/north-star/billing/main': { plan: 'pro' }, 'schools/green-fields/billing/main': { plan: 'trial' }, 'schools/old-one/billing/main': { plan: 'pro' },
  'featureCatalogue/finance': { label: 'Finance', state: 'live', rollout: 100, plans: ['pro'], roles: ['owner'] }, 'featureCatalogue/library': { label: 'Library', state: 'live', rollout: 100, plans: [], roles: [] }, 'featureCatalogue/lab': { label: 'Lab', state: 'beta', rollout: 100, plans: [], roles: [] },
  'schools/green-fields/featureOverrides/lab': { mode: 'on' },
  'schools/north-star/entitlements/main': { off: ['lab'], beta: ['lab'], roles: { finance: ['owner'] }, at: mkTs2(5) },
  'schools/green-fields/entitlements/main': { off: ['finance'], beta: ['lab'], roles: { finance: ['owner'] }, at: mkTs2(5) },
  'platformAudit/A1': { action: 'feature-edit', actorEmail: 'a@x.in', detail: JSON.stringify({ key: 'finance', before: null }), at: mkTs2(100) }, 'platformAudit/A2': { action: 'feature-apply', actorEmail: 'a@x.in', detail: 'saved library', at: mkTs2(200) }, 'platformAudit/A3': { action: 'school-edit', actorEmail: 'a@x.in', detail: 'finance', at: mkTs2(300) } });

test('SA-074 to SA-079: explaining one school shows each feature, its plan, override, beta state and the plain reason, and whether the stored copy is stale', async () => {
  const { run, seen } = build(seed()); assert.equal(await code(run('adminFeatureExplain', { schoolId: 'green-fields' }, null)), 'unauthenticated'); assert.equal(await code(run('adminFeatureExplain', { schoolId: 'green-fields' }, 'stranger')), 'permission-denied');
  assert.equal(await code(run('adminFeatureExplain', { schoolId: 'Bad Id' })), 'invalid-argument'); assert.equal(await code(run('adminFeatureExplain', { schoolId: 'no-such-school' })), 'not-found');
  seen.length = 0; const r = await run('adminFeatureExplain', { schoolId: 'green-fields' }); assert.deepEqual(seen.map(Boolean), [false]); assert.equal(r.plan, 'trial'); const by = Object.fromEntries(r.rows.map((x) => [x.key, x]));
  assert.deepEqual([by.finance.on, by.finance.code, by.library.on, by.lab.on, by.lab.code, by.lab.override], [false, 'plan', true, true, 'override-on', 'on']); assert.deepEqual(r.drift.same, true);
  const n = await run('adminFeatureExplain', { schoolId: 'north-star' }); assert.deepEqual(n.rows.map((x) => [x.key, x.on]), [['finance', true], ['lab', false], ['library', true]]); assert.equal(n.drift.same, true); assert.equal(n.storedAtMs, 5);
});
test('SA-080: the drift check finds schools whose stored entitlements are stale or missing, skips archived schools, and writes nothing', async () => {
  const s = seed(); s['schools/green-fields/entitlements/main'] = { off: ['finance', 'zzz'], beta: [], roles: {}, at: mkTs2(5) }; delete s['schools/north-star/entitlements/main']; const { db, run } = build(s); const before = JSON.stringify([...db.store.entries()]);
  const r = await run('adminFeatureDrift', {}); assert.deepEqual([r.schools, r.features, r.drifted], [2, 3, 2]); const g = r.items.find((x) => x.schoolId === 'green-fields'); const n = r.items.find((x) => x.schoolId === 'north-star');
  assert.deepEqual([g.turnOn, g.turnOff, g.beta, g.roles], [['zzz'], [], ['lab'], ['finance']], 'the stored copy wrongly lists zzz as off and lacks the beta flag and the role rule'); assert.equal(n.missing, true); assert.equal(JSON.stringify([...db.store.entries()]), before);
});
test('SA-078: the preview is admin only, validated, read-only and counts the schools that gain or lose', async () => {
  const { db, run } = build(seed()); const before = JSON.stringify([...db.store.entries()]);
  assert.equal(await code(run('adminFeaturePreview', { draft: { key: 'library', state: 'off', rollout: 100, plans: [], roles: [] } }, 'stranger')), 'permission-denied'); assert.equal(await code(run('adminFeaturePreview', { draft: { key: 'library', state: 'weird', rollout: 100, plans: [], roles: [] } })), 'invalid-argument');
  const p = await run('adminFeaturePreview', { draft: { key: 'library', state: 'off', rollout: 100, plans: [], roles: [] } }); assert.deepEqual([p.isNew, p.schools, p.lose, p.gain, p.onAfter], [false, 2, 2, 0, 0]);
  const q = await run('adminFeaturePreview', { draft: { key: 'finance', state: 'live', rollout: 100, plans: ['trial', 'pro'], roles: [] } }); assert.deepEqual([q.gain, q.lose], [1, 0], 'green-fields is on trial and gains it'); const n = await run('adminFeaturePreview', { draft: { key: 'brand-new', state: 'live', rollout: 100, plans: [], roles: [] } }); assert.deepEqual([n.isNew, n.lose, n.gain, n.onAfter], [true, 0, 0, 2]);
  assert.equal(JSON.stringify([...db.store.entries()]), before);
});
test('SA-080: change history lists the feature entries only, newest first, and can be narrowed to one feature', async () => {
  const { run } = build(seed()); const all = await run('adminFeatureHistory', {}); assert.deepEqual(all.items.map((x) => x.action), ['feature-apply', 'feature-edit']); assert.equal(all.items[0].atMs, 200);
  const one = await run('adminFeatureHistory', { key: 'finance' }); assert.deepEqual(one.items.map((x) => x.action), ['feature-edit']); assert.equal(await code(run('adminFeatureHistory', { key: 'Bad Key' })), 'invalid-argument'); assert.equal(await code(run('adminFeatureHistory', {}, 'stranger')), 'permission-denied');
});
test('applying is sensitive, needs a reason, saves only the schools that differ, leaves archived ones alone, can target one school, and logs one audit entry the history can see', async () => {
  const s = seed(); s['schools/green-fields/entitlements/main'] = { off: ['finance', 'zzz'], beta: [], roles: {}, at: mkTs2(5) }; const { db, run, seen } = build(s);
  assert.equal(await code(run('adminFeatureApply', { reason: 'Recheck all' }, 'stranger')), 'permission-denied'); assert.equal(await code(run('adminFeatureApply', { reason: 'x' })), 'invalid-argument'); assert.equal(await code(run('adminFeatureApply', { reason: 'Recheck all', schoolId: 'Bad Id' })), 'invalid-argument'); assert.equal(await code(run('adminFeatureApply', { reason: 'Recheck all', schoolId: 'nope-nope' })), 'not-found');
  seen.length = 0; const r = await run('adminFeatureApply', { reason: 'Recheck all' }); assert.deepEqual(seen, [true]); assert.deepEqual([r.checked, r.updated], [2, 1]);
  const g = db.store.get('schools/green-fields/entitlements/main'); assert.deepEqual([g.off, g.beta], [['finance'], ['lab']]); assert.ok(g.at && g.at.ms > 5); assert.equal(db.store.get('schools/north-star/entitlements/main').at.ms, 5, 'an unchanged school is not rewritten'); assert.equal(db.store.has('schools/old-one/entitlements/main'), false);
  const audits = [...db.store.entries()].filter(([k, v]) => k.startsWith('platformAudit/') && v.reason === 'Recheck all'); assert.equal(audits.length, 1); assert.equal(audits[0][1].action, 'feature-apply'); assert.deepEqual(JSON.parse(audits[0][1].detail), { updated: 1, checked: 2, source: 'server' });
  assert.equal((await run('adminFeatureDrift', {})).drifted, 0); const again = await run('adminFeatureApply', { reason: 'Recheck again' }); assert.equal(again.updated, 0);
  s['schools/north-star/entitlements/main'] = { off: [], beta: [], roles: {}, at: mkTs2(5) }; const two = build(s); const one = await two.run('adminFeatureApply', { reason: 'Fix one school', schoolId: 'north-star' }); assert.deepEqual([one.checked, one.updated], [1, 1]);
});
test('the explain, preview, drift and history functions never write; only apply writes, and it writes only entitlements and one audit entry', () => {
  const read = src.slice(src.indexOf('exports.adminFeatureExplain'), src.indexOf('exports.adminFeatureApply')); for (const bad of ['.set(', '.update(', '.create(', '.delete(', 'runTransaction', 'batch()', 'accessAudit']) assert.equal(read.includes(bad), false, bad);
  const apply = src.slice(src.indexOf('exports.adminFeatureApply'), src.indexOf('// --- domain health rules begin')); assert.equal((apply.match(/batch\.set\(/g) || []).length, 1); assert.match(apply, /schools\/' \+ id \+ '\/entitlements\/main/); assert.equal((apply.match(/\.set\(/g) || []).length, 2);
});
