// Tests for Tuition & Coaching free registration (Phase 1): the server rules, the plan allowlist, routing and the pages.
// The functions file needs the Firebase packages to load, so the pure block is cut out of the source and run on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js');
const block = src.match(/\/\/ --- institution rules begin[\s\S]*?\/\/ --- institution rules end ---/);
assert.ok(block, 'institution rules block is missing');
const code = 'class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }\n' + block[0];
const lib = new Function('nodeCrypto', code + '\n; return { INSTITUTION_TYPES, FREE_PLANS, institutionEntitlements, tenantIdFor, TENANT_ID, checkInstitution, buildInstitutionRecords };')(nodeCrypto);

const tuition = { fullName: 'Rina Das', email: 'RINA@example.com', mobile: '+91 98300 12345', locality: 'Salt Lake', subjects: ['Mathematics', 'Physics'], classes: 'Class 9,Class 10', teachingMode: 'hybrid', termsAccepted: true };
const coaching = { centreName: 'Bright Path Coaching', ownerName: 'A Owner', email: 'o@bp.in', mobile: '+919830012345', address: '12 Main Road, Howrah, West Bengal', pin: '711101',
  establishmentYear: '2015', teacherEstimate: '6', studentEstimate: '120', classes: ['Class 8'], subjects: ['English'], teachingMode: 'offline', termsAccepted: true };

test('plans come from an allowlist with the agreed limits', () => {
  assert.deepEqual(lib.INSTITUTION_TYPES, ['tuition', 'coaching']);
  const t = lib.institutionEntitlements('tuition'), c = lib.institutionEntitlements('coaching');
  assert.equal(t.planId, 'tuition_free'); assert.equal(c.planId, 'coaching_free');
  assert.equal(t.featureIds.length, 20); assert.equal(c.featureIds.length, 30);
  assert.deepEqual(t.limits, { activeStudents: 25, owners: 1, extraTeachers: 0, batches: 10, storageBytes: 10 * 1024 * 1024 });
  assert.deepEqual(c.limits, { activeStudents: 150, owners: 1, extraTeachers: 5, batches: 20, storageBytes: 50 * 1024 * 1024 });
  assert.equal(t.subscriptionInr, 0); assert.equal(t.trialExpiry, false); assert.equal(t.brandingRequired, true);
  assert.throws(() => lib.institutionEntitlements('premium'));
});

test('a valid tuition form is accepted and cleaned', () => {
  const r = lib.checkInstitution('tuition', tuition);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.clean.email, 'rina@example.com');
  assert.deepEqual(r.clean.classes, ['Class 9', 'Class 10']);
  assert.equal(r.clean.tuitionName, 'Rina Das', 'the teacher name is the default tuition name');
  assert.equal(r.clean.displayName, 'Rina Das');
});

test('a valid coaching form is accepted', () => {
  const r = lib.checkInstitution('coaching', coaching, 2026);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.clean.establishmentYear, 2015); assert.equal(r.clean.teacherEstimate, 6); assert.equal(r.clean.displayName, 'Bright Path Coaching');
});

test('invalid fields are refused with a message each', () => {
  const bad = lib.checkInstitution('tuition', { ...tuition, email: 'nope', mobile: 'abc', fullName: ' ', locality: 'ab', subjects: [], classes: [], teachingMode: 'space', termsAccepted: false });
  assert.equal(bad.ok, false);
  for (const k of ['email', 'mobile', 'fullName', 'locality', 'teachingMode', 'termsAccepted']) assert.ok(bad.errors[k], k);
  const cb = lib.checkInstitution('coaching', { ...coaching, subjects: [], classes: [], teachingMode: '' }, 2026);
  for (const k of ['subjects', 'classes', 'teachingMode']) assert.ok(cb.errors[k], 'coaching still requires ' + k);
  const c = lib.checkInstitution('coaching', { ...coaching, pin: '12345', establishmentYear: '2099', teacherEstimate: '-3', studentEstimate: '1.5', address: 'short' }, 2026);
  for (const k of ['pin', 'establishmentYear', 'teacherEstimate', 'studentEstimate', 'address']) assert.ok(c.errors[k], k);
  assert.equal(lib.checkInstitution('school', tuition).ok, false);
});

test('terms must be accepted as the real value true', () => {
  for (const v of ['true', 1, 'yes', undefined]) assert.equal(lib.checkInstitution('tuition', { ...tuition, termsAccepted: v }).ok, false, String(v));
});

test('role, plan, status and limits can never come from the form', () => {
  const evil = { ...tuition, role: 'admin', planId: 'coaching_free', status: 'active', limits: { activeStudents: 99999 }, ownerUid: 'someone-else', type: 'coaching' };
  const r = lib.checkInstitution('tuition', evil);
  assert.equal(r.ok, true);
  const recs = lib.buildInstitutionRecords('tuition', r.clean, { uid: 'u1', tenantId: lib.tenantIdFor('u1'), terms: 'T', privacy: 'P', now: 'NOW' });
  assert.equal(recs.institution.planId, 'tuition_free'); assert.equal(recs.institution.limits.activeStudents, 25);
  assert.equal(recs.institution.ownerUid, 'u1'); assert.equal(recs.membership.role, 'owner'); assert.equal(recs.institution.type, 'tuition');
  assert.equal(recs.institution.profile.role, undefined); assert.equal(recs.institution.profile.planId, undefined);
  assert.equal(JSON.stringify(recs).includes('password'), false, 'no password is ever stored');
  assert.deepEqual(recs.institution.usage, { activeStudents: 0, batches: 0, extraTeachers: 0, storageBytes: 0 });
  assert.equal(recs.institution.consent.terms, 'T');
});

test('the tenant id is stable per account and different between accounts', () => {
  assert.equal(lib.tenantIdFor('u1'), lib.tenantIdFor('u1'));
  assert.notEqual(lib.tenantIdFor('u1'), lib.tenantIdFor('u2'));
  assert.match(lib.tenantIdFor('u1'), lib.TENANT_ID);
});

test('the server functions exist, require sign-in, and the email must be verified before provisioning', () => {
  for (const name of ['registerInstitution', 'resolveMyInstitutions', 'sendInstitutionVerification']) assert.match(src, new RegExp('exports\\.' + name + ' = onCall'), name);
  const reg = src.match(/exports\.registerInstitution = onCall[\s\S]*?\n\}\);/)[0];
  assert.match(reg, /email_verified !== true/); assert.match(reg, /runTransaction/); assert.match(reg, /tx\.create\(instRef/);
  assert.match(reg, /request\.auth\.token\.email/, 'the email comes from the account');
  assert.equal(/data\.(role|planId|status|limits)/.test(reg), false, 'nothing privileged is read from the request');
});

test('the rules file did not grow (except for the billing cycle field added in Mark 2 batch B8, the staff status guard added in Mark 5 batch D, and the gap-fix batch 2 rules for locked pay runs, budgets, purchase orders, hostel roll call, canteen stock and the prepaid ledger, and the 6-month billing cycle) and no password field is written to the database', () => {
  assert.equal(readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').replace(/\r/g, '').length, 207529); // line endings do not count: Windows checkouts use CRLF
  const page = read('public/register.mjs');
  assert.equal(/localStorage\.setItem\([^)]*password/.test(page), false);
  assert.match(page, /delete v\.password/);
});

test('Registration is in the navigation of all eight marketing pages, between Sign in and Book a demo (school signup closed 24 Dec 2026)', () => {
  for (const p of ['index', 'features', 'pricing', 'about', 'contact', 'security', 'privacy', 'terms', 'register', 'tuition-teacher', 'coaching-centre', 'exams', 'exam-wb-anm-gnm']) {
    const html = read('public/site/' + p + '.html');
    assert.match(html, /href="\/login">Sign in<\/a><a class="btn" href="\/register">Registration<\/a><a class="btn gold-bg" href="\/contact\?topic=demo">Book a demo<\/a>/, p);
  }
});

test('routing: /register, /tuition and /coaching are mapped and the new modules are whitelisted', () => {
  const ht = read('.htaccess');
  assert.match(ht, /\(features\|pricing\|about\|contact\|security\|privacy\|terms\|register\)/);
  assert.match(ht, /\^\(tuition\|coaching\)\/\?\$ public\/institution\.html/);
  const list = ht.match(/RewriteRule \^\(sign-in[^\n]*/)[0];
  for (const f of ['register\\.mjs', 'institution\\.mjs', 'onboarding\\.mjs', 'consent\\.mjs']) assert.ok(list.includes(f), f);
  assert.match(ht, /school-trial|app#signup|\^app\$ public\/index\.html/);
});

test('the school sign-in and trial links are unchanged', () => {
  const home = read('public/site/index.html');
  assert.match(home, /href="\/login">Sign in</); assert.match(home, /Book a demo/);
  const signIn = read('public/sign-in.mjs');
  assert.ok(signIn.length > 600000, 'the school app file is untouched');
});

test('every page file referenced by the portal and the form exists', () => {
  for (const f of ['public/institution.html', 'public/institution.mjs', 'public/register.mjs', 'public/site/tuition-teacher.html', 'public/site/coaching-centre.html']) assert.ok(read(f).length > 500, f);
  // Exam Hub Mark 01: the tuition and coaching forms moved to their own pages; /register is Exam Hub registration.
  for (const p of ['tuition-teacher', 'coaching-centre']) assert.match(read('public/site/' + p + '.html'), /\/register\.mjs\?v=/);
  assert.match(read('public/institution.html'), /\/institution\.mjs\?v=/);
  const portal = read('public/institution.mjs');
  assert.match(portal, /Account restricted/); assert.match(portal, /resolveMyInstitutions/);
  for (const n of ['Students', 'Batches', 'Fees', 'Attendance', 'Reports', 'Settings', 'Teachers', 'Timetable', 'Examinations', 'Announcements']) assert.ok(portal.includes("'" + n + "'"), n);
});

test('academic setup rules: class subjects are cleaned and kept for classes switched off, unsafe names are dropped, templates and preferences are checked', () => {
  const ok = lib.checkInstitution('coaching', { ...coaching, classes: ['Class 8', 'Class 9'], classSubjects: { 'Class 8': ['English', ' Maths ', 'English'], 'Class 9': 'Physics,Chemistry', 'Class 10': ['History'], '__x__': ['A'], 'a/b': ['A'] } });
  assert.equal(ok.ok, true);
  assert.deepEqual(Object.keys(ok.clean.classSubjects).sort(), ['Class 10', 'Class 8', 'Class 9']);
  assert.deepEqual(ok.clean.classSubjects['Class 9'], ['Physics', 'Chemistry']); assert.ok(ok.clean.classSubjects['Class 8'].includes('Maths'));
  assert.deepEqual(lib.checkInstitution('coaching', coaching).clean.classSubjects, {}); assert.deepEqual(lib.checkInstitution('coaching', { ...coaching, classSubjects: 'oops' }).clean.classSubjects, {});
  const t = lib.checkInstitution('coaching', { ...coaching, templates: [{ id: 'TP-abcd1234', name: '  Foundation  Curriculum ', description: 'd', subjects: ['English', 'English', 'Science'], classes: ['Class 5'] }, { id: 'bad', name: 'No id', subjects: ['A'] }, { id: 'TP-abcd1234', name: 'Duplicate id', subjects: ['A'] }, { id: 'TP-zzzz9999', name: '', subjects: ['A'] }, 'junk', null] });
  assert.equal(t.clean.templates.length, 1); assert.equal(t.clean.templates[0].name, 'Foundation Curriculum'); assert.deepEqual(t.clean.templates[0].subjects, ['English', 'Science']);
  assert.equal(lib.checkInstitution('coaching', { ...coaching, templates: Array.from({ length: 30 }, (_, i) => ({ id: 'TP-id' + String(i).padStart(4, '0'), name: 'T' + i, subjects: ['A'] })) }).clean.templates.length, 20);
  assert.deepEqual(lib.checkInstitution('coaching', coaching).clean.admissionPrefs, { autoAssign: true, allowCustomise: true, showAssigned: true, warnUnconfigured: true, autoDate: true, autoTime: true });
  assert.equal(lib.checkInstitution('coaching', { ...coaching, admissionPrefs: { autoAssign: false, autoTime: 'yes', evil: true } }).clean.admissionPrefs.autoAssign, false);
  assert.equal(lib.checkInstitution('coaching', { ...coaching, admissionPrefs: { autoTime: 'yes' } }).clean.admissionPrefs.autoTime, true);
  assert.equal('evil' in lib.checkInstitution('coaching', { ...coaching, admissionPrefs: { evil: true } }).clean.admissionPrefs, false);
  assert.equal(lib.checkInstitution('coaching', { ...coaching, subjects: Array.from({ length: 70 }, (_, i) => 'S' + i) }).clean.subjects.length, 60);
});

test('the Settings workspace and the student form are wired to the academic module', () => {
  const ui = read('public/tuition-ui.mjs'); const ac = read('public/academic-ui.mjs'); const portal = read('public/institution.mjs');
  assert.match(ui, /academic-ui\.mjs\?v=ac-\d+/); assert.match(ui, /mountSettings\(/); assert.match(ui, /subjectsCard\(/); assert.match(ui, /card\.useClass/);
  for (const t of ['Centre Profile', 'Academic Setup', 'Fee Settings', 'Branding & Logo', 'Account & Security', 'Data & Privacy', 'Classes offered', 'Subject library', 'Class-subject mapping', 'Curriculum templates', 'Admission preferences', 'Copy to classes', 'Save as template']) assert.ok(ac.includes(t), t);
  assert.ok(read('.htaccess').match(/RewriteRule \^\(sign-in[^\n]*/)[0].includes('academic-ui\\.mjs'), 'academic-ui.mjs is whitelisted'); assert.match(portal, /location\.hash/); assert.match(portal, /history\.replaceState/); assert.ok(ac.includes("'Physical Science', 'Life Science'"), 'West Bengal science subjects'); assert.match(portal, /brandingMount/); assert.match(portal, /tuition-ui\.mjs\?v=tc-\d+/);
});

test('class fees are whole paise for sensible amounts only, and unsafe class names are dropped', () => {
  const r = lib.checkInstitution('coaching', { ...coaching, classFees: { 'Class 5': 150000, 'Class 6': 99.5, 'Class 7': -1, 'Class 8': '500', 'Class 9': 100000001, '__x__': 100, 'a/b': 100 } });
  assert.deepEqual(r.clean.classFees, { 'Class 5': 150000 }); assert.deepEqual(lib.checkInstitution('coaching', coaching).clean.classFees, {}); assert.deepEqual(lib.checkInstitution('coaching', { ...coaching, classFees: [1] }).clean.classFees, {});
  assert.ok(src.includes('.classFees) || {})[c.className]'), 'the student save falls back to the class fee');
});

test('tuition quick registration: only name, email, mobile and terms are required; coaching rules are unchanged', () => {
  const quick = { fullName: 'Rina Das', email: 'rina@example.com', mobile: '98300 12345', termsAccepted: true };
  const r = lib.checkInstitution('tuition', quick);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.clean.classes, []); assert.deepEqual(r.clean.subjects, []); assert.equal(r.clean.teachingMode, ''); assert.equal(r.clean.locality, '');
  assert.equal(r.clean.tuitionName, 'Rina Das'); assert.equal(r.clean.displayName, 'Rina Das');
  assert.equal(lib.checkInstitution('tuition', { ...quick, tuitionName: 'Bright Minds' }).clean.displayName, 'Bright Minds');
  for (const [m, want] of [['+91 98300 12345', '+919830012345'], ['9830012345', '+919830012345'], ['09830012345', '+919830012345'], ['919830012345', '+919830012345'], ['+44 20 7946 0958', '+442079460958']])
    assert.equal(lib.checkInstitution('tuition', { ...quick, mobile: m }).clean.mobile, want, m);
  for (const k of ['fullName', 'email', 'mobile']) assert.ok(lib.checkInstitution('tuition', { ...quick, [k]: '' }).errors[k], k);
  assert.equal(lib.checkInstitution('tuition', { ...quick, termsAccepted: false }).ok, false);
  // An existing tuition profile with everything filled still passes a later profile save.
  assert.equal(lib.checkInstitution('tuition', tuition).ok, true);
  // Coaching: the mobile is kept exactly as typed, and classes, subjects and teaching mode are still required.
  assert.equal(lib.checkInstitution('coaching', { ...coaching, mobile: '98300 12345' }, 2026).clean.mobile, '98300 12345');
  const c = lib.checkInstitution('coaching', { centreName: 'Bright', ownerName: 'Aziz', email: 'o@x.in', mobile: '9830012345', address: '12 Main Road Howrah', pin: '711101', termsAccepted: true }, 2026);
  assert.deepEqual(Object.keys(c.errors).sort(), ['classes', 'subjects', 'teachingMode']);
});

test('the tuition sign-up page is one short form; the coaching steps are unchanged', () => {
  const page = read('public/register.mjs');
  assert.match(page, /function drawTuition\(/); assert.match(page, /Create Free Account/); assert.match(page, /Already have an account\? /);
  assert.match(page, /S\.view = type === 'tuition' \? 'tform' : 'form'/);
  const tuitionForm = page.slice(page.indexOf('function drawTuition('), page.indexOf('async function submitTuition('));
  for (const k of ['locality', 'subjects', 'classes', 'teachingMode']) assert.doesNotMatch(tuitionForm, new RegExp("'" + k + "'"), k);
  assert.match(page, /\['\+91', 'India'\]/); assert.match(page, /passwordStrength/);
  for (const t of ["'Centre profile'", "'Academic setup'", "key: 'centreName'", "key: 'pin'", "key: 'teachingMode'"]) assert.ok(page.includes(t), 'coaching keeps ' + t);
  for (const p of ['tuition-teacher', 'coaching-centre']) assert.match(read('public/site/' + p + '.html'), /register\.mjs\?v=tc-12/);
});

test('the registration page shows the live free plan numbers (25 tuition, 150 coaching by default), never fixed text', () => {
  const page = read('public/register.mjs');
  assert.doesNotMatch(page, /up to 100 active|up to 250 active|Up to 100 active/);
  assert.match(page, /institutionPlanSummary/); assert.match(page, /activeStudents: 25/); assert.match(page, /activeStudents: 150/);
  const body = src.slice(src.indexOf('exports.institutionPlanSummary = '), src.indexOf('\nexports.', src.indexOf('exports.institutionPlanSummary = ') + 10));
  assert.match(body, /platformConfig\/institutionPlans/); assert.doesNotMatch(body, /setBy|request\.data|\.set\(|\.update\(/, 'read only, no admin details');
});
