// Super Admin: the policy notes under "Plans and pricing".
// All text is shown as plain text.

const COMMON_BOXES = [['gst', 'GST treatment'], ['discounts', 'Discounts', true], ['limits', 'Limits policy', true], ['addons', 'Add-on services and prices', true], ['billing', 'Billing policy', true],
  ['renewalReminders', 'Renewal reminders'], ['gracePeriod', 'Grace period'], ['upgradeDowngrade', 'Upgrade and downgrade rules', true], ['refunds', 'Refund terms', true], ['dataExport', 'Data export terms', true]];

export function mountPlanTerms({ h, root, call, toast }) {
  const inputs = [];
  const box = ([key, label, long]) => {
    const el = h(long ? 'textarea' : 'input', { maxlength: '1000', 'aria-label': label, style: 'width:100%' });
    if (long) el.rows = 3;
    inputs.push({ key, el });
    return h('label', { style: 'display:block;margin:.5rem 0' }, h('span', { style: 'display:block' }, label), el);
  };
  const status = h('div', { class: 'muted' }, 'Loading saved details...');
  const save = h('button', { class: 'btn gold', type: 'button', disabled: true }, 'Save details');
  save.disabled = true;
  save.addEventListener('click', async () => {
    const data = { common: Object.fromEntries(inputs.map((i) => [i.key, i.el.value])) };
    save.disabled = true;
    try { await call('adminCommercialTermsSave', data); toast('Details saved.'); } catch (e) { toast('Not saved. ' + (e && e.message ? e.message : '')); } finally { save.disabled = false; }
  });
  const forms = h('details', {}, h('summary', {}, 'For all plans: GST, discounts, limits, add-ons, refunds'), COMMON_BOXES.map(box));
  root.replaceChildren(h('h3', {}, 'Policy notes'), h('p', { class: 'muted' }, 'Type your own terms here. They are saved for your records; billing and invoices do not use them yet.'), forms, status, save);
  return (async () => {
    try {
      const r = await call('adminCommercialTermsGet', {});
      for (const i of inputs) i.el.value = (r.common || {})[i.key] || '';
      status.textContent = ''; save.disabled = false;
    } catch (e) {
      // Saving stays off, so empty boxes can never overwrite saved text.
      status.textContent = 'Saving is not available yet. The server functions need to be published.';
    }
  })();
}
