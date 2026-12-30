// Super Admin › Money › Payments and delivery checks (Legal & Compliance Mark 03, LC-021 to LC-033).
// Checks and records only: this screen never takes, refunds or moves money and never changes a Razorpay mandate. Server text is shown as plain text.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminCommerce')(data || {})).data;
const failText = (e) => (e && e.message && !/^(internal|nan)$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Check the internet and that the server functions are deployed.');
const when = (ms) => (ms ? new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
const rs = (paise) => 'Rs ' + (Math.round(Number(paise) || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const STYLE = '.cm-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}.cm-card{border:1px solid var(--line);border-radius:12px;padding:.8rem 1rem;margin:.6rem 0}'
  + '.cm-wrap{overflow-x:auto}.cm-wrap table{width:100%;border-collapse:collapse}.cm-wrap th,.cm-wrap td{text-align:left;padding:7px 9px;border-bottom:1px solid var(--line);vertical-align:top}'
  + '.cm-ok{color:var(--green,#1b6b3a)}.cm-bad{color:var(--red,#b3261e)}.cm-warn{color:var(--gold,#8a5a00)}.cm-mono{font-family:ui-monospace,monospace;font-size:.82rem}.cm-row textarea{width:100%;min-height:80px;font:inherit}';
const TABS = [['live', 'Live payments'], ['merchant', 'Merchant separation'], ['disputes', 'Disputes'], ['refunds', 'Refunds at Razorpay'], ['webhooks', 'Webhook events'], ['reconcile', 'Reconciliation'],
  ['recurring', 'Automatic renewals'], ['activations', 'Activations'], ['onboarding', 'Onboarding'], ['invoices', 'Invoice records']];
const table = (h, head, rows) => h('div', { class: 'cm-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
  h('tbody', {}, rows.length ? rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))) : [h('tr', {}, h('td', { colspan: String(head.length), class: 'muted' }, 'Nothing to show.'))])));
const DEAD = { overdue: ['cm-bad', 'Past the deadline'], 'due-soon': ['cm-warn', 'Due within 3 days'], 'on-track': ['cm-ok', 'On track'], 'no-deadline': ['muted', 'No deadline given'], done: ['muted', 'Finished'] };
const ACT = { pending: ['cm-warn', 'Waiting'], active: ['cm-ok', 'Active'], failed: ['cm-bad', 'Failed'], manual: ['muted', 'Done by hand'] };
const pill = (h, map, k) => h('span', { class: (map[k] || ['muted', k])[0] }, (map[k] || ['muted', k])[1]);

export async function viewCommerce({ h, show, toast, parts = [] }) {
  const tab = TABS.some(([k]) => k === parts[1]) ? parts[1] : 'live'; const box = h('div', {});
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Payments and delivery checks'),
    h('p', { class: 'muted' }, 'Checks on AZIZ\'s own payments and on what is delivered after payment. This screen never takes, refunds or moves money and never changes an automatic-renewal mandate. Institution fee money is never AZIZ\'s.'),
    h('div', { class: 'cm-row' }, ...TABS.map(([k, l]) => h('a', { class: 'btn' + (k === tab ? ' gold' : ''), href: '#/commerce/' + k, 'aria-current': k === tab ? 'page' : null }, l))), box));
  box.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
  try { await ({ live, merchant, disputes, refunds, webhooks, reconcile, recurring, activations, onboarding, invoices })[tab]({ h, box, toast }); }
  catch (e) { box.replaceChildren(h('div', { class: 'cm-bad' }, failText(e))); }
}

// LC-050: the owner's own switch for live payments. With a live key and the switch off, AZIZ makes no new payment order or autopay mandate.
async function live({ h, box }) {
  const r = await call({ action: 'liveGet' }); const msg = h('div', { role: 'status' });
  const POL = { terms: 'Terms', privacy: 'Privacy', refund: 'Refund', delivery: 'Delivery', dps: 'Data agreement' };
  const row = (ok, text, detail) => h('li', {}, h('span', { class: ok ? 'cm-ok' : 'cm-warn' }, ok ? 'Ready: ' : 'Check: '), text, detail ? h('div', { class: 'muted' }, detail) : '');
  const list = h('ul', {},
    row(r.keyMode === 'live', 'AZIZ\'s own Razorpay key is ' + (r.keyMode === 'live' ? 'a live key.' : r.keyMode === 'test' ? 'a test key.' : 'not set.'),
      r.keyMode === 'live' ? '' : 'Set the live Key ID and Key Secret in Firebase yourself (the steps are in docs/legal-compliance/RELEASE.md). Until then everything stays in test mode.'),
    row(!!r.lastWebhookAtMs, r.lastWebhookAtMs ? 'Razorpay\'s webhook last reached AZIZ on ' + when(r.lastWebhookAtMs) + '.' : 'No webhook call from Razorpay has been logged yet.',
      'Add the AZIZ webhook in Razorpay\'s Live Mode too, with the same secret as Test Mode.'),
    row(!r.sharedKeyInstitutions.length, r.sharedKeyInstitutions.length ? r.sharedKeyInstitutions.length + ' institution(s) use AZIZ\'s key: ' + r.sharedKeyInstitutions.join(', ') : 'No institution uses AZIZ\'s key.',
      r.sharedKeyInstitutions.length ? 'Each institution must connect its own Razorpay account, so fee money never reaches AZIZ.' : ''),
    row(r.publishedPolicies.length >= 4, 'Policies published here: ' + (r.publishedPolicies.map((x) => POL[x] || x).join(', ') || 'none yet') + '.', 'The fixed policy pages on the website stay until a version is published.'));
  const state = h('p', {}, h('b', {}, 'Now: '), r.liveApproved ? h('span', { class: 'cm-ok' }, 'Live payments ON (approved by ' + r.approvedBy + ' on ' + when(r.approvedAtMs) + ')')
    : h('span', { class: 'cm-warn' }, 'Live payments OFF' + (r.switchedOffAtMs ? ' (switched off by ' + r.switchedOffBy + ' on ' + when(r.switchedOffAtMs) + ')' : '')));
  const tick = h('input', { type: 'checkbox', id: 'cm-live-ok' });
  const go = (on) => async () => { msg.className = 'muted'; msg.textContent = 'Saving...';
    try { await call({ action: 'liveSet', on, confirm: tick.checked }); msg.className = 'cm-ok'; msg.textContent = on ? 'Live payments are on.' : 'Live payments are off.'; setTimeout(() => live({ h, box }), 700); }
    catch (e) { msg.className = 'cm-bad'; msg.textContent = failText(e); } };
  box.replaceChildren(h('p', { class: 'muted' }, 'With a live key and this switch off, AZIZ makes no new payment order or automatic-renewal mandate, so no real money can be taken by mistake. Refunds and payments already made are never blocked. Only the owner can change this.'),
    state, h('div', { class: 'cm-card' }, h('h3', {}, 'Before you switch on'), list),
    r.owner ? h('div', { class: 'cm-card' },
      r.liveApproved ? '' : h('label', { class: 'cm-row', for: 'cm-live-ok' }, tick, 'I, the owner, approve taking real payments for AZIZ plans through Razorpay.'),
      h('div', { class: 'cm-row' }, r.liveApproved ? h('button', { class: 'btn', type: 'button', onclick: go(false) }, 'Switch live payments off') : h('button', { class: 'btn gold', type: 'button', onclick: go(true) }, 'Switch live payments on')), msg)
      : h('p', { class: 'muted' }, 'Only the owner can switch live payments on or off.'));
}

async function merchant({ h, box }) {
  const r = await call({ action: 'merchantCheck' }); const obj = (o) => Object.entries(o || {}).map(([k, v]) => k + ': ' + v).join(' · ') || 'none';
  box.replaceChildren(h('div', { class: 'cm-card' }, h('h3', {}, r.ok ? 'No pooling found' + ((r.notes || []).length ? ' (' + r.notes.length + ' note for testing)' : '') : r.issues.length + ' thing(s) to look at'),
    h('p', {}, 'AZIZ\'s own account is in ' + (r.azizMode === 'live' ? 'live' : r.azizMode === 'test' ? 'test' : 'no') + ' mode. AZIZ plan orders: ' + obj(r.azizOrders) + '. Institution fee orders: ' + obj(r.feeOrders) + '. Institution accounts connected: ' + r.gateways + '.'),
    h('p', { class: 'muted' }, 'AZIZ plan payments go to AZIZ\'s Razorpay account. Each institution\'s student fees go to that institution\'s own account. Orders made before 30 Dec 2026 show "not recorded" for the mode.')),
  table(h, ['What', 'Where', 'Detail'], [...r.issues.map((x) => [h('span', { class: 'cm-bad' }, x.kind), h('span', { class: 'cm-mono' }, x.where), x.detail]),
    ...(r.notes || []).map((x) => [h('span', { class: 'cm-warn' }, 'note: ' + x.kind), h('span', { class: 'cm-mono' }, x.where), x.detail])]));
}

async function disputes({ h, box }) {
  const r = await call({ action: 'disputes' }); const detail = h('div', {});
  const open = async (id) => { detail.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try { const d = await call({ action: 'disputeGet', id }); const text = h('textarea', { 'aria-label': 'Note or evidence reference', maxlength: '1000' }); const msg = h('div', { role: 'status' });
      detail.replaceChildren(h('div', { class: 'cm-card' }, h('h3', {}, 'Dispute ' + id), h('p', {}, 'Payment ' + d.paymentId + ' · ' + rs(d.amountPaise) + ' · ' + (d.phase || 'phase not given') + ' · reason ' + (d.reasonCode || '-') + ' · respond by ' + when(d.respondByMs) + ' · '), pill(h, DEAD, d.deadline),
        table(h, ['When', 'By', 'Note'], (d.notes || []).map((n) => [when(n.atMs), n.by, n.text])),
        h('p', { class: 'muted' }, 'Notes and evidence references are seen only by platform administrators, after a recent sign-in. Never write an OTP, CVV, UPI PIN or card number here; AZIZ never asks anyone for them.'),
        h('div', { class: 'cm-row' }, text), h('div', { class: 'cm-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { msg.className = 'muted'; msg.textContent = 'Saving...';
          try { await call({ action: 'disputeNote', id, text: text.value }); msg.className = 'cm-ok'; msg.textContent = 'Saved.'; setTimeout(() => open(id), 600); } catch (e) { msg.className = 'cm-bad'; msg.textContent = failText(e); } } }, 'Add note')), msg)); }
    catch (e) { detail.replaceChildren(h('div', { class: 'cm-bad' }, failText(e))); } };
  box.replaceChildren(h('p', { class: 'muted' }, 'Chargebacks and disputes arrive from Razorpay\'s webhook. The nearest deadline is first. Answer the bank through the Razorpay dashboard; keep the evidence references here.'),
    table(h, ['Dispute', 'Status', 'Deadline', 'Amount', 'Payment', 'School', ''], r.items.map((x) => [h('span', { class: 'cm-mono' }, x.id), x.status, h('span', {}, pill(h, DEAD, x.deadline), x.respondByMs ? ' ' + when(x.respondByMs) : ''), 'Rs ' + x.amount, h('span', { class: 'cm-mono' }, x.paymentId), x.schoolId || '-',
      h('button', { class: 'btn', type: 'button', onclick: () => open(x.id) }, 'Open')])), detail);
}

async function refunds({ h, box }) {
  const msg = h('div', { role: 'status' });
  box.replaceChildren(h('div', { class: 'cm-card' }, h('h3', {}, 'Refunds waiting at Razorpay'),
    h('p', {}, 'A card-service refund is "pending" until Razorpay says it is processed. Before sending one, AZIZ checks Razorpay\'s own figures (captured amount minus what was already refunded) and reuses a refund Razorpay already made for the same request, so a retry never refunds twice.'),
    h('p', { class: 'muted' }, 'Razorpay\'s webhook updates these by itself. This button asks Razorpay now. Refunds themselves are made in Money › Refunds and cancellations.'),
    h('div', { class: 'cm-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { msg.className = 'muted'; msg.textContent = 'Asking Razorpay...';
      try { const r = await call({ action: 'refundSync' }); msg.className = 'cm-ok'; msg.textContent = 'Checked ' + r.checked + ' pending refund(s); ' + r.changed + ' updated.'; } catch (e) { msg.className = 'cm-bad'; msg.textContent = failText(e); } } }, 'Check pending refunds now')), msg));
}

async function webhooks({ h, box }) {
  const r = await call({ action: 'webhooks' }); const ST = { done: ['cm-ok', 'Done'], processing: ['cm-warn', 'Processing'], failed: ['cm-bad', 'Failed (Razorpay retries)'] };
  box.replaceChildren(h('p', { class: 'muted' }, 'Every Razorpay call is checked against the webhook secret on the raw body first. Each event is kept once under Razorpay\'s event id, with no email, phone, card, UPI or bank details. An event already done is never run again.'),
    table(h, ['Received', 'Event', 'Status', 'Retries', 'Reference', 'Problem'], r.items.map((x) => [when(x.receivedAtMs), x.event, pill(h, ST, x.status), String(x.retries), h('span', { class: 'cm-mono' }, x.ref), x.error])));
}

async function reconcile({ h, box }) {
  const m = h('input', { type: 'month', 'aria-label': 'Month', value: new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 7) }); const out = h('div', {});
  const go = async () => { out.replaceChildren(h('div', { class: 'muted' }, 'Asking Razorpay...'));
    try { const r = await call({ action: 'reconcile', month: m.value }); const t = r.totals;
      out.replaceChildren(r.providerError ? h('p', { class: 'cm-bad' }, 'Razorpay: ' + r.providerError) : '',
        table(h, ['Gross paid by schools', 'Razorpay fees', 'Tax on fees', 'Refunded', 'Settled to the bank', 'Not settled yet'], [[rs(t.gross), rs(t.fee), rs(t.tax), rs(t.refunded), rs(t.settled), rs(t.unsettled)]]),
        h('p', { class: 'muted' }, r.note + (r.limited ? ' Only the first 100 payments were checked.' : '')),
        h('h3', {}, r.issues.length + ' item(s) for manual review'), table(h, ['What', 'Payment', 'Detail'], r.issues.map((x) => [x.kind, h('span', { class: 'cm-mono' }, x.paymentId), x.detail])),
        h('h3', {}, 'Payments'), table(h, ['Payment', 'School', 'Gross', 'Fee', 'Refunded', 'Net', 'Settlement', 'Bank reference'], r.rows.map((x) => [h('span', { class: 'cm-mono' }, x.paymentId), x.schoolId, rs(x.gross), rs(x.fee), rs(x.refunded), rs(x.net), x.settled ? x.settlementId : 'not yet', x.utr || '-'])));
    } catch (e) { out.replaceChildren(h('div', { class: 'cm-bad' }, failText(e))); } };
  box.replaceChildren(h('div', { class: 'cm-row' }, h('label', {}, 'Month ', m), h('button', { class: 'btn gold', type: 'button', onclick: go }, 'Compare with Razorpay')), out);
}

async function recurring({ h, box }) {
  const r = await call({ action: 'recurring' });
  box.replaceChildren(h('p', { class: 'muted' }, r.note), table(h, ['School', 'Mandate status', 'Mandate charges', 'Plan price', 'Every', 'Check'], r.rows.map((x) => [x.name, x.status, 'Rs ' + (x.mandateInr || 0), 'Rs ' + (x.priceInr || 0), (x.cycleMonths || 1) + ' month(s)', h('span', { class: x.needsReauth ? 'cm-bad' : 'cm-ok' }, x.note)])));
}

async function activations({ h, box }) {
  const r = await call({ action: 'activations' }); const msg = h('div', { role: 'status' });
  const act = async (action, x) => { msg.className = 'muted'; msg.textContent = 'Working...';
    try { const o = await call({ action, schoolId: x.schoolId, invoiceId: x.invoiceId, note: 'Set up by hand by the Super Admin' }); msg.className = o.ok === false ? 'cm-bad' : 'cm-ok'; msg.textContent = o.ok === false ? o.why : 'Done.'; setTimeout(() => activations({ h, box }), 900); }
    catch (e) { msg.className = 'cm-bad'; msg.textContent = failText(e); } };
  box.replaceChildren(h('p', { class: 'muted' }, 'A paid plan is switched on only after Razorpay confirms the captured payment. Each start is tracked here: waiting, active, failed or done by hand. A retry runs only for a paid start invoice that is still waiting.'), msg,
    table(h, ['School', 'Invoice', 'State', 'Tries', 'Updated', 'Problem', ''], r.items.map((x) => [x.schoolId, h('span', { class: 'cm-mono' }, x.invoiceId), pill(h, ACT, x.state), String(x.attempts), when(x.updatedAtMs), x.lastError,
      ['pending', 'failed'].includes(x.state) ? h('span', {}, h('button', { class: 'btn', type: 'button', onclick: () => act('activationRetry', x) }, 'Try again'), ' ', h('button', { class: 'btn', type: 'button', onclick: () => act('activationManual', x) }, 'Mark done by hand')) : ''])));
}

async function schoolPicker(h, label, run) {
  const id = h('input', { type: 'text', placeholder: 'School ID, for example abcd-school', 'aria-label': 'School ID', maxlength: '30' });
  const hint = h('span', { class: 'muted', role: 'status' });
  return h('div', { class: 'cm-row' }, id, h('button', { class: 'btn gold', type: 'button', onclick: () => { const v = id.value.trim(); if (!v) { hint.textContent = 'Type a school ID first, for example abcd-school.'; id.focus(); return; } hint.textContent = ''; run(v); } }, label), hint);
}

async function onboarding({ h, box }) {
  const out = h('div', {});
  const load = async (schoolId) => { out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try { const r = await call({ action: 'onboardingGet', schoolId }); const v = r.milestones; const inputs = {}; const msg = h('div', { role: 'status' });
      const paidOn = h('input', { type: 'date', value: r.paidOn || '', 'aria-label': 'Payment date' });
      const rows = r.names.map(([k, name]) => { const sel = h('select', { 'aria-label': name + ' status' }, ...r.states.map((s) => h('option', { value: s }, ({ 'not-started': 'Not started', 'in-progress': 'In progress', done: 'Done', 'not-needed': 'Not needed' })[s] || s))); sel.value = v[k].status;
        const started = h('input', { type: 'date', value: v[k].startedOn || '', 'aria-label': name + ' started' }); const done = h('input', { type: 'date', value: v[k].doneOn || '', 'aria-label': name + ' done' });
        const note = h('input', { type: 'text', value: v[k].note || '', maxlength: '200', 'aria-label': name + ' note' }); inputs[k] = { sel, started, done, note }; return [name, sel, started, done, note]; });
      out.replaceChildren(h('div', { class: 'cm-card' }, h('h3', {}, 'Onboarding for ' + r.schoolId), h('p', {}, r.approved + ' Activation is tracked on its own: ' + (r.activation.map((a) => a.invoiceId + ' ' + a.state).join(', ') || 'no online start recorded') + '.'),
        h('div', { class: 'cm-row' }, h('label', {}, 'Paid on ', paidOn)), table(h, ['Part', 'Status', 'Started', 'Done', 'Note'], rows),
        h('div', { class: 'cm-row' }, h('button', { class: 'btn gold', type: 'button', onclick: async () => { msg.className = 'muted'; msg.textContent = 'Saving...';
          const milestones = Object.fromEntries(Object.entries(inputs).map(([k, x]) => [k, { status: x.sel.value, startedOn: x.started.value, doneOn: x.done.value, note: x.note.value }]));
          try { await call({ action: 'onboardingSet', schoolId: r.schoolId, milestones, paidOn: paidOn.value }); msg.className = 'cm-ok'; msg.textContent = 'Saved.'; } catch (e) { msg.className = 'cm-bad'; msg.textContent = failText(e); } } }, 'Save milestones')), msg)); }
    catch (e) { out.replaceChildren(h('div', { class: 'cm-bad' }, failText(e))); } };
  box.replaceChildren(h('p', { class: 'muted' }, 'Workspace, website and domain, data import and training are tracked one by one, apart from the plan\'s activation. Only the approved delivery times are shown to schools.'), await schoolPicker(h, 'Open', load), out);
}

async function invoices({ h, box }) {
  const out = h('div', {});
  const load = async (schoolId) => { out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
    try { const r = await call({ action: 'invoiceCheck', schoolId });
      const missing = r.items.filter((x) => !x.issued || (x.status === 'paid' && !x.receipt)).length; const bm = h('div', { role: 'status' });
      const fill = h('button', { class: 'btn gold', type: 'button', onclick: async () => { fill.disabled = true; bm.className = 'muted'; bm.textContent = 'Making copies...';
        try { const o = await call({ action: 'invoiceBackfill', schoolId }); bm.className = 'cm-ok'; bm.textContent = 'Made ' + o.made + ' copies.'; setTimeout(() => load(schoolId), 900); } catch (e) { bm.className = 'cm-bad'; bm.textContent = failText(e); fill.disabled = false; } } }, 'Make copies of the older invoices');
      out.replaceChildren(h('p', { class: r.changed ? 'cm-bad' : 'cm-ok' }, r.changed ? r.changed + ' invoice(s) differ from how they were issued. Put mistakes right with a credit or debit note.' : 'Every invoice matches how it was issued.'),
        missing ? h('div', { class: 'cm-card' }, h('p', {}, missing + ' invoice(s) were made before 30 Dec 2026 and have no copy yet. A copy made now is marked "copied later", because the original wording cannot be known.'), fill, bm) : '',
        table(h, ['Invoice', 'Amount', 'Status', 'Issued copy', 'Receipt copy', 'Changed since issued'], r.items.map((x) => [h('span', { class: 'cm-mono' }, x.invoiceId), 'Rs ' + x.amount, x.status, x.issued ? (x.backfilled ? 'kept (copied later)' : 'kept') : 'not yet', x.receipt ? 'kept' : x.status === 'paid' ? 'not yet' : '-', h('span', { class: x.changed ? 'cm-bad' : 'cm-ok' }, x.changed ? 'yes' : 'no')]))); }
    catch (e) { out.replaceChildren(h('div', { class: 'cm-bad' }, failText(e))); } };
  box.replaceChildren(h('p', { class: 'muted' }, 'Each invoice keeps a copy as it was issued and, once paid, a receipt copy. Neither is ever changed. An issued invoice\'s amount, month and type can no longer be edited, and a paid one cannot be deleted; corrections are credit or debit notes. AZIZ emails sign-in links and codes, never passwords.'), await schoolPicker(h, 'Check', load), out);
}
