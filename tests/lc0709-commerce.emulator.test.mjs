// Legal & Compliance Mark 03 Phases 07 to 09 (LC-021 to LC-033) on the Firestore emulator: real function code and real rules, synthetic records only.
// Disputes from webhook events (late events never undo an outcome), evidence without payment secrets, a Razorpay refund finishing once,
// invoice snapshots, the invoice rules, activation and onboarding records.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc79'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let T;
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 30 } }, data: data || {} });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const cm = (data) => fn.adminCommerce.run(req('founder', data));
// Rules over REST, as the other rules tests do.
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const encode = (v) => { if (v && typeof v === 'object' && !Array.isArray(v)) return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encode(x)])) } }; if (typeof v === 'string') return { stringValue: v }; if (typeof v === 'boolean') return { booleanValue: v }; if (Number.isInteger(v)) return { integerValue: String(v) }; throw new Error('Unsupported'); };
const rest = async (method, who, path, data, mask) => { const r = await fetch(base + '/' + path + (mask ? '?' + mask.map((m) => 'updateMask.fieldPaths=' + m).join('&') : ''), { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokenFor(who) }, ...(data ? { body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, encode(v)])) }) } : {}) }); await r.arrayBuffer(); return r.status; };
const ev = (name, status, createdAt, extra = {}) => ({ event: name, created_at: createdAt, payload: { dispute: { entity: { id: 'disp_TEST000001', payment_id: 'pay_TEST000001', amount: 199900, currency: 'INR', reason_code: 'fraud', phase: 'chargeback', status, respond_by: Math.floor(Date.now() / 1000) + 2 * 86400, ...extra } } } });

before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore(); T = require('firebase-admin/firestore').Timestamp;
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/founder').set({ role: 'founder' }); await db.doc('schools/abcd-school').set({ name: 'ABCD School' });
  await db.doc('platformPayOrders/order_TEST000001').set({ orderId: 'order_TEST000001', schoolId: 'abcd-school', invoiceId: 'INV-1', amountInr: 1999, status: 'paid', paymentId: 'pay_TEST000001', paidAt: T.now() });
  await db.doc('schools/abcd-school/invoices/INV-1').set({ period: '2026-12', amount: 1999, amountPaid: 1999, dueOn: '2026-12-01', status: 'paid', paidOn: '2026-12-02', kind: 'subscription', refundHold: 500 });
  await db.doc('schools/abcd-school/invoices/INV-2').set({ period: '2026-12', amount: 999, dueOn: '2026-12-20', status: 'due', kind: 'subscription' });
  await db.doc('platformRefunds/RF-TEST01').set({ schoolId: 'abcd-school', invoiceId: 'INV-1', type: 'partial', status: 'pending', mode: 'api', amountPaise: 50000, razorpayRefundId: 'rfnd_TEST000001', paymentRef: 'pay_TEST000001', history: [] });
});

test('LC-023: disputes come from webhook events, find their school, and a late event never undoes the outcome; evidence never holds payment secrets', { skip }, async () => {
  const W = fn.__commerceForTests.commerceWebhook;
  assert.equal(await W(ev('payment.dispute.created', 'open', 100)), true);
  let d = (await db.doc('platformDisputes/disp_TEST000001').get()).data(); assert.equal(d.status, 'open'); assert.equal(d.schoolId, 'abcd-school'); assert.equal(d.merchantScope, 'aziz'); assert.equal(d.amountPaise, 199900);
  await W(ev('payment.dispute.won', 'won', 300)); await W(ev('payment.dispute.under_review', 'under_review', 200)); // the late one arrives after the outcome
  d = (await db.doc('platformDisputes/disp_TEST000001').get()).data(); assert.equal(d.status, 'won', 'a late event does not undo the outcome');
  const list = await cm({ action: 'disputes' }); assert.equal(list.items[0].id, 'disp_TEST000001'); assert.equal(list.items[0].deadline, 'done');
  assert.match(await err(cm({ action: 'disputeNote', id: 'disp_TEST000001', text: 'Customer gave OTP 123456 on the phone' })), /OTP, CVV, UPI PIN/);
  assert.match(await err(cm({ action: 'disputeNote', id: 'disp_TEST000001', text: 'Card 4111 1111 1111 1111 used' })), /card or account number/);
  await cm({ action: 'disputeNote', id: 'disp_TEST000001', text: 'Sent invoice INV-1 and login log for pay_TEST000001 to Razorpay.' });
  assert.equal((await cm({ action: 'disputeGet', id: 'disp_TEST000001' })).notes.length, 1);
  assert.equal(await W({ event: 'payment.captured', payload: {} }), false, 'other events go on to the payment code');
});

test('LC-022: Razorpay finishing a pending refund counts it once and releases the hold; a failed one adds nothing', { skip }, async () => {
  const R = fn.__commerceForTests.refundApi;
  assert.deepEqual(await R.providerUpdate({ razorpayRefundId: 'rfnd_TEST000001', status: 'pending' }), { ok: true, unchanged: true });
  await R.providerUpdate({ razorpayRefundId: 'rfnd_TEST000001', status: 'processed' }); await R.providerUpdate({ razorpayRefundId: 'rfnd_TEST000001', status: 'processed' });
  const inv = (await db.doc('schools/abcd-school/invoices/INV-1').get()).data(); assert.equal(inv.refunded, 500); assert.equal(inv.refundHold, 0);
  assert.equal((await db.doc('platformRefunds/RF-TEST01').get()).data().status, 'completed');
  await R.providerUpdate({ razorpayRefundId: 'rfnd_TEST000001', status: 'failed' }); assert.equal((await db.doc('platformRefunds/RF-TEST01').get()).data().status, 'completed', 'a finished refund never changes');
  assert.equal((await R.providerUpdate({ razorpayRefundId: 'rfnd_NOTOURS0001', status: 'processed' })).ok, false);
});

test('LC-033: invoices get an issued and a receipt snapshot once; the rules keep amount, month and type and keep paid invoices', { skip }, async () => {
  const run = (id, data) => fn.invoiceSnapshot.run({ params: { schoolId: 'abcd-school', invoiceId: id }, data: { after: { exists: true, data: () => data } } });
  const i1 = (await db.doc('schools/abcd-school/invoices/INV-1').get()).data(); await run('INV-1', i1); await run('INV-1', { ...i1, amount: 1 });
  const iss = (await db.doc('invoiceSnapshots/abcd-school__INV-1__issued').get()).data(); assert.equal(iss.amount, 1999, 'a snapshot is never rewritten'); assert.match(iss.hash, /^[0-9a-f]{64}$/);
  assert.ok((await db.doc('invoiceSnapshots/abcd-school__INV-1__receipt').get()).exists);
  await run('INV-2', (await db.doc('schools/abcd-school/invoices/INV-2').get()).data()); assert.ok(!(await db.doc('invoiceSnapshots/abcd-school__INV-2__receipt').get()).exists);
  let c = await cm({ action: 'invoiceCheck', schoolId: 'abcd-school' }); assert.equal(c.changed, 0);
  await db.doc('schools/abcd-school/invoices/INV-2').update({ amount: 1500 }); c = await cm({ action: 'invoiceCheck', schoolId: 'abcd-school' }); assert.equal(c.changed, 1, 'a server-side rewrite is caught');
  await db.doc('schools/abcd-school/invoices/INV-2').update({ amount: 999 });
  // Older invoices get their copies once, marked as copied later.
  await db.doc('schools/abcd-school/invoices/OLD-1').set({ period: '2026-06', amount: 4999, amountPaid: 4999, dueOn: '2026-06-01', status: 'paid', paidOn: '2026-06-02' });
  await db.doc('invoiceSnapshots/abcd-school__OLD-1__issued').delete().catch(() => {}); await db.doc('invoiceSnapshots/abcd-school__OLD-1__receipt').delete().catch(() => {});
  const b1 = await cm({ action: 'invoiceBackfill', schoolId: 'abcd-school' }); const b2 = await cm({ action: 'invoiceBackfill', schoolId: 'abcd-school' });
  assert.ok(b1.made >= 2); assert.equal(b2.made, 0, 'run twice, copies once'); assert.equal((await db.doc('invoiceSnapshots/abcd-school__OLD-1__issued').get()).data().backfilled, true);
  // Rules: a platform admin in the browser may record a payment but not rewrite the amount, and may not delete a paid invoice.
  assert.equal(await rest('PATCH', 'founder', 'schools/abcd-school/invoices/INV-2', { period: '2026-12', amount: 999, dueOn: '2026-12-20', status: 'due', kind: 'subscription', amountPaid: 500 }), 200);
  assert.equal(await rest('PATCH', 'founder', 'schools/abcd-school/invoices/INV-2', { period: '2026-12', amount: 1500, dueOn: '2026-12-20', status: 'due', kind: 'subscription', amountPaid: 500 }), 403);
  assert.equal(await rest('DELETE', 'founder', 'schools/abcd-school/invoices/INV-1'), 403); assert.equal(await rest('DELETE', 'founder', 'schools/abcd-school/invoices/INV-2'), 403, 'something was received');
  await db.doc('schools/abcd-school/invoices/INV-3').set({ period: '2026-12', amount: 10, dueOn: '2026-12-20', status: 'due' }); assert.equal(await rest('DELETE', 'founder', 'schools/abcd-school/invoices/INV-3'), 200);
});

test('LC-031/032: activation states and onboarding milestones are kept apart; a done step needs its date', { skip }, async () => {
  await db.doc('platformActivations/abcd-school__INV-1').set({ schoolId: 'abcd-school', invoiceId: 'INV-1', state: 'failed', attempts: 1, updatedAtMs: Date.now(), history: [] });
  await cm({ action: 'activationManual', schoolId: 'abcd-school', invoiceId: 'INV-1' });
  assert.equal((await db.doc('platformActivations/abcd-school__INV-1').get()).data().state, 'manual');
  const r = await cm({ action: 'activationRetry', schoolId: 'abcd-school', invoiceId: 'INV-2' }); assert.equal(r.ok, false, 'an unpaid invoice is not started');
  assert.match(await err(cm({ action: 'onboardingSet', schoolId: 'abcd-school', milestones: { workspace: { status: 'done' } } })), /Give the date/);
  await cm({ action: 'onboardingSet', schoolId: 'abcd-school', paidOn: '2026-12-02', milestones: { workspace: { status: 'done', startedOn: '2026-12-03', doneOn: '2026-12-04' }, domain: { status: 'not-needed' }, training: { status: 'in-progress', startedOn: '2026-12-05' } } });
  const g = await cm({ action: 'onboardingGet', schoolId: 'abcd-school' }); assert.equal(g.milestones.workspace.status, 'done'); assert.equal(g.milestones.migration.status, 'not-started'); assert.equal(g.activation[0].state, 'manual');
  assert.match(g.approved, /2 working days/);
  const a = await db.collection('platformAudit').where('action', 'in', ['activation-manual', 'onboarding-milestones', 'dispute-note']).get(); assert.equal(a.size, 3);
});
