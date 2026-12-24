// Gap-fix batch 6: automatic card renewal (feature 071). Pure rules only, no Razorpay and no Firestore.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const ap = require('../functions/autopay.js');

const active = { status: 'active', autoBilling: true, monthlyPrice: 1500, renewsOn: '2027-01-10' };

test('plan body: monthly, quarterly and yearly amounts in paise', () => {
  const m = ap.planBody(active, 'Demo School');
  assert.equal(m.ok, true); assert.equal(m.amountInr, 1500); assert.equal(m.body.item.amount, 150000);
  assert.equal(m.body.period, 'monthly'); assert.equal(m.body.interval, 1); assert.equal(m.body.item.currency, 'INR');
  const q = ap.planBody({ ...active, cycleMonths: 3 }, 'Demo School');
  assert.equal(q.amountInr, 4500); assert.equal(q.body.period, 'monthly'); assert.equal(q.body.interval, 3);
  const y = ap.planBody({ ...active, cycleMonths: 12 }, 'Demo School');
  assert.equal(y.amountInr, 18000); assert.equal(y.body.period, 'yearly'); assert.equal(y.body.interval, 1);
  assert.equal(ap.planBody({ ...active, cycleMonths: 7 }, 'x').amountInr, 1500, 'an odd cycle falls back to monthly');
  assert.equal(ap.totalCount(1), 120); assert.equal(ap.totalCount(3), 40); assert.equal(ap.totalCount(12), 10);
});

test('plan body: refuses a school that is not ready', () => {
  assert.equal(ap.planBody(null, 'x').ok, false);
  assert.equal(ap.planBody({ ...active, status: 'trial' }, 'x').ok, false);
  assert.equal(ap.planBody({ ...active, status: 'suspended' }, 'x').ok, false);
  assert.match(ap.planBody({ ...active, autoBilling: false }, 'x').error, /Ask AZIZ support/);
  assert.equal(ap.planBody({ ...active, monthlyPrice: 0 }, 'x').ok, false);
  assert.equal(ap.planBody({ ...active, monthlyPrice: 'abc' }, 'x').ok, false);
  assert.equal(ap.planBody({ ...active, monthlyPrice: 99999999 }, 'x').ok, false);
});

test('first charge date: the renewal day if ahead, otherwise now', () => {
  const now = Math.floor(Date.parse('2026-12-08T05:00:00Z') / 1000);
  assert.equal(ap.startAt('2027-01-10', now), Math.floor(Date.parse('2027-01-10T00:00:00+05:30') / 1000));
  assert.equal(ap.startAt('2026-12-01', now), null, 'a past date means charge now');
  assert.equal(ap.startAt('2026-12-08', now), null, 'today means charge now');
  assert.equal(ap.startAt('', now), null); assert.equal(ap.startAt('bad', now), null); assert.equal(ap.startAt(undefined, now), null);
});

test('webhook signature: only the exact signed bytes pass', () => {
  const secret = 'whsec-test'; const body = Buffer.from('{"event":"x"}');
  const good = crypto.createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(ap.verifySignature(body, good, secret), true);
  assert.equal(ap.verifySignature(body.toString('utf8'), good, secret), true, 'text body works too');
  assert.equal(ap.verifySignature(Buffer.from('{"event":"y"}'), good, secret), false, 'changed body');
  assert.equal(ap.verifySignature(body, good, 'other'), false, 'wrong secret');
  assert.equal(ap.verifySignature(body, '', secret), false); assert.equal(ap.verifySignature(body, undefined, secret), false);
  assert.equal(ap.verifySignature(body, 'zz', secret), false); assert.equal(ap.verifySignature(body, good.slice(0, 60), secret), false);
  assert.equal(ap.verifySignature(body, good, ''), false, 'an empty secret never passes');
  assert.equal(ap.verifySignature(body, good, undefined), false);
});

const subEntity = { id: 'sub_ABC123', notes: { schoolId: 'abcd-school' } };
const payEntity = (extra = {}) => ({ id: 'pay_XYZ12345', amount: 150000, status: 'captured', created_at: 1800000000, ...extra });
const ev = (name, payment, sub = subEntity) => ({ event: name, payload: { subscription: { entity: sub }, ...(payment ? { payment: { entity: payment } } : {}) } });

test('events: a charge, failures, activation and ending', () => {
  const c = ap.eventAction(ev('subscription.charged', payEntity()));
  assert.deepEqual({ ...c }, { schoolId: 'abcd-school', subscriptionId: 'sub_ABC123', type: 'charged', paymentId: 'pay_XYZ12345', amountInr: 1500, createdAt: 1800000000 });
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity({ amount: 9950 }))).amountInr, 99.5);
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity({ status: 'failed' }))).type, 'ignore');
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity({ amount: 0 }))).type, 'ignore');
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity({ id: 'bad id' }))).type, 'ignore');
  assert.equal(ap.eventAction(ev('subscription.charged', null)).type, 'ignore', 'no payment inside');
  const f = ap.eventAction(ev('payment.failed', payEntity({ status: 'failed', error_description: 'Card declined' })));
  assert.equal(f.type, 'failed'); assert.equal(f.reason, 'Card declined');
  assert.equal(ap.eventAction(ev('subscription.pending')).type, 'failed');
  assert.equal(ap.eventAction(ev('subscription.halted')).type, 'halted');
  assert.equal(ap.eventAction(ev('subscription.activated')).type, 'activated');
  assert.equal(ap.eventAction(ev('subscription.cancelled')).type, 'ended');
  assert.equal(ap.eventAction(ev('subscription.completed')).type, 'ended');
  assert.equal(ap.eventAction(ev('order.paid')).type, 'ignore');
});

test('events: a missing or odd school id is ignored', () => {
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity(), { id: 'sub_A1', notes: {} })).type, 'ignore');
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity(), { id: 'sub_A1', notes: { schoolId: '../x' } })).type, 'ignore');
  assert.equal(ap.eventAction(ev('subscription.charged', payEntity(), { notes: { schoolId: 'abcd-school' } })).type, 'ignore', 'no subscription id');
  assert.equal(ap.eventAction(null).type, 'ignore'); assert.equal(ap.eventAction({}).type, 'ignore'); assert.equal(ap.eventAction({ event: 5 }).type, 'ignore');
});

test('invoice choice: the oldest automatic invoice that is still owing', () => {
  const list = [
    { id: 'INV-AUTO-2027-02', status: 'due', amount: 1500, dueOn: '2027-02-10' },
    { id: 'INV-AUTO-2027-01', status: 'overdue', amount: 1500, amountPaid: 200, dueOn: '2027-01-10' },
    { id: 'INV-AUTO-2026-12', status: 'paid', amount: 1500, dueOn: '2026-12-10' },
    { id: 'INV-MANUAL-1', status: 'due', amount: 99, dueOn: '2026-01-01' },
  ];
  const pick = ap.chooseInvoice(list);
  assert.equal(pick.id, 'INV-AUTO-2027-01'); assert.equal(pick.amountPaid, 200);
  assert.equal(ap.chooseInvoice([{ id: 'INV-AUTO-2026-12', status: 'paid', amount: 1, dueOn: '2026-12-10' }]), null);
  assert.equal(ap.chooseInvoice([]), null); assert.equal(ap.chooseInvoice(null), null);
});

test('settling: full, short and extra payments', () => {
  const inv = { id: 'INV-AUTO-2027-01', amount: 1500, amountPaid: 0 };
  const full = ap.settle(inv, 1500, '2027-01-10');
  assert.equal(full.full, true); assert.deepEqual({ ...full.fields }, { status: 'paid', paidOn: '2027-01-10', amountPaid: 1500 }); assert.equal(full.excess, 0);
  const part = ap.settle({ ...inv, amountPaid: 200 }, 1300, '2027-01-10');
  assert.equal(part.full, true); assert.equal(part.fields.amountPaid, 1500);
  const short = ap.settle(inv, 500, '2027-01-10');
  assert.equal(short.full, false); assert.deepEqual({ ...short.fields }, { amountPaid: 500 });
  const extra = ap.settle(inv, 1600, '2027-01-10');
  assert.equal(extra.full, true); assert.equal(extra.excess, 100); assert.equal(extra.fields.amountPaid, 1600);
});

test('payment entry id is safe for the rules and repeats for the same payment', () => {
  const id = ap.paymentEntryId('pay_XYZ12345');
  assert.equal(id, 'PAY-pay-XYZ12345'); assert.match(id, /^PAY-[A-Za-z0-9-]{4,40}$/);
  assert.equal(ap.paymentEntryId('pay_XYZ12345'), id);
  assert.notEqual(ap.paymentEntryId('pay_OTHER9999'), id);
});

test('status line for the Plan page', () => {
  assert.equal(ap.statusLine(null).tone, 'off'); assert.equal(ap.statusLine({ status: 'cancelled' }).tone, 'off');
  const on = ap.statusLine({ status: 'active', amountInr: 1500, cycleMonths: 1, lastChargeOn: '2027-01-10' });
  assert.equal(on.tone, 'ok'); assert.match(on.text, /Rs 1500/); assert.match(on.text, /every month/); assert.match(on.text, /2027-01-10/);
  assert.match(ap.statusLine({ status: 'active', amountInr: 18000, cycleMonths: 12 }).text, /every year/);
  const bad = ap.statusLine({ status: 'failed', lastFailureReason: 'Card declined' });
  assert.equal(bad.tone, 'bad'); assert.match(bad.text, /Card declined/); assert.equal(ap.statusLine({ status: 'halted' }).tone, 'bad');
  assert.equal(ap.statusLine({ status: 'created' }).tone, 'wait');
});

test('the server wiring is in place and never logs secrets', () => {
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  for (const name of ['autoRenewStart', 'autoRenewCancel', 'razorpayWebhook']) assert.match(src, new RegExp('exports\\.' + name + ' = '), name);
  assert.match(src, /defineSecret\('RAZORPAY_KEY_ID'\)/); assert.match(src, /defineSecret\('RAZORPAY_KEY_SECRET'\)/); assert.match(src, /defineSecret\('RAZORPAY_WEBHOOK_SECRET'\)/);
  const start = src.indexOf('// ---- Batch 6: automatic card renewal');
  const block = src.slice(start);
  assert.ok(start > 0);
  assert.match(block, /verifySignature\(req\.rawBody/, 'the webhook checks the signature first');
  assert.ok(block.indexOf('verifySignature') < block.indexOf('applyAutopayEvent(ap.eventAction'), 'signature before any write');
  assert.equal(/logger\.[a-z]+\([^)]*(KEY_SECRET|WEBHOOK_SECRET)\.value/.test(block), false, 'no secret goes to the log');
  assert.match(block, /requireOwner\(request\)/, 'only the owner starts or stops it');
  assert.match(block, /secrets: \[RZP_WEBHOOK_SECRET\]/);
});

test('the Plan page has the buttons and the domain steps send the school id', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of ['autopay-status', 'autopay-start', 'autopay-cancel']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.equal((html.match(/platform\.mjs\?v=batch-114-nosignup/g) || []).length, 2);
  const js = readFileSync(new URL('../public/platform.mjs', import.meta.url), 'utf8');
  assert.ok(js.includes("'getDomainInstructions')({ schoolId: SCHOOL_ID, domain })"), 'domain steps send the school id');
  assert.ok(js.includes("'autoRenewStart'") && js.includes("'autoRenewCancel'"));
  assert.ok(js.includes('https://checkout.razorpay.com/v1/checkout.js'));
});
