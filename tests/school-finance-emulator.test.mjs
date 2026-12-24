// Financial Intelligence Centre, Batch 1: the real server code against the Firestore emulator (FIRESTORE_EMULATOR_HOST must be set).
// Seeds an ABCD-like school, switches the ledger on, then checks every screen, a structure change, an adjustment, a payment event,
// a concession, the parent view, the online-payment amount and who is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const sf = require('../functions/school-finance.js');

const run = process.env.FIRESTORE_EMULATOR_HOST ? test : test.skip;
const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
const db = admin.firestore(app); const { Timestamp } = admin.firestore;
let today = '2026-12-24';
const fin = sf.makeSchoolFinance({ db, HttpsError, Timestamp, todayIST: () => today, logger: { warn() {}, error() {}, info() {} }, schoolIdPattern: /^[A-Za-z0-9_-]{1,60}$/ });
const SID = 'fin-school-' + Date.now().toString(36);
const call = (uid, action, data = {}) => fin.handle({ auth: uid ? { uid, token: { email: uid + '@x.in' } } : null, data: { schoolId: SID, action, ...data } });
const P = (path) => db.doc('schools/' + SID + '/' + path);

async function seed() {
  const w = db.batch();
  w.set(P('members/owner1'), { role: 'owner', active: true }); w.set(P('members/acc1'), { role: 'accountant', active: true }); w.set(P('members/teach1'), { role: 'teacher', active: true });
  w.set(P('academicYears/y25'), { label: '2025-26', startDate: '2025-04-01', endDate: '2026-03-31', status: 'closed' });
  w.set(P('academicYears/y26'), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' });
  for (const c of ['class-1', 'class-2']) w.set(P('classes/' + c), { name: c === 'class-1' ? 'Class 1' : 'Class 2', order: c === 'class-1' ? 1 : 2 });
  w.set(P('sections/class-1-a'), { name: 'A' });
  const heads = [['tuition', 'Tuition Fee', 24000, '2026-04-10'], ['exam', 'Examination Fee', 1500, '2026-09-01'], ['activity', 'Activity Fee', 2000, '2027-01-10']];
  for (const c of ['class-1', 'class-2']) for (const [h, n, a, d] of heads) w.set(P('feeStructures/y26_' + c + '_' + h), { yearId: 'y26', classId: c, head: h, name: n, amount: a + (c === 'class-2' ? 1000 : 0), dueOn: d });
  w.set(P('feeStructures/y25_class-1_tuition'), { yearId: 'y25', classId: 'class-1', head: 'tuition', name: 'Tuition Fee', amount: 20000, dueOn: '2025-04-10' });
  const kids = [['s1', 'class-1', 'class-1-a'], ['s2', 'class-1', 'class-1-a'], ['s3', 'class-2', ''], ['s4', 'class-2', '']];
  for (const [id, c, sec] of kids) { w.set(P('students/' + id), { name: 'Kid ' + id, admissionNo: id.toUpperCase(), status: 'active', guardianPhone: '+91 98765 4321' + id.slice(1) }); w.set(P('enrollments/y26_' + id), { studentId: id, yearId: 'y26', classId: c, ...(sec ? { sectionId: sec } : {}) }); }
  w.set(P('enrollments/y25_s1'), { studentId: 's1', yearId: 'y25', classId: 'class-1' });
  w.set(P('payments/R-1'), { studentId: 's1', yearId: 'y26', amount: 27500, date: '2026-04-20', method: 'cash', receiptNo: 'R-1', receivedBy: 'owner1' });
  w.set(P('payments/R-2'), { studentId: 's2', yearId: 'y26', amount: 10000, date: '2026-12-24', method: 'upi', receiptNo: 'R-2', receivedBy: 'owner1' });
  w.set(P('payments/R-3'), { studentId: 's2', yearId: 'y26', amount: 5000, date: '2026-12-23', method: 'cash', receiptNo: 'R-3', receivedBy: 'owner1', voided: true });
  w.set(P('payments/ON-x1'), { studentId: 's3', yearId: 'y26', amount: 5000, date: '2026-12-22', method: 'online', receiptNo: 'ON-x1', receivedBy: 'online', gatewayPaymentId: 'pay_x1' });
  w.set(P('payments/R-4'), { studentId: 's1', yearId: 'y25', amount: 15000, date: '2025-05-01', method: 'cash', receiptNo: 'R-4', receivedBy: 'owner1' });
  w.set(P('concessions/c1'), { studentId: 's2', amount: 2000, givenOn: '2026-06-09', kind: 'Sibling discount' });
  w.set(P('routes/r1'), { monthlyFee: 500 }); w.set(P('transportRiders/s4'), { routeId: 'r1', months: 10 });
  w.set(P('familyAccess/parent1'), { active: true, studentId: 's2' });
  await w.commit();
}

run('Batch 1 school ledger: switch-on, screens, changes, parent, gateway, permissions', async () => {
  await seed();
  await assert.rejects(call('teach1', 'status'), /owner, principal or fee office/);
  await assert.rejects(call(null, 'status'), /Sign in/);
  await assert.rejects(call('acc1', 'enable'), /Only the school owner/);
  let st = await call('acc1', 'status'); assert.equal(st.enabled, false); assert.equal(st.canWrite, false); assert.equal(st.activeYearId, 'y26');
  await assert.rejects(call('owner1', 'overview'), /Switch on/);

  const pre = await call('owner1', 'preview');
  assert.equal(pre.mismatchCount, 0, JSON.stringify(pre.mismatches)); assert.equal(pre.counts.students, 5); assert.equal(pre.counts.bills, 3 * 4 + 1 + 1);
  const on = await call('owner1', 'enable'); assert.equal(on.enabled, true);
  assert.deepEqual(await call('owner1', 'enable'), { enabled: true, already: true });
  const backups = await db.collection('schools/' + SID + '/finBackups').get(); assert.equal(backups.size, 1);
  assert.equal((await P('feeStructures/y26_class-1_tuition').get()).data().amount, 24000, 'old records untouched');

  // Overview (A001-A015)
  const ov = await call('acc1', 'overview', { yearId: 'y26' });
  // billed: class-1 27500 x2 - 2000 concession; class-2 30500 x2 + transport 5000
  assert.equal(ov.kpi.A001, (27500 * 2 - 2000 + 30500 * 2 + 5000) * 100);
  assert.equal(ov.kpi.A002, (27500 + 10000 + 5000) * 100); assert.equal(ov.kpi.A001, ov.kpi.A002 + ov.kpi.A003);
  assert.equal(ov.kpi.A004, 10000 * 100); assert.equal(ov.kpi.A008, 5000 * 100); assert.equal(ov.kpi.A012, 1); assert.equal(ov.kpi.A014, 1); assert.equal(ov.kpi.A013, 2);
  assert.ok(ov.kpi.A010 > 0); assert.equal(ov.recent[0].name, 'Kid s2');
  const ovClass = await call('acc1', 'overview', { yearId: 'y26', classId: 'class-2' }); assert.equal(ovClass.kpi.A002, 5000 * 100);

  // Students list and one profile (B001-B015), with the prior year due
  const list = await call('acc1', 'students', { yearId: 'y26' }); assert.equal(list.rows.length, 4); assert.equal(list.rows.find((r) => r.studentId === 's1').status, 'full');
  const prof = await call('acc1', 'student', { studentId: 's1' }); assert.equal(prof.years.length, 2); assert.equal(prof.years[0].yearId, 'y26');
  assert.equal(prof.years[1].totals.balancePaise, 500000); assert.equal(prof.priorDuePaise, 500000); assert.ok(prof.years[0].timeline.length >= 4); assert.ok(prof.years[0].months.length >= 3);

  // Classes (C001-C010)
  const cl = await call('acc1', 'classes', { yearId: 'y26' }); assert.equal(cl.classes.length, 2); assert.equal(cl.classes[0].name, 'Class 1'); assert.equal(cl.classes[0].collectedPaise, 37500 * 100);
  assert.equal(cl.classes[0].sections[0].name, 'A');

  // A new payment arrives (the trigger calls onSourceChange); repeating the event changes nothing.
  await P('payments/R-5').set({ studentId: 's4', yearId: 'y26', amount: 35500, date: '2026-12-24', method: 'cash', receiptNo: 'R-5', receivedBy: 'owner1' });
  const t1 = await fin.onSourceChange(SID, 's4', 'y26'); const t2 = await fin.onSourceChange(SID, 's4', 'y26');
  assert.equal(t1.status, 'full'); assert.deepEqual({ ...t1 }, { ...t2 });
  // A voided payment comes off again.
  await P('payments/R-5').update({ voided: true }); assert.equal((await fin.onSourceChange(SID, 's4', 'y26')).paidPaise, 0);

  // Structure change: preview counts, then apply to unpaid bills only. Paid bills never change.
  const sts = await call('owner1', 'structures', { yearId: 'y26' }); assert.equal(sts.structures.length, 2);
  const c1 = sts.structures.find((x) => x.classId === 'class-1');
  const heads = c1.heads.map(sf.headToInput).map((h) => (h.key === 'activity' ? { ...h, amount: 2500 } : h.key === 'tuition' ? { ...h, amount: 26000 } : h));
  heads.push({ name: 'Computer Fee', frequency: 'monthly', amount: 300, dueDay: 10 });
  await assert.rejects(call('acc1', 'structureSave', { yearId: 'y26', classId: 'class-1', heads }), /Only the school owner/);
  const saved = await call('owner1', 'structureSave', { yearId: 'y26', classId: 'class-1', heads, note: 'test' });
  assert.equal(saved.version, 2); assert.equal(saved.impact.students, 2); assert.equal(saved.impact.newBills, 24); assert.ok(saved.impact.lockedPaid >= 2);
  const ap = await call('owner1', 'structureApply', { yearId: 'y26', classId: 'class-1', updateUnpaid: true });
  assert.equal(ap.created, 24);
  const s1Tuition = (await P('finBills/y26_s1_tuition_once').get()).data(); assert.equal(s1Tuition.grossPaise, 2400000, 'paid bill kept its amount');
  const s2Activity = (await P('finBills/y26_s2_activity_once').get()).data(); assert.equal(s2Activity.grossPaise, 250000, 'unpaid bill follows the new structure');
  const log = await call('acc1', 'structureLog', { yearId: 'y26', classId: 'class-1' }); assert.equal(log.versions[0].version, 2); assert.equal(log.versions.length, 2);

  // Copy a year's structures
  const cp = await call('owner1', 'structureCopy', { fromYearId: 'y26', toYearId: 'y25' }); assert.equal(cp.copied, 1); assert.equal(cp.skipped, 1);

  // Adjustment and extra charge (B011), with reasons and limits
  await assert.rejects(call('owner1', 'adjust', { studentId: 's2', billId: 'y26_s2_exam_once', amount: -100 }), /reason/);
  await call('owner1', 'adjust', { studentId: 's2', billId: 'y26_s2_exam_once', amount: -500, reason: 'Exam waived in part' });
  await assert.rejects(call('owner1', 'adjust', { studentId: 's1', billId: 'y26_s1_tuition_once', amount: -5000, reason: 'Try' }), /already paid/);
  await call('owner1', 'adjust', { studentId: 's2', yearId: 'y26', amount: 750, name: 'Lost library book', category: 'library', reason: 'Book not returned' });
  const s2 = await call('acc1', 'student', { studentId: 's2' }); assert.ok(s2.years[0].bills.some((b) => b.name === 'Lost library book')); assert.equal(s2.years[0].adjustments.length, 2);

  // Concession change (the trigger calls onConcession)
  await P('concessions/c2').set({ studentId: 's3', amount: 1000, givenOn: '2026-07-01', kind: 'Merit' });
  assert.equal((await fin.onConcession(SID, { studentId: 's3', givenOn: '2026-07-01' })).concessionPaise, 100000);

  // New placement gets bills (enrollment trigger) and transport changes (rider trigger)
  await P('students/s5').set({ name: 'Kid s5', status: 'active' }); await P('enrollments/y26_s5').set({ studentId: 's5', yearId: 'y26', classId: 'class-2' });
  assert.equal((await fin.onSourceChange(SID, 's5', 'y26', { issue: true })).netPaise, 30500 * 100);
  await P('transportRiders/s5').set({ routeId: 'r1', months: 2 }); assert.equal((await fin.onRider(SID, 's5')).netPaise, (30500 + 1000) * 100);
  await P('transportRiders/s5').delete(); assert.equal((await fin.onRider(SID, 's5')).netPaise, 30500 * 100);

  // Late fee run
  await call('owner1', 'settingsSave', { lateFee: { on: true, graceDays: 7, flat: 100, perDay: 0, cap: 0 } });
  const late = await fin.lateSweep(); assert.ok(late.changed >= 1);
  const again = await fin.lateSweep(); assert.equal(again.changed, 0, 'late fee is added once');
  const s3 = await call('acc1', 'student', { studentId: 's3' }); assert.ok(s3.years[0].bills.some((b) => b.category === 'late'));

  // Parent sees only their child, without staff notes; the online-payment amount comes from the ledger
  const familyOf = async (request) => { const f = (await P('familyAccess/' + request.auth.uid).get()).data(); if (!f || f.studentId !== request.data.studentId) throw new HttpsError('permission-denied', 'no'); return { schoolId: SID, studentId: f.studentId }; };
  const mine = await fin.mine({ auth: { uid: 'parent1' }, data: { schoolId: SID, studentId: 's2' } }, familyOf);
  assert.equal(mine.enabled, true); assert.equal(mine.student.guardianName, ''); assert.equal(mine.years[0].adjustments.length, 0);
  await assert.rejects(fin.mine({ auth: { uid: 'parent1' }, data: { schoolId: SID, studentId: 's1' } }, familyOf));
  const owed = await fin.owedForGateway(SID, 's2'); assert.equal(owed[0].yearId, 'y26'); assert.equal(owed[0].balance, mine.years[0].totals.balancePaise / 100);

  // Rebuild gives the same totals; switch-off returns to the old way (bills kept)
  const before = (await P('finStudents/y26_s2').get()).data().balancePaise; await call('owner1', 'rebuild'); assert.equal((await P('finStudents/y26_s2').get()).data().balancePaise, before);
  await call('owner1', 'disable'); assert.equal(await fin.owedForGateway(SID, 's2'), null); assert.equal((await fin.mine({ auth: { uid: 'parent1' }, data: { schoolId: SID, studentId: 's2' } }, familyOf)).enabled, false);
});
