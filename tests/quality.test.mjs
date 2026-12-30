// Mark 4, batch B3 (SA-271, SA-273, SA-275, SA-279, SA-280): release register, grouped error reports, release-to-error comparison, health uptime and quality alerts.
// Pure rules on their own, then the REAL callables on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, ''); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const Q = new Function(pure('quality rules') + '\nreturn { qlDay, qlReleaseCheck, qlNorm, qlErrors, qlSince, qlUptime, qlFindings };')();
const DAY = 86400000; const HOUR = 3600000; const NOW = Date.parse('2026-12-03T06:00:00Z');
const E = (hoursAgo, o) => ({ atMs: NOW - hoursAgo * HOUR, uid: 'u1', schoolId: 's1', message: 'Cannot read x', page: '/school', ...o });

test('SA-271: a release needs a safe version, a title, a kind, and optionally notes and a commit; everything is trimmed and the commit is lower-cased', () => {
  assert.deepEqual(Q.qlReleaseCheck({ version: ' 2.4.0 ', title: ' Fees update ', notes: ' n ', kind: 'feature', commit: 'ABCDEF1' }), { ok: true, problems: [], value: { version: '2.4.0', title: 'Fees update', notes: 'n', kind: 'feature', commit: 'abcdef1' } });
  const ok = { version: '2026-12-03-a', title: 'Fix', kind: 'fix' }; assert.equal(Q.qlReleaseCheck(ok).ok, true); assert.equal(Q.qlReleaseCheck({ ...ok, commit: '' }).ok, true);
  for (const bad of [{ version: '' }, { version: '.1' }, { version: 'a/b' }, { version: 'x'.repeat(31) }, { title: 'ab' }, { title: 'x'.repeat(81) }, { notes: 'x'.repeat(1001) }, { kind: 'big' }, { kind: undefined }, { commit: 'xyz1234' }, { commit: 'abc12' }]) assert.equal(Q.qlReleaseCheck({ ...ok, ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(Q.qlReleaseCheck({ ...ok, version: 'x'.repeat(30) }).ok, true); assert.equal(Q.qlReleaseCheck({ ...ok, notes: 'x'.repeat(1000) }).ok, true);
});
test('SA-275: the same problem is grouped together even when numbers and ids differ', () => {
  assert.equal(Q.qlNorm('  Failed to load student 123 '), 'failed to load student n'); assert.equal(Q.qlNorm('Doc abcdef012345 missing'), 'doc id missing'); assert.equal(Q.qlNorm('Doc abcdef01 missing'), 'doc id missing'); assert.equal(Q.qlNorm('x'.repeat(200)).length, 120); assert.equal(Q.qlNorm(null), '');
});
test('SA-275: errors are counted for 7 days, 24 hours and the day before, grouped, ranked by the last 24 hours, with people, schools and the commonest page', () => {
  const rows = [E(1, { message: 'Failed 1', uid: 'a', schoolId: 's1' }), E(2, { message: 'Failed 22', uid: 'b', schoolId: 's2', page: '/fees' }), E(3, { message: 'Failed 3', uid: 'b', schoolId: 's2', page: '/fees' }), E(5, { message: 'Other', uid: 'c', schoolId: '' }), E(30, { message: 'Failed 9', uid: 'd', schoolId: '' }), E(30, { message: 'Old only', uid: '', schoolId: '' }), E(100, { message: 'Old only', uid: '', schoolId: '' }), E(24 * 7 + 1, { message: 'Too old' }), E(-1, { message: 'Future' })];
  const r = Q.qlErrors(rows, NOW); assert.deepEqual([r.total7, r.total24, r.prev24], [7, 4, 2]); assert.deepEqual(r.groups.map((g) => [g.key, g.count, g.count24h, g.users, g.schools]), [['failed n', 4, 3, 3, 2], ['other', 1, 1, 1, 0], ['old only', 2, 0, 0, 0]]);
  assert.equal(Q.qlErrors([E(60)], NOW).prev24, 0, 'two and a half days ago is neither window'); assert.equal(r.groups[0].page, '/fees'); assert.equal(r.groups[0].sample, 'Failed 1'); assert.equal(r.groups[0].firstMs, NOW - 30 * HOUR); assert.equal(r.groups[0].lastMs, NOW - 1 * HOUR); assert.equal(r.days.length, 7); assert.equal(r.days[6].date, Q.qlDay(NOW)); assert.equal(r.days.reduce((s, d) => s + d.count, 0), 7);
  assert.deepEqual(Q.qlErrors(null, NOW), { total7: 0, total24: 0, prev24: 0, days: r.days.map((d) => ({ date: d.date, count: 0 })), groups: [] }); assert.equal(Q.qlErrors(Array.from({ length: 80 }, (_, i) => E(1, { message: 'word ' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)) + 'qq' })), NOW).groups.length, 50, 'capped at 50 groups');
});
test('SA-271 and SA-280: each release is compared with the 24 hours before it, and the after window is marked open while it is still running', () => {
  const rel = [{ id: 'a', atMs: NOW - 10 * HOUR }, { id: 'b', atMs: NOW - 3 * DAY }, { id: 'c', atMs: NOW - 8 * DAY }]; const errs = [NOW - 11 * HOUR, NOW - 12 * HOUR, NOW - 9 * HOUR, NOW - 1 * HOUR, NOW - 3 * DAY - HOUR, NOW - 3 * DAY + HOUR, NOW - 3 * DAY + 2 * HOUR, NOW - 3 * DAY + 25 * HOUR];
  assert.deepEqual(Q.qlSince([{ id: 'x', atMs: NOW - HOUR }], [NOW - HOUR], NOW).map((x) => [x.before24h, x.after24h]), [[0, 1]], 'an error at the same moment counts as after'); assert.deepEqual(Q.qlSince(rel, errs, NOW), [{ id: 'a', before24h: 2, after24h: 2, windowOpen: true, covered: true }, { id: 'b', before24h: 1, after24h: 2, windowOpen: false, covered: true }, { id: 'c', before24h: 0, after24h: 0, windowOpen: false, covered: false }]);
});
test('SA-279: uptime is the share of good runs; failed checks (-1) are left out of the speed figures', () => {
  const h = [{ ok: true, firestoreMs: 40, storageMs: 100 }, { ok: true, firestoreMs: 60, storageMs: 200 }, { ok: false, firestoreMs: -1, storageMs: 300 }, { ok: true, firestoreMs: 50, storageMs: -1 }];
  assert.deepEqual(Q.qlUptime(h), { runs: 4, okRuns: 3, uptimePct: 75, avgFirestoreMs: 50, maxFirestoreMs: 60, avgStorageMs: 200, maxStorageMs: 300 }); assert.deepEqual(Q.qlUptime([]), { runs: 0, okRuns: 0, uptimePct: null, avgFirestoreMs: null, maxFirestoreMs: null, avgStorageMs: null, maxStorageMs: null }); assert.equal(Q.qlUptime([null, { ok: true }, 'x']).runs, 1); assert.equal(Q.qlUptime([{ ok: true }, { ok: true }, { ok: false }]).uptimePct, 66.7);
});
test('SA-275 and SA-279: alerts for an error spike, repeated errors hitting several people, a stale health check and a failing one; none when all is calm', () => {
  const calm = Q.qlErrors([E(1), E(2)], NOW); const okH = [{ ok: true }, { ok: true }, { ok: true }, { ok: true }]; assert.deepEqual(Q.qlFindings(calm, NOW - HOUR, okH, NOW), []);
  const spike = Q.qlErrors(Array.from({ length: 20 }, (_, i) => E(1, { message: 'm' + String.fromCharCode(97 + i) + 'zz', uid: 'u' + i })), NOW); const f = Q.qlFindings(spike, NOW - HOUR, okH, NOW); assert.deepEqual(f.map((x) => [x.kind, x.severity, x.count, x.key]), [['error-spike', 'medium', 20, 'error-spike|quality|' + Q.qlDay(NOW)]]);
  assert.equal(Q.qlFindings({ ...spike, total24: 50 }, NOW - HOUR, okH, NOW)[0].severity, 'high'); assert.equal(Q.qlFindings({ ...spike, total24: 19, prev24: 0 }, NOW - HOUR, okH, NOW).length, 0, '19 is under the limit'); assert.equal(Q.qlFindings({ ...spike, total24: 20, prev24: 11 }, NOW - HOUR, okH, NOW).length, 0, 'under double the day before'); assert.equal(Q.qlFindings({ ...spike, total24: 20, prev24: 3 }, NOW - HOUR, okH, NOW).length, 1, 'double of at least 5');
  const rep = Q.qlErrors(Array.from({ length: 10 }, (_, i) => E(1, { uid: 'u' + (i % 3) })), NOW); assert.deepEqual(Q.qlFindings(rep, NOW - HOUR, okH, NOW).map((x) => x.kind), ['error-repeat']); assert.equal(Q.qlFindings(Q.qlErrors(Array.from({ length: 10 }, () => E(1, { uid: 'u1' })), NOW), NOW - HOUR, okH, NOW).length, 0, 'one person alone is not a pattern'); assert.equal(Q.qlFindings(Q.qlErrors(Array.from({ length: 9 }, (_, i) => E(1, { uid: 'u' + i })), NOW), NOW - HOUR, okH, NOW).length, 0, 'under 10');
  assert.deepEqual(Q.qlFindings(calm, NOW - 13 * HOUR, okH, NOW).map((x) => [x.kind, x.text]), [['health-stale', 'The health check has not run for 13 hours']]); assert.equal(Q.qlFindings(calm, NOW - 12 * HOUR, okH, NOW).length, 0); assert.equal(Q.qlFindings(calm, 0, okH, NOW)[0].text, 'The health check has never run');
  assert.deepEqual(Q.qlFindings(calm, NOW - HOUR, [{ ok: true }, { ok: false }, { ok: false }, { ok: false }], NOW).map((x) => x.kind), ['health-failing']); assert.equal(Q.qlFindings(calm, NOW - HOUR, [{ ok: false }, { ok: false }, { ok: true }, { ok: true }], NOW).length, 0); assert.equal(Q.qlFindings(calm, NOW - HOUR, [{ ok: false }, { ok: false }, { ok: false }], NOW).length, 0, 'needs 4 runs');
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
const slice = lineOf('const checkReason =') + src.slice(src.indexOf('const securityNewId'), src.indexOf('async function scanAuditTrail')) + src.slice(src.indexOf('// --- quality rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
class Timestamp { constructor(ms) { this.ms = ms; } toDate() { return new Date(this.ms); } toMillis() { return this.ms; } valueOf() { return this.ms; } static now() { return new Timestamp(Date.now()); } static fromDate(d) { return new Timestamp(d.getTime()); } static fromMillis(m) { return new Timestamp(m); } }
function build(seed, files = new Map()) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0; let rb = 0; const nodeCrypto = { randomBytes: () => Buffer.from([0, ++rb]) };
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.'); seen.push(Boolean(options && options.sensitive === true)); return { uid: 'admin1', email: 'admin1@example.com' }; };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : ''); const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const bucket = { file: (name) => ({ async download() { return [Buffer.from(files.get(name))]; }, async exists() { return [files.has(name)]; }, async save(b) { files.set(name, String(b)); }, async delete() { files.delete(name); } }), async getFiles({ prefix, maxResults }) { return [[...files.keys()].filter((n) => n.startsWith(prefix)).slice(0, maxResults || 1e9).map((n) => ({ name: n, metadata: { size: String(files.get(n).length) } }))]; } };
  new Function('exports', 'onSchedule', 'onCall', 'onDocumentCreated', 'db', 'getStorage', 'getMessaging', 'Timestamp', 'logger', 'HttpsError', 'requirePlatformAdmin', 'text', 'newEventId', 'accessAudit', 'nodeCrypto', slice)(exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f }), (o, f) => ({ run: f }), db, () => ({ bucket: () => bucket }), () => ({}), Timestamp, { info() {}, error() {}, warn() {} }, HttpsError, requirePlatformAdmin, text, newEventId, accessAudit, nodeCrypto);
  return { db, files, seen, fns: exportsObj, run: (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }) };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return ''; } catch (e) { return String(e.message); } };
const snapshot = (db) => JSON.stringify([...db.store.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const audits = (db) => [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v);
const bodyOf = (n) => src.slice(src.indexOf('exports.' + n + ' =')).split('\n});\n')[0];
const withNow = async (ms, fn) => { const real = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = real; } };
const seed = () => ({ 'platformAdmins/admin1': { email: 'admin1@example.com' } });
const rel = (o) => ({ version: '2.4.0', title: 'Fees update', notes: 'n', kind: 'feature', commit: 'abcdef1', ...o });
test('SA-271 and SA-273: a release is recorded once per version with who and when, audited, and a repeated version is refused', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const r = await b.run('adminReleaseAdd', rel({ version: '2.4.0', commit: 'ABCDEF1' })); assert.deepEqual(r, { id: 'v-2.4.0', version: '2.4.0' });
    assert.deepEqual(b.db.store.get('platformReleases/v-2.4.0'), { version: '2.4.0', title: 'Fees update', notes: 'n', kind: 'feature', commit: 'abcdef1', atMs: NOW, by: 'admin1', byEmail: 'admin1@example.com', status: 'live', rollbackNote: '', rolledBackAtMs: 0 });
    assert.equal(await code(b.run('adminReleaseAdd', rel({ version: '2.4.0', title: 'Other' }))), 'failed-precondition'); assert.equal(b.db.store.get('platformReleases/v-2.4.0').title, 'Fees update'); assert.equal(await code(b.run('adminReleaseAdd', rel({ version: '2.4.0a' }))), 'ok'); assert.equal(await code(b.run('adminReleaseAdd', rel({ version: '2.4.0A' }))), 'failed-precondition', 'upper and lower case are the same version');
    const a = audits(b.db)[0]; assert.deepEqual([a.action, a.reason, JSON.parse(a.detail)], ['release-add', 'Fees update', { id: 'v-2.4.0', version: '2.4.0', kind: 'feature' }]);
    const snap = snapshot(b.db); for (const bad of [{ version: '' }, { title: 'x' }, { kind: 'huge' }, { commit: 'nothex!' }]) assert.equal(await code(b.run('adminReleaseAdd', rel({ version: '9.9.9', ...bad }))), 'invalid-argument'); assert.equal(snapshot(b.db), snap);
  });
});
test('SA-280: a rollback is only recorded (with a reason), once per release, and never touches anything else', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); await b.run('adminReleaseAdd', rel({})); const r = await b.run('adminReleaseRollback', { releaseId: 'v-2.4.0', reason: 'Fees page broke for parents' }); assert.equal(r.status, 'rolled-back'); const v = b.db.store.get('platformReleases/v-2.4.0'); assert.deepEqual([v.status, v.rollbackNote, v.rolledBackAtMs, v.title], ['rolled-back', 'Fees page broke for parents', NOW, 'Fees update']);
    assert.equal(await code(b.run('adminReleaseRollback', { releaseId: 'v-2.4.0', reason: 'Once more please' })), 'failed-precondition'); assert.equal(await code(b.run('adminReleaseRollback', { releaseId: 'v-9.9.9', reason: 'No such one' })), 'not-found'); assert.equal(await code(b.run('adminReleaseRollback', { releaseId: 'bad id', reason: 'Valid reason' })), 'invalid-argument'); assert.equal(await code(b.run('adminReleaseRollback', { releaseId: 'v-2.4.0', reason: '' })), 'invalid-argument');
    assert.equal(audits(b.db).filter((a) => a.action === 'release-rollback').length, 1); assert.doesNotMatch(bodyOf('adminReleaseRollback'), /getStorage|exec\(|fetch\(/);
  });
});
const errDoc = (h, o) => ({ uid: 'u1', schoolId: 's1', message: 'Cannot read x', page: '/school', at: new Timestamp(NOW - h * HOUR), ...o });
test('SA-271, SA-275 and SA-279: the overview groups errors, compares each release with the day before, shows the health record and writes nothing', async () => {
  await withNow(NOW, async () => {
    const s = { ...seed(), 'errorReports/E-1': errDoc(1), 'errorReports/E-2': errDoc(2, { uid: 'u2' }), 'errorReports/E-3': errDoc(30), 'errorReports/E-4': errDoc(500), 'platformReleases/v-1.0.0': { ...rel({ version: '1.0.0' }), atMs: NOW - 10 * HOUR, status: 'live', byEmail: 'a@x.com' }, 'platformReleases/v-0.9.0': { ...rel({ version: '0.9.0', title: 'Older' }), atMs: NOW - 20 * DAY, status: 'rolled-back', rollbackNote: 'bad', rolledBackAtMs: NOW - 19 * DAY },
      'platformJobs/health': { at: new Timestamp(NOW - 2 * HOUR), ok: true, problems: ['One'], history: [{ ok: true, firestoreMs: 40, storageMs: 60 }, { ok: false, firestoreMs: -1, storageMs: 80 }] } };
    const b = build(s); const before = snapshot(b.db); const r = await b.run('adminQualityOverview', {}); assert.equal(snapshot(b.db), before); assert.deepEqual([r.errors.total7, r.errors.total24, r.errors.prev24], [3, 2, 1]); assert.deepEqual(r.errors.groups.map((g) => [g.key, g.count, g.count24h, g.users]), [['cannot read x', 3, 2, 2]]);
    assert.deepEqual(r.releases.map((x) => [x.version, x.status, x.before24h, x.after24h, x.windowOpen, x.covered]), [['1.0.0', 'live', 1, 2, true, true], ['0.9.0', 'rolled-back', 0, 0, false, false]]); assert.deepEqual([r.releases[1].rollbackNote, r.releases[1].rolledBackAtMs], ['bad', NOW - 19 * DAY]);
    assert.deepEqual([r.health.ok, r.health.problems, r.health.uptimePct, r.health.avgFirestoreMs, r.health.atMs], [true, ['One'], 50, 40, NOW - 2 * HOUR]); assert.match(r.environments, /no separate staging/); assert.equal((await build(seed()).run('adminQualityOverview', {})).health, null);
  });
});
test('SA-275 and SA-279: the watch raises each alert once per day and updates it on the next run, and raises nothing when all is calm', async () => {
  await withNow(NOW, async () => {
    const errs = {}; for (let i = 0; i < 24; i++) errs['errorReports/E-' + i] = errDoc(1, { uid: 'u' + (i % 4) }); const b = build({ ...seed(), ...errs }); await b.fns.qualityWatch.run(); const alerts = () => [...b.db.store.entries()].filter(([k]) => k.startsWith('platformSecurityAlerts/')).map(([, v]) => v);
    assert.deepEqual(alerts().map((a) => [a.kind, a.status]).sort(), [['error-repeat', 'open'], ['error-spike', 'open'], ['health-stale', 'open']].sort()); await b.fns.qualityWatch.run(); assert.equal(alerts().length, 3, 'no copies');
    const calm = build({ ...seed(), 'platformJobs/health': { at: new Timestamp(NOW - HOUR), ok: true, history: [{ ok: true }, { ok: true }, { ok: true }, { ok: true }] } }); await calm.fns.qualityWatch.run(); assert.equal([...calm.db.store.keys()].filter((k) => k.startsWith('platformSecurityAlerts/')).length, 0);
  });
});
test('SA-271 to SA-280: only a platform administrator may call these; recording a release or rollback asks for the recent-MFA check and the overview cannot write', async () => {
  const b = build(seed()); const all = ['adminQualityOverview', 'adminReleaseAdd', 'adminReleaseRollback']; for (const n of all) { assert.equal(await code(b.run(n, {}, null)), 'unauthenticated', n); assert.equal(await code(b.run(n, {}, 'teacher')), 'permission-denied', n); }
  for (const n of ['adminReleaseAdd', 'adminReleaseRollback']) assert.match(bodyOf(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n); assert.doesNotMatch(bodyOf('adminQualityOverview'), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(/);
  const q = src.slice(src.indexOf('// --- quality rules begin'), src.indexOf('// --- tenant 360 rules begin')); assert.doesNotMatch(q, /\.delete\(\)|deleteFiles|getStorage|fetch\(|https\.request/, 'quality code never deletes data or calls outside services');
});
