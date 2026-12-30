// Mark 4, batch B1 (SA-089 to SA-094, SA-103 to SA-108): backup health with alerts, retention check, read-only restore preview, drill log, and honest monitoring status.
// Pure rules on their own, then the REAL callables on a stand-in database and bucket. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, ''); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const B = new Function(pure('backup health rules') + '\nreturn { bkDay, bkDayNum, bkPolicy, bkLimitDays, bkSchool, bkSort, bkSummarise, bkRuns, bkFindings, bkRetention, bkDrillCheck, infStatus };')();
const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z'); const TODAY = B.bkDay(NOW); const ago = (n) => B.bkDay(NOW - n * DAY);

test('SA-106: the policy falls back to safe defaults for anything missing or out of range', () => {
  assert.deepEqual(B.bkPolicy(null), { keepDays: 30, weekly: false, alertAfterHours: 48 }); assert.deepEqual(B.bkPolicy({ keepDays: 6, alertAfterHours: 5, frequency: 'monthly' }), { keepDays: 30, weekly: false, alertAfterHours: 48 }); assert.deepEqual(B.bkPolicy({ keepDays: 7, alertAfterHours: 720, frequency: 'weekly' }), { keepDays: 7, weekly: true, alertAfterHours: 720 });
  assert.equal(B.bkPolicy({ keepDays: 3651 }).keepDays, 30); assert.equal(B.bkPolicy({ keepDays: 7.5 }).keepDays, 30); assert.equal(B.bkPolicy({ alertAfterHours: 721 }).alertAfterHours, 48);
  assert.equal(B.bkLimitDays({ alertAfterHours: 48, weekly: false }), 2); assert.equal(B.bkLimitDays({ alertAfterHours: 6, weekly: false }), 1); assert.equal(B.bkLimitDays({ alertAfterHours: 49, weekly: false }), 3); assert.equal(B.bkLimitDays({ alertAfterHours: 48, weekly: true }), 8);
});
test('SA-104 and SA-105: a school is ok, stale, failed or has no backup record; failed beats stale; the allowed age follows the policy', () => {
  const pol = B.bkPolicy(null); const good = (d, o) => ({ ok: true, date: d, docs: 10, bytes: 500, verified: true, ...o });
  assert.deepEqual([B.bkSchool(null, NOW, pol).state, B.bkSchool(good(TODAY), NOW, pol).state, B.bkSchool(good(ago(2)), NOW, pol).state, B.bkSchool(good(ago(3)), NOW, pol).state], ['none', 'ok', 'ok', 'stale']);
  const f = B.bkSchool({ ok: false, date: ago(5), error: 'x'.repeat(500) }, NOW, pol); assert.deepEqual([f.state, f.error.length, f.ageDays], ['failed', 200, 5]); assert.equal(B.bkSchool(good('junk'), NOW, pol).state, 'stale'); assert.equal(B.bkSchool(good(undefined), NOW, pol).state, 'stale');
  assert.equal(B.bkSchool(good(ago(8)), NOW, B.bkPolicy({ frequency: 'weekly' })).state, 'ok'); assert.equal(B.bkSchool(good(ago(9)), NOW, B.bkPolicy({ frequency: 'weekly' })).state, 'stale'); assert.equal(B.bkSchool(good(ago(5)), NOW, B.bkPolicy({ alertAfterHours: 120 })).state, 'ok');
  const ok = B.bkSchool(good(TODAY, { verified: false, docs: '12', bytes: 'x' }), NOW, pol); assert.deepEqual([ok.state, ok.verified, ok.docs, ok.bytes], ['ok', false, 12, 0]);
});
test('SA-104: totals count each state and the unverified ones, and the worst schools come first', () => {
  const R = (id, name, state, o) => ({ schoolId: id, name, state, verified: true, docs: 1, bytes: 10, ...o }); const rows = [R('a', 'Zed', 'ok'), R('b', 'Bee', 'stale'), R('c', 'Cee', 'failed'), R('d', 'Dee', 'none', { docs: 0, bytes: 0 }), R('e', 'Aye', 'ok', { verified: false })];
  assert.deepEqual(B.bkSummarise(rows), { schools: 5, ok: 2, failed: 1, stale: 1, none: 1, unverified: 1, bytes: 40, docs: 4 }); assert.deepEqual(B.bkSort(rows).map((r) => r.schoolId), ['c', 'd', 'b', 'e', 'a']);
});
test('SA-104: nightly runs are complete, partial, missing, skipped on non-Sundays of a weekly policy, or still pending early in the day', () => {
  const dates = [TODAY, ago(1), ago(2), ago(3)]; const docs = [null, { schools: 3, done: 3, failed: [] }, { schools: 3, done: 2, failed: ['x'] }, null];
  assert.deepEqual(B.bkRuns(dates, docs, B.bkPolicy(null), NOW).map((r) => r.state), ['missing', 'complete', 'partial', 'missing']); assert.equal(B.bkRuns([TODAY], [null], B.bkPolicy(null), Date.parse('2026-12-03T05:00:00Z'))[0].state, 'missing', '10:30 am India time');
  assert.equal(B.bkRuns([TODAY], [null], B.bkPolicy(null), Date.parse('2026-12-02T21:30:00Z'))[0].state, 'pending', '3 am India time: the job has not run yet'); assert.equal(B.bkRuns([TODAY], [null], B.bkPolicy({ frequency: 'weekly' }), NOW)[0].state, 'skipped', '3 Dec 2026 is a Thursday');
  assert.equal(B.bkRuns(['2026-11-29'], [null], B.bkPolicy({ frequency: 'weekly' }), NOW)[0].state, 'missing', 'a Sunday with no run is missing'); assert.equal(B.bkRuns([TODAY], [{ schools: 3, done: 1, failed: [] }], B.bkPolicy(null), NOW)[0].state, 'partial');
});
test('SA-105: alerts are raised for failures, a missing recent run and schools with no recent backup, once a day, in the security-alert shape', () => {
  const sum = { schools: 5, ok: 2, failed: 1, stale: 1, none: 1 }; const runs = [{ date: TODAY, state: 'complete' }, { date: ago(1), state: 'missing' }, { date: ago(2), state: 'complete' }, { date: ago(3), state: 'missing' }, { date: ago(4), state: 'missing' }];
  const f = B.bkFindings(sum, runs, NOW); assert.deepEqual(f.map((x) => [x.kind, x.severity, x.count]), [['backup-failed', 'high', 1], ['backup-missing', 'high', 1], ['backup-stale', 'medium', 2]]); assert.deepEqual(f[0], { key: 'backup-failed|backups|' + TODAY, kind: 'backup-failed', severity: 'high', subject: 'backups', label: 'Backups', count: 1, firstAtMs: NOW, lastAtMs: NOW, text: '1 school had a failed backup' });
  assert.match(f[1].text, new RegExp(ago(1))); assert.doesNotMatch(f[1].text, new RegExp(ago(4))); assert.match(f[2].text, /2 schools have no recent backup/); assert.deepEqual(B.bkFindings({ failed: 0, stale: 0, none: 0 }, [{ date: TODAY, state: 'pending' }, { date: ago(1), state: 'complete' }], NOW), []);
  assert.equal(B.bkFindings({ failed: 3, stale: 0, none: 0 }, [], NOW)[0].text, '3 schools had a failed backup');
});
test('SA-106: retention counts dated copies, safety copies and the copies older than the policy beyond the newest three', () => {
  const n = (d) => 'backups/s1/' + d + '.json'; const names = [n('2026-01-01'), n('2026-01-02'), n('2026-01-03'), n('2026-01-04'), n('2026-12-02'), 'backups/s1/pre-restore-2026-05-05-101010.json', 'backups/s1/notes.txt', 'backups/s1/', n('2026-13-99').replace('13-99', 'xx-yy')];
  assert.deepEqual(B.bkRetention(names, 30, NOW), { copies: 5, safetyCopies: 1, overdue: 2, newest: '2026-12-02', oldest: '2026-01-01', cutoff: ago(30) }); assert.equal(B.bkRetention(names, 365, NOW).overdue, 0); assert.deepEqual(B.bkRetention(null, 30, NOW).copies, 0); assert.equal(B.bkRetention([n('2026-01-01'), n('2026-01-02'), n('2026-01-03')], 7, NOW).overdue, 0, 'the newest three are never overdue');
});
test('SA-108: a drill needs a school, a real past or present backup date, a result, and optionally whole minutes and short notes', () => {
  const good = { schoolId: 'north-star', backupDate: ago(1), outcome: 'passed', minutes: 25, notes: ' All lists matched ' }; assert.deepEqual(B.bkDrillCheck(good, NOW), { ok: true, problems: [], value: { schoolId: 'north-star', backupDate: ago(1), outcome: 'passed', minutes: 25, notes: 'All lists matched' } });
  assert.equal(B.bkDrillCheck({ ...good, minutes: undefined }, NOW).value.minutes, null); assert.equal(B.bkDrillCheck({ ...good, backupDate: TODAY }, NOW).ok, true);
  for (const bad of [{ schoolId: '' }, { schoolId: 'a/b' }, { backupDate: 'yesterday' }, { backupDate: B.bkDay(NOW + DAY) }, { backupDate: '2026-02-30' }, { outcome: 'ok' }, { minutes: -1 }, { minutes: 1.5 }, { minutes: 100001 }, { minutes: '5' }, { notes: 5 }]) assert.equal(B.bkDrillCheck({ ...good, ...bad }, NOW).ok, false, JSON.stringify(bad)); assert.equal(B.bkDrillCheck(null, NOW).ok, false); assert.equal(B.bkDrillCheck({ ...good, notes: 'x'.repeat(500) }, NOW).value.notes.length, 300);
});
test('SA-089 to SA-093: each monitoring source is never run, in error (with its hint), stale, or fresh', () => {
  const at = (h) => ({ toMillis: () => NOW - h * 3600000 }); assert.deepEqual(B.infStatus(null, NOW, 36), { state: 'never-run', ageHours: null, error: '', hint: '', note: '' });
  const err = B.infStatus({ ok: false, at: at(2), error: 'Monitoring answered 403', hint: 'Give the role' }, NOW, 36); assert.deepEqual([err.state, err.error, err.hint, err.ageHours], ['error', 'Monitoring answered 403', 'Give the role', 2]);
  assert.equal(B.infStatus({ ok: true, at: at(36) }, NOW, 36).state, 'fresh'); assert.equal(B.infStatus({ ok: true, at: at(36.5) }, NOW, 36).state, 'stale'); assert.equal(B.infStatus({ ok: true }, NOW, 36).state, 'stale'); assert.equal(B.infStatus({ ok: true, at: at(1), note: 'No rows yet' }, NOW, 36).note, 'No rows yet');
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




const slice = src.slice(src.indexOf('const checkReason ='), src.indexOf('\n', src.indexOf('const checkReason =')) + 1) + src.slice(src.indexOf('const BACKUP_COLLECTIONS'), src.indexOf('// ---- Batch 68 ----')) + src.slice(src.indexOf('const securityNewId'), src.indexOf('async function scanAuditTrail')) + src.slice(src.indexOf('// --- backup health rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
const log = (o) => ({ ok: true, date: TODAY, docs: 5, bytes: 900, verified: true, ...o });
const seed = () => ({ 'schools/good': { name: 'Good School' }, 'schools/bad': { name: 'Bad School' }, 'schools/old': { name: 'Old School' }, 'schools/new': { name: 'Brand New' }, 'schools/gone': { name: 'Archived', archived: true },
  'schools/good/settings/autoBackup': log(), 'schools/bad/settings/autoBackup': { ok: false, date: TODAY, error: 'disk full' }, 'schools/old/settings/autoBackup': log({ date: ago(6) }), 'schools/gone/settings/autoBackup': { ok: false, date: ago(40) },
  ['platformJobs/backup-' + TODAY]: { schools: 4, done: 3, failed: ['bad'] }, ['platformJobs/backup-' + ago(1)]: { schools: 4, done: 4, failed: [] },
  'platformDrills/DR-1': { date: ago(20), what: 'Restore drill: good, backup x', result: 'Passed' }, 'platformDrills/DR-2': { date: ago(2), what: 'Restore drill: old', result: 'Failed', minutes: 40 } });

test('SA-104, SA-105 and SA-106: the health view lists every active school worst first, the runs, the newest drills and (for one school) its retention, and writes nothing', async () => {
  await withNow(NOW, async () => {
    const files = new Map([['backups/good/' + ago(1) + '.json', '{}'], ['backups/good/' + ago(2) + '.json', '{}'], ['backups/good/' + ago(3) + '.json', '{}'], ['backups/good/' + ago(100) + '.json', '{}'], ['backups/good/pre-restore-2026-05-05-101010.json', '{}'], ['backups/other/' + ago(1) + '.json', '{}']]);
    const b = build({ ...seed(), 'platformConfig/backupPolicy': { keepDays: 30, frequency: 'daily', alertAfterHours: 48 } }, files); const before = snapshot(b.db); const r = await b.run('adminBackupHealth', { schoolId: 'good' }); assert.equal(snapshot(b.db), before);
    assert.deepEqual(r.rows.map((x) => [x.schoolId, x.state]), [['bad', 'failed'], ['new', 'none'], ['old', 'stale'], ['good', 'ok']]); assert.deepEqual(r.summary, { schools: 4, ok: 1, failed: 1, stale: 1, none: 1, unverified: 0, bytes: 1800, docs: 10 }); assert.equal(r.rows[0].error, 'disk full');
    assert.deepEqual(r.runs.slice(0, 3).map((x) => [x.date, x.state]), [[TODAY, 'partial'], [ago(1), 'complete'], [ago(2), 'missing']]); assert.deepEqual(r.drills.map((d) => d.id), ['DR-2', 'DR-1']); assert.equal(r.drills[0].minutes, 40); assert.equal(r.drills[1].minutes, null);
    assert.deepEqual(r.retention, { schoolId: 'good', copies: 4, safetyCopies: 1, overdue: 1, newest: ago(1), oldest: ago(100), cutoff: ago(30), keepDays: 30 }); assert.equal((await b.run('adminBackupHealth', {})).retention, null); assert.equal(await code(b.run('adminBackupHealth', { schoolId: 'a/b' })), 'invalid-argument');
  });
});
test('SA-105: the morning watch raises one alert per kind per day and updates it on a second run instead of piling up copies', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); await b.fns.backupWatch.run(); const alerts = () => [...b.db.store.entries()].filter(([k]) => k.startsWith('platformSecurityAlerts/')).map(([, v]) => v);
    assert.deepEqual(alerts().map((a) => [a.kind, a.severity, a.status, a.count]).sort(), [['backup-failed', 'high', 'open', 1], ['backup-missing', 'high', 'open', 1], ['backup-stale', 'medium', 'open', 2]].sort()); assert.equal(alerts().find((a) => a.kind === 'backup-failed').key, 'backup-failed|backups|' + TODAY);
    b.db.store.set('schools/good/settings/autoBackup', { ok: false, date: TODAY, error: 'x' }); await b.fns.backupWatch.run(); assert.equal(alerts().length, 3, 'no copies'); assert.equal(alerts().find((a) => a.kind === 'backup-failed').count, 2);
    const clean = build({ 'schools/a': { name: 'A' }, 'schools/a/settings/autoBackup': log(), ['platformJobs/backup-' + TODAY]: { schools: 1, done: 1, failed: [] }, ['platformJobs/backup-' + ago(1)]: { schools: 1, done: 1, failed: [] }, ['platformJobs/backup-' + ago(2)]: { schools: 1, done: 1, failed: [] } }); await clean.fns.backupWatch.run(); assert.equal([...clean.db.store.keys()].filter((k) => k.startsWith('platformSecurityAlerts/')).length, 0, 'a healthy night raises nothing');
  });
});
const backupFile = (o) => JSON.stringify({ schoolId: 'good', date: '2026-12-01', docs: 4, collections: { students: [{ id: 's1', data: { name: 'A' } }, { id: 's2', data: { name: 'B' } }, { id: 's3', data: { name: 'Gone' } }], members: [{ id: 'm1', data: {} }] }, ...o });
test('SA-107: the Super Admin restore preview only counts differences, never changes anything, and refuses another school\'s file or a bad date', async () => {
  const files = new Map([['backups/good/2026-12-01.json', backupFile()], ['backups/bad/2026-12-01.json', backupFile()]]); const s = { ...seed(), 'schools/good/students/s1': { name: 'A' }, 'schools/good/students/s2': { name: 'B changed' }, 'schools/good/students/s9': { name: 'New' }, 'schools/good/members/m9': { x: 1 } };
  const b = build(s, files); const before = snapshot(b.db); const r = await b.run('adminRestorePreview', { schoolId: 'good', date: '2026-12-01' }); assert.deepEqual(r, { schoolId: 'good', date: '2026-12-01', docs: 4, lists: [{ name: 'students', inBackup: 3, now: 3, missing: 1, changed: 1, extra: 1 }] }); assert.equal(snapshot(b.db), before);
  assert.equal(await code(b.run('adminRestorePreview', { schoolId: 'bad', date: '2026-12-01' })), 'failed-precondition'); assert.equal(await code(b.run('adminRestorePreview', { schoolId: 'good', date: '2026-12-09' })), 'not-found'); assert.equal(await code(b.run('adminRestorePreview', { schoolId: 'good', date: 'x' })), 'invalid-argument'); assert.equal(await code(b.run('adminRestorePreview', { schoolId: '../x', date: '2026-12-01' })), 'invalid-argument');
});
test('SA-108: a drill is logged in exactly the shape the rules allow, only for a backup that exists, with a reason and an audit entry', async () => {
  await withNow(NOW, async () => {
    const files = new Map([['backups/good/' + ago(1) + '.json', backupFile({ date: ago(1) })]]); const b = build(seed(), files); const r = await b.run('adminDrillRecord', { schoolId: 'good', backupDate: ago(1), outcome: 'passed', minutes: 30, notes: 'Matched', reason: 'Quarterly drill' });
    const saved = b.db.store.get('platformDrills/' + r.id); assert.deepEqual(saved, { date: TODAY, what: 'Restore drill: good, backup ' + ago(1), result: 'Passed. The backup file was read back (4 records). Matched', minutes: 30 }); assert.match(r.id, /^DR-[A-Za-z0-9-]{1,27}$/);
    const rule = rulesText.match(/function validDrill\(item\) \{[\s\S]*?\n    \}/)[0]; const allowed = [...rule.match(/hasOnly\(\[([^\]]*)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]); assert.ok(Object.keys(saved).every((k) => allowed.includes(k)), 'no field the rules would refuse'); assert.ok(Object.keys(saved).includes('date') && saved.what.length <= 200 && saved.result.length <= 500);
    const a = audits(b.db)[0]; assert.deepEqual([a.action, a.schoolId, a.reason, JSON.parse(a.detail)], ['drill-record', 'good', 'Quarterly drill', { drill: r.id, backupDate: ago(1), outcome: 'passed' }]); const noMin = await b.run('adminDrillRecord', { schoolId: 'good', backupDate: ago(1), outcome: 'failed', reason: 'Second drill' }); assert.equal('minutes' in b.db.store.get('platformDrills/' + noMin.id), false); assert.match(noMin.result, /^Failed\./);
    const snap = snapshot(b.db); const base = { schoolId: 'good', backupDate: ago(1), outcome: 'passed', reason: 'Because' };
    assert.equal(await code(b.run('adminDrillRecord', { ...base, backupDate: ago(5) })), 'not-found', 'no such backup file'); assert.equal(await code(b.run('adminDrillRecord', { ...base, schoolId: 'no-school' })), 'not-found'); assert.equal(await code(b.run('adminDrillRecord', { ...base, reason: '' })), 'invalid-argument'); assert.equal(await code(b.run('adminDrillRecord', { ...base, outcome: 'maybe' })), 'invalid-argument'); assert.equal(await code(b.run('adminDrillRecord', { ...base, backupDate: B.bkDay(NOW + DAY) })), 'invalid-argument');
    assert.equal(snapshot(b.db), snap, 'refused calls write nothing');
  });
});
test('SA-089 to SA-094: the status view says where each figure comes from, shows days only when the source is working, and writes nothing', async () => {
  await withNow(NOW, async () => {
    const at = (h) => ({ __ts: 1, toMillis: () => NOW - h * 3600000 }); const days = Array.from({ length: 35 }, (_, i) => ({ date: ago(i), reads: 10 + i, writes: 2, deletes: 1, sentBytes: 5, storageBytes: 700 }));
    const fresh = build({ 'platformJobs/usage': { ok: true, at: at(3), days }, 'platformJobs/cost': { ok: true, at: at(3), months: [{ month: '2026-12', cost: 12.345, currency: 'INR' }] }, 'platformJobs/health': { ok: true, at: at(1), firestoreMs: 40, storageMs: 55, problems: ['One'], history: Array.from({ length: 40 }, (_, i) => ({ at: 'x' + i, ok: i % 2 === 0 })) } }); const before = snapshot(fresh.db); const r = await fresh.run('adminInfraStatus', {}); assert.equal(snapshot(fresh.db), before);
    assert.deepEqual([r.usage.state, r.cost.state, r.health.state], ['fresh', 'fresh', 'fresh']); assert.equal(r.days.length, 31); assert.deepEqual(r.months, [{ month: '2026-12', cost: 12.345, currency: 'INR' }]); assert.deepEqual([r.health.firestoreMs, r.health.storageMs, r.health.problems, r.health.history.length], [40, 55, ['One'], 28]);
    const broken = build({ 'platformJobs/usage': { ok: false, at: at(5), error: 'Monitoring answered 403', hint: 'Give the role', days }, 'platformJobs/cost': { ok: false, at: at(2), error: 'x', hint: 'Set up the export', months: [{ month: 'm', cost: 1 }] } }); const e = await broken.run('adminInfraStatus', {});
    assert.deepEqual([e.usage.state, e.usage.hint, e.cost.state, e.health.state], ['error', 'Give the role', 'error', 'never-run']); assert.deepEqual([e.days, e.months], [[], []], 'figures from a failed or missing source are never shown'); assert.match(e.costNote, /billing export/);
    assert.equal((await build({ 'platformJobs/usage': { ok: true, at: at(80), days } }).run('adminInfraStatus', {})).usage.state, 'stale');
  });
});
test('SA-089 to SA-108: only a platform administrator may call these; only the drill log asks for the recent-MFA check; the read-only ones cannot write or delete', async () => {
  const files = new Map([['backups/good/2026-12-01.json', backupFile()]]); const b = build(seed(), files); const names = ['adminBackupHealth', 'adminRestorePreview', 'adminDrillRecord', 'adminInfraStatus'];
  for (const n of names) { assert.equal(await code(b.run(n, {}, null)), 'unauthenticated', n); assert.equal(await code(b.run(n, {}, 'teacher')), 'permission-denied', n); }
  await b.run('adminBackupHealth', {}); await b.run('adminRestorePreview', { schoolId: 'good', date: '2026-12-01' }); await b.run('adminInfraStatus', {}); const mark = b.seen.length;
  await withNow(NOW, async () => { await b.run('adminDrillRecord', { schoolId: 'good', backupDate: '2026-12-01', outcome: 'passed', reason: 'Because' }); }); assert.deepEqual(b.seen.slice(mark - 3), [false, false, false, true]);
  assert.match(bodyOf('adminDrillRecord'), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/); for (const n of ['adminBackupHealth', 'adminRestorePreview', 'adminInfraStatus']) assert.doesNotMatch(bodyOf(n), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(|\.save\(/, n);
  assert.doesNotMatch(src.slice(src.indexOf('// --- backup health rules begin'), src.indexOf('// --- tenant 360 rules begin')), /deleteFiles|\.delete\(\)|file\([^)]*\)\.save/, 'the new code never deletes or writes a backup file');
});
