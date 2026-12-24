// Batch 2 (24 Dec 2026): Super Admin card on a school's page.
// - Where the school stands: email confirmed, profile sections done, plan chosen, active or not.
// - "Price for this school": the Super Admin's own price for each plan and billing period, and the one-time setup fee
//   (lower or higher than the published price). Empty box = the published price.
// - "Mark as paid": money received by cash, bank transfer, UPI or cheque; the first invoice is recorded as paid and the plan starts.
// No reason popup: the Super Admin's own actions are recorded in the audit log without asking why.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (data) => (await httpsCallable(getFunctions(app, 'asia-south1'), 'adminSchoolActivation', { timeout: 60000 })(data || {})).data;
const failText = (e) => (e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'Something went wrong. Try again.');
const CYCLES = ['Monthly', 'Quarterly', 'Half-yearly', 'Yearly'];
const MONTHS = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Yearly: 12 };
const METHODS = [['cash', 'Cash'], ['bank', 'Bank transfer'], ['upi', 'UPI'], ['cheque', 'Cheque'], ['other', 'Other']];
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

export async function activationCard({ h, toast, schoolId, refresh }) {
  const card = h('div', { class: 'card', id: 'activation-card' }, h('h3', {}, 'Activation, price and payment'), h('p', { class: 'muted' }, 'Loading.'));
  let data;
  const load = async () => { try { data = await call({ action: 'get', schoolId }); draw(); } catch (e) { card.replaceChildren(h('h3', {}, 'Activation, price and payment'), h('p', { class: 'muted' }, failText(e))); } };
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(failText(e)); } finally { btn.disabled = false; } };

  function draw() {
    const pending = data.status === 'pending';
    const chosenPlan = data.chosen ? data.plans.find((p) => p.id === data.chosen.planId) : null;
    const chosenCycle = data.chosen ? Object.keys(MONTHS).find((k) => MONTHS[k] === data.chosen.cycleMonths) : '';
    const facts = h('ul', {},
      h('li', {}, 'Email confirmed: ', h('b', {}, data.emailConfirmed ? 'Yes' : 'Not yet')),
      h('li', {}, 'School profile: ', h('b', {}, data.profile.done + ' of ' + data.profile.total + ' sections')),
      h('li', {}, 'Plan chosen by the owner: ', h('b', {}, chosenPlan ? chosenPlan.name + ' (' + chosenCycle + ') ' + inr(data.chosen.amount) + ' + setup ' + inr(data.chosen.setupFee) : 'Not yet')),
      h('li', {}, 'Status: ', h('b', {}, pending ? 'Not active (waiting for payment)' : (data.activationStatus || data.status || '-'))));

    // Price table: one row per plan, a box per billing period and one for the setup fee.
    const boxes = {};
    const head = h('tr', {}, h('th', {}, 'Plan'), ...CYCLES.map((c) => h('th', {}, c)), h('th', {}, 'Setup fee'));
    const rows = data.plans.map((p) => {
      const mine = data.offer[p.id] || {}; boxes[p.id] = {};
      const box = (key, list) => { const i = h('input', { type: 'text', inputmode: 'numeric', placeholder: inr(list), 'aria-label': p.name + ' ' + key, style: 'width:100px' }); if (mine[key] !== undefined) i.value = String(mine[key]); boxes[p.id][key] = i; return i; };
      return h('tr', {}, h('td', {}, p.name),
        ...CYCLES.map((c) => { const pub = p.cycles.find((x) => x.cycle === c); return h('td', {}, pub ? box(c, pub.listPrice) : '-'); }),
        h('td', {}, box('setupFee', p.listSetupFee)));
    });
    const note = h('input', { type: 'text', maxlength: '200', placeholder: 'Note (optional, only you see it)', value: data.offerNote || '' });
    const offerMsg = h('p', { class: 'muted', role: 'status' });
    const saveBtn = h('button', { class: 'btn gold', type: 'button' }, 'Save prices for this school');
    saveBtn.addEventListener('click', () => busy(saveBtn, async () => {
      const plans = {}; let bad = '';
      for (const [pid, keys] of Object.entries(boxes)) for (const [key, i] of Object.entries(keys)) {
        const raw = i.value.replace(/[₹,\s]/g, ''); i.style.outline = '';
        if (raw === '') continue;
        if (!/^\d{1,7}$/.test(raw) || (key !== 'setupFee' && Number(raw) < 1)) { i.style.outline = '2px solid #e5484d'; bad = bad || 'Use whole rupees only (setup fee may be 0).'; continue; }
        (plans[pid] = plans[pid] || {})[key] = Number(raw);
      }
      if (bad) { offerMsg.textContent = bad; return; }
      data = await call({ action: 'saveOffer', schoolId, plans, note: note.value }); toast('Prices saved for this school.'); draw();
    }));
    const clearBtn = h('button', { class: 'btn', type: 'button' }, 'Use published prices');
    clearBtn.addEventListener('click', () => busy(clearBtn, async () => { data = await call({ action: 'clearOffer', schoolId }); toast('This school now sees the published prices.'); draw(); }));

    // Mark as paid.
    const planSel = h('select', { 'aria-label': 'Plan and billing period' }, ...data.plans.flatMap((p) => p.cycles.map((c) => h('option', { value: p.id + '|' + c.cycle }, p.name + ' - ' + c.cycle + ': ' + inr(c.price) + ' + setup ' + inr(p.setupFee) + ' = ' + inr(c.price + p.setupFee)))));
    if (chosenPlan) planSel.value = chosenPlan.id + '|' + chosenCycle;
    const method = h('select', { 'aria-label': 'How the money came' }, ...METHODS.map(([v, l]) => h('option', { value: v }, l)));
    const ref = h('input', { type: 'text', maxlength: '80', placeholder: 'UTR / cheque no. / UPI ID (not needed for cash)' });
    const payMsg = h('p', { class: 'muted', role: 'status' });
    const payBtn = h('button', { class: 'btn gold', type: 'button' }, 'Mark as paid and activate');
    payBtn.addEventListener('click', () => busy(payBtn, async () => {
      const [planId, cycle] = planSel.value.split('|');
      if (method.value !== 'cash' && ref.value.trim().length < 3) { ref.style.outline = '2px solid #e5484d'; payMsg.textContent = 'Type the payment reference.'; return; }
      payMsg.textContent = 'Recording the payment.';
      const r = await call({ action: 'markPaid', schoolId, planId, cycle, method: method.value, reference: ref.value });
      toast('Paid: ' + r.planName + ', ' + inr(r.amount) + ' (' + r.invoiceId + '). The school is active.'); if (refresh) await refresh(); else { data = r; draw(); }
    }));
    const paySection = pending
      ? h('div', {}, h('h4', {}, 'Mark as paid (cash, bank, UPI, cheque)'), h('div', { class: 'row' }, planSel, method, ref, payBtn), payMsg)
      : h('p', { class: 'muted' }, 'The school is active. Later payments use the normal invoices section below.');

    card.replaceChildren(h('h3', {}, 'Activation, price and payment'), facts,
      h('h4', {}, 'Price for this school'), h('p', { class: 'muted' }, 'Leave a box empty to use the published price shown in grey. Amounts in whole rupees. The owner sees these prices when choosing a plan.'),
      h('div', { style: 'overflow:auto' }, h('table', { class: 'table' }, h('thead', {}, head), h('tbody', {}, ...rows))),
      h('div', { class: 'row' }, note, saveBtn, clearBtn), offerMsg, paySection);
  }
  load();
  return card;
}
