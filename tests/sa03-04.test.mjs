// Access Control PDF 05, SA-M02 (ACC126-ACC135): plan and role policy. Pure parts here; the server flow is in sa03-04-callables.emulator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const C = require('../functions/acc-catalogue.js'); const E = require('../functions/acc-evaluator.js'); const A = require('../functions/acc-policy.js'); const reg = require('../functions/acc-registry.js');
const pol = (features) => C.parseContract(C.contract({ revision: 1, from: { features } }));
const open = (feature, plan, role = 'owner', policy, extra = {}) => E.decide({ feature, institutionType: 'school', institutionId: 's', role, action: C.lookup(feature).actions[0], plan, policy, ...extra }).allowed;

test('ACC126 an unchanged draft is the audited baseline; the plan editor never edits prices or plan IDs', () => {
  assert.deepEqual(A.check({ features: {}, templates: {} }), { ok: true, errors: [] });
  const p = pol({}); for (const f of reg.DATA.features) assert.equal(p.features[f.id].minPlan, f.plan || null, f.id);
  assert.equal(A.check({ features: { 'school.owner.calendar': { minPlan: 'elite', price: 2499 } } }).errors[0].reason, 'unsupported-field');
  const src = read('functions/acc-policy.js'); assert.doesNotMatch(src, /db\.doc\('plans\/' \+ [^)]*\)\.(set|update)|billing\/main'\)\.(set|update)|tx\.(set|update)\(db\.doc\('schools/, 'it never writes a plan, a price or a school');
});
test('ACC130 upgrades, downgrades, trial, the older "standard" plan and reactivation follow the plan; Light closes the family portal and keeps records', () => {
  const p = pol({ 'school.owner.homework-owner': { minPlan: 'elite' } });
  assert.equal(open('school.owner.homework-owner', 'starter', 'owner', p), false); assert.equal(open('school.owner.homework-owner', 'elite', 'owner', p), true, 'upgrade opens it');
  assert.equal(open('school.owner.homework-owner', 'growth', 'owner', p), true); assert.equal(open('school.owner.homework-owner', 'starter', 'owner', pol({})), true, 'the published version decides, not the draft');
  assert.equal(open('school.owner.homework-owner', '', 'owner', p), true, 'free trial and the older standard plan have no plan lock');
  assert.equal(open('school.portal.results', 'light', 'parent', p), false, 'downgrade to Light: no family portal'); assert.equal(open('school.portal.results', 'starter', 'parent', p), true, 'reactivated on Starter: open again');
  assert.equal(open('school.owner.student-roster', 'light', 'owner', p), true, 'the school keeps its own records on Light');
  assert.match(read('functions/acc-policy.js'), /transition = d\.transition === 'immediate' \? 'immediate' : 'renewal'/, 'existing contracts keep access until renewal unless you choose otherwise');
});
test('ACC131 role eligibility: teacher stays exactly 20, Light has no family roles, coaching has its 7 menus and 2 controls apart', () => {
  const c = C.catalogue(); assert.equal(c.entries.filter((e) => e.surface === 'school-teacher').length, 20);
  assert.equal(c.counts.student.light, 0); assert.equal(c.counts.parent.light, 0); assert.deepEqual(c.counts.principal, { light: 25, starter: 32, elite: 78, growth: 109 });
  assert.equal(c.entries.filter((e) => e.model === 'coaching-entitlement').length, 7); assert.ok(c.entries.filter((e) => e.model === 'coaching-entitlement').every((e) => e.minPlan === null), 'never a school plan label');
  const R = require('../functions/role-perms.js'); assert.deepEqual(R.COACH_TEACHER.map((x) => x[0]).filter((k) => ['viewProfile', 'addNotes'].includes(k)), ['viewProfile', 'addNotes']);
});
test('ACC132 templates accept only each role\'s own switches and values; new-school defaults are the code defaults plus the template', () => {
  assert.deepEqual(A.validateTemplates({ teacher: { 'teacher-live': false }, principal: { notices: 'view' }, parent: { 'portal-fees': false }, accountant: { 'fin-record': false }, admission: { 'adm-reset': false } }), []);
  const bad = A.validateTemplates({ teacher: { nope: true }, principal: { backup: 'view' }, student: { 'portal-fees': false }, accountant: { 'fin-view': 'view' }, janitor: {} }).map((e) => e.feature).sort();
  assert.deepEqual(bad, ['accountant:fin-view', 'janitor', 'principal:backup', 'student:portal-fees', 'teacher:nope']);
  const d = A.templateDefaults({ templates: { teacher: { 'teacher-live': false } } }); assert.equal(d.teacher['teacher-live'], false); assert.equal(d.teacher['teacher-homework'], true); assert.equal(d.principal['area-payroll'], false, 'payroll stays off for a principal by default');
  assert.equal(Object.keys(d.teacher).length, 19, 'the 19 switchable teacher screens (My Assignment is always on): still 20 in all');
});
test('ACC133 the owner\'s delegation boundary: never above the plan, never owner-only, never outside scope, never another school', () => {
  const p = pol({});
  assert.equal(E.decide({ feature: 'school.owner.backup', institutionType: 'school', institutionId: 's', role: 'principal', action: 'view', plan: 'growth', policy: p, level: true }).allowed, false, 'owner-only even if switched on');
  assert.equal(open('school.teacher.teacher-live', 'starter', 'teacher', p, { level: true }), false, 'an owner switch cannot open a Growth screen on Starter');
  assert.equal(E.decide({ feature: 'school.portal.results', institutionType: 'school', institutionId: 's', role: 'parent', action: 'view', plan: 'growth', policy: p, record: { institutionId: 's', studentId: 'x' }, ctx: { institutionId: 's', studentIds: ['y'] } }).allowed, false, 'another child');
  assert.equal(E.decide({ feature: 'school.owner.notices', institutionType: 'school', institutionId: 's', role: 'principal', action: 'view', plan: 'growth', policy: pol({ 'school.owner.notices': { roles: { owner: 'on', principal: 'none' } } }), level: 'view' }).allowed, false, 'withheld globally: the owner cannot give it');
  assert.equal(C.validateDraft({ features: { 'school.owner.notices': { roles: { owner: 'on', principal: 'on' } } } }).ok, true, 'a global offer stays within what the code supports');
  assert.equal(C.validateDraft({ features: { 'school.owner.backup': { roles: { owner: 'on', principal: 'on' } } } }).ok, false);
});
test('ACC134/ACC135 the dry run counts each school\'s roles before and after; the owner\'s own saved switches are listed, never changed', () => {
  const read = { complete: true, limit: 300, schools: [{ id: 'a', name: 'A', plan: 'starter', gate: 'starter', grand: '', pp: { levels: { 'homework-owner': false } }, pa: null, fp: {}, rp: { teacher: { 'teacher-homework': false } } }] };
  const im = A.schoolsImpact(read, { features: {} }, { features: { 'school.owner.homework-owner': { minPlan: 'elite' }, 'school.teacher.teacher-homework': { minPlan: 'elite' } } });
  const r = im.schools[0]; assert.deepEqual(r.loses.sort(), ['school.owner.homework-owner', 'school.teacher.teacher-homework']);
  assert.equal(r.roles.owner.before - r.roles.owner.after, 1); assert.equal(r.roles.teacher.same !== undefined, true, 'the teacher already had Homework off: no change for them');
  assert.deepEqual(r.grants.sort(), ['principal: Homework (all classes)', 'teacher: Homework']);
  assert.equal(im.affected, 1);
});
test('SA-M02 storage is server only: no browser rule opens the draft, the published head or the history', () => {
  const rules = read('firestore.rules'); assert.doesNotMatch(rules, /accPolicy|platformAccPolicyHistory/);
  const idx = read('functions/index.js'); assert.match(idx, /exports\.adminAccPolicy = onCall\(/); assert.match(idx, /exports\.accPolicyContract = onCall\(/);
  assert.match(read('functions/acc-policy.js'), /if \(!who\.admin\) throw fail\('permission-denied', 'Only the founder can publish plan policy\.'\);\s*requireRecentSignIn\(request\); await requireSensitive\(request, who\);/);
});

test('SA-M02 screen: four tabs, publish founder-only, recorded-only wording, wiring', () => {
  const r = (p) => readFileSync(p, 'utf8');
  const ui = r('public/acc-policy-admin.mjs'); const cat = r('public/acc-catalogue-admin.mjs');
  assert.match(cat, /import \{ policyTabs \} from '\.\/acc-policy-admin\.mjs\?v=sa03-1'/);
  assert.match(cat, /\['draft', 'Draft and publish'\], \['roles', 'Role eligibility'\], \['history', 'History'\]/);
  assert.match(cat, /sessionStorage\.getItem\('aziz-acc-tab'\)/, 'open tab remembered on refresh');
  assert.match(ui, /It does not change what any school can open yet\./);
  assert.match(ui, /P\.you\.founder \? h\('div', \{ class: 'ac-box' \}, h\('b', \{\}, 'Publish the saved draft'\)/);
  assert.match(ui, /RECENT_LOGIN/); assert.doesNotMatch(ui, /innerHTML/);
  assert.match(ui, /placeholder: 'Note for the history \(optional\)'/, 'no required reason for the founder');
  assert.match(r('.htaccess'), /acc-policy-admin\\\.mjs/);
  const src = r('functions/acc-policy.js'); assert.match(src, /const you = \{ founder: who\.admin === true, canDraft \}/);
  assert.match(r('functions/index.js'), /coaching = \{ menus: c\.entries\.filter\(\(e\) => e\.model === 'coaching-entitlement'\)/);
});
