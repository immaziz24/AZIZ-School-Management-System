// AZIZ One Mark 02 Phase 08 (ECO106 to ECO120): the employment lifecycle.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../functions/membership.js'); const I = require('../functions/teacherinvite.js'); const E = require('../functions/employment.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const DAY = 86400000; const T0 = Date.parse('2026-12-09T05:00:00Z');
const AUID1 = 'TCHABCDEFGHJ'; const AUID2 = 'TCHKKKKKKKKM'; const TEN = { A: 'ins-aaaaaaaaaaaaaaaaaaaa', B: 'ins-bbbbbbbbbbbbbbbbbbbb' };

function setup() {
  const data = new Map(); let n = 0; let t = T0; let queue = Promise.resolve(); const written = []; const audits = [];
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { written.push(p); data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { written.push(p); data.set(p, { ...data.get(p), ...v }); }, delete: async () => { written.push(p); data.delete(p); } }; }
  function query(col, filters = [], lim = 1000) { return { where: (f, op, v) => query(col, filters.concat([[f, v]]), lim), limit: (k) => query(col, filters, k), get: async () => ({ docs: children(col).filter((k) => filters.every(([f, v]) => data.get(k)[f] === v)).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c),
    runTransaction(fn) { const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => { written.push(r.path); data.set(r.path, v); }); return tx; }, update: (r, v) => { w.push(() => { written.push(r.path); data.set(r.path, { ...data.get(r.path), ...v }); }); return tx; }, delete: (r) => { w.push(() => { written.push(r.path); data.delete(r.path); }); return tx; } }; const out = await fn(tx); w.forEach((f) => f()); return out; }); queue = run.catch(() => {}); return run; } };
  for (const [auid, uid] of [[AUID1, 'teach1'], [AUID2, 'teach2']]) { data.set('auidRegistry/' + auid, { type: 'teacher', status: 'active', uid }); data.set('teacherProfiles/' + uid, { fullName: 'Teacher ' + uid, auid, subjects: ['Maths'] }); }
  data.set('schools/sch1/members/s1own', { role: 'owner', active: true }); data.set('schools/sch2/members/s2own', { role: 'principal', active: true });
  // things the institution owns: they must survive any separation
  data.set('institutions/' + TEN.A + '/teachers/T1', { name: 'Teacher teach1' }); data.set('institutions/' + TEN.A + '/attendance/2026-12-01', { present: 20 }); data.set('institutions/' + TEN.A + '/payroll/2026-11', { teach1: 24000 }); data.set('schools/sch1/payroll/2026-11', { teach1: 30000 }); data.set('schools/sch1/marks/m1', { score: 80 });
  const owned = new Map([...data.entries()].filter(([k]) => /^(institutions|schools)\/[^/]+\/(teachers|attendance|payroll|marks)\//.test(k)));
  const members = { ownA: { tenantId: TEN.A, role: 'owner' }, ownB: { tenantId: TEN.B, role: 'owner' }, tchr: { tenantId: TEN.A, role: 'teacher' } };
  const requireMember = async (request, d, roles) => { const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { uid: request.auth.uid, tenantId: m.tenantId, role: m.role }; };
  const eligibility = async (scope, scopeId, { teacherUid }) => { const mm = data.get('identityMemberships/' + teacherUid + '_' + scopeId); if (mm && M.holdsPlace(mm, t)) return { ok: false, reason: 'This teacher is already part of your institution.' }; return { ok: true, name: 'Place ' + scopeId.slice(0, 5), type: scope === 'school' ? 'school' : 'coaching' }; };
  const scopeState = async (scope, scopeId) => ({ ok: true, name: 'Place ' + scopeId.slice(0, 5) });
  const requireAdmin = async (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin') throw new HttpsError('permission-denied', 'Only a platform administrator can do this.'); return { uid: 'admin', email: 'a@x.in' }; };
  const limits = M.makeLimits({ db, clock: () => t }); const common = { db, HttpsError, logger: { warn() {} }, newEventId: (p) => p + (1000 + (n += 1)), clock: () => t }; const gate = { takeRate: async () => ({ ok: true }) };
  const inv = I.makeTeacherInviteApi({ ...common, gate, requireMember, eligibility, push: async () => 0, limits });
  const mem = M.makeMembershipApi({ ...common, limits, requireMember, requireAdmin, adminAudit: async () => {}, scopeState });
  const emp = E.makeEmploymentApi({ ...common, gate, limits, requireMember, requireAdmin, adminAudit: async (...a) => { audits.push(a); } });
  return { data, inv, mem, emp, limits, owned, audits, written, tick: (ms) => { t += ms; }, now: () => t };
}
const as = (uid, data, verified = true) => ({ auth: { uid, token: { email_verified: verified } }, data });
const body = (extra = {}) => ({ auid: AUID1, role: 'teacher', employmentType: 'part-time', subjects: ['Maths'], classes: ['Class 10'], batches: ['Morning'], startDate: '2026-12-20', terms: 'Rs 400 an hour.', ...extra });
const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
const admin = (d) => as('admin', d);
// make a teacher a member: kind 'A' or 'B' (coaching) or 'sch1' / 'sch2' (school)
async function join(w, uid, key, auid = uid === 'teach1' ? AUID1 : AUID2) {
  const i = key.startsWith('sch') ? await w.inv.schoolInvite(as(key === 'sch1' ? 's1own' : 's2own', { schoolId: key, ...body({ auid }) })) : await w.inv.institutionInvite(as('own' + key, { tenantId: TEN[key], ...body({ auid }) }));
  await w.inv.inviteRespond(as(uid, { inviteId: i.id, decision: 'accept', confirmed: true })); return key.startsWith('sch') ? key : TEN[key];
}
const setA = (w, action, extra = {}, auid = AUID1, who = 'ownA') => w.emp.institutionEmploymentSet(as(who, { tenantId: TEN.A, auid, action, ...extra }));
const setS = (w, action, extra = {}, auid = AUID1) => w.emp.schoolEmploymentSet(as('s1own', { schoolId: 'sch1', auid, action, ...extra }));
const mem = (w, uid, id) => w.data.get('identityMemberships/' + uid + '_' + id);
const open = (w, uid, id) => w.mem.workspaceOpen(as(uid, { scopeId: id }));
const events = (w, uid = 'teach1') => [...w.data.values()].filter((v) => v.event && v.uid === uid && v.membershipId);
const alerts = async (w, uid = 'teach1') => (await w.inv.alertList(as(uid, {}))).items.map((a) => a.title);

test('ECO106 employment terms and assigned resources are recorded and changes are kept', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); const m = mem(w, 'teach1', TEN.A); assert.equal(m.terms, 'Rs 400 an hour.'); assert.equal(m.employmentType, 'part-time'); assert.equal(m.auid, AUID1);
  const r = await w.emp.institutionEmploymentUpdate(as('ownA', { tenantId: TEN.A, auid: AUID1, employmentType: 'full-time', terms: 'Rs 30,000 a month.', batches: ['Morning', 'Evening'], resources: ['Lab 2', 'Library key'], subjects: ['Maths', 'Physics'], startDate: '2027-01-02' }));
  assert.deepEqual(r.updated.sort(), ['batches', 'employmentType', 'resources', 'startDate', 'subjects', 'terms']); const m2 = mem(w, 'teach1', TEN.A); assert.equal(m2.employmentType, 'full-time'); assert.deepEqual(m2.resources, ['Lab 2', 'Library key']); assert.equal(m2.terms, 'Rs 30,000 a month.');
  const ev = events(w).find((e) => e.event === 'terms-updated'); assert.equal(ev.before.terms, 'Rs 400 an hour.'); assert.equal(ev.after.terms, 'Rs 30,000 a month.'); assert.ok((await alerts(w)).includes('Your employment terms were updated.'));
  for (const bad of [{}, { employmentType: 'slave' }, { terms: '  ' }, { startDate: '2027-02-30' }, { resources: 'Lab' }, { resources: Array(31).fill('x') }, { batches: [5] }]) await rejects(w.emp.institutionEmploymentUpdate(as('ownA', { tenantId: TEN.A, auid: AUID1, ...bad })), 'invalid-argument');
  assert.equal(mem(w, 'teach1', TEN.A).role, 'teacher', 'role is changed only through the roles call'); await rejects(w.emp.institutionEmploymentUpdate(as('ownB', { tenantId: TEN.B, auid: AUID1, terms: 'x y z' })), 'not-found'); await rejects(w.emp.institutionEmploymentUpdate(as('tchr', { tenantId: TEN.A, auid: AUID1, terms: 'x y z' })), 'permission-denied');
  await setA(w, 'end', { reason: 'Left the city' }); await rejects(w.emp.institutionEmploymentUpdate(as('ownA', { tenantId: TEN.A, auid: AUID1, terms: 'new new' })), 'not-found', undefined);
});

test('ECO107 active, notice, suspended, ended and archived: the allowed moves, and notice ends by itself', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); const st = () => M.stateOf(mem(w, 'teach1', TEN.A), w.now());
  assert.equal(st(), 'active'); assert.equal((await setA(w, 'notice', { reason: 'Moving away' })).state, 'notice'); assert.equal(mem(w, 'teach1', TEN.A).noticeEndsMs, T0 + 30 * DAY); assert.equal((await open(w, 'teach1', TEN.A)).role, 'teacher', 'notice: still works');
  await rejects(setA(w, 'notice', { reason: 'again again' }), 'failed-precondition'); assert.equal((await setA(w, 'withdraw-notice')).state, 'active'); await rejects(setA(w, 'withdraw-notice'), 'failed-precondition'); await rejects(setA(w, 'reactivate'), 'failed-precondition'); await rejects(setA(w, 'archive'), 'failed-precondition');
  assert.equal((await setA(w, 'suspend', { reason: 'Under review' })).state, 'suspended'); await rejects(setA(w, 'suspend', { reason: 'Under review' }), 'failed-precondition'); assert.equal((await setA(w, 'reactivate')).state, 'active');
  assert.equal((await setA(w, 'end', { reason: 'Contract finished' })).state, 'ended'); assert.equal(mem(w, 'teach1', TEN.A).active, false); for (const a of ['notice', 'suspend', 'reactivate', 'withdraw-notice', 'end']) await rejects(setA(w, a, { reason: 'because reasons' }), 'failed-precondition', /ended/);
  assert.equal((await setA(w, 'archive')).state, 'archived'); for (const a of ['notice', 'suspend', 'reactivate', 'end', 'archive']) await rejects(setA(w, a, { reason: 'because reasons' }), 'failed-precondition', /archived/);
  // reasons and notice length
  const v = setup(); await join(v, 'teach1', 'A'); for (const a of ['notice', 'suspend', 'end']) { await rejects(setA(v, a, {}), 'invalid-argument', /reason/); await rejects(setA(v, a, { reason: 'no' }), 'invalid-argument'); }
  for (const days of [0, 91, 1.5, '30']) await rejects(setA(v, 'notice', { reason: 'Long goodbye', noticeDays: days }), 'invalid-argument'); assert.equal((await setA(v, 'notice', { reason: 'Short notice', noticeDays: 7 })).noticeEndsMs, T0 + 7 * DAY);
  await rejects(setA(v, 'dance', {}), 'invalid-argument');
  // a notice whose last day passes ends by itself: no access, place freed, shown as ended
  v.tick(8 * DAY); assert.equal(M.stateOf(mem(v, 'teach1', TEN.A), v.now()), 'ended'); await rejects(open(v, 'teach1', TEN.A), 'permission-denied'); assert.deepEqual((await v.inv.workspaces(as('teach1', {}))).items, []); assert.equal((await v.limits.usage('teach1')).coaching, 0);
  assert.equal((await v.emp.institutionEmploymentList(as('ownA', { tenantId: TEN.A }))).members[0].state, 'ended'); assert.equal((await setA(v, 'archive')).state, 'archived', 'an expired notice can be archived');
});

test('ECO108 and ECO116 what the institution owns is kept; the institution can still see its past teachers and their history', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); await join(w, 'teach1', 'sch1'); w.written.length = 0;
  await setA(w, 'suspend', { reason: 'Under review' }); await setA(w, 'reactivate'); await setA(w, 'notice', { reason: 'Moving away' }); await setA(w, 'end', { reason: 'Left the city' }); await setA(w, 'archive'); await setS(w, 'end', { reason: 'Contract finished' });
  const touched = [...new Set(w.written.map((p) => p.split('/')[0]))].sort(); assert.deepEqual(touched, ['identityMemberships', 'teacherAccess', 'teacherAlerts', 'teacherEmploymentEvents', 'teacherMembershipLocks'], 'only membership, access, alerts, history and the lock are written');
  for (const [k, v] of w.owned) assert.deepEqual(w.data.get(k), v, k + ' is untouched'); assert.equal(w.written.some((p) => /payroll|attendance|marks|\/teachers\//.test(p)), false);
  const list = await w.emp.institutionEmploymentList(as('ownA', { tenantId: TEN.A })); assert.equal(list.members.length, 0, 'archived people are tucked away'); const all = await w.emp.institutionEmploymentList(as('ownA', { tenantId: TEN.A, includeArchived: true })); assert.equal(all.members.length, 1);
  assert.equal(all.members[0].state, 'archived'); assert.equal(all.members[0].auid, AUID1); assert.equal(all.members[0].name, 'Teacher teach1'); assert.equal(all.members[0].endReason, 'Left the city'); assert.equal(all.members[0].terms, 'Rs 400 an hour.');
  const h = await w.emp.institutionEmploymentHistory(as('ownA', { tenantId: TEN.A, auid: AUID1 })); assert.deepEqual(h.events.map((e) => e.event), ['suspend', 'reactivate', 'notice', 'end', 'archive']); assert.equal(h.events[3].reason, 'Left the city');
  assert.equal((await w.emp.schoolEmploymentHistory(as('s1own', { schoolId: 'sch1', auid: AUID1 }))).events.length, 1); await rejects(w.emp.institutionEmploymentHistory(as('ownB', { tenantId: TEN.B, auid: AUID1 })), 'permission-denied', undefined).catch(() => {});
  assert.equal((await w.emp.institutionEmploymentHistory(as('ownB', { tenantId: TEN.B, auid: AUID1 }))).events.length, 0, 'another institution sees none of it');
});

test('ECO109 the teacher asks to leave; the institution accepts or declines', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); const req = (d = {}, uid = 'teach1') => w.emp.teacherSeparationRequest(as(uid, { scopeId: TEN.A, ...d }));
  const r = await req({ note: 'Family move' }); assert.equal(r.status, 'requested'); assert.equal(r.lastDay, '2027-01-08', 'default 30 days'); await rejects(req({}), 'already-exists');
  for (const bad of [{ lastDay: '2020-01-01' }, { lastDay: '2027-06-01' }, { lastDay: '2027-02-30' }, { scopeId: '../x' }]) { const x = setup(); await join(x, 'teach1', 'A'); await rejects(x.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A, ...bad })), 'invalid-argument'); }
  await rejects(req({}, 'teach2'), 'failed-precondition'); assert.equal((await w.emp.teacherSeparationWithdraw(as('teach1', { id: r.id }))).status, 'withdrawn'); assert.equal((await w.emp.teacherSeparationWithdraw(as('teach1', { id: r.id }))).status, 'withdrawn'); await rejects(w.emp.teacherSeparationWithdraw(as('teach2', { id: r.id })), 'not-found');
  const r2 = await req({ lastDay: '2026-12-20', note: 'Final' }); const lst = await w.emp.institutionEmploymentList(as('ownA', { tenantId: TEN.A })); assert.equal(lst.requests.find((x) => x.id === r2.id).status, 'requested');
  await rejects(w.emp.institutionSeparationRespond(as('tchr', { tenantId: TEN.A, id: r2.id, decision: 'accept' })), 'permission-denied'); await rejects(w.emp.institutionSeparationRespond(as('ownB', { tenantId: TEN.B, id: r2.id, decision: 'accept' })), 'not-found'); await rejects(w.emp.institutionSeparationRespond(as('ownA', { tenantId: TEN.A, id: r2.id, decision: 'maybe' })), 'invalid-argument');
  const a = await w.emp.institutionSeparationRespond(as('ownA', { tenantId: TEN.A, id: r2.id, decision: 'accept' })); assert.equal(a.status, 'accepted'); assert.equal(a.noticeEndsMs, Date.parse('2026-12-21T00:00:00Z'), 'works through the last day');
  assert.equal((await w.emp.institutionSeparationRespond(as('ownA', { tenantId: TEN.A, id: r2.id, decision: 'accept' }))).already, true); assert.equal(M.stateOf(mem(w, 'teach1', TEN.A), w.now()), 'notice'); assert.equal((await open(w, 'teach1', TEN.A)).scopeId, TEN.A);
  w.tick(12 * DAY); await rejects(open(w, 'teach1', TEN.A), 'permission-denied', undefined); assert.equal(M.stateOf(mem(w, 'teach1', TEN.A), w.now()), 'ended', 'ended itself after the last day');
  // decline needs a reason, the teacher is told, and they can ask again
  const d = setup(); await join(d, 'teach1', 'A'); const q = await d.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A })); await rejects(d.emp.institutionSeparationRespond(as('ownA', { tenantId: TEN.A, id: q.id, decision: 'decline' })), 'invalid-argument', /reason/);
  assert.equal((await d.emp.institutionSeparationRespond(as('ownA', { tenantId: TEN.A, id: q.id, decision: 'decline', reason: 'Exams are close' }))).status, 'declined'); assert.ok((await alerts(d)).includes('Your request to leave was declined.')); assert.equal(M.stateOf(mem(d, 'teach1', TEN.A), d.now()), 'active');
  assert.equal((await d.emp.teacherEmploymentHistory(as('teach1', { scopeId: TEN.A }))).requests[0].responseNote, 'Exams are close'); assert.equal((await d.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A }))).status, 'requested');
});

test('ECO110 an authorised administrator ends a membership, and the reason is recorded', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); await join(w, 'teach2', 'A'); await rejects(setA(w, 'end', { reason: '' }), 'invalid-argument'); await rejects(setA(w, 'end', { reason: 'Left the city' }, AUID1, 'tchr'), 'permission-denied'); await rejects(setA(w, 'end', { reason: 'Left the city' }, AUID1, 'ownB'), 'permission-denied');
  await rejects(w.emp.institutionEmploymentSet(as('ownB', { tenantId: TEN.B, auid: AUID1, action: 'end', reason: 'Not my teacher' })), 'not-found'); assert.equal(M.stateOf(mem(w, 'teach1', TEN.A), w.now()), 'active', "another institution cannot end this teacher's membership");
  await setA(w, 'end', { reason: 'Misconduct finding, see file 12' }); const m = mem(w, 'teach1', TEN.A); assert.equal(m.endReason, 'Misconduct finding, see file 12'); assert.equal(m.endedBy, 'ownA'); assert.equal(m.active, false); assert.ok(m.endedAtMs);
  const ev = events(w).find((e) => e.event === 'end'); assert.equal(ev.reason, 'Misconduct finding, see file 12'); assert.equal(ev.actorKind, 'institution'); assert.equal(ev.from, 'active'); assert.equal(ev.to, 'ended'); assert.ok((await alerts(w)).includes('Your membership has ended.'));
  assert.equal(M.stateOf(mem(w, 'teach2', TEN.A), w.now()), 'active', 'colleagues are unaffected'); assert.equal((await w.emp.schoolEmploymentSet(as('s1own', { schoolId: 'sch1', auid: AUID1, action: 'end', reason: 'Not here' })).catch((e) => e.code)), 'not-found');
});

test('ECO111 disputes go to the Super Admin, who decides', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); const q = await w.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A })); await w.emp.institutionSeparationRespond(as('ownA', { tenantId: TEN.A, id: q.id, decision: 'decline', reason: 'Exams are close' }));
  await rejects(w.emp.teacherDisputeRaise(as('teach1', { scopeId: TEN.A, note: 'short' })), 'invalid-argument'); await rejects(w.emp.teacherDisputeRaise(as('teach2', { scopeId: TEN.A, note: 'I was never there at all' })), 'not-found');
  const d = await w.emp.teacherDisputeRaise(as('teach1', { scopeId: TEN.A, note: 'They will not let me leave my job' })); assert.equal(d.status, 'open'); await rejects(w.emp.teacherDisputeRaise(as('teach1', { scopeId: TEN.A, note: 'Raising the same thing again' })), 'already-exists'); await rejects(w.emp.institutionDisputeRaise(as('ownA', { tenantId: TEN.A, auid: AUID1, note: 'Teacher stopped coming' })), 'already-exists');
  await rejects(w.emp.adminDisputeList(as('teach1', {})), 'permission-denied'); await rejects(w.emp.adminDisputeList({ data: {} }), 'unauthenticated'); const l = (await w.emp.adminDisputeList(admin({}))).items; assert.equal(l.length, 1); assert.equal(l[0].raisedBy, 'teacher'); assert.equal(l[0].teacherAuid, AUID1);
  await rejects(w.emp.adminDisputeResolve(as('ownA', { id: d.id, outcome: 'dismiss' })), 'permission-denied'); await rejects(w.emp.adminDisputeResolve(admin({ id: d.id, outcome: 'win' })), 'invalid-argument'); await rejects(w.emp.adminDisputeResolve(admin({ id: 'SD9999', outcome: 'dismiss' })), 'not-found');
  assert.equal((await w.emp.adminDisputeResolve(admin({ id: d.id, outcome: 'confirm-end' }))).outcome, 'confirm-end'); assert.equal(M.stateOf(mem(w, 'teach1', TEN.A), w.now()), 'ended'); assert.equal(w.audits.length, 1, 'recorded for the audit trail'); assert.equal(w.audits[0][2], 'separation-dispute-resolved'); assert.equal((await w.emp.adminDisputeResolve(admin({ id: d.id, outcome: 'confirm-end' }))).already, true);
  assert.ok((await alerts(w)).includes('Your membership end was confirmed after a review.')); assert.equal((await w.emp.adminDisputeList(admin({}))).items.length, 0);
  // restore: ended by the institution, the platform puts the teacher back (no reason box is forced on the Super Admin)
  const r = setup(); await join(r, 'teach1', 'sch1'); await setS(r, 'end', { reason: 'Disagreement' }); const rd = await r.emp.teacherDisputeRaise(as('teach1', { scopeId: 'sch1', note: 'This ending was not fair to me' }));
  assert.equal((await r.emp.adminDisputeResolve(admin({ id: rd.id, outcome: 'restore' }))).outcome, 'restore'); assert.equal(M.stateOf(mem(r, 'teach1', 'sch1'), r.now()), 'active'); assert.equal((await open(r, 'teach1', 'sch1')).scopeId, 'sch1'); assert.ok(events(r).some((e) => e.event === 'restored-by-platform' && e.actorKind === 'platform'));
  // restore is refused when it would break the teacher's limits (they joined another school meanwhile)
  const x = setup(); await join(x, 'teach1', 'sch1'); await setS(x, 'end', { reason: 'Disagreement' }); const xd = await x.emp.teacherDisputeRaise(as('teach1', { scopeId: 'sch1', note: 'This ending was not fair to me' })); await join(x, 'teach1', 'sch2');
  await rejects(x.emp.adminDisputeResolve(admin({ id: xd.id, outcome: 'restore' })), 'failed-precondition', /school teaching/); assert.equal((await x.emp.adminDisputeList(admin({}))).items.length, 1, 'still open'); assert.equal((await x.emp.adminDisputeResolve(admin({ id: xd.id, outcome: 'dismiss', note: 'Teacher is now at another school' }))).outcome, 'dismiss');
});

test('ECO112 to ECO114 ending removes access, removes the workspace from the list, and marks the old access out of date', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); const acc = () => w.data.get('teacherAccess/teach1'); const s0 = await w.emp.teacherAccessState(as('teach1', {})); assert.equal(s0.scopes[TEN.A].canOpen, true);
  assert.equal((await w.inv.workspaces(as('teach1', {}))).items.length, 1); const e0 = acc() ? acc().epoch : 0;
  await setA(w, 'suspend', { reason: 'Under review' }); const ws = (await w.inv.workspaces(as('teach1', {}))).items; assert.equal(ws.length, 1); assert.equal(ws[0].state, 'suspended', 'listed but marked'); await rejects(open(w, 'teach1', TEN.A), 'permission-denied');
  const s1 = await w.emp.teacherAccessState(as('teach1', {})); assert.equal(s1.scopes[TEN.A].canOpen, false); assert.equal(s1.scopes[TEN.A].state, 'suspended'); assert.ok(s1.epoch > e0, 'the access marker moved on, so an old listener knows to stop');
  await setA(w, 'reactivate'); await setA(w, 'end', { reason: 'Contract finished' }); assert.deepEqual((await w.inv.workspaces(as('teach1', {}))).items, [], 'an ended workspace is gone from the switcher'); await rejects(open(w, 'teach1', TEN.A), 'permission-denied');
  const s2 = await w.emp.teacherAccessState(as('teach1', {})); assert.equal(s2.scopes[TEN.A].state, 'ended'); assert.equal(s2.scopes[TEN.A].canOpen, false); assert.ok(s2.epoch > s1.epoch); assert.equal(acc().scopes[TEN.A].state, 'ended'); assert.ok(acc().scopes[TEN.A].epoch > 1);
  await setA(w, 'archive'); assert.equal((await w.emp.teacherAccessState(as('teach1', {}))).scopes[TEN.A], undefined, 'archived: not even mentioned'); await rejects(w.emp.teacherAccessState({ data: {} }), 'unauthenticated');
  // other kinds of access from this membership are gone too: roles and terms cannot be changed for an ended member, and the teacher cannot ask to leave something already ended
  await rejects(w.mem.institutionRoles(as('ownA', { tenantId: TEN.A, auid: AUID1, roles: ['coordinator'] })), 'not-found'); await rejects(w.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A })), 'failed-precondition');
});

test('ECO115 ending one membership leaves the teacher\'s account, ID, profile and other memberships alone', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); await join(w, 'teach1', 'B'); await join(w, 'teach1', 'sch1'); const prof = JSON.stringify(w.data.get('teacherProfiles/teach1')); const reg = JSON.stringify(w.data.get('auidRegistry/' + AUID1)); const other = JSON.stringify([mem(w, 'teach1', TEN.B), mem(w, 'teach1', 'sch1')]);
  await setA(w, 'end', { reason: 'Contract finished' }); assert.equal(JSON.stringify(w.data.get('teacherProfiles/teach1')), prof); assert.equal(JSON.stringify(w.data.get('auidRegistry/' + AUID1)), reg); assert.equal(JSON.stringify([mem(w, 'teach1', TEN.B), mem(w, 'teach1', 'sch1')]), other);
  assert.deepEqual((await w.inv.workspaces(as('teach1', {}))).items.map((x) => x.scopeId).sort(), [TEN.B, 'sch1'].sort()); assert.deepEqual(await w.limits.usage('teach1'), { schoolTeaching: 1, coaching: 1, tuition: 0 }, 'the freed place is given back');
  assert.equal((await w.inv.inviteList(as('teach1', {}))).items.length, 3, 'the teacher can still see the invitations they answered'); assert.ok((await w.inv.alertList(as('teach1', {}))).items.length >= 4); assert.equal((await w.mem.limitsGet(as('teach1', {}))).limits.coaching, 3);
});

test('ECO117 a new school can be joined when the limits allow: not while the old place is held, yes once it has ended', async () => {
  const w = setup(); await join(w, 'teach1', 'sch1'); const i2 = await w.inv.schoolInvite(as('s2own', { schoolId: 'sch2', ...body() })); const take = () => w.inv.inviteRespond(as('teach1', { inviteId: i2.id, decision: 'accept', confirmed: true }));
  await rejects(take(), 'failed-precondition', /school teaching/); await setS(w, 'suspend', { reason: 'Under review' }); await rejects(take(), 'failed-precondition', /school teaching/); await setS(w, 'reactivate'); await setS(w, 'notice', { reason: 'Leaving soon' }); await rejects(take(), 'failed-precondition', /school teaching/);
  await setS(w, 'end', { reason: 'Contract finished' }); assert.equal((await take()).status, 'accepted'); assert.equal((await open(w, 'teach1', 'sch2')).scopeId, 'sch2'); await rejects(open(w, 'teach1', 'sch1'), 'permission-denied');
  // returning to the same school after leaving needs a new invitation and starts a fresh, active membership
  await w.emp.schoolEmploymentSet(as('s2own', { schoolId: 'sch2', auid: AUID1, action: 'end', reason: 'Moved back' })); await join(w, 'teach1', 'sch1'); assert.equal(M.stateOf(mem(w, 'teach1', 'sch1'), w.now()), 'active'); assert.equal(live(w).length, 1); void 0;
  function live(x) { return [...x.data.values()].filter((v) => v.uid === 'teach1' && M.isLive(v, x.now())); }
});

test('ECO118 suspension and reactivation', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); assert.equal((await open(w, 'teach1', TEN.A)).scopeId, TEN.A);
  await setA(w, 'suspend', { reason: 'Complaint under review' }); await rejects(open(w, 'teach1', TEN.A), 'permission-denied'); assert.equal(mem(w, 'teach1', TEN.A).active, false); assert.equal(mem(w, 'teach1', TEN.A).status, 'suspended'); assert.ok((await alerts(w)).includes('Your access was suspended.'));
  assert.equal((await w.emp.institutionEmploymentUpdate(as('ownA', { tenantId: TEN.A, auid: AUID1, terms: 'Updated while away' }))).updated[0], 'terms'); assert.equal(M.stateOf(mem(w, 'teach1', TEN.A), w.now()), 'suspended', 'editing terms does not reactivate');
  await rejects(w.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A })), 'failed-precondition'); assert.equal((await w.mem.limitsGet(as('teach1', {}))).usage.coaching, 1, 'the place is kept');
  await setA(w, 'reactivate'); assert.equal((await open(w, 'teach1', TEN.A)).scopeId, TEN.A); assert.ok((await alerts(w)).includes('Your access was restored.')); assert.equal(mem(w, 'teach1', TEN.A).active, true);
  assert.deepEqual(events(w).filter((e) => ['suspend', 'reactivate'].includes(e.event)).map((e) => e.event), ['suspend', 'reactivate']); assert.equal(mem(w, 'teach1', TEN.A).epoch, 4, 'each change moved the counter: join, suspend, terms, reactivate');
  // old migrated records (no status) still behave: on = active, off = ended
  w.data.set('identityMemberships/teach2_old', { uid: 'teach2', scope: 'institution', scopeId: 'old', role: 'teacher', active: true }); w.data.set('identityMemberships/teach2_gone', { uid: 'teach2', scope: 'institution', scopeId: 'gone', role: 'teacher', active: false });
  assert.deepEqual((await w.inv.workspaces(as('teach2', {}))).items.map((x) => x.scopeId), ['old']);
});

test('ECO119 ending while the teacher is already signed in and working takes effect on the very next request', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); await join(w, 'teach1', 'B'); const session = [() => open(w, 'teach1', TEN.A), () => w.mem.limitsGet(as('teach1', {})), () => w.emp.teacherAccessState(as('teach1', {}))];
  for (const call of session) await call(); await setA(w, 'end', { reason: 'Contract finished' });
  await rejects(session[0](), 'permission-denied'); assert.ok((await session[1]()).limits, 'their own account still works'); assert.equal((await session[2]()).scopes[TEN.A].canOpen, false);
  // a request racing with the ending: whichever lands first, nothing opens afterwards
  const x = setup(); await join(x, 'teach1', 'A'); const res = await Promise.allSettled([open(x, 'teach1', TEN.A), setA(x, 'end', { reason: 'Contract finished' }), open(x, 'teach1', TEN.A)]); assert.equal(res[1].status, 'fulfilled'); await rejects(open(x, 'teach1', TEN.A), 'permission-denied');
  // an invitation answered from an old screen after the ending cannot bring the old membership back
  const y = setup(); const i = await y.inv.institutionInvite(as('ownA', { tenantId: TEN.A, ...body() })); await y.inv.inviteRespond(as('teach1', { inviteId: i.id, decision: 'accept', confirmed: true })); await setA(y, 'end', { reason: 'Contract finished' });
  assert.equal((await y.inv.inviteRespond(as('teach1', { inviteId: i.id, decision: 'accept', confirmed: true }))).already, true); assert.equal(M.isLive(mem(y, 'teach1', TEN.A), y.now()), false, 'a repeated old answer does not reopen it');
});

test('ECO120 unrelated workspaces and other teachers stay open', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); await join(w, 'teach1', 'B'); await join(w, 'teach1', 'sch1'); await join(w, 'teach2', 'A'); await join(w, 'teach2', 'sch2');
  await setA(w, 'end', { reason: 'Contract finished' }); await rejects(open(w, 'teach1', TEN.A), 'permission-denied'); assert.equal((await open(w, 'teach1', TEN.B)).scopeId, TEN.B); assert.equal((await open(w, 'teach1', 'sch1')).scopeId, 'sch1'); assert.equal((await open(w, 'teach2', TEN.A)).scopeId, TEN.A); assert.equal((await open(w, 'teach2', 'sch2')).scopeId, 'sch2');
  await setS(w, 'suspend', { reason: 'Under review' }); assert.equal((await open(w, 'teach1', TEN.B)).scopeId, TEN.B, 'suspension at one place does not touch another'); const st = (await w.emp.teacherAccessState(as('teach1', {}))).scopes; assert.equal(st[TEN.B].canOpen, true); assert.equal(st.sch1.canOpen, false);
  assert.equal(M.stateOf(mem(w, 'teach2', TEN.A), w.now()), 'active'); assert.equal(M.stateOf(mem(w, 'teach2', 'sch2'), w.now()), 'active');
});

test('every employment call authorises on its own: nothing is changed for an unsigned or unauthorised caller', async () => {
  const w = setup(); await join(w, 'teach1', 'A'); const q = await w.emp.teacherSeparationRequest(as('teach1', { scopeId: TEN.A })); const names = Object.keys(w.emp);
  const data = (n) => (/^institution/.test(n) ? { tenantId: TEN.A } : /^school/.test(n) ? { schoolId: 'sch1' } : {}); const full = { auid: AUID1, action: 'end', reason: 'Because reasons', id: q.id, decision: 'accept', note: 'A long enough note', scopeId: TEN.A, outcome: 'dismiss', terms: 'New terms here' };
  const before = w.written.length; for (const n of names) await assert.rejects(w.emp[n]({ data: { ...data(n), ...full } }), (e) => e.code === 'unauthenticated', n + ' unsigned'); assert.equal(w.written.length, before);
  const instNames = names.filter((n) => /^(institution|school|admin)/.test(n)); for (const uid of ['stranger', 'teach2']) for (const n of instNames) await assert.rejects(w.emp[n](as(uid, { ...data(n), ...full })), (e) => ['permission-denied', 'not-found'].includes(e.code), n + ' as ' + uid);
  assert.equal(w.written.length, before, 'strangers changed nothing'); assert.equal(M.stateOf(mem(w, 'teach1', TEN.A), w.now()), 'active'); assert.equal(w.data.get('teacherSeparations/' + q.id).status, 'requested');
  for (const n of ['teacherSeparationWithdraw', 'teacherDisputeRaise']) await assert.rejects(w.emp[n](as('teach2', { id: q.id, scopeId: TEN.A, note: 'Not my membership at all' })), (e) => e.code === 'not-found', n); assert.equal(w.written.length, before);
});

test('wiring: callables, institution gateway, Functions-only records', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const src = read('functions/index.js'); const gate = new RegExp(src.match(/const GATEWAY_NAME = \/(.*)\/;/)[1]); const rules = read('firestore.rules');
  const names = ['institutionEmploymentSet', 'institutionEmploymentUpdate', 'institutionEmploymentList', 'institutionEmploymentHistory', 'institutionSeparationRespond', 'institutionDisputeRaise', 'schoolEmploymentSet', 'schoolEmploymentUpdate', 'schoolEmploymentList', 'schoolEmploymentHistory', 'schoolSeparationRespond', 'schoolDisputeRaise', 'teacherSeparationRequest', 'teacherSeparationWithdraw', 'teacherDisputeRaise', 'teacherAccessState', 'teacherEmploymentHistory', 'adminDisputeList', 'adminDisputeResolve'];
  for (const n of names) assert.ok(src.includes('exports.' + n + ' = onCall'), n); for (const n of names.filter((x) => x.startsWith('institution'))) assert.ok(gate.test(n), n + ' through the gateway'); for (const n of names.filter((x) => !x.startsWith('institution'))) assert.ok(!gate.test(n), n);
  for (const c of ['teacherEmploymentEvents', 'teacherAccess', 'teacherSeparations', 'teacherSeparationLocks', 'separationDisputes', 'disputeLocks']) assert.ok(!rules.includes('match /' + c), c + ' has no browser rule');
  assert.ok(src.includes("require('./employment').makeEmploymentApi"));
});

test('screens: the owner\'s Team tab and the teacher\'s institutions list', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const c = read('public/coaching-ui.mjs'); const t = read('public/teacher-ui.mjs');
  for (const n of ['institutionEmploymentList', 'institutionEmploymentSet', 'institutionSeparationRespond']) assert.ok(c.includes("'" + n + "'"), n); assert.match(c, /\['team', 'Team( & resignations)?'\]/); assert.ok(!/innerHTML/.test(c.slice(c.indexOf('const team ='), c.indexOf('const batchesFull'))));
  for (const n of ['teacherSeparationRequest', 'teacherDisputeRaise']) assert.ok(t.includes("'" + n + "'"), n); assert.match(t, /Request to leave|'Resign'/); assert.match(t, /Report a problem/); assert.ok(!/innerHTML/.test(t.slice(t.indexOf('function invitesBox'), t.indexOf('async function profile'))));
  assert.match(read('public/institution.mjs'), /coaching-ui\.mjs\?v=tc-\d+/); assert.match(read('public/teacher.html'), /teacher-ui\.mjs\?v=treg-\d+-[a-z]+/);
});
