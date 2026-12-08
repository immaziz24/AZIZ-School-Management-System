// Super Admin: the boxes for plan details under "Plans and pricing", and the button that adds the four proposed plans.
// All text is shown as plain text.

// From the pricing proposal of December 2026. Added switched off, so no school can pick them until the owner turns each one on.
export const PROPOSED = [
  { id: 'light', name: 'AZIZ Light', monthlyPrice: 999, yearlyPrice: 9999, setupFee: 3999, studentLimit: 150, staffLimit: 15, storageMb: 1024 },
  { id: 'starter', name: 'Starter', monthlyPrice: 1999, yearlyPrice: 19999, setupFee: 8999, studentLimit: 300, staffLimit: 30, storageMb: 3072 },
  { id: 'elite', name: 'Elite', monthlyPrice: 2499, yearlyPrice: 24999, setupFee: 19999, studentLimit: 750, staffLimit: 75, storageMb: 10240 },
  { id: 'growth', name: 'Growth', monthlyPrice: 3999, yearlyPrice: 39999, setupFee: 49999, studentLimit: 1500, staffLimit: 150, storageMb: 25600 },
];
export const missingPlans = (plans) => PROPOSED.filter((p) => !(plans || []).some((x) => x.id === p.id));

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
  const forms = h('div', {}, PROPOSED.map((p) => h('details', {}, h('summary', {}, p.name), PLAN_BOXES.map((b) => box('plan', p.id, b)))),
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
