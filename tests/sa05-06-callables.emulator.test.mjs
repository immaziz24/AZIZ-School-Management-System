// Access Control PDF 05, SA-M03 (ACC136-ACC145) with the REAL function code on the Firestore emulator: exceptions for one school (checks,
// approval, recent sign-in, server-time expiry, revoke, copy, limits), institution detail, feature states, beta groups, rollout steps, the
// emergency block and its rollback rule, notices written once, and that no school record, bill or owner switch is ever changed. Synthetic only.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-sa05'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let E; let L;
before(async () => { if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); E = require('./acc-evaluator'); L = require('./acc-lifecycle'); });
const now = () => Math.floor(Date.now() / 1000);
const req = (uid, data, authAgo = 30) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: now() - authAgo } } : undefined, data: data || {} });
const run = (uid, data, authAgo) => fn.adminAccLifecycle.run(req(uid, data, authAgo));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return 'ok'; } catch (e) { return String(e.message); } };
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const inDays = (n) => new Date(Date.now() + 330 * 60000 + n * 86400000).toISOString().slice(0, 10);
const snapshotSchools = async () => { const out = {}; for (const s of (await db.collection('schools').get()).docs) { out[s.id] = JSON.stringify(s.data()); for (const c of await s.ref.listCollections()) { if (c.id === 'platformInbox') continue; for (const d of (await c.get()).docs) out[s.id + '/' + c.id + '/' + d.id] = JSON.stringify(d.data()); } } return out; }; // the owner's inbox gets notices (ACC145); nothing else may change
const PUSH = 'school.owner.pushlog'; // Elite and above, owner on, principal view
beforeEach(async () => {
  if (!host) return; await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  for (const [uid, perms] of [['ops', { ops: true }], ['aud', { audit: true }], ['sup', { support: true }], ['fin', { finance: true }]]) await db.doc('platformStaff/' + uid).set({ status: 'active', perms });
  for (const [p, st, sf] of [['light', 150, 15], ['starter', 300, 30], ['elite', 750, 75], ['growth', 1500, 150]]) await db.doc('plans/' + p).set({ name: p, studentLimit: st, staffLimit: sf, storageMb: 1024 });
  for (const [id, name, bill] of [['abcd-school', 'ABCD School', { plan: 'starter', status: 'active', amount: 1999 }], ['lite-school', 'Lite School', { plan: 'light', status: 'active' }], ['other-school', 'Other School', { plan: 'elite', status: 'active' }]]) {
    await db.doc('schools/' + id).set({ name }); await db.doc('schools/' + id + '/billing/main').set(bill); await db.doc('schools/' + id + '/members/own-' + id).set({ role: 'owner', active: true });
    await db.doc('schools/' + id + '/students/s1').set({ name: 'Synthetic One' });
  }
  await db.doc('schools/abcd-school/settings/principalPolicy').set({ levels: { pushlog: false }, revision: 1 });
  await db.doc('institutions/ins-0123456789abcdef0123').set({ type: 'coaching', name: 'Coach Point', status: 'active', usage: { students: 4 }, limits: { students: 50 } });
});

test('ACC136/ACC140 who may do what: founder all; operations asks and revokes; support and audit read; finance staff, school owners and anonymous nothing', { skip }, async () => {
  for (const u of ['founder', 'ops', 'aud', 'sup']) assert.equal(await code(run(u, { action: 'exceptions' })), 'ok', u);
  for (const u of ['fin', 'own-abcd-school']) assert.equal(await code(run(u, { action: 'exceptions' })), 'permission-denied', u);
  assert.equal(await code(run('', { action: 'exceptions' })), 'unauthenticated');
  const ask = { action: 'request', institutionId: 'abcd-school', type: 'feature', feature: PUSH, kind: 'trial', startDate: today(), days: 30, purpose: 'Pilot for the owner' };
  assert.equal(await code(run('aud', ask)), 'permission-denied', 'audit cannot ask');
  const r = await run('ops', ask); assert.equal(r.ok, true); assert.equal(r.item.status, 'requested');
  assert.equal(await code(run('ops', { action: 'approve', id: r.id })), 'permission-denied', 'only the founder approves');
  assert.equal(await code(run('ops', { action: 'state-set', feature: PUSH, state: 'maintenance' })), 'permission-denied', 'only the founder changes states');
  assert.equal(await code(run('ops', { action: 'block', feature: PUSH })), 'permission-denied', 'only the founder blocks');
});

test('ACC137/ACC138 checks: unsupported "Live Classes", wildcard, Light family portal, protected, already open, wrong role, too long, past date, staff purpose; a good one shows before/after', { skip }, async () => {
  const base = { action: 'check', institutionId: 'abcd-school', type: 'feature', kind: 'trial', startDate: today(), days: 30 };
  const reasons = async (extra) => (await run('founder', { ...base, ...extra })).errors.map((e) => e.reason);
  assert.deepEqual(await reasons({ feature: 'school.owner.live-classes' }), ['unknown-feature'], 'PDF example: only if the code supports it');
  assert.deepEqual(await reasons({ feature: 'school.owner.*' }), ['wildcard']);
  assert.ok((await reasons({ institutionId: 'lite-school', feature: 'school.portal.homework' })).includes('light-family'));
  const prot = require('./acc-catalogue').catalogue().entries.find((e) => e.protected); assert.ok((await reasons({ feature: prot.id })).includes('protected'));
  assert.deepEqual(await reasons({ feature: 'school.owner.homework-owner' }), ['already-open'], 'Starter already has Homework');
  assert.deepEqual(await reasons({ feature: PUSH, roles: ['student'] }), ['unsupported-role']);
  assert.deepEqual(await reasons({ feature: PUSH, days: 120 }), ['too-long']);
  assert.deepEqual(await reasons({ feature: PUSH, startDate: inDays(-5) }), ['in-the-past']);
  assert.deepEqual(await reasons({ institutionId: 'no-such-school', feature: PUSH }), ['unknown-institution']);
  assert.ok((await reasons({ feature: require('./acc-catalogue').catalogue().entries.find((e) => e.institutions.includes('school') && e.model !== 'plan').id })).includes('not-plan-controlled'));
  const ok = await run('founder', { ...base, feature: PUSH });
  assert.equal(ok.ok, true); assert.deepEqual(ok.diff.owner, { before: false, after: true, needsOwnerSwitch: false }); assert.equal(ok.diff.principal.needsOwnerSwitch, true, 'others still need the owner\'s own switch');
  assert.deepEqual((await run('ops', { ...base, action: 'request', feature: PUSH })).errors.map((e) => e.reason), ['purpose'], 'staff must give the purpose');
  assert.equal((await run('founder', { ...base, action: 'request', feature: PUSH })).ok, true, 'the founder needs no reason');
  // limits: only above the plan and only up to the next plan; never for a school with no plan lock
  const lim = async (value) => (await run('founder', { ...base, type: 'limit', limit: 'studentLimit', value })).errors.map((e) => e.reason);
  assert.deepEqual(await lim(250), ['not-a-raise']); assert.deepEqual(await lim(900), ['raise-too-big']); assert.deepEqual(await lim(700), []);
});

test('ACC138/ACC139 approve needs a recent sign-in; active on server time; revoke works at once; bill, school and owner switches untouched; one notice each', { skip }, async () => {
  const before = await snapshotSchools();
  const r = await run('founder', { action: 'request', institutionId: 'abcd-school', type: 'feature', feature: PUSH, kind: 'trial', startDate: today(), days: 30 });
  assert.match(await msg(run('founder', { action: 'approve', id: r.id }, 3600)), /RECENT_LOGIN_REQUIRED/);
  const a = await run('founder', { action: 'approve', id: r.id }); assert.equal(a.item.status, 'active'); assert.equal(a.item.billing, 'unchanged');
  assert.equal(await code(run('founder', { action: 'approve', id: r.id })), 'failed-precondition', 'cannot approve twice');
  const x = (await db.doc('platformAccExceptions/' + r.id).get()).data(); const q = { feature: PUSH, institutionType: 'school', institutionId: 'abcd-school', role: 'owner', action: 'view', plan: 'starter', nowMs: Date.now() };
  assert.equal(E.decide({ ...q, exceptions: [x] }).allowed, true); assert.equal(E.decide({ ...q, exceptions: [x], institutionId: 'other-school' }).allowed, false, 'no other school');
  assert.equal(E.decide({ ...q, exceptions: [x], nowMs: x.endMs + 1 }).allowed, false, 'expiry needs no clean-up job');
  assert.equal(L.statusAt(x, x.endMs + 1), 'expired'); assert.equal(L.statusAt(x, x.startMs - 1), 'scheduled');
  const audits = (await db.collection('platformAudit').get()).docs.map((d) => d.data().action); assert.ok(audits.includes('acc-exception-requested') && audits.includes('acc-exception-approved'));
  assert.ok((await db.doc('platformAccNotices/exc-' + r.id + '-approved').get()).exists);
  const v = await run('ops', { action: 'revoke', id: r.id }); assert.equal(v.item.status, 'revoked');
  assert.equal(E.decide({ ...q, exceptions: [(await db.doc('platformAccExceptions/' + r.id).get()).data()] }).allowed, false, 'revoked counts for nothing');
  assert.equal(await code(run('ops', { action: 'revoke', id: r.id })), 'failed-precondition');
  assert.equal((await db.collection('platformAccExceptionEvents').get()).size, 3, 'requested, approved, revoked: kept for ever');
  assert.deepEqual(await snapshotSchools(), before, 'no school record, bill or owner switch changed');
  // copy: a new request for another school that needs its own approval
  const c = await run('ops', { action: 'copy', id: r.id, institutionId: 'lite-school', startDate: today(), purpose: 'Same trial' }); assert.equal(c.item.status, 'requested'); assert.equal(c.item.copiedFrom, r.id);
  const later = await run('founder', { action: 'request', institutionId: 'abcd-school', type: 'feature', feature: PUSH, kind: 'trial', startDate: inDays(3), days: 10, approveNow: true });
  assert.equal(later.item.status, 'scheduled', 'the founder\'s own request approved in one step, starting later');
  const list = await run('aud', { action: 'exceptions', institutionId: 'abcd-school' }); assert.deepEqual(list.counts, { revoked: 1, scheduled: 1 }); assert.equal(list.total, 2);
  assert.equal((await run('aud', { action: 'exceptions', status: 'requested' })).items.length, 1);
});

test('ACC136 institution detail: one school by its ID, counts not people, owner choices apart; names give IDs only; coaching centres too', { skip }, async () => {
  await run('founder', { action: 'request', institutionId: 'abcd-school', type: 'feature', feature: PUSH, kind: 'trial', startDate: today(), days: 30, approveNow: true });
  const d = (await run('sup', { action: 'institution', id: 'abcd-school' })).institution;
  assert.equal(d.id, 'abcd-school'); assert.equal(d.gate, 'starter'); assert.equal(d.usage.students, 1); assert.equal(d.limits.studentLimit, 300);
  assert.equal(d.openWithExceptions.owner, d.open.owner + 1, 'the exception adds exactly one owner screen'); assert.equal(d.ownerPolicy.principalOff, 1); assert.equal(d.exceptions.length, 1);
  assert.ok(!JSON.stringify(d).includes('Synthetic One'), 'no student names');
  assert.deepEqual((await run('sup', { action: 'search', q: 'ABCD' })).results, [{ id: 'abcd-school', name: 'ABCD School', type: 'school' }]);
  assert.deepEqual((await run('sup', { action: 'search', q: 'coach' })).results.map((x) => x.type), ['coaching']);
  assert.equal((await run('sup', { action: 'institution', id: 'ins-0123456789abcdef0123' })).institution.type, 'coaching');
  assert.equal(await code(run('sup', { action: 'institution', id: 'nope-school' })), 'not-found');
});

test('ACC141-ACC145 states: block pauses writes (reading stays), alert and one notice; mandatory never blocked; beta needs real schools; rollout steps; stop; rollback keeps blocks', { skip }, async () => {
  const EX = 'school.owner.exam-setup'; const q = { feature: EX, institutionType: 'school', institutionId: 'abcd-school', role: 'owner', plan: 'starter', nowMs: Date.now() };
  const s1 = await run('founder', { action: 'block', feature: EX, notice: 'Back soon' }); assert.equal(s1.states[EX].state, 'maintenance'); assert.equal(s1.states[EX].security, true);
  assert.equal(E.decide({ ...q, action: 'create', global: s1.states }).allowed, false); assert.equal(E.decide({ ...q, action: 'view', global: s1.states }).allowed, true, 'reading stays');
  assert.ok((await db.doc('platformAlerts/acc-block-r1').get()).exists, 'alert raised');
  const mand = require('./acc-catalogue').catalogue().entries.find((e) => e.mandatory && e.institutions.includes('school'));
  assert.equal(await code(run('founder', { action: 'block', feature: mand.id })), 'failed-precondition', 'account and navigation screens are never a switch');
  assert.match(await msg(run('founder', { action: 'state-set', feature: PUSH, state: 'beta', tenants: ['ghost-school'] })), /not a school/);
  assert.match(await msg(run('founder', { action: 'state-set', feature: PUSH, state: 'beta', tenants: [] })), /at least one/);
  assert.match(await msg(run('founder', { action: 'state-set', feature: PUSH, state: 'paused' })), /Unknown state/, 'unknown states refused');
  const s2 = await run('founder', { action: 'state-set', feature: PUSH, state: 'beta', tenants: ['other-school'], stages: [{ tenants: ['abcd-school'] }] });
  const pq = { feature: PUSH, institutionType: 'school', role: 'owner', action: 'view', plan: 'elite', nowMs: Date.now(), global: s2.states };
  assert.equal(E.decide({ ...pq, institutionId: 'other-school' }).allowed, true); assert.equal(E.decide({ ...pq, institutionId: 'abcd-school' }).allowed, false, 'not in the group yet');
  const s3 = await run('founder', { action: 'rollout-advance', feature: PUSH }); assert.deepEqual(s3.states[PUSH].tenants, ['other-school', 'abcd-school']);
  assert.equal(await code(run('founder', { action: 'rollout-advance', feature: PUSH })), 'failed-precondition', 'nothing left');
  await run('founder', { action: 'state-set', feature: PUSH, state: 'beta', tenants: ['other-school'], stages: [{ tenants: ['abcd-school'] }] });
  assert.equal(await code(run('ops', { action: 'rollout-advance', feature: PUSH })), 'permission-denied', 'operations staff cannot grow a rollout');
  assert.equal((await run('ops', { action: 'rollout-halt', feature: PUSH })).states[PUSH].halted, true, 'but may stop one (it only reduces)');
  assert.match(await msg(run('founder', { action: 'rollout-advance', feature: PUSH })), /stopped/, 'a stopped rollout does not grow');
  const back = await run('founder', { action: 'states-rollback', toRevision: 0 }); assert.deepEqual(Object.keys(back.states), [EX], 'back to nothing, but the emergency block stays');
  assert.equal(back.history[0].rollbackOf, 0);
  const pub = await fn.accFeatureStates.run(req('own-abcd-school', {})); assert.equal(pub.features[EX].notice, 'Back soon'); assert.ok(!JSON.stringify(pub).includes('other-school'), 'groups are never shown to users');
  const un = await run('founder', { action: 'unblock', feature: EX }); assert.deepEqual(un.states, {});
  const notices = (await db.collection('platformAccNotices').get()).docs.map((d) => d.id); assert.equal(new Set(notices).size, notices.length);
  for (let i = 1; i < un.latestRevision; i += 1) assert.equal(await code(db.doc('platformAccStateHistory/r' + String(i).padStart(6, '0')).create({ x: 1 })), 6, 'versions are created once (ALREADY_EXISTS)');
});
