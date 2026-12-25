// AZIZ Account Centre, Mark 03 (ACC068-ACC101): subscription, billing and payments, notification preferences.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ab = require('../functions/account-billing.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const ts = (ms) => ({ toMillis: () => ms });

test('ACC069-ACC071: real status and time left from stored dates only', () => {
  const now = Date.parse('2026-12-25T06:00:00Z');
  assert.equal(ab.statusOf({ status: 'trial', trialEnds: ts(now + 3 * 86400000) }, now), 'trial');
  assert.equal(ab.statusOf({ status: 'trial', trialEnds: ts(now - 1000) }, now), 'trial-ended');
  assert.equal(ab.statusOf({ status: 'past_due' }, now), 'past_due');
  const p = ab.periodOf({ status: 'active', renewsOn: '2027-01-10', cycleMonths: 1 }, now); assert.equal(p.endsOn, '2027-01-10'); assert.equal(p.startedOn, '2026-12-10'); assert.equal(p.daysLeft, 16); assert.equal(p.what, 'renewal');
  const c = ab.periodOf({ status: 'active', renewsOn: '2027-01-10', cancelOn: '2027-01-10' }, now); assert.equal(c.what, 'access-ends');
  assert.equal(ab.periodOf({ status: 'trial', trialEnds: ts(now + 2.5 * 86400000) }, now).daysLeft, 3);
});
test('ACC073-ACC075: capacity rows handle unlimited and over the limit', () => {
  assert.deepEqual(ab.capacityRow('Students', 40, 0), { what: 'Students', used: 40, limit: 0, unlimited: true, pct: null, unit: '' });
  const r = ab.capacityRow('Staff', 12, 10); assert.equal(r.pct, 120); assert.equal(r.over, true);
});
test('ACC083: setup fees read from the first bill, waived ones marked', () => {
  const s = ab.setupLines([{ id: 'A', note: 'Starter: first month Rs 999 + setup fee Rs 4999', status: 'paid', dueOn: '2026-12-01' }, { id: 'B', note: 'Starter: first month, complimentary - plan Rs 999 and setup fee Rs 2000 waived, nothing to pay', status: 'paid' }, { id: 'C', note: 'Made automatically', status: 'due' }]);
  assert.deepEqual(s.map((x) => [x.invoiceId, x.amount, x.waived]), [['A', 4999, false], ['B', 2000, true]]);
});
test('ACC086-ACC087: billing details and GSTIN are checked, never invented', () => {
  assert.equal(ab.gstinOk('19AAACH7409R1ZZ'), false, 'wrong check character');
  assert.equal(ab.gstinOk('27AAPFU0939F1ZV'), true, 'a valid GSTIN');
  assert.equal(ab.cleanBillTo({ legalName: 'Green School', gstin: '27AAPFU0939F1ZV', state: 'West Bengal' }).ok, false, 'GSTIN state must match');
  assert.equal(ab.cleanBillTo({ legalName: 'Green School', gstin: '27AAPFU0939F1ZV', state: 'Maharashtra', pin: '400001' }).ok, true);
  assert.equal(ab.cleanBillTo({ legalName: 'Green School', pin: '012345' }).ok, false);
  assert.equal(ab.cleanBillTo({ legalName: 'Green <b>School</b>' }).value.legalName, 'Green b School /b');
});
test('ACC099-ACC101: security alerts stay on, announcements are opt-in, quiet hours silence the phone only', () => {
  const d = ab.cleanNotify(null); assert.equal(d.cats.announcements.push, false); assert.equal(d.cats.security.email, true); assert.equal(d.cats.fees.push, true);
  const p = ab.cleanNotify({ cats: { security: { push: false, email: false }, fees: { push: false } }, quiet: { on: true, from: '21:00', to: '07:00' } });
  assert.equal(p.cats.security.email, true, 'security email cannot be switched off'); assert.equal(p.cats.fees.push, false);
  const night = Date.parse('2026-12-25T17:00:00Z'); // 22:30 in India
  const day = Date.parse('2026-12-25T06:00:00Z'); // 11:30 in India
  assert.equal(ab.pushAllowed({ quiet: { on: true, from: '21:00', to: '07:00' } }, 'academic', night), false);
  assert.equal(ab.pushAllowed({ quiet: { on: true, from: '21:00', to: '07:00' } }, 'academic', day), true);
  assert.equal(ab.pushAllowed({ cats: { security: { push: true } }, quiet: { on: true, from: '21:00', to: '07:00' } }, 'security', night), true, 'security ignores quiet hours');
  assert.equal(ab.pushAllowed(p, 'fees', day), false); assert.equal(ab.anyPush({ cats: Object.fromEntries(Object.keys(ab.CATS).map((k) => [k, { push: false }])) }), false);
});
test('wiring: one call, existing billing reused, push categories, frozen invoice details, no double orders, no Mark labels', () => {
  const idx = rd('functions/index.js');
  assert.match(idx, /exports\.accountBilling = onCall/); assert.match(idx, /scheduleDowngrade: \(d, actor, day\) => sub06api\.scheduleDowngrade/); assert.match(idx, /require\('\.\/cancellations'\)\.plan/); assert.match(idx, /require\('\.\/refunds'\)\.check/);
  assert.match(idx, /cat: 'academic' \}, sendAudience, 'N-'/); assert.match(idx, /cat: 'fees' \}, sendAudience, 'F-'/); assert.match(idx, /accountBillingApi\.allowPush\(record\.id, cat\)/);
  assert.match(idx, /billTo: \{ \.\.\.billTo, frozenOn: today\(\) \}/); assert.match(idx, /function pdfReceiptItems/);
  assert.match(rd('functions/plan-pay.js'), /alreadyPaid: true/); assert.match(rd('functions/plan-pay.js'), /reused: true/); assert.match(rd('public/platform.mjs'), /r\.alreadyPaid/);
  const page = rd('public/account.mjs'); assert.doesNotMatch(page, /'Mark 0' \+/, 'no Mark labels on the page'); assert.doesNotMatch(page, /built in Mark/);
  for (const a of ["action: 'subscription'", "action: 'billing'", "action: 'receipt'", "action: 'refundRequest'", "action: 'renewalStop'", "action: 'downgradePreview'", "action: 'notifyPrefsSave'", "'planPayBegin'", "'planInvoicePdf'"]) assert.ok(page.includes(a), a);
  const menu = rd('public/account-menu.mjs'); assert.doesNotMatch(menu, /AZIZ One app/); assert.match(menu, /action: 'pushForget'/);
  assert.match(rd('public/sign-in.mjs'), /localStorage\.setItem\('aziz\.pushToken', token\)/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: plan, capacity, downgrade check, renewal stop and undo, bills, receipts, refunds, billing details, notifications', async () => {
  const admin = require('../functions/node_modules/firebase-admin');
  const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' });
  const db = admin.firestore(app); const { Timestamp } = admin.firestore;
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const now = Date.parse('2026-12-25T06:00:00Z');
  const ws = { own: [{ key: 'school:green', kind: 'school', id: 'green', name: 'Green School', role: 'owner' }], acct: [{ key: 'school:green', kind: 'school', id: 'green', name: 'Green School', role: 'accountant' }],
    par: [{ key: 'school:green', kind: 'family', id: 'green', name: 'Green School', relation: 'parent' }] };
  const plans = [{ id: 'light', name: 'Light', cycles: [{ cycle: 'monthly', months: 1, price: 499 }], setupFee: 0, studentLimit: 100, staffLimit: 10, storageMb: 1024 },
    { id: 'starter', name: 'Starter', cycles: [{ cycle: 'monthly', months: 1, price: 999 }], setupFee: 4999, studentLimit: 300, staffLimit: 30, storageMb: 5120 }];
  const scheduled = []; const audits = [];
  const api = ab.makeAccountBilling({ db, Timestamp, HttpsError, nowMs: () => now, newId: (p) => p + '-' + Math.random().toString(36).slice(2, 10).toUpperCase(),
    accessAudit: (tx, uid, email, action, schoolId) => audits.push([action, schoolId]), workspacesOf: async (uid) => ws[uid] || [],
    activationOptions: async () => ({ plans }), featuresForPlan: (p) => (p === 'starter' ? [1, 2, 3] : p === 'light' ? [1] : []), featureNames: async () => ({ registry: { 1: 'Website', 2: 'Exams', 3: 'Payroll' }, catalogue: {} }),
    renewalQuote: async () => ({ amount: 999, months: 1, gst: null }),
    scheduleDowngrade: async (d) => { scheduled.push(d); await db.doc('schools/' + d.schoolId + '/billing/pendingDowngrade').set({ plan: d.plan, status: 'scheduled', effectiveOn: '2027-01-10' }); return { ok: true, effectiveOn: '2027-01-10' }; },
    cancelDowngrade: async (id) => { await db.doc('schools/' + id + '/billing/pendingDowngrade').set({ status: 'cancelled' }); },
    cancelPlan: (d, b, t) => require('../functions/cancellations.js').plan(d, b, t), refundCheck: (d, inv, s) => require('../functions/refunds.js').check(d, inv, s),
    refundSettings: async () => ({ ...require('../functions/refunds.js').DEFAULTS }),
    requireRecentSignIn: (r) => { if (!r.auth.token.recent) throw new HttpsError('failed-precondition', 'RECENT_LOGIN_REQUIRED'); },
    receiptPdf: async (id, inv, p) => ({ ok: true, fileName: 'receipt-' + p.id + '.pdf', base64: Buffer.from('R ' + p.amount).toString('base64') }) });
  const call = (uid, data, recent) => api.handle({ auth: { uid, token: recent ? { recent: true, email: uid + '@x.in' } : { email: uid + '@x.in' } }, data });
  const S = (p) => db.doc('schools/green/' + p);
  await db.doc('schools/green').set({ name: 'Green School', address: 'Old Road, Malda', contactEmail: 'office@green.in' });
  await S('billing/main').set({ plan: 'starter', status: 'active', cycleMonths: 1, renewsOn: '2027-01-10', autoBilling: true, studentLimit: 300, staffLimit: 30, storageMb: 5120, monthlyPrice: 999 });
  await S('usage/main').set({ students: 120, staff: 12, storageMb: 40 });
  await db.doc('platformStorage/green').set({ bytes: 50 * 1048576, backupBytes: 2 * 1048576, measuredMs: now - 3600000 });
  await S('invoices/INV-START-1').set({ period: '2026-12', amount: 5998, amountPaid: 5998, status: 'paid', paidOn: '2026-12-10', dueOn: '2026-12-10', kind: 'subscription', note: 'Starter: first month Rs 999 + setup fee Rs 4999' });
  await S('invoices/INV-START-1/payments/PAY-pay-1').set({ kind: 'payment', amount: 5998, method: 'gateway', status: 'verified', reference: 'pay_1', at: Timestamp.fromMillis(now - 15 * 86400000) });
  await S('invoices/INV-X-2').set({ period: '2026-11', amount: 500, status: 'overdue', dueOn: '2026-11-20', kind: 'storage', note: 'Extra storage' });
  await S('invoices/INV-X-2/payments/PAY-fake').set({ kind: 'payment', amount: 500, method: 'gateway', status: 'pending', reference: 'pay_2' });
  await S('platformInbox/M-RENEW-0001').set({ kind: 'renewal', title: 'Renewal soon', body: 'Your plan renews on 10 Jan.', at: Timestamp.fromMillis(now - 1000) });
  await S('platformInbox/M-NEWS-0001').set({ kind: 'announcement', title: 'New feature', body: 'Look.', at: Timestamp.fromMillis(now - 2000) });

  // ACC068-ACC075: only the owner; real plan, status, period, capacity
  await assert.rejects(call('acct', { action: 'billing', key: 'school:green' }), /Only the owner/);
  assert.deepEqual((await call('par', { action: 'subscription' })).places, [], 'a parent never sees school billing');
  const sub = (await call('own', { action: 'subscription' })).current;
  assert.equal(sub.planName, 'Starter'); assert.equal(sub.status, 'active'); assert.equal(sub.period.daysLeft, 16); assert.equal(sub.renewal.how, 'invoice');
  assert.deepEqual(sub.capacity.map((c) => [c.what, c.used, c.limit]), [['Students', 120, 300], ['Staff', 12, 30], ['Storage', 52, 5120]]);
  assert.ok(sub.capacity[2].measuredOn && /Counted/.test(sub.capacity[2].method)); assert.equal(sub.features.count, 3); assert.equal(sub.canDowngrade, true);
  // ACC078: preview first; a school over the smaller plan's limit is refused, nothing changes
  await assert.rejects(call('own', { action: 'downgradePreview', key: 'school:green', planId: 'light' }), /not available/);
  await db.doc('plans/light').set({ active: true, studentLimit: 100, staffLimit: 10, storageMb: 1024, monthlyPrice: 499 });
  const pv2 = await call('own', { action: 'downgradePreview', key: 'school:green', planId: 'light' }); assert.equal(pv2.blocked, true); assert.deepEqual(pv2.lost, ['Exams', 'Payroll']);
  await assert.rejects(call('own', { action: 'downgrade', key: 'school:green', planId: 'light', confirmed: true }), /RECENT_LOGIN/);
  await assert.rejects(call('own', { action: 'downgrade', key: 'school:green', planId: 'light', confirmed: true }, true), /uses more than/); assert.equal(scheduled.length, 0);
  await S('usage/main').set({ students: 80, staff: 8, storageMb: 40 });
  await assert.rejects(call('own', { action: 'downgrade', key: 'school:green', planId: 'light' }, true), /Tick the box/);
  assert.equal((await call('own', { action: 'downgrade', key: 'school:green', planId: 'light', confirmed: true }, true)).effectiveOn, '2027-01-10'); assert.equal(scheduled.length, 1);
  assert.equal((await call('own', { action: 'subscription' })).current.pendingDowngrade.planName, 'Light');
  await call('own', { action: 'downgradeUndo', key: 'school:green' }); assert.equal((await call('own', { action: 'subscription' })).current.pendingDowngrade, null);
  // ACC079: stop renewal at period end with confirmation; undo
  const st = await call('own', { action: 'renewalStop', key: 'school:green', confirmed: true, reason: 'Too expensive' }, true); assert.equal(st.effectiveOn, '2027-01-10');
  const b1 = (await S('billing/main').get()).data(); assert.equal(b1.cancelOn, '2027-01-10'); assert.equal(b1.autoBilling, false); assert.equal(b1.status, 'active', 'still works until the date');
  assert.equal((await db.doc('platformCancellations/' + b1.cancelId).get()).data().source, 'owner');
  await assert.rejects(call('own', { action: 'renewalStop', key: 'school:green', confirmed: true }, true), /already scheduled/);
  await call('own', { action: 'renewalResume', key: 'school:green' }); const b2 = (await S('billing/main').get()).data(); assert.equal(b2.cancelOn, ''); assert.equal(b2.autoBilling, true);
  // ACC080-ACC085: bills, verified receipts only, setup history, what is due, the next estimate
  const bl = await call('own', { action: 'billing', key: 'school:green' });
  assert.deepEqual(bl.invoices.map((i) => [i.id, i.receipts.length]), [['INV-START-1', 1], ['INV-X-2', 0]], 'a pending payment is not a receipt');
  assert.deepEqual(bl.due, [{ invoiceId: 'INV-X-2', amount: 500, dueOn: '2026-11-20', overdue: true }]); assert.equal(bl.next.estimate, true); assert.equal(bl.setup[0].amount, 4999);
  assert.equal(bl.mandate.supported, false);
  assert.equal((await call('own', { action: 'receipt', key: 'school:green', invoiceId: 'INV-START-1', paymentId: 'PAY-pay-1' })).fileName, 'receipt-PAY-pay-1.pdf');
  await assert.rejects(call('own', { action: 'receipt', key: 'school:green', invoiceId: 'INV-X-2', paymentId: 'PAY-fake' }), /no verified payment/);
  // ACC086: saving details keeps old invoices as they were issued
  await assert.rejects(call('own', { action: 'profileSave', key: 'school:green', profile: { legalName: 'Green School Trust', gstin: '27AAPFU0939F1ZX' } }, true), /not valid/);
  assert.equal((await call('own', { action: 'profileSave', key: 'school:green', profile: { legalName: 'Green School Trust', state: 'Maharashtra', gstin: '27AAPFU0939F1ZV', pin: '400001' } }, true)).kept, 2);
  assert.equal((await S('invoices/INV-START-1').get()).data().billTo.legalName, 'Green School', 'the issued invoice keeps the old name');
  assert.equal((await S('billing/profile').get()).data().gstin, '27AAPFU0939F1ZV');
  // ACC090-ACC091: refund request into the existing list; the same press twice is one request; a second open request is refused
  await assert.rejects(call('own', { action: 'refundRequest', key: 'school:green', invoiceId: 'INV-START-1', reason: 'short', confirmed: true }, true), /at least 10/);
  const rf = await call('own', { action: 'refundRequest', key: 'school:green', invoiceId: 'INV-START-1', type: 'partial', amount: 999, reason: 'We closed early this month.', confirmed: true, requestKey: 'k1' }, true);
  assert.equal(rf.status, 'requested'); assert.equal(rf.amount, 999);
  assert.equal((await call('own', { action: 'refundRequest', key: 'school:green', invoiceId: 'INV-START-1', type: 'partial', amount: 999, reason: 'We closed early this month.', confirmed: true, requestKey: 'k1' }, true)).again, true);
  await assert.rejects(call('own', { action: 'refundRequest', key: 'school:green', invoiceId: 'INV-START-1', type: 'full', reason: 'Another try at a refund.', confirmed: true, requestKey: 'k2' }, true), /already waiting/);
  assert.equal((await S('invoices/INV-START-1').get()).data().refundHold, 999);
  assert.equal((await call('own', { action: 'billing', key: 'school:green' })).refunds[0].status, 'requested');
  // ACC092-ACC101: inbox, read state, opt-in announcements, phone address removed when every phone box is off
  const n1 = await call('own', { action: 'notifications' }); assert.deepEqual(n1.items.map((i) => i.id), ['M-RENEW-0001', 'M-NEWS-0001']); assert.equal(n1.unread, 2);
  await call('own', { action: 'notifyRead', key: 'school:green', id: 'M-RENEW-0001' }); assert.ok((await S('platformInbox/M-RENEW-0001').get()).data().readAt);
  await db.doc('schools/green/pushTokens/par').set({ token: 'tok-abcdefghijklmnopqrstuvwxyz', studentId: 's1' });
  const off = Object.fromEntries(Object.keys(ab.CATS).map((k) => [k, { push: false, email: false }]));
  const sv = await call('par', { action: 'notifyPrefsSave', prefs: { cats: off }, baseRev: 0 }); assert.equal(sv.ok, true); assert.equal(sv.removedPhones, 1);
  assert.equal((await db.doc('schools/green/pushTokens/par').get()).exists, false);
  assert.equal((await call('par', { action: 'notifyPrefsSave', prefs: { cats: off }, baseRev: 0 })).conflict, true, 'an old copy cannot overwrite');
  assert.equal(await api.allowPush('par', 'fees'), false); assert.equal(await api.allowPush('nobody', 'fees'), true); assert.equal(await api.allowPush('nobody', 'announcements'), false);
  // ACC094: signing out removes only that phone's address
  await db.doc('schools/green/pushTokens/par').set({ token: 'tok-phone-one-abcdefghijkl', studentId: 's1' });
  assert.equal((await call('par', { action: 'pushForget', token: 'tok-other-phone-abcdefghijkl' })).removed, 0);
  assert.equal((await call('par', { action: 'pushForget', token: 'tok-phone-one-abcdefghijkl' })).removed, 1);
  assert.ok(audits.some((a) => a[0] === 'refund-requested-by-owner') && audits.some((a) => a[0] === 'school-renewal-stopped-by-owner'));
});
