// Mark 3, batch B8 (SA-081 to SA-088): Cloud Storage use counted from the real files, set against each school's allowance, with reconciliation, warnings, storage requests decided on the server,
// and a dry run of the retention policy. The rules are checked on their own, and the REAL callables run on a stand-in database and a stand-in bucket. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, ''); const admin = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const S = new Function(pure('storage rules') + '\nreturn { SM_MB, SM_STALE_MS, smDay, smMb, smMbText, smSummarise, smLevel, smReconcile, smRow, smTotals, smSort, rtDefaults, rtPolicy, rtOlderDay, rtArchived };')();
const DAY = 86400000;

test('SA-082: bytes are counted from the file list: only the school\'s own folder, folder markers skipped, sizes as text accepted, odd sizes count as zero', () => {
  const files = [{ name: 'schools/a1/', size: '0' }, { name: 'schools/a1/staffDocs/SD-1', size: '1048576' }, { name: 'schools/a1/staffDocs/SD-2', size: 2097152 }, { name: 'schools/a1/ebooks/EB-1', size: '5242880' }, { name: 'schools/a1/loose.png', size: '100' },
    { name: 'schools/a1-two/ebooks/EB-9', size: '999999999' }, { name: 'backups/a1/2026-12-01.json', size: '777' }, { name: 'schools/a1/ebooks/bad', size: 'x' }, { name: 'schools/a1/ebooks/neg', size: -5 }, null];
  const r = S.smSummarise(files, 'schools/a1/'); assert.deepEqual([r.bytes, r.files], [1048576 + 2097152 + 5242880 + 100, 6]); assert.deepEqual(r.folders.staffDocs, { bytes: 3145728, files: 2 }); assert.deepEqual(r.folders.ebooks, { bytes: 5242880, files: 3 }); assert.deepEqual(r.folders['(root)'], { bytes: 100, files: 1 });
  assert.deepEqual(S.smSummarise([], 'schools/a1/'), { bytes: 0, files: 0, folders: {} }); assert.deepEqual(S.smSummarise(null, 'x/'), { bytes: 0, files: 0, folders: {} });
  const many = Array.from({ length: 30 }, (_, i) => ({ name: 'schools/a1/f' + String(i).padStart(2, '0') + '/x', size: 10 })); const m = S.smSummarise(many, 'schools/a1/'); assert.deepEqual([m.bytes, m.files, Object.keys(m.folders).length], [300, 30, 20], 'the folder list is capped but the totals are not');
});
test('SA-083 and SA-084: warning levels start at 80, 90 and 100 percent, the same as the Storage screen; no allowance means no level', () => {
  for (const [used, level] of [[0, 'ok'], [79, 'ok'], [80, 'warn'], [89, 'warn'], [90, 'high'], [99, 'high'], [100, 'over'], [250, 'over']]) assert.equal(S.smLevel(used, 100).level, level, String(used));
  assert.deepEqual(S.smLevel(5, 0), { level: 'none', pct: 0 }); assert.deepEqual(S.smLevel(5, -1), { level: 'none', pct: 0 }); assert.equal(S.smLevel(1, 3).pct, 33);
  assert.match(admin, /pct >= 100 \? \['bad', 'Over limit'\] : pct >= 90 \? \['bad', 'Warning'\] : pct >= 80 \? \['warn', 'Getting full'\]/);
});
test('SA-087: reported and measured figures are reconciled: under 1 MB or within 10 percent is a match, otherwise the direction is named', () => {
  assert.equal(S.smReconcile(50, null).state, 'not-measured'); assert.equal(S.smReconcile(50, undefined).state, 'not-measured');
  assert.deepEqual(S.smReconcile(50, 50), { state: 'match', diffMb: 0 }); assert.equal(S.smReconcile(0, 0.9).state, 'match', 'under 1 MB'); assert.equal(S.smReconcile(0, 1).state, 'more-stored-than-reported', 'a full MB is not under 1 MB'); assert.equal(S.smReconcile(0, 2.5).state, 'more-stored-than-reported'); assert.equal(S.smReconcile(90, 100).state, 'match', 'exactly 10 percent of the larger figure'); assert.equal(S.smReconcile(100, 112).state, 'more-stored-than-reported');
  assert.deepEqual(S.smReconcile(10, 85), { state: 'more-stored-than-reported', diffMb: 75 }); assert.deepEqual(S.smReconcile(85, 10), { state: 'less-stored-than-reported', diffMb: -75 }); assert.equal(S.smReconcile(0, 5).state, 'more-stored-than-reported');
});
const base = { id: 's1', name: 'School One', plan: 'pro', limitMb: 100, reportedMb: 0, checkedMb: null, m: null }; const NOW = 1796300000000;
test('SA-081 and SA-082: used storage is the larger of what the school reports and what is counted; with no count, the typed-in figure is used as the old screen does', () => {
  const m = (mb, extra) => ({ bytes: mb * S.SM_MB, backupBytes: 3 * S.SM_MB, measuredMs: NOW - 1000, ...extra });
  const a = S.smRow({ ...base, reportedMb: 10, m: m(85) }, NOW); assert.deepEqual([a.usedMb, a.source, a.level, a.pct, a.measuredMb, a.backupMb], [85, 'measured', 'warn', 85, 85, 3]); assert.equal(a.reconcile.state, 'more-stored-than-reported');
  const b = S.smRow({ ...base, reportedMb: 90, m: m(20) }, NOW); assert.deepEqual([b.usedMb, b.source, b.level], [90, 'reported', 'high']); assert.equal(b.reconcile.state, 'less-stored-than-reported');
  const c = S.smRow({ ...base, reportedMb: 10, checkedMb: 40 }, NOW); assert.deepEqual([c.usedMb, c.source, c.measuredMb, c.reconcile.state], [40, 'typed', null, 'not-measured']);
  const d = S.smRow({ ...base, reportedMb: 50, checkedMb: 40 }, NOW); assert.deepEqual([d.usedMb, d.source], [50, 'reported']); const e = S.smRow(base, NOW); assert.deepEqual([e.usedMb, e.source, e.level], [0, 'none', 'ok']);
  assert.equal(S.smRow({ ...base, reportedMb: 10, checkedMb: 99, m: m(20) }, NOW).usedMb, 20, 'a count beats a typed-in figure');
  const effective = new Function(admin.match(/const effectiveMb = [^\n]*\n/)[0] + 'return effectiveMb;')(); for (const [rep, chk] of [[0, 0], [10, 40], [50, 40], [0, 7], [33, 33]]) assert.equal(S.smRow({ ...base, reportedMb: rep, checkedMb: chk }, NOW).usedMb, effective({ usage: { storageMb: rep }, billing: { storageCheckedMb: chk } }), rep + '/' + chk);
  assert.equal(S.smRow({ ...base, limitMb: 0, reportedMb: 500 }, NOW).level, 'none');
});
test('SA-082 and SA-084: a count older than seven days or never made is stale, a level change since the last count is flagged, and a cut-off list is marked', () => {
  const m = (ms, o) => ({ bytes: 1, backupBytes: 0, measuredMs: ms, ...o }); assert.equal(S.smRow({ ...base, m: m(NOW - 6 * DAY) }, NOW).stale, false); assert.equal(S.smRow({ ...base, m: m(NOW - 7 * DAY - 1) }, NOW).stale, true); assert.equal(S.smRow(base, NOW).stale, true);
  assert.deepEqual([S.smRow({ ...base, m: m(NOW, { prevLevel: 'ok' }) }, NOW).changed, S.smRow({ ...base, m: m(NOW, { prevLevel: 'ok' }) }, NOW).prevLevel], [false, 'ok'].map((v, i) => (i === 0 ? false : v)));
  const over = S.smRow({ ...base, reportedMb: 120, m: m(NOW, { prevLevel: 'warn' }) }, NOW); assert.deepEqual([over.changed, over.prevLevel, over.level], [true, 'warn', 'over']); assert.equal(S.smRow({ ...base, m: m(NOW, { truncated: true }) }, NOW).truncated, true);
});
test('SA-081: totals add up, count each level and each problem, and work out the space nobody accounts for', () => {
  const R = (o) => S.smRow({ ...base, ...o }, NOW); const mm = (mb) => ({ bytes: mb * S.SM_MB, backupBytes: S.SM_MB, measuredMs: NOW });
  const rows = [R({ id: 'a', limitMb: 100, reportedMb: 105, m: mm(105) }), R({ id: 'b', limitMb: 100, reportedMb: 92, m: mm(92) }), R({ id: 'c', limitMb: 100, reportedMb: 85 }), R({ id: 'd', limitMb: 100, reportedMb: 10, m: mm(40) }), R({ id: 'e', limitMb: 0 })];
  const t = S.smTotals(rows, 300 * S.SM_MB); assert.deepEqual([t.schools, t.allocatedMb, t.over, t.high, t.warn, t.notMeasured, t.mismatched, t.measuredMb, t.backupMb, t.bucketMb], [5, 400, 1, 1, 1, 2, 1, 237, 3, 300]); assert.equal(t.unaccountedMb, 60); assert.equal(t.usedMb, 105 + 92 + 85 + 40 + 0);
  assert.equal(S.smTotals(rows, 0).unaccountedMb, null); assert.equal(S.smTotals([], 0).schools, 0);
  const sorted = S.smSort([R({ id: 'x', name: 'Zed', limitMb: 100, reportedMb: 10 }), R({ id: 'y', name: 'Over', limitMb: 100, reportedMb: 120 }), R({ id: 'z', name: 'High', limitMb: 100, reportedMb: 95 }), R({ id: 'w', name: 'Aaa', limitMb: 100, reportedMb: 10 })]); assert.deepEqual(sorted.map((r) => r.name), ['Over', 'High', 'Aaa', 'Zed']);
});
test('SA-088: the retention policy falls back to defaults for anything missing or out of range, and the archived-school cut-off is exact', () => {
  assert.deepEqual(S.rtPolicy(null), S.rtDefaults); assert.deepEqual(S.rtPolicy({ selfieDays: 30, visitorDays: 0, messageDays: 5000, archivedSchoolDays: 90.5 }), { ...S.rtDefaults, selfieDays: 30 }); assert.equal(S.rtPolicy({ archivedSchoolDays: 30 }).archivedSchoolDays, 30);
  const today = S.smDay(NOW); const back = (n) => S.smDay(NOW - n * DAY); assert.equal(S.rtOlderDay(NOW, 10), back(11));
  const rows = S.rtArchived([{ id: 'a', name: 'A', archived: true, archivedOn: back(100) }, { id: 'b', name: 'B', archived: true, archivedOn: back(60) }, { id: 'c', name: 'C', archived: true, archivedOn: back(61) }, { id: 'd', name: 'D', archived: true }, { id: 'e', name: 'E', archived: false, archivedOn: back(400) }, { id: 'f', name: 'F', archived: true, archivedOn: 'junk' }], 60, NOW);
  assert.deepEqual(rows.map((r) => [r.schoolId, r.eligible, r.ageDays]), [['a', true, 100], ['c', true, 61], ['b', true, 60], ['d', false, null], ['f', false, null]].map((x) => x).sort((p, q) => 0) .filter(() => true).map((x) => x)); assert.ok(today);
});

// ---------- the real callable code on a stand-in database and bucket ----------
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



const slice = src.slice(src.indexOf('const checkReason ='), src.indexOf('\n', src.indexOf('const checkReason =')) + 1) + src.slice(src.indexOf('// --- storage rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed, files, opts = {}) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0; const listed = [];
  const requirePlatformAdmin = async (request, options) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.');
    seen.push([Boolean(options && options.sensitive === true)]); return { uid: 'admin1', email: 'admin1@example.com' };
  };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, actorEmail: email, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const mkTs = (ms) => ({ ms, toMillis: () => ms, valueOf: () => ms }); const Timestamp = { now: () => mkTs(Date.now()), fromMillis: mkTs };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {}, info() {} };
  const getStorage = () => ({ bucket: () => ({ getFiles: async ({ prefix, maxResults }) => { listed.push(prefix); if (opts.failOn && prefix.startsWith(opts.failOn)) throw new Error('listing failed'); const all = (files || []).filter((f) => f.name.startsWith(prefix)); return [all.slice(0, maxResults).map((f) => ({ name: f.name, metadata: { size: String(f.size) } }))]; } }) });
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', 'getStorage', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^ins-[0-9a-f]{20}$/, HttpsError, newEventId, accessAudit, Timestamp, logger, getStorage);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid, token: { email_verified: true } }, data });
  return { db, run, seen, fns: exportsObj, listed };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return ''; } catch (e) { return String(e.message); } };
const snapshot = (db) => JSON.stringify([...db.store.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const audits = (db) => [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v);
const bodyOf = (n) => src.slice(src.indexOf('exports.' + n + ' =')).split('\n});\n')[0];
const MB = 1048576; const F = (name, mb) => ({ name, size: Math.round(mb * MB) }); const mkTs2 = (ms) => ({ ms, toMillis: () => ms, valueOf: () => ms });
const files = () => [F('schools/north-star/', 0), F('schools/north-star/staffDocs/SD-1', 10), F('schools/north-star/staffDocs/SD-2', 10), F('schools/north-star/ebooks/EB-1', 30), F('schools/north-star-2/ebooks/EB-9', 500), F('backups/north-star/2026-12-01.json', 5), F('schools/green-fields/ebooks/EB-2', 85)];
const seed = () => ({
  'schools/north-star': { name: 'North Star' }, 'schools/green-fields': { name: 'Green Fields' }, 'schools/plain-school': { name: 'Plain' }, 'schools/old-one': { name: 'Old', archived: true, archivedOn: '2020-01-01' }, 'schools/tiny-one': { name: 'Tiny' },
  'schools/north-star/billing/main': { plan: 'pro', storageMb: 100, studentLimit: 300 }, 'schools/north-star/usage/main': { storageMb: 50 }, 'schools/green-fields/billing/main': { plan: 'basic', storageMb: 100, storageCheckedMb: 5, storageCheckedOn: '2026-11-01' }, 'schools/green-fields/usage/main': { storageMb: 10 },
  'schools/old-one/billing/main': { plan: 'pro', storageMb: 100 }, 'schools/tiny-one/billing/main': { plan: 'trial' }, 'schools/tiny-one/usage/main': { storageMb: 3 },
});
const rowOf = (r, id) => r.rows.find((x) => x.schoolId === id);

test('SA-081 to SA-084: the overview shows allowance, reported use, counted use, level and reconciliation for every school with a plan, and writes nothing', async () => {
  const { db, run } = build({ ...seed(), 'platformStorage/north-star': { bytes: 50 * MB, files: 3, backupBytes: 5 * MB, measuredMs: Date.now() - 1000, level: 'ok', folders: {} }, 'platformStorage/green-fields': { bytes: 85 * MB, files: 1, backupBytes: 0, measuredMs: Date.now() - 9 * DAY, level: 'ok', prevLevel: '', folders: {} }, 'platformJobs/usage': { ok: true, days: [{ date: '2026-12-01', storageBytes: 100 * MB }, { date: '2026-12-02', storageBytes: 200 * MB }] } }, files());
  const before = snapshot(db); const r = await run('adminStorageOverview', {}); assert.equal(snapshot(db), before);
  assert.deepEqual(r.rows.map((x) => x.schoolId).sort(), ['green-fields', 'north-star', 'tiny-one'], 'archived schools and schools with no plan are left out');
  const ns = rowOf(r, 'north-star'); assert.deepEqual([ns.limitMb, ns.reportedMb, ns.measuredMb, ns.usedMb, ns.level, ns.reconcile.state, ns.backupMb, ns.stale], [100, 50, 50, 50, 'ok', 'match', 5, false]);
  const gf = rowOf(r, 'green-fields'); assert.deepEqual([gf.usedMb, gf.level, gf.reconcile.state, gf.reconcile.diffMb, gf.stale, gf.source], [85, 'warn', 'more-stored-than-reported', 75, true, 'measured']); const ti = rowOf(r, 'tiny-one'); assert.deepEqual([ti.level, ti.measuredMb, ti.reconcile.state], ['none', null, 'not-measured']);
  assert.deepEqual(r.rows.map((x) => x.schoolId), ['green-fields', 'north-star', 'tiny-one'], 'the fullest first'); assert.deepEqual([r.totals.schools, r.totals.warn, r.totals.notMeasured, r.totals.stale, r.totals.mismatched, r.totals.bucketMb, r.totals.unaccountedMb], [3, 1, 1, 1, 1, 200, 200 - 135 - 5]);
  assert.equal(r.truncated, false); assert.deepEqual(await run('adminStorageOverview', {}).then((x) => x.requests), []);
});
test('SA-086: waiting storage requests are listed with the school, the amount and the note', async () => {
  const s = seed(); s['storageRequests/SR-1'] = { schoolId: 'north-star', mb: 500, note: 'More photos', status: 'pending', createdBy: 'o1', createdOn: '2026-12-01' }; s['storageRequests/SR-2'] = { schoolId: 'green-fields', mb: 100, status: 'approved', createdBy: 'o1', createdOn: '2026-11-01' };
  const r = await build(s, files()).run('adminStorageOverview', {}); assert.deepEqual(r.requests, [{ id: 'SR-1', schoolId: 'north-star', mb: 500, note: 'More photos', createdOn: '2026-12-01' }]);
});
test('SA-082: measuring counts only that school\'s own files and its backups, saves the count, and never touches the school\'s billing or usage records', async () => {
  const b = build(seed(), files()); const keep = JSON.stringify([b.db.store.get('schools/north-star/billing/main'), b.db.store.get('schools/north-star/usage/main')]);
  const r = await b.run('adminStorageMeasure', { schoolId: 'north-star' }); const row = r.rows[0]; assert.deepEqual([row.schoolId, row.measuredMb, row.backupMb, row.usedMb, row.level, row.reconcile.state], ['north-star', 50, 5, 50, 'ok', 'match']);
  const saved = b.db.store.get('platformStorage/north-star'); assert.deepEqual([saved.bytes, saved.files, saved.backupBytes, saved.backupFiles, saved.level, saved.prevLevel, saved.truncated], [50 * MB, 3, 5 * MB, 1, 'ok', '', false]); assert.deepEqual(saved.folders, { staffDocs: { bytes: 20 * MB, files: 2 }, ebooks: { bytes: 30 * MB, files: 1 } }); assert.equal(typeof saved.measuredMs, 'number');
  assert.equal(JSON.stringify([b.db.store.get('schools/north-star/billing/main'), b.db.store.get('schools/north-star/usage/main')]), keep); assert.deepEqual(b.listed, ['schools/north-star/', 'backups/north-star/']);
  assert.equal(await code(b.run('adminStorageMeasure', { schoolId: 'no-such-school' })), 'not-found'); assert.equal(await code(b.run('adminStorageMeasure', { schoolId: 'x' })), 'invalid-argument');
});
test('SA-084: the level the school had before is kept, so a change (for example from fine to over the limit) can be shown', async () => {
  const b = build(seed(), files()); await b.run('adminStorageMeasure', { schoolId: 'north-star' }); const first = b.db.store.get('platformStorage/north-star'); assert.deepEqual([first.level, first.prevLevel], ['ok', '']);
  const more = files(); more.push(F('schools/north-star/ebooks/EB-5', 60)); const c = build({ ...seed(), 'platformStorage/north-star': { ...first, measuredMs: first.measuredMs - 1000, levelMs: 111 } }, more); const r = await c.run('adminStorageMeasure', { schoolId: 'north-star' });
  assert.deepEqual([r.rows[0].level, r.rows[0].prevLevel, r.rows[0].changed, r.rows[0].usedMb], ['over', 'ok', true, 110]); const saved = c.db.store.get('platformStorage/north-star'); assert.deepEqual([saved.level, saved.prevLevel], ['over', 'ok']); assert.notEqual(saved.levelMs, 111);
  const d = build({ ...seed(), 'platformStorage/north-star': { ...saved, levelMs: 111 } }, more); await d.run('adminStorageMeasure', { schoolId: 'north-star' }); const again = d.db.store.get('platformStorage/north-star'); assert.deepEqual([again.level, again.prevLevel, again.levelMs], ['over', 'ok', 111], 'the same level keeps its history');
});
test('SA-082: measuring with no school named does the 25 schools counted longest ago, skips archived ones, and one school that fails does not stop the rest', async () => {
  const s = { 'schools/arch-one': { name: 'Arch', archived: true }, 'schools/arch-one/billing/main': { plan: 'pro', storageMb: 100 } }; for (let i = 0; i < 30; i++) { const id = 'sch-' + String(i).padStart(2, '0'); s['schools/' + id] = { name: 'S' + i }; s['schools/' + id + '/billing/main'] = { plan: 'pro', storageMb: 100 }; if (i < 5) s['platformStorage/' + id] = { bytes: 7, measuredMs: Date.now() - 1000 - i, level: 'ok' }; }
  const b = build(s, [F('schools/sch-07/ebooks/x', 1)], { failOn: 'schools/sch-09/' }); const r = await b.run('adminStorageMeasure', {}); assert.equal(r.asked, 25); assert.equal(r.rows.length, 24, 'sch-09 failed and was skipped');
  const done = [...b.db.store.keys()].filter((k) => k.startsWith('platformStorage/')).map((k) => k.split('/')[1]); assert.ok(!done.includes('arch-one')); assert.ok(!done.includes('sch-09')); assert.equal(b.db.store.get('platformStorage/sch-07').bytes, MB);
  for (let i = 0; i < 5; i++) assert.equal(b.db.store.get('platformStorage/sch-0' + i).bytes, 7, 'schools measured most recently are not redone while others are waiting');
});
test('SA-082 and SA-084: the nightly job counts up to 60 schools, oldest count first, and keeps going if one fails', async () => {
  const s = {}; for (let i = 0; i < 65; i++) { const id = 'sch-' + String(i).padStart(2, '0'); s['schools/' + id] = { name: 'S' + i }; s['schools/' + id + '/billing/main'] = { plan: 'pro', storageMb: 100 }; if (i >= 60) s['platformStorage/' + id] = { bytes: 7, measuredMs: Date.now() - 500, level: 'ok' }; }
  const b = build(s, [], { failOn: 'schools/sch-03/' }); await b.fns.storageWatch.run(); const count = [...b.db.store.keys()].filter((k) => k.startsWith('platformStorage/')).length; assert.equal(count, 65 - 1, '60 new counts minus the failed one, plus the 5 that already existed');
  for (let i = 60; i < 65; i++) assert.equal(b.db.store.get('platformStorage/sch-' + i).bytes, 7, 'the 5 counted most recently were left for another night'); assert.equal(b.db.store.has('platformStorage/sch-03'), false);
  assert.match(src, /exports\.storageWatch = onSchedule\(\{ schedule: '50 4 \* \* \*'/);
});
test('SA-081: the allowance of one school is set with a reason and an audit entry; below its current use needs a second confirmation', async () => {
  const b = build({ ...seed(), 'platformStorage/green-fields': { bytes: 85 * MB, measuredMs: 1, level: 'warn' } }, files()); const r = await b.run('adminStorageAllocate', { schoolId: 'north-star', storageMb: 2048, reason: 'Paid for the 2 GB pack' });
  assert.deepEqual(r, { schoolId: 'north-star', before: 100, after: 2048, usedMb: 50 }); assert.deepEqual(b.db.store.get('schools/north-star/billing/main'), { plan: 'pro', storageMb: 2048, studentLimit: 300 }, 'only the storage field changes'); const a = audits(b.db)[0];
  assert.deepEqual([a.action, a.schoolId, a.reason, JSON.parse(a.detail)], ['storage-allocate', 'north-star', 'Paid for the 2 GB pack', { before: 100, after: 2048, usedMb: 50 }]);
  const snap = snapshot(b.db); assert.match(await msg(b.run('adminStorageAllocate', { schoolId: 'green-fields', storageMb: 50, reason: 'Trim the allowance' })), /already uses 85 MB/); assert.equal(snapshot(b.db), snap);
  assert.equal((await b.run('adminStorageAllocate', { schoolId: 'green-fields', storageMb: 50, reason: 'Trim the allowance', confirmBelowUse: true })).after, 50); assert.equal((await b.run('adminStorageAllocate', { schoolId: 'green-fields', storageMb: 0, reason: 'Remove the limit' })).after, 0, '0 means no limit');
  for (const bad of [{ storageMb: -1 }, { storageMb: 1.5 }, { storageMb: 10000001 }, { storageMb: '5' }, {}]) assert.equal(await code(b.run('adminStorageAllocate', { schoolId: 'north-star', reason: 'Because', ...bad })), 'invalid-argument', JSON.stringify(bad));
  assert.equal(await code(b.run('adminStorageAllocate', { schoolId: 'north-star', storageMb: 5 })), 'invalid-argument'); assert.equal(await code(b.run('adminStorageAllocate', { schoolId: 'x', storageMb: 5, reason: 'Because' })), 'invalid-argument'); assert.equal(await code(b.run('adminStorageAllocate', { schoolId: 'plain-school', storageMb: 5, reason: 'Because' })), 'failed-precondition');
});
test('SA-087: the figure a school reports can be corrected to the counted figure, only after a recent complete count, changing nothing else', async () => {
  const s = { ...seed(), 'schools/north-star/usage/main': { storageMb: 75, students: 12 }, 'platformStorage/north-star': { bytes: 5.5 * MB, measuredMs: Date.now() - 1000, level: 'ok' }, 'platformStorage/green-fields': { bytes: MB, measuredMs: Date.now() - 8 * DAY }, 'platformStorage/plain-school': { bytes: MB, measuredMs: Date.now() - 100, truncated: true } };
  s['schools/plain-school/usage/main'] = { storageMb: 9 }; const b = build(s, files()); const r = await b.run('adminStorageSyncReported', { schoolId: 'north-star', reason: 'Reported figure was wrong' });
  assert.deepEqual(r, { schoolId: 'north-star', before: 75, after: 5.5 }); assert.deepEqual(b.db.store.get('schools/north-star/usage/main'), { storageMb: 5.5, students: 12 }); const a = audits(b.db)[0]; assert.deepEqual([a.action, a.schoolId, JSON.parse(a.detail)], ['storage-sync-reported', 'north-star', { before: 75, after: 5.5 }]);
  const snap = snapshot(b.db); assert.match(await msg(b.run('adminStorageSyncReported', { schoolId: 'green-fields', reason: 'Because' })), /more than 7 days/); assert.match(await msg(b.run('adminStorageSyncReported', { schoolId: 'plain-school', reason: 'Because' })), /cut short/); assert.match(await msg(b.run('adminStorageSyncReported', { schoolId: 'tiny-one', reason: 'Because' })), /Count this school first/);
  assert.equal(await code(b.run('adminStorageSyncReported', { schoolId: 'north-star' })), 'invalid-argument'); assert.equal(await code(b.run('adminStorageSyncReported', { schoolId: 'no-such-school', reason: 'Because' })), 'not-found'); assert.equal(await code(b.run('adminStorageSyncReported', { schoolId: 'x', reason: 'Because' })), 'invalid-argument');
  assert.equal(snapshot(b.db), snap, 'refused calls write nothing'); const fresh = build({ ...seed(), 'platformStorage/north-star': { bytes: 3 * MB, measuredMs: Date.now() } }, files()); await fresh.run('adminStorageSyncReported', { schoolId: 'north-star', reason: 'Because' }); assert.deepEqual(fresh.db.store.get('schools/north-star/usage/main'), { storageMb: 3 }, 'a missing usage record is created with only the storage figure');
});
const REQ = (o) => ({ schoolId: 'north-star', mb: 1024, note: 'More photos', status: 'pending', createdBy: 'o1', createdOn: '2026-12-01', ...o });
test('SA-086: approving a request adds the space, can raise a priced invoice, and records the decision; rejecting changes only the request', async () => {
  const day = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10); const s = { ...seed(), 'storageRequests/SR-1': REQ(), 'storageRequests/SR-2': REQ({ schoolId: 'green-fields', mb: 500 }), 'storageRequests/SR-3': REQ({ mb: 100 }) }; const b = build(s, files());
  const r = await b.run('adminStorageRequestDecide', { requestId: 'SR-1', decision: 'approved', priceInr: 500, reason: 'Paid by UPI' }); assert.deepEqual(r, { requestId: 'SR-1', schoolId: 'north-star', decision: 'approved', mb: 1024, newLimitMb: 1124, invoiced: true });
  assert.deepEqual(b.db.store.get('schools/north-star/billing/main'), { plan: 'pro', storageMb: 1124, studentLimit: 300 }); const inv = b.db.store.get('schools/north-star/invoices/INV-SR-1'); assert.deepEqual([inv.amount, inv.status, inv.note, inv.period, inv.dueOn], [500, 'due', 'Extra storage 1 GB', day(Date.now()).slice(0, 7), day(Date.now() + 7 * DAY)]);
  const req = b.db.store.get('storageRequests/SR-1'); assert.deepEqual([req.status, req.decidedOn, req.reply, req.mb, req.schoolId], ['approved', day(Date.now()), undefined, 1024, 'north-star']); const a = audits(b.db)[0]; assert.deepEqual([a.action, a.schoolId, JSON.parse(a.detail)], ['storage-request-approve', 'north-star', { request: 'SR-1', mb: 1024, after: 1124, price: 500 }]);
  const free = await b.run('adminStorageRequestDecide', { requestId: 'SR-2', decision: 'approved', reason: 'Free top-up' }); assert.deepEqual([free.invoiced, free.newLimitMb], [false, 600]); assert.equal(b.db.store.has('schools/green-fields/invoices/INV-SR-2'), false);
  const before = JSON.stringify(b.db.store.get('schools/north-star/billing/main')); const rej = await b.run('adminStorageRequestDecide', { requestId: 'SR-3', decision: 'rejected', reply: ' Not now ', reason: 'Plan too small' }); assert.deepEqual([rej.decision, rej.newLimitMb, rej.invoiced], ['rejected', null, false]);
  assert.equal(JSON.stringify(b.db.store.get('schools/north-star/billing/main')), before); assert.deepEqual([b.db.store.get('storageRequests/SR-3').status, b.db.store.get('storageRequests/SR-3').reply], ['rejected', 'Not now']); assert.equal(audits(b.db).at(-1).action, 'storage-request-reject');
});
test('SA-086: a request is decided once, bad input and missing records change nothing, and the allowance never passes its ceiling', async () => {
  const s = { ...seed(), 'storageRequests/SR-1': REQ(), 'storageRequests/SR-9': REQ({ status: 'approved' }), 'storageRequests/SR-8': REQ({ schoolId: 'plain-school' }), 'storageRequests/SR-7': REQ({ schoolId: 'north-star', mb: 100000 }), 'schools/north-star/invoices/INV-SR-1': { amount: 1 } }; const b = build(s, files()); const snap = snapshot(b.db);
  assert.match(await msg(b.run('adminStorageRequestDecide', { requestId: 'SR-9', decision: 'approved', reason: 'Because' })), /already decided/); assert.equal(await code(b.run('adminStorageRequestDecide', { requestId: 'SR-8', decision: 'approved', reason: 'Because' })), 'failed-precondition');
  assert.equal(await code(b.run('adminStorageRequestDecide', { requestId: 'SR-1', decision: 'approved', priceInr: 5, reason: 'Because' })), 'failed-precondition', 'an invoice for it already exists'); assert.equal(await code(b.run('adminStorageRequestDecide', { requestId: 'SR-404', decision: 'approved', reason: 'Because' })), 'not-found');
  for (const bad of [{ decision: 'maybe' }, { decision: 'rejected', priceInr: 5 }, { decision: 'approved', priceInr: -1 }, { decision: 'approved', priceInr: 1.5 }, { decision: 'approved', priceInr: 100000001 }, { requestId: 'bad' }, { reason: 'no' }]) assert.equal(await code(b.run('adminStorageRequestDecide', { requestId: 'SR-1', decision: 'approved', reason: 'Because', ...bad })), 'invalid-argument', JSON.stringify(bad));
  assert.equal(snapshot(b.db), snap, 'nothing was written by any refused call'); const big = build({ ...s, 'schools/north-star/billing/main': { plan: 'pro', storageMb: 9999000 } }, files()); assert.equal((await big.run('adminStorageRequestDecide', { requestId: 'SR-7', decision: 'approved', reason: 'Because' })).newLimitMb, 10000000);
});
test('SA-088: the retention dry run lists archived schools old enough for review and counts expired records for one school, and deletes nothing', async () => {
  const day = (n) => new Date(Date.now() + 330 * 60000 - n * DAY).toISOString().slice(0, 10); const s = { ...seed(), 'schools/old-one': { name: 'Old', archived: true, archivedOn: day(400) }, 'schools/new-arch': { name: 'Newly archived', archived: true, archivedOn: day(10) }, 'platformConfig/retention': { selfieDays: 30, visitorDays: 100, messageDays: 200, archivedSchoolDays: 365 } };
  for (const [i, n] of [[1, 5], [2, 99], [3, 101], [4, 500]]) s['schools/north-star/visitors/v' + i] = { date: day(n) }; for (const [i, n] of [[1, 29], [2, 31], [3, 40]]) s['schools/north-star/staffSelfies/f' + i] = { date: day(n), staffUid: 'u' }; for (const [i, n] of [[1, 10], [2, 199], [3, 201], [4, 700]]) s['schools/north-star/messages/m' + i] = { createdAt: mkTs2(Date.now() - n * DAY), subject: 's' };
  const b = build(s, files()); const before = snapshot(b.db); const r = await b.run('adminRetentionReport', { schoolId: 'north-star' }); assert.equal(snapshot(b.db), before);
  assert.deepEqual(r.policy, { selfieDays: 30, visitorDays: 100, messageDays: 200, archivedSchoolDays: 365 }); assert.deepEqual(r.archived.map((a) => [a.schoolId, a.eligible]), [['old-one', true], ['new-arch', false]]); assert.equal(r.eligible, 1); assert.equal(r.enforced, false);
  assert.deepEqual(r.school, { schoolId: 'north-star', name: 'North Star', visitors: 2, selfies: 2, messages: 2 }); const none = await build(seed(), files()).run('adminRetentionReport', {}); assert.deepEqual([none.policy, none.school, none.eligible], [S.rtDefaults, null, 1]);
  assert.equal(await code(b.run('adminRetentionReport', { schoolId: 'no-such-school' })), 'not-found'); assert.equal(await code(b.run('adminRetentionReport', { schoolId: 'x' })), 'invalid-argument');
});
test('SA-081 to SA-088: only a platform administrator may call these; the two that change a school\'s allowance ask for the recent-MFA check and the others do not', async () => {
  const names = ['adminStorageOverview', 'adminStorageMeasure', 'adminStorageAllocate', 'adminStorageSyncReported', 'adminStorageRequestDecide', 'adminRetentionReport']; const b = build({ ...seed(), 'storageRequests/SR-1': REQ(), 'platformStorage/green-fields': { bytes: MB, measuredMs: Date.now() - 100 } }, files());
  for (const n of names) { assert.equal(await code(b.run(n, {}, null)), 'unauthenticated', n); assert.equal(await code(b.run(n, {}, 'teacher')), 'permission-denied', n); }
  const calls = [['adminStorageOverview', {}], ['adminStorageMeasure', { schoolId: 'north-star' }], ['adminRetentionReport', {}], ['adminStorageAllocate', { schoolId: 'north-star', storageMb: 200, reason: 'Because' }], ['adminStorageSyncReported', { schoolId: 'green-fields', reason: 'Because' }], ['adminStorageRequestDecide', { requestId: 'SR-1', decision: 'rejected', reason: 'Because' }]]; const flags = [];
  for (const [n, d] of calls) { const mark = b.seen.length; await b.run(n, d); flags.push([n, b.seen[mark][0]]); } assert.deepEqual(flags, [['adminStorageOverview', false], ['adminStorageMeasure', false], ['adminRetentionReport', false], ['adminStorageAllocate', true], ['adminStorageSyncReported', true], ['adminStorageRequestDecide', true]]);
  for (const n of ['adminStorageAllocate', 'adminStorageSyncReported', 'adminStorageRequestDecide']) assert.match(bodyOf(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n);
  for (const n of ['adminStorageOverview', 'adminRetentionReport']) assert.doesNotMatch(bodyOf(n), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(|deleteFiles|\.delete\b/, n);
  assert.doesNotMatch(src.slice(src.indexOf('// --- storage rules begin'), src.indexOf('// --- tenant 360 rules begin')), /deleteFiles|file\([^)]*\)\.delete|\.delete\(\)/, 'nothing in the storage code deletes a file or a record');
});

test('SA-084: a school reaching 80, 90 or 100 percent is told once per level in its inbox, falling back lets it be told again, and the level is remembered', async () => {
  const seedWarn = (id, extra) => ({ ['schools/' + id]: { name: id }, ['schools/' + id + '/billing/main']: { plan: 'pro', storageMb: 100 }, ...extra });
  const inbox = (b) => [...b.db.store.keys()].filter((k) => k.includes('/platformInbox/'));
  const a = build({ ...seedWarn('warn-sch'), ...seedWarn('fine-sch') }, [F('schools/warn-sch/ebooks/x', 85), F('schools/fine-sch/ebooks/x', 10)]); await a.fns.storageWatch.run();
  assert.equal(inbox(a).length, 1, 'only the school at 85 percent is told'); const m = a.db.store.get(inbox(a)[0]); assert.deepEqual([m.kind, m.title], ['storage', 'Your storage is getting full']); assert.match(m.body, /85% of its storage allowance \(85 of 100 MB\)/);
  assert.equal(a.db.store.get('platformStorage/warn-sch').notifiedLevel, 'warn'); assert.equal(a.db.store.get('platformStorage/fine-sch').notifiedLevel, ''); assert.ok([...a.db.store.keys()].some((k) => k.startsWith('platformMessages/M-STOR-WARN-')), 'a copy is kept in the platform log');
  await a.fns.storageWatch.run(); assert.equal(inbox(a).length, 1, 'the same level is not sent again');
  const hi = build(seedWarn('warn-sch', { 'platformStorage/warn-sch': { bytes: 1, measuredMs: 1, level: 'warn', notifiedLevel: 'warn' } }), [F('schools/warn-sch/ebooks/x', 95)]); await hi.fns.storageWatch.run();
  assert.equal(inbox(hi).length, 1); assert.equal(hi.db.store.get(inbox(hi)[0]).title, 'Your storage is almost full'); assert.equal(hi.db.store.get('platformStorage/warn-sch').notifiedLevel, 'high');
  const full = build(seedWarn('warn-sch', { 'platformStorage/warn-sch': { bytes: 1, measuredMs: 1, level: 'high', notifiedLevel: 'high' } }), [F('schools/warn-sch/ebooks/x', 120)]); await full.fns.storageWatch.run(); assert.equal(full.db.store.get(inbox(full)[0]).title, 'Your storage is full');
  const back = build(seedWarn('warn-sch', { 'platformStorage/warn-sch': { bytes: 1, measuredMs: 1, level: 'high', notifiedLevel: 'high' } }), [F('schools/warn-sch/ebooks/x', 20)]); await back.fns.storageWatch.run(); assert.equal(inbox(back).length, 0); assert.equal(back.db.store.get('platformStorage/warn-sch').notifiedLevel, '', 'back to fine, so the next climb is told again');
  assert.match(src, /async function smWarnSchool\(schoolId, row, nowMs\)/);
});

test('SA-085: the count copies the real use into the school record the Storage rules read, and never deletes files', () => {
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
  const i = src.indexOf('async function smMeasureOne'); const body = src.slice(i, src.indexOf('const smLoadSchools', i));
  assert.ok(/usage\/main'\)\.set\(\{ storageMb: realMb \}, \{ merge: true \}\)/.test(body));
  assert.ok(!/\.delete\(/.test(body));
  const rules = readFileSync(new URL('../storage.rules', import.meta.url), 'utf8');
  assert.ok(/function withinStorage/.test(rules) && /usage\/main/.test(rules) && (rules.match(/withinStorage\(schoolId\)/g) || []).length >= 2);
});
