// Super Admin: pricing revenue report. All server text is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message : 'Something went wrong. Check the internet and that the server functions are deployed.');
const rs = (v) => 'Rs ' + Number(v || 0).toLocaleString('en-IN');

// phase07b
export async function viewPricingRevenue({ h, show, toast }) {
  const from = h('input', { type: 'date', 'aria-label': 'From' }); const to = h('input', { type: 'date', 'aria-label': 'To' });
  const out = h('div', {});
  const period = () => ({ from: from.value, to: to.value });
  const table = (head, rows) => h('div', { class: 'tablewrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', {}, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x) => h('td', {}, String(x))))))));
  const card = (title, ...body) => h('div', { class: 'card' }, h('h3', {}, title), ...body);
  const movementCard = (m) => (!m ? '' : card('Customer movement in this period', table(['Item', 'Count'], [['Trials that became paying', m.trialConversions], ['Upgrades', m.upgrades], ['Downgrades', m.downgrades], ['Churned (cancellation date recorded)', m.churned + ' (' + m.churnRatePct + '%)'], ['Paying schools now', m.activePaying], ['Trials running', m.trialsRunning], ['Cancelled, no date recorded', m.cancelledWithoutDate]]), m.changes.length ? table(['Date', 'School', 'From', 'To', 'Type'], m.changes.map((x) => [x.on, x.school, x.from, x.to, x.kind])) : h('p', { class: 'muted' }, 'No plan changes in this period.'), h('ul', {}, m.notes.map((x) => h('li', { class: 'muted' }, x)))));
  const refundBox = h('div', {});
  const checkRefunds = async () => {
    refundBox.replaceChildren(h('div', { class: 'muted' }, 'Asking Razorpay about each card payment. This can take a minute...'));
    try {
      const r = await call('adminRefundReconcile');
      refundBox.replaceChildren(h('p', {}, r.checked + ' card payment(s) checked, ' + r.matching + ' match Razorpay.' + (r.limited ? ' Only the first 100 were checked.' : '')), r.issues.length ? table(['School', 'Invoice', 'Problem', 'Detail'], r.issues.map((x) => [x.school, x.invoice, x.problem, x.detail])) : h('p', {}, 'No differences found.'), h('p', { class: 'muted' }, r.note));
    } catch (e) { refundBox.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  };
  const load = async () => {
    out.replaceChildren(h('div', { class: 'muted' }, 'Reading invoices...'));
    try {
      const r = await call('adminPricingRevenue', period());
      from.value = r.from; to.value = r.to;
      const c = r.collected; const s = r.scenarios;
      out.replaceChildren(
        r.truncated ? h('div', { class: 'card' }, 'Only the first 500 schools are counted.') : '',
        card('Money collected, ' + r.from + ' to ' + r.to + ' (' + r.invoices + ' invoices)', table(['Item', 'Amount'], [['Subscriptions', rs(c.subscription)], ['Setup', rs(c.setup)], ['Add-ons', rs(c.addon)], ['Gross', rs(c.gross)], ['Refunds', rs(c.refunds)], ['Net', rs(c.net)], ['GST collected (already inside the amounts above)', c.tax ? rs(c.tax) : 'Not charged'] /* phase08-gst */, ['Credit notes (coupons included)', rs(r.discounts.creditNotes)], ['Coupons', rs(r.discounts.coupons)], ['Setup fees noted on setup projects', rs(c.setupFeesRecorded)], ['Part payments with no paid date (all time)', rs(c.undatedPartPayments)]])),
        card('Projected from active schools (not money received)', table(['Item', 'Amount'], [['Monthly recurring revenue', rs(r.projected.mrr)], ['of which add-ons', rs(r.projected.addonMrr)], ['Annual run rate', rs(r.projected.arr)], ['Longer-cycle savings given, per month', rs(r.projected.cycleSavingsPerMonth)]])),
        card('Paying schools by plan and cycle', r.plans.length ? table(['Plan', 'Monthly', 'Quarterly', 'Half-yearly', 'Yearly', 'Total'], r.plans.map((p) => [p.plan, p[1], p[3], p[6], p[12], p.total])) : h('div', { class: 'muted' }, 'No paying schools yet.'), h('p', { class: 'muted' }, 'All schools by status: ' + (Object.entries(r.status).map(([k, v]) => k + ' ' + v).join(', ') || 'none'))),
        movementCard(r.movement),
        card('Unpaid and renewals', h('p', {}, 'Outstanding ' + rs(r.outstanding) + ', of which overdue ' + rs(r.overdue) + '.'), table(['Renewing', 'Schools', 'Amount'], r.pipeline.map((p) => [p.label, p.count, rs(p.amount)]))),
        card('Proposal example: 100 schools (not your data)', table(['Scenario', 'Subscription a year', 'Setup', 'First year'], [['Paying monthly', rs(s.monthly.annual), rs(s.monthly.setup), rs(s.monthly.firstYear)], ['Paying yearly in advance', rs(s.prepaid.annual), rs(s.prepaid.setup), rs(s.prepaid.firstYear)]])),
        card('How these are worked out', h('ul', {}, r.assumptions.map((a) => h('li', {}, a)))));
    } catch (e) { out.replaceChildren(h('div', { class: 'muted' }, failText(e))); }
  };
  const download = async () => {
    try {
      const r = await call('adminPricingRevenueExport', period());
      const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + r.csv], { type: 'text/csv' })), download: r.name });
      a.click(); URL.revokeObjectURL(a.href);
    } catch (e) { toast(failText(e)); }
  };
  show(h('h2', {}, 'Pricing revenue'), h('div', { class: 'card' }, h('label', {}, 'From ', from), ' ', h('label', {}, 'To ', to), ' ', h('button', { class: 'btn gold', type: 'button', onclick: load }, 'Show'), ' ', h('button', { class: 'btn', type: 'button', onclick: download }, 'Download CSV')), out, h('div', { class: 'card' }, h('h3', {}, 'Check card payments and refunds against Razorpay'), h('p', { class: 'muted' }, 'Read only. It lists differences; it never refunds or changes anything.'), h('button', { class: 'btn', type: 'button', onclick: checkRefunds }, 'Check now'), refundBox));
  await load();
}
