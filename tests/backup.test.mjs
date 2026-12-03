// Mark 4, batch B1 (SA-103 to SA-107): the EXISTING nightly backup, backup retention and owner restore code, run for real on a stand-in database and a stand-in bucket.
// Before this batch none of it had an automated test. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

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




const from = src.indexOf('const BACKUP_COLLECTIONS'); const to = src.indexOf('// ---- Batch 68 ----'); const slice = src.slice(from, to);
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
class Timestamp { constructor(ms) { this.ms = ms; } toDate() { return new Date(this.ms); } toMillis() { return this.ms; } static now() { return new Timestamp(Date.now()); } static fromDate(d) { return new Timestamp(d.getTime()); } }
const DAY = 86400000;
function bucketOf(files, opts = {}) {
  const file = (name) => ({ name, async save(body) { if (opts.failSave && name.startsWith(opts.failSave)) throw new Error('disk full'); files.set(name, String(body)); }, async download() { let b = files.get(name); if (opts.tamper && name.startsWith(opts.tamper)) { const j = JSON.parse(b); j.collections.students.shift(); b = JSON.stringify(j); } return [Buffer.from(b)]; }, async exists() { return [files.has(name)]; }, async delete() { files.delete(name); } });
  return { file, async getFiles({ prefix }) { return [[...files.keys()].filter((n) => n.startsWith(prefix)).map((n) => ({ name: n, metadata: { size: String(files.get(n).length) }, delete: async () => files.delete(n) }))]; } };
}
function build(seed, files, opts = {}) {
  const db = makeDb(seed); const exportsObj = {}; const logger = { info() {}, error() {}, warn() {} }; const bucket = bucketOf(files, opts);
  new Function('exports', 'onSchedule', 'onCall', 'onDocumentCreated', 'db', 'getStorage', 'getMessaging', 'Timestamp', 'logger', 'HttpsError', slice)(exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f }), (o, f) => ({ run: f }), db, () => ({ bucket: () => bucket }), () => ({}), Timestamp, logger, HttpsError);
  const call = (name, data, uid = 'owner1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data }); return { db, files, call, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const dayOf = (ms) => new Date(ms + 330 * 60000).toISOString().slice(0, 10);
const withNow = async (ms, fn) => { const real = Date.now; Date.now = () => ms; try { return await fn(); } finally { Date.now = real; } };
const SUN = Date.parse('2026-11-29T10:00:00Z'); const WED = Date.parse('2026-12-02T10:00:00Z');
const seed = () => ({ 'schools/s1': { name: 'One' }, 'schools/s2': { name: 'Two' },
  'schools/s1/students/st-1': { name: 'Asha', admittedOn: new Timestamp(1700000000000) }, 'schools/s1/students/st-2': { name: 'Ravi' }, 'schools/s2/students/st-9': { name: 'Mira' }, 'schools/s1/members/owner1': { role: 'owner', active: true }, 'schools/s1/members/t1': { role: 'teacher', active: true } });

test('SA-103: the nightly job saves each school to its own dated file, reads it back to check it, and records the run', async () => {
  await withNow(WED, async () => {
    const b = build(seed(), new Map()); await b.fns.nightlyBackup.run(); const day = dayOf(WED); const f1 = JSON.parse(b.files.get('backups/s1/' + day + '.json')); const f2 = JSON.parse(b.files.get('backups/s2/' + day + '.json'));
    assert.equal(f1.schoolId, 's1'); assert.deepEqual(f1.collections.students.map((x) => x.id).sort(), ['st-1', 'st-2']); assert.deepEqual(f2.collections.students.map((x) => x.id), ['st-9']); assert.deepEqual(f1.collections.students.find((x) => x.id === 'st-1').data.admittedOn, { __ts: new Date(1700000000000).toISOString() }, 'timestamps are saved as plain text');
    assert.equal(b.db.store.get('schools/s1/settings/autoBackup').ok, true); assert.equal(b.db.store.get('schools/s1/settings/autoBackup').verified, true); assert.equal(b.db.store.get('schools/s1/settings/autoBackup').date, day);
    const run = b.db.store.get('platformJobs/backup-' + day); assert.deepEqual([run.schools, run.done, run.failed], [2, 2, []]);
  });
});
test('SA-104 and SA-105: one school failing does not stop the others, and the failure is recorded for that school and in the run', async () => {
  await withNow(WED, async () => {
    const b = build(seed(), new Map(), { failSave: 'backups/s1/' }); await b.fns.nightlyBackup.run(); const day = dayOf(WED);
    assert.equal(b.files.has('backups/s2/' + day + '.json'), true); const log = b.db.store.get('schools/s1/settings/autoBackup'); assert.deepEqual([log.ok, log.date, log.error], [false, day, 'disk full']); assert.equal(b.db.store.get('schools/s2/settings/autoBackup').ok, true);
    const run = b.db.store.get('platformJobs/backup-' + day); assert.deepEqual([run.schools, run.done, run.failed], [2, 1, ['s1']]);
  });
});
test('SA-103: a saved copy that does not match the records is reported as a failure, never as a good backup', async () => {
  await withNow(WED, async () => {
    const b = build(seed(), new Map(), { tamper: 'backups/s1/' }); await b.fns.nightlyBackup.run(); const log = b.db.store.get('schools/s1/settings/autoBackup'); assert.equal(log.ok, false); assert.match(log.error, /does not match/); assert.deepEqual(b.db.store.get('platformJobs/backup-' + dayOf(WED)).failed, ['s1']);
  });
});
test('SA-103: with a weekly policy the job runs only on Sundays (India time) and does nothing on other days', async () => {
  const s = { ...seed(), 'platformConfig/backupPolicy': { frequency: 'weekly', keepDays: 30 } };
  await withNow(WED, async () => { const b = build(s, new Map()); await b.fns.nightlyBackup.run(); assert.equal(b.files.size, 0); assert.equal(b.db.store.has('platformJobs/backup-' + dayOf(WED)), false); });
  await withNow(SUN, async () => { const b = build(s, new Map()); await b.fns.nightlyBackup.run(); assert.equal(b.files.size, 2); });
});
test('SA-106: retention removes dated copies older than the policy but always keeps the newest three (a safety copy takes one of the places), and never removes a pre-restore safety copy', async () => {
  const old = new Map(); const put = (n) => old.set(n, '{"schoolId":"s1","collections":{}}'); for (const d of ['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-11-30']) put('backups/s1/' + d + '.json'); put('backups/s1/pre-restore-2026-01-01-000000.json');
  await withNow(WED, async () => {
    const b = build({ ...seed(), 'platformConfig/backupPolicy': { keepDays: 30, frequency: 'daily' } }, old); await b.fns.nightlyBackup.run(); const kept = [...b.files.keys()].filter((n) => n.startsWith('backups/s1/')).sort();
    // Known quirk, recorded here on purpose: a pre-restore safety copy sorts first and takes one of the "newest three" places, so only two dated copies are protected by that rule.
    assert.deepEqual(kept, ['backups/s1/2026-11-30.json', 'backups/s1/2026-12-02.json', 'backups/s1/pre-restore-2026-01-01-000000.json'], 'older dated copies go; the safety copy is never removed');
    const plain = build(seed(), new Map(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-11-30'].map((d) => ['backups/s1/' + d + '.json', '{}'])), {}); await plain.fns.nightlyBackup.run(); assert.deepEqual([...plain.files.keys()].filter((n) => n.startsWith('backups/s1/')).sort(), ['backups/s1/2026-11-30.json', 'backups/s1/2026-12-02.json', 'backups/s1/2026-01-04.json'].sort(), 'without a safety copy the newest three dated copies stay');
  });
  await withNow(WED, async () => { const recent = new Map([['backups/s1/2026-12-01.json', '{}'], ['backups/s1/2026-11-30.json', '{}']]); const b = build({ ...seed(), 'platformConfig/backupPolicy': { keepDays: 7 } }, recent); await b.fns.nightlyBackup.run(); assert.equal([...b.files.keys()].filter((n) => n.startsWith('backups/s1/')).length, 3, 'nothing inside the keep window is removed'); });
});
const owner = () => ({ ...seed() });
const backupOf = (over) => JSON.stringify({ schoolId: 's1', date: '2026-12-01', docs: 4, collections: { students: [{ id: 'st-1', data: { name: 'Asha' } }, { id: 'st-2', data: { name: 'Ravi' } }, { id: 'st-3', data: { name: 'Gone' } }], members: [{ id: 'owner1', data: { role: 'teacher', active: false } }], settings: [{ id: 'x', data: { v: 1 } }] }, ...over });
const live = () => ({ ...seed(), 'schools/s1/students/st-1': { name: 'Asha CHANGED' }, 'schools/s1/students/st-7': { name: 'New after backup' } });
test('SA-107: restore tools are for the school owner only; read-only schools and other schools\' backups are refused', async () => {
  const files = new Map([['backups/s1/2026-12-01.json', backupOf()], ['backups/s2/2026-12-01.json', backupOf()]]);
  const b = build({ ...live(), 'schools/s1/billing/main': { status: 'active' } }, files);
  for (const fn of ['previewRestore', 'restoreBackup']) {
    assert.equal(await code(b.call(fn, { schoolId: 's1', date: '2026-12-01', lists: ['students'] }, null)), 'unauthenticated', fn); assert.equal(await code(b.call(fn, { schoolId: 's1', date: '2026-12-01', lists: ['students'] }, 't1')), 'permission-denied', fn); assert.equal(await code(b.call(fn, { schoolId: 's1', date: '2026-12-01', lists: ['students'] }, 'stranger')), 'permission-denied', fn);
    assert.equal(await code(b.call(fn, { schoolId: '../x', date: '2026-12-01', lists: ['students'] })), 'invalid-argument', fn); assert.equal(await code(b.call(fn, { schoolId: 's1', date: 'yesterday', lists: ['students'] })), 'invalid-argument', fn); assert.equal(await code(b.call(fn, { schoolId: 's1', date: '2026-12-09', lists: ['students'] })), 'not-found', fn);
    assert.equal(await code(b.call(fn, { schoolId: 's2', date: '2026-12-01', lists: ['students'] })), 'permission-denied', fn);
  }
  const wrong = build(live(), new Map([['backups/s1/2026-12-01.json', backupOf({ schoolId: 's2' })]])); assert.equal(await code(wrong.call('previewRestore', { schoolId: 's1', date: '2026-12-01' })), 'failed-precondition');
  const ro = build({ ...live(), 'schools/s1/billing/main': { status: 'suspended' } }, files); assert.equal(await code(ro.call('restoreBackup', { schoolId: 's1', date: '2026-12-01', lists: ['students'] })), 'failed-precondition');
});
test('SA-107: the preview only counts what is missing, changed or new, and changes nothing; protected lists are never offered', async () => {
  const b = build(live(), new Map([['backups/s1/2026-12-01.json', backupOf()]])); const before = JSON.stringify([...b.db.store.entries()]); const r = await b.call('previewRestore', { schoolId: 's1', date: '2026-12-01' });
  assert.deepEqual(r.lists, [{ name: 'students', inBackup: 3, now: 3, missing: 1, changed: 1, extra: 1 }]); assert.equal(JSON.stringify([...b.db.store.entries()]), before); assert.equal(r.lists.some((l) => ['members', 'settings', 'auditLog', 'familyAccess'].includes(l.name)), false);
});
test('SA-107: restoring in "missing" mode only adds records that are gone; it never overwrites, never removes newer records, never touches who can sign in, and saves a safety copy first', async () => {
  await withNow(WED, async () => {
    const files = new Map([['backups/s1/2026-12-01.json', backupOf()]]); const b = build(live(), files); const r = await b.call('restoreBackup', { schoolId: 's1', date: '2026-12-01', lists: ['students', 'members', 'settings'] });
    assert.equal(r.restored, 1); assert.deepEqual(r.lists, { students: 1 }); assert.deepEqual(b.db.store.get('schools/s1/students/st-3'), { name: 'Gone' }); assert.equal(b.db.store.get('schools/s1/students/st-1').name, 'Asha CHANGED'); assert.equal(b.db.store.get('schools/s1/students/st-7').name, 'New after backup');
    assert.deepEqual(b.db.store.get('schools/s1/members/owner1'), { role: 'owner', active: true }, 'sign-in records are never restored'); assert.equal(b.db.store.has('schools/s1/settings/x'), false);
    assert.match(r.safetyCopy, /^pre-restore-\d{4}-\d{2}-\d{2}-\d{6}$/); const safe = JSON.parse(files.get('backups/s1/' + r.safetyCopy + '.json')); assert.deepEqual(safe.collections.students.map((x) => x.id).sort(), ['st-1', 'st-2', 'st-7'], 'the safety copy is the state before the restore');
    const log = [...b.db.store.entries()].find(([k]) => k.startsWith('schools/s1/auditLog/L-RESTORE-'))[1]; assert.deepEqual([log.actor, log.action, log.docId], ['owner1', 'restore', '2026-12-01']);
  });
});
test('SA-107: "overwrite" mode also puts back changed records but still never removes newer ones; nothing chosen is refused', async () => {
  await withNow(WED, async () => {
    const b = build(live(), new Map([['backups/s1/2026-12-01.json', backupOf()]])); const r = await b.call('restoreBackup', { schoolId: 's1', date: '2026-12-01', lists: ['students'], mode: 'overwrite' });
    assert.equal(r.restored, 2); assert.equal(b.db.store.get('schools/s1/students/st-1').name, 'Asha'); assert.equal(b.db.store.get('schools/s1/students/st-7').name, 'New after backup');
    assert.equal(await code(b.call('restoreBackup', { schoolId: 's1', date: '2026-12-01', lists: [] })), 'invalid-argument'); assert.equal(await code(b.call('restoreBackup', { schoolId: 's1', date: '2026-12-01', lists: ['members'] })), 'invalid-argument', 'protected lists cannot be chosen');
  });
});
