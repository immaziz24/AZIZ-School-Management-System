// AZIZ One Mark 04 Phases 14 to 16 (ECO196 to ECO233): earnings, passport, attendance, reconnect safety.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const E = require('../functions/earnings.js'); const P = require('../functions/passport.js'); const A = require('../functions/attendance.js'); const R = require('../functions/reliability.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const Timestamp = { fromMillis: (ms) => ({ toMillis: () => ms }) };
const T0 = Date.parse('2026-12-09T05:00:00Z'); // 10:30 in India
const SCH = 'sch1'; const CEN = 'ins-0123456789abcdef0123'; const CEN2 = 'ins-fedcba9876543210fedc'; const TUI = 'ins-aaaaaaaaaaaaaaaaaaaa'; const TUI2 = 'ins-bbbbbbbbbbbbbbbbbbbb';
const GOOD = 'TCHABCDEFGHJ'; const TOKEN = 'a'.repeat(30);

function setup({ rateOk = true, plan = 'elite' } = {}) {
  const data = new Map(); let t = T0; let queue = Promise.resolve();
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { if (!data.has(p)) throw new Error('missing'); data.set(p, { ...data.get(p), ...v }); }, delete: async () => { data.delete(p); }, create: async (v) => { if (data.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } data.set(p, v); } }; }
  const ops = { '==': (a, b) => a === b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b };
  function query(col, filters = [], lim = 1000) { return { where: (f, op, v) => query(col, filters.concat([[f, op, v]]), lim), limit: (k) => query(col, filters, k), get: async () => ({ docs: children(col).filter((k) => filters.every(([f, op, v]) => ops[op](data.get(k)[f], v))).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c), runTransaction(fn) { const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => data.set(r.path, v)); return tx; }, update: (r, v) => { w.push(() => data.set(r.path, { ...data.get(r.path), ...v })); return tx; } }; const out = await fn(tx); w.forEach((f) => f()); return out; }); queue = run.catch(() => {}); return run; } };
  const mem = (uid, scope, scopeId, type, role, extra) => data.set('identityMemberships/' + uid + '_' + scopeId, { uid, scope, scopeId, type, role, status: 'active', active: true, startedMs: 1000, ...extra });
  data.set('schools/' + SCH, { name: 'Green Valley School' }); data.set('schools/' + SCH + '/billing/main', { plan, status: 'active' });
  data.set('schools/' + SCH + '/settings/location', { lat: 22.5, lng: 88.3, radiusM: 100, maxAccuracyM: 50, tzMinutes: 330, qrRequired: false, selfieRequired: false });
  data.set('schools/' + SCH + '/settings/shift', { start: '08:00', end: '16:00', graceMin: 10, breakMin: 30 });
  data.set('schools/' + SCH + '/members/teach1', { role: 'teacher', active: true }); data.set('schools/' + SCH + '/members/own', { role: 'owner', active: true });
  data.set('institutions/' + CEN, { name: 'Star Coaching', type: 'coaching', status: 'active' }); data.set('institutions/' + CEN2, { name: 'Other Coaching', type: 'coaching', status: 'active' });
  data.set('institutions/' + TUI, { name: 'Rina Tuition', type: 'tuition', status: 'active' }); data.set('institutions/' + TUI2, { name: 'Other Tuition', type: 'tuition', status: 'active' });
  mem('teach1', 'school', SCH, 'school', 'teacher'); mem('teach1', 'institution', CEN, 'coaching', 'teacher'); data.set('memberships/teach1_' + TUI, { uid: 'teach1', tenantId: TUI, role: 'owner', status: 'active' });
  data.set('memberships/teach2_' + TUI2, { uid: 'teach2', tenantId: TUI2, role: 'owner', status: 'active' });
  data.set('institutions/' + CEN + '/teachers/TC-ABC123', { name: 'Rina', auid: GOOD, linkedUid: 'teach1' });
  data.set('institutions/' + CEN + '/salaryPayments/SP1', { teacherId: 'TC-ABC123', amountPaise: 2000000, paidOn: '2026-12-03', method: 'bank', status: 'posted', allocations: [{ cycle: '2026-11', amountPaise: 2000000 }] });
  data.set('institutions/' + CEN + '/salaryPayments/SP2', { teacherId: 'TC-ABC123', amountPaise: 999900, paidOn: '2026-12-04', method: 'cash', status: 'reversed', allocations: [] });
  data.set('institutions/' + CEN + '/salaryPayments/SP3', { teacherId: 'TC-ABC123', amountPaise: 1500000, paidOn: '2026-11-03', method: 'bank', status: 'posted', allocations: [] });
  data.set('institutions/' + CEN + '/salaryPayments/SPX', { teacherId: 'TC-ZZZ999', amountPaise: 7777700, paidOn: '2026-12-03', method: 'bank', status: 'posted', allocations: [] });
  data.set('institutions/' + CEN + '/salaryDues/TC-ABC123_2026-12', { teacherId: 'TC-ABC123', cycle: '2026-12', balancePaise: 500000, amountPaise: 2000000 });
  data.set('institutions/' + TUI + '/payments/P1', { amountPaise: 100000, paidOn: '2026-12-02', method: 'gateway', status: 'posted' });
  data.set('institutions/' + TUI + '/payments/P2', { amountPaise: 50000, paidOn: '2026-12-02', method: 'cash', status: 'posted' });
  data.set('institutions/' + TUI + '/payments/P3', { amountPaise: 40000, paidOn: '2026-12-02', method: 'upi', status: 'pending' });
  data.set('institutions/' + TUI + '/payments/P4', { amountPaise: 30000, paidOn: '2026-12-02', method: 'cash', status: 'reversed' });
  data.set('institutions/' + TUI + '/expenses/E1', { kind: 'expense', amountPaise: 30000, date: '2026-12-05', method: 'cash', category: 'Rent' });
  data.set('institutions/' + TUI2 + '/payments/Q1', { amountPaise: 5555500, paidOn: '2026-12-02', method: 'gateway', status: 'posted' });
  data.set('teacherProfiles/teach1', { fullName: 'Rina Das', auid: GOOD, verificationStatus: 'verified', hasPhoto: true, subjects: ['Maths'], biography: 'Hello', mobile: '9876543210', dateOfBirth: '1990-01-01', visibility: { subjects: true } });
  data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'active', uid: 'teach1' });
  const members = { owner1: { tenantId: CEN, role: 'owner' }, owner2: { tenantId: CEN2, role: 'owner' } };
  const requireMember = async (request, d, roles) => { const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { uid: request.auth.uid, tenantId: d.tenantId, role: m.role }; };
  const gate = { takeRate: async () => (rateOk ? { ok: true } : { ok: false, retryAfterMs: 120000 }) }; const clock = () => t; const logger = { warn() {} };
  const mkPassport = (owner) => P.makePassportApi({ db, gate, HttpsError, logger, clock, requireMember, requireScopeOwner: async (request) => owner(request) });
  const instOwner = async (request) => { const c = await requireMember(request, request.data, ['owner']); return { scope: 'institution', scopeId: c.tenantId, uid: c.uid }; };
  return { db, data, mem, tick: (ms) => { t += ms; }, gate, clock, earn: E.makeEarningsApi({ db, gate, HttpsError, logger, clock }), pass: mkPassport(instOwner), requireMember,
    att: A.makeAttendanceApi({ db, gate, HttpsError, logger, Timestamp, clock }), rel: R.makeReliabilityApi({ db, gate, HttpsError, clock, calendarSettings: async (uid, w) => { const ref = db.doc('teacherCalendarSettings/' + uid); const s = await ref.get(); const chk = R.staleCheck(w.baseVersion, s.exists ? s.data().updatedAtMs : 0); if (!chk.ok) return chk; const at = clock(); await ref.set({ ...(s.exists ? s.data() : {}), ...w.value, updatedAtMs: at }); return { ok: true, version: at }; } }) };
}
const as = (uid, d) => ({ auth: { uid, token: { email_verified: true } }, data: d || {} });
const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
const RANGE = { from: '2026-12-01', to: '2026-12-31' };

test('ECO196 to ECO198, ECO200, ECO208 the statement: salary paid and pending, tuition verified versus manual, cash less expenses, reconciled', async () => {
  const w = setup(); const r = await w.earn.earnings(as('teach1', RANGE)); const t = r.totals;
  assert.equal(t.salaryReceivedPaise, 2000000, 'only the posted payment in the period: not the reversed one, not November, not another teacher');
  assert.equal(t.salaryPendingPaise, 500000);
  assert.equal(t.tuitionCollectedPaise, 150000, 'a pending and a reversed payment are not cash received');
  assert.equal(t.tuitionVerifiedPaise, 100000); assert.equal(t.tuitionManualPaise, 50000);
  assert.equal(t.expensesPaise, 30000); assert.equal(t.tuitionNetPaise, 120000); assert.equal(t.netPaise, 2000000 + 150000 - 30000);
  const lab = Object.fromEntries(r.items.filter((i) => i.kind === 'tuition').map((i) => [i.id, i.label])); assert.match(lab.P1, /Verified/); assert.match(lab.P2, /Manual/);
  assert.equal(r.items.find((i) => i.kind === 'salary').source, 'institution'); assert.equal(r.pending[0].cycle, '2026-12');
  assert.equal(r.reconciliation.ok, true); assert.equal(r.reconciliation.sourceTuitionPaise, 150000); assert.ok(r.private);
});

test('ECO209 nobody else\'s money is ever returned, and a teacher or account number in the request is ignored', async () => {
  const w = setup(); const r = await w.earn.earnings(as('teach1', { ...RANGE, uid: 'teach2', teacherId: 'TC-ZZZ999', tenantId: TUI2 }));
  assert.ok(!JSON.stringify(r).includes('7777700') && !JSON.stringify(r).includes('5555500'), 'no other teacher, no other account');
  const o = await w.earn.earnings(as('teach2', RANGE)); assert.equal(o.totals.tuitionCollectedPaise, 5555500); assert.equal(o.totals.salaryReceivedPaise, 0);
  await rejects(w.earn.earnings({ data: {} }), 'unauthenticated'); const none = await w.earn.earnings(as('nobody', RANGE)); assert.equal(none.totals.netPaise, 0);
  const index = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); assert.ok(!/institutionTeacherEarnings|schoolTeacherEarnings/.test(index), 'no institution route to a teacher\'s earnings exists');
});

test('ECO201 the export labels every row with its source, defuses spreadsheet formulas and says whether it reconciled', async () => {
  const w = setup(); w.data.set('institutions/' + TUI + '/expenses/E2', { kind: 'expense', amountPaise: 100, date: '2026-12-06', category: '=cmd', method: 'cash' }); w.data.set('institutions/' + TUI, { name: '=HYPERLINK("x")', type: 'tuition', status: 'active' });
  const x = await w.earn.earningsExport(as('teach1', RANGE)); assert.equal(x.mime, 'text/csv'); assert.match(x.filename, /^AZIZ-earnings-2026-12-01-to-2026-12-31\.csv$/); assert.equal(x.reconciled, true);
  assert.match(x.text, /Verified \(payment gateway\)/); assert.match(x.text, /Manual entry/); assert.match(x.text, /Recorded by the institution/); assert.match(x.text, /Private: for the teacher only/); assert.match(x.text, /Totals match the source records","Yes"/);
  assert.ok(!/"=HYPERLINK/.test(x.text), 'a formula in a name is neutralised'); assert.match(x.text, /"'=HYPERLINK/);
  await rejects(w.earn.earnings(as('teach1', { from: '2026-13-45', to: '2026-12-31' })), 'invalid-argument'); await rejects(w.earn.earnings(as('teach1', { from: '2026-12-31', to: '2026-12-01' })), 'invalid-argument', /after/);
  await rejects(w.earn.earnings(as('teach1', { from: '2024-01-01', to: '2026-12-31' })), 'invalid-argument', /13 months/);
  await rejects(setup({ rateOk: false }).earn.earnings(as('teach1', RANGE)), 'resource-exhausted');
});

test('ECO208 reconciliation notices a figure that does not match the source records', () => {
  const src = { salary: [{ scopeId: 'a', scopeName: 'A', payments: [{ id: 's', amountPaise: 1000, paidOn: '2026-12-02', status: 'posted', allocations: [{ amountPaise: 1000 }] }], dues: [] }], tuition: { scopeId: 'b', scopeName: 'B', payments: [{ id: 'p', amountPaise: 500, paidOn: '2026-12-02', method: 'cash' }], expenses: [] } };
  const st = E.statement({ range: RANGE, ...src }); assert.equal(E.reconcile(st, src).ok, true);
  st.totals.tuitionCollectedPaise += 1; assert.equal(E.reconcile(st, src).ok, false, 'a changed total no longer matches');
  const half = E.statement({ range: RANGE, salary: [{ scopeId: 'a', scopeName: 'A', payments: [{ id: 's', amountPaise: 1000, paidOn: '2026-12-02', status: 'posted', allocations: [{ amountPaise: 400 }] }], dues: [] }], tuition: src.tuition }); assert.equal(half.reconciliation.ok, false, 'a payment not fully allocated is flagged');
});

test('ECO202, ECO203, ECO210 the passport shows approved fields, the status and the notice; workplaces appear only with consent and vanish when the membership ends', async () => {
  const w = setup(); let r = await w.pass.passport(as('teach1')); const p = r.passport;
  assert.equal(p.fullName, 'Rina Das'); assert.equal(p.auid, GOOD); assert.equal(p.verificationStatus, 'verified'); assert.match(p.notice, /not a government/i); assert.deepEqual(p.subjects, ['Maths']);
  assert.ok(!('biography' in p) && !('mobile' in p) && !('dateOfBirth' in p), 'unticked and never-shared fields stay out'); assert.ok(!('workplaces' in p));
  await w.pass.consent(as('teach1', { action: 'set', mode: 'private', showWorkplaces: true })); r = await w.pass.passport(as('teach1')); assert.deepEqual(r.passport.workplaces.map((x) => x.name).sort(), ['Green Valley School', 'Rina Tuition', 'Star Coaching']);
  w.data.set('identityMemberships/teach1_' + CEN, { ...w.data.get('identityMemberships/teach1_' + CEN), status: 'ended', active: false, endedMs: T0 }); r = await w.pass.passport(as('teach1')); assert.deepEqual(r.passport.workplaces.map((x) => x.name).sort(), ['Green Valley School', 'Rina Tuition'], 'the ended place is gone at once');
  w.data.set('teacherProfiles/teach1', { ...w.data.get('teacherProfiles/teach1'), visibility: { subjects: true, biography: true } }); r = await w.pass.passport(as('teach1')); assert.equal(r.passport.biography, 'Hello', 'a visibility change shows on the next read');
  w.data.set('teacherProfiles/teach1', { ...w.data.get('teacherProfiles/teach1'), visibility: {} }); r = await w.pass.passport(as('teach1')); assert.ok(!('subjects' in r.passport));
  await rejects(w.pass.passport(as('stranger')), 'failed-precondition');
});

test('ECO204 and ECO205 the QR link shows the minimum, expires, can be cancelled, and the secret is never stored', async () => {
  const w = setup(); const s = await w.pass.share(as('teach1', { days: 7 })); assert.match(s.url, /\/verify#id\.[A-Za-z0-9_-]{20,40}$/); assert.equal(s.expiresMs, T0 + 7 * 86400000);
  assert.ok(![...w.data.keys()].some((k) => k.includes(s.token)) && !JSON.stringify([...w.data.values()]).includes(s.token), 'only the hash is kept');
  const ok = await w.pass.verify({ data: { code: s.token }, rawRequest: { ip: '1.2.3.4' } }); assert.deepEqual(Object.keys(ok).sort(), ['auid', 'fullName', 'notice', 'valid', 'verificationStatus']); assert.equal(ok.valid, true); assert.equal(ok.fullName, 'Rina Das');
  assert.deepEqual(await w.pass.verify({ data: { code: 'b'.repeat(24) } }), { valid: false }); assert.deepEqual(await w.pass.verify({ data: { code: 'short' } }), { valid: false }); assert.deepEqual(await w.pass.verify({ data: {} }), { valid: false });
  w.tick(8 * 86400000); assert.deepEqual(await w.pass.verify({ data: { code: s.token } }), { valid: false }, 'expired looks like unknown');
  const s2 = await w.pass.share(as('teach1', {})); assert.equal((await w.pass.verify({ data: { code: s2.token } })).valid, true); assert.equal((await w.pass.share(as('teach1', { action: 'revoke' }))).revoked, 2, 'both links are cancelled');
  assert.deepEqual(await w.pass.verify({ data: { code: s2.token } }), { valid: false }, 'cancelled looks like unknown');
  await rejects(w.pass.share(as('teach1', { days: 400 })), 'invalid-argument'); await rejects(w.pass.share(as('teach1', { days: 0 })), 'invalid-argument');
  await rejects(setup({ rateOk: false }).pass.verify({ data: { code: s.token } }), 'resource-exhausted');
});

test('ECO206 a centre sees a portfolio only while the teacher\'s consent names it; removing consent hides it at once', async () => {
  const w = setup(); const ask = (uid, tenantId) => w.pass.institutionPortfolio(as(uid, { tenantId, auid: GOOD }), { tenantId, auid: GOOD });
  await rejects(ask('owner1', CEN), 'not-found'); await w.pass.consent(as('teach1', { action: 'set', mode: 'selected', scopeIds: [CEN] }));
  assert.equal((await ask('owner1', CEN)).portfolio.fullName, 'Rina Das'); await rejects(ask('owner2', CEN2), 'not-found', /No portfolio/);
  assert.ok(!('mobile' in (await ask('owner1', CEN)).portfolio));
  await w.pass.consent(as('teach1', { action: 'set', mode: 'private' })); await rejects(ask('owner1', CEN), 'not-found');
  await rejects(w.pass.institutionPortfolio(as('owner1', { tenantId: CEN, auid: 'nope' }), { tenantId: CEN, auid: 'nope' }), 'invalid-argument');
  await rejects(w.pass.consent(as('teach1', { action: 'set', mode: 'selected', scopeIds: ['ins-doesnotexist'] })), 'invalid-argument'); assert.deepEqual(P.cleanConsent({ mode: 'selected', scopeIds: ['a b', 'ok-1', 'ok-1'] }), { mode: 'selected', scopeIds: ['ok-1'], showWorkplaces: false });
});

test('ECO207 an employment certificate is requested only for a place the teacher worked at, and only that place\'s owner answers, once', async () => {
  const w = setup(); w.data.set('identityMemberships/teach1_' + CEN, { ...w.data.get('identityMemberships/teach1_' + CEN), status: 'ended', active: false, endedMs: T0 - 1000 });
  await rejects(w.pass.certRequest(as('teach1', { scopeId: CEN2 })), 'permission-denied'); const a = await w.pass.certRequest(as('teach1', { scopeId: CEN, note: 'For a visa' })); assert.match(a.id, /^EC-/);
  assert.equal((await w.pass.certRequest(as('teach1', { scopeId: CEN }))).duplicate, true, 'a second open request is the same one');
  assert.equal((await w.pass.certList(as('owner1', { tenantId: CEN }))).requests.length, 1); assert.equal((await w.pass.certList(as('owner2', { tenantId: CEN2 }))).requests.length, 0);
  await rejects(w.pass.certDecide(as('owner2', { tenantId: CEN2, id: a.id, decision: 'approve' })), 'not-found'); await rejects(w.pass.certDecide(as('owner1', { tenantId: CEN, id: a.id, decision: 'maybe' })), 'invalid-argument');
  assert.equal((await w.pass.certDecide(as('owner1', { tenantId: CEN, id: a.id, decision: 'approve', answer: 'Issued' }))).status, 'approved'); await rejects(w.pass.certDecide(as('owner1', { tenantId: CEN, id: a.id, decision: 'decline' })), 'failed-precondition');
  const mine = await w.pass.certRequest(as('teach1', { action: 'list' })); assert.equal(mine.requests[0].status, 'approved'); assert.equal(mine.requests[0].scopeName, 'Star Coaching');
});

test('ECO211, ECO212, ECO224 device tokens are scoped, alerts go only to the right devices, and revoked devices or ended memberships get nothing', async () => {
  const w = setup(); await rejects(w.att.deviceScope(as('teach1', { token: TOKEN, scopeIds: [CEN2] })), 'permission-denied'); await rejects(w.att.deviceScope(as('teach1', { token: 'x y' })), 'invalid-argument');
  const a = await w.att.deviceScope(as('teach1', { token: 'a'.repeat(30), scopeIds: [SCH] })); const b = await w.att.deviceScope(as('teach1', { token: 'b'.repeat(30), scopeIds: [CEN] }));
  w.data.set('teacherDevices/teach1/tokens/legacy', { token: 'c'.repeat(30), atMs: 1 }); const tok = async (scope) => (await w.att.routeTokens('teach1', scope)).map((d) => d.data().token[0]).sort().join('');
  assert.equal(await tok(SCH), 'a'); assert.equal(await tok(CEN), 'b'); assert.equal(await tok(''), 'abc', 'an account-level alert reaches every device'); assert.equal(await tok(CEN2), '', 'no workplace, no alert');
  await w.att.deviceScope(as('teach1', { action: 'revoke', id: a.id })); assert.equal(await tok(SCH), ''); assert.equal(await tok(''), 'bc');
  w.data.set('identityMemberships/teach1_' + CEN, { ...w.data.get('identityMemberships/teach1_' + CEN), status: 'ended', active: false }); assert.equal(await tok(CEN), '', 'membership ended: the centre\'s alerts stop');
  await rejects(w.att.deviceScope(as('teach1', { action: 'revoke', id: 'f'.repeat(40) })), 'not-found'); assert.equal((await w.att.deviceScope(as('teach1', { action: 'list' }))).devices.length, 3);
  const idx = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); assert.match(idx, /async function sendTeacherPush[\s\S]{0,400}routeTokens\(teacherUid/);
});

const shotQr = (w, code = 'ABCDEFGH', at = T0 - 20000) => w.data.set('schools/' + SCH + '/settings/qrCode', { code, prev: 'JKMNPQRS', at: Timestamp.fromMillis(at) });
const here = { lat: 22.5003, lng: 88.3003, accuracy: 12 };
test('ECO214, ECO216, ECO219, ECO225 QR check-in uses the school\'s own records and rules; duplicates, early check-out, far away and bad codes are refused', async () => {
  const w = setup(); shotQr(w); const call = (d) => w.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here, ...d }));
  const r = await call({}); assert.equal(r.duplicate, false); assert.equal(r.id, '2026-12-09_teach1_in'); const rec = w.data.get('schools/' + SCH + '/staffCheckins/' + r.id);
  assert.deepEqual(Object.keys(rec).sort(), ['accuracy', 'at', 'date', 'kind', 'lat', 'lng', 'qr', 'staffUid', 'status'], 'exactly the fields the website rule and screens expect'); assert.equal(rec.status, 'verified'); assert.equal(rec.staffUid, 'teach1');
  assert.equal((await call({})).duplicate, true, 'the same check-in twice keeps the first'); assert.equal([...w.data.keys()].filter((k) => k.includes('staffCheckins')).length, 1);
  const wb = setup(); shotQr(wb); await rejects(wb.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ZZZZZZZZ', ...here })), 'permission-denied', /QR/);
  const w2 = setup(); shotQr(w2); await rejects(w2.att.mark(as('teach1', { schoolId: SCH, kind: 'out', method: 'qr', qr: 'ABCDEFGH', ...here })), 'failed-precondition', /Check in first/);
  const w3 = setup(); shotQr(w3); await rejects(w3.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', lat: 22.6, lng: 88.3, accuracy: 10 })), 'failed-precondition', /outside/);
  const w4 = setup(); shotQr(w4, 'ABCDEFGH', T0 - 200000); await rejects(w4.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here })), 'permission-denied'); // older than 150 s
  const w5 = setup(); shotQr(w5, 'NEWCODE2', T0 - 10000); assert.equal((await w5.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'JKMNPQRS', ...here }))).duplicate, false, 'the code before is still good for 60 s');
  const w6 = setup(); shotQr(w6); const weak = await w6.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here, accuracy: 400 })); assert.equal(weak.status, 'review'); assert.equal(w6.data.get('schools/' + SCH + '/staffCheckins/' + weak.id).reason, 'gps-weak');
  const w7 = setup(); shotQr(w7); w7.tick(7 * 3600000); await rejects(w7.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here })), 'failed-precondition', /Check-in is open/);
  await rejects(call({ kind: 'sideways' }), 'invalid-argument'); await rejects(call({ method: 'face' }), 'invalid-argument'); await rejects(wb.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH' })), 'invalid-argument', /Location/); await rejects(call({ schoolId: 'a' }), 'invalid-argument');
  const list = await w.att.list(as('teach1', { schoolId: SCH })); assert.equal(list.checkins.length, 1); assert.equal(list.checkins[0].kind, 'in'); await rejects(w.att.list(as('teach2', { schoolId: SCH })), 'permission-denied');
});

test('ECO215, ECO221, ECO223 only schools whose plan includes the method may use it; a centre never can; a school that is stopped cannot', async () => {
  for (const [plan, ok] of [['light', false], ['starter', false], ['elite', true], ['growth', true]]) {
    const w = setup({ plan }); shotQr(w); const p = w.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here }));
    if (ok) assert.equal((await p).duplicate, false, plan); else await rejects(p, 'failed-precondition', /plan does not include QR/);
  }
  assert.equal(A.planAllows('elite', 129), true); assert.equal(A.planAllows('light', 129), false); assert.equal(A.planAllows('', 129), false); assert.equal(A.lowestPlan(129), 'elite');
  const w = setup(); shotQr(w); w.data.set('schools/' + SCH + '/billing/main', { plan: 'elite', status: 'suspended' }); await rejects(w.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here })), 'failed-precondition', /not active/);
  await rejects(setup().att.mark(as('teach1', { schoolId: 'ins-0123456789abcdef0123', kind: 'in', method: 'qr', ...here })), 'permission-denied'); await rejects(setup().att.mark(as('teach2', { schoolId: SCH, kind: 'in', method: 'qr', ...here })), 'permission-denied');
  const w2 = setup(); w2.data.delete('schools/' + SCH + '/settings/location'); await rejects(w2.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here })), 'failed-precondition', /location/);
});

test('ECO217, ECO218 selfie check-in needs a live small JPEG and the teacher\'s agreement, and is kept where only the owner side reads it', async () => {
  const w = setup(); const photo = 'data:image/jpeg;base64,' + Buffer.alloc(300, 1).toString('base64'); const d = { schoolId: SCH, kind: 'in', method: 'selfie', ...here };
  await rejects(w.att.mark(as('teach1', d)), 'invalid-argument', /selfie/); await rejects(w.att.mark(as('teach1', { ...d, selfie: 'data:image/png;base64,AAAA' })), 'invalid-argument'); await rejects(w.att.mark(as('teach1', { ...d, selfie: 'data:image/jpeg;base64,' + 'A'.repeat(41000) })), 'invalid-argument');
  await rejects(w.att.mark(as('teach1', { ...d, selfie: photo })), 'failed-precondition', /agree/i); assert.ok(![...w.data.keys()].some((k) => k.includes('staffSelfies')), 'nothing is kept without agreement');
  const r = await w.att.mark(as('teach1', { ...d, selfie: photo, consent: true, liveness: 'moved' })); assert.equal(r.duplicate, false); const s = w.data.get('schools/' + SCH + '/staffSelfies/' + r.id); assert.deepEqual(Object.keys(s).sort(), ['at', 'date', 'kind', 'liveness', 'photo', 'staffUid']); assert.ok(w.data.get('schools/' + SCH + '/staffCheckins/' + r.id));
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); assert.match(rules, /match \/staffSelfies\/\{docId\}[\s\S]{0,200}allow get: if sensitiveAuth\(schoolId\)/, 'the photo is readable by the owner side only');
  const w2 = setup(); w2.data.set('schools/' + SCH + '/settings/location', { ...w2.data.get('schools/' + SCH + '/settings/location'), selfieRequired: true }); shotQr(w2); await rejects(w2.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here })), 'invalid-argument', /selfie/);
});

test('ECO220 and ECO222 fingerprint follows a signed-event contract; without a registered reader the teacher gets the documented fallback', async () => {
  const w = setup(); const d = { schoolId: SCH, kind: 'in', method: 'fingerprint', ...here }; const sign = (secret, ev) => crypto.createHmac('sha256', secret).update(ev.deviceId + '|' + ev.templateId + '|' + ev.ts).digest('hex');
  await rejects(w.att.mark(as('teach1', { ...d, fingerprint: { deviceId: 'R1' } })), 'failed-precondition', /not available.*QR code or selfie/s); assert.match(A.FALLBACK, /by hand/);
  w.data.set('schools/' + SCH + '/biometricDevices/R1', { active: true, secret: 's3cret', map: { T1: 'teach1', T2: 'teach9' } });
  const ev = (o) => { const e = { deviceId: 'R1', templateId: 'T1', ts: T0, ...o }; e.sig = o && o.sig ? o.sig : sign('s3cret', e); return e; };
  await rejects(w.att.mark(as('teach1', { ...d, fingerprint: ev({ sig: 'f'.repeat(64) }) })), 'permission-denied'); await rejects(w.att.mark(as('teach1', { ...d, fingerprint: ev({ ts: T0 - 600000 }) })), 'permission-denied', /too old/);
  await rejects(w.att.mark(as('teach1', { ...d, fingerprint: ev({ templateId: 'T2' }) })), 'permission-denied', /does not belong/); await rejects(w.att.mark(as('teach1', { ...d, fingerprint: ev({ templateId: 'T3' }) })), 'permission-denied');
  const r = await w.att.mark(as('teach1', { ...d, fingerprint: ev({}) })); assert.equal(r.duplicate, false); assert.equal(w.data.get('schools/' + SCH + '/staffCheckins/' + r.id).method, 'fingerprint');
  w.data.set('schools/' + SCH + '/biometricDevices/R1', { active: false, secret: 's3cret', map: { T1: 'teach1' } }); await rejects(w.att.mark(as('teach1', { ...d, kind: 'out', fingerprint: ev({}) })), 'failed-precondition', /not available/);
  const light = setup({ plan: 'starter' }); light.data.set('schools/' + SCH + '/biometricDevices/R1', { active: true, secret: 's3cret', map: { T1: 'teach1' } }); await rejects(light.att.mark(as('teach1', { ...d, fingerprint: ev({}) })), 'failed-precondition', /plan does not include/);
});

test('ECO224 a teacher whose membership ended cannot check in or read check-ins', async () => {
  const w = setup(); shotQr(w); w.data.set('identityMemberships/teach1_' + SCH, { ...w.data.get('identityMemberships/teach1_' + SCH), status: 'ended', active: false }); w.data.set('schools/' + SCH + '/members/teach1', { role: 'teacher', active: false });
  await rejects(w.att.mark(as('teach1', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here })), 'permission-denied'); await rejects(w.att.list(as('teach1', { schoolId: SCH })), 'permission-denied');
});

test('ECO228 a change made offline is refused when the record moved on, when it is someone else\'s, or when the teacher left the place', async () => {
  assert.equal(R.staleCheck(5, 5).ok, true); assert.equal(R.staleCheck(4, 5).code, 'stale'); assert.equal(R.staleCheck(undefined, 0).code, 'invalid'); assert.equal(R.staleCheck(-1, 0).code, 'invalid');
  const w = setup(); const w1 = (o) => ({ key: 'k1', kind: 'calendarSettings', baseVersion: 0, value: { travelBufferMinutes: 45 }, ...o });
  let r = await w.rel.syncWrites(as('teach1', { writes: [w1({})] })); assert.equal(r.results[0].ok, true); const v = r.results[0].version;
  w.tick(1000); r = await w.rel.syncWrites(as('teach1', { writes: [w1({ key: 'k2', baseVersion: 0, value: { travelBufferMinutes: 10 } })] })); assert.equal(r.results[0].code, 'stale'); assert.equal(w.data.get('teacherCalendarSettings/teach1').travelBufferMinutes, 45, 'the newer value stands');
  r = await w.rel.syncWrites(as('teach1', { writes: [w1({ key: 'k3', baseVersion: v, value: { travelBufferMinutes: 20 } })] })); assert.equal(r.results[0].ok, true); assert.equal(w.data.get('teacherCalendarSettings/teach1').travelBufferMinutes, 20);
  r = await w.rel.syncWrites(as('teach1', { writes: [w1({ key: 'a', uid: 'teach2' }), w1({ key: 'b', scopeId: CEN2 }), w1({ key: 'c', kind: 'delete-everything' }), w1({ key: 'd', scopeId: CEN, baseVersion: w.data.get('teacherCalendarSettings/teach1').updatedAtMs })] }));
  assert.deepEqual(r.results.map((x) => x.code || 'ok'), ['not-allowed', 'not-allowed', 'invalid', 'ok']); assert.equal(r.applied, 1); assert.equal(r.refused, 3);
  w.data.set('identityMemberships/teach1_' + CEN, { ...w.data.get('identityMemberships/teach1_' + CEN), status: 'ended', active: false }); r = await w.rel.syncWrites(as('teach1', { writes: [w1({ key: 'z', scopeId: CEN })] })); assert.equal(r.results[0].code, 'not-allowed', 'queued while employed, sent after leaving');
  await rejects(w.rel.syncWrites(as('teach1', { writes: [] })), 'invalid-argument'); await rejects(w.rel.syncWrites(as('teach1', { writes: new Array(26).fill(w1({})) })), 'invalid-argument'); await rejects(w.rel.syncWrites({ data: { writes: [w1({})] } }), 'unauthenticated');
});

test('ECO233 a resource link opens only for someone who works at that place now, and only for that place\'s own files or an approved AZIZ host', async () => {
  const w = setup(); const open = (ref, extra) => w.rel.resourceOpen(as('teach1', { ref, ...extra }));
  assert.equal((await open('institutions/' + CEN + '/materials/notes-1.pdf')).ok, true); assert.equal((await open('schools/' + SCH + '/notices/N-1')).ok, true);
  await rejects(open('institutions/' + CEN2 + '/materials/notes-1.pdf'), 'permission-denied'); await rejects(open('institutions/' + TUI2 + '/files/a.pdf'), 'permission-denied');
  for (const bad of ['institutions/' + CEN + '/../' + CEN2 + '/materials/x', 'institutions/' + CEN + '/teachers/TC-1', 'teacherProfiles/teach2', 'http://azizschoolmanagementsystem.com/x', 'https://evil.example.com/x', 'https://user:pw@azizschoolmanagementsystem.com/x', 'javascript:alert(1)', '', 5, 'x'.repeat(400)]) await rejects(open(bad), 'invalid-argument');
  assert.equal((await open('https://firebasestorage.googleapis.com/v0/b/x/o/y', { scopeId: CEN })).ok, true); await rejects(open('https://firebasestorage.googleapis.com/v0/b/x/o/y', { scopeId: CEN2 }), 'permission-denied'); await rejects(open('https://firebasestorage.googleapis.com/v0/b/x/o/y'), 'permission-denied');
  w.data.set('identityMemberships/teach1_' + CEN, { ...w.data.get('identityMemberships/teach1_' + CEN), status: 'ended', active: false }); await rejects(open('institutions/' + CEN + '/materials/notes-1.pdf'), 'permission-denied', /access/);
});

test('wiring: every new function is exported, institution names go through the gateway, new rate limits exist, and no new browser rule was added', () => {
  const idx = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const gate = readFileSync(new URL('../functions/gate.js', import.meta.url), 'utf8');
  const names = ['teacherEarnings', 'teacherEarningsExport', 'teacherPassport', 'teacherPassportShare', 'passportVerify', 'teacherPortfolioConsent', 'institutionTeacherPortfolio', 'teacherCertRequest', 'institutionCertRequestList', 'institutionCertRequestDecide', 'schoolCertRequestList', 'schoolCertRequestDecide', 'teacherDeviceScope', 'teacherAttendanceMark', 'teacherAttendanceList', 'teacherSyncWrites', 'teacherResourceOpen'];
  for (const n of names) assert.match(idx, new RegExp('exports\\.' + n + ' = onCall'), n);
  const gw = /institution\(\?!Api\)\[A-Z\]/; assert.match(idx, gw); for (const n of names.filter((x) => x.startsWith('institution'))) assert.match(n, /^institution(?!Api)[A-Z]/);
  for (const b of ['teacher-earnings', 'passport-share', 'passport-verify', 'teacher-cert-request', 'teacher-device', 'teacher-attendance', 'teacher-sync']) assert.match(gate, new RegExp("'" + b + "':"), b);
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); for (const c of ['passportShares', 'teacherPortfolioConsent', 'employmentCertRequests', 'biometricDevices']) assert.ok(!rules.includes(c), c + ' has no browser rule');
});
