// Gate 07: billing periods, coupon caps, duplicate webhook, partial/refunded payment, reconciliation and report totals, against fixtures.
// Runs the real code: pricingrev.js, autopay.js, revenue-movement.js and the real prorate/couponPlan sliced out of functions/index.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const rev = req('../functions/pricingrev.js'); const ap = req('../functions/autopay.js'); const { movement } = req('../functions/revenue-movement.js');
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const lines = src.split('\n'); const take = (re) => { const i = lines.findIndex((l) => re.test(l)); assert.ok(i >= 0, 'missing ' + re); let j = i; if (!/;\s*$/.test(lines[i]) || /\{\s*$/.test(lines[i])) { while (!/^}/.test(lines[j])) j += 1; } return lines.slice(i, j + 1).join('\n'); };
const pieces = [/^const billN =/, /^const BILL_DAY/, /^const billDayNo/, /^const billDate =/, /^function prorate\(/, /^function couponPlan\(/].map(take).join('\n');
const { prorate, couponPlan } = new Function(pieces + '\nreturn { prorate, couponPlan };')();
const live = src.includes('phase07-') || true;
const TODAY = '2026-12-11';
const inv = (o) => ({ id: 'INV-1', status: 'paid', amount: 1000, amountPaid: 1000, paidOn: '2026-12-05', dueOn: '2026-12-05', ...o });
const school = (id, plan, price, months, invoices = [], extra = {}) => ({ id, name: id, billing: { plan, status: 'active', monthlyPrice: price, cycleMonths: months, renewsOn: '2027-01-15' }, price: null, invoices, addons: [], ...extra });

test('all four billing periods: MRR is normalised per month, ARR = 12 x MRR, setup and tax are not in it', () => {
  const schools = [school('m', 'starter', 2000, 1), school('q', 'starter', 2000, 3, [], { price: { planId: 'starter', cycleMonths: 3, monthlyPrice: 2000, amount: 5400 } }),
    school('h', 'elite', 4000, 6, [], { price: { planId: 'elite', cycleMonths: 6, monthlyPrice: 4000, amount: 21600 } }), school('y', 'growth', 8000, 12, [], { price: { planId: 'growth', cycleMonths: 12, monthlyPrice: 8000, amount: 86400 } })];
  schools[0].setupFee = { amount: 9999, on: '2026-12-02' };
  const r = rev.report({ schools, from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.equal(r.projected.mrr, 2000 + 1800 + 3600 + 7200); assert.equal(r.projected.arr, r.projected.mrr * 12);
  assert.deepEqual(r.plans.map((p) => [p.plan, p[1], p[3], p[6], p[12], p.total]), [['starter', 1, 1, 0, 0, 2], ['elite', 0, 0, 1, 0, 1], ['growth', 0, 0, 0, 1, 1]]);
  assert.equal(r.collected.setup, 0, 'a recorded setup fee is shown apart and never inside MRR'); assert.equal(r.collected.setupFeesRecorded, 9999);
});
test('cash collected is kept apart from the recurring run rate; refunds come off collections', () => {
  const s = school('a', 'starter', 2000, 1, [inv({ id: 'INV-A', amount: 2000, amountPaid: 2000, refunded: 500 }), inv({ id: 'INV-S', kind: 'setup', amount: 9000, amountPaid: 9000 })]);
  const r = rev.report({ schools: [s], from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.deepEqual([r.collected.subscription, r.collected.setup, r.collected.gross, r.collected.refunds, r.collected.net], [2000, 9000, 11000, 500, 10500]);
  assert.equal(r.projected.mrr, 2000, 'MRR does not include the setup cash');
});
test('partial and refunded payments reconcile: outstanding = billed - received, overdue only past the due date, date filter respected', () => {
  const s = school('a', 'starter', 2000, 1, [inv({ id: 'P1', status: 'due', amount: 2000, amountPaid: 800, paidOn: '', dueOn: '2026-12-01' }), inv({ id: 'P2', status: 'due', amount: 1500, amountPaid: 0, paidOn: '', dueOn: '2026-12-30' }), inv({ id: 'OLD', amount: 700, amountPaid: 700, paidOn: '2026-10-05' })]);
  const r = rev.report({ schools: [s], from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.equal(r.outstanding, 1200 + 1500); assert.equal(r.overdue, 1200); assert.equal(r.collected.gross, 0, 'part payments with no paid date and the October payment are not December collections');
  assert.equal(r.collected.undatedPartPayments, 800);
  const all = rev.report({ schools: [s], from: '2026-10-01', to: '2026-12-31', today: TODAY }); assert.equal(all.collected.gross, 700);
  const csv = rev.toCsv(all); assert.match(csv, /OLD/); assert.equal(/P1|P2/.test(csv), false, 'unpaid invoices are not collections');
});
test('report totals equal the sum of the CSV rows', () => {
  const s = [school('a', 'starter', 2000, 1, [inv({ id: 'A1', amount: 2000, amountPaid: 2000, refunded: 250 }), inv({ id: 'A2', paidOn: '2026-12-09', amount: 300, amountPaid: 300 })]), school('b', 'elite', 4000, 1, [inv({ id: 'B1', amount: 4000, amountPaid: 4000 })])];
  const r = rev.report({ schools: s, from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.equal(r.rows.reduce((t, x) => t + x.net, 0), r.collected.net); assert.equal(r.rows.reduce((t, x) => t + x.received, 0), r.collected.gross);
});
test('CSV cells that start with a formula character are neutralised', () => {
  const r = rev.report({ schools: [{ ...school('evil', 'starter', 2000, 1, [inv({ id: 'E1' })]), name: '=HYPERLINK("x")' }], from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.match(rev.toCsv(r), /'=HYPERLINK/);
});
test('proration: the PDF example (3,000 difference, 15 of 30 days left) is 1,500; one rounding per line', () => {
  const q = prorate({ oldMonthly: 2000, newMonthly: 5000, changeOn: '2026-12-17' }); // 15 of 31 days
  assert.equal(q.daysInMonth, 31); assert.equal(q.daysLeft, 15); assert.equal(q.credit, Math.round(2000 * 15 / 31)); assert.equal(q.charge, Math.round(5000 * 15 / 31)); assert.equal(q.net, q.charge - q.credit);
  const june = prorate({ oldMonthly: 2000, newMonthly: 5000, changeOn: '2026-06-16' }); assert.equal(june.daysInMonth, 30); assert.equal(june.net, 1500, 'real 30-day month, 15 days left, 3,000 difference');
  assert.equal(prorate({ oldMonthly: 1, newMonthly: 2, changeOn: 'bad' }).ok, false);
});
test('coupon caps: expired, inactive, used up, nothing owing and never more than the invoice owes', () => {
  const c = (o = {}) => ({ code: 'WELCOME10', kind: 'percent', value: 10, active: true, expiresOn: '2027-01-01', maxUses: 2, uses: 0, ...o });
  const i = { amount: 1000, owing: 1000 };
  assert.deepEqual(couponPlan(c(), i, TODAY), { ok: true, amount: 100 });
  assert.equal(couponPlan(c({ uses: 2 }), i, TODAY).ok, false, 'cap reached'); assert.equal(couponPlan(c({ uses: 1 }), i, TODAY).ok, true);
  assert.equal(couponPlan(c({ expiresOn: '2026-12-01' }), i, TODAY).ok, false); assert.equal(couponPlan(c({ active: false }), i, TODAY).ok, false);
  assert.equal(couponPlan(c(), { amount: 1000, owing: 0 }, TODAY).ok, false);
  assert.equal(couponPlan(c({ kind: 'flat', value: 5000 }), { amount: 1000, owing: 400 }, TODAY).amount, 400, 'capped at what is owed');
  assert.equal(couponPlan(c({ maxUses: 0, uses: 999 }), i, TODAY).ok, true, 'maxUses 0 means no cap');
});
const secret = 'whsec_test'; const sign = (body) => crypto.createHmac('sha256', secret).update(body).digest('hex');
const event = (o = {}) => ({ event: 'subscription.charged', payload: { subscription: { entity: { id: 'sub_ABC123', notes: { schoolId: 'dummy-school' } } }, payment: { entity: { id: 'pay_AAAA1111', amount: 249900, currency: 'INR', status: 'captured', created_at: 1, ...o } } } });
test('webhook: only a correctly signed body is accepted', () => {
  const body = JSON.stringify(event());
  assert.equal(ap.verifySignature(body, sign(body), secret), true); assert.equal(ap.verifySignature(body + ' ', sign(body), secret), false);
  assert.equal(ap.verifySignature(body, '', secret), false); assert.equal(ap.verifySignature(body, sign(body), ''), false); assert.equal(ap.verifySignature(body, 'zz', secret), false);
});
test('webhook: amount comes from the provider in paise, a failed or non-INR payment is ignored, bad ids are ignored', () => {
  assert.equal(ap.eventAction(event()).amountInr, 2499);
  assert.equal(ap.eventAction(event({ status: 'failed' })).type, 'ignore'); assert.equal(ap.eventAction(event({ currency: 'USD' })).type, 'ignore', 'a dollar payment is never counted as rupees');
  assert.equal(ap.eventAction(event({ amount: 0 })).type, 'ignore'); assert.equal(ap.eventAction(event({ id: '../x' })).type, 'ignore');
});
test('webhook: the same payment id always gives the same entry id, so a retry cannot count twice; the code also checks it inside the transaction', () => {
  assert.equal(ap.paymentEntryId('pay_AAAA1111'), ap.paymentEntryId('pay_AAAA1111')); assert.notEqual(ap.paymentEntryId('pay_AAAA1111'), ap.paymentEntryId('pay_BBBB2222'));
  assert.match(src, /if \(entry\.exists \|\| \(\(auto\.exists/); assert.match(src, /state\.lastPaymentId === a\.paymentId/);
});
test('payment settlement: full, part and over-payment', () => {
  assert.deepEqual(ap.settle({ id: 'I', amount: 1000, amountPaid: 0 }, 1000, TODAY).fields, { status: 'paid', paidOn: TODAY, amountPaid: 1000 });
  const part = ap.settle({ id: 'I', amount: 1000, amountPaid: 0 }, 400, TODAY); assert.deepEqual([part.full, part.fields], [false, { amountPaid: 400 }]);
  const rest = ap.settle({ id: 'I', amount: 1000, amountPaid: 400 }, 600, TODAY); assert.equal(rest.full, true);
  assert.equal(ap.settle({ id: 'I', amount: 1000, amountPaid: 0 }, 1200, TODAY).excess, 200);
});
test('a browser success alone never activates anything: the plan only changes through the signed webhook or a paid invoice', () => {
  const m = src.match(/exports\.razorpayWebhook[\s\S]{0,400}/)[0]; assert.match(m, /verifySignature/);
  assert.equal(/onRequest[^]{0,200}razorpay_payment_id/.test(src), false);
});
test('movement: trial conversions, upgrades, downgrades and churn from fixtures', () => {
  const at = (d) => Date.parse(d + 'T06:00:00Z'); const a = (school, before, after, d) => ({ action: 'change-plan', schoolId: school, detail: JSON.stringify({ before, after }), atMs: at(d) });
  const schools = [school('s1', 'starter', 2000, 1), school('s2', 'growth', 8000, 1), school('s3', 'light', 900, 1), { id: 's4', name: 's4', billing: { plan: 'starter', status: 'cancelled', cancelledOn: '2026-12-03', monthlyPrice: 2000 } }, { id: 's5', name: 's5', billing: { plan: 'starter', status: 'cancelled', monthlyPrice: 2000 } }, { id: 's6', name: 's6', billing: { plan: 'trial', status: 'trial' } }];
  const m = movement({ schools, from: '2026-12-01', to: '2026-12-31', audits: [a('s1', 'trial', 'starter', '2026-12-02'), a('s2', 'elite', 'growth', '2026-12-05'), a('s3', 'starter', 'light', '2026-12-06'), a('s2', 'growth', 'growth', '2026-12-07'), a('s1', 'light', 'starter', '2026-11-20'), a('s9', 'light', 'elite', '2026-12-08')] });
  assert.deepEqual([m.trialConversions, m.upgrades, m.downgrades, m.churned, m.cancelledWithoutDate, m.currentlyCancelled, m.activePaying, m.trialsRunning], [1, 1, 1, 1, 1, 2, 3, 1]);
  assert.equal(m.churnRatePct, 25); assert.equal(m.changes.length, 3, 'a change outside the dates, to the same plan, or for an unknown school is not counted');
});
test('the patch script wired currency and movement into the live files', () => {
  const a = readFileSync(new URL('../functions/autopay.js', import.meta.url), 'utf8'); const p = readFileSync(new URL('../functions/pricingrev.js', import.meta.url), 'utf8');
  assert.match(a, /phase07-currency/); assert.match(p, /phase07-movement/); assert.match(p, /movement\(\{ schools: loaded\.schools/);
});
