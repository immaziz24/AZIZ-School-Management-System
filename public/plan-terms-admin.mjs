// Super Admin: the boxes for plan details under "Plans and pricing".
// All text is shown as plain text.

export const PLANS = [['light', 'AZIZ Light'], ['starter', 'Starter'], ['elite', 'Elite'], ['growth', 'Growth']];

const PLAN_BOXES = [['quarterlyPrice', 'Quarterly price (Rs)'], ['halfYearlyPrice', 'Half-yearly price (Rs)'], ['supportTier', 'Support tier'], ['responseTime', 'First reply time'], ['setupServices', 'What the setup fee includes', true]];
const COMMON_BOXES = [['gst', 'GST treatment'], ['discounts', 'Discounts', true], ['limits', 'Limits policy', true], ['addons', 'Add-on services and prices', true], ['billing', 'Billing policy', true],
  ['renewalReminders', 'Renewal reminders'], ['gracePeriod', 'Grace period'], ['upgradeDowngrade', 'Upgrade and downgrade rules', true], ['refunds', 'Refund terms', true], ['dataExport', 'Data export terms', true]];

export function mountPlanTerms({ h, root, call, toast }) {
  const inputs = [];
  const box = (section, plan, [key, label, long]) => {
    const el = h(long ? 'textarea' : 'input', { maxlength: '1000', 'aria-label': (plan ? plan + ' ' : '') + label, style: 'width:100%' });
    if (long) el.rows = 3;
    inputs.push({ section, plan, key, el });
    return h('label', { style: 'display:block;margin:.5rem 0' }, h('span', { style: 'display:block' }, label), el);
  };
  const status = h('div', { class: 'muted' }, 'Loading saved details...');
  const save = h('button', { class: 'btn gold', type: 'button', disabled: true }, 'Save details');
  save.disabled = true;
  save.addEventListener('click', async () => {
    const data = { common: {}, plans: {} };
    for (const i of inputs) (i.plan ? (data.plans[i.plan] ||= {}) : data.common)[i.key] = i.el.value;
    save.disabled = true;
    try { await call('adminCommercialTermsSave', data); toast('Details saved.'); } catch (e) { toast('Not saved. ' + (e && e.message ? e.message : '')); } finally { save.disabled = false; }
  });
  const forms = h('div', {}, PLANS.map(([id, name]) => h('details', {}, h('summary', {}, name), PLAN_BOXES.map((b) => box('plan', id, b)))),
    h('details', {}, h('summary', {}, 'For all plans: GST, discounts, limits, add-ons, refunds'), COMMON_BOXES.map((b) => box('common', '', b))));
  root.replaceChildren(h('h3', {}, 'Plan details'), h('p', { class: 'muted' }, 'Type your own terms here. They are saved for your records; billing and invoices do not use them yet.'), forms, status, save);
  return (async () => {
    try {
      const r = await call('adminCommercialTermsGet', {});
      for (const i of inputs) i.el.value = ((i.plan ? r.plans[i.plan] : r.common) || {})[i.key] || '';
      status.textContent = ''; save.disabled = false;
    } catch (e) {
      // Saving stays off, so empty boxes can never overwrite saved text.
      status.textContent = 'Saving is not available yet. The server functions need to be published.';
    }
  })();
}
