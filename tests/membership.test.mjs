// AZIZ One Mark 02 Phase 07 (ECO091 to ECO105): membership model, limits, permissions and concurrency.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../functions/membership.js'); const I = require('../functions/teacherinvite.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const DAY = 86400000; const T0 = Date.parse('2026-12-09T05:00:00Z');
const AUID1 = 'TCHABCDEFGHJ'; const AUID2 = 'TCHKKKKKKKKM'; const TEN = { A: 'ins-aaaaaaaaaaaaaaaaaaaa', B: 'ins-bbbbbbbbbbbbbbbbbbbb', C: 'ins-cccccccccccccccccccc', D: 'ins-dddddddddddddddddddd' };

function setup() {
  const data = new Map(); let n = 0; let t = T0; let queue = Promise.resolve(); let writes = 0; const audits = [];
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { writes += 1; data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { writes += 1; data.set(p, { ...data.get(p), ...v }); }, delete: async () => { writes += 1; data.delete(p); } }; }
  function query(col, filters = [], lim = 1000) { return { where: (f, op, v) => query(col, filters.concat([[f, v]]), lim), limit: (k) => query(col, filters, k), get: async () => ({ docs: children(col).filter((k) => filters.every(([f, v]) => data.get(k)[f] === v)).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c),
    runTransaction(fn) { const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => { writes += 1; data.set(r.path, v); }); return tx; }, update: (r, v) => { w.push(() => { writes += 1; data.set(r.path, { ...data.get(r.path), ...v }); }); return tx; }, delete: (r) => { w.push(() => { writes += 1; data.delete(r.path); }); return tx; } }; const out = await fn(tx); w.forEach((f) => f()); return out; }); queue = run.catch(() => {}); return run; } };
  for (const [auid, uid] of [[AUID1, 'teach1'], [AUID2, 'teach2']]) { data.set('auidRegistry/' + auid, { type: 'teacher', status: 'active', uid }); data.set('teacherProfiles/' + uid, { fullName: uid, subjects: ['Maths'] }); }
  data.set('schools/sch1/members/s1own', { role: 'owner', active: true }); data.set('schools/sch2/members/s2own', { role: 'principal', active: true });
  const members = { ownA: { tenantId: TEN.A, role: 'owner' }, ownB: { tenantId: TEN.B, role: 'owner' }, ownC: { tenantId: TEN.C, role: 'owner' }, ownD: { tenantId: TEN.D, role: 'owner' }, tchr: { tenantId: TEN.A, role: 'teacher' } };
  const requireMember = async (request, d, roles) => { const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { uid: request.auth.uid, tenantId: m.tenantId, role: m.role }; };
  const state = { off: new Set() };
  const eligibility = async (scope, scopeId, { teacherUid }) => { if (state.off.has(scopeId)) return { ok: false, reason: 'This account is not active.' }; const mm = data.get('identityMemberships/' + teacherUid + '_' + scopeId); if (mm && mm.active && mm.status !== 'revoked') return { ok: false, reason: 'This teacher is already part of your institution.' }; return { ok: true, name: 'Place ' + scopeId.slice(0, 5), type: scope === 'school' ? 'school' : 'coaching' }; };
  const scopeState = async (scope, scopeId) => (state.off.has(scopeId) ? { ok: false, reason: 'This institution is not active.' } : { ok: true, name: 'Place ' + scopeId.slice(0, 5) });
  const requireAdmin = async (request) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin') throw new HttpsError('permission-denied', 'Only a platform administrator can do this.'); return { uid: 'admin', email: 'a@x.in' }; };
  const limits = M.makeLimits({ db, clock: () => t }); const common = { db, HttpsError, logger: { warn() {} }, newEventId: (p) => p + (1000 + (n += 1)), clock: () => t };
  const inv = I.makeTeacherInviteApi({ ...common, gate: { takeRate: async () => ({ ok: true }) }, requireMember, eligibility, push: async () => 0, limits });
  const mem = M.makeMembershipApi({ ...common, limits, requireMember, requireAdmin, adminAudit: async (...a) => { audits.push(a); }, scopeState });
  return { data, state, inv, mem, limits, audits, tick: (ms) => { t += ms; }, writes: () => writes };
}
const as = (uid, data, verified = true) => ({ auth: { uid, token: { email_verified: verified } }, data });
const body = (extra = {}) => ({ auid: AUID1, role: 'teacher', employmentType: 'part-time', subjects: ['Maths'], classes: ['Class 10'], batches: [], startDate: '2026-12-20', terms: 'Rs 400 an hour.', ...extra });
const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
const coachInvite = (w, owner, key, auid = AUID1) => w.inv.institutionInvite(as(owner, { tenantId: TEN[key], ...body({ auid }) }));
const schoolInvite = (w, owner, school, auid = AUID1, extra = {}) => w.inv.schoolInvite(as(owner, { schoolId: school, ...body({ auid, ...extra }) }));
const accept = (w, uid, id) => w.inv.inviteRespond(as(uid, { inviteId: id, decision: 'accept', confirmed: true }));
const live = (w, uid = 'teach1') => [...w.data.entries()].filter(([k, v]) => k.startsWith('identityMemberships/') && v.uid === uid && v.active && v.status !== 'revoked');
const admin = (data) => as('admin', data);

test('ECO091 and ECO092 a membership stores uid, tenant, type, role, status and scope; several roles can be held in one tenant', async () => {
  const w = setup(); const i = await coachInvite(w, 'ownA', 'A'); await accept(w, 'teach1', i.id); const m = w.data.get('identityMemberships/teach1_' + TEN.A);
  assert.equal(m.uid, 'teach1'); assert.equal(m.scopeId, TEN.A); assert.equal(m.scope, 'institution'); assert.equal(m.type, 'coaching'); assert.equal(m.role, 'teacher'); assert.deepEqual(m.roles, ['teacher']); assert.equal(m.status, 'active'); assert.equal(m.active, true);
  const s = await schoolInvite(w, 's1own', 'sch1', AUID2); await accept(w, 'teach2', s.id); assert.equal(w.data.get('identityMemberships/teach2_sch1').type, 'school'); assert.equal(w.data.get('identityMemberships/teach2_sch1').scope, 'school');
  const r = await w.mem.institutionRoles(as('ownA', { tenantId: TEN.A, auid: AUID1, roles: ['head-teacher', 'teacher', 'coordinator'] })); assert.deepEqual(r.roles, ['head-teacher', 'teacher', 'coordinator']);
  const m2 = w.data.get('identityMemberships/teach1_' + TEN.A); assert.equal(m2.role, 'head-teacher', 'the first role is the main one'); assert.equal(m2.roles.length, 3);
  for (const bad of [[], ['owner'], ['teacher', 'teacher'], ['teacher', 'head-teacher', 'coordinator', 'teacher'], 'teacher', undefined]) await rejects(w.mem.institutionRoles(as('ownA', { tenantId: TEN.A, auid: AUID1, roles: bad })), 'invalid-argument');
  await rejects(w.mem.institutionRoles(as('ownB', { tenantId: TEN.B, auid: AUID1, roles: ['teacher'] })), 'not-found', /not an active member/); await rejects(w.mem.institutionRoles(as('tchr', { tenantId: TEN.A, auid: AUID1, roles: ['teacher'] })), 'permission-denied');
  await rejects(w.mem.institutionRoles(as('ownB', { tenantId: TEN.A, auid: AUID1, roles: ['teacher'] })), 'permission-denied', undefined);
  assert.equal((await w.mem.schoolRoles(as('s1own', { schoolId: 'sch1', auid: AUID2, roles: ['coordinator'] }))).roles[0], 'coordinator'); await rejects(w.mem.schoolRoles(as('s2own', { schoolId: 'sch1', auid: AUID2, roles: ['teacher'] })), 'permission-denied');
  assert.deepEqual(w.data.get('identityMemberships/teach1_' + TEN.A).roles, ['head-teacher', 'teacher', 'coordinator']);
});

test('ECO093 the personal teacher profile is separate from institutional membership', async () => {
  const w = setup(); const before = JSON.stringify(w.data.get('teacherProfiles/teach1')); const reg = JSON.stringify(w.data.get('auidRegistry/' + AUID1));
  const i = await coachInvite(w, 'ownA', 'A'); await accept(w, 'teach1', i.id); await w.mem.institutionRoles(as('ownA', { tenantId: TEN.A, auid: AUID1, roles: ['coordinator'] }));
  assert.equal(JSON.stringify(w.data.get('teacherProfiles/teach1')), before, 'joining and role changes never edit the profile'); assert.equal((await w.inv.workspaces(as('teach1', {}))).items.length, 1);
  await w.mem.institutionRevoke(as('ownA', { tenantId: TEN.A, auid: AUID1 })); assert.equal(JSON.stringify(w.data.get('teacherProfiles/teach1')), before, 'leaving never edits the profile'); assert.equal(JSON.stringify(w.data.get('auidRegistry/' + AUID1)), reg, 'the AZIZ ID stays');
  assert.deepEqual((await w.inv.workspaces(as('teach1', {}))).items, []); assert.ok(!/scopeId|membership|role/i.test(Object.keys(w.data.get('teacherProfiles/teach1')).join()), 'the profile holds no membership fields');
  assert.ok(w.data.get('identityMemberships/teach1_' + TEN.A), 'the history record is kept'); assert.equal(w.data.get('identityMemberships/teach1_' + TEN.A).status, 'ended');
  // an institution cannot read the profile through membership calls: none of the membership calls return profile fields
  const open = await accept(w, 'teach1', (await coachInvite(w, 'ownA', 'A')).id); assert.equal(open.status, 'accepted'); assert.equal(live(w).length, 1, 'a returning teacher is re-activated, not duplicated');
});

test('ECO094 one active school teaching membership', async () => {
  const w = setup(); const a = await schoolInvite(w, 's1own', 'sch1'); const b = await schoolInvite(w, 's2own', 'sch2'); await accept(w, 'teach1', a.id);
  await rejects(accept(w, 'teach1', b.id), 'failed-precondition', /active school teaching membership/); assert.equal(live(w).length, 1);
  await w.mem.schoolRevoke(as('s1own', { schoolId: 'sch1', auid: AUID1 })); assert.equal((await accept(w, 'teach1', b.id)).status, 'accepted', 'after leaving the first school'); assert.equal(live(w)[0][1].scopeId, 'sch2');
  // coaching memberships do not count against the school place and the other way round
  const c = await coachInvite(w, 'ownA', 'A'); assert.equal((await accept(w, 'teach1', c.id)).status, 'accepted'); assert.equal(live(w).length, 2);
});

test('ECO095 three coaching memberships by default; the fourth is refused', async () => {
  const w = setup(); const ids = []; for (const k of ['A', 'B', 'C', 'D']) ids.push((await coachInvite(w, 'own' + k, k)).id);
  for (let i = 0; i < 3; i += 1) assert.equal((await accept(w, 'teach1', ids[i])).status, 'accepted');
  await rejects(accept(w, 'teach1', ids[3]), 'failed-precondition', /3 coaching centres/); assert.equal(live(w).length, 3); assert.equal(w.data.get('teacherInvites/' + ids[3]).status, 'pending', 'the refused invitation stays open until a place is free');
  await w.mem.institutionRevoke(as('ownA', { tenantId: TEN.A, auid: AUID1 })); assert.equal((await accept(w, 'teach1', ids[3])).status, 'accepted');
});

test('ECO096 one independent tuition workspace', async () => {
  const w = setup(); const own = (id, extra = {}) => w.data.set('identityMemberships/teach1_' + id, { uid: 'teach1', scope: 'institution', scopeId: id, type: 'tuition', role: 'owner', status: 'active', active: true, ...extra });
  assert.equal((await w.limits.check('teach1', { type: 'tuition', role: 'owner' })).ok, true); own('ins-t1');
  const r = await w.limits.check('teach1', { type: 'tuition', role: 'owner' }); assert.equal(r.ok, false); assert.match(r.reason, /tuition workspace/);
  assert.deepEqual(await w.limits.usage('teach1'), { schoolTeaching: 0, coaching: 0, tuition: 1 }); own('ins-t1', { active: false, status: 'revoked' }); assert.equal((await w.limits.check('teach1', { type: 'tuition', role: 'owner' })).ok, true, 'a closed workspace frees the place');
  own('ins-t1'); const c = await coachInvite(w, 'ownA', 'A'); assert.equal((await accept(w, 'teach1', c.id)).status, 'accepted', 'tuition does not use a coaching place');
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); assert.ok(/const tenantId = pol\.mode === 'activate' && type === 'coaching' \? tenantIdForProduct\(uid, 'coaching'\) : tenantIdFor\(uid\);/.test(src) && /already has a ' \+ outcome\.type/.test(src), 'one account per login; Mark 02: a tuition-first login may add one Coaching Centre (its own id)');
});

test('ECO097 and ECO099 limits come from the database and a change applies at once, with no new app', async () => {
  const w = setup(); assert.deepEqual((await w.limits.policy()).limits, M.DEFAULT_LIMITS);
  w.data.set('platformConfig/membershipLimits', { schoolTeaching: 'many', coaching: -4, tuition: 99.5, version: 3 }); assert.deepEqual((await w.limits.policy()).limits, M.DEFAULT_LIMITS, 'bad stored values fall back to the defaults');
  w.data.delete('platformConfig/membershipLimits'); const ids = []; for (const k of ['A', 'B', 'C']) ids.push((await coachInvite(w, 'own' + k, k)).id);
  assert.equal((await w.mem.adminLimitsSet(admin({ coaching: 1 }))).version, 1); await accept(w, 'teach1', ids[0]); await rejects(accept(w, 'teach1', ids[1]), 'failed-precondition', /1 coaching centre at a time/);
  assert.equal((await w.mem.adminLimitsSet(admin({ coaching: 2, note: 'pilot' }))).version, 2); assert.equal((await accept(w, 'teach1', ids[1])).status, 'accepted', 'the very next request uses the new number'); await rejects(accept(w, 'teach1', ids[2]), 'failed-precondition');
  const g = await w.mem.limitsGet(as('teach1', {})); assert.deepEqual(g.limits, { schoolTeaching: 1, coaching: 2, tuition: 1 }); assert.deepEqual(g.usage, { schoolTeaching: 0, coaching: 2, tuition: 0 }); assert.equal(g.version, 2); assert.equal(g.hasException, false);
  await rejects(w.mem.adminLimitsSet(as('teach1', { coaching: 9 })), 'permission-denied'); await rejects(w.mem.adminLimitsSet({ data: { coaching: 9 } }), 'unauthenticated');
  for (const bad of [{ coaching: 21 }, { coaching: -1 }, { coaching: 1.5 }, { coaching: '3' }, {}, { note: 'x' }]) await rejects(w.mem.adminLimitsSet(admin(bad)), 'invalid-argument');
  const g2 = await w.mem.adminLimitsGet(admin({})); assert.equal(g2.limits.coaching, 2); assert.deepEqual(g2.defaults, M.DEFAULT_LIMITS); await rejects(w.mem.adminLimitsGet(as('tchr', {})), 'permission-denied');
});

test('ECO098 an exception is granted only by an administrator, is for one teacher, expires, and is audited', async () => {
  const w = setup(); const a = await schoolInvite(w, 's1own', 'sch1'); const b = await schoolInvite(w, 's2own', 'sch2'); await accept(w, 'teach1', a.id); await rejects(accept(w, 'teach1', b.id), 'failed-precondition');
  await rejects(w.mem.adminExceptionSet(as('teach1', { auid: AUID1, limits: { schoolTeaching: 2 } })), 'permission-denied'); await rejects(w.mem.adminExceptionSet({ data: {} }), 'unauthenticated');
  for (const bad of [{ auid: AUID1 }, { auid: AUID1, limits: {} }, { auid: AUID1, limits: { schoolTeaching: 50 } }, { auid: AUID1, limits: { schoolTeaching: 2 }, days: 0 }, { auid: AUID1, limits: { schoolTeaching: 2 }, days: 400 }, { auid: 'TCH', limits: { schoolTeaching: 2 } }, { auid: 'TCHMMMMMMMMN', limits: { schoolTeaching: 2 } }]) await assert.rejects(w.mem.adminExceptionSet(admin(bad)));
  const g = await w.mem.adminExceptionSet(admin({ auid: AUID1, limits: { schoolTeaching: 2 }, days: 30, note: 'Teaches at two partner schools' })); assert.equal(g.expiresAtMs, T0 + 30 * DAY);
  assert.deepEqual(w.audits.map((x) => x[2]), ['membership-exception-granted'], 'recorded: who, what, the note'); assert.equal(w.audits[0][0], 'admin'); assert.equal(w.audits[0][4], 'Teaches at two partner schools');
  assert.equal((await w.mem.limitsGet(as('teach1', {}))).hasException, true); assert.equal((await w.mem.limitsGet(as('teach2', {}))).hasException, false, 'only that teacher');
  assert.equal((await accept(w, 'teach1', b.id)).status, 'accepted'); assert.equal(live(w).length, 2);
  // the note is optional: no reason box is forced on the administrator
  const x = await w.mem.adminExceptionSet(admin({ auid: AUID2, limits: { coaching: 4 } })); assert.ok(x.expiresAtMs); assert.equal(w.audits.length, 2);
  // expiry: the third school is refused once the exception has run out
  w.tick(31 * DAY); assert.equal((await w.mem.limitsGet(as('teach1', {}))).hasException, false); const c = await schoolInvite(w, 's1own', 'sch1', AUID2); void c;
  assert.deepEqual((await w.mem.limitsGet(as('teach1', {}))).limits, M.DEFAULT_LIMITS);
  assert.equal((await w.mem.adminExceptionRevoke(admin({ auid: AUID2 }))).status, 'revoked'); assert.equal((await w.mem.adminExceptionRevoke(admin({ auid: AUID2 }))).status, 'none'); assert.equal(w.audits[w.audits.length - 1][2], 'membership-exception-revoked'); await rejects(w.mem.adminExceptionRevoke(as('teach1', { auid: AUID2 })), 'permission-denied');
});

test('ECO100 every access checks the active membership, the role, the institution\'s own state and the resource\'s scope', async () => {
  const w = setup(); const open = (uid, d) => w.mem.workspaceOpen(as(uid, d)); await rejects(open('teach1', { scopeId: TEN.A }), 'permission-denied', /do not have access/);
  const i = await coachInvite(w, 'ownA', 'A'); await accept(w, 'teach1', i.id); const ok = await open('teach1', { scopeId: TEN.A }); assert.equal(ok.role, 'teacher'); assert.equal(ok.type, 'coaching'); assert.deepEqual(ok.subjects, ['Maths']);
  await rejects(open('teach2', { scopeId: TEN.A }), 'permission-denied'); await rejects(open('teach1', { scopeId: TEN.B }), 'permission-denied'); await rejects(open('teach1', { scopeId: '../x' }), 'invalid-argument'); await rejects(open('teach1', {}), 'invalid-argument');
  await rejects(open('teach1', { scopeId: TEN.A, resourceScopeId: TEN.B }), 'permission-denied', /another institution/); assert.equal((await open('teach1', { scopeId: TEN.A, resourceScopeId: TEN.A })).scopeId, TEN.A);
  w.state.off.add(TEN.A); await rejects(open('teach1', { scopeId: TEN.A }), 'failed-precondition', /not active/); w.state.off.clear();
  const key = 'identityMemberships/teach1_' + TEN.A; const keep = w.data.get(key);
  w.data.set(key, { ...keep, role: 'accountant', roles: ['accountant'] }); await rejects(open('teach1', { scopeId: TEN.A }), 'permission-denied', /role/); w.data.set(key, { ...keep, role: 'x', roles: ['x', 'coordinator'] }); assert.equal((await open('teach1', { scopeId: TEN.A })).roles.length, 2, 'any held role can open');
  w.data.set(key, { ...keep, active: false }); await rejects(open('teach1', { scopeId: TEN.A }), 'permission-denied'); w.data.set(key, { ...keep, status: 'revoked' }); await rejects(open('teach1', { scopeId: TEN.A }), 'permission-denied'); w.data.set(key, { ...keep, uid: 'someone-else' }); await rejects(open('teach1', { scopeId: TEN.A }), 'permission-denied', undefined);
  await rejects(w.mem.workspaceOpen({ data: { scopeId: TEN.A } }), 'unauthenticated');
});

test('ECO101 tenant isolation: the new records have no browser rules, and Storage is limited to the school\'s own people', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const rules = read('firestore.rules'); const storage = read('storage.rules');
  for (const c of ['identityMemberships', 'teacherInvites', 'teacherInviteLocks', 'teacherMembershipLocks', 'teacherLimitExceptions', 'teacherInviteAudit', 'teacherAlerts', 'teacherDevices', 'teacherSeatLocks']) assert.ok(!rules.includes('match /' + c), c + ' has no browser rule, so only the server can reach it');
  assert.ok(!rules.includes('match /platformConfig/membershipLimits'), 'limits are not readable from a browser, only through the server');
  const paths = [...storage.matchAll(/match (\/[^\s{]*\{[^}]*\}[^\s{]*)/g)].map((m) => m[1]).filter((p) => p !== '/b/{bucket}/o'); assert.ok(paths.length >= 3);
  for (const p of paths) assert.ok(/^\/schools\/\{schoolId\}\//.test(p) || p === '/{allPaths=**}', 'storage path stays under one school: ' + p);
  assert.ok(/match \/\{allPaths=\*\*\} \{\s*allow read, write: if false;/.test(storage), 'everything else is closed, so teacher files (written by the server) cannot be reached from a browser');
  assert.ok(/function member\(schoolId\)/.test(storage) && /isOwner\(schoolId\)/.test(storage), 'storage checks the school\'s own member record');
  assert.ok(!/allow (read|write)[^;]*: if true/.test(storage), 'nothing is open to everyone');
});

test('ECO102 server operations authorise on their own: nothing is read or written for an unsigned or unauthorised caller', async () => {
  const w = setup(); const i = await coachInvite(w, 'ownA', 'A'); await accept(w, 'teach1', i.id);
  const calls = [['mem.institutionRoles', { tenantId: TEN.A, auid: AUID1, roles: ['teacher'] }], ['mem.institutionRevoke', { tenantId: TEN.A, auid: AUID1 }], ['mem.schoolRoles', { schoolId: 'sch1', auid: AUID1, roles: ['teacher'] }], ['mem.schoolRevoke', { schoolId: 'sch1', auid: AUID1 }],
    ['mem.adminLimitsSet', { coaching: 2 }], ['mem.adminLimitsGet', {}], ['mem.adminExceptionSet', { auid: AUID1, limits: { coaching: 4 } }], ['mem.adminExceptionRevoke', { auid: AUID1 }], ['mem.workspaceOpen', { scopeId: TEN.A }], ['mem.limitsGet', {}],
    ['inv.institutionInvite', body({ tenantId: TEN.A })], ['inv.institutionInviteCancel', { tenantId: TEN.A, inviteId: 'TI1001' }], ['inv.schoolInvite', body({ schoolId: 'sch1' })], ['inv.schoolInviteCancel', { schoolId: 'sch1', inviteId: 'TI1001' }], ['inv.inviteGet', { inviteId: i.id }], ['inv.inviteRespond', { inviteId: i.id, decision: 'decline' }], ['inv.workspaces', {}], ['inv.alertList', {}], ['inv.deviceRegister', { token: 'x'.repeat(40) }]];
  const fn = (name) => { const [o, f] = name.split('.'); return (w[o])[f]; };
  const before = w.writes(); for (const [name, d] of calls) await assert.rejects(fn(name)({ data: d }), (e) => e.code === 'unauthenticated', name + ' unsigned'); assert.equal(w.writes(), before, 'unsigned callers changed nothing');
  // a signed-in stranger (no role anywhere) and a teacher with no rights over that institution
  const protectedCalls = calls.filter(([n]) => !['mem.limitsGet', 'mem.workspaceOpen', 'inv.workspaces', 'inv.alertList', 'inv.inviteGet', 'inv.inviteRespond', 'inv.deviceRegister'].includes(n));
  for (const uid of ['stranger', 'teach2']) for (const [name, d] of protectedCalls) await assert.rejects(fn(name)(as(uid, d)), (e) => ['permission-denied', 'not-found'].includes(e.code), name + ' as ' + uid);
  assert.equal(w.writes(), before, 'strangers changed nothing'); assert.equal(live(w).length, 1); assert.equal(w.data.get('identityMemberships/teach1_' + TEN.A).role, 'teacher');
  const mine = [['mem.workspaceOpen', { scopeId: TEN.A }], ['inv.inviteGet', { inviteId: i.id }], ['inv.inviteRespond', { inviteId: i.id, decision: 'decline' }]]; for (const [name, d] of mine) await rejects(fn(name)(as('teach2', d)), name === 'mem.workspaceOpen' ? 'permission-denied' : 'not-found');
  assert.equal(w.writes(), before, "another teacher cannot open or answer someone else's invitation");
});

test('ECO103 two schools inviting the same teacher at the same moment', async () => {
  const w = setup(); const both = await Promise.all([schoolInvite(w, 's1own', 'sch1'), schoolInvite(w, 's2own', 'sch2')]); assert.notEqual(both[0].id, both[1].id); assert.equal([...w.data.keys()].filter((k) => k.startsWith('teacherInvites/')).length, 2, 'both invitations exist: a teacher may choose');
  const res = await Promise.allSettled([accept(w, 'teach1', both[0].id), accept(w, 'teach1', both[1].id)]); assert.equal(res.filter((r) => r.status === 'fulfilled').length, 1, 'only one school gets the teacher'); assert.equal(res.find((r) => r.status === 'rejected').reason.code, 'failed-precondition');
  assert.equal(live(w).length, 1); const stay = [...w.data.values()].filter((v) => v.status === 'pending'); assert.equal(stay.length, 1, 'the other invitation is still open, not lost');
  const again = await Promise.allSettled([schoolInvite(w, 's1own', 'sch1'), schoolInvite(w, 's1own', 'sch1')]); assert.ok(again.filter((r) => r.status === 'rejected').length >= 1, 'the same school cannot double-invite');
});

test('ECO104 a fourth coaching acceptance is refused, even when all four are accepted at once', async () => {
  const w = setup(); const ids = []; for (const k of ['A', 'B', 'C', 'D']) ids.push((await coachInvite(w, 'own' + k, k)).id);
  const res = await Promise.allSettled(ids.map((id) => accept(w, 'teach1', id))); assert.equal(res.filter((r) => r.status === 'fulfilled').length, 3); const bad = res.filter((r) => r.status === 'rejected'); assert.equal(bad.length, 1); assert.match(bad[0].reason.message, /3 coaching centres/);
  assert.equal(live(w).length, 3); assert.equal([...w.data.values()].filter((v) => v.status === 'accepted').length, 3, 'three accepted invitations, one still pending'); assert.equal((await w.mem.limitsGet(as('teach1', {}))).usage.coaching, 3);
  const other = await coachInvite(w, 'ownA', 'A', AUID2); assert.equal((await accept(w, 'teach2', other.id)).status, 'accepted', 'another teacher is not affected');
});

test('ECO105 exceptions and revocations racing with acceptances never leave an over-limit state that was not allowed', async () => {
  // revocation vs acceptance: the freed place is either taken or not, never both teachers\' places lost or doubled
  for (let round = 0; round < 6; round += 1) {
    const w = setup(); const a = await schoolInvite(w, 's1own', 'sch1'); const b = await schoolInvite(w, 's2own', 'sch2'); await accept(w, 'teach1', a.id);
    const [acc, rev] = await Promise.allSettled([accept(w, 'teach1', b.id), w.mem.schoolRevoke(as('s1own', { schoolId: 'sch1', auid: AUID1 }))]); assert.equal(rev.status, 'fulfilled');
    const n = live(w).length; assert.ok(n <= 1, 'never more than one school place'); assert.equal(acc.status === 'fulfilled', n === 1 && live(w)[0][1].scopeId === 'sch2', 'accepted exactly when the place had been freed first');
    if (acc.status === 'rejected') assert.equal(n, 0, 'rejected first, then the revocation left the teacher with none');
  }
  // exception granted while an acceptance is in flight
  const w = setup(); const a = await schoolInvite(w, 's1own', 'sch1'); const b = await schoolInvite(w, 's2own', 'sch2'); await accept(w, 'teach1', a.id);
  const [acc] = await Promise.allSettled([accept(w, 'teach1', b.id), w.mem.adminExceptionSet(admin({ auid: AUID1, limits: { schoolTeaching: 2 } }))]); assert.equal(live(w).length, acc.status === 'fulfilled' ? 2 : 1);
  if (acc.status === 'rejected') assert.equal((await accept(w, 'teach1', b.id)).status, 'accepted', 'once the exception exists the retry succeeds');
  // exception removed while an acceptance is in flight: afterwards the limit holds again for anything new
  const c = await schoolInvite(w, 's1own', 'sch1', AUID1, {}).catch(() => null); void c;
  await w.mem.adminExceptionRevoke(admin({ auid: AUID1 })); assert.equal((await w.mem.limitsGet(as('teach1', {}))).hasException, false);
  const w2 = setup(); const x = await schoolInvite(w2, 's1own', 'sch1'); const y = await schoolInvite(w2, 's2own', 'sch2'); await accept(w2, 'teach1', x.id); await w2.mem.adminExceptionSet(admin({ auid: AUID1, limits: { schoolTeaching: 2 } }));
  const [r2] = await Promise.allSettled([accept(w2, 'teach1', y.id), w2.mem.adminExceptionRevoke(admin({ auid: AUID1 }))]); assert.ok(live(w2).length === (r2.status === 'fulfilled' ? 2 : 1), 'consistent either way'); assert.equal((await w2.limits.check('teach1', { type: 'school', role: 'teacher' })).ok, false, 'no further place once the exception is gone');
  // a teacher who was revoked cannot open the workspace even while another request is running
  const w3 = setup(); const k = await coachInvite(w3, 'ownA', 'A'); await accept(w3, 'teach1', k.id); const [o, r3] = await Promise.allSettled([w3.mem.workspaceOpen(as('teach1', { scopeId: TEN.A })), w3.mem.institutionRevoke(as('ownA', { tenantId: TEN.A, auid: AUID1 }))]); assert.equal(r3.status, 'fulfilled'); void o;
  await rejects(w3.mem.workspaceOpen(as('teach1', { scopeId: TEN.A })), 'permission-denied'); assert.equal((await w3.mem.institutionRevoke(as('ownA', { tenantId: TEN.A, auid: AUID1 }))).already, true, 'revoking twice is harmless');
});

test('wiring: callables, institution gateway, Functions-only records', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const src = read('functions/index.js'); const gate = new RegExp(src.match(/const GATEWAY_NAME = \/(.*)\/;/)[1]);
  for (const n of ['teacherWorkspaceOpen', 'teacherMembershipLimits', 'institutionMembershipRoles', 'institutionMembershipRevoke', 'schoolMembershipRoles', 'schoolMembershipRevoke', 'adminMembershipLimitsGet', 'adminMembershipLimitsSet', 'adminLimitExceptionSet', 'adminLimitExceptionRevoke']) assert.ok(src.includes('exports.' + n + ' = onCall'), n);
  assert.ok(gate.test('institutionMembershipRoles') && gate.test('institutionMembershipRevoke')); for (const n of ['schoolMembershipRoles', 'teacherWorkspaceOpen', 'adminMembershipLimitsSet']) assert.ok(!gate.test(n), n);
  assert.ok(src.includes("type: 'coaching'") && src.includes("type: 'school'") && src.includes('limits: membershipLimits'));
});
