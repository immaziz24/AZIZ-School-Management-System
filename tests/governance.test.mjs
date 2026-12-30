// Mark 4, batch B2 (SA-113, SA-114, SA-266, SA-268 to SA-270): legal holds, the retention policy, two-person export approval, the staff access review and support deadlines.
// Pure rules on their own, then the REAL callables on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, ''); const rulesText = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const G = new Function(pure('governance rules') + '\nreturn { gvDay, gvDayNum, gvRetentionCheck, gvExportCheck, gvExportState, gvCanDecide, gvReviewRows, gvSla, gvSlaSummary, gvSlaFindings, GV_AREAS };')();
const DAY = 86400000; const NOW = Date.parse('2026-12-03T06:00:00Z'); const TODAY = G.gvDay(NOW); const ago = (n) => G.gvDay(NOW - n * DAY);

test('SA-266: the retention check accepts exactly the four numbers and ranges the rules accept, and rejects anything else', () => {
  const ok = { selfieDays: 30, visitorDays: 90, messageDays: 365, archivedSchoolDays: 30 }; assert.deepEqual(G.gvRetentionCheck({ ...ok, extra: 5 }), { ok: true, problems: [], value: ok });
  for (const bad of [{ selfieDays: 0 }, { selfieDays: 3651 }, { visitorDays: 1.5 }, { messageDays: '30' }, { archivedSchoolDays: 29 }, { archivedSchoolDays: undefined }]) assert.equal(G.gvRetentionCheck({ ...ok, ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(G.gvRetentionCheck({ ...ok, selfieDays: 1, visitorDays: 3650 }).ok, true); assert.equal(G.gvRetentionCheck(null).problems.length, 4);
  const rule = rulesText.match(/function validRetention\([\s\S]*?\n    \}/)[0]; assert.match(rule, /archivedSchoolDays[^\n]*30/); assert.match(rule, /3650/);
});
test('SA-268: an export needs at least one known data area and a purpose of 10 to 300 characters; areas are de-duplicated and kept in list order', () => {
  assert.deepEqual(G.gvExportCheck({ areas: ['finance', 'students', 'finance'], purpose: '  Parent asked for a copy of records  ' }), { ok: true, problems: [], value: { areas: ['students', 'finance'], purpose: 'Parent asked for a copy of records' } });
  for (const bad of [{ areas: [] }, { areas: ['everything'] }, { areas: 'students' }, { purpose: 'short' }, { purpose: 'x'.repeat(301) }, { purpose: 5 }]) assert.equal(G.gvExportCheck({ areas: ['students'], purpose: 'A long enough purpose', ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(G.gvExportCheck({ areas: G.GV_AREAS, purpose: 'Everything for an audit' }).ok, true); const dup = G.gvExportCheck({ areas: Array(12).fill('students'), purpose: 'Repeated area selected' }); assert.deepEqual([dup.ok, dup.value.areas], [true, ['students']]);
});
test('SA-268: an approved export expires after its end time; pending, rejected and closed stay as they are', () => {
  assert.equal(G.gvExportState({ status: 'approved', expiresMs: NOW + 1 }, NOW), 'approved'); assert.equal(G.gvExportState({ status: 'approved', expiresMs: NOW }, NOW), 'approved'); assert.equal(G.gvExportState({ status: 'approved', expiresMs: NOW - 1 }, NOW), 'expired');
  assert.deepEqual(['pending', 'rejected', 'closed'].map((s) => G.gvExportState({ status: s, expiresMs: 1 }, NOW)), ['pending', 'rejected', 'closed']); assert.equal(G.gvExportState({ status: 'weird' }, NOW), 'unknown'); assert.equal(G.gvExportState(null, NOW), 'unknown');
});
test('SA-268: the person who asked cannot decide, unless they are the only administrator (then it is allowed and marked as a self-approval)', () => {
  const x = { status: 'pending', requestedBy: 'a' }; assert.deepEqual(G.gvCanDecide(x, 'b', 3), { ok: true, self: false, error: '' }); assert.equal(G.gvCanDecide(x, 'a', 2).ok, false); assert.match(G.gvCanDecide(x, 'a', 2).error, /second administrator/);
  assert.deepEqual(G.gvCanDecide(x, 'a', 1), { ok: true, self: true, error: '' }); assert.equal(G.gvCanDecide({ ...x, status: 'approved' }, 'b', 3).ok, false); assert.equal(G.gvCanDecide(null, 'b', 3).ok, false);
});
test('SA-270: the access review flags active people with no action in 60 days or none at all, notes revoked ones, and lists the most worrying first', () => {
  const P = (uid, o) => ({ kind: 'staff', uid, email: uid + '@x.com', role: 'support', status: 'active', joinedMs: 1, ...o }); const last = { busy: NOW - 2 * DAY, edge: NOW - 60 * DAY, quiet: NOW - 61 * DAY, gone: NOW - 1 * DAY };
  const rows = G.gvReviewRows([P('busy'), P('edge'), P('quiet'), P('never'), P('gone', { status: 'revoked' }), P('zed', {})], last, NOW); const by = Object.fromEntries(rows.map((r) => [r.uid, r]));
  assert.deepEqual(by.busy.flags, []); assert.deepEqual(by.edge.flags, [], '60 days exactly is not yet quiet'); assert.deepEqual(by.quiet.flags, ['quiet-over-60-days']); assert.equal(by.quiet.quietDays, 61); assert.deepEqual(by.never.flags, ['no-recent-activity']); assert.equal(by.never.quietDays, null); assert.deepEqual(by.gone.flags, ['revoked']);
  assert.deepEqual(rows.slice(0, 3).map((r) => r.uid), ['never', 'quiet', 'zed']); assert.deepEqual(G.gvReviewRows(null, {}, NOW), []);
});
test('SA-113 and SA-114: a ticket is overdue, due today, due soon (2 days), on track, without a deadline or closed; a closed one with no reply is marked', () => {
  const T = (o) => ({ status: 'open', createdOn: ago(10), dueOn: TODAY, priority: 'normal', ...o }); const st = (o) => G.gvSla(T(o), TODAY);
  assert.deepEqual([st({ dueOn: ago(3) }).state, st({ dueOn: ago(3) }).overdueDays, st({}).state, st({ dueOn: G.gvDay(NOW + 2 * DAY) }).state, st({ dueOn: G.gvDay(NOW + 3 * DAY) }).state, st({ dueOn: undefined }).state, st({ dueOn: '2026-02-30' }).state], ['overdue', 3, 'due-today', 'due-soon', 'on-track', 'no-deadline', 'no-deadline']);
  assert.deepEqual([st({ status: 'answered', dueOn: ago(1) }).state, st({ status: 'answered' }).status], ['overdue', 'answered'], 'answered is still open until closed'); assert.deepEqual([st({ status: 'closed', reply: 'Done' }).closedNoReply, st({ status: 'closed' }).closedNoReply, st({ status: 'closed', reply: '  ' }).closedNoReply, st({ status: 'closed', dueOn: ago(5) }).state], [false, true, true, 'closed']);
  assert.deepEqual([st({ priority: 'bogus' }).priority, st({ status: 'weird' }).status, st({}).ageDays, st({ assignedTo: 'u' }).assigned, st({}).assigned], ['normal', 'open', 10, true, false]);
});
test('SA-113: the summary counts each state, overdue urgent or high, unassigned urgent and closed-without-reply; findings appear only when something needs attention', () => {
  const R = (state, o) => ({ state, priority: 'normal', assigned: true, closedNoReply: false, overdueDays: 0, ...o }); const rows = [R('overdue', { priority: 'urgent', assigned: false }), R('overdue', { priority: 'high' }), R('overdue'), R('due-today'), R('due-soon'), R('no-deadline'), R('on-track', { priority: 'urgent', assigned: false }), R('closed', { closedNoReply: true }), R('closed')];
  const s = G.gvSlaSummary(rows); assert.deepEqual(s, { open: 7, overdue: 3, dueToday: 1, dueSoon: 1, noDeadline: 1, overdueUrgentHigh: 2, unassignedUrgent: 2, closed: 2, closedNoReply: 1 });
  const f = G.gvSlaFindings(s, NOW); assert.deepEqual(f.map((x) => [x.kind, x.severity, x.count, x.key]), [['support-overdue', 'high', 3, 'support-overdue|support|' + TODAY], ['support-unassigned', 'high', 2, 'support-unassigned|support|' + TODAY]]); assert.match(f[0].text, /3 support tickets are past the deadline \(2 urgent or high\)/);
  assert.equal(G.gvSlaFindings({ overdue: 1, overdueUrgentHigh: 0, unassignedUrgent: 0 }, NOW)[0].severity, 'medium'); assert.match(G.gvSlaFindings({ overdue: 1, overdueUrgentHigh: 0, unassignedUrgent: 1 }, NOW)[1].text, /1 urgent ticket has nobody/); assert.deepEqual(G.gvSlaFindings({ overdue: 0, unassignedUrgent: 0 }, NOW), []);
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
const slice = lineOf('const checkReason =') + lineOf('const NEW_SCHOOL_ID =') + src.slice(src.indexOf('const securityNewId'), src.indexOf('async function scanAuditTrail')) + src.slice(src.indexOf('// --- storage rules begin'), src.indexOf('// --- storage rules end ---')) + src.slice(src.indexOf('exports.adminRetentionReport ='), src.indexOf('// --- backup health rules begin')) + src.slice(src.indexOf('// --- governance rules begin'), src.indexOf('// --- tenant 360 rules begin'));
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
const T = (o) => ({ schoolId: 'north-star', subject: 'Help', body: 'x', status: 'open', createdBy: 'u1', createdOn: ago(5), dueOn: TODAY, priority: 'normal', ...o });
const seed = () => ({ 'schools/north-star': { name: 'North Star' }, 'schools/old-one': { name: 'Old One', archived: true, archivedOn: ago(400) }, 'schools/old-two': { name: 'Old Two', archived: true, archivedOn: ago(500) }, 'platformAdmins/admin1': { email: 'admin1@example.com', createdAt: new Timestamp(NOW - 100 * DAY) }, 'platformAdmins/admin2': { email: 'admin2@example.com' } });

test('SA-269: a legal hold is placed once with a reason, listed, released with a reason, and every step is audited', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const r = await b.run('adminLegalHoldPlace', { schoolId: 'north-star', caseRef: 'CASE-7', reason: 'Court order received' }); assert.deepEqual([r.active, r.caseRef], [true, 'CASE-7']);
    assert.deepEqual(b.db.store.get('platformHolds/north-star'), { schoolId: 'north-star', active: true, caseRef: 'CASE-7', reason: 'Court order received', placedBy: 'admin1', placedByEmail: 'admin1@example.com', placedAtMs: NOW, releasedAtMs: 0, releasedBy: '', releaseReason: '' });
    assert.equal(await code(b.run('adminLegalHoldPlace', { schoolId: 'north-star', reason: 'Again please' })), 'failed-precondition'); const l = await b.run('adminLegalHoldList', {}); assert.deepEqual(l.holds.map((h) => [h.schoolId, h.name, h.active, h.caseRef]), [['north-star', 'North Star', true, 'CASE-7']]);
    assert.equal(await code(b.run('adminLegalHoldRelease', { schoolId: 'old-one', reason: 'Not on hold' })), 'failed-precondition'); const rel = await b.run('adminLegalHoldRelease', { schoolId: 'north-star', reason: 'Case closed by court' }); assert.equal(rel.active, false); assert.equal(await code(b.run('adminLegalHoldRelease', { schoolId: 'north-star', reason: 'Release it again' })), 'failed-precondition', 'already released');
    assert.deepEqual([b.db.store.get('platformHolds/north-star').active, b.db.store.get('platformHolds/north-star').releasedBy, b.db.store.get('platformHolds/north-star').releaseReason, b.db.store.get('platformHolds/north-star').caseRef], [false, 'admin1', 'Case closed by court', 'CASE-7']);
    assert.deepEqual(audits(b.db).map((a) => [a.action, a.schoolId, a.reason]), [['legal-hold-place', 'north-star', 'Court order received'], ['legal-hold-release', 'north-star', 'Case closed by court']]); await b.run('adminLegalHoldPlace', { schoolId: 'north-star', reason: 'A new case opened' }); assert.equal(b.db.store.get('platformHolds/north-star').active, true, 'can be placed again after release');
    const snap = snapshot(b.db); for (const bad of [{ schoolId: 'no-school', reason: 'Valid reason' }, { schoolId: 'Bad/Id', reason: 'Valid reason' }, { schoolId: 'old-one', reason: '' }, { schoolId: 'old-one', reason: 'Valid reason', caseRef: 'x' }]) assert.ok((await code(b.run('adminLegalHoldPlace', bad))).includes('-'), JSON.stringify(bad)); assert.equal(snapshot(b.db), snap);
  });
});
test('SA-269 and SA-266: the retention dry run never lists a school under a legal hold as ready, and shows why', async () => {
  await withNow(NOW, async () => {
    const b = build({ ...seed(), 'platformConfig/retention': { selfieDays: 30, visitorDays: 90, messageDays: 365, archivedSchoolDays: 365 } }); const r0 = await b.run('adminRetentionReport', {}); assert.deepEqual(r0.archived.map((a) => [a.schoolId, a.eligible, a.held]), [['old-two', true, false], ['old-one', true, false]]); assert.equal(r0.eligible, 2);
    await b.run('adminLegalHoldPlace', { schoolId: 'old-two', reason: 'Dispute with parents' }); const r1 = await b.run('adminRetentionReport', {}); assert.deepEqual(r1.archived.map((a) => [a.schoolId, a.eligible, a.held]), [['old-two', false, true], ['old-one', true, false]]); assert.equal(r1.eligible, 1);
    await b.run('adminLegalHoldRelease', { schoolId: 'old-two', reason: 'Dispute settled' }); assert.equal((await b.run('adminRetentionReport', {})).eligible, 2); assert.equal(r1.enforced, false);
  });
});
test('SA-266: the retention policy is saved only in the shape the rules accept, with a reason, and the old values are kept in the audit entry', async () => {
  const b = build({ ...seed(), 'platformConfig/retention': { selfieDays: 365, visitorDays: 365, messageDays: 730, archivedSchoolDays: 365 } }); const p = { selfieDays: 60, visitorDays: 120, messageDays: 400, archivedSchoolDays: 90 };
  const r = await b.run('adminRetentionPolicySet', { ...p, extra: 1, reason: 'Board decision Nov 2026' }); assert.deepEqual(r.policy, p); assert.deepEqual(b.db.store.get('platformConfig/retention'), p);
  const a = audits(b.db)[0]; assert.deepEqual([a.action, a.reason, JSON.parse(a.detail)], ['retention-policy-set', 'Board decision Nov 2026', { before: { selfieDays: 365, visitorDays: 365, messageDays: 730, archivedSchoolDays: 365 }, after: p }]);
  const snap = snapshot(b.db); assert.equal(await code(b.run('adminRetentionPolicySet', { ...p, archivedSchoolDays: 10, reason: 'Valid reason' })), 'invalid-argument'); assert.equal(await code(b.run('adminRetentionPolicySet', { ...p, reason: '' })), 'invalid-argument'); assert.equal(await code(b.run('adminRetentionPolicySet', { selfieDays: 5, reason: 'Valid reason' })), 'invalid-argument'); assert.equal(snapshot(b.db), snap);
});
const ex = { schoolId: 'north-star', areas: ['students', 'finance'], purpose: 'Parent asked for a full copy' };
test('SA-268: with two administrators the requester cannot approve; the other one can; approval lasts 7 days, can be closed, and everything is audited', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const r = await b.run('adminExportRequest', ex); assert.match(r.id, /^X-[A-Za-z0-9-]{4,40}$/); const saved = b.db.store.get('platformExports/' + r.id); assert.deepEqual([saved.status, saved.areas, saved.requestedBy, saved.expiresMs, saved.selfApproved], ['pending', ['students', 'finance'], 'admin1', 0, false]);
    assert.equal(await code(b.run('adminExportDecide', { requestId: r.id, decision: 'approved', reason: 'Looks fine to me' })), 'failed-precondition'); assert.equal(b.db.store.get('platformExports/' + r.id).status, 'pending');
    const wrongRequester = { ...b }; b.db.store.set('platformExports/' + r.id, { ...saved, requestedBy: 'someone-else' }); const d = await b.run('adminExportDecide', { requestId: r.id, decision: 'approved', reason: 'Checked the parent identity' });
    assert.deepEqual([d.status, d.selfApproved, d.expiresMs], ['approved', false, NOW + 7 * DAY]); assert.equal(await code(b.run('adminExportDecide', { requestId: r.id, decision: 'rejected', reason: 'Changed my mind' })), 'failed-precondition', 'already decided');
    const list = (await b.run('adminExportList', {})).requests; assert.deepEqual([list[0].state, list[0].areas, list[0].decisionNote], ['approved', ['students', 'finance'], 'Checked the parent identity']);
    const c = await b.run('adminExportClose', { requestId: r.id, reason: 'Copy handed over' }); assert.equal(c.status, 'closed'); assert.equal(await code(b.run('adminExportClose', { requestId: r.id, reason: 'Close again' })), 'failed-precondition');
    assert.deepEqual(audits(b.db).map((a) => a.action), ['export-request', 'export-approve', 'export-close']); assert.equal(wrongRequester === null, false);
  });
});
test('SA-268: a rejected request stays rejected, an expired approval cannot be closed, and a request cannot be approved while the school is under a legal hold', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const mk = async () => { const r = await b.run('adminExportRequest', ex); b.db.store.set('platformExports/' + r.id, { ...b.db.store.get('platformExports/' + r.id), requestedBy: 'other' }); return r.id; };
    const a = await mk(); assert.equal((await b.run('adminExportDecide', { requestId: a, decision: 'rejected', reason: 'No valid identity' })).status, 'rejected'); assert.equal(b.db.store.get('platformExports/' + a).expiresMs, 0); assert.equal(await code(b.run('adminExportClose', { requestId: a, reason: 'Close rejected' })), 'failed-precondition');
    const e = await mk(); await b.run('adminExportDecide', { requestId: e, decision: 'approved', reason: 'Identity verified' }); await withNow(NOW + 8 * DAY, async () => { assert.equal((await b.run('adminExportList', {})).requests.find((x) => x.id === e).state, 'expired'); assert.equal(await code(b.run('adminExportClose', { requestId: e, reason: 'Too late now' })), 'failed-precondition'); });
    await b.run('adminLegalHoldPlace', { schoolId: 'north-star', reason: 'Court order received' }); const h = await mk(); assert.equal(await code(b.run('adminExportDecide', { requestId: h, decision: 'approved', reason: 'Identity verified' })), 'failed-precondition'); assert.equal(b.db.store.get('platformExports/' + h).status, 'pending');
    assert.equal((await b.run('adminExportDecide', { requestId: h, decision: 'rejected', reason: 'Held by court order' })).status, 'rejected', 'a hold still lets you reject');
  });
});
test('SA-268: the only administrator may approve their own request, and it is clearly marked and audited as a self-approval', async () => {
  await withNow(NOW, async () => {
    const s = seed(); delete s['platformAdmins/admin2']; const b = build(s); const r = await b.run('adminExportRequest', ex); const d = await b.run('adminExportDecide', { requestId: r.id, decision: 'approved', reason: 'Only administrator, owner request' }); assert.equal(d.selfApproved, true);
    assert.equal((await b.run('adminExportList', {})).requests[0].selfApproved, true); assert.equal(JSON.parse(audits(b.db)[1].detail).selfApproved, true);
  });
});
test('SA-268: bad requests are refused and write nothing', async () => {
  await withNow(NOW, async () => {
    const b = build(seed()); const snap = snapshot(b.db); for (const bad of [{ ...ex, schoolId: 'no-school' }, { ...ex, schoolId: 'A/b' }, { ...ex, areas: [] }, { ...ex, areas: ['all'] }, { ...ex, purpose: 'short' }]) assert.ok((await code(b.run('adminExportRequest', bad))).includes('-'), JSON.stringify(bad));
    assert.equal(snapshot(b.db), snap); const r = await b.run('adminExportRequest', ex); const after = snapshot(b.db); for (const bad of [{ requestId: 'bogus', decision: 'approved', reason: 'Valid reason' }, { requestId: 'X-NOPE-1', decision: 'approved', reason: 'Valid reason' }, { requestId: r.id, decision: 'maybe', reason: 'Valid reason' }, { requestId: r.id, decision: 'approved', reason: '' }]) assert.ok((await code(b.run('adminExportDecide', bad))).includes('-'), JSON.stringify(bad)); assert.equal(snapshot(b.db), after);
  });
});
test('SA-270: the access review lists administrators and staff with their last action, flags the quiet ones, only reads, and recording it works the numbers out on the server', async () => {
  await withNow(NOW, async () => {
    const at = (d) => new Timestamp(NOW - d * DAY); const s = { ...seed(), 'platformStaff/s1': { email: 'support@x.com', role: 'support', status: 'active', joinedAt: at(80) }, 'platformStaff/s2': { email: 'gone@x.com', role: 'finance', status: 'revoked' }, 'platformStaff/s3': { email: 'quiet@x.com', role: 'auditor', status: 'active' },
      'platformAudit/a1': { actor: 'admin1', action: 'x', at: at(1) }, 'platformAudit/a2': { actor: 's1', action: 'x', at: at(70) }, 'platformAudit/a3': { actor: 's1', action: 'y', at: at(65) }, 'platformAudit/a4': { actor: 'admin2', action: 'x', at: at(5) }, 'platformAudit/a5': { actor: 'old', action: 'x', at: at(200) } };
    const b = build(s); const before = snapshot(b.db); const r = await b.run('adminAccessReviewReport', {}); assert.equal(snapshot(b.db), before); const by = Object.fromEntries(r.rows.map((x) => [x.uid, x]));
    assert.deepEqual([by.admin1.flags, by.admin2.flags, by.s1.flags, by.s2.flags, by.s3.flags], [[], [], ['quiet-over-60-days'], ['revoked'], ['no-recent-activity']]); assert.equal(by.s1.lastActionMs, NOW - 65 * DAY); assert.equal(r.flagged, 2); assert.equal(r.rows.length, 5); assert.deepEqual(r.reviews, []);
    const snap = snapshot(b.db); assert.equal(await code(b.run('adminAccessReviewRecord', { notes: 'short' })), 'invalid-argument'); assert.equal(snapshot(b.db), snap);
    const rec = await b.run('adminAccessReviewRecord', { notes: 'Asked quiet staff to confirm', flagged: 0, people: 99 }); assert.deepEqual([rec.people, rec.flagged], [5, 2]); const saved = [...b.db.store.entries()].find(([k]) => k.startsWith('platformReviews/'))[1]; assert.deepEqual([saved.people, saved.flagged, saved.by, saved.atMs], [5, 2, 'admin1', NOW]);
    const r2 = await b.run('adminAccessReviewReport', {}); assert.deepEqual(r2.reviews.map((x) => [x.byEmail, x.people, x.flagged, x.notes]), [['admin1@example.com', 5, 2, 'Asked quiet staff to confirm']]); assert.equal(audits(b.db).filter((a) => a.action === 'access-review').length, 1);
  });
});
test('SA-113 and SA-114: the support view puts overdue first, urgent before normal, includes closed-without-reply, and writes nothing; the morning watch raises one alert per kind per day', async () => {
  await withNow(NOW, async () => {
    const s = { ...seed(), 'supportTickets/t1': T({ dueOn: ago(3), priority: 'normal', subject: 'A' }), 'supportTickets/t2': T({ dueOn: ago(1), priority: 'urgent', subject: 'B' }), 'supportTickets/t3': T({ dueOn: ago(1), priority: 'high', assignedTo: 'u', assignedEmail: 'u@x.com', status: 'answered', subject: 'C' }), 'supportTickets/t4': T({ dueOn: undefined, subject: 'D' }), 'supportTickets/t5': T({ dueOn: G.gvDay(NOW + 9 * DAY), subject: 'E' }),
      'supportTickets/t8': T({ dueOn: undefined, priority: 'urgent', subject: 'H' }), 'supportTickets/t6': T({ status: 'closed', subject: 'F' }), 'supportTickets/t7': T({ status: 'closed', reply: 'Done', subject: 'G' }) }; for (const k of Object.keys(s)) if (s[k].dueOn === undefined) delete s[k].dueOn;
    const b = build(s); const before = snapshot(b.db); const r = await b.run('adminSupportSla', {}); assert.equal(snapshot(b.db), before); assert.deepEqual(r.rows.map((x) => x.subject), ['B', 'C', 'A', 'H', 'D', 'E', 'F'], 'overdue (urgent, high, normal), no deadline, on track, then closed without a reply'); assert.equal(r.rows.some((x) => x.subject === 'G'), false);
    assert.deepEqual(r.summary, { open: 6, overdue: 3, dueToday: 0, dueSoon: 0, noDeadline: 2, overdueUrgentHigh: 2, unassignedUrgent: 2, closed: 2, closedNoReply: 1 });
    await b.fns.supportSlaWatch.run(); const alerts = () => [...b.db.store.entries()].filter(([k]) => k.startsWith('platformSecurityAlerts/')).map(([, v]) => v); assert.deepEqual(alerts().map((a) => [a.kind, a.severity, a.status, a.count]).sort(), [['support-overdue', 'high', 'open', 3], ['support-unassigned', 'high', 'open', 2]].sort()); await b.fns.supportSlaWatch.run(); assert.equal(alerts().length, 2, 'no copies');
    const calm = build({ 'supportTickets/t1': T({ dueOn: G.gvDay(NOW + 9 * DAY) }) }); await calm.fns.supportSlaWatch.run(); assert.equal([...calm.db.store.keys()].filter((k) => k.startsWith('platformSecurityAlerts/')).length, 0);
  });
});
test('SA-113 to SA-270: only a platform administrator may call these; the changing ones ask for the recent-MFA check and the read-only ones cannot write', async () => {
  const b = build(seed()); const reads = ['adminLegalHoldList', 'adminExportList', 'adminAccessReviewReport', 'adminSupportSla', 'adminRetentionReport']; const changes = ['adminLegalHoldPlace', 'adminLegalHoldRelease', 'adminRetentionPolicySet', 'adminExportRequest', 'adminExportDecide', 'adminExportClose', 'adminAccessReviewRecord'];
  for (const n of [...reads, ...changes]) { assert.equal(await code(b.run(n, {}, null)), 'unauthenticated', n); assert.equal(await code(b.run(n, {}, 'teacher')), 'permission-denied', n); }
  for (const n of changes) assert.match(bodyOf(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n); for (const n of reads.filter((x) => x !== 'adminRetentionReport')) assert.doesNotMatch(bodyOf(n), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(/, n); assert.doesNotMatch(bodyOf('adminRetentionReport'), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(/);
  const g = src.slice(src.indexOf('// --- governance rules begin'), src.indexOf('// --- tenant 360 rules begin')); assert.doesNotMatch(g, /\.delete\(\)|deleteFiles|getStorage|\.listUsers|updateUser|deleteUser/, 'governance only records and reads; it never deletes data or touches accounts');
});
