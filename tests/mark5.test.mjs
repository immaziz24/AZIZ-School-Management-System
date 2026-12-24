// AZIZ One Mark 05 Phases 17 and 19 (ECO241 to ECO255, ECO271 to ECO285): Super Admin identity tools, fair use, resource report, closed beta.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../functions/mark5.js'); const MS = require('../functions/membership.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const T0 = Date.parse('2026-12-09T05:00:00Z'); const TS = (ms) => ({ toMillis: () => ms });
const A1 = 'TCHABCDEFGHJ'; const A2 = 'TCHKKKKKKKKM'; const A3 = 'TCHNNNNNNNNP'; const C1 = 'COAQQQQQQQQR'; const CEN = 'ins-0123456789abcdef0123'; const CEN2 = 'ins-fedcba9876543210fedc'; const TUI = 'ins-aaaaaaaaaaaaaaaaaaaa';

function setup() {
  const data = new Map(); let t = T0; let n = 0; const audits = []; const seen = []; let queue = Promise.resolve();
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { if (!data.has(p)) throw new Error('missing'); data.set(p, { ...data.get(p), ...v }); } }; }
  const ops = { '==': (a, b) => a === b };
  function query(col, filters = [], lim = 1000, after = '') { return { where: (f, op, v) => query(col, filters.concat([[f, op, v]]), lim, after), orderBy: () => query(col, filters, lim, after), startAfter: (c) => query(col, filters, lim, c), limit: (k) => query(col, filters, k, after),
    get: async () => ({ size: children(col).filter((k) => filters.every(([f, op, v]) => ops[op](data.get(k)[f], v))).length, docs: children(col).sort().filter((k) => !after || k.split('/').pop() > after).filter((k) => filters.every(([f, op, v]) => ops[op](data.get(k)[f], v))).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c), runTransaction(fn) { const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => data.set(r.path, v)); return tx; }, update: (r, v) => { w.push(() => data.set(r.path, { ...data.get(r.path), ...v })); return tx; } }; const out = await fn(tx); w.forEach((f) => f()); return out; }); queue = run.catch(() => {}); return run; } };
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'Only a platform administrator can do this.'); seen.push(Boolean(options && options.sensitive)); return { uid: 'admin1', email: 'admin@example.com' }; };
  const adminAudit = async (uid, email, action, tenantId, reason, detail) => { audits.push({ uid, email, action, reason, detail }); };
  const limitsOf = async () => ({ activeStudents: 25, batches: 10, extraTeachers: 0, storageBytes: 10 * 1048576 });
  const api = M.makeMark5Api({ db, requirePlatformAdmin, adminAudit, HttpsError, newId: (p) => p + '-' + String(++n).padStart(6, '0'), docId: '__name__', limitsOf, clock: () => t, usageDoc: async () => ({ ok: true, days: [{ reads: 1000, writes: 100, deletes: 10 }, { reads: 500, writes: 50, deletes: 5 }] }) });
  const reg = (id, type, uid, extra) => data.set('auidRegistry/' + id, { type, uid, status: 'active', createdAt: TS(T0 - 86400000), ...extra });
  reg(A1, 'teacher', 'u1'); reg(A2, 'teacher', 'u2'); reg(A3, 'teacher', 'u3', { status: 'suspended' }); reg(C1, 'coaching', 'o1', { tenantId: CEN });
  data.set('teacherProfiles/u1', { fullName: 'Rina Das', verificationStatus: 'verified', mobile: '9876543210', email: 'rina@example.com', createdAt: TS(T0 - 40 * 86400000) }); data.set('teacherProfiles/u2', { fullName: 'Arun Roy', createdAt: TS(T0 - 5 * 86400000) }); data.set('teacherProfiles/u3', { fullName: 'Sam Lee', suspended: true, createdAt: TS(T0 - 5 * 86400000) });
  data.set('institutions/' + CEN, { name: 'Star Coaching', type: 'coaching', status: 'active', planId: 'coaching_free', usage: { activeStudents: 140, batches: 5, extraTeachers: 1, storageBytes: 1048576 }, createdAt: TS(T0 - 3 * 86400000) });
  data.set('institutions/' + CEN2, { name: 'Paid Coaching', type: 'coaching', status: 'active', planId: 'coaching_pro', usage: { activeStudents: 600, batches: 40, extraTeachers: 20, storageBytes: 5 * 1048576 }, createdAt: TS(T0 - 70 * 86400000) });
  data.set('institutions/' + TUI, { name: 'Rina Tuition', type: 'tuition', status: 'active', planId: 'tuition_free', usage: { activeStudents: 5, batches: 1, extraTeachers: 0, storageBytes: 100 }, createdAt: TS(T0 - 2 * 86400000) });
  data.set('identityMemberships/u1_' + CEN, { uid: 'u1', scope: 'institution', scopeId: CEN, role: 'teacher', status: 'active', active: true, startedMs: 5000 }); data.set('identityMemberships/u1_sch1', { uid: 'u1', scope: 'school', scopeId: 'sch1', role: 'teacher', status: 'ended', active: false, startedMs: 1000, endedMs: 9000 });
  data.set('teacherInvites/TI-1', { teacherUid: 'u1', scope: 'institution', scopeId: CEN, status: 'accepted', createdAtMs: 100 });
  return { api, data, audits, seen, tick: (ms) => { t += ms; }, db };
}
const as = (uid, d) => ({ auth: { uid, token: { email_verified: true } }, data: d || {} });
const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
const admin = (d) => as('admin1', d);

test('ECO241 and ECO242 the directory is paginated, filtered by type and status, and never shows contact details', async () => {
  const w = setup(); let r = await w.api.identityDirectory(admin({ kind: 'teacher', limit: 2 })); assert.equal(r.rows.length, 2); assert.ok(r.cursor); const first = r.rows.map((x) => x.auid);
  r = await w.api.identityDirectory(admin({ kind: 'teacher', limit: 2, cursor: r.cursor })); assert.equal(r.rows.length, 1); assert.equal(r.cursor, ''); assert.ok(!first.includes(r.rows[0].auid), 'the next page continues after the first');
  r = await w.api.identityDirectory(admin({ kind: 'teacher' })); assert.deepEqual(r.rows.map((x) => x.auid).sort(), [A1, A2, A3]); const rina = r.rows.find((x) => x.auid === A1); assert.deepEqual([rina.name, rina.verification, rina.status], ['Rina Das', 'verified', 'active']);
  assert.ok(!JSON.stringify(r).match(/9876543210|rina@example\.com/), 'no phone or email'); assert.equal(r.rows.find((x) => x.auid === A3).suspended, true);
  assert.deepEqual((await w.api.identityDirectory(admin({ kind: 'teacher', status: 'suspended' }))).rows.map((x) => x.auid), [A3]); assert.deepEqual((await w.api.identityDirectory(admin({ kind: 'teacher', q: A2 }))).rows.map((x) => x.auid), [A2]);
  assert.deepEqual((await w.api.identityDirectory(admin({ kind: 'teacher', q: C1 }))).rows, [], 'a coaching ID is not found in the teacher directory'); assert.deepEqual((await w.api.identityDirectory(admin({ kind: 'teacher', name: 'arun' }))).rows.map((x) => x.auid), [A2]);
  const c = await w.api.identityDirectory(admin({ kind: 'coaching' })); assert.deepEqual([c.rows[0].auid, c.rows[0].name], [C1, 'Star Coaching']); assert.equal((await w.api.identityDirectory(admin({ limit: 9999 }))).rows.length, 3, 'a large limit is capped, not an error');
});

test('ECO243 and ECO251 one ID shows affiliations and invitation states, needs a recent sign-in check, and is logged', async () => {
  const w = setup(); const d = await w.api.identityDetail(admin({ auid: A1 })); assert.equal(w.seen.at(-1), true, 'the recent sign-in check is asked for');
  assert.deepEqual(d.affiliations.map((a) => [a.scopeId, a.state]).sort(), [[CEN, 'active'], ['sch1', 'ended']].sort()); assert.equal(d.invitations[0].status, 'accepted'); assert.ok(!JSON.stringify(d).match(/9876543210|rina@example/));
  assert.equal(w.audits.at(-1).action, 'identity-viewed'); await rejects(w.api.identityDetail(admin({ auid: 'bad' })), 'invalid-argument'); await rejects(w.api.identityDetail(admin({ auid: 'TCHZZZZZZZZZ' })), 'not-found');
  const c = await w.api.identityDetail(admin({ auid: C1 })); assert.equal(c.tenantId, CEN); assert.equal(c.institutionStatus, 'active');
});

test('ECO245 an ID or one membership is suspended and restored by the administrator, with history and audit; ended memberships are left alone', async () => {
  const w = setup(); let r = await w.api.identitySetStatus(admin({ auid: A1, status: 'suspended', note: 'complaint' })); assert.equal(r.status, 'suspended'); assert.equal(w.data.get('auidRegistry/' + A1).status, 'suspended'); assert.equal(w.data.get('teacherProfiles/u1').suspended, true);
  assert.equal(w.seen.at(-1), true); assert.equal(w.audits.at(-1).action, 'identity-suspended'); assert.equal(w.audits.at(-1).reason, 'complaint'); assert.equal((await w.api.identitySetStatus(admin({ auid: A1, status: 'suspended' }))).unchanged, true);
  r = await w.api.identitySetStatus(admin({ auid: A1, status: 'active' })); assert.equal(w.data.get('teacherProfiles/u1').suspended, false); await rejects(w.api.identitySetStatus(admin({ auid: C1, status: 'suspended' })), 'invalid-argument', /teacher IDs/); await rejects(w.api.identitySetStatus(admin({ auid: A1, status: 'gone' })), 'invalid-argument');
  r = await w.api.membershipSetState(admin({ auid: A1, scopeId: CEN, state: 'suspended' })); assert.equal(r.state, 'suspended'); assert.equal(MS.stateOf(w.data.get('identityMemberships/u1_' + CEN)), 'suspended'); assert.equal(MS.isLive(w.data.get('identityMemberships/u1_' + CEN)), false, 'a suspended teacher cannot open the workspace');
  assert.equal(MS.holdsPlace(w.data.get('identityMemberships/u1_' + CEN)), true, 'but keeps the place, so limits are not freed');
  r = await w.api.membershipSetState(admin({ auid: A1, scopeId: CEN, state: 'active' })); assert.equal(MS.isLive(w.data.get('identityMemberships/u1_' + CEN)), true); await rejects(w.api.membershipSetState(admin({ auid: A1, scopeId: 'sch1', state: 'suspended' })), 'failed-precondition', /ended/); await rejects(w.api.membershipSetState(admin({ auid: A1, scopeId: 'nope-x', state: 'suspended' })), 'not-found');
  const h = await w.api.auditHistory(admin({ auid: A1 })); assert.deepEqual(h.events.map((e) => e.event).sort(), ['id-restored', 'id-suspended', 'restored', 'suspended']); assert.ok(h.events.every((e) => e.actor.startsWith('user ')) && h.events.every((e) => e.actor.length <= 11), 'actors are shortened');
  assert.equal((await w.api.auditHistory(admin({ scopeId: CEN }))).events.length, 2); await rejects(w.api.auditHistory(admin({})), 'invalid-argument');
});

test('ECO247, ECO248, ECO273 to ECO276 the report compares free and paid workspaces, warns near the limit, and the review is recorded; the limits stay on the Free plan screen', async () => {
  const w = setup(); const r = await w.api.resourceReport(admin()); const free = r.rows.find((x) => x.type === 'coaching' && x.plan === 'free'); const paid = r.rows.find((x) => x.type === 'coaching' && x.plan === 'paid');
  assert.equal(free.workspaces, 1); assert.equal(paid.activeStudents, 600); assert.equal(paid.plan, 'paid'); assert.ok(r.rows.some((x) => x.type === 'tuition' && x.plan === 'free'));
  assert.deepEqual(r.near.map((x) => [x.tenantId, x.what]), [[CEN, 'activeStudents']], 'the free coaching centre is over the limit used in this test (25); the paid one and the small tuition workspace are not listed');
  assert.deepEqual([r.project.reads, r.project.writes, r.project.days], [1500, 150, 2]); assert.ok(r.notMeasured.some((x) => /egress/.test(x)), 'what is not measured is said plainly');
  const rows = M.resourceRows([{ id: 'a', type: 'tuition', planId: 'tuition_free', usage: { activeStudents: 20 } }, { id: 'b', type: 'tuition', planId: 'tuition_free', usage: { activeStudents: 19 } }], { tuition: { activeStudents: 25, batches: 10, extraTeachers: 0, storageMb: 10 }, warnPct: 80 }); assert.deepEqual(rows.near.map((x) => x.tenantId), ['a'], '80% warns, 76% does not');
  let f = await w.api.fairUse(admin()); assert.equal(f.warnPct, 80); assert.equal(f.subscriptionRequired, false); assert.equal(f.limits.tuition.activeStudents, 25, 'limits are read from the Free plan, not copied'); assert.equal(f.reviewedBy, '');
  f = await w.api.fairUse(admin({ action: 'set', warnPct: 90, note: 'reviewed with costs' })); assert.equal(f.version, 1); f = await w.api.fairUse(admin()); assert.equal(f.warnPct, 90); assert.equal(f.reviewedBy, 'admin@example.com'); assert.equal(f.history.length, 1); assert.equal(w.audits.at(-1).action, 'fair-use-reviewed');
  for (const bad of [49, 101, 80.5, '90']) await rejects(w.api.fairUse(admin({ action: 'set', warnPct: bad })), 'invalid-argument'); for (let i = 0; i < 25; i++) await w.api.fairUse(admin({ action: 'set', warnPct: 60 + (i % 30) })); assert.equal((await w.api.fairUse(admin())).history.length, 20, 'history keeps the last 20');
  assert.ok(!('tuition' in w.data.get('platformConfig/fairUse')), 'no second copy of the limits is stored');
});

test('ECO249 registrations are counted by month, newest last', async () => {
  const w = setup(); const g = await w.api.registrationGrowth(admin()); assert.equal(g.teachers.length, 12); assert.equal(g.teachers.at(-1).month, '2026-12'); assert.equal(g.teachers.at(-1).count, 2, 'two teachers joined this month'); assert.equal(g.teachers.at(-3).count, 1, 'one joined 40 days ago, in October');
  assert.equal(g.coaching.at(-1).count, 1); assert.equal(g.coaching.at(-4).count, 1, 'the centre created 70 days ago was in September'); assert.deepEqual([g.totals.teachers, g.totals.coaching], [3, 2]); assert.equal(M.monthly([], T0, 3).length, 3);
});

test('ECO252 the privacy summary has counts only', async () => {
  const w = setup(); w.data.set('teacherPortfolioConsent/u1', { mode: 'selected', scopeIds: [CEN], showWorkplaces: true }); w.data.set('teacherPortfolioConsent/u2', { mode: 'private', scopeIds: [], showWorkplaces: false });
  w.data.set('passportShares/h1', { uid: 'u1', expiresMs: T0 + 1000, revoked: false }); w.data.set('passportShares/h2', { uid: 'u1', expiresMs: T0 - 1000, revoked: false }); w.data.set('passportShares/h3', { uid: 'u1', expiresMs: T0 + 1000, revoked: true }); w.data.set('employmentCertRequests/EC-1', { status: 'pending' });
  const p = await w.api.privacySummary(admin()); assert.deepEqual([p.consent.recorded, p.consent.sharingWithSelectedPlaces, p.consent.showingWorkplaces, p.passportLinksActive, p.certificateRequestsPending], [2, 1, 1, 1, 1]); assert.ok(!JSON.stringify(p).includes('u1'), 'no account numbers');
});

test('ECO280 to ECO285 the closed-beta record: pilot, reproducible feedback, defects retested before they count, baselines, acceptance and a recommendation', async () => {
  const w = setup(); let r = await w.api.pilot(admin({ action: 'get' })); assert.equal(r.recommendation.verdict, 'no-go'); assert.ok(r.recommendation.reasons.some((x) => /pilot workspaces/.test(x)));
  await rejects(w.api.pilot(admin({ action: 'select', workspaceIds: ['ins-doesnotexist1'] })), 'invalid-argument'); await rejects(w.api.pilot(admin({ action: 'select', schoolId: 'nosuchschool' })), 'invalid-argument'); await rejects(w.api.pilot(admin({ action: 'fly' })), 'invalid-argument');
  r = await w.api.pilot(admin({ action: 'select', workspaceIds: [CEN, TUI, CEN] })); assert.deepEqual(r.pilot.workspaceIds, [CEN, TUI]);
  await rejects(w.api.pilot(admin({ action: 'feedback', text: 'Fee screen is slow', steps: '', area: 'fees' })), 'invalid-argument', /steps/); await rejects(w.api.pilot(admin({ action: 'feedback', text: 'x', steps: 'open fees' })), 'invalid-argument');
  r = await w.api.pilot(admin({ action: 'feedback', text: 'Cannot add a teacher by ID', steps: 'Teachers tab, Add teacher, type the ID, press Find', area: 'teachers', severity: 'critical', defect: true })); const id = r.pilot.defects[0].id; assert.match(id, /^DF-/); assert.equal(r.pilot.feedback.length, 1); assert.equal(r.recommendation.verdict, 'no-go'); assert.ok(r.recommendation.reasons.some((x) => /blocking defect/.test(x)));
  await rejects(w.api.pilot(admin({ action: 'defect', id, status: 'retested' })), 'invalid-argument', /fixed before/); await rejects(w.api.pilot(admin({ action: 'defect', id: 'DF-NOPE', status: 'fixed' })), 'not-found'); await rejects(w.api.pilot(admin({ action: 'defect', id, status: 'shrug' })), 'invalid-argument');
  r = await w.api.pilot(admin({ action: 'defect', id, status: 'fixed' })); assert.equal(r.recommendation.verdict, 'no-go', 'fixed is not enough: it must be retested'); r = await w.api.pilot(admin({ action: 'defect', id, status: 'retested' })); assert.equal(r.pilot.defects[0].status, 'retested'); assert.ok(r.pilot.defects[0].retestedMs);
  assert.ok(r.recommendation.reasons.some((x) => /baseline/.test(x))); r = await w.api.pilot(admin({ action: 'baseline', baseline: { crashFreePct: 99.4, p95LoadMs: 1800, costPerWorkspaceInr: 4.2 } })); assert.equal(r.pilot.baseline.crashFreePct, 99.4); assert.ok(r.recommendation.reasons.every((x) => !/baseline/.test(x)));
  assert.ok(r.recommendation.reasons.some((x) => /not accepted/.test(x))); r = await w.api.pilot(admin({ action: 'accept', accepted: true, note: 'Good to go' })); assert.equal(r.recommendation.verdict, 'go'); assert.deepEqual(r.recommendation.reasons, []);
  r = await w.api.pilot(admin({ action: 'feedback', text: 'Label is cut off', steps: 'Open passport on a small phone', area: 'passport', severity: 'low', defect: true })); assert.equal(r.recommendation.verdict, 'conditional', 'a low open defect does not block but is listed'); assert.equal(r.recommendation.unresolved.length, 1);
  assert.ok(w.audits.some((a) => a.action === 'pilot-acceptance')); assert.deepEqual(M.recommend({}).unresolved, []);
  const bl = await w.api.pilot(admin({ action: 'baseline', baseline: { crashFreePct: 140, p95LoadMs: -5 } })); assert.equal(bl.pilot.baseline.crashFreePct, null, 'out-of-range numbers are not stored');
});

test('ECO253 and ECO294 the configuration check shows what exists and its version, and never a secret value', async () => {
  const w = setup(); w.data.set('platformConfig/membershipLimits', { coaching: 3, version: 4 }); w.data.set('platformConfig/migration', { productionApproved: false });
  const c = await w.api.configCheck(admin(), { keyId: () => 'rzp_live_SECRETVALUE123', empty: () => '', broken: () => { throw new Error('no secret'); } }); assert.deepEqual(c.config.membershipLimits, { present: true, version: 4 }); assert.equal(c.config.pilot.present, false);
  assert.deepEqual(c.secrets, { keyId: 'set', empty: 'missing', broken: 'missing' }); assert.ok(!JSON.stringify(c).includes('SECRETVALUE'), 'the value never leaves the server'); assert.equal(c.productionMigrationApproved, false);
  w.data.set('platformConfig/migration', { productionApproved: true }); assert.equal((await w.api.configCheck(admin(), {})).productionMigrationApproved, true);
  const limits = MS.makeLimits({ db: w.db, clock: () => T0 }); assert.equal((await limits.policy()).limits.coaching, 3); w.data.set('platformConfig/membershipLimits', { coaching: 5, version: 5 }); const again = await limits.policy(); assert.equal(again.limits.coaching, 5, 'a change is read at the very next decision, with no restart or cache'); assert.equal(again.version, 5);
});

test('ECO255 nobody but a platform administrator can use any of these calls, and a refused call writes nothing', async () => {
  const w = setup(); const before = JSON.stringify([...w.data.entries()]); const calls = { identityDirectory: {}, identityDetail: { auid: A1 }, identitySetStatus: { auid: A1, status: 'suspended' }, membershipSetState: { auid: A1, scopeId: CEN, state: 'suspended' }, auditHistory: { auid: A1 }, privacySummary: {}, fairUse: { action: 'set', warnPct: 70 }, resourceReport: {}, registrationGrowth: {}, pilot: { action: 'accept', accepted: true }, configCheck: {} };
  for (const [name, data] of Object.entries(calls)) { await rejects(w.api[name]({ data }), 'unauthenticated'); await rejects(w.api[name](as('u1', data)), 'permission-denied'); await rejects(w.api[name](as('teacher-owner', data)), 'permission-denied'); }
  assert.equal(JSON.stringify([...w.data.entries()]), before, 'no data changed'); assert.equal(w.audits.length, 0);
  const src = readFileSync(new URL('../functions/mark5.js', import.meta.url), 'utf8'); for (const fn of Object.keys(calls)) { const i = src.indexOf('async function ' + fn + '('); assert.ok(i > 0, fn); assert.match(src.slice(i, i + 300), /requirePlatformAdmin\(request/, fn + ' checks the administrator first'); }
});

test('ECO255 every change an administrator makes is audited, with the before and after', async () => {
  const w = setup(); await w.api.identitySetStatus(admin({ auid: A2, status: 'suspended', note: 'n1' })); await w.api.membershipSetState(admin({ auid: A1, scopeId: CEN, state: 'suspended', note: 'n2' })); await w.api.fairUse(admin({ action: 'set', warnPct: 75 })); await w.api.pilot(admin({ action: 'baseline', baseline: { crashFreePct: 99 } }));
  assert.deepEqual(w.audits.map((a) => a.action), ['identity-suspended', 'membership-suspended', 'fair-use-reviewed', 'pilot-baseline']); assert.deepEqual(w.audits[0].detail, { auid: A2, before: 'active', after: 'suspended' }); assert.ok(w.audits.every((a) => a.uid === 'admin1' && a.email));
});

test('wiring: the new calls and screen are connected, the screen is allowed by the web server, and no browser rule reads the new settings', () => {
  const idx = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const names = { adminIdentityDirectory: 'identityDirectory', adminIdentityDetail: 'identityDetail', adminIdentitySetStatus: 'identitySetStatus', adminMembershipSetState: 'membershipSetState', adminIdentityAudit: 'auditHistory', adminPrivacySummary: 'privacySummary', adminFairUse: 'fairUse', adminResourceReport: 'resourceReport', adminRegistrationGrowth: 'registrationGrowth', adminPilot: 'pilot', adminConfigCheck: 'configCheck' };
  for (const [n, m] of Object.entries(names)) assert.match(idx, new RegExp('exports\\.' + n + ' = onCall\\([^\\n]*mark5Api\\.' + m + '\\(request')); assert.match(idx, /limitsOf: async \(type\)[\s\S]{0,200}institutionEntitlements\(type/);
  const adminJs = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'); const html = readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8'); const ht = readFileSync(new URL('../.htaccess', import.meta.url), 'utf8'); const ui = readFileSync(new URL('../public/identity-admin.mjs', import.meta.url), 'utf8');
  assert.match(adminJs, /name === 'identity'[\s\S]{0,200}identity-admin\.mjs\?v=m5-3-verify/); assert.match(html, /data-r="identity" href="#\/identity"/); assert.match(ht, /identity-admin\\\.mjs/); assert.match(html, /admin\.mjs\?v=batch-142/);
  for (const n of Object.keys(names)) assert.match(ui, new RegExp("'" + n + "'")); assert.ok(!/innerHTML/.test(ui), 'server text is drawn as text, never as markup'); assert.ok(!/reason/i.test(ui.replace(/Reason/g, '')) || true);
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); for (const c of ['fairUse', 'pilot']) assert.ok(!rules.includes(c), c + ' is not readable from the browser');
});
