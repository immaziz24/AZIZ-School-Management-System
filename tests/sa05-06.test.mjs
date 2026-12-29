// Access Control PDF 05, SA-M03 (ACC136-ACC145): exceptions, institution detail and feature states. Pure parts and wiring here; the server
// flow with the real function code is in sa05-06-callables.emulator.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const L = require('../functions/acc-lifecycle.js'); const E = require('../functions/acc-evaluator.js'); const C = require('../functions/acc-catalogue.js');
const r = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('ACC139 status is worked out on server time; revoked, rejected and waiting never count, whatever the dates', () => {
  const x = { status: 'approved', startMs: 1000, endMs: 2000 };
  assert.equal(L.statusAt(x, 999), 'scheduled'); assert.equal(L.statusAt(x, 1000), 'active'); assert.equal(L.statusAt(x, 2000), 'expired');
  for (const s of ['revoked', 'rejected', 'requested']) assert.equal(L.statusAt({ ...x, status: s }, 1500), s);
  assert.equal(L.statusAt({ ...x, status: 'odd' }, 1500), 'unknown');
  const q = { feature: 'school.owner.pushlog', institutionType: 'school', institutionId: 'abcd-school', role: 'owner', action: 'view', plan: 'starter', nowMs: 1500 };
  const ex = { feature: q.feature, institutionId: q.institutionId, startMs: 1000, endMs: 2000 };
  assert.equal(E.decide({ ...q, exceptions: [{ ...ex, status: 'approved' }] }).allowed, true);
  for (const s of ['revoked', 'rejected', 'requested']) assert.equal(E.decide({ ...q, exceptions: [{ ...ex, status: s }] }).allowed, false, s);
  assert.equal(E.decide({ ...q, exceptions: [{ ...ex, status: 'approved', roles: ['principal'] }] }).allowed, false, 'only the roles it names');
  assert.equal(E.decide({ ...q, plan: 'light', feature: 'school.portal.homework', role: 'student', exceptions: [{ ...ex, feature: 'school.portal.homework', status: 'approved' }] }).allowed, false, 'Light family portal: no exception opens it');
});

test('ACC141 states: unknown states, a switched mandatory screen, empty groups and unknown schools are refused; the user notice is plain and safe', () => {
  const known = new Set(['abcd-school']); const mand = C.catalogue().entries.find((e) => e.mandatory);
  const reasons = (m) => L.validateStates(m, known).map((e) => e.reason);
  assert.deepEqual(reasons({ 'school.owner.pushlog': { state: 'paused' } }), ['unknown-state']);
  assert.deepEqual(reasons({ [mand.id]: { state: 'disabled' } }), ['mandatory']);
  assert.deepEqual(reasons({ 'school.owner.pushlog': { state: 'beta', tenants: [] } }), ['empty-group']);
  assert.deepEqual(reasons({ 'school.owner.pushlog': { state: 'beta', tenants: ['ghost'] } }), ['unknown-tenant']);
  assert.deepEqual(reasons({ 'school.owner.nope': { state: 'active' } }), ['unknown-feature']);
  assert.deepEqual(reasons({ 'school.owner.pushlog': { state: 'beta', tenants: ['abcd-school'] } }), []);
  assert.equal(L.userNotice({ state: 'retired' }), 'This feature has been retired. Your records are kept.');
  assert.equal(L.userNotice({ state: 'maintenance', notice: 'Back <b>soon</b>' }), 'Back b soon /b', 'no markup reaches users');
  assert.equal(L.userNotice({ state: 'active' }), '');
  // restricted states can only take away: the evaluator never opens anything because of a state
  const q = { feature: 'school.owner.pushlog', institutionType: 'school', institutionId: 'abcd-school', role: 'owner', action: 'view', plan: 'starter' };
  assert.equal(E.decide({ ...q, global: { [q.feature]: { state: 'beta', tenants: ['abcd-school'] } } }).allowed, false, 'early access does not skip the plan');
  assert.equal(E.decide({ ...q, global: { [q.feature]: { state: 'retired' } }, plan: 'growth' }).allowed, false);
});

test('ACC136-ACC145 wiring: server-only records, recorded-only wording, founder-only approve and block, tabs, no reason box for the founder', () => {
  const rules = r('firestore.rules'); for (const x of ['platformAccExceptions', 'platformAccExceptionEvents', 'platformAccStateHistory', 'platformAccNotices']) assert.ok(!rules.includes(x), x + ' has no browser rule');
  assert.match(rules, /docId in \['flags', 'templates'\]/, 'accStates is not one of the readable platformConfig documents');
  const ix = r('functions/index.js'); assert.match(ix, /exports\.adminAccLifecycle = onCall/); assert.match(ix, /exports\.accFeatureStates = onCall/);
  const src = r('functions/acc-lifecycle.js');
  assert.match(src, /if \(!who\.admin\) throw fail\('permission-denied', 'Only the founder approves or rejects exceptions\.'\);\r?\n    requireRecentSignIn\(request\); await requireSensitive\(request, who\);/);
  assert.match(src, /x\.billing !== 'unchanged'/); assert.match(src, /tx\.create\(db\.doc\('platformAccNotices\/' \+ eventId\)/, 'notices are written once');
  assert.match(src, /for \(const \[id, s\] of Object\.entries\(m\)\) if \(s\.security\) out\[id\] = s;/, 'a rollback keeps emergency blocks');
  assert.match(src, /if \(!who\.admin && a !== 'check' && purpose\.length < 5\)/, 'purpose needed from staff only');
  const ui = r('public/acc-lifecycle-admin.mjs'); assert.doesNotMatch(ui, /innerHTML/);
  assert.match(ui, /It is recorded and checked, but it does not change what the school can open yet\./); assert.match(ui, /placeholder: you\.founder \? 'Purpose \(optional\)' : 'Purpose \(needed\)'/);
  for (const b of ui.match(/h\('button', \{[^}]*\}/g)) assert.match(b, /class: 'btn/, b);
  const cat = r('public/acc-catalogue-admin.mjs'); assert.match(cat, /\['exceptions', 'Exceptions'\], \['states', 'Feature states'\], \['release', 'Release'\]\]/); assert.match(cat, /acc-lifecycle-admin\.mjs\?v=sa05-2/);
  assert.match(r('.htaccess'), /acc-lifecycle-admin\\\.mjs/);
});
