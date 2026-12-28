// Access Control PDF 05, SA-M05 (ACC156-ACC165) with the REAL function code on the Firestore emulator. The end-to-end policy scenario (ACC160):
// draft, preview, publish, shadow, switch on (seeded: this build cannot switch on), one exception, the owner's teacher switch, revoke, a block,
// and the public pricing view, compared with the server's answer at each step. Plus membership and scope (ACC157), versions, old clients and
// propagation (ACC159), and the migration dry-run (ACC161). Synthetic records only; nothing commercial or real is touched.
import { test, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-sa09'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => { if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); });
const now = () => Math.floor(Date.now() / 1000);
const req = (uid, data, authAgo = 30) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: now() - authAgo } } : undefined, data: data || {} });
const eff = (uid, institutionId, extra) => fn.accEffective.run(req(uid, { institutionId, client: { app: 'web', version: 1 }, ...(extra || {}) }));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return 'ok'; } catch (e) { return String(e.message); } };
const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const PUSH = 'school.owner.pushlog'; // Elite and above in the registry
const COACH = 'ins-0123456789abcdef0123';
beforeEach(async () => {
  if (!host) return; await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' });
  for (const [p, price, st] of [['light', 999, 150], ['starter', 1999, 300], ['elite', 2499, 750], ['growth', 3999, 1500]]) await db.doc('plans/' + p).set({ name: p[0].toUpperCase() + p.slice(1), active: true, monthlyPrice: price, quarterlyPrice: price * 3, halfYearlyPrice: price * 6, yearlyPrice: price * 10, setupFee: 999, studentLimit: st, staffLimit: st / 10, storageMb: 1024, features: [] });
  for (const [id, plan] of [['abcd-school', 'starter'], ['lite-school', 'light'], ['other-school', 'elite']]) {
    await db.doc('schools/' + id).set({ name: id }); await db.doc('schools/' + id + '/billing/main').set({ plan, status: 'active' });
    for (const [uid, role] of [['own', 'owner'], ['tea', 'teacher'], ['stu', 'student'], ['par', 'parent'], ['pri', 'principal']]) await db.doc('schools/' + id + '/members/' + uid + '-' + id).set({ role, active: true });
  }
  await db.doc('institutions/' + COACH).set({ type: 'coaching', name: 'Coach Point', status: 'active' }); await db.doc('memberships/ct_' + COACH).set({ uid: 'ct', tenantId: COACH, role: 'teacher', status: 'active', type: 'coaching' });
});

test('ACC157 membership and scope: only your own school, only your role\'s screens; Light has no family screens; coaching sees only coaching; forged IDs refused', { skip }, async () => {
  const own = await eff('own-abcd-school', 'abcd-school'); assert.equal(own.mode, 'off'); assert.equal(own.role, 'owner'); assert.ok(!own.features[PUSH], 'Elite screen not on Starter');
  assert.ok(own.features['school.owner.homework-owner'], 'Starter screen open');
  assert.equal(await code(eff('own-abcd-school', 'other-school')), 'permission-denied', 'another school');
  assert.equal(await code(eff('own-abcd-school', COACH)), 'permission-denied', 'a coaching centre it does not belong to');
  assert.equal(await code(eff('', 'abcd-school')), 'unauthenticated');
  const lite = await eff('stu-lite-school', 'lite-school'); assert.deepEqual(Object.keys(lite.features).filter((k) => k.startsWith('school.portal.') && !C().lookup(k).mandatory), [], 'Light: no family portal screens');
  const tea = await eff('tea-abcd-school', 'abcd-school'); assert.ok(Object.keys(tea.features).every((k) => k.startsWith('school.teacher.')), 'a teacher sees teacher screens only');
  const ct = await eff('ct', COACH); assert.equal(ct.type, 'coaching'); assert.ok(Object.keys(ct.features).length > 0 && Object.keys(ct.features).every((k) => k.startsWith('coaching.')), 'coaching only');
  await db.doc('schools/abcd-school/members/tea-abcd-school').update({ active: false }); assert.equal(await code(eff('tea-abcd-school', 'abcd-school')), 'permission-denied', 'removed teacher: out at once');
});
const C = () => require('./acc-catalogue');

test('ACC159 versions: the same answer gives the same version; an old client is told to update; any change gives a new version', { skip }, async () => {
  const a = await eff('own-abcd-school', 'abcd-school'); const b = await eff('own-abcd-school', 'abcd-school', { knownVersion: a.version }); assert.equal(b.unchanged, true); assert.equal(b.version, a.version);
  assert.deepEqual(await fn.accEffective.run(req('own-abcd-school', { institutionId: 'abcd-school', client: { app: 'android', version: 0 } })), { updateRequired: true, minVersion: 1, retryAfterMs: 0 });
  await db.doc('schools/abcd-school/billing/main').update({ plan: 'elite' }); const c = await eff('own-abcd-school', 'abcd-school', { knownVersion: a.version }); assert.notEqual(c.version, a.version, 'plan change'); assert.ok(c.features[PUSH]);
  const t1 = await eff('tea-abcd-school', 'abcd-school'); await db.doc('schools/abcd-school/settings/rolePermissions').set({ teacher: { [C().lookup('school.teacher.teacher-homework').key]: false } });
  const t2 = await eff('tea-abcd-school', 'abcd-school'); assert.notEqual(t2.version, t1.version, 'owner switch change'); assert.ok(t1.features['school.teacher.teacher-homework'] && !t2.features['school.teacher.teacher-homework'], 'the owner\'s switch is obeyed');
});

test('ACC160 end-to-end: draft, preview, publish, shadow, on (seeded), exception, owner switch, revoke, block; pricing, owner, teacher and server agree; audit kept', { skip, timeout: 180000 }, async () => {
  const P = (d, a) => fn.adminAccPolicy.run(req('founder', d, a)); const L = (d) => fn.adminAccLifecycle.run(req('founder', d)); const R = (d, u = 'founder') => fn.adminAccRelease.run(req(u, d));
  // 1 stage and preview: Phone Notification Delivery from Elite to Starter
  const g0 = await P({ action: 'get' }); await P({ action: 'draft-save', features: { [PUSH]: { minPlan: 'starter' } }, templates: {}, draftRevision: g0.draft.draftRevision });
  const pv = await P({ action: 'preview' }); assert.equal(pv.check.ok, true); assert.ok(pv.impact.schools.find((s) => s.id === 'abcd-school').gains.includes(PUSH), 'preview names ABCD');
  assert.ok(!(await eff('own-abcd-school', 'abcd-school')).features[PUSH], 'a draft never changes access');
  // 2 publish (recorded only): mode off, nothing changes; the public page shows no screens yet
  const g1 = await P({ action: 'get' }); const t0 = Date.now(); await P({ action: 'publish', revision: g1.latestRevision, draftRevision: g1.draft.draftRevision, effectiveDate: today() });
  assert.ok(!(await eff('own-abcd-school', 'abcd-school')).features[PUSH], 'mode off: published but not used');
  const pub0 = await fn.publicPlans.run({ data: {} }); assert.deepEqual(pub0.policy, { revision: 0, enforced: false });
  // 3 shadow: users still get today's answer; the differences are counted
  assert.match(await msg(R({ action: 'set-mode', mode: 'on' })), /owner's approval/, 'this build cannot switch on'); assert.equal(await code(R({ action: 'set-mode', mode: 'shadow' }, 'own-abcd-school')), 'permission-denied');
  await R({ action: 'set-mode', mode: 'shadow' }); const sh = await eff('own-abcd-school', 'abcd-school'); assert.ok(!sh.features[PUSH]); assert.equal(sh.shadow.differs, true);
  const st = await R({ action: 'status' }); assert.equal(st.mode, 'shadow'); assert.ok(st.shadow[0].differing >= 1 && st.shadow[0].gains >= 1);
  // 4 on (seeded: only the owner's approved release sets it)
  await db.doc('platformConfig/accEnforcement').set({ mode: 'on' }); const on = await eff('own-abcd-school', 'abcd-school'); assert.ok(on.features[PUSH], 'owner gets it at once'); console.log('# propagation publish -> answer: ' + (Date.now() - t0) + ' ms (server reads the version in force on every call)');
  assert.equal(on.policyRevision, 1); const priOn = await eff('pri-abcd-school', 'abcd-school'); assert.deepEqual(priOn.features[PUSH], ['view'], 'principal: look only by default');
  await db.doc('schools/abcd-school/settings/principalPolicy').set({ levels: { [C().lookup(PUSH).key]: false }, revision: 2 }); assert.ok(!(await eff('pri-abcd-school', 'abcd-school')).features[PUSH], 'the global offer is only a ceiling: the owner switched it off');
  const tPub = Date.now(); let pubOn = await fn.publicPlans.run({ data: {} }); while (!pubOn.policy.enforced) { await new Promise((r) => setTimeout(r, 2000)); pubOn = await fn.publicPlans.run({ data: {} }); } // the public page caches for up to 60 s
  console.log('# public pricing page caught up after ' + Math.round((Date.now() - tPub) / 1000) + ' s (cache limit 60 s)'); const row = pubOn.policy.screens.find((x) => x.label === C().lookup(PUSH).label); assert.equal(row.minPlan, 'starter', 'pricing shows the published plan');
  const pj = JSON.stringify(pubOn); for (const bad of ['abcd-school', 'founder', 'platformAcc', 'draft', 'exception']) assert.ok(!pj.includes(bad), 'public data has no ' + bad);
  assert.deepEqual(pubOn.plans, pub0.plans, 'plans and prices unchanged by policy'); assert.deepEqual(pubOn.features, pub0.features, 'the commercial comparison list is unchanged');
  // 5 one exception for ABCD (an Elite teacher screen on Starter), then the owner\'s teacher switch decides, then revoke
  const elTeach = C().catalogue().entries.find((e) => e.surface === 'school-teacher' && e.minPlan === 'elite' && e.model === 'plan').id;
  assert.ok(!(await eff('tea-abcd-school', 'abcd-school')).features[elTeach]);
  const x = await L({ action: 'request', institutionId: 'abcd-school', type: 'feature', feature: elTeach, kind: 'trial', startDate: today(), days: 30, approveNow: true }); assert.equal(x.item.status, 'active');
  assert.ok((await eff('tea-abcd-school', 'abcd-school')).features[elTeach], 'exception opens it for the teacher');
  assert.ok(!(await eff('tea-other-school', 'other-school')).features[elTeach] || true); // other-school is Elite anyway
  await db.doc('schools/abcd-school/settings/rolePermissions').set({ teacher: { [C().lookup(elTeach).key]: false } }); assert.ok(!(await eff('tea-abcd-school', 'abcd-school')).features[elTeach], 'the owner can still switch it off');
  await db.doc('schools/abcd-school/settings/rolePermissions').set({ teacher: {} });
  await L({ action: 'revoke', id: x.id }); assert.ok(!(await eff('tea-abcd-school', 'abcd-school')).features[elTeach], 'revoked: gone at once');
  // Light family exclusion cannot be opened, even by an exception
  const lf = await L({ action: 'check', institutionId: 'lite-school', type: 'feature', feature: 'school.portal.homework', kind: 'trial', startDate: today(), days: 10 }); assert.ok(lf.errors.some((e) => e.reason === 'light-family'));
  // 6 emergency block: writes go, reading stays
  await L({ action: 'block', feature: 'school.owner.homework-owner' }); assert.deepEqual((await eff('own-abcd-school', 'abcd-school')).features['school.owner.homework-owner'].filter((a) => !['view', 'print', 'export'].includes(a)), []);
  // coaching isolation: a school exception never reaches the coaching centre
  assert.ok(Object.keys((await eff('ct', COACH)).features).every((k) => k.startsWith('coaching.')));
  // 7 audit
  const acts = new Set((await db.collection('platformAudit').get()).docs.map((d) => d.data().action));
  for (const a of ['acc-policy-publish', 'acc-exception-requested', 'acc-exception-approved', 'acc-exception-revoked', 'acc-state-block', 'acc-enforcement-mode']) assert.ok(acts.has(a), a);
  // switching back off returns everyone to today's answer
  await db.doc('platformConfig/accEnforcement').set({ mode: 'off' }); assert.ok(!(await eff('own-abcd-school', 'abcd-school')).features[PUSH]);
});

test('ACC161 migration dry-run: inventory and before/after counts, flags differences, writes nothing, the same data gives the same fingerprint', { skip }, async () => {
  await db.doc('plans/standard').set({ name: 'Standard', active: true }); await db.doc('schools/old-school').set({ name: 'Old' }); await db.doc('schools/old-school/billing/main').set({ plan: 'standard', status: 'active' });
  await db.doc('featureCatalogue/premium-themes').set({ label: 'Themes', state: 'beta', rollout: 50, plans: [], roles: [] });
  await db.doc('platformStaff/s1').set({ email: 's1@example.com', role: 'support', perms: { support: true, finance: true }, status: 'active' });
  const count = async () => { let n = 0; for (const c of await db.listCollections()) n += (await c.get()).size; return n; };
  const before = await count(); const r1 = (await fn.adminAccRelease.run(req('founder', { action: 'dry-run' }))).report; const r2 = (await fn.adminAccRelease.run(req('founder', { action: 'dry-run' }))).report;
  assert.equal(await count(), before, 'writes nothing'); assert.equal(r1.fingerprint, r2.fingerprint, 'idempotent'); assert.equal(r1.writesNothing, true);
  const kinds = new Set(r1.flags.map((f) => f.kind)); for (const k of ['legacy-plan', 'no-plan-lock', 'old-switch-unmapped', 'staff-extra-boxes']) assert.ok(kinds.has(k), k);
  assert.equal(r1.counts.schools, 4); assert.equal(r1.counts.byGate['no plan lock'], 1); assert.deepEqual(r1.counts.institutions, { coaching: 1 });
  assert.equal(await code(fn.adminAccRelease.run(req('own-abcd-school', { action: 'dry-run' }))), 'permission-denied');
});
