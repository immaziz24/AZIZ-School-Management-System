// Access Control Centre, Mark 01 Phase 03 (ACC013-ACC018): the server's plan reader and where it is used.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as pm from '../public/plan-modules.mjs';

const require = createRequire(import.meta.url);
const pg = require('../functions/plan-gate.js');
const fam = require('../functions/school-entitlement.js');
class HE extends Error { constructor(code, m) { super(m); this.code = code; } }
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
// A fake database: { 'schools/s1/billing/main': {...}, 'plans/c-x': {...} }
const fakeDb = (docs) => ({ doc: (path) => ({ get: async () => ({ exists: path in docs, data: () => docs[path] }) }) });
const school = (billing, extra = {}) => fakeDb({ ...(billing ? { 'schools/abc-school/billing/main': billing } : {}), ...extra });

test('ACC013 the server reads the plan exactly as the screen does (gateOf parity)', () => {
  const cases = [null, {}, { plan: 'growth', status: 'active' }, { plan: 'starter', status: 'active' }, { plan: 'light', status: 'active' }, { plan: 'elite' },
    { plan: 'trial', status: 'trial' }, { plan: 'growth', status: 'trial' }, { status: 'pending' }, { plan: 'standard', status: 'active' }, { plan: 'c-x', status: 'active' }];
  for (const b of cases) for (const based of ['', 'starter', 'growth', 'weird']) assert.equal(pg.gateOf(b, based), pm.gateOf(b, based), JSON.stringify(b) + ' ' + based);
});
test('ACC013 the plan comes only from the school\'s records: trial, unpaid, standard open; custom follows its base plan', async () => {
  const r = (b, extra) => pg.resolveSchoolPlan(school(b, extra), 'abc-school').then((x) => x.gate);
  assert.equal(await r({ plan: 'standard', status: 'active' }), '');
  assert.equal(await r({ plan: 'trial', status: 'trial' }), '');
  assert.equal(await r({ status: 'pending' }), '');
  assert.equal(await r(null), '');
  assert.equal(await r({ plan: 'starter', status: 'active' }), 'starter');
  assert.equal(await r({ plan: 'c-small', status: 'active' }, { 'plans/c-small': { basedOn: 'starter' } }), 'starter');
  assert.equal(await r({ plan: 'c-old', status: 'active' }, { 'schools/abc-school/billing/price': { basedOn: 'elite' } }), 'elite', 'older custom plans keep billing/price');
  assert.equal(await r({ plan: 'c-gone', status: 'active' }), '', 'custom plan with no record: no base, open like the screen');
  assert.equal((await pg.resolveSchoolPlan(school({ plan: 'light' }), '../bad')).gate, '', 'bad school id reads nothing');
});
test('ACC014 features are judged by the registry: unknown refused, coaching and always-open not plan-controlled', () => {
  assert.equal(pg.featureOpen('starter', 'school.owner.hostelrooms').open, false);
  assert.equal(pg.featureOpen('starter', 'school.owner.hostelrooms').minPlan, 'growth');
  assert.equal(pg.featureOpen('growth', 'school.owner.hostelrooms').open, true);
  assert.equal(pg.featureOpen('', 'school.owner.hostelrooms').open, true, 'no plan lock');
  assert.equal(pg.featureOpen('light', 'school.owner.role-perms').reason, 'not-plan-controlled');
  assert.equal(pg.featureOpen('light', 'coaching.teacher.attendance').reason, 'not-plan-controlled');
  assert.equal(pg.featureOpen('growth', 'school.owner.made-up').reason, 'unknown-feature');
});
test('ACC014 requireSchoolPlan throws permission-denied on a locked feature and passes on an open one', async () => {
  await assert.rejects(pg.requireSchoolPlan(school({ plan: 'starter', status: 'active' }), HE, 'abc-school', 'school.owner.bus-tracking'), (e) => e.code === 'permission-denied');
  assert.equal((await pg.requireSchoolPlan(school({ plan: 'growth', status: 'active' }), HE, 'abc-school', 'school.owner.bus-tracking')).open, true);
  assert.equal((await pg.requireSchoolPlan(school({ plan: 'standard', status: 'active' }), HE, 'abc-school', 'school.owner.bus-tracking')).open, true);
  await assert.rejects(pg.requireSchoolPlan(school({ plan: 'growth' }), HE, 'abc-school', 'nope'), (e) => e.code === 'permission-denied');
  await assert.rejects(pg.requireSchoolPlan(school({ plan: 'growth' }), HE, '../x', 'school.owner.fees'), (e) => e.code === 'invalid-argument', 'unknown school: refused, never open');
  assert.equal(await pg.familyAllowed(school(null), '../x'), false, 'unknown school: no family access');
});
test('ACC015 family logins: ABCD ("standard") and trial schools are no longer refused; Light and custom-on-Light are', async () => {
  for (const b of [{ plan: 'standard', status: 'active' }, { plan: 'trial', status: 'trial' }, { plan: 'starter', status: 'active' }, null]) {
    assert.equal((await fam.requireFamilyPortal(school(b), HE, 'abc-school', 'parent')).allowed, true, JSON.stringify(b));
  }
  await assert.rejects(fam.requireFamilyPortal(school({ plan: 'light', status: 'active' }), HE, 'abc-school', 'parent'), (e) => e.code === 'permission-denied');
  await assert.rejects(fam.requireFamilyPortal(school({ plan: 'c-tiny', status: 'active' }, { 'plans/c-tiny': { basedOn: 'light' } }), HE, 'abc-school', 'student'), (e) => e.code === 'permission-denied');
});
test('ACC016 online fee payment: Elite and Growth (and open plans) only, through the same reader', async () => {
  const src = read('functions/fee-gateway.js');
  assert.match(src, /async function schoolPlanOk\(schoolId\) \{\s*const pg = require\('\.\/plan-gate'\);\s*return pg\.opens\(\(await pg\.resolveSchoolPlan\(db, schoolId\)\)\.gate, 'elite'\);/);
  assert.equal(pg.opens('starter', 'elite'), false);
  assert.equal(pg.opens('elite', 'elite'), true);
  assert.equal(pg.opens('', 'elite'), true);
});
test('ACC017 nothing is cached: every check reads the plan again, so a downgrade applies on the next request', async () => {
  const docs = { 'schools/abc-school/billing/main': { plan: 'growth', status: 'active' } }; const db = fakeDb(docs);
  assert.equal((await pg.requireSchoolPlan(db, HE, 'abc-school', 'school.owner.hostelrooms')).open, true);
  docs['schools/abc-school/billing/main'] = { plan: 'starter', status: 'active' };
  await assert.rejects(pg.requireSchoolPlan(db, HE, 'abc-school', 'school.owner.hostelrooms'), (e) => e.code === 'permission-denied');
});
test('ACC018 the contract gives open or locked per feature, the registry version and a policy revision, and nothing else', () => {
  const c = pg.contract('starter', { policyRevision: '1.2' });
  assert.deepEqual(Object.keys(c).sort(), ['features', 'plan', 'policyRevision', 'registryVersion', 'schema']);
  assert.equal(c.plan, 'starter'); assert.equal(c.registryVersion, '1.0.0'); assert.equal(c.policyRevision, '1.2');
  assert.deepEqual(c.features['school.owner.hostelrooms'], { open: false, lock: 'not-in-plan', minPlan: 'growth' });
  assert.deepEqual(c.features['school.owner.fees'], { open: true });
  assert.ok(!Object.keys(c.features).some((k) => k.startsWith('coaching.')), 'school contract only');
  assert.equal(pg.contract('').plan, 'open');
  assert.ok(Object.values(pg.contract('').features).every((f) => f.open), 'trial and older plans: everything open');
});
test('ACC018 the contract is a callable for members of that school only; it cannot change anything', () => {
  const t = read('functions/index.js');
  const i = t.indexOf('exports.schoolEntitlements'); assert.ok(i > 0);
  const body = t.slice(i, i + 1600);
  assert.match(body, /members\/' \+ uid/); assert.match(body, /familyAccess\/' \+ uid/); assert.match(body, /You are not a member of this school/);
  assert.ok(!/\.set\(|\.update\(|\.delete\(|runTransaction/.test(body), 'read only');
});
test('ACC014 server calls that write plan-gated records check the plan first', () => {
  const t = read('functions/index.js');
  const need = { promoteStudents: 'school.owner.promotion', runFeeRemindersNow: 'school.owner.feereminders', busKeyCreate: 'school.owner.bus-tracking', busPing: 'school.owner.bus-tracking',
    busStop: 'school.owner.bus-tracking', schoolSchedule: 'school.owner.timetable', schoolTeacherAvailability: 'school.owner.timetable', schoolTeacherWorkload: 'school.owner.workload' };
  for (const [fn, feature] of Object.entries(need)) {
    const i = t.indexOf('exports.' + fn + ' ='); assert.ok(i > 0, fn);
    assert.ok(t.slice(i, i + 700).includes("planGate.requireSchoolPlan(db, HttpsError, ") && t.slice(i, i + 700).includes("'" + feature + "'"), fn + ' checks ' + feature);
  }
});
test('ACC014 the rules stay under Firebase\'s 256 KB compiled limit: field checks share one helper', () => {
  const r = read('firestore.rules');
  assert.match(r, /function keysIn\(m, o, a\) \{ return m\.keys\(\)\.hasOnly\(o\) && m\.keys\(\)\.hasAll\(a\); \}/);
  assert.ok((r.match(/keysIn\(/g) || []).length >= 80, 'shared helper in use');
  // validBilling and validDrill stay long-hand: older tests read their field lists from the text.
  const rest = r.replace(/function validBilling\([\s\S]*?function validInvoice\(/, '').replace(/function validDrill\(item\) \{[\s\S]*?\r?\n    \}/, '');
  assert.ok(!/(\b[\w.()]+?)\.keys\(\)\.hasOnly\(\[[^\]]*\]\)\s*&&\s*\1\.keys\(\)\.hasAll\(/.test(rest), 'no other long-hand pairs left');
});
test('ACC014 the rules use one plan reader that matches the screen', () => {
  const r = read('firestore.rules');
  assert.match(r, /function schoolPlanRank\(schoolId\)/);
  assert.match(r, /in \['trial', 'pending'\]/);
  assert.match(r, /function familyPlan\(\) \{\s*return schoolPlanRank\(schoolId\) != 0;/);
  assert.match(r, /&& collPlanOk\(coll\)\);/, 'owner rule checks the plan after the collection matched');
  const s = read('storage.rules');
  assert.match(s, /planOpensFor\(schoolId, 3\)\r?\n\s+&& docId\.matches\('EB-/, 'e-books: Growth');
  assert.match(s, /planOpensFor\(schoolId, 2\)\r?\n\s+&& docId\.matches\('SD-/, 'staff documents: Elite');
});
