// Mark 4, batch B8 (SA-276, SA-277, SA-278): broken-route monitoring, response times, and a coarse browser and device report. Pure rules on their own, then the REAL code on a stand-in database. No real website is contacted.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z');
const actDay = (ms) => new Date((Number(ms) || 0) + 330 * 60000).toISOString().slice(0, 10); const actDays = (nowMs, n) => { const out = []; for (let i = n - 1; i >= 0; i--) out.push(actDay(nowMs - i * 86400000)); return out; };
const pureSrc = src.slice(src.indexOf('// --- monitor rules begin'), src.indexOf('// --- monitor rules end ---'));
const P = new Function('actDays', 'actDay', pureSrc.split('async function mnProbe')[0] + '\nreturn { mnUa, mnScreen, mnStats, mnCompat, MN_PATHS };')(actDays, actDay);
const UA = { chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36', oldChrome: 'Mozilla/5.0 (Windows NT 6.1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/70.0.3538.77 Safari/537.36', edge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:121.0) Gecko/20100101 Firefox/121.0', safariMac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.1 Safari/605.1.15', safariOld: 'Mozilla/5.0 (iPhone; CPU iPhone OS 12_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/12.1.2 Mobile/15E148 Safari/604.1',
  androidChrome: 'Mozilla/5.0 (Linux; Android 13; SM-A135F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Mobile Safari/537.36', androidTablet: 'Mozilla/5.0 (Linux; Android 12; SM-T500) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36', samsung: 'Mozilla/5.0 (Linux; Android 13; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/23.0 Chrome/115.0.0.0 Mobile Safari/537.36',
  opera: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36 OPR/105.0.0.0', ie: 'Mozilla/5.0 (Windows NT 10.0; WOW64; Trident/7.0; rv:11.0) like Gecko', ipad: 'Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1', crios: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/119.0.6045.109 Mobile/15E148 Safari/604.1', chromeos: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36' };

test('SA-278: a browser string is sorted into a coarse browser, system, device type and an out-of-date flag, and nothing else is kept', () => {
  const k = (u) => P.mnUa(u); const s = (x) => [x.browser, x.os, x.device, x.old];
  assert.deepEqual(s(k(UA.chrome)), ['chrome', 'windows', 'desktop', false]); assert.deepEqual(s(k(UA.oldChrome)), ['chrome', 'windows', 'desktop', true]); assert.deepEqual(s(k(UA.edge)), ['edge', 'windows', 'desktop', false]); assert.deepEqual(s(k(UA.firefox)), ['firefox', 'linux', 'desktop', false]);
  assert.deepEqual(s(k(UA.safariMac)), ['safari', 'macos', 'desktop', false]); assert.deepEqual(s(k(UA.safariOld)), ['safari', 'ios', 'mobile', true]); assert.deepEqual(s(k(UA.androidChrome)), ['chrome', 'android', 'mobile', false]); assert.deepEqual(s(k(UA.androidTablet)), ['chrome', 'android', 'tablet', false]);
  assert.deepEqual(s(k(UA.samsung)), ['samsung', 'android', 'mobile', false]); assert.deepEqual(s(k(UA.opera)), ['opera', 'windows', 'desktop', false]); assert.deepEqual(s(k(UA.ie)), ['ie', 'windows', 'desktop', true]); assert.deepEqual(s(k(UA.ipad)), ['safari', 'ios', 'tablet', false]); assert.deepEqual(s(k(UA.crios)), ['chrome', 'ios', 'mobile', false]); assert.deepEqual(s(k(UA.chromeos)), ['chrome', 'chromeos', 'desktop', false]);
  assert.deepEqual(Object.keys(k(UA.chrome)).sort(), ['browser', 'device', 'old', 'os']); assert.deepEqual(s(k('SomethingElse/1.0')), ['other', 'other', 'desktop', false]);
  for (const bad of [null, undefined, '', '   ', 5, 'Googlebot/2.1 (+http://www.google.com/bot.html)', 'Mozilla/5.0 HeadlessChrome/120', 'AZIZ-monitor/1']) assert.equal(k(bad), null, String(bad));
  assert.equal(k('Mozilla/5.0 Chrome/89.0 Safari/537').old, true); assert.equal(k('Mozilla/5.0 Chrome/90.0 Safari/537').old, false); assert.equal(k('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/13.9 Safari/605').old, true); assert.equal(k('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/14.0 Safari/605').old, false);
  assert.equal(k('Mozilla/5.0 Firefox/89.0').old, true); assert.equal(k('Mozilla/5.0 Firefox/90.0').old, false);
});
test('SA-278: the screen width is put into one of four size groups, and anything odd becomes unknown', () => {
  assert.deepEqual([320, 599, 600, 1023, 1024, 1439, 1440, 3000].map(P.mnScreen), ['under600', 'under600', 'w600', 'w600', 'w1024', 'w1024', 'w1440', 'w1440']); for (const v of [undefined, null, 'x', 0, 199, 10001, NaN, -5]) assert.equal(P.mnScreen(v), 'unknown', String(v)); assert.equal(P.mnScreen('800'), 'w600');
});
test('SA-278: the compatibility report adds up the last 30 days, ranks each group, and works out the out-of-date share', () => {
  const d = (n, o) => actDay(NOW - n * DAY); const docs = [{ day: d(0), total: 6, old: 1, browser: { chrome: 4, safari: 2 }, os: { android: 4, ios: 2 }, device: { mobile: 6 }, screen: { under600: 6 } }, { day: d(29), total: 4, old: 0, browser: { chrome: 2, firefox: 2 }, os: { windows: 4 }, device: { desktop: 4 }, screen: { w1440: 4 } }, { day: d(30), total: 99, old: 99, browser: { ie: 99 }, os: {}, device: {}, screen: {} }, null, { total: 5 }];
  const r = P.mnCompat(docs, NOW, 30); assert.deepEqual([r.people, r.old, r.oldPct], [10, 1, 10]); assert.deepEqual(r.browser, [{ name: 'chrome', n: 6, pct: 60 }, { name: 'firefox', n: 2, pct: 20 }, { name: 'safari', n: 2, pct: 20 }]); assert.deepEqual(r.os.map((x) => [x.name, x.n]), [['android', 4], ['windows', 4], ['ios', 2]]); assert.deepEqual(r.device.map((x) => x.name), ['mobile', 'desktop']); assert.equal(r.screen.length, 2);
  const e = P.mnCompat([], NOW, 30); assert.deepEqual([e.people, e.oldPct, e.browser.length], [0, 0, 0]); assert.equal(P.mnCompat(null, NOW, 30).people, 0);
});
test('SA-276 and SA-277: the route report works out uptime and the 50th and 95th percentile response times, and flags a route as failing, broken or slow', () => {
  const h = (i, results, dbMs) => ({ atMs: NOW - (10 - i) * 3600000, dbMs, results }); const r = (p, s, ms) => ({ p, s, ms });
  const history = [h(0, [r('/', 200, 100), r('/a', 200, 500), r('/b', 200, 100), r('/c', 200, 100), r('/d', 200, 10)], 20), h(1, [r('/', 200, 200), r('/a', 200, 9000), r('/b', 404, 50), r('/c', 200, 100), r('/d', 200, 10)], 40), h(2, [r('/', 200, 300), r('/a', 200, 600), r('/b', 404, 60), r('/c', 0, 8000), r('/d', 200, 10)], 60), h(3, [r('/', 200, 400), r('/a', 200, 700), r('/b', 200, 100), r('/c', 500, 90), r('/d', 500, 10)], 80), { atMs: NOW - 8 * DAY, dbMs: 5, results: [r('/', 500, 1)] }, { atMs: NOW, results: 'x' }, null];
  const s = P.mnStats(history, NOW); assert.equal(s.checks, 4, 'old and malformed entries are left out'); assert.equal(s.lastCheckMs, NOW - 7 * 3600000);
  const by = Object.fromEntries(s.routes.map((x) => [x.path, x])); assert.deepEqual([by['/'].checks, by['/'].ok, by['/'].uptimePct, by['/'].p50, by['/'].p95, by['/'].state], [4, 4, 100, 200, 400, 'ok']); assert.equal(by['/a'].state, 'slow'); assert.equal(by['/a'].p95, 9000); assert.equal(by['/a'].p50, 600);
  assert.deepEqual([by['/b'].state, by['/b'].uptimePct, by['/b'].lastStatus], ['ok', 50, 200], 'recovered'); assert.deepEqual([by['/c'].state, by['/c'].lastStatus, by['/c'].uptimePct], ['broken', 500, 50], 'two misses in a row is broken'); assert.deepEqual([by['/d'].state, by['/d'].uptimePct], ['failing', 75], 'one miss after a good check is failing');
  assert.deepEqual(s.broken, ['/c', '/d']); assert.deepEqual(s.slow, ['/a']); assert.equal(s.uptimePct, 75); assert.deepEqual([s.db.p50, s.db.p95, s.db.samples], [40, 80, 4]);
  const two = P.mnStats([h(0, [r('/x', 404, 5)]), h(1, [r('/x', 404, 5)])], NOW); assert.equal(two.routes[0].state, 'broken'); assert.deepEqual(two.broken, ['/x']);
  const e = P.mnStats([], NOW); assert.deepEqual([e.checks, e.routes.length, e.uptimePct, e.db.samples, e.lastCheckMs], [0, 0, 0, 0, 0]); assert.equal(P.mnStats(null, NOW).checks, 0);
});
test('SA-276: the watched list is fixed, on the AZIZ domain only, and covers the public pages, the register page and the three app entrances', () => {
  assert.deepEqual(P.MN_PATHS, ['/', '/features', '/pricing', '/about', '/contact', '/register', '/security', '/privacy', '/terms', '/admin', '/tuition', '/coaching']); assert.match(pureSrc, /const MN_SITE = 'https:\/\/azizschoolmanagementsystem\.com'/);
});

// ---------- the real code ----------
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

const slice = src.slice(src.indexOf('const TENANT_ID ='), src.indexOf('\n', src.indexOf('const TENANT_ID =')) + 1) + src.slice(src.indexOf('async function requireMember'), src.indexOf('const requireInstitution')) + src.slice(src.indexOf('// --- monitor rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed, fetchImpl) {
  const db = makeDb(seed); const exportsObj = {}; const logs = [];
  const requirePlatformAdmin = async (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.'); return { uid: 'admin1', email: 'a@example.com' }; };
  const fakeFetch = fetchImpl || (async () => ({ status: 200, arrayBuffer: async () => new ArrayBuffer(1) })); const calls = []; const wrapped = async (url, opts) => { calls.push([url, opts]); return fakeFetch(url, opts); };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'HttpsError', 'requirePlatformAdmin', 'nodeCrypto', 'actDay', 'actDays', 'ACT_KEEP_DAYS', 'logger', 'fetch', 'text', slice)(exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f, opts: o }), db, HttpsError, requirePlatformAdmin, nodeCrypto, actDay, actDays, 120, { info: (...a) => logs.push(a) }, wrapped, (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : ''));
  return { db, calls, logs, exportsObj, admin: (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }), member: (data, uid, ua) => exportsObj.recordClientInfo.run({ auth: uid ? { uid } : undefined, data, rawRequest: { headers: ua === undefined ? {} : { 'user-agent': ua } } }), wrapped };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const T1 = 'ins-aaaaaaaaaaaaaaaaaaaa'; const T2 = 'ins-bbbbbbbbbbbbbbbbbbbb';
const seed = () => ({ ['institutions/' + T1]: { type: 'coaching', name: 'Star', status: 'active', planId: 'coaching_free' }, ['institutions/' + T2]: { type: 'tuition', name: 'Moon', status: 'suspended', planId: 'tuition_free' }, ['memberships/own1_' + T1]: { uid: 'own1', tenantId: T1, role: 'owner', status: 'active' }, ['memberships/t1_' + T1]: { uid: 't1', tenantId: T1, role: 'teacher', status: 'active', teacherId: 'tt1' }, ['memberships/own2_' + T2]: { uid: 'own2', tenantId: T2, role: 'owner', status: 'active' } });

test('SA-278: a signed-in owner or teacher is counted once a day, only as coarse groups, with no name, ID or browser string stored', async () => {
  const { db, member } = build(seed()); const w = { tenantId: T1, w: 390 };
  assert.deepEqual(await member(w, 'own1', UA.androidChrome), { ok: true, recorded: true }); assert.deepEqual(await member(w, 'own1', UA.androidChrome), { ok: true, recorded: false }, 'same person, same day'); assert.deepEqual(await member({ tenantId: T1, w: 1500 }, 't1', UA.oldChrome), { ok: true, recorded: true });
  const day = [...db.store.keys()].find((k) => k.startsWith('platformCompat/')); const rec = db.store.get(day); assert.deepEqual(rec, { day: rec.day, total: 2, old: 1, browser: { chrome: 2 }, os: { android: 1, windows: 1 }, device: { mobile: 1, desktop: 1 }, screen: { under600: 1, w1440: 1 } });
  const seen = [...db.store.keys()].filter((k) => k.startsWith('platformCompatSeen/')); assert.equal(seen.length, 2); const dump = JSON.stringify([...db.store.entries()].filter(([k]) => /platformCompat/.test(k))); for (const bad of ['own1', 't1', T1, 'Mozilla', 'SM-A135F']) assert.equal(dump.includes(bad), false, bad);
});
test('SA-278: bots, strangers, signed-out callers, suspended accounts and teachers of other schools are not counted', async () => {
  const { db, member } = build(seed()); assert.deepEqual(await member({ tenantId: T1 }, 'own1', 'Googlebot/2.1'), { ok: true, recorded: false }); assert.deepEqual(await member({ tenantId: T1 }, 'own1', undefined), { ok: true, recorded: false });
  assert.equal(await code(member({ tenantId: T1 }, 'stranger', UA.chrome)), 'permission-denied'); assert.equal(await code(member({ tenantId: T1 }, null, UA.chrome)), 'unauthenticated'); assert.equal(await code(member({ tenantId: 'bad' }, 'own1', UA.chrome)), 'invalid-argument'); assert.equal(await code(member({ tenantId: T2 }, 'own2', UA.chrome)), 'failed-precondition');
  assert.equal([...db.store.keys()].some((k) => k.startsWith('platformCompat')), false);
});
const ok = (n = 8) => ({ status: 200, arrayBuffer: async () => new ArrayBuffer(n) });
test('SA-276 and SA-277: a check visits only the fixed list on the AZIZ domain, records status and time for each (a thrown error counts as 0), and a database read time', async () => {
  const f = async (u, o) => { assert.equal(o.method, 'GET'); assert.equal(o.redirect, 'follow'); assert.ok(o.signal); assert.match(o.headers['user-agent'], /AZIZ-monitor/); if (u.endsWith('/pricing')) return { status: 404, arrayBuffer: async () => new ArrayBuffer(0) }; if (u.endsWith('/admin')) throw new Error('down'); return ok(); };
  const b = build({}, f); const r = await b.admin('adminRouteCheckNow', {}); assert.deepEqual(r, { ok: true, failed: 2, checked: 12 }); assert.deepEqual(b.calls.map((c) => c[0]), P.MN_PATHS.map((p) => 'https://azizschoolmanagementsystem.com' + p));
  const rec = b.db.store.get('platformJobs/routes'); assert.equal(rec.history.length, 1); const e = rec.history[0]; assert.deepEqual(e.results.map((x) => x.p), P.MN_PATHS); assert.deepEqual([e.results.find((x) => x.p === '/pricing').s, e.results.find((x) => x.p === '/admin').s, e.results[0].s], [404, 0, 200]); assert.ok(e.dbMs >= 0); assert.ok(e.atMs > 0);
});
test('SA-276: the scheduled check does the same work, keeps only the newest 56 checks, and the manual check waits a minute between runs and is for Super Admin only', async () => {
  const hist = Array.from({ length: 56 }, (_, i) => ({ atMs: i + 1, dbMs: 1, results: [{ p: '/', s: 200, ms: 1 }] })); const b = build({ 'platformJobs/routes': { history: hist, updatedMs: 1 } }, async () => ok());
  await b.exportsObj.routeWatch.run(); const rec = b.db.store.get('platformJobs/routes'); assert.equal(rec.history.length, 56); assert.equal(rec.history[0].atMs, 2, 'the oldest was dropped'); assert.equal(rec.history[55].results.length, 12); assert.equal(b.logs.length, 1); assert.equal(b.exportsObj.routeWatch.opts.schedule, '20 */3 * * *');
  assert.equal(await code(b.admin('adminRouteCheckNow', {})), 'resource-exhausted'); assert.equal(await code(b.admin('adminRouteCheckNow', {}, 'someone')), 'permission-denied'); assert.equal(await code(b.admin('adminRouteCheckNow', {}, null)), 'unauthenticated');
  const old = build({ 'platformJobs/routes': { history: [], updatedMs: Date.now() - 61000 } }, async () => ok()); assert.equal((await old.admin('adminRouteCheckNow', {})).ok, true);
});
test('SA-276 and SA-277: a slow or hanging site is cut off at 8 seconds and counted as a failure', async () => {
  const b = build({}, (u, o) => new Promise((res, rej) => { o.signal.addEventListener('abort', () => rej(new Error('aborted'))); })); const realSet = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => realSet(fn, ms === 8000 ? 5 : ms, ...a);
  try { const r = await b.admin('adminRouteCheckNow', {}); assert.equal(r.failed, 12); } finally { globalThis.setTimeout = realSet; } assert.ok(b.db.store.get('platformJobs/routes').history[0].results.every((x) => x.s === 0));
});
test('SA-276 to SA-278: the overview gives the route report and the compatibility report to Super Admin only', async () => {
  const b = build(seed(), async () => ok()); await b.admin('adminRouteCheckNow', {}); await b.member({ tenantId: T1, w: 390 }, 'own1', UA.androidChrome); const o = await b.admin('adminMonitorOverview', {});
  assert.deepEqual([o.site, o.watched, o.slowMs], ['https://azizschoolmanagementsystem.com', 12, 3000]); assert.equal(o.stats.routes.length, 12); assert.equal(o.stats.broken.length, 0); assert.equal(o.stats.uptimePct, 100); assert.deepEqual([o.compat.people, o.compat.browser[0].name, o.compat.device[0].name], [1, 'chrome', 'mobile']);
  assert.equal(await code(b.admin('adminMonitorOverview', {}, 'someone')), 'permission-denied'); assert.equal(await code(b.admin('adminMonitorOverview', {}, null)), 'unauthenticated'); const empty = await build({}, async () => ok()).admin('adminMonitorOverview', {}); assert.deepEqual([empty.stats.checks, empty.compat.people], [0, 0]);
});
test('SA-278: old counting records are removed after 120 days and newer ones stay', async () => {
  const b = build({ 'platformCompat/2026-01-01': { day: '2026-01-01', total: 1 }, 'platformCompat/2026-12-01': { day: actDay(Date.now()), total: 1 }, 'platformCompatSeen/2026-01-01_abc': { day: '2026-01-01' }, 'platformCompatSeen/new': { day: actDay(Date.now()) } }); await b.exportsObj.compatPrune.run();
  assert.deepEqual([...b.db.store.keys()].sort(), ['platformCompat/2026-12-01', 'platformCompatSeen/new']); assert.equal(b.exportsObj.compatPrune.opts.schedule, '55 4 * * *');
});
test('the monitoring records are Functions-only, the callables are not marked sensitive, and the three watched sources are the only ones fetched', () => {
  assert.equal(/platformCompat|platformCompatSeen/.test(rulesText), false, 'default deny'); const body = (n) => src.slice(src.indexOf('exports.' + n + ' ='), src.indexOf('\nexports.', src.indexOf('exports.' + n + ' =') + 10)); for (const n of ['adminRouteCheckNow', 'adminMonitorOverview', 'recordClientInfo', 'routeWatch', 'compatPrune']) assert.doesNotMatch(body(n), /sensitive: true/, n);
  const blk = src.slice(src.indexOf('// --- monitor rules begin'), src.indexOf('// --- tenant 360 rules begin')); assert.equal((blk.match(/fetchFn\(/g) || []).length, 1); assert.doesNotMatch(blk, /request\.data[^;]*(url|path|host)/i);
});
test('boundaries: 200 to 299 counts as working, 199 and 300 do not; 3000 ms is not slow but 3001 is; a check exactly 7 days old is left out; a read time of 0 counts', () => {
  const r = (p, s, ms) => ({ p, s, ms }); const hist = (results, dbMs = 0, at = NOW - 3600000) => ({ atMs: at, dbMs, results });
  const s = P.mnStats([hist([r('/a', 199, 5), r('/b', 200, 5), r('/c', 299, 5), r('/d', 300, 5), r('/e', 200, 3000), r('/f', 200, 3001), r('/g', 200, 5)], 0), hist([r('/a', 199, 5), r('/b', 200, 5), r('/c', 299, 5), r('/d', 300, 5), r('/e', 200, 3000), r('/f', 200, 3001), r('/g', 200, 5), null, { p: 5, s: 200, ms: 1 }], -1, NOW - 7 * DAY)], NOW);
  const by = Object.fromEntries(s.routes.map((x) => [x.path, x.state])); assert.deepEqual(by, { '/a': 'failing', '/b': 'ok', '/c': 'ok', '/d': 'failing', '/e': 'ok', '/f': 'slow', '/g': 'ok' }); assert.deepEqual([s.checks, s.db.samples, s.db.p50], [1, 1, 0]);
  const two = P.mnStats([hist([r('/a', 199, 5)], 1, NOW - 7200000), hist([r('/a', 199, 5)])], NOW); assert.equal(two.routes[0].state, 'broken'); assert.equal(P.mnStats([hist([r('/a', 200, 1)], 1, NOW - 7 * DAY + 1)], NOW).checks, 1);
  assert.deepEqual([200, 10000].map(P.mnScreen), ['under600', 'w1440']); assert.deepEqual(P.mnCompat([{ day: actDay(NOW), total: 2, old: 0, browser: { chrome: 2, safari: 0 }, os: {}, device: {}, screen: {} }], NOW, 30).browser.map((x) => x.name), ['chrome']);
});
test('SA-276: the manual check is refused for exactly 59.9 seconds after the last run and allowed at 60 seconds; a status of 199, 300 or 404 counts as failed; the scheduled check logs how many failed', async () => {
  const realNow = Date.now; const F = 1800000000000; Date.now = () => F;
  try {
    const f = async (u) => ({ status: u.endsWith('/') ? 199 : u.endsWith('/features') ? 300 : u.endsWith('/pricing') ? 299 : u.endsWith('/about') ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(1) });
    const near = build({ 'platformJobs/routes': { history: [], updatedMs: F - 59999 } }, f); assert.equal(await code(near.admin('adminRouteCheckNow', {})), 'resource-exhausted'); const exact = build({ 'platformJobs/routes': { history: [], updatedMs: F - 60000 } }, f); const r = await exact.admin('adminRouteCheckNow', {}); assert.equal(r.failed, 10); assert.equal(r.checked, 12);
    const w = build({}, f); await w.exportsObj.routeWatch.run(); assert.equal(w.logs[0][1], 10);
  } finally { Date.now = realNow; }
});
test('a caller with no request headers at all is not counted and does not cause an error; old records are removed from the cut-off day and kept from the day after', async () => {
  const b = build(seed()); assert.deepEqual(await b.exportsObj.recordClientInfo.run({ auth: { uid: 'own1' }, data: { tenantId: T1 } }), { ok: true, recorded: false });
  const cut = actDay(Date.now() - 120 * DAY); const keep = actDay(Date.now() - 119 * DAY); const c = build({ ['platformCompat/' + cut]: { day: cut }, ['platformCompat/' + keep]: { day: keep } }); await c.exportsObj.compatPrune.run(); assert.deepEqual([...c.db.store.keys()], ['platformCompat/' + keep]);
});
