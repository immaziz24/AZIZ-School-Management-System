// Batch 118 (LC-050, live payments): on the Firestore emulator with the real function code and synthetic records only.
// With a live key and the owner's switch off, no Razorpay order is made (no network call is reached); only the owner flips the switch;
// a dispute for a payment AZIZ does not know (another business sharing the Razorpay account) is not recorded.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const host = process.env.FIRESTORE_EMULATOR_HOST; const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-lc118'; process.env.GCLOUD_PROJECT = project;
process.env.RAZORPAY_KEY_ID = 'rzp_live_ONLYFORTESTS1'; process.env.RAZORPAY_KEY_SECRET = 'not-a-real-secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'whtest_only_for_the_emulator';
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) - 30 } }, data: data || {} });
const err = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code + ': ' + e.message; } };
const hook = async (event, id) => { const raw = Buffer.from(JSON.stringify(event)); const sig = crypto.createHmac('sha256', 'whtest_only_for_the_emulator').update(raw).digest('hex'); const out = { code: 0 };
  await fn.razorpayWebhook({ method: 'POST', rawBody: raw, body: event, get: (h) => ({ 'x-razorpay-signature': sig, 'x-razorpay-event-id': id })[h.toLowerCase()] }, { status(c) { out.code = c; return this; }, send() { return this; } }); return out.code; };
let fetched = 0; const realFetch = globalThis.fetch;
before(async () => {
  if (!host) return; fn = require('./index.js'); db = require('firebase-admin/firestore').getFirestore();
  await realFetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  await db.doc('platformAdmins/owner1').set({ email: 'owner1@example.com' }); await db.doc('platformAdmins/staff1').set({ email: 'staff1@example.com', legalRoles: ['support-agent'] });
  await db.doc('schools/abcd-school').set({ name: 'ABCD School' }); await db.doc('schools/abcd-school/members/sowner').set({ role: 'owner', active: true });
  await db.doc('schools/abcd-school/invoices/inv-2026-10').set({ period: '2026-10', amount: 4999, dueOn: '2026-10-05', status: 'overdue', kind: 'subscription' });
  globalThis.fetch = async (url, o) => { if (/api\.razorpay\.com/.test(String(url))) { fetched++; throw new Error('no network in tests'); } return realFetch(url, o); };
});

test('LC-050: a live key with the switch off makes no Razorpay order, and nobody but the owner turns it on', { skip }, async () => {
  const before = fetched;
  assert.match(await err(fn.planPayBegin.run(req('sowner', { schoolId: 'abcd-school', invoiceId: 'inv-2026-10' }))), /Live payments are not switched on yet/);
  assert.equal(fetched, before, 'Razorpay was never called');
  const g = await fn.adminCommerce.run(req('owner1', { action: 'liveGet' })); assert.equal(g.keyMode, 'live'); assert.equal(g.liveApproved, false); assert.equal(g.owner, true);
  assert.match(await err(fn.adminCommerce.run(req('staff1', { action: 'liveSet', on: true, confirm: true }))), /Only the owner/);
  assert.match(await err(fn.adminCommerce.run(req('owner1', { action: 'liveSet', on: true }))), /Tick that you approve/);
  assert.equal((await fn.adminCommerce.run(req('owner1', { action: 'liveSet', on: true, confirm: true }))).liveApproved, true);
  const c = (await db.doc('platformConfig/payments').get()).data(); assert.equal(c.liveApproved, true); assert.equal(c.approvedBy, 'owner1@example.com');
  // switched on: the guard lets the order through to Razorpay (here the fake network refuses it)
  const n = fetched; await err(fn.planPayBegin.run(req('sowner', { schoolId: 'abcd-school', invoiceId: 'inv-2026-10' }))); assert.ok(fetched > n, 'Razorpay is asked once switched on');
  assert.equal((await fn.adminCommerce.run(req('owner1', { action: 'liveSet', on: false }))).liveApproved, false);
  const a = await db.collection('platformAudit').where('action', 'in', ['live-payments-on', 'live-payments-off']).get(); assert.equal(a.size, 2);
});

test('LC-023: a dispute on a payment AZIZ does not know is not recorded; a known one still is', { skip }, async () => {
  const ev = (id, pay) => ({ event: 'payment.dispute.created', created_at: 100, payload: { dispute: { entity: { id, payment_id: pay, amount: 100000, currency: 'INR', status: 'open', respond_by: Math.floor(Date.now() / 1000) + 86400 } } } });
  assert.equal(await hook(ev('disp_OTHERBUSINESS1', 'pay_PLEXTOMEONLY1'), 'evt_LC118000001'), 200);
  assert.equal((await db.doc('platformDisputes/disp_OTHERBUSINESS1').get()).exists, false);
  await db.doc('platformPayOrders/order_LC1180001').set({ orderId: 'order_LC1180001', schoolId: 'abcd-school', invoiceId: 'inv-2026-10', amountInr: 4999, status: 'paid', paymentId: 'pay_AZIZKNOWN0001' });
  assert.equal(await hook(ev('disp_AZIZKNOWN0001', 'pay_AZIZKNOWN0001'), 'evt_LC118000002'), 200);
  assert.equal((await db.doc('platformDisputes/disp_AZIZKNOWN0001').get()).data().merchantScope, 'aziz');
});
