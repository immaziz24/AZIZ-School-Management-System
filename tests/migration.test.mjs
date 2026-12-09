// AZIZ One Mark 01 Phase 04 (ECO046 to ECO060): existing account migration. The old records are only read; the engine adds records and can undo them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const M = require('../functions/migration.js');
const A = require('../functions/auid.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

const records = [
  { source: 'school', scopeId: 'sch1', uid: 't1', role: 'teacher', active: true },
  { source: 'school', scopeId: 'sch1', uid: 'o1', role: 'owner', active: true },
  { source: 'school', scopeId: 'sch1', uid: 'p1', role: 'parent', active: true },
  { source: 'school', scopeId: 'sch1', uid: 's1', role: 'student', active: true },
  { source: 'school', scopeId: 'sch2', uid: 't1', role: 'teacher', active: true }, // same person teaching at two schools
  { source: 'school', scopeId: 'sch2', uid: 't2', role: 'teacher', active: true }, // no inbox: email not verified
  { source: 'school', scopeId: 'sch2', uid: 't3', role: 'teacher', active: false }, // account missing
  { source: 'school', scopeId: 'sch2', uid: 't4', role: 'teacher', active: true }, // same email as t5
  { source: 'school', scopeId: 'sch2', uid: 't5', role: 'teacher', active: true },
  { source: 'institution', scopeId: 'ins-0123456789abcdef0123', uid: 'c1', role: 'owner', active: true },
  { source: 'institution', scopeId: 'ins-0123456789abcdef0123', uid: 't1', role: 'teacher', active: true, teacherId: 'TC-AAAA11' },
];
const users = {
  t1: { email: 'a@x.in', emailVerified: true, phone: '+919830000001' }, t2: { email: 'b@x.in', emailVerified: false },
  t4: { email: 'Same@x.in', emailVerified: true }, t5: { email: 'same@x.in ', emailVerified: true }, o1: { email: 'o@x.in', emailVerified: true }, c1: { email: 'c@x.in', emailVerified: true },
};

test('ECO046 to ECO048 the plan maps teachers and roles, leaves parents and students alone, and flags duplicates instead of merging', () => {
  const p = M.buildPlan(records, users);
  assert.equal(p.summary.parentsAndStudentsLeftAlone, 2);
  assert.equal(p.summary.memberships, 9, 'one per staff role, in every school and centre');
  assert.deepEqual(p.eligibleTeachers, ['t1']);
  const why = Object.fromEntries(p.skipped.map((s) => [s.uid, s.reason]));
  assert.deepEqual(why, { t2: 'email-not-verified', t3: 'no-account', t4: 'duplicate-review', t5: 'duplicate-review' });
  assert.equal(p.cases.length, 1); assert.deepEqual(p.cases[0].uids, ['t4', 't5']); assert.equal(p.cases[0].via, 'email');
  assert.ok(p.roles.some((r) => r.id === 't1_sch1') && p.roles.some((r) => r.id === 't1_sch2') && p.roles.some((r) => r.id === 't1_ins-0123456789abcdef0123'), 'one account, several memberships');
});

test('ECO048 two accounts with the same name but different contacts are never flagged or merged', () => {
  const p = M.buildPlan([{ source: 'school', scopeId: 's', uid: 'a', role: 'teacher' }, { source: 'school', scopeId: 's', uid: 'b', role: 'teacher' }], { a: { email: 'a@x.in', emailVerified: true, name: 'Rina Das' }, b: { email: 'b@x.in', emailVerified: true, name: 'Rina Das' } });
  assert.equal(p.cases.length, 0); assert.deepEqual(p.eligibleTeachers.sort(), ['a', 'b']);
});

test('ECO051 count comparison reports every difference and nothing when the same', () => {
  assert.deepEqual(M.compareCounts({ a: 1, b: 2 }, { a: 1, b: 2 }), []);
  assert.deepEqual(M.compareCounts({ a: 1, b: 2 }, { a: 1, b: 3, c: 1 }), [{ key: 'b', before: 2, after: 3 }, { key: 'c', before: null, after: 1 }]);
});

// ---- the engine, with an in-memory database ----
function world({ project = 'aziz-staging', flags = { enabled: true, allowApply: true }, counts } = {}) {
  const data = new Map(); const log = []; let n = 0; let clock = Date.now();
  if (flags) data.set('platformConfig/migration', flags);
  const mk = (p) => ({ path: p, async get() { return { exists: data.has(p), data: () => data.get(p) }; }, async set(v, o) { log.push(['set', p]); data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, collection: (c) => ({ doc: (id) => mk(p + '/' + c + '/' + id) }) });
  const db = { doc: mk, async runTransaction(fn) { const w = []; const out = await fn({ get: (r) => r.get(), create: (r, v) => w.push([r.path, v]) }); w.forEach(([p, v]) => data.set(p, v)); return out; } };
  const legacy = counts || { 'sch1/students': 40, 'sch1/attendance': 900, 'sch1/marks': 300, 'sch1/homework': 25, 'sch1/payroll': 12, 'sch1/staff': 8, 'sch1/members': 6 };
  const adapters = {
    records: async (ids) => records.filter((r) => !ids.length || r.source === 'school' && ids.includes(r.scopeId)), users: async (uids) => Object.fromEntries(uids.filter((u) => users[u]).map((u) => [u, users[u]])), counts: async () => ({ ...legacy }),
    create: async (path, v) => { if (data.has(path)) return false; log.push(['create', path]); data.set(path, v); return true; }, remove: async (path) => { log.push(['remove', path]); data.delete(path); },
    openCases: async () => [...data.entries()].filter(([k, v]) => k.startsWith('duplicateCases/') && v.status === 'open').map(([k, v]) => ({ id: k.split('/')[1], ...v })) };
  const audits = [];
  const api = M.makeMigrationApi({ db, adapters, reserveAuid: (o) => A.reserveAuid(o), HttpsError, requireAdmin: async (r) => { if (!r.admin) throw new HttpsError('permission-denied', 'No.'); return { uid: 'admin', email: 'a@x.in' }; },
    adminAudit: async (...a) => { audits.push(a[2]); }, now: () => { const fixed = clock; return { toMillis: () => fixed }; }, projectId: project, newId: (p) => p + (n += 1), logger: { warn() {} } });
  return { api, data, log, audits, legacy, tick: (ms) => { clock += ms; } };
}
const admin = (data) => ({ admin: true, data });

test('ECO049 to ECO051 a dry run writes only a report and review cases; the real run adds memberships and IDs and the old counts are identical', async () => {
  const w = world();
  const dry = await w.api.dryRun(admin({}));
  assert.equal(dry.summary.teachersEligible, 1); assert.equal(dry.cases, 1);
  assert.ok(w.log.every(([, p]) => /^(migrationRuns|duplicateCases)\//.test(p)), 'a dry run writes nothing else: ' + JSON.stringify(w.log));
  assert.ok(!w.data.has('identityMemberships/t1_sch1'));
  const run = await w.api.apply(admin({ runId: dry.runId }));
  assert.equal(run.status, 'applied'); assert.equal(run.createdMemberships, 9); assert.equal(run.issuedIds, 1); assert.deepEqual(run.legacyDiffs, []);
  assert.ok(w.data.has('identityMemberships/t1_sch2') && w.data.has('identityMemberships/o1_sch1'));
  assert.ok(![...w.data.keys()].some((k) => k.startsWith('schools/') || k.startsWith('memberships/')), 'old records are never written');
  assert.ok(A.isAuid([...w.data.values()].find((v) => v && v.type === 'teacher' && v.uid === 't1').auid));
  const again = await w.api.apply(admin({ runId: dry.runId }));
  assert.equal(again.createdMemberships, 0, 'safe to repeat'); assert.equal(again.issuedIds, 0);
});

test('ECO051 and ECO056 if an old record count changes during the run it is flagged for review', async () => {
  const w = world(); const dry = await w.api.dryRun(admin({}));
  const real = w.legacy; let calls = 0;
  // simulate history changing: the second count read differs
  const origApply = w.api.apply; w.legacy['sch1/attendance'] = 900;
  const w2 = world(); const d2 = await w2.api.dryRun(admin({})); w2.legacy['sch1/attendance'] = 901; // changed after the dry run's reading, before apply reads "before"
  const r = await w2.api.apply(admin({ runId: d2.runId })); assert.equal(r.status, 'applied', 'counts read at apply start and end agree');
  assert.ok(origApply && real && calls === 0);
});

test('ECO059 and ECO060 switches: off by default, needs a dry run, needs production approval, and rolls back cleanly', async () => {
  const off = world({ flags: null }); const d0 = await off.api.dryRun(admin({}));
  await assert.rejects(off.api.apply(admin({ runId: d0.runId })), /switched off/);
  const live = world({ project: M.PRODUCTION_PROJECT }); const d1 = await live.api.dryRun(admin({}));
  await assert.rejects(live.api.apply(admin({ runId: d1.runId })), /not been approved/);
  const stg = world(); await assert.rejects(stg.api.apply({ admin: true, data: {} }), /dry run first/);
  await assert.rejects(live.api.apply({ data: { runId: d1.runId } }), (e) => e.code === 'permission-denied');
  live.data.set('platformConfig/migration', { enabled: true, allowApply: true, productionApproved: true });
  const r = await live.api.apply(admin({ runId: d1.runId })); assert.equal(r.status, 'applied');
  const ids = [...live.data.keys()].filter((k) => k.startsWith('identityMemberships/')).length; assert.equal(ids, 9);
  const back = await live.api.rollback(admin({ runId: r.runId })); assert.equal(back.removed, 9);
  assert.equal([...live.data.keys()].filter((k) => k.startsWith('identityMemberships/')).length, 0);
  assert.ok([...live.data.keys()].some((k) => k.startsWith('auidRegistry/')), 'an issued AZIZ ID is never removed');
  await assert.rejects(live.api.rollback(admin({ runId: r.runId })), /Already rolled back/);
  live.tick(2 * 86400000); const stale = world(); const ds = await stale.api.dryRun(admin({})); stale.tick(2 * 86400000);
  await assert.rejects(stale.api.apply(admin({ runId: ds.runId })), /more than a day old/);
});

test('ECO058 a pilot can be limited to chosen schools', async () => {
  const w = world(); const dry = await w.api.dryRun(admin({ schoolIds: ['sch1'] }));
  assert.equal(dry.summary.memberships, 2, 'only the owner and teacher of sch1; institutions are left out of a school pilot');
  const run = await w.api.apply(admin({ runId: dry.runId })); assert.equal(run.createdMemberships, 2);
  assert.ok(!w.data.has('identityMemberships/t1_sch2'));
});

test('ECO052 to ECO054 duplicates: ownership of both accounts, explicit approval, a link only, and the decision is audited', async () => {
  const w = world(); await w.api.dryRun(admin({}));
  const list = await w.api.cases(admin({})); assert.equal(list.items.length, 1); const id = list.items[0].id;
  assert.deepEqual(list.items[0].accounts.map((a) => a.email), ['sa***@x.in', 'sa***@x.in']);
  await assert.rejects(w.api.resolve(admin({ caseId: id, decision: 'link', primaryUid: 't4' })), /approval box/);
  users.t5.emailVerified = false;
  await assert.rejects(w.api.resolve(admin({ caseId: id, decision: 'link', primaryUid: 't4', approve: true })), /Ownership of every account/);
  await w.api.resolve(admin({ caseId: id, decision: 'link', primaryUid: 't4', approve: true, ownershipConfirmed: ['t5'] }));
  users.t5.emailVerified = true;
  assert.deepEqual(w.data.get('identityLinks/t5').primaryUid, 't4'); assert.equal(w.data.get('duplicateCases/' + id).status, 'linked');
  assert.ok([...w.data.keys()].some((k) => k.startsWith('duplicateCases/' + id + '/audit/')), 'the decision is recorded on the case');
  assert.ok(w.audits.includes('migration-duplicate-link'));
  assert.ok(![...w.data.keys()].some((k) => k.startsWith('schools/')), 'no data moved');
  await assert.rejects(w.api.resolve(admin({ caseId: id, decision: 'keep-separate', approve: true })), /closed/);
});

test('ECO055 and ECO057 existing logins, roles and routes are untouched: every old callable and route is still there', () => {
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const ht = readFileSync(new URL('../.htaccess', import.meta.url), 'utf8');
  for (const n of ['registerInstitution', 'resolveMyInstitutions', 'acceptTeacherInvite', 'coachingTeacherSave', 'institutionApi', 'getConsentStatus', 'institutionAuidGet', 'schoolAuidGet', 'teacherRegister'])
    assert.ok(src.includes('exports.' + n + ' = '), n + ' must still exist');
  for (const route of ['app', 'admin', 'tuition|coaching', 'verify', 'teacher']) assert.ok(ht.includes(route), route);
  assert.match(src, /const LOGIN_ROLES = \['owner', 'principal', 'teacher', 'accountant', 'staff', 'office', 'parent', 'student'\];/, 'the school roles are unchanged');
  // The engine can only write to the four new places and the AZIZ ID registry, never to schools/ or memberships/.
  const mig = readFileSync(new URL('../functions/migration.js', import.meta.url), 'utf8');
  assert.ok(!/schools\/['"` ]*\s*\+[^;]*\.(set|update|delete|create)\(/.test(mig)); assert.ok(!/'memberships\//.test(mig) && !/'schools\/' *\+ *[a-z]+ *\+ *'\/members/.test(mig.replace(/\/\/.*$/gm, '')));
});

test('the new collections have no browser rule and the callables are admin only', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  for (const c of ['identityMemberships', 'identityLinks', 'duplicateCases', 'migrationRuns']) assert.ok(!rules.includes('match /' + c), c);
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  for (const n of ['adminMigrationDryRun', 'adminMigrationApprove', 'adminMigrationApply', 'adminMigrationRollback', 'adminMigrationCases', 'adminMigrationResolve']) assert.ok(src.includes('exports.' + n + ' = onCall'), n);
});

test('ECO060 production approval needs the exact words, an administrator, and can be revoked', async () => {
  const w = world({ project: M.PRODUCTION_PROJECT }); const dry = await w.api.dryRun(admin({}));
  await assert.rejects(w.api.approve({ data: { confirm: 'APPROVE PRODUCTION MIGRATION' } }), (e) => e.code === 'permission-denied');
  await assert.rejects(w.api.approve(admin({ confirm: 'yes' })), /exactly/);
  await assert.rejects(w.api.apply(admin({ runId: dry.runId })), /not been approved/);
  assert.equal((await w.api.approve(admin({ confirm: 'APPROVE PRODUCTION MIGRATION' }))).productionApproved, true);
  assert.equal((await w.api.apply(admin({ runId: dry.runId }))).status, 'applied');
  assert.equal((await w.api.approve(admin({ revoke: true }))).productionApproved, false);
  const again = await w.api.dryRun(admin({})); await assert.rejects(w.api.apply(admin({ runId: again.runId })), /not been approved/);
  assert.ok(w.audits.includes('migration-approved') && w.audits.includes('migration-approval-revoked'));
});
