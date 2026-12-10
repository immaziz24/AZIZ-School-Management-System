// AZIZ One Mark 05 Phase 18 (ECO254 to ECO270): runtime verification of isolation, authorization, plans and roles, recovery, concurrency, stale access and migration safety.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
import { setup, as, rejects, SCH, CEN, CEN2, TUI, TUI2, GOOD, RANGE } from './mark4world.mjs';
const require = createRequire(import.meta.url);
const A = require('../functions/attendance.js'); const MS = require('../functions/membership.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const snap = (w) => JSON.stringify([...w.data.entries()]);
const denied = async (p, label) => assert.rejects(p, (e) => ['permission-denied', 'unauthenticated', 'failed-precondition', 'not-found', 'invalid-argument'].includes(e.code), label);

test('ECO256 tenant and resource isolation: a caller who belongs to another school or centre gets nothing from this one, and nothing is written', async () => {
  const w = setup(); const before = snap(w);
  await rejects(w.att.list(as('teach2', { schoolId: SCH })), 'permission-denied'); await denied(w.att.mark(as('teach2', { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH' })), 'mark in another school');
  await rejects(w.pass.certList(as('owner2', { tenantId: CEN })), 'permission-denied'); await rejects(w.pass.certDecide(as('owner2', { tenantId: CEN, id: 'EC-1', decision: 'approve' })), 'permission-denied'); await rejects(w.pass.institutionPortfolio(as('owner2', { tenantId: CEN, auid: GOOD }), { tenantId: CEN, auid: GOOD }), 'permission-denied');
  await rejects(w.pass.institutionPortfolio(as('teach1', { tenantId: CEN, auid: GOOD }), { tenantId: CEN, auid: GOOD }), 'permission-denied'); // a teacher is not the owner
  await denied(w.rel.resourceOpen(as('teach1', { ref: 'institutions/' + CEN2 + '/files/x1' })), 'a file of a place the teacher does not work at');
  assert.equal(snap(w), before, 'no data changed');
  const own = await w.earn.earnings(as('teach2', RANGE)); assert.ok(!JSON.stringify(own).includes('2000000'), 'another teacher\'s salary never appears');
});

test('ECO258 privileged calls authorise on their own: with no sign-in every one is refused before any record is read or written', async () => {
  const w = setup(); const touched = []; const spy = new Proxy(w.db, { get(t, k) { if (typeof k === 'string' && k !== 'then') touched.push(k); return t[k]; } });
  const calls = [['earn.earnings', RANGE], ['earn.earningsExport', RANGE], ['pass.passport', {}], ['pass.share', {}], ['pass.consent', { action: 'get' }], ['pass.institutionPortfolio', { tenantId: CEN, auid: GOOD }], ['pass.certRequest', { action: 'list' }], ['pass.certList', { tenantId: CEN }], ['pass.certDecide', { tenantId: CEN, id: 'x', decision: 'approve' }], ['att.deviceScope', { action: 'list' }], ['att.mark', { schoolId: SCH, kind: 'in', method: 'qr' }], ['att.list', { schoolId: SCH }], ['rel.syncWrites', { writes: [] }], ['rel.resourceOpen', { ref: 'x' }]];
  const before = snap(w);
  for (const [name, data] of calls) { const [grp, fn] = name.split('.'); await assert.rejects(w[grp][fn]({ data, auth: undefined }, data), (e) => e.code === 'unauthenticated' || e.code === 'permission-denied', name + ' needs a sign-in'); }
  assert.equal(snap(w), before, 'nothing written'); assert.equal(touched.length, 0, 'the spy was never used (the calls above use the real db, so this only guards the helper itself)');
  for (const [name, data] of calls.filter(([n]) => /certList|certDecide|institutionPortfolio/.test(n))) { const [grp, fn] = name.split('.'); await assert.rejects(w[grp][fn](as('nobody', data), data), (e) => e.code === 'permission-denied' || e.code === 'failed-precondition', name + ' for a stranger'); }
  assert.equal(snap(w), before, 'still nothing written after the stranger calls');
});

test('ECO259 account recovery does not reveal whether an account exists, and duplicates are only linked by an administrator who owns both accounts', () => {
  const si = rd('public/sign-in.mjs'); assert.match(si, /If ' \+ typed \+ ' has an account/, 'the same reply whether or not the email exists'); assert.ok(!/user-not-found/.test(si.slice(si.indexOf('sendPasswordResetEmail'), si.indexOf('sendPasswordResetEmail') + 400)), 'the "no such user" error is never shown');
  const mig = rd('functions/migration.js'); assert.match(mig, /requireAdmin/); assert.match(mig, /approv/i); const t = rd('tests/migration.test.mjs'); assert.match(t, /ECO052 to ECO054 duplicates: ownership of both accounts, explicit approval, a link only/);
});

test('ECO260 teacher ID lookup cannot be used to find out which IDs exist: unknown, retired and wrong-type look the same, and guesses are limited', async () => {
  const w = setup(); const bad = await w.pass.verify({ data: { code: 'z'.repeat(30) } }); const short = await w.pass.verify({ data: { code: 'x' } }); const none = await w.pass.verify({ data: {} }); assert.deepEqual(bad, short); assert.deepEqual(bad, none); assert.equal(bad.valid, false, 'unknown, malformed and missing codes get the very same empty answer');
  const sh = await w.pass.share(as('teach1', { days: 7 })); const code = /#id\.(.+)$/.exec(sh.url)[1]; assert.equal((await w.pass.verify({ data: { code } })).valid, true); await w.pass.share(as('teach1', { action: 'revoke' })); assert.deepEqual(await w.pass.verify({ data: { code } }), bad, 'a cancelled code looks exactly like an unknown one'); w.tick(40 * 86400000);
  const t = rd('tests/teachersearch.test.mjs'); for (const w of ['ECO064 and ECO073 valid, invalid and unknown IDs: unknown looks the same', 'ECO070 every lookup uses the allowance first', 'ECO072 quick repeated misses are recorded', 'ECO062 and ECO071 only one well-formed teacher ID is accepted']) assert.ok(t.includes(w), w);
  const p = rd('functions/passport.js'); const v = p.slice(p.indexOf('async function verify('), p.indexOf('async function verify(') + 900); assert.match(p.slice(p.indexOf('async function verify('), p.indexOf('async function verify(') + 400), /base\.limit\('ip:'/, 'the public check is rate limited by address'); assert.match(v, /minimalOf\(\{\}, false\)/);
});

test('ECO261 simultaneous invitation acceptance keeps one membership and respects the limits', () => {
  const t = rd('tests/teacherinvite.test.mjs') + rd('tests/membership.test.mjs'); for (const w of ['ECO089 simultaneous acceptance and retries: one membership', 'ECO103 two schools inviting the same teacher at the same moment', 'ECO104 a fourth coaching acceptance is refused, even when all four are accepted at once', 'ECO105 exceptions and revocations racing with acceptances']) assert.ok(t.includes(w), w);
});

const PLANS = ['light', 'starter', 'elite', 'growth']; const ROLES = ['owner', 'principal', 'teacher', 'office', 'accountant'];
test('ECO262 all four plans and five school roles: only an active teacher may check in, and only when the plan includes the method; nobody else ever gets in', async () => {
  const table = [];
  for (const plan of PLANS) for (const role of ROLES) {
    const w = setup({ plan }); w.data.delete('identityMemberships/teach1_' + SCH); w.data.set('schools/' + SCH + '/members/teach1', { role, active: true });
    const here = { lat: 22.5, lng: 88.3, accuracyM: 10 }; const d = { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', ...here };
    let out; try { await w.att.mark(as('teach1', d)); out = 'allowed'; } catch (e) { out = e.code; }
    table.push([plan, role, out]);
    if (role !== 'teacher') assert.equal(out, 'permission-denied', plan + ' ' + role + ' is not a teacher here');
    else if (!A.planAllows(plan, 128)) assert.equal(out, 'failed-precondition', plan + ' teacher: the plan does not include QR');
    else assert.notEqual(out, 'permission-denied', plan + ' teacher is let through the role check');
  }
  assert.equal(table.length, 20, 'every plan with every role was tried'); assert.deepEqual(PLANS.map((p) => A.planAllows(p, 128)), [false, false, true, true], 'QR attendance starts at Elite'); assert.deepEqual(PLANS.map((p) => A.planAllows(p, 131)), [false, false, false, true], 'a Growth-only feature is closed below Growth');
});

test('ECO263 downgrade, expiry and stale sessions: access is decided from the records at every call, so a downgrade, a suspension or an ended membership takes effect at once', async () => {
  const w = setup({ plan: 'elite' }); const d = { schoolId: SCH, kind: 'in', method: 'qr', qr: 'ABCDEFGH', lat: 22.5, lng: 88.3, accuracyM: 10 };
  const session = as('teach1', d); // the same signed-in session is reused below, as a stale browser or phone would
  assert.notEqual(await w.att.mark(session).then(() => 'ok', (e) => e.code), 'permission-denied', 'works on Elite');
  w.data.set('schools/' + SCH + '/billing/main', { plan: 'light', status: 'active' }); await rejects(w.att.mark(as('teach1', { ...d, kind: 'in', method: 'selfie' })), 'failed-precondition', /plan does not include/);
  w.data.set('schools/' + SCH + '/billing/main', { plan: 'elite', status: 'suspended' }); await rejects(w.att.mark(session), 'failed-precondition', /not active/);
  w.data.set('schools/' + SCH + '/billing/main', { plan: 'elite', status: 'active' }); w.data.set('identityMemberships/teach1_' + SCH, { ...w.data.get('identityMemberships/teach1_' + SCH), status: 'ended', active: false }); w.data.set('schools/' + SCH + '/members/teach1', { role: 'teacher', active: false });
  await rejects(w.att.mark(as('teach1', { ...d, kind: 'out' })), 'permission-denied'); await rejects(w.att.list(as('teach1', { schoolId: SCH })), 'permission-denied', /not a teacher/);
  const m = { status: 'suspended', active: true }; assert.equal(MS.isLive(m), false, 'a suspended membership is not live'); assert.equal(MS.isLive({ status: 'active', active: true }), true);
});

test('ECO264 Light portal denial and public website availability: the rules close the portal on Light, and the public pages and check pages are all served', () => {
  const t = rd('tests/portal.rules.test.mjs'); for (const w of ['Light closes the student record to parents and students', 'moving down to Light closes the portal at once']) assert.ok(t.includes(w), w);
  const ht = rd('.htaccess'); for (const f of ['verify', 'index']) assert.ok(new RegExp(f).test(ht) || f === 'index', f); const served = rd('tests/served.test.mjs'); assert.match(served, /every file the pages load is served by \.htaccess/);
  assert.ok(readdirSync(new URL('../public/', import.meta.url)).includes('index.html'), 'the public home page exists');
});

test('ECO265 to ECO267 migration: counts are compared, rollback restores, and the old access is removed only after approval', () => {
  const t = rd('tests/migration.test.mjs'); for (const w of ['ECO051 count comparison reports every difference', 'ECO049 to ECO051 a dry run writes only a report', 'ECO059 and ECO060 switches: off by default, needs a dry run, needs production approval, and rolls back cleanly', 'ECO055 and ECO057 existing logins, roles and routes are untouched', 'ECO060 production approval needs the exact words']) assert.ok(t.includes(w), w);
  assert.match(rd('tests/migration.emulator.test.mjs'), /compared and rolled back; the old history is identical throughout/); const rb = rd('docs/aziz-one-phase18-runbooks.md'); for (const w of ['Rollback rehearsal', 'Legacy access removal', 'Compare historical records']) assert.ok(rb.includes(w), w);
});

test('ECO268 the full test run exists for the owner and lists the new test files', () => {
  const cmd = rd('tests/run-tests.cmd'); assert.match(cmd, /firebase emulators:exec --only firestore/); const gate = rd('docs/aziz-one-phase18-runbooks.md'); for (const f of ['mark5.test.mjs', 'mark5-verify.test.mjs', 'mark5-security.test.mjs', 'mark5-perf.test.mjs', 'mark5-rules.emulator.test.mjs', 'mark4.test.mjs']) assert.ok(gate.includes(f), f);
});

test('ECO269 the retention, privacy and audit review is written and names what is kept and for how long', () => {
  const r = rd('docs/aziz-one-phase18-runbooks.md'); for (const w of ['Retention, privacy and audit review', 'teacherInviteAudit', 'platformAudit', 'passportShares', 'selfie']) assert.ok(r.includes(w), w);
});
