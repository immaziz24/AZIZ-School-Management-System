// Mark 3, batch B3 (SA-191 to SA-195): the activity pipeline. Pure rules, the REAL sign-in hook and report on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const A = new Function(pure('activity rules') + '\nreturn { actDay, actId, actNext, activityStats, ACT_GAP_MS, ACT_TOUCH_MS, ACT_KEEP_DAYS };')();
const MIN = 60000; const DAY = 86400000; const NOW = Date.parse('2026-12-15T05:30:00Z'); const who = { uid: 'u1', tenantId: 'ins-aaaaaaaaaaaaaaaaaaaa', role: 'teacher', type: 'coaching' };

test('the activity day is the Indian day, and the record id never lets odd text through', () => {
  assert.equal(A.actDay(Date.parse('2026-12-14T19:00:00Z')), '2026-12-15'); assert.equal(A.actDay(Date.parse('2026-12-14T17:00:00Z')), '2026-12-14');
  assert.equal(A.actId('2026-12-15', 'ins-x', 'a/b c'), '2026-12-15_ins-x_abc');
});
test('SA-194: the first open of the day creates the record; a quick second open writes nothing; a return after a short break only counts an open; a return after 30 quiet minutes starts a new session', () => {
  const first = A.actNext(null, NOW, who).create; assert.deepEqual([first.day, first.opens, first.sessions, first.role, first.type, first.firstMs, first.lastMs], ['2026-12-15', 1, 1, 'teacher', 'coaching', NOW, NOW]);
  assert.equal(A.actNext(first, NOW + 5 * MIN, who), null, 'inside ten minutes: no write');
  const second = A.actNext(first, NOW + 15 * MIN, who).update; assert.deepEqual([second.opens, second.sessions, second.lastMs], [2, 1, NOW + 15 * MIN]);
  const third = A.actNext({ ...first, ...second }, NOW + 15 * MIN + 31 * MIN, who).update; assert.deepEqual([third.opens, third.sessions], [3, 2]);
  assert.equal(A.actNext({ ...first, ...second }, NOW + 15 * MIN + 30 * MIN, who).update.sessions, 1, 'exactly 30 quiet minutes is still the same session');
});
const row = (daysAgo, uid, o = {}) => ({ day: A.actDay(NOW - daysAgo * DAY), uid, tenantId: 'ins-aaaaaaaaaaaaaaaaaaaa', role: 'teacher', type: 'coaching', firstMs: NOW - daysAgo * DAY - 3600000, lastMs: NOW - daysAgo * DAY - 3600000, opens: 2, sessions: 1, ...o });
test('SA-191 to SA-193: daily, weekly and monthly active users count each person once, on the right window edges', () => {
  const rows = [row(0, 'a'), row(0, 'b'), row(0, 'a', { tenantId: 'ins-bbbbbbbbbbbbbbbbbbbb' }), row(6, 'c'), row(7, 'd'), row(29, 'e'), row(30, 'f'), row(1, 'a')];
  const s = A.activityStats(rows, NOW); assert.deepEqual([s.dau, s.wau, s.mau], [2, 3, 5], 'today a and b; 7 days = today to 6 days ago (a b c); 30 days to 29 days ago (a b c d e), f is outside');
  assert.equal(s.daily.length, 30); assert.equal(s.daily.at(-1).activeUsers, 2); assert.equal(s.daily.at(-1).sessions, 3); assert.equal(s.daily.at(-1).centres, 2); assert.equal(s.stickinessPct, 40);
  const none = A.activityStats([], NOW); assert.deepEqual([none.dau, none.wau, none.mau, none.stickinessPct, none.firstDay], [0, 0, 0, 0, '']); assert.equal(none.daily.length, 30);
  assert.deepEqual([s.centresToday, s.centresWeek, s.centresMonth], [2, 2, 2]);
});
test('SA-194: active now counts people seen in the last 30 minutes only, once each; sessions today are summed', () => {
  const rows = [row(0, 'a', { lastMs: NOW - 10 * MIN, sessions: 2 }), row(0, 'a', { tenantId: 'ins-bbbbbbbbbbbbbbbbbbbb', lastMs: NOW - 5 * MIN }), row(0, 'b', { lastMs: NOW - 31 * MIN }), row(1, 'c', { lastMs: NOW - 20 * MIN })];
  const s = A.activityStats(rows, NOW); assert.deepEqual([s.activeNow, s.sessionsToday, s.dau, s.sessionsPerUserToday], [2, 4, 2, 2], 'c is from yesterday but still within 30 minutes, so counted as now');
});
test('SA-195: last activity and user counts are worked out per role, and per kind of account', () => {
  const rows = [row(0, 'a', { role: 'owner', lastMs: NOW - 60 * MIN }), row(2, 'a', { role: 'owner', lastMs: NOW - 2 * DAY }), row(0, 'b', { role: 'teacher', lastMs: NOW - 5 * MIN }), row(10, 'c', { role: 'teacher', type: 'tuition', lastMs: NOW - 10 * DAY }), row(3, 'd', { role: 'student', type: 'tuition', lastMs: NOW - 3 * DAY })];
  const s = A.activityStats(rows, NOW); const r = (n) => s.byRole.find((x) => x.role === n);
  assert.deepEqual([r('owner').today, r('owner').week, r('owner').month, r('owner').lastMs], [1, 1, 1, NOW - 60 * MIN]); assert.deepEqual([r('teacher').today, r('teacher').week, r('teacher').month, r('teacher').lastMs], [1, 1, 2, NOW - 5 * MIN]);
  assert.deepEqual(s.byRole.map((x) => x.role), ['teacher', 'owner', 'student'], 'most users first'); assert.deepEqual(s.byType.map((x) => [x.type, x.month]), [['tuition', 2], ['coaching', 2]]);
});
test('a record with no day or no person is ignored, and an unknown role is shown as unknown', () => {
  const s = A.activityStats([{ uid: 'x' }, { day: A.actDay(NOW) }, null, row(0, 'z', { role: undefined })], NOW); assert.equal(s.dau, 1); assert.equal(s.byRole[0].role, 'unknown');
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

const slice = src.slice(src.indexOf('exports.resolveMyInstitutions'), src.indexOf('// Sends the branded verification email')) + src.slice(src.indexOf('// --- activity rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
const T1 = 'ins-aaaaaaaaaaaaaaaaaaaa'; const T2 = 'ins-bbbbbbbbbbbbbbbbbbbb'; const mkTs2 = (ms) => ({ ms, toMillis: () => ms });
const dayKey = (n) => A.actDay(Date.now() - n * DAY);
const seed = () => ({
  ['institutions/' + T1]: { type: 'coaching', name: 'Star Coaching', status: 'active', planId: 'coaching_free', limits: {}, usage: {}, lastSeenAt: mkTs2(Date.now() - 1000) },
  ['institutions/' + T2]: { type: 'tuition', name: 'Moon Tuition', status: 'active', planId: 'tuition_free', limits: {}, usage: {}, lastSeenAt: mkTs2(Date.now() - 1000) },
  'memberships/m1': { uid: 'u1', tenantId: T1, role: 'owner', status: 'active' }, 'memberships/m2': { uid: 'u1', tenantId: T2, role: 'teacher', status: 'active', teacherId: 't9' }, 'memberships/m3': { uid: 'u1', tenantId: 'ins-cccccccccccccccccccc', role: 'owner', status: 'removed' } });

test('SA-191: opening the app records one record per active account, with who, which account, role and kind; the sign-in answer is unchanged', async () => {
  const { db, run } = build(seed()); const r = await run('resolveMyInstitutions', {}, 'u1');
  assert.deepEqual(r.institutions.map((x) => [x.tenantId, x.role]), [[T1, 'owner'], [T2, 'teacher']]); assert.equal(r.institutions[0].planId, 'coaching_free'); assert.equal(r.institutions[1].teacherId, 't9');
  const keys = [...db.store.keys()].filter((k) => k.startsWith('platformActivity/')).sort(); assert.deepEqual(keys, ['platformActivity/' + dayKey(0) + '_' + T1 + '_u1', 'platformActivity/' + dayKey(0) + '_' + T2 + '_u1'].sort());
  const rec = db.store.get('platformActivity/' + dayKey(0) + '_' + T2 + '_u1'); assert.deepEqual([rec.uid, rec.tenantId, rec.role, rec.type, rec.opens, rec.sessions], ['u1', T2, 'teacher', 'tuition', 1, 1]);
  await run('resolveMyInstitutions', {}, 'u1'); assert.equal(db.store.get('platformActivity/' + dayKey(0) + '_' + T2 + '_u1').opens, 1, 'an immediate second open adds nothing');
});
test('a failed activity write never stops sign-in', async () => {
  const { db, run } = build(seed()); const real = db.runTransaction.bind(db); db.runTransaction = async () => { throw new Error('boom'); };
  const r = await run('resolveMyInstitutions', {}, 'u1'); assert.equal(r.institutions.length, 2); db.runTransaction = real;
});
test('only a signed-in person is answered, and a person with no active account records nothing', async () => {
  const { db, run } = build(seed()); assert.equal(await code(run('resolveMyInstitutions', {}, null)), 'unauthenticated');
  const r = await run('resolveMyInstitutions', {}, 'nobody'); assert.deepEqual(r.institutions, []); assert.equal([...db.store.keys()].some((k) => k.startsWith('platformActivity/')), false);
});
const act = (n, uid, tenantId, role, type, o = {}) => ['platformActivity/' + dayKey(n) + '_' + tenantId + '_' + uid, { day: dayKey(n), uid, tenantId, role, type, firstMs: Date.now() - n * DAY, lastMs: Date.now() - n * DAY - 3600000, opens: 2, sessions: 1, ...o }];
const actSeed = () => Object.fromEntries([act(0, 'a', T1, 'owner', 'coaching'), act(0, 'b', T1, 'teacher', 'coaching'), act(3, 'c', T2, 'teacher', 'tuition'), act(20, 'a', T1, 'owner', 'coaching'), act(40, 'z', T1, 'owner', 'coaching')]);

test('SA-191 to SA-195: the report needs an administrator, asks for no recent sign-in check, counts the last 30 days only, and can be narrowed to one account', async () => {
  const { run, seen } = build(actSeed()); assert.equal(await code(run('adminActivityReport', {}, null)), 'unauthenticated'); assert.equal(await code(run('adminActivityReport', {}, 'stranger')), 'permission-denied');
  seen.length = 0; const r = await run('adminActivityReport', {}); assert.deepEqual(seen.map(Boolean), [false]); assert.deepEqual([r.dau, r.wau, r.mau], [2, 3, 3], 'the 40-day-old record is outside the window'); assert.equal(r.daily.length, 30); assert.deepEqual(r.byRole.map((x) => [x.role, x.month]), [['teacher', 2], ['owner', 1]]);
  const one = await run('adminActivityReport', { tenantId: T2 }); assert.deepEqual([one.dau, one.wau, one.mau, one.tenantId], [0, 1, 1, T2]); assert.equal(await code(run('adminActivityReport', { tenantId: 'bad id' })), 'invalid-argument'); assert.equal(r.truncated, false);
});
test('the nightly clean-up removes records older than 120 days and keeps the rest', async () => {
  const s = actSeed(); const [k1, v1] = act(121, 'o', T1, 'owner', 'coaching'); const [k2, v2] = act(119, 'p', T1, 'owner', 'coaching'); s[k1] = v1; s[k2] = v2; const { db, fns } = build(s);
  await fns.activityPrune.run(); const left = [...db.store.keys()].filter((k) => k.startsWith('platformActivity/')); assert.equal(left.includes(k1), false); assert.equal(left.includes(k2), true); assert.equal(left.length, 6);
});
test('the report code never writes, and the only writer is the one that makes the single daily record', () => {
  const rep = src.slice(src.indexOf('exports.adminActivityReport'), src.indexOf('// Old daily records are removed')); for (const bad of ['.set(', '.update(', '.create(', '.delete(', 'runTransaction', 'batch()', 'accessAudit']) assert.equal(rep.includes(bad), false, bad);
  const hook = src.slice(src.indexOf('const recordActivity'), src.indexOf('exports.adminActivityReport')); assert.equal((hook.match(/tx\.(create|update|set)\(/g) || []).length, 2); assert.match(hook, /platformActivity\//); assert.doesNotMatch(hook, /institutions\//);
});
test('the activity records are server-only: no rule opens them to a browser', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); assert.equal(rules.includes('platformActivity'), false);
});
