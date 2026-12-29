// School People and profiles (25 Dec 2026): lists of students, teachers, principal and staff, and parents, with a full profile for each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const sp = require('../functions/school-people.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('people: plan tier rules and wiring', async () => {
  assert.equal(sp.tierOf({ status: 'trial', plan: 'trial' }), '');
  assert.equal(sp.tierOf({ status: 'active', plan: 'starter' }), 'starter');
  assert.equal(sp.tierOf({ status: 'active', plan: 'custom-x' }, { basedOn: 'elite' }), 'elite');
  assert.equal(sp.opens('starter', 'elite'), false); assert.equal(sp.opens('growth', 'elite'), true); assert.equal(sp.opens('', 'elite'), true);
  const { filterPeople, splitStaff } = await import('../public/people-hub.mjs');
  const items = [{ name: 'Asha Roy', admissionNo: 'A1', className: '5', status: 'active' }, { name: 'Bina Das', admissionNo: 'B2', className: '6', status: 'left' }];
  assert.equal(filterPeople(items, 'asha').length, 1); assert.equal(filterPeople(items, 'b2').length, 1); assert.equal(filterPeople(items, '', (x) => x.status === 'active').length, 1);
  assert.deepEqual(splitStaff([{ role: 'teacher' }, { role: 'principal' }, { role: 'owner' }]).teachers.length, 1);
  assert.match(rd('functions/index.js'), /exports\.schoolPeople = onCall/);
  assert.match(rd('public/platform.mjs'), /people-hub\.mjs\?v=ph[12]-\d+/);
  assert.match(rd('.htaccess'), /people-hub\\\.mjs/);
  const html = rd('public/index.html'); assert.match(html, /<h3 id="profile360-title">Student profiles<\/h3>/);
  for (const id of ['people-teachers', 'people-staff', 'people-parents']) assert.ok(html.includes('<section id="' + id + '"'), id);
  const ui = rd('public/ui.mjs'); assert.match(ui, /\['People', \['profile360', 'people-teachers', 'people-staff', 'people-parents'\]\]/);
  assert.doesNotMatch(ui.split("['Students and admissions'")[1].split(']]')[0], /profile360/, 'Students and admissions holds no people profiles');
  const { PEOPLE_TILES } = await import('../public/people-hub.mjs'); assert.deepEqual(PEOPLE_TILES.map((t) => t[1]), ['students', 'teachers', 'staff', 'parents']);
  const pm = await import('../public/plan-modules.mjs'); assert.deepEqual(pm.RANK.map((x) => pm.ownerCount(x)), [29, 36, 82, 113], 'plan module counts unchanged');
  assert.doesNotMatch(rd('public/people-hub.mjs'), /innerHTML/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: roles decide what each person sees; payroll locked below Elite', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app);
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const api = sp.makeSchoolPeople({ db, getAuth: () => ({ getUsers: async () => ({ users: [] }) }), bucket: null, HttpsError });
  const id = 'green-valley'; const S = (p) => db.doc('schools/' + id + '/' + p);
  await db.doc('schools/' + id).set({ name: 'Green Valley' });
  await S('members/own').set({ role: 'owner', active: true }); await S('members/t1').set({ role: 'teacher', active: true, via: 'aziz-id', auid: 'TCHAAAA1111' });
  await S('members/acc').set({ role: 'accountant', active: true });
  await S('billing/main').set({ plan: 'starter', status: 'active' });
  await S('academicYears/y26').set({ name: '2026-27', status: 'active', startDate: '2026-04-01', endDate: '2027-03-31' });
  await S('classes/c5').set({ name: '5' }); await S('classes/c6').set({ name: '6' }); await S('sections/s5a').set({ name: 'A', classId: 'c5' });
  await S('students/a1').set({ name: 'Asha Roy', admissionNo: 'A1', status: 'active', guardianName: 'Ravi Roy', guardianPhone: '9800000000' });
  await S('students/b2').set({ name: 'Bina Das', admissionNo: 'B2', status: 'active' });
  await S('enrollments/y26_a1').set({ yearId: 'y26', studentId: 'a1', classId: 'c5', sectionId: 's5a', rollNo: 3 });
  await S('enrollments/y26_b2').set({ yearId: 'y26', studentId: 'b2', classId: 'c6', rollNo: 1 });
  await S('teacherClasses/t1_c5').set({ uid: 't1', classId: 'c5' });
  for (const [d, st] of [['2026-12-01', 'present'], ['2026-12-02', 'absent'], ['2026-12-03', 'present'], ['2026-12-04', 'late']]) await S('attendance/' + d + '_c5_a1').set({ yearId: 'y26', classId: 'c5', studentId: 'a1', date: d, status: st });
  await S('exams/e1').set({ name: 'Unit test 1' }); await S('subjects/m').set({ name: 'Maths' });
  await S('marks/m1').set({ examId: 'e1', yearId: 'y26', classId: 'c5', subjectId: 'm', studentId: 'a1', score: 40, maxMarks: 50 });
  await S('homework/h1').set({ classId: 'c5', subject: 'Maths', title: 'Fractions', dueDate: '2026-12-10' });
  await S('submissions/x1').set({ homeworkId: 'h1', studentId: 'a1', submittedOn: '2026-12-09' });
  await S('payments/p1').set({ studentId: 'a1', amount: 1500, date: '2026-12-05', receiptNo: 'R-1', yearId: 'y26' });
  await S('finStudents/y26_a1').set({ studentId: 'a1', yearId: 'y26', netPaise: 500000, paidPaise: 150000, balancePaise: 350000, overduePaise: 0 });
  await S('staffAttendance/2026-12-01_t1').set({ staffUid: 't1', date: '2026-12-01', status: 'present' });
  await S('payroll/t1_2026-12').set({ staffUid: 't1', month: '2026-12', basic: 20000, allowances: 2000, deductions: 1000 });
  await S('familyAccess/par1').set({ studentId: 'a1', relation: 'father', active: true });
  const as = (uid, data) => api.handle({ auth: { uid }, data: { schoolId: id, ...data } });

  const own = await as('own', { action: 'list', tab: 'students' });
  assert.equal(own.items.length, 2); assert.equal(own.items[0].className, '5'); assert.equal(own.items[0].section, 'A');
  const staff = await as('own', { action: 'list', tab: 'staff' }); assert.equal(staff.items.length, 3); assert.equal(staff.items[0].role, 'owner');
  const par = await as('own', { action: 'list', tab: 'parents' }); assert.equal(par.items[0].children[0].name, 'Asha Roy');
  const p = (await as('own', { action: 'student', studentId: 'a1' })).profile;
  assert.equal(p.overview.className, '5'); assert.equal(p.overview.rollNo, 3);
  assert.equal(p.attendance.present, 2); assert.equal(p.attendance.absent, 1); assert.equal(p.attendance.percent, 75);
  assert.equal(p.academics.marks[0].percent, 80); assert.equal(p.homework[0].submitted, true);
  assert.equal(p.fees.years[0].due, 3500); assert.equal(p.fees.paidTotal, 1500); assert.equal(p.guardian.phone, '9800000000');
  const s = (await as('own', { action: 'staff', uid: 't1' })).profile;
  assert.equal(s.overview.auid, 'TCHAAAA1111'); assert.deepEqual(s.classes.teaches, ['5']); assert.equal(s.attendance.present, 1);
  assert.deepEqual(s.payroll, { locked: 'elite' }, 'starter: payroll locked');
  await S('billing/main').set({ plan: 'elite', status: 'active' });
  assert.equal((await as('acc', { action: 'staff', uid: 't1' })).profile.payroll[0].net, 21000, 'elite: office sees payroll');

  // Teacher: only their class, no fees or guardian, no staff list.
  const t = await as('t1', { action: 'list', tab: 'students' }); assert.deepEqual(t.items.map((x) => x.id), ['a1']);
  const tp = (await as('t1', { action: 'student', studentId: 'a1' })).profile; assert.equal(tp.fees, undefined); assert.equal(tp.guardian, undefined); assert.equal(tp.documents, undefined);
  await assert.rejects(as('t1', { action: 'student', studentId: 'b2' }), /not in a class you teach/);
  await assert.rejects(as('t1', { action: 'list', tab: 'staff' }), /Only the owner/);
  await assert.rejects(as('t1', { action: 'staff', uid: 'own' }), /Only the owner/);
  await assert.rejects(as('stranger', { action: 'list', tab: 'students' }), /do not have access/);
  await assert.rejects(api.handle({ data: { schoolId: id, action: 'list', tab: 'students' } }), /Sign in first/);
});

test('teacher search: by name, mobile or email as well as the AZIZ ID; ID-only teachers are left out', async () => {
  const ts = require('../functions/teachersearch.js');
  assert.equal(ts.readQuery('TCHQ63BMHPHM').kind, 'auid'); assert.equal(ts.readQuery('Munna Aziz').kind, 'name');
  assert.deepEqual(ts.readQuery('+91 98765 43210'), { kind: 'mobile', value: '9876543210' }); assert.equal(ts.readQuery('A@B.in').value, 'a@b.in');
  assert.match(ts.readQuery('mu').error, /3 letters/); assert.match(ts.readQuery('12345').error, /10-digit/);
  const owners = [{ uid: 'u1', auid: 'TCHAAAAAAAA1', type: 'teacher' }, { uid: 'u2', auid: 'TCHBBBBBBBB2', type: 'teacher' }, { uid: 'u3', auid: 'TCHCCCCCCCC3', type: 'teacher' }];
  const profiles = { u1: { fullName: 'Munna Aziz', mobile: '98765 43210', email: 'munna@x.in' }, u2: { fullName: 'Munni Das', visibility: { findable: false } } };
  const logs = [];
  const doc = (path) => ({ path, id: path.split('/').pop(), get: async () => ({ exists: false, data: () => ({}) }), set: async (v) => { if (path.startsWith('teacherLookups/')) logs.push(v); } });
  const centre = { 'institutions/ins-9': { profile: { mobile: '' } }, 'institutions/ins-9/config/studio': { pro: { mobile: '91264 30090' } } };
  const db = { doc, collection: (name) => ({ where: (f, op, v) => ({ limit: () => ({ get: async () => ({ docs: name === 'memberships' ? (v === 'u3' ? [{ data: () => ({ uid: 'u3', role: 'owner', status: 'active', tenantId: 'ins-9' }) }] : []) : owners.map((o) => ({ data: () => o })) }) }) }) }),
    getAll: async (...refs) => refs.map((r) => (centre[r.path] ? { id: r.id, exists: true, data: () => centre[r.path] } : { id: r.id, exists: !!profiles[r.id], data: () => profiles[r.id] })) };
  const previews = { TCHAAAAAAAA1: { auid: 'TCHAAAAAAAA1', fullName: 'Munna Aziz' }, TCHBBBBBBBB2: { auid: 'TCHBBBBBBBB2', fullName: 'Munni Das' }, TCHCCCCCCCC3: { auid: 'TCHCCCCCCCC3', fullName: 'Munna Khan' } };
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const api = ts.makeTeacherSearchApi({ db, gate: { takeRate: async () => ({ ok: true }) }, requireMember: async () => ({ uid: 'own', tenantId: 'ins-1' }), HttpsError, logger: { warn() {} }, newEventId: (p) => p + Math.random(),
    lookupPreview: async (a) => previews[a] || null, getAuth: () => ({ getUsers: async () => ({ users: [{ uid: 'u3', email: 'khan@x.in', phoneNumber: '+919999900000' }] }) }) });
  const q = (query) => api.institutionLookup({ auth: { uid: 'own', token: { email_verified: true } }, data: { tenantId: 'ins-1', query } });
  const byName = await q('munna'); assert.deepEqual(byName.results.map((x) => x.auid), ['TCHAAAAAAAA1', 'TCHCCCCCCCC3'], 'name finds both Munnas, the tuition owner too');
  assert.equal((await q('munni')).results.length, 0, 'a teacher who chose ID-only is not found by name');
  assert.equal((await q('9876543210')).preview.auid, 'TCHAAAAAAAA1'); assert.equal((await q('khan@x.in')).preview.auid, 'TCHCCCCCCCC3'); assert.equal((await q('+91 99999 00000')).preview.auid, 'TCHCCCCCCCC3');
  assert.equal((await q('9126430090')).preview.auid, 'TCHCCCCCCCC3', 'mobile from the tuition Centre Profile');
  assert.ok(logs.every((l) => !('query' in l) && typeof l.kind === 'string'), 'the log keeps the kind of search, not what was typed');
  const card = rd('public/auid-card.mjs'); assert.match(card, /export function teacherCards/); assert.match(card, /getElementById\('people-teachers'\)/); assert.match(card, /find\(\{ schoolId, query \}\)/);
  assert.match(rd('public/coaching-ui.mjs'), /institutionTeacherLookup', \{ query: input\.value \}/);
});
