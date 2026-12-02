// Mark 2, batch B5 (SA-171 to SA-185): tuition and coaching account insight rules (pure) and the REAL callable code run against an in-memory stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const I = new Function(pure('insight rules') + '\nreturn { batchSeatRows, funnelStage, retentionBand, accountInsight, insightRollup, attendanceRate, insLevel };')();
const NOW = Date.parse('2026-12-02T05:00:00Z'); const DAY = 86400000;
const zero = { students: 0, batches: 0, teachers: 0, attendance30: 0, lastAttendance: '', paymentsPosted30: 0, paymentsPending30: 0, collected30Paise: 0, exams30: 0, examsMarked30: 0 };

test('SA-184: batch seats are counted against capacity, ranked fullest first, and a batch with no capacity has no limit', () => {
  const r = I.batchSeatRows([{ id: 'a', name: 'A', capacity: 10 }, { id: 'b', name: 'B', capacity: 10 }, { id: 'c', name: 'C', capacity: 0 }, { id: 'd', name: 'D', capacity: 4 }], { a: 9, b: 4, c: 30, d: 5 });
  assert.deepEqual(r.map((x) => [x.id, x.students, x.pct, x.level]), [['d', 5, 125, 'full'], ['a', 9, 90, 'near'], ['b', 4, 40, 'ok'], ['c', 30, null, 'none']]);
  assert.equal(I.insLevel(85), 'near'); assert.equal(I.insLevel(84), 'ok'); assert.equal(I.insLevel(100), 'full'); assert.deepEqual(I.batchSeatRows(null, null), []);
});
test('SA-177: the onboarding stage needs each step before the next', () => {
  assert.equal(I.funnelStage({ batches: 0, students: 5, attendance: 5, payments: 5 }), 0, 'students without a batch do not skip ahead');
  assert.equal(I.funnelStage({ batches: 1, students: 0, attendance: 9, payments: 9 }), 1); assert.equal(I.funnelStage({ batches: 1, students: 1, attendance: 0, payments: 3 }), 2);
  assert.equal(I.funnelStage({ batches: 1, students: 1, attendance: 2, payments: 0 }), 3); assert.equal(I.funnelStage({ batches: 1, students: 1, attendance: 2, payments: 1 }), 4);
});
test('SA-179: retention bands count whole days since the last sign-in', () => {
  const b = (d) => I.retentionBand(NOW - d * DAY, NOW); assert.deepEqual([b(0), b(29), b(30), b(59), b(60), b(89), b(90), b(400)], ['active', 'active', 'quiet30', 'quiet30', 'quiet60', 'quiet60', 'quiet90', 'quiet90']);
  assert.equal(I.retentionBand(0, NOW), 'never');
});
test('SA-172, 174, 175, 176, 183, 185: one account row reports capacity, attendance, fees, receipts, teachers and exams', () => {
  const row = { tenantId: 't1', type: 'coaching', name: 'Star Coaching', status: 'active', usage: { activeStudents: 45 }, limits: { activeStudents: 50, batches: 5, extraTeachers: 3 }, lastSeenMs: NOW - 2 * DAY, conversion: 'interested' };
  const a = I.accountInsight({ row, nowMs: NOW, c: { ...zero, students: 45, batches: 2, teachers: 2, attendance30: 120, lastAttendance: '2026-12-01', paymentsPosted30: 10, paymentsPending30: 2, collected30Paise: 500000, exams30: 3, examsMarked30: 2 } });
  assert.deepEqual([a.studentsPct, a.studentsLevel, a.stage, a.retention, a.usesAttendance, a.usesFees, a.usesExams, a.collected30Paise, a.paymentsPending30, a.teachers, a.teacherLimit], [90, 'near', 4, 'active', true, true, true, 500000, 2, 2, 3]);
  const idle = I.accountInsight({ row: { ...row, usage: {}, limits: {}, lastSeenMs: 0 }, nowMs: NOW, c: zero }); assert.deepEqual([idle.studentsPct, idle.studentsLevel, idle.stage, idle.retention, idle.usesFees], [null, 'none', 0, 'never', false]);
});
test('SA-173 and SA-171: attendance rate counts present and late; rollups count live accounts only', () => {
  assert.deepEqual(I.attendanceRate([{ status: 'present' }, { status: 'late' }, { status: 'absent' }, { status: 'present' }]), { marks: 4, pct: 75 }); assert.deepEqual(I.attendanceRate([]), { marks: 0, pct: null });
  const mk = (o) => I.accountInsight({ row: { tenantId: 'x', type: 'tuition', name: 'n', status: 'active', usage: {}, limits: { activeStudents: 10 }, lastSeenMs: NOW - DAY, conversion: 'none', ...(o.row || {}) }, nowMs: NOW, c: { ...zero, ...(o.c || {}) } });
  const items = [mk({ c: { students: 9, batches: 1, attendance30: 5, paymentsPosted30: 1 }, row: { usage: { activeStudents: 9 }, conversion: 'converted' } }), mk({ c: { batches: 1 } }), mk({ row: { status: 'suspended' }, c: { students: 50 } }), mk({ row: { lastSeenMs: NOW - 100 * DAY } })];
  const r = I.insightRollup(items);
  assert.deepEqual([r.accounts, r.live, r.suspended, r.students], [4, 3, 1, 9]); assert.equal(r.attendancePct, 33); assert.equal(r.feesPct, 33); assert.equal(r.examsPct, 0); assert.equal(r.nearStudentLimit, 1);
  assert.deepEqual(r.funnel.map((f) => f.accounts), [3, 2, 1, 1, 1]); assert.deepEqual(r.retention, { active: 2, quiet30: 0, quiet60: 0, quiet90: 1, never: 0 }); assert.equal(r.converted, 1);
  assert.equal(I.insightRollup([]).attendancePct, null);
});

// ---------- the real callable code on a stand-in database ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    where: (f, op, v) => query(path, [...filters, [f, v, op]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    count() { return { get: async () => { const r = await this.get(); return { data: () => ({ count: r.size }) }; } }; },
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
      if (ord) keys.sort((a, b) => { const x = store.get(a)[ord[0]]; const y = store.get(b)[ord[0]]; const xv = x && x.ms !== undefined ? x.ms : x; const yv = y && y.ms !== undefined ? y.ms : y; return (xv < yv ? -1 : xv > yv ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
      const docs = keys.slice(0, lim).map(live); return { docs, size: docs.length, empty: docs.length === 0 };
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

const slice = src.slice(src.indexOf('const adminTenant = async'), src.indexOf('// --- directory rules begin')) + src.slice(src.indexOf('// --- revenue rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^[A-Za-z0-9_-]{2,40}$/, HttpsError, newEventId, accessAudit, Timestamp, logger);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const mkTs = (ms) => ({ ms, toMillis: () => ms });
const d = (n) => new Date(Date.now() + 330 * 60000 - n * DAY).toISOString().slice(0, 10);
const seed = () => ({
  'institutions/ins-aaaaaaaaaaaaaaaaaaaa': { type: 'tuition', name: 'Rahim Tuition', status: 'active', ownerEmail: 'r@x.in', planId: 'tuition_free', usage: { activeStudents: 9, batches: 2 }, limits: { activeStudents: 10, batches: 5, extraTeachers: 0 }, lastSeenAt: mkTs(Date.now() - 2 * DAY), createdAt: mkTs(Date.now() - 90 * DAY), profile: { classFees: { 'Class 8': 500, 'Class 9': 600 } } },
  'institutions/ins-aaaaaaaaaaaaaaaaaaaa/batches/BT-1': { status: 'active', name: 'Maths 8', className: 'Class 8', subject: 'Maths, Science', capacity: 10 }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/batches/BT-2': { status: 'active', name: 'English 9', className: 'Class 9', subject: 'English', capacity: 4 }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/batches/BT-3': { status: 'archived', name: 'Old', capacity: 5 },
  'institutions/ins-aaaaaaaaaaaaaaaaaaaa/students/ST-1': { status: 'active', batchId: 'BT-1' }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/students/ST-2': { status: 'active', batchId: 'BT-1' }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/students/ST-3': { status: 'active', batchId: 'BT-2' }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/students/ST-4': { status: 'archived', batchId: 'BT-2' },
  'institutions/ins-aaaaaaaaaaaaaaaaaaaa/attendance/a1': { date: d(1), batchId: 'BT-1', status: 'present' }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/attendance/a2': { date: d(1), batchId: 'BT-1', status: 'absent' }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/attendance/a3': { date: d(2), batchId: 'BT-2', status: 'late' }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/attendance/a4': { date: d(60), batchId: 'BT-2', status: 'present' },
  'institutions/ins-aaaaaaaaaaaaaaaaaaaa/payments/p1': { status: 'posted', paidOn: d(3), amountPaise: 50000 }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/payments/p2': { status: 'pending', paidOn: d(1), amountPaise: 20000 }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/payments/p3': { status: 'posted', paidOn: d(70), amountPaise: 99999 },
  'institutions/ins-aaaaaaaaaaaaaaaaaaaa/exams/e1': { date: d(5), batchId: 'BT-1', marksEntered: true }, 'institutions/ins-aaaaaaaaaaaaaaaaaaaa/exams/e2': { date: d(4), batchId: 'BT-1', marksEntered: false },
  'institutions/ins-bbbbbbbbbbbbbbbbbbbb': { type: 'coaching', name: 'Star Coaching', status: 'active', planId: 'coaching_free', usage: {}, limits: { activeStudents: 50 }, lastSeenAt: mkTs(Date.now() - 45 * DAY) }, 'institutions/ins-bbbbbbbbbbbbbbbbbbbb/teachers/T-1': { status: 'active' }, 'institutions/ins-bbbbbbbbbbbbbbbbbbbb/teachers/T-2': { status: 'inactive' },
  'institutions/ins-cccccccccccccccccccc': { type: 'coaching', name: 'Idle Coaching', status: 'suspended', usage: {}, limits: {} } });

test('every B5 function needs a platform administrator and none of them asks for the MFA check, because they only read', async () => {
  const { run, seen } = build(seed());
  const calls = [['adminInstitutionInsights', { type: 'tuition' }], ['adminInstitutionBatchReport', { tenantId: 'ins-aaaaaaaaaaaaaaaaaaaa' }]];
  for (const [n, x] of calls) { assert.equal(await code(run(n, x, null)), 'unauthenticated', n); assert.equal(await code(run(n, x, 'stranger')), 'permission-denied', n); }
  seen.length = 0; for (const [n, x] of calls) await code(run(n, x)); assert.deepEqual(seen.map(Boolean), [false, false]);
  assert.equal(await code(run('adminInstitutionInsights', { type: 'school' })), 'invalid-argument');
});
test('SA-172 to SA-177: the tuition insight reads the account\'s own records for the last 30 days', async () => {
  const { run } = build(seed()); const r = await run('adminInstitutionInsights', { type: 'tuition' }); assert.equal(r.items.length, 1); const a = r.items[0];
  assert.deepEqual([a.students, a.batches, a.attendance30, a.lastAttendance, a.paymentsPosted30, a.paymentsPending30, a.collected30Paise, a.exams30, a.examsMarked30], [3, 2, 3, d(1), 1, 1, 50000, 2, 1], 'old attendance, old payments, archived batches and students are left out');
  assert.deepEqual([a.stage, a.retention, a.studentsPct, a.studentsLevel], [4, 'active', 90, 'near']);
  assert.equal(r.rollup.feesPct, 100); assert.equal(r.rollup.pendingReceipts, 1); assert.equal(r.rollup.funnel[4].accounts, 1); assert.equal(r.from, d(30));
});
test('SA-179 to SA-185: coaching accounts are separate from tuition, teachers are counted, and a suspended account is not counted as live', async () => {
  const { run } = build(seed()); const r = await run('adminInstitutionInsights', { type: 'coaching' });
  assert.deepEqual(r.items.map((x) => x.tenantId), ['ins-cccccccccccccccccccc', 'ins-bbbbbbbbbbbbbbbbbbbb']);
  const c1 = r.items.find((x) => x.tenantId === 'ins-bbbbbbbbbbbbbbbbbbbb'); assert.equal(c1.teachers, 1); assert.equal(c1.retention, 'quiet30'); assert.equal(c1.stage, 0);
  assert.deepEqual([r.rollup.accounts, r.rollup.live, r.rollup.suspended], [2, 1, 1]); assert.equal(r.rollup.retention.quiet30, 1); assert.equal(r.items.some((x) => x.tenantId === 'ins-aaaaaaaaaaaaaaaaaaaa'), false);
});
test('SA-171, SA-173, SA-184: the batch report shows seats, attendance rate, exams and subjects for one account only', async () => {
  const { run } = build(seed()); const r = await run('adminInstitutionBatchReport', { tenantId: 'ins-aaaaaaaaaaaaaaaaaaaa' });
  assert.deepEqual(r.batches.map((b) => [b.id, b.students, b.capacity, b.pct, b.level]), [['BT-2', 1, 4, 25, 'ok'], ['BT-1', 2, 10, 20, 'ok']]);
  const b1 = r.batches.find((b) => b.id === 'BT-1'); assert.deepEqual(b1.attendance, { marks: 2, pct: 50 }); assert.deepEqual(b1.exams, { held: 2, marked: 1 }); assert.deepEqual(r.batches.find((b) => b.id === 'BT-2').attendance, { marks: 1, pct: 100 });
  assert.deepEqual(r.subjects.map((s) => [s.subject, s.batches, s.students]), [['Maths', 1, 2], ['Science', 1, 2], ['English', 1, 1]]);
  assert.equal(r.classes, 2); assert.equal(r.name, 'Rahim Tuition'); assert.equal(await code(run('adminInstitutionBatchReport', { tenantId: 'ins-00000000000000000000' })), 'not-found'); assert.equal(await code(run('adminInstitutionBatchReport', { tenantId: '!!' })), 'invalid-argument');
});
