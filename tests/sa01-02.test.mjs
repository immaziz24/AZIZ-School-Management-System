// Access Control PDF 05, SA-M01 (Phases SA-01 and SA-02, ACC116-ACC125): the Super Admin audit and the registry integration.
// Everything here is read only: no plan, price, role or school changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const require = createRequire(import.meta.url);
const C = require('../functions/acc-catalogue.js'); const E = require('../functions/acc-evaluator.js'); const reg = require('../functions/acc-registry.js');
const pg = require('../functions/plan-gate.js'); const F = require('../functions/acc-decision-fixtures.json');
const A = await import('../scripts/sa01-audit.mjs'); const W = await import('../public/acc-contract.mjs');
const PLANS = ['light', 'starter', 'elite', 'growth'];

test('ACC116/ACC120 every admin function starts with a platform check; the two functions defined twice are reported, not hidden', () => {
  const fns = A.functionsInventory();
  assert.ok(fns.length > 600, 'the whole server is scanned');
  const admin = fns.filter((f) => /^admin/.test(f.name));
  assert.deepEqual(admin.filter((f) => f.guard !== 'platform').map((f) => f.name), [], 'no admin function without the founder or staff check');
  assert.deepEqual([...new Set(fns.filter((f) => f.duplicate).map((f) => f.name))].sort(), ['adminMigrationApply', 'teacherWorkspaceOpen'], 'known finding (sa01-audit.md): the later definition wins');
  const callablesWithoutCheck = fns.filter((f) => f.kind === 'onCall' && f.guard === 'none'); assert.deepEqual(callablesWithoutCheck.map((f) => f.name), [], 'every callable has a check, a public page or a link token');
  assert.ok(fns.filter((f) => f.guard === 'none').every((f) => /^on(Schedule|Document|Request)/.test(f.kind)), 'only scheduled jobs, triggers and the signed webhook have no user check');
  assert.match(read('functions/index.js'), /exports\.razorpayWebhook[\s\S]{0,400}verifySignature/);
  const doc = read('docs/access-control/sa01-inventory.md'); for (const f of admin.slice(0, 40)) assert.ok(doc.includes('| ' + f.name + ' |'), f.name + ' in the inventory (run node scripts/sa01-audit.mjs --write)');
});
test('ACC117 the crosswalk names 50 items, every Super Admin ID it uses exists in the tracker, and nothing is renumbered', () => {
  const x = A.crosswalk(); assert.equal(x.length, 50); assert.equal(x[0].acc, 'ACC116'); assert.equal(x[49].acc, 'ACC165');
  assert.deepEqual(x.filter((r) => r.missing.length).map((r) => r.acc), []);
  assert.equal(read('docs/super-admin-tracker.csv').split('\n').filter((l) => /^SA-\d{3},/.test(l)).length, 300, 'still 300 Super Admin features');
  const doc = read('docs/access-control/sa01-crosswalk.md'); for (const r of x) assert.ok(doc.includes('| ' + r.acc + ' |'), r.acc);
});
test('ACC118 the registry counts equal PDF 05\'s baseline; the principal stays under the owner ceiling', () => {
  const c = A.counts(); assert.ok(c.rows.every((r) => r.same), JSON.stringify(c.rows)); assert.deepEqual(c.principal, [25, 32, 78, 109]); assert.equal(c.principalWithinCeiling, true);
  assert.deepEqual(c.ownerOnly, [4, 4, 4, 4], 'the same four owner-only screens on every plan');
});
test('ACC121 the catalogue is the registry: no duplicate IDs, nothing unmapped, unknown names refused, an alias carries no rights', () => {
  const c = C.catalogue(); assert.equal(c.ok, true); assert.equal(c.entries.length, reg.DATA.features.length);
  assert.equal(new Set(c.entries.map((e) => e.id)).size, c.entries.length); assert.deepEqual(c.unmapped, []);
  assert.equal(c.totals.planControlled + c.totals.alwaysOpen + c.totals.coaching, c.totals.features, 'every feature in exactly one model');
  assert.equal(C.lookup('school.owner.time-machine'), null); assert.equal(C.lookup(''), null);
  const alias = reg.DATA.features.find((f) => (f.aliases || []).length); assert.equal(C.lookup(alias.aliases[0]).id, alias.id);
  assert.ok(c.entries.filter((e) => e.protected).every((e) => Object.keys(e.roles).join() === 'owner'), 'owner-only screens are given to no one else');
  assert.deepEqual(c.counts, reg.summary().counts, 'the plan counts are unchanged');
});
test('ACC122 the contract: drafts and published policy are separate, an unknown schema or field never opens anything', () => {
  const k = C.contract(); assert.equal(k.contract, 'aziz-acc-policy'); assert.equal(k.schema, 1); assert.equal(k.revision, 0);
  const p = C.parseContract(k); assert.equal(p.ok, true); assert.equal(Object.keys(p.features).length, reg.DATA.features.length); assert.deepEqual(p.errors, []);
  assert.equal(C.parseContract({ ...k, schema: 2 }).ok, false, 'a newer contract is refused, never guessed');
  assert.equal(C.parseContract({ ...k, contract: 'other' }).ok, false); assert.equal(C.parseContract(null).ok, false); assert.equal(C.parseContract({ ...k, revision: -1 }).ok, false);
  const broken = C.parseContract({ ...k, features: { 'school.owner.notices': { roles: { owner: 'on' } }, 'school.owner.calendar': { minPlan: 'platinum', roles: { owner: 'on' } }, 'school.owner.fees': { minPlan: 'light', roles: { owner: 'on', principal: 'everything' } } } });
  assert.equal(broken.features['school.owner.notices'], undefined, 'missing plan: closed'); assert.equal(broken.features['school.owner.calendar'], undefined, 'unknown plan: closed');
  assert.equal(broken.features['school.owner.fees'].roles.principal, 'none', 'unknown value: not offered');
  const draft = C.contract({ from: { features: { 'school.owner.homework-owner': { minPlan: 'elite' } } } }); assert.equal(draft.features['school.owner.homework-owner'].minPlan, 'elite');
  assert.equal(C.contract().features['school.owner.homework-owner'].minPlan, 'starter', 'building a draft contract never changes the published one');
});
test('ACC122/ACC124 the website reader gives exactly the server\'s answers for every feature, role and plan', () => {
  const k = JSON.parse(JSON.stringify(C.contract())); const ps = C.parseContract(k); const pw = W.parseContract(k);
  assert.deepEqual(pw, ps);
  const roles = Object.values(reg.DATA.roles).flat();
  for (const f of reg.DATA.features) for (const role of new Set(roles)) for (const plan of ['', ...PLANS, 'platinum']) {
    assert.equal(W.offered(pw, { feature: f.id, role, plan }), C.offered(ps, { feature: f.id, role, plan }), f.id + ' ' + role + ' ' + plan);
  }
  assert.equal(C.offered(ps, { feature: 'school.portal.results', role: 'parent', plan: 'light' }), false); assert.equal(C.offered(ps, { feature: 'school.owner.backup', role: 'principal', plan: 'growth' }), false);
  assert.equal(C.offered(ps, { feature: 'school.owner.calendar', role: 'owner', plan: 'starter' }), false); assert.equal(C.offered(ps, { feature: 'school.owner.calendar', role: 'owner', plan: 'elite' }), true);
  assert.equal(C.offered(ps, { feature: 'nope', role: 'owner', plan: 'growth' }), false);
});
test('ACC123 the draft checker: the unchanged registry passes; every fixed rule refuses with the feature and the reason', () => {
  assert.deepEqual(C.validateDraft(C.baselineDraft()), { ok: true, errors: [] });
  const reasons = (d) => C.validateDraft(d).errors.map((e) => e.feature + ':' + e.reason).sort();
  assert.deepEqual(reasons({ features: { 'school.portal.results': { minPlan: 'light' } } }), ['school.portal.results:light-family']);
  assert.deepEqual(reasons({ features: { 'school.owner.backup': { roles: { owner: 'on', principal: 'view' } } } }), ['school.owner.backup:unsupported-role']);
  assert.deepEqual(reasons({ features: { 'school.owner.notices': { roles: { owner: 'off', principal: 'view' } } } }), ['school.owner.notices:owner-keeps']);
  assert.deepEqual(reasons({ features: { 'coaching.teacher.attendance': { minPlan: 'starter' } } }), ['coaching.teacher.attendance:coaching-has-own-model']);
  assert.deepEqual(reasons({ features: { 'school.owner.time-machine': { minPlan: 'light' } } }), ['school.owner.time-machine:unknown-feature']);
  assert.deepEqual(reasons({ features: { 'school.owner.calendar': { minPlan: 'platinum' } } }), ['school.owner.calendar:unknown-plan']);
  assert.deepEqual(reasons({ features: { 'school.owner.calendar': { minPlan: null } } }), ['school.owner.calendar:needs-a-plan']);
  assert.deepEqual(reasons({ features: { 'school.owner.calendar': { minPlan: 'elite', price: 1 } } }), ['school.owner.calendar:unsupported-field'], 'prices never change here');
  const always = C.catalogue().entries.find((e) => e.model === 'always-open'); assert.ok(reasons({ features: { [always.id]: { minPlan: 'growth' } } }).includes(always.id + ':always-open'));
  const part = C.catalogue().entries.find((e) => e.requires.length); const parent = part.requires[0];
  assert.ok(reasons({ features: { [parent]: { minPlan: 'growth' } } }).includes(part.id + ':prerequisite-higher'), 'a screen never opens before the screen it is part of');
  assert.equal(C.validateDraft('x').ok, false); assert.equal(C.validateDraft({ features: [] }).ok, false);
});
test('ACC123 moving Homework from Starter to Elite (PDF 05 example) shows only that feature and its counts; nothing is published', () => {
  const d = { features: { 'school.owner.homework-owner': { minPlan: 'elite' } } }; assert.equal(C.validateDraft(d).ok, true);
  const im = C.impact(d); assert.deepEqual(im.moved.map((m) => m.id), ['school.owner.homework-owner']);
  assert.equal(im.after.owner.starter, im.before.owner.starter - 1); assert.equal(im.after.owner.elite, im.before.owner.elite); assert.equal(im.after.principal.starter, im.before.principal.starter - 1);
  assert.deepEqual(im.after.teacher, im.before.teacher, 'the teacher catalogue is untouched (still 20)');
  assert.equal(reg.summary().counts.owner.starter, 36, 'the live counts did not move');
});
test('ACC124 one evaluator: the shared decision fixtures all give the expected answer, in PDF 05\'s order', () => {
  for (const c of F.cases) { const r = E.decide({ ...c.in, nowMs: F.nowMs }); for (const [k, v] of Object.entries(c.out)) assert.equal(r[k], v, c.name + ' ' + k + ': ' + JSON.stringify(r)); }
  assert.ok(F.cases.length >= 30);
  for (const f of reg.DATA.features.filter((x) => x.institutions.includes('school') && x.surface === 'school-owner' && !x.ownerOnly)) for (const plan of ['', ...PLANS]) {
    const r = E.decide({ feature: f.id, institutionType: 'school', institutionId: 'school-a', role: 'owner', action: Object.keys(f.actions)[0], plan });
    assert.equal(r.allowed, pg.featureOpen(plan, f.id).open, 'the evaluator and plan-gate agree: ' + f.id + ' ' + plan);
  }
  assert.equal(E.decide({}).allowed, false); assert.equal(E.decide(null).allowed, false);
  const src = read('functions/acc-evaluator.js'); assert.match(src, /reg\.eligible\(/); assert.match(src, /pg\.featureOpen\(/); assert.match(src, /reg\.inScope\(/, 'reuses the existing rules, no second copy');
});
test('ACC125 the Feature catalogue screen is inside Plans and pricing, read only, and owner-or-staff only on the server', () => {
  const idx = read('functions/index.js'); assert.match(idx, /exports\.adminAccCatalogue = onCall\(\{ memory: '256MiB', timeoutSeconds: 30 \}, async \(request\) => \{\s*const who = await rpWho\(request\); if \(!require\('\.\/staff-access'\)\.can\(who, 'policy\.view'\)\)/);
  const fn = idx.slice(idx.indexOf('exports.adminAccCatalogue'), idx.indexOf('exports.adminAccCatalogue') + 1600); assert.doesNotMatch(fn, /\.set\(|\.update\(|\.add\(|\.delete\(|runTransaction/, 'it writes nothing');
  assert.match(read('public/admin.mjs'), /name === 'acccatalogue'\) \{ const m = await import\('\.\/acc-catalogue-admin\.mjs\?v=sa09-1'\)/);
  assert.match(read('public/plan-hub-admin.mjs'), /'#\/acccatalogue' \}, 'Feature catalogue'/); assert.match(read('public/admin-nav.mjs'), /'analytics', 'acccatalogue'\]/);
  assert.match(read('public/admin.html'), /data-r="acccatalogue" href="#\/acccatalogue"/); assert.match(read('.htaccess'), /\|acc-catalogue-admin\\\.mjs\|acc-policy-admin\\\.mjs\|acc-lifecycle-admin\\\.mjs\|staff-access-admin\\\.mjs\|acc-release-admin\\\.mjs\|acc-client\\\.mjs\|acc-contract\\\.mjs\|/);
  const ui = read('public/acc-catalogue-admin.mjs'); assert.match(ui, /Nothing is saved or published\./); assert.doesNotMatch(ui, /adminAcc(Save|Publish)|adminPlanConfigPublish|adminFeatureDraftSave/, 'no save or publish from this screen');
});
test('SA-01 audit documents exist and say what was found, without changing anything', () => {
  const a = read('docs/access-control/sa01-audit.md');
  for (const t of ['ACC116', 'ACC117', 'ACC118', 'ACC119', 'ACC120', 'adminMigrationApply', 'teacherWorkspaceOpen', 'entitlement.js', 'entitlements.js', 'Rollback', 'Owner decisions']) assert.ok(a.includes(t), t);
  const tr = read('docs/access-control/tracker.md'); for (let i = 116; i <= 125; i++) assert.match(tr, new RegExp('ACC' + i + ' \\|'), 'ACC' + i);
  assert.doesNotMatch(tr.split('\n').filter((l) => /ACC1(1[6-9]|2[0-5]) /.test(l)).join('\n'), /\| Completed/, 'never Completed before the owner accepts it');
});
test('Batch 86 every button on the Feature catalogue uses the Super Admin button style (readable colours), and the filters are not full width', () => {
  const ui = read('public/acc-catalogue-admin.mjs');
  const buttons = ui.match(/h\('button', \{[^}]*\}/g) || []; assert.ok(buttons.length >= 4); for (const b of buttons) assert.match(b, /class: 'btn/, b);
  assert.match(ui, /\.ac-row input,\.ac-row select\{width:auto;/);
});
test('Batch 87 a name used on more than one screen is never a duplicate: the list is grouped by screen and says whose screen it is', () => {
  const plan = reg.DATA.features.filter((f) => f.plan); const seen = new Set();
  for (const f of plan) { const k = f.surface + '|' + f.label.toLowerCase(); assert.ok(!seen.has(k), 'a real duplicate on one screen: ' + f.label); seen.add(k); }
  const ui = read('public/acc-catalogue-admin.mjs'); assert.match(ui, /h\('optgroup', \{ label: SURFACE\[sf\] \}/); assert.match(ui, /'school-teacher': 'in the school teacher\\'s panel', 'school-portal': 'in the student and parent portal'/);
});
test('SA-02 the website copy of the contract reader is the server\'s code, word for word', () => {
  const srv = read('functions/acc-catalogue.js'); const web = read('public/acc-contract.mjs');
  const part = (s) => s.slice(s.indexOf('const ELIG = '), s.indexOf('// ---- ACC123') > 0 ? s.indexOf('// ---- ACC123') : undefined).replace(/export /g, '').trim();
  assert.equal(part(web), part(srv));
});
