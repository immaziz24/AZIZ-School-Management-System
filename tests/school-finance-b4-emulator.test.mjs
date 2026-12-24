// Financial Intelligence Centre, Batch 4: outstanding directory, promises, recovery, write-offs, discounts and approvals, siblings,
// reminders (scheduled, manual, test, retry, opt-out, de-duplication), payment and failure notices, WhatsApp links. Real server code on the Firestore emulator.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const admin = require('../functions/node_modules/firebase-admin');
const sf = require('../functions/school-finance.js'); const fg = require('../functions/fee-gateway.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const run = process.env.FIRESTORE_EMULATOR_HOST ? test : test.skip;
const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
const db = admin.firestore(app); const { Timestamp } = admin.firestore;
let today = '2026-12-24'; const mails = []; const pushes = []; let mailFails = false;
const notify = { email: async (m) => { mails.push(m); return mailFails ? { ok: false, error: 'down' } : { ok: true }; }, push: async (schoolId, studentId, data) => { pushes.push({ studentId, data }); return { sent: 1 }; } };
const getAuth = () => ({ getUser: async (uid) => ({ email: uid + '@family.in' }) });
const fin = sf.makeSchoolFinance({ db, HttpsError, Timestamp, todayIST: () => today, logger: { warn() {}, error() {}, info() {} }, schoolIdPattern: /^[A-Za-z0-9_-]{1,60}$/, gateway: null, phoneOf: fg.phoneOf, notify, getAuth });
const SID = 'fin4-' + Date.now().toString(36);
const call = (uid, action, data = {}) => fin.handle({ auth: { uid, token: { email: uid + '@x.in' } }, data: { schoolId: SID, action, ...data } });
const P = (path) => db.doc('schools/' + SID + '/' + path); const led = async (s) => (await P('finStudents/y26_' + s).get()).data();

run('Batch 4: outstanding, promises, write-offs, discounts, siblings, reminders, notices', async () => {
  const w = db.batch(); w.set(db.doc('schools/' + SID), { name: 'Four School' });
  w.set(P('members/owner1'), { role: 'owner', active: true }); w.set(P('members/acc1'), { role: 'accountant', active: true }); w.set(P('members/pri1'), { role: 'principal', active: true });
  w.set(P('academicYears/y25'), { label: '2025-26', startDate: '2025-04-01', endDate: '2026-03-31', status: 'closed' }); w.set(P('academicYears/y26'), { label: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31', status: 'active' });
  w.set(P('classes/c1'), { name: 'Class 1', order: 1 }); w.set(P('classes/c2'), { name: 'Class 2', order: 2 });
  for (const [h, n, a, d] of [['tuition', 'Tuition Fee', 10000, '2026-04-10'], ['exam', 'Exam Fee', 2000, '2026-12-01'], ['activity', 'Activity Fee', 1000, '2026-12-31']]) for (const c of ['c1', 'c2']) w.set(P('feeStructures/y26_' + c + '_' + h), { yearId: 'y26', classId: c, head: h, name: n, amount: a, dueOn: d });
  w.set(P('feeStructures/y25_c1_tuition'), { yearId: 'y25', classId: 'c1', head: 'tuition', name: 'Tuition Fee', amount: 8000, dueOn: '2025-04-10' });
  const kids = [['s1', 'c1', '+91 98300 11111', 'g1@x.in'], ['s2', 'c2', '+91 98300 11111', ''], ['s3', 'c1', '+91 98300 33333', ''], ['s4', 'c2', '', '']];
  for (const [id, c, ph, em] of kids) { w.set(P('students/' + id), { name: 'Kid ' + id, admissionNo: id.toUpperCase(), status: 'active', guardianPhone: ph, ...(em ? { guardianEmail: em } : {}) }); w.set(P('enrollments/y26_' + id), { studentId: id, yearId: 'y26', classId: c }); }
  w.set(P('enrollments/y25_s3'), { studentId: 's3', yearId: 'y25', classId: 'c1' }); w.set(P('payments/R-1'), { studentId: 's3', yearId: 'y25', amount: 5000, date: '2025-06-01', method: 'cash', receiptNo: 'R-1', receivedBy: 'x' });
  w.set(P('payments/R-2'), { studentId: 's1', yearId: 'y26', amount: 13000, date: '2026-04-15', method: 'cash', receiptNo: 'R-2', receivedBy: 'x' });
  w.set(P('payments/R-3'), { studentId: 's2', yearId: 'y26', amount: 4000, date: '2026-05-01', method: 'cash', receiptNo: 'R-3', receivedBy: 'x' });
  w.set(P('familyAccess/par1'), { active: true, studentId: 's1', relation: 'parent' }); w.set(P('familyAccess/kid1'), { active: true, studentId: 's1', relation: 'student' });
  await w.commit(); await call('owner1', 'enable');

  // F001-F006 directory, aging, priority, previous-year dues
  const o = await call('acc1', 'outstanding', { yearId: 'y26' });
  const r = (id) => o.rows.find((x) => x.studentId === id);
  assert.ok(!r('s1'), 'a fully paid student is not in the list');
  assert.equal(r('s4').paidPaise, 0); assert.equal(r('s2').paidPaise, 400000); assert.equal(r('s3').priorPaise, 300000);
  assert.equal(r('s4').b4, 1000000); assert.equal(r('s4').b2, 200000); assert.equal(o.totals.unpaid, 2); assert.equal(o.totals.partial, 1);
  assert.equal(o.rows[0].studentId, 's3', 'earlier-year dues weigh most in the priority');
  const onlyUnpaid = await call('acc1', 'outstanding', { yearId: 'y26', kind: 'unpaid' }); assert.ok(onlyUnpaid.rows.every((x) => x.paidPaise === 0));
  const c2 = await call('acc1', 'outstanding', { yearId: 'y26', classId: 'c2', bucket: 'b4' }); assert.deepEqual(c2.rows.map((x) => x.studentId).sort(), ['s2', 's4']);
  const prior = await call('acc1', 'outstanding', { yearId: 'y26', kind: 'prior' }); assert.deepEqual(prior.rows.map((x) => x.studentId), ['s3']);
  // F008 promises and follow-ups; kept when paid
  await assert.rejects(call('acc1', 'promiseSave', { studentId: 's4', amount: 5000, promisedOn: '2026-12-01' }), /today or later/);
  const pr = await call('acc1', 'promiseSave', { studentId: 's4', amount: 5000, promisedOn: '2026-12-28', followUpOn: '2026-12-24', note: 'Father will pay after salary', via: 'phone' });
  const o2 = await call('acc1', 'outstanding', { yearId: 'y26' }); assert.equal(o2.followUps.length, 1); assert.equal(o2.rows.find((x) => x.studentId === 's4').promise.id, pr.id);
  await P('payments/R-4').set({ studentId: 's4', yearId: 'y26', amount: 5000, date: '2026-12-24', method: 'cash', receiptNo: 'R-4', receivedBy: 'x' }); await fin.onSourceChange(SID, 's4', 'y26');
  assert.equal((await call('acc1', 'promises')).rows.find((x) => x.id === pr.id).status, 'kept');
  // F009 recovery
  const rc = await call('pri1', 'recovery', { yearId: 'y26' }); assert.ok(rc.months.find((m) => m.month === '2026-12').recoveredPaise >= 500000); assert.equal(rc.promises.kept, 1);
  // F010 write-offs: requested by the fee office, approved by the owner, limited to the balance, reversible
  await assert.rejects(call('acc1', 'writeoffRequest', { studentId: 's4', billId: 'y26_s4_exam_once', amount: 5000, reason: 'Family left the city' }), /at most what is still owed/);
  const wo = await call('acc1', 'writeoffRequest', { studentId: 's4', billId: 'y26_s4_exam_once', amount: 1500, reason: 'Family left the city' }); assert.equal(wo.status, 'requested');
  await assert.rejects(call('acc1', 'writeoffDecide', { id: wo.id, approve: true }), /Only the school owner/);
  const before = (await led('s4')).balancePaise; await call('owner1', 'writeoffDecide', { id: wo.id, approve: true }); assert.equal((await led('s4')).balancePaise, before - 150000); assert.equal((await led('s4')).writtenOffPaise, 150000);
  await call('owner1', 'writeoffDecide', { id: wo.id, reverse: true, note: 'Paid after all' }); assert.equal((await led('s4')).balancePaise, before);
  // J001-J008 discounts with approval and history
  await assert.rejects(call('acc1', 'discountSave', { studentId: 's2', kind: 'percent', value: 150, type: 'merit', reason: 'Topper' }), /percentage/);
  const dreq = await call('acc1', 'discountSave', { studentId: 's2', kind: 'percent', value: 10, type: 'sibling', categories: ['tuition'], reason: 'Second child' }); assert.equal(dreq.status, 'requested');
  assert.equal((await led('s2')).discountPaise, 0, 'a requested discount does not count');
  await call('owner1', 'discountDecide', { id: dreq.id, approve: true }); assert.equal((await led('s2')).discountPaise, 100000);
  await call('owner1', 'discountSave', { studentId: 's2', kind: 'fixed', value: 500, type: 'assistance', categories: ['tuition'], reason: 'Hardship' }); assert.equal((await led('s2')).discountPaise, 150000);
  await call('owner1', 'discountRulesSave', { rules: { stack: 'best', capPct: 100 } }); assert.equal((await led('s2')).discountPaise, 100000);
  await call('owner1', 'discountRulesSave', { rules: { stack: 'all', capPct: 100 } });
  const ds = await call('acc1', 'discounts', { studentId: 's2' }); assert.equal(ds.rows.length, 2); assert.ok(ds.rows.find((x) => x.id === dreq.id).history.length >= 2);
  await call('owner1', 'discountDecide', { id: dreq.id, end: true, endOn: '2026-04-01' }); assert.equal((await led('s2')).discountPaise, 50000, 'an ended discount no longer applies to bills due after the end date');
  // Early-payment discount (J007) changes nothing for bills paid late
  await call('owner1', 'discountRulesSave', { early: { on: true, pct: 5, daysBefore: 5, categories: ['events'] } });
  const prof = await call('acc1', 'student', { studentId: 's3' }); const act = prof.years[0].bills.find((b) => b.category === 'events' || /Activity/.test(b.name)); assert.ok(act.earlyOffer && act.earlyOffer.savePaise === 5000, JSON.stringify(act));
  // J003 siblings by guardian mobile
  const sib = await call('acc1', 'siblings', { yearId: 'y26' }); assert.equal(sib.groups.length, 1); assert.deepEqual(sib.groups[0].members.map((m) => m.studentId).sort(), ['s1', 's2']); assert.equal(sib.groups[0].members.find((m) => m.studentId === 's2').hasDiscount, true);
  // K: reminders off by default; test goes only to me; settings; scheduled run; de-duplication; opt-out; retry
  assert.deepEqual(await fin.remindersRun(SID), { skipped: true });
  const tst = await call('acc1', 'remind', { studentIds: ['s4'], test: true }); assert.equal(tst.results[0].to, 'acc1@x.in'); assert.equal(mails.length, 1); assert.match(mails[0].subject, /^\[TEST\]/);
  await assert.rejects(call('acc1', 'remindSettingsSave', { reminders: { on: true } }), /Only the school owner/);
  await call('owner1', 'remindSettingsSave', { reminders: { on: true, before: [7, 1], onDue: true, after: [1, 7, 15, 23, 30], paymentNotice: true, failedNotice: true } });
  mails.length = 0; pushes.length = 0;
  const run1 = await fin.remindersRun(SID); assert.ok(run1.sent >= 1, JSON.stringify(run1));
  const run2 = await fin.remindersRun(SID); assert.equal(run2.sent, 0, 'one reminder per student per day');
  const lg = await call('acc1', 'reminderLog'); assert.ok(lg.rows.some((x) => x.kind === 'overdue' && x.status === 'sent')); assert.equal(lg.settings.on, true); assert.equal(lg.lastRun.date, '2026-12-24');
  // Manual reminders: family emails (parent account + guardian email, never the student account), push, opt-out
  mails.length = 0; pushes.length = 0; await call('owner1', 'adjust', { studentId: 's1', yearId: 'y26', amount: 700, name: 'Lost book', reason: 'Library book' });
  const m1 = await call('acc1', 'remind', { studentIds: ['s1'], message: 'Please pay this week.' }); assert.equal(m1.results[0].status, 'sent');
  assert.deepEqual(mails.map((m) => m.to).sort(), ['g1@x.in', 'par1@family.in']); assert.equal(pushes.length, 1); assert.match(mails[0].text, /Please pay this week/);
  const again = await call('acc1', 'remind', { studentIds: ['s1'] }); assert.equal(again.results[0].skipped, 'already sent');
  const familyOf = async () => ({ schoolId: SID, studentId: 's1' });
  await fin.mine({ auth: { uid: 'par1' }, data: { schoolId: SID, studentId: 's1', prefs: { email: false, push: true } } }, familyOf);
  today = '2026-12-25'; mails.length = 0; pushes.length = 0; await call('acc1', 'remind', { studentIds: ['s1'] }); assert.equal(mails.length, 0, 'email opted out'); assert.equal(pushes.length, 1);
  assert.equal((await fin.mine({ auth: { uid: 'par1' }, data: { schoolId: SID, studentId: 's1' } }, familyOf)).prefs.email, false);
  // Retry: a failed send is tried again (at most 3 times)
  mailFails = true; await P('students/s4').update({ guardianEmail: 'g4@x.in' }); const f1 = await call('acc1', 'remind', { studentIds: ['s4'], channels: { push: false } }); assert.equal(f1.results[0].status, 'failed');
  mailFails = false; const rt = await fin.remindersRun(SID, { retry: true }); assert.equal(rt.retried, 1); assert.equal((await P('finReminderLog/2026-12-25_s4_manual').get()).data().status, 'sent');
  // K004 payment notice once per payment, K005 failed notice once per order
  mails.length = 0; pushes.length = 0;
  await P('payments/R-5').set({ studentId: 's4', yearId: 'y26', amount: 100, date: '2026-12-25', method: 'cash', receiptNo: 'R-5', receivedBy: 'x' });
  await fin.onSourceChange(SID, 's4', 'y26', { newPayment: { id: 'R-5', data: (await P('payments/R-5').get()).data() } });
  await fin.onSourceChange(SID, 's4', 'y26', { newPayment: { id: 'R-5', data: (await P('payments/R-5').get()).data() } });
  assert.equal(pushes.filter((p) => p.data.title === 'Payment received').length, 1); assert.match(mails[0].text, /Receipt R2627-\d{6}/);
  const fl = await fin.noticeForFailed(SID, { studentId: 's4', amountPaise: 50000, orderId: 'order_f1' }); assert.equal(fl.status, 'sent'); assert.equal((await fin.noticeForFailed(SID, { studentId: 's4', amountPaise: 50000, orderId: 'order_f1' })).skipped, 'already sent');
  // K007 WhatsApp click-to-send links
  const wa = await call('acc1', 'whatsappLinks', { studentIds: ['s3', 's4'], message: 'Thank you' }); assert.match(wa.links.find((l) => l.studentId === 's3').url, /^https:\/\/wa\.me\/919830033333\?text=/); assert.equal(wa.links.find((l) => l.studentId === 's4').reason, 'No valid mobile number');
});
