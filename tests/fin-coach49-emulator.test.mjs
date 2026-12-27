// Batch 49: month view and Other Income against the Firestore emulator (FIRESTORE_EMULATOR_HOST must be set).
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
const fin = sf.makeSchoolFinance({ db, HttpsError, Timestamp, todayIST: () => '2026-12-24', logger: { warn() {}, error() {}, info() {} }, schoolIdPattern: /^[A-Za-z0-9_-]{1,60}$/ });
const SID = 'fin49-' + Date.now().toString(36);
const call = (uid, action, data = {}) => fin.handle({ auth: { uid, token: { email: uid + '@x.in' } }, data: { schoolId: SID, action, ...data } });
const P = (path) => db.doc('schools/' + SID + '/' + path);

run('month view after switch-on, monthly structure; Other Income add, list, reverse, and on Profit & Loss', async () => {
  const w = db.batch();
  w.set(P('members/owner1'), { role: 'owner', active: true }); w.set(P('members/acc1'), { role: 'accountant', active: true });
  w.set(P('academicYears/y26'), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' });
  w.set(P('classes/class-5'), { name: 'Class 5', order: 8 }); w.set(P('classes/lkg'), { name: 'LKG', order: 2 }); w.set(P('sections/class-5-a'), { name: 'A' });
  for (const [id, c, sec] of [['s1', 'class-5', 'class-5-a'], ['s2', 'class-5', 'class-5-a'], ['s3', 'lkg', '']]) { w.set(P('students/' + id), { name: 'Kid ' + id, status: 'active' }); w.set(P('enrollments/y26_' + id), { studentId: id, yearId: 'y26', classId: c, sectionId: sec }); }
  w.set(P('payments/R-1'), { studentId: 's1', yearId: 'y26', amount: 400, date: '2026-12-03', method: 'cash', receiptNo: 'R-1', receivedBy: 'owner1' });
  await w.commit();
  await call('owner1', 'enable');
  await call('owner1', 'structureSave', { yearId: 'y26', classId: 'class-5', heads: [{ key: 'tuition', name: 'Tuition fee', category: 'tuition', frequency: 'monthly', amount: 500, dueDay: 10 }] });
  await call('owner1', 'structureApply', { yearId: 'y26', classId: 'class-5' }).catch(() => {});
  const v = await call('acc1', 'monthView', { month: '2026-12' });
  assert.equal(v.month, '2026-12'); assert.equal(v.months[0], '2026-04');
  const c5 = v.classes.find((c) => c.name === 'Class 5'); assert.ok(c5, JSON.stringify(v.classes.map((c) => c.name)));
  assert.equal(c5.defaultMonthlyPaise, 50000); assert.equal(c5.students, 2); assert.equal(c5.billedPaise, 100000, 'two students, one December bill each');
  assert.ok(c5.earlierPaise > 0, 'April to November are earlier dues'); assert.equal(v.kpi.cashPaise, 40000); assert.equal(v.kpi.receipts, 1);
  assert.deepEqual(v.classes.map((c) => c.name)[0], 'LKG', 'LKG comes before Class 5');
  assert.equal((await call('owner1', 'monthView', { month: '2030-01' })).month, '2027-03', 'a month after the year is clipped');

  await assert.rejects(call('acc1', 'incomeSave', { amount: 100, date: '2026-12-20', title: 'x' }), /Only the school owner/);
  await assert.rejects(call('owner1', 'incomeSave', { amount: 100, date: '2026-12-30', title: 'x' }), /not in the future/);
  await assert.rejects(call('owner1', 'incomeSave', { amount: 100, date: '2026-12-20', title: ' ' }), /what the money was for/);
  const a = await call('owner1', 'incomeSave', { amount: 1500, category: 'Exam form fee', date: '2026-12-20', title: 'Class 10 board forms', from: 'Parents', method: 'upi' });
  await call('owner1', 'incomeSave', { amount: 300, category: 'Nonsense', date: '2026-12-21', title: 'Old books', method: 'online' });
  let l = await call('acc1', 'incomeList', { from: '2026-12-01', to: '2026-12-24' });
  assert.equal(l.items.length, 2); assert.equal(l.totalPaise, 180000); assert.equal(l.canWrite, false);
  assert.equal(l.items.find((x) => x.title === 'Old books').category, 'Other'); assert.equal(l.items.find((x) => x.title === 'Old books').method, 'cash', 'online is only for Razorpay');
  await call('owner1', 'incomeReverse', { id: a.id }); assert.deepEqual(await call('owner1', 'incomeReverse', { id: a.id }), { ok: true, already: true });
  l = await call('owner1', 'incomeList', { from: '2026-12-01', to: '2026-12-24' }); assert.equal(l.totalPaise, 30000); assert.equal(l.items.length, 2, 'a reversed entry stays listed');
  const p = await call('owner1', 'profit', { from: '2026-12-01', to: '2026-12-24' }); assert.equal(p.totals.otherIncomePaise, 30000); assert.equal(p.totals.cashInPaise, 40000 + 30000);
  const au = await db.collection('schools/' + SID + '/finAudit').where('what', 'in', ['other-income-added', 'other-income-reversed']).get(); assert.equal(au.size, 3);
});
