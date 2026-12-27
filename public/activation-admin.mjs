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
const METHODS = [['cash', 'Cash'], ['bank', 'Bank transfer'], ['upi', 'UPI'], ['cheque', 'Cheque'], ['other', 'Other'], ['free', 'Free / complimentary (₹0)']];
const PLAN_NAMES = { light: 'Light', starter: 'Starter', elite: 'Elite', growth: 'Growth', trial: 'Free trial', none: 'None' };
const dateOf = (ms) => (ms ? new Date(ms).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');

export async function activationCard({ h, toast, schoolId, refresh }) {
  let board = null; try { board = (await import('./plan-board.mjs?v=pb1-4')).planBoard; } catch { board = null; }
  const card = h('div', { class: 'card', id: 'activation-card' }, h('h3', {}, 'Activation, price and payment'), h('p', { class: 'muted' }, 'Loading.'));
  let data;
  const load = async () => { try { data = await call({ action: 'get', schoolId }); draw(); } catch (e) { card.replaceChildren(h('h3', {}, 'Activation, price and payment'), h('p', { class: 'muted' }, failText(e))); } };
  const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { toast(failText(e)); } finally { btn.disabled = false; } };
  // Every action answers with the fresh state; draw it before the page reloads.

  function draw() {
    const pending = data.stage === 'pending'; const canStart = ['pending', 'trial', 'trial-ended'].includes(data.stage);
    const stageText = { pending: 'Not active (waiting for payment)', trial: 'Free trial: ' + (data.daysLeft ?? '-') + ' day(s) left, ends ' + dateOf(data.trialEndsMs), 'trial-ended': 'Trial ended on ' + dateOf(data.trialEndsMs) + ': READ-ONLY for everyone',
      active: 'Active on ' + (PLAN_NAMES[data.plan] || data.plan) + (data.renewsOn ? ', renews on ' + data.renewsOn : ''), suspended: 'Suspended: READ-ONLY for everyone', cancelled: 'Cancelled: READ-ONLY for everyone' }[data.stage] || (data.activationStatus || data.status || '-');
    const chosenPlan = data.chosen ? data.plans.find((p) => p.id === data.chosen.planId) : null;
    const chosenCycle = data.chosen ? Object.keys(MONTHS).find((k) => MONTHS[k] === data.chosen.cycleMonths) : '';
    const facts = h('ul', {},
      h('li', {}, 'Email confirmed: ', h('b', {}, data.emailConfirmed ? 'Yes' : 'Not yet')),
      h('li', {}, 'School profile: ', h('b', {}, data.profile.done + ' of ' + data.profile.total + ' sections'), ' ',
        h('button', { class: 'btn sm gold', type: 'button', onclick: () => import('./activation.mjs?v=act3-8').then((m) => m.openProfile(schoolId, null, { admin: true, onSaved: () => {} })).then(() => {}, (e) => toast(failText(e))) }, 'View and edit school profile')), // Batch 36
      h('li', {}, 'Plan chosen by the owner: ', h('b', {}, chosenPlan ? chosenPlan.name + ' (' + chosenCycle + ') ' + inr(data.chosen.amount) + ' + setup ' + inr(data.chosen.setupFee) : 'Not yet')),
      h('li', {}, 'Status: ', h('b', { style: data.readOnly ? 'color:#ff8a8d' : '' }, stageText)));

    // Free trial: give, extend, end.
    const daysBox = (v) => h('input', { type: 'text', inputmode: 'numeric', value: v, 'aria-label': 'Days', style: 'width:80px' });
    const trialBox = h('div', {});
    if (['pending', 'suspended', 'cancelled'].includes(data.stage)) {
      const days = daysBox('15'); const go = h('button', { class: 'btn gold', type: 'button' }, 'Give free trial');
      go.addEventListener('click', () => busy(go, async () => { const n = Number(days.value); if (!Number.isInteger(n) || n < 1 || n > 365) { days.style.outline = '2px solid #e5484d'; return; } data = await call({ action: 'trialStart', schoolId, days: n }); toast('Free trial started: ' + n + ' days.'); if (refresh) await refresh(); else draw(); }));
      trialBox.append(h('h4', {}, 'Free trial'), h('p', { class: 'muted' }, 'Everything in AZIZ is open, with the limits of the Growth plan. When the days run out the school becomes read-only for everyone (nothing is deleted).'), h('div', { class: 'row' }, days, h('span', {}, 'days'), go));
    } else if (['trial', 'trial-ended'].includes(data.stage)) {
      const days = daysBox('7'); const ext = h('button', { class: 'btn', type: 'button' }, 'Extend trial');
      ext.addEventListener('click', () => busy(ext, async () => { const n = Number(days.value); if (!Number.isInteger(n) || n < 1 || n > 365) { days.style.outline = '2px solid #e5484d'; return; } data = await call({ action: 'trialExtend', schoolId, days: n }); toast('Trial extended by ' + n + ' days.'); if (refresh) await refresh(); else draw(); }));
      const end = data.stage === 'trial' ? h('button', { class: 'btn', type: 'button', style: 'border-color:#e5484d' }, 'End trial now') : null;
      if (end) end.addEventListener('click', () => busy(end, async () => { data = await call({ action: 'trialEnd', schoolId }); toast('Trial ended. The school is read-only now.'); if (refresh) await refresh(); else draw(); }));
      trialBox.append(h('h4', {}, 'Free trial'), h('div', { class: 'row' }, h('span', {}, 'Add'), days, h('span', {}, 'days'), ext, end));
    }

    // Active school: change the plan straight away (also to test what each plan opens).
    // Batch 4: the plan board (billing-period switch, the four plans with this school's prices, extras).
    const planSel = { value: chosenPlan ? chosenPlan.id + '|' + chosenCycle : '' };
    const switchBox = h('div', {});
    if (board && data.plans.length) {
      const b = board({ data, mode: 'admin', selected: chosenPlan ? chosenPlan.id : '', cycle: chosenPlan ? chosenCycle : undefined,
        onSelect: (planId, cycle) => { planSel.value = planId + '|' + cycle; },
        onCycle: (cycle) => { if (planSel.value) planSel.value = planSel.value.split('|')[0] + '|' + cycle; },
        onSwitch: async (planId) => { try { data = await call({ action: 'switchPlan', schoolId, planId }); toast('Plan changed to ' + (PLAN_NAMES[planId] || planId) + '. Features and limits follow at once.'); if (refresh) await refresh(); else draw(); } catch (e) { toast(failText(e)); } } });
      switchBox.append(h('h4', {}, data.stage === 'active' ? 'Plans (change plan)' : 'Plans'), data.stage === 'active' ? h('p', { class: 'muted' }, 'Change takes effect at once: features and the student and staff limits. Nothing is deleted when moving to a smaller plan; the school just cannot add more above the new limit.') : canStart ? h('p', { class: 'muted' }, 'Pick the billing period, select a plan, then record the payment below.') : null, b);
    }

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
    const method = h('select', { 'aria-label': 'How the money came' }, ...METHODS.map(([v, l]) => h('option', { value: v }, l)));
    const ref = h('input', { type: 'text', maxlength: '80', placeholder: 'UTR / cheque no. / UPI ID (not needed for cash)' });
    const payMsg = h('p', { class: 'muted', role: 'status' });
    const payBtn = h('button', { class: 'btn gold', type: 'button' }, 'Mark as paid and activate');
    payBtn.addEventListener('click', () => busy(payBtn, async () => {
      if (!planSel.value) { payMsg.textContent = 'Select a plan on the board above first.'; return; }
      const [planId, cycle] = planSel.value.split('|');
      if (!['cash', 'free'].includes(method.value) && ref.value.trim().length < 3) { ref.style.outline = '2px solid #e5484d'; payMsg.textContent = 'Type the payment reference.'; return; }
      payMsg.textContent = 'Recording the payment.';
      const r = await call({ action: 'markPaid', schoolId, planId, cycle, method: method.value, reference: ref.value });
      toast((method.value === 'free' ? 'Started free (complimentary): ' : 'Paid: ') + r.planName + ', ' + inr(r.amount) + ' (' + r.invoiceId + '). The school is active.'); if (refresh) await refresh(); else { data = r; draw(); }
    }));
    const paySection = canStart
      ? h('div', {}, h('h4', {}, 'Start a plan (cash, bank, UPI, cheque, or free)'), h('p', { class: 'muted' }, 'The first invoice is recorded as paid and the plan starts today. "Free / complimentary" starts it at ₹0 (no revenue counted); the next renewal bill is the normal price.'), h('div', { class: 'row' }, method, ref, payBtn), payMsg)
      : data.stage === 'active' ? h('p', { class: 'muted' }, 'Later payments use the invoices section below.') : h('p', { class: 'muted' }, 'To switch a read-only school back on: give a free trial above, or the owner pays the open bill (then Activate).');

    const reqBox = h('div', {});
    const open = (data.addonRequests || []).filter((r) => r.status === 'open');
    if ((data.addonRequests || []).length) reqBox.append(h('h4', {}, 'Extras the owner asked for' + (open.length ? ' (' + open.length + ' open)' : '')),
      h('p', { class: 'muted' }, 'Switch the extra on in Add-on services, then mark the request done.'),
      h('table', { class: 'table' }, h('tbody', {}, ...data.addonRequests.map((r) => { const done = h('button', { class: 'btn', type: 'button' }, 'Mark done');
        done.addEventListener('click', () => busy(done, async () => { data = await call({ action: 'addonRequestDone', schoolId, requestId: r.id }); toast('Request ' + r.id + ' closed.'); draw(); }));
        return h('tr', {}, h('td', {}, r.id), h('td', {}, r.name + (r.qty > 1 ? ' × ' + r.qty : '')), h('td', {}, r.note || ''), h('td', {}, new Date(r.atMs).toLocaleDateString('en-IN')), h('td', {}, r.status === 'open' ? done : r.status)); }))));
    card.replaceChildren(h('h3', {}, 'Activation, price and payment'), facts, trialBox, switchBox, paySection, reqBox,
      h('h4', {}, 'Price for this school'), h('p', { class: 'muted' }, 'Leave a box empty to use the published price shown in grey. Amounts in whole rupees. The owner sees these prices when choosing a plan.'),
      h('div', { style: 'overflow:auto' }, h('table', { class: 'table' }, h('thead', {}, head), h('tbody', {}, ...rows))),
      h('div', { class: 'row' }, note, saveBtn, clearBtn), offerMsg);
  }
  load();
  return card;
}
