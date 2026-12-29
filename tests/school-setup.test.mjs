// Batch 21: "Set up your school", tuition Fees & Finance and the school Fees & Finance in the coaching layout.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { checkTemplates, checkAdmission, nextAdmissionNo, makeSchoolSetup } = require('../functions/school-setup.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('SU-01 curriculum templates: names, subjects and limits are checked', () => {
  assert.match(checkTemplates('x').error, /list/);
  assert.match(checkTemplates([{ name: '', subjects: ['maths'] }]).error, /name/);
  assert.match(checkTemplates([{ name: 'Primary', subjects: [] }]).error, /no subjects/);
  assert.match(checkTemplates([{ name: 'Primary', subjects: ['maths'] }, { name: 'primary', subjects: ['english'] }]).error, /Two templates/);
  assert.match(checkTemplates([{ name: 'Primary', subjects: ['Bad Id!'] }]).error, /unknown subject/);
  const ok = checkTemplates([{ name: 'Primary (1 to 5)', subjects: ['maths', 'english', 'maths'] }, { name: 'Primary 1 to 5', subjects: ['evs'] }]);
  assert.equal(ok.templates[0].subjects.length, 2, 'repeated subjects are kept once');
  assert.notEqual(ok.templates[0].id, ok.templates[1].id, 'two templates never share an id');
});

test('SU-02 admission preferences: a hidden field cannot be required; prefix and digits are checked', () => {
  const a = checkAdmission({ show: { dob: false }, required: { dob: true } });
  assert.equal(a.ok, false); assert.ok(a.errors.dob);
  const b = checkAdmission({ admissionPrefix: 'adm-2026-', numberDigits: 3, autoNumber: true, required: { guardianPhone: true } });
  assert.equal(b.ok, true); assert.equal(b.clean.admissionPrefix, 'ADM-2026-'); assert.equal(b.clean.numberDigits, 3); assert.equal(b.clean.autoNumber, true); assert.equal(b.clean.required.guardianPhone, true);
  assert.equal(checkAdmission({ autoNumber: true }).clean.autoNumber, false, 'automatic numbers need a prefix');
  assert.equal(checkAdmission({ admissionPrefix: 'A B' }).ok, false);
  assert.equal(checkAdmission({}).clean.show.photo, true, 'every field is shown until the owner hides it');
});

test('SU-03 the next admission number follows the highest number with the prefix', () => {
  assert.equal(nextAdmissionNo('ADM-', ['ADM-0007', 'ADM-0012', 'X-99', 'ADM-12A'], 4), 'ADM-0013');
  assert.equal(nextAdmissionNo('ADM-', [], 4), 'ADM-0001');
  assert.equal(nextAdmissionNo('', ['1']), '');
});

// A small in-memory database for the server actions.
function fakeDb(seed) {
  const docs = new Map(Object.entries(seed));
  const snap = (path) => ({ id: path.split('/').pop(), exists: docs.has(path), data: () => docs.get(path), ref: { path, delete: async () => { docs.delete(path); } } });
  const ref = (path) => ({ path, id: path.split('/').pop(), get: async () => snap(path), set: async (v) => { docs.set(path, v); }, delete: async () => { docs.delete(path); } });
  const col = (path) => {
    const q = { _w: [], where(f, op, v) { this._w.push([f, op, v]); return this; }, limit() { return this; },
      async get() { const out = [...docs.keys()].filter((k) => k.startsWith(path + '/') && k.split('/').length === path.split('/').length + 1).map(snap)
        .filter((s) => this._w.every(([f, op, v]) => { const x = s.data()[f]; return op === '>=' ? x >= v : op === '<' ? x < v : x === v; })); return { docs: out, empty: !out.length, size: out.length }; } };
    return { ...q, _w: [], add: async (v) => { docs.set(path + '/A' + docs.size, v); } };
  };
  return { docs, doc: ref, collection: col, getAll: async (...refs) => refs.map((r) => snap(r.path)), batch: () => { const ops = []; return { set: (r, v) => ops.push([r.path, v]), delete: (r) => ops.push([r.path, undefined]), commit: async () => { ops.forEach(([p, v]) => (v === undefined ? docs.delete(p) : docs.set(p, v))); } }; } };
}
class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }
const Timestamp = { now: () => 'now' };
const setup = (db, owner = true) => makeSchoolSetup({ db, HttpsError, Timestamp, schoolIdPattern: /^[A-Za-z0-9_-]+$/, crypto: require('crypto'),
  requireOwner: async (req) => { if (!owner) throw new HttpsError('permission-denied', 'Only the school owner can do this.'); return req.data.schoolId; },
  checkReceiptSettings: (v) => ({ ok: true, errors: {}, clean: { displayName: v.displayName || '', prefix: v.prefix || '', verify: v.verify !== false } }), checkLogo: (d) => ({ dataUrl: d, mime: 'image/png', bytes: 10 }) });
const base = () => ({ 'schools/S1/members/u1': { role: 'owner', active: true }, 'schools/S1/members/p1': { role: 'principal', active: true }, 'schools/S1/members/t1': { role: 'teacher', active: true },
  'schools/S1/subjects/maths': { name: 'Maths' }, 'schools/S1/subjects/english': { name: 'English' }, 'schools/S1/classes/class-1': { name: 'Class 1', order: 1 }, 'schools/S1/classes/class-2': { name: 'Class 2', order: 2 },
  'schools/S1/classSubjects/class-1_maths': { classId: 'class-1', subjectId: 'maths' }, 'schools/S1/students/A': { admissionNo: 'ADM-0004' }, 'schools/S1': { name: 'ABCD School' } });
const req = (uid, action, extra) => ({ auth: { uid }, data: { schoolId: 'S1', action, ...(extra || {}) } });

test('SU-04 a template is saved, then applied: only missing subjects are added and nothing is removed', async () => {
  const db = fakeDb(base()); const su = setup(db);
  const saved = await su.handle(req('u1', 'templatesSave', { templates: [{ name: 'Primary', subjects: ['maths', 'english'] }] }));
  const r = await su.handle(req('u1', 'templateApply', { templateId: saved.templates[0].id, classIds: ['class-1', 'class-2'] }));
  assert.equal(r.added, 3); assert.equal(r.already, 1);
  assert.ok(db.docs.has('schools/S1/classSubjects/class-2_english')); assert.deepEqual(db.docs.get('schools/S1/classSubjects/class-1_maths'), { classId: 'class-1', subjectId: 'maths' });
  await assert.rejects(su.handle(req('u1', 'templatesSave', { templates: [{ name: 'X', subjects: ['science'] }] })), /no longer exists/);
  await assert.rejects(su.handle(req('u1', 'templateApply', { templateId: saved.templates[0].id, classIds: ['class-9'] })), /no longer exists/);
});

test('SU-05 who can read and who can save; the next admission number comes from the students', async () => {
  const db = fakeDb(base());
  await setup(db).handle(req('u1', 'admissionSave', { values: { admissionPrefix: 'ADM-', autoNumber: true, defaultClassId: 'class-2' } }));
  const g = await setup(db).handle(req('p1', 'get'));
  assert.equal(g.nextAdmissionNo, 'ADM-0005'); assert.equal(g.canWrite, false); assert.equal(g.admission.defaultClassId, 'class-2');
  await assert.rejects(setup(db).handle(req('t1', 'get')), /school team/);
  await assert.rejects(setup(db, false).handle(req('p1', 'admissionSave', { values: {} })), /owner/);
  await assert.rejects(setup(db).handle(req('u1', 'admissionSave', { values: { defaultClassId: 'class-9' } })), /no longer exists/);
  await assert.rejects(setup(db).handle(req('u1', 'nope')), /Unknown action/);
});

test('SU-06 receipt design: numbering and the QR code stay fixed; the finance receipt uses the design', async () => {
  const db = fakeDb(base()); const su = setup(db);
  await su.handle(req('u1', 'receiptSave', { values: { displayName: 'ABCD Public School', prefix: 'HACK', verify: false }, images: { sign: 'data:image/png;base64,AAAA' } }));
  const v = db.docs.get('schools/S1/settings/receiptLook'); assert.equal(v.prefix, ''); assert.equal(v.verify, true); assert.ok(v.signId.startsWith('RA-'));
  const look = await su.receiptLook('S1'); assert.equal(look.settings.displayName, 'ABCD Public School'); assert.equal(look.sign, 'data:image/png;base64,AAAA');
  const g = await su.handle(req('p1', 'receiptGet')); assert.equal('prefix' in g.settings, false); assert.equal(g.defaults.displayName, 'ABCD School');
  const fin = rd('functions/school-finance.js'); assert.match(fin, /deps\.receiptLook/); assert.match(fin, /sign: b\.sign/);
  assert.match(rd('functions/index.js'), /exports\.schoolSetup = onCall/);
});

test('SU-07 tuition opens the coaching Fees & Finance (same screens, same server calls); Salaries stays coaching-only', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /async function requireFinanceInst[\s\S]{0,200}'coaching' && ctx\.inst\.type !== 'tuition'/);
  for (const name of ['coachingFeesByClass', 'coachingStudentLedger', 'coachingExpenseAdd', 'coachingIncomeAdd', 'coachingDayBook', 'coachingFinanceSeries', 'coachingAuditList', 'coachingReminderMark', 'coachingRefund']) {
    const at = idx.indexOf('exports.' + name + ' = '); assert.ok(at > 0, name); assert.match(idx.slice(at, at + 400), /requireFinanceInst\(/, name);
  }
  const at = idx.indexOf('exports.coachingSalaryPay = '); assert.match(idx.slice(at, at + 400), /requireCoaching\(/, 'paying a salary stays coaching-only');
  const inst = rd('public/institution.mjs'); assert.match(inst, /inst\.type === 'tuition' && args\.section === 'Fees'/); assert.match(inst, /'Fees & Finance'/);
  const fees = rd('public/fees-ui.mjs'); assert.match(fees, /tuition \? TABS\.filter\(\(t\) => t !== 'Salaries'\)/);
  assert.match(rd('public/controls-ui.mjs'), /kit\.tuition \? REPORTS_ALL\.filter/);
});

test('SU-08 school Fees & Finance uses the coaching tabs; extras sit under More; nothing switches on by itself', () => {
  const fc = rd('public/fin-centre.mjs');
  const names = ['Overview', 'Class-wise Fees', 'Payments', 'Daily Register', 'Profit & Loss', 'Reminders', 'Reports', 'Audit History', 'Fee Settings'];
  let last = -1; for (const n of names) { const i = fc.indexOf("'" + n + "']"); assert.ok(i > last, n); last = i; }
  assert.match(fc, /const PRIMARY = st\.canWrite \? 11 : 10;/); /* Batch 49: Other Income added */ assert.match(fc, /function basicView\(\)/); assert.match(fc, /if \(!st\.enabled\) \{ basicView\(\); return; \}/);
  assert.match(fc, /\.fc \.tab\[aria-selected=true\]\{background:linear-gradient\(135deg,rgba\(216,180,95,\.22\)/);
  assert.match(fc, /Previous month/); assert.doesNotMatch(fc.slice(fc.indexOf('function basicView'), fc.indexOf('function introCard')), /call\('enable'\)/, 'the basic view never switches on');
  assert.match(rd('public/index.html'), /<h3 id="fees-title">Fees &amp; Finance<\/h3>/);
});

test('SU-09 "Set up your school": button above the search, moved modules, no Settings and data group', () => {
  const ui = rd('public/ui.mjs');
  assert.doesNotMatch(ui, /\['Settings and data'/);
  assert.match(ui, /head\.querySelector\('h3'\)\.after\(cta, brk\)/); assert.match(ui, /\.launch-head input\{order:3;margin-left:auto\}/);
  for (const k of ['h-school-profile', 'prefs', 'academic-setup', 'setup-receipt', 'promotion', 'bulk-import', 'role-perms', 'backup', 'audit-log']) assert.ok(ui.includes("['" + k + "'"), k);
  assert.ok(!ui.includes("['principal-access'"), 'Batch 76: Principal access is the Principal tab of Role permissions, not a menu item');
  assert.doesNotMatch(ui, /Profile, classes, curriculum, admissions/, 'only the gear and "Set up your school"'); assert.match(ui, /\.su-cta\{[^}]*border:0;background:none/);
  assert.match(ui, /hub && hub\.has\(wanted\)/); assert.match(ui, /data-notile/);
  assert.match(rd('.htaccess'), /school-setup\\\.mjs/);
  assert.match(rd('public/sign-in.mjs'), /school-setup\.mjs\?v=su-2/);
  const r = rd('public/receipt.mjs'); assert.match(r, /kit\.names \|\| \{ get: 'tuitionReceiptSettingsGet'/);
});

test('SU-10 Online Payments is locked for tuition and coaching; manual payments stay in Fees & Finance', () => {
  const inst = rd('public/institution.mjs');
  assert.match(inst, /const LOCKED = new Set\(\['Online Payments'\]\)/);
  const at = inst.indexOf('} else if (LOCKED.has(args.section)) {'); assert.ok(at > 0);
  assert.ok(at < inst.indexOf("import('./fee-online.mjs"), 'the lock is checked before the online screen opens');
  assert.match(inst, /Record cash, UPI, bank transfer and cheque payments in Fees & Finance/);
  assert.match(rd('public/fees-ui.mjs'), /tuitionPaymentRecord/, 'recording a manual payment is unchanged');
});

test('SU-11 Students row: Record payment, Student 360 and Edit; Pause, Leave / schedule and Archive live in Student 360', () => {
  const t = rd('public/tuition-ui.mjs');
  const row = t.slice(t.indexOf('Batch 21c: the row keeps'), t.indexOf("'No students match."));
  assert.match(row, /'Record payment'/); assert.match(row, /'Student 360'/); assert.match(row, /'Edit'/);
  assert.doesNotMatch(row, /'Pause'|'Leave \/ schedule'|'Archive'/);
  assert.match(t, /\['Pause', \(\) => lc\(s\)\]/); assert.match(t, /\['Archive', \(\) => lc\(s, 'archive'\), 'danger'\]/);
  assert.match(rd('public/student360-ui.mjs'), /mountStudent360\(\{ body, inst, call, studentId, back, actions \}\)/);
  assert.match(rd('public/fees-ui.mjs'), /window\.__azizPayFor/);
});

test('SU-12 Students row has a ⬇ Receipt button after Edit that opens the receipt viewer', () => {
  const t = rd('public/tuition-ui.mjs');
  const row = t.slice(t.indexOf('Batch 21c: the row keeps'), t.indexOf("'No students match."));
  assert.ok(row.indexOf("'⬇ Receipt'") > row.indexOf("'Edit'"), 'after Edit');
  assert.match(t, /const receiptsOf = async \(s, btn\)/); assert.match(t, /api\('tuitionPayments', \{ studentId: s\.id \}\)/); assert.match(t, /showReceipt\(list\[0\]\.receiptNo\)/);
  assert.match(rd('public/institution.mjs'), /tuition-ui\.mjs\?v=tc-4[456]-[a-z0-9]+/);
});

test('SU-13 premium receipt: one design everywhere, QR kept, stamp, frame, watermark, security line, half-page size', () => {
  const r = rd('public/receipt.mjs');
  assert.match(r, /a5l: \{ label: 'Half page · A5 landscape'/);
  assert.match(r, /rubber stamp/); assert.match(r, /double gold border/); assert.match(r, /GENUINE RECEIPT/); assert.match(r, /watermark of the centre's initials/);
  assert.match(r, /qrMatrix\(r\.verifyUrl\)/, 'the QR code stays'); assert.match(r, /Fully paid\. Nothing is due\./); assert.match(r, /NEXT PAYMENT DUE/); assert.doesNotMatch(r, /DUPLICATE COPY|'ORIGINAL'/, 'R2: no copy labels');
  assert.match(rd('public/fees-ui.mjs'), /async function showReceipt\(receiptNo\) \{ const m = await import\('\.\/receipt\.mjs\?v=rx-4'\); await m\.openReceipt/);
});

test('SU-14 fee status on the Students list (tuition, coaching, school) and the school row matches tuition', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /function feeStatusOf\(charges, cycle, today, grace = 0\)/); assert.match(idx, /r\.fee = feeStatusOf\(/);
  const t = rd('public/tuition-ui.mjs'); assert.match(t, /'✓ Paid'/); assert.match(t, /'Part paid · '/); assert.match(t, /'Unpaid · '/);
  const s = rd('public/sign-in.mjs'); assert.match(s, /function studentFeeTags\(studentId, yearId, classId\)/); assert.match(s, /btn\('Record payment'/); assert.match(s, /btn\('Student 360'/); assert.match(s, /btn\('⬇ Receipt'/);
  assert.match(s, /sum\.textContent = 'More ▾'/);
  const f = rd('public/fin-centre.mjs'); assert.match(f, /export async function finStatusMap\(schoolId\)/); assert.match(f, /export async function openStudentReceipts\(schoolId, studentId, name\)/); assert.match(f, /'aziz-fin-pay'/);
});

test('SU-15 coaching invites a teacher with the same form as a school (job, pay and time, conditions) plus Batches', () => {
  const a = rd('public/auid-card.mjs'); assert.match(a, /export function inviteForm\(h, p, invite, done, opts = \{\}\)/); assert.ok(a.includes("...(batches ? [cell('Batches', batches)] : [])"));
  const c = rd('public/coaching-ui.mjs'); assert.match(c, /m\.inviteForm\(h, \{ auid: p\.auid/); assert.match(c, /api\('institutionTeacherInvite', \{ \.\.\.data/); assert.doesNotMatch(c, /placeholder: 'Pay, hours and conditions'/);
});

test('SU-16 teachers: 1 school + 3 coaching places, a Resign button, and schools answer resignations', () => {
  const m = rd('functions/membership.js'); assert.match(m, /DEFAULT_LIMITS = \{ schoolTeaching: 1, coaching: 3, tuition: 1 \}/); assert.match(m, /resign from one first \(Your institutions → Resign\)/); assert.match(m, /resign from your current school first/);
  const t = rd('public/teacher-ui.mjs'); assert.match(t, /'Resign'\)\);/); assert.match(t, /'Withdraw resignation'/); assert.match(t, /call\('teacherMembershipLimits'\)/); assert.match(t, /'School: ' \+ L\.usage\.schoolTeaching/); assert.match(t, /'Your schools and coaching centres'/);
  const a = rd('public/auid-card.mjs'); assert.match(a, /'Teacher resignations'/); assert.match(a, /fn\(call\)\(\{ schoolId|fn\('schoolSeparationRespond'\)/);
});

test('SU-17 after sending, a clear confirmation replaces the form; searching again shows the invitation already sent', () => {
  const a = rd('public/auid-card.mjs'); assert.match(a, /'Invitation sent successfully'/); assert.match(a, /'Invitation already sent'/); assert.match(a, /x\.status === 'pending' && x\.teacherAuid === p\.auid/); assert.match(a, /'Cancel invitation'/);
  assert.match(rd('public/coaching-ui.mjs'), /listInvites: \(\) => api\('institutionInviteList'\)/);
});

test('Batch 40: untick a class, subject or class subject only when nothing real uses it', async () => {
  const db = fakeDb({ ...base(), 'schools/S1/sections/class-2-a': { classId: 'class-2', name: 'A' }, 'schools/S1/classSubjects/class-2_english': { classId: 'class-2', subjectId: 'english' },
    'schools/S1/enrollments/y_s1': { classId: 'class-1', studentId: 's1' }, 'schools/S1/subjects/art': { name: 'Art' } });
  const api = setup(db);
  await assert.rejects(api.handle(req('u1', 'academicRemove', { kind: 'class', id: 'class-1' })), /Class 1 cannot be removed because students are placed in it/);
  assert.ok(db.docs.has('schools/S1/classes/class-1'), 'nothing changed');
  await assert.rejects(api.handle(req('u1', 'academicRemove', { kind: 'subject', id: 'maths' })), /Maths is used in 1 class\. Remove it from those classes/);
  const r = await api.handle(req('u1', 'academicRemove', { kind: 'class', id: 'class-2' })); assert.deepEqual([r.removed, r.sections, r.subjects], [1, 1, 1]);
  assert.ok(!db.docs.has('schools/S1/classes/class-2') && !db.docs.has('schools/S1/sections/class-2-a') && !db.docs.has('schools/S1/classSubjects/class-2_english'));
  assert.equal((await api.handle(req('u1', 'academicRemove', { kind: 'subject', id: 'art' }))).removed, 1); assert.ok(!db.docs.has('schools/S1/subjects/art'));
  assert.equal((await api.handle(req('u1', 'academicRemove', { kind: 'mapping', id: 'class-1_maths' }))).removed, 1); assert.ok(!db.docs.has('schools/S1/classSubjects/class-1_maths'));
  await assert.rejects(setup(db, false).handle(req('p1', 'academicRemove', { kind: 'subject', id: 'english' })), /Only the school owner/);
  await assert.rejects(api.handle(req('u1', 'academicRemove', { kind: 'class', id: '../x' })), /Unknown class/);
});

test('Batch 41: Save classes / Save subjects adds the ticked ones and removes the unticked ones nothing uses', async () => {
  const db = fakeDb({ ...base(), 'schools/S1/enrollments/y_s1': { classId: 'class-1', studentId: 's1' } });
  const api = setup(db);
  const r = await api.handle(req('u1', 'academicApply', { kind: 'class', add: [{ name: 'Class 6', order: 6 }, { name: '  LKG ', order: 1 }], remove: ['class-1', 'class-2'] }));
  assert.equal(r.added, 2); assert.equal(r.removed, 1); assert.equal(r.kept.length, 1); assert.match(r.kept[0], /Class 1 cannot be removed because students are placed in it\.$/);
  assert.deepEqual(db.docs.get('schools/S1/classes/class-6'), { name: 'Class 6', order: 9 }); assert.deepEqual(db.docs.get('schools/S1/classes/lkg'), { name: 'LKG', order: 2 });
  assert.ok(db.docs.has('schools/S1/classes/class-1') && !db.docs.has('schools/S1/classes/class-2'));
  await assert.rejects(api.handle(req('u1', 'academicApply', { kind: 'class', add: [{ name: 'Class 9 Science', order: 0 }] })), /whole number from 1 to 100/);
  const s2 = await api.handle(req('u1', 'academicApply', { kind: 'subject', add: [{ name: 'Sanskrit', code: '' }], remove: ['maths', 'english'] }));
  assert.deepEqual([s2.added, s2.removed, s2.kept.length], [1, 1, 1]); assert.ok(db.docs.has('schools/S1/subjects/sanskrit') && db.docs.has('schools/S1/subjects/maths') && !db.docs.has('schools/S1/subjects/english'));
  await assert.rejects(setup(db, false).handle(req('p1', 'academicApply', { kind: 'class', add: [] })), /Only the school owner/);
});

test('Batch 42: Class-subject mapping like the coaching centre: replace, merge to other classes, exams keep their subject, 25 at most', async () => {
  const db = fakeDb({ ...base(), 'schools/S1/subjects/history': { name: 'History' }, 'schools/S1/exams/e1': { classId: 'class-1', subjectId: 'maths' } });
  const api = setup(db);
  const r = await api.handle(req('u1', 'mappingSet', { classIds: ['class-1'], subjectIds: ['english', 'history'], mode: 'replace' }));
  assert.deepEqual([r.added, r.removed], [2, 0]); assert.match(r.kept[0], /Maths in Class 1 \(it has exams\)/); assert.ok(db.docs.has('schools/S1/classSubjects/class-1_maths'), 'kept for the exam');
  const m = await api.handle(req('u1', 'mappingSet', { classIds: ['class-2'], subjectIds: ['english'], mode: 'merge' })); assert.equal(m.added, 1);
  await api.handle(req('u1', 'mappingSet', { classIds: ['class-2'], subjectIds: ['history'], mode: 'merge' })); assert.ok(db.docs.has('schools/S1/classSubjects/class-2_english') && db.docs.has('schools/S1/classSubjects/class-2_history'), 'merge keeps the rest');
  await api.handle(req('u1', 'mappingSet', { classIds: ['class-2'], subjectIds: ['history'], mode: 'replace' })); assert.ok(!db.docs.has('schools/S1/classSubjects/class-2_english'), 'replace removes the rest');
  await assert.rejects(api.handle(req('u1', 'mappingSet', { classIds: ['class-9'], subjectIds: [] })), /no longer exists/);
  await assert.rejects(api.handle(req('u1', 'mappingSet', { classIds: ['class-1'], subjectIds: ['nope'] })), /not in the subject library/);
  await assert.rejects(api.handle(req('u1', 'mappingSet', { classIds: ['class-1'], subjectIds: Array.from({ length: 26 }, (_, i) => 's' + i) })), /up to 25 subjects/);
  await assert.rejects(setup(db, false).handle(req('p1', 'mappingSet', { classIds: ['class-1'], subjectIds: [] })), /Only the school owner/);
});

test('Batch 43: Save classes gives the usual classes their natural order, and get lists them that way', async () => {
  const db = fakeDb({ ...base(), 'schools/S1/classes/lkg': { name: 'LKG', order: 1 }, 'schools/S1/classes/nursery': { name: 'Nursery', order: 1 } });
  const api = setup(db);
  await api.handle(req('u1', 'academicApply', { kind: 'class', add: [{ name: 'UKG', order: 1 }], remove: [] }));
  assert.deepEqual([db.docs.get('schools/S1/classes/nursery').order, db.docs.get('schools/S1/classes/lkg').order, db.docs.get('schools/S1/classes/ukg').order, db.docs.get('schools/S1/classes/class-1').order, db.docs.get('schools/S1/classes/class-2').order], [1, 2, 3, 4, 5]);
  const g = await api.handle(req('u1', 'get')); assert.deepEqual(g.classes.map((c) => c.name), ['Nursery', 'LKG', 'UKG', 'Class 1', 'Class 2']);
});
