// Access Control PDF 02 Mark 03 (ACC051-ACC070) without an emulator: counts and eligibility from the registry, the old principal
// switches, the student and parent screens, the office roles exactly as the code allows them, and the screen wiring.
// The same rules on the real database are in acc10-13.emulator.test.mjs; the real server calls in acc10-13-callables.emulator.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const P = require('../functions/role-policy.js'); const R = require('../functions/acc-registry.js'); const reg = require('../functions/acc-registry.json');
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const owner = reg.features.filter((f) => f.surface === 'school-owner');

test('ACC051 principal ceilings come from the registry (Light 25, Starter 32, Elite 78, Growth 109): owner screens minus owner-only ones', () => {
  const c = R.summary().counts; assert.deepEqual(c.principal, { light: 25, starter: 32, elite: 78, growth: 109 });
  const ownerOnlyPlanned = (p) => owner.filter((f) => f.ownerOnly && f.plan && reg.plans.indexOf(f.plan) <= reg.plans.indexOf(p)).length;
  for (const p of reg.plans) assert.equal(c.principal[p], c.owner[p] - ownerOnlyPlanned(p), p + ': counted, not a typed-in number');
  for (const f of owner.filter((x) => x.ownerOnly)) assert.ok(![...P.P_SWITCH, ...P.P_FIXED].includes(f), f.key + ' is never offered');
  assert.equal(P.P_SWITCH.length + P.P_FIXED.length + P.AREAS.reduce((n, a) => n + a.modules.length, 0), owner.filter((f) => f.roles.principal != null && !f.ownerOnly).length, 'every eligible screen is shown once');
});
test('ACC052 the old Payroll, Fees and Admissions switches keep their record and meaning; payroll is off by default', () => {
  assert.deepEqual(P.AREAS.map((a) => [a.key, a.field, a.modules.map((m) => m.key)]), [['area-fees', 'fees', ['fees', 'defaulters', 'concessions', 'finance', 'feereminders']], ['area-payroll', 'payroll', ['payroll', 'payslip']], ['area-admissions', 'admissions', ['enquiries']]]);
  assert.deepEqual(P.principalLevels({}, null), { ...P.principalLevels({}, { payroll: false, fees: true, admissions: true }) }, 'no record = today\'s defaults');
  const lv = P.principalLevels({}, null); assert.deepEqual([lv['area-payroll'], lv['area-fees'], lv['area-admissions']], [false, 'view', 'view']);
  const old = P.principalLevels({}, { payroll: true, fees: false, admissions: true }); assert.deepEqual([old['area-payroll'], old['area-fees']], ['view', false], 'an existing choice is kept');
  const s = read('functions/role-policy.js'); assert.match(s, /tx\.set\(S\(schoolId, 'settings\/principalAccess'\), Object\.fromEntries\(AREAS\.map\(\(a\) => \[a\.field, next\[a\.key\] !== false\]\)\)\);/);
  const ui = read('public/sign-in.mjs'); assert.match(ui, /const PRINCIPAL_AREA_SCREENS = \{ fees: \['fees', 'defaulters', 'concessions', 'finance', 'feereminders'\], payroll: \['payroll', 'payslip'\], admissions: \['enquiries'\] \};/, 'the dashboard hides the same screens');
});
test('ACC053 Manage only where the principal can already write (notices, leave); View never takes away a save that exists today', () => {
  assert.deepEqual(P.P_SWITCH.filter((f) => P.pDefault(f.key) === true).map((f) => f.key).sort(), ['leave-review', 'notices']);
  assert.equal(P.pOk('calendar', true), false, 'no Manage where nothing can be saved'); assert.equal(P.pOk('notices', true), true); assert.equal(P.pOk('backup', false), false, 'owner-only: not even Off');
  const l = P.principalLists(P.principalLevels({ levels: { calendar: 'view', timetable: 'view', notices: 'view' } }, null));
  assert.deepEqual(l, { off: [], viewOnly: ['notices'] }, 'only a screen that offers Manage can be made view only');
  const lv = P.principalLevels({ levels: { calendar: false } }, null); assert.deepEqual(P.principalLists(lv).off, ['calendar']);
});
test('ACC054 the rules check the switches for the principal everywhere (isStaffViewer, isSchoolPrincipal) and the policy is written only by the server', () => {
  const r = read('firestore.rules');
  assert.match(r, /m\.role == 'owner' \|\| \(m\.role == 'principal' && principalCollOn\(schoolId\)\)/); assert.match(r, /m\.active == true && m\.role == 'principal' && principalCollOn\(schoolId\)/);
  assert.match(r, /\$\('pol_' \+ who \+ request\.method \+ request\.path\[5\]\)/);
  for (const d of ['principalPolicy', 'familyPolicy']) assert.match(r, new RegExp('match /settings/' + d + ' \\{\\s*allow get: if'), d + ' is read-only to clients');
  assert.doesNotMatch(r, /sdoc == 'principalPolicy'|sdoc == 'familyPolicy'|sdoc\.matches\('pol_/, 'no client write');
  for (const c of ['members', 'settings', 'students', 'enrollments', 'classes', 'billing', 'familyAccess']) assert.ok(P.CORE.has(c), c + ' is never switched off');
});
test('ACC056/ACC061 student 0/9/15/16 and parent 0/10/20/22 screens, the two unmetered items apart, profile and ID card always on', () => {
  const c = R.summary().counts; assert.deepEqual(c.student, { light: 0, starter: 9, elite: 15, growth: 16 }); assert.deepEqual(c.parent, { light: 0, starter: 10, elite: 20, growth: 22 });
  const unmetered = reg.features.filter((f) => f.surface === 'school-portal' && !f.plan).map((f) => f.key); assert.deepEqual(unmetered, ['portal-live', 'portal-bus']);
  assert.deepEqual(reg.features.filter((f) => f.mandatory && f.surface === 'school-portal').map((f) => f.key), ['portal-profile', 'portal-idcard']);
  assert.ok(!P.famKeys('parent').includes('portal-submit'), 'a parent is never given student submission'); assert.ok(P.famKeys('student').includes('portal-submit'));
  assert.ok(!P.famKeys('student').includes('portal-fees'), 'students never see fees');
});
test('ACC057 switching submission off leaves homework reading; homework off also stops submitting; View blocks only sending', () => {
  assert.deepEqual(P.familyLists(P.familyLevels({ student: { 'portal-submit': false } }, 'student'), 'student'), { off: ['submissions'], viewOnly: [] });
  assert.deepEqual(P.familyLists(P.familyLevels({ student: { 'portal-homework': false } }, 'student'), 'student').off, ['homework', 'submissions']);
  assert.deepEqual(P.familyLists(P.familyLevels({ student: { 'portal-leave': 'view' } }, 'student'), 'student'), { off: [], viewOnly: ['studentLeaves'] });
  assert.equal(P.fOk('student', 'portal-results', 'view'), false, 'View only where the screen writes'); assert.equal(P.fOk('student', 'portal-profile', false), false, 'identity stays on');
  const shared = P.familyLists(P.familyLevels({ parent: { 'portal-life': false } }, 'parent'), 'parent'); assert.deepEqual(shared.off, ['activityMembers'], 'records the bus and events screens still use stay readable');
});
test('ACC058/ACC062/ACC064 family rules apply the switches in familyActive and familyOwns; server calls for fees and eBooks follow them; a payment already made is always confirmed', () => {
  const r = read('firestore.rules');
  assert.match(r, /function familyActive\(\) \{\s*let f = sg\('familyAccess', me\(\)\)\.data;\s*return f\.active == true && familyPlan\(\) && collMarkOk\(schoolId, f\.get\('relation', 'parent'\)\);/);
  assert.match(r, /studentId in f\.get\('extraStudentIds', \[\]\)\) && collMarkOk\(schoolId, f\.get\('relation', 'parent'\)\)/);
  const g = read('functions/fee-gateway.js'); assert.match(g, /if \(screenCheck && !\(await require\('\.\/role-policy'\)\.familyScreenOn\(db, schoolId, fa\.relation, 'portal-fees'\)\)\)/);
  assert.match(g, /const f = await familyOf\(request, false\); \/\* Mark 03: a payment already made is always confirmed/);
  assert.match(read('functions/index.js'), /schoolFin\.mine\(request, feeGw\.familyOf\)/, 'own bills follow the Fees switch too');
  assert.match(read('functions/school-files.js'), /familyScreenOn\(db, schoolId, family\.relation, 'portal-ebooks'\)/);
});
test('ACC066-ACC069 the office roles are shown exactly as the code allows them: fee office, admission office, staff', () => {
  const fin = read('functions/school-finance.js'); const ix = read('functions/index.js'); const r = read('firestore.rules');
  const [acc, off, staff] = P.OFFICE; assert.deepEqual(P.OFFICE.map((o) => o.role), ['accountant', 'office', 'staff']);
  for (const [line] of acc.can) assert.ok(fin.includes("['" + line.replace(/ \(the owner approves it\)$/, '').replace(/'/g, "\\'") + "', ["), line);
  assert.match(fin, /\['Approve refunds, write-offs, discounts and adjustments', \['owner'\]\]/); assert.match(fin, /\['Reverse a payment', \['owner'\]\]/);
  assert.match(ix, /const allowed = ownerOnly \? \['owner'\] : \['owner', 'office', 'principal'\];/); assert.match(ix, /exports\.admitStudent = onCall/); assert.match(ix, /const \{ schoolId, uid \} = await requireDesk\(request, \{ ownerOnly: true \}\);/, 'promotion is owner only');
  assert.match(r, /return m\.active == true && m\.role == 'office' && !schoolSuspended\(schoolId\) && collMarkOk\(schoolId, 'office'\);/);
  assert.deepEqual(staff.can, []); assert.deepEqual(reg.features.filter((f) => f.surface === 'school-owner' && f.roles.staff && f.roles.staff !== 'off').map((f) => f.key), ['account'], 'staff: no owner screens');
  assert.ok(off.never.some((t) => /Fees/.test(t)) && acc.never.some((t) => /gateway keys/.test(t)));
  assert.match(read('functions/role-policy.js'), /if \(role === 'accountant' \|\| role === 'admission'\) return officeHandle\(schoolId, uid, role, data\);/);
});
test('Mark 03 screens: Principal, Student, Parent and Office staff tabs draw from the owner-only call; dashboards and portals mark switched-off screens', () => {
  const s = read('public/sign-in.mjs'); const h = read('public/index.html');
  for (const r of ['principal', 'student', 'parent', 'office']) assert.ok(h.includes('id="rp-box-' + r + '"'), r);
  assert.match(s, /m\.mountRolePerms\(host, \{ load: \(\) => rolePermsCall\(\{ role, action: 'get' \}\)/); assert.match(s, /single: true, resetDefault: true/);
  assert.match(s, /if \(membership\.data\(\)\?\.role === 'principal'\) applyRoleScreens\(schoolRef, request, 'principal'\);/); assert.match(s, /applyRoleScreens\(schoolRef, request, portalRole\);/);
  assert.match(read('functions/role-perms.js'), /if \(!\['principal', 'student', 'parent', 'office', 'accountant', 'admission'\]\.includes\(data\.role\)\) throw fail\('invalid-argument', 'Unknown role\.'\);/);
  const rr = read('functions/role-perms.js'); assert.ok(rr.indexOf('const schoolId = await requireOwner(request);') < rr.indexOf("require('./role-policy')"), 'the owner check comes first');
});
test('Batch 79 (ACC066-ACC070) office switches: each one covers an action that exists today; default on; the owner is never limited', () => {
  assert.deepEqual(P.OFFICE_SWITCHES.accountant.map((x) => x.key), ['fin-view', 'fin-record', 'fin-request']); assert.deepEqual(P.OFFICE_SWITCHES.admission.map((x) => x.key), ['adm-enquiries', 'adm-admit', 'adm-reset']);
  assert.deepEqual(P.officeLevels({}, 'accountant'), { 'fin-view': true, 'fin-record': true, 'fin-request': true }, 'no record = today');
  const fin = read('functions/school-finance.js');
  for (const [fn, key] of [['recordPayment', 'fin-record'], ['chequeStatus', 'fin-record'], ['remind', 'fin-record'], ['refundRequest', 'fin-request'], ['writeoffRequest', 'fin-request'], ['discountSave', 'fin-request'], ['adjust', 'fin-request']]) {
    const b = fin.slice(fin.indexOf('async function ' + fn + '(')); assert.match(b.slice(0, 400), new RegExp("await officeCan\\(ctx, '" + key + "'\\)"), fn);
  }
  for (const fn of ['reversePayment', 'writeoffDecide', 'discountDecide']) { const b = fin.slice(fin.indexOf('async function ' + fn + '(')); assert.match(b.slice(0, 300), /requireRole\(ctx, \['owner'\]/, fn + ' stays owner only'); }
  assert.match(fin, /const officeCan = async \(ctx, key\) => \{ if \(ctx\.role !== 'accountant'\) return;/);
  const ix = read('functions/index.js'); assert.match(ix, /if \(role === 'office' && need && !\(await require\('\.\/role-policy'\)\.officeAllows\(db, schoolId, 'office', need\)\)\)/);
  assert.match(ix, /exports\.admitStudent = onCall[\s\S]{0,200}requireDesk\(request, \{ need: 'adm-admit' \}\)/); assert.match(ix, /exports\.resetFamilyPassword = onCall[\s\S]{0,200}requireDesk\(request, \{ need: 'adm-reset' \}\)/);
  assert.match(read('firestore.rules'), /m\.role == 'accountant' && collMarkOk\(schoolId, 'accountant'\)/);
  assert.deepEqual(P.officeMarkers('accountant', P.officeLevels({ levels: { 'fin-record': false } }, 'accountant')).filter(([, on]) => on).map(([id]) => id), ['pol_accountantcreatepayments', 'pol_accountantupdatepayments', 'pol_accountantdeletepayments']);
  assert.deepEqual(P.officeMarkers('admission', P.officeLevels({ levels: { 'adm-enquiries': 'view' } }, 'admission')).filter(([, on]) => on).map(([id]) => id), ['pol_officecreateenquiries', 'pol_officeupdateenquiries', 'pol_officedeleteenquiries']);
});
test('Batch 80 every principal screen except their own account can be switched off; shared-record screens are hidden, never blocked in the database', () => {
  assert.equal(P.P_HIDE.length, 50); assert.deepEqual(P.P_ALWAYS.map((f) => f.key), ['account']);
  for (const f of P.P_HIDE) { assert.equal(P.pOk(f.key, false), true, f.key); assert.equal(P.pOk(f.key, true), false, f.key + ' never Manage'); }
  const lv = P.principalLevels({ levels: { 'student-roster': false, 'school profile': false } }, null);
  assert.deepEqual(P.principalLists(lv), { off: [], viewOnly: [] }, 'hiding a shared screen blocks no records other screens need');
  const s = read('functions/role-policy.js'); assert.match(s, /\.\.\.\[\.\.\.P_SWITCH, \.\.\.P_HIDE\]\.filter\(\(f\) => next\[f\.key\] === false\)\.map\(\(f\) => f\.key\)\]\.sort\(\);/, 'offScreens includes hidden screens');
  assert.match(s, /Off hides the screen only\./);
  const ui = read('public/sign-in.mjs'); assert.match(ui, /const screenOf = \(key\) => document\.getElementById\(key\) \|\|/); assert.equal((ui.match(/segments: true/g) || []).length, 3, 'principal/family, office and (Batch 84) teacher');
  assert.match(read('public/role-perms-ui.mjs'), /if \(f\.levels \|\| p \|\| segments\) \{/);
});
test('Batch 81 school role tabs use a clear ON / OFF switch, say the result in words, and show what is not saved yet', () => {
  const ui = read('public/role-perms-ui.mjs');
  assert.match(ui, /if \(segments\) \{ \/\/ Batch 80\/84/); assert.match(ui, /role: 'switch', class: 'rpx-sw', 'aria-checked': String\(on\)/);
  assert.match(ui, /'Hidden from the ' \+ noun/); assert.match(ui, /'Not saved yet'/); assert.match(ui, /' not saved yet'/);
  assert.match(ui, /chip\('off', 'Off', editN - onEd\)/); // Batch 82: the filter chips replace the one button assert.match(ui, /f\.manageLabel \|\| 'Can make changes'/);
  assert.match(ui, /class: 'rpx-bar sticky'/);
  assert.match(read('public/sign-in.mjs'), /role-perms-ui\.mjs\?v=rp-11/);
});
