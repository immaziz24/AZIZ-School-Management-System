// Super Admin: the four plans under "Plans and pricing". Edit a draft, preview the changes, publish now or on a later date.
// All text is shown as plain text.

const FIELDS = [['name', 'Plan name'], ['description', 'Short description'], ['order', 'Display order (1 to 4)', true], ['monthlyPrice', 'Monthly price (Rs)', true], ['quarterlyPrice', 'Quarterly price (Rs)', true], ['halfYearlyPrice', 'Half-yearly price (Rs)', true], ['yearlyPrice', 'Yearly price (Rs)', true],
  ['setupFee', 'Setup fee (Rs)', true], ['studentLimit', 'Student limit', true], ['staffLimit', 'Staff limit', true], ['storageMb', 'Storage (MB)', true], ['supportTier', 'Support tier'], ['responseTime', 'First reply time'], ['setupServices', 'What the setup fee includes']];
const STATE = { live: 'Live', scheduled: 'Waiting for its date', replaced: 'Replaced', cancelled: 'Cancelled' };

export function mountPlanConfig({ h, root, call, toast, onLive }) {
  const status = h('div', { class: 'muted' }, 'Loading the plan draft...');
  root.replaceChildren(h('h3', {}, 'The four plans'), status);

  function draw(view) {
    let revision = view.revision;
    const plans = view.draft.plans.map((p) => {
      const inputs = {};
      const boxes = FIELDS.map(([key, label, number]) => {
        const el = h('input', { 'aria-label': p.id + ' ' + label, style: 'width:100%', ...(number ? { type: 'number', min: '0' } : { maxlength: { name: '60', supportTier: '40', responseTime: '80', setupServices: '400' }[key] || '200' }) });
        el.value = p[key];
        inputs[key] = el;
        return h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, label), el);
      });
      const active = h('input', { type: 'checkbox' }); active.checked = p.active;
      const portals = h('input', { type: 'checkbox' }); portals.checked = p.portals === true;
      const pick = h('input', { type: 'radio', name: 'recommendedPlan' }); pick.checked = view.draft.recommended === p.id;
      const card = h('details', {}, h('summary', {}, p.name + ' (' + view.counts[p.id] + ' features)'), boxes,
        h('label', { style: 'display:block' }, active, ' Available to schools'), h('label', { style: 'display:block' }, portals, ' Student and parent logins'), h('label', { style: 'display:block' }, pick, ' Recommended plan'));
      return { id: p.id, inputs, active, portals, pick, card };
    });
    const badge = h('input', { 'aria-label': 'Badge text', maxlength: '30', style: 'width:100%' }); badge.value = view.draft.badge;
    const show = h('input', { type: 'checkbox' }); show.checked = view.draft.showFeatures;
    const notReady = h('input', { 'aria-label': 'Feature numbers not ready', maxlength: '600', style: 'width:100%' }); notReady.value = view.draft.notReady;
    const start = h('input', { type: 'date', 'aria-label': 'Start date', min: view.today }); start.value = view.today;
    const note = h('input', { 'aria-label': 'Note for the history (optional)', maxlength: '150', style: 'width:100%' });
    const preview = h('div', {});
    const publish = h('button', { class: 'btn gold', type: 'button', disabled: true }, 'Publish');
    publish.disabled = true;
    const save = h('button', { class: 'btn', type: 'button' }, 'Save draft and preview');
    const data = () => ({
      plans: plans.map((p) => ({ id: p.id, active: p.active.checked, portals: p.portals.checked, ...Object.fromEntries(Object.entries(p.inputs).map(([k, el]) => [k, el.value])) })),
      recommended: (plans.find((p) => p.pick.checked) || {}).id || '', badge: badge.value, showFeatures: show.checked, notReady: notReady.value,
    });
    const stale = () => { publish.disabled = true; preview.replaceChildren(); };

    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        const r = await call('adminPlanConfigSave', data());
        revision = r.revision;
        preview.replaceChildren(h('b', {}, r.changes.length ? 'Publishing will change:' : 'No changes from the live plans.'), h('ul', {}, r.changes.map((c) => h('li', {}, c))),
          h('p', { class: 'muted' }, 'Schools that already have a plan keep their agreed price.'),
          h('details', {}, h('summary', {}, 'Savings and totals'), r.totals.map((p) => h('div', {}, h('b', {}, p.name), h('ul', {}, p.rows.map((t) => h('li', {},
            t.cycle + ': Rs ' + t.price + ', saves Rs ' + t.savings + ', first year with setup Rs ' + t.firstYear + ', renewal Rs ' + t.renewal)))))));
        publish.disabled = !r.changes.length;
        toast('Draft saved. Nothing is live yet.');
      } catch (e) { toast('Not saved. ' + (e && e.message ? e.message : '')); } finally { save.disabled = false; }
    });
    publish.addEventListener('click', async () => {
      if (!confirm(start.value > view.today ? 'Publish these plans from ' + start.value + '?' : 'Publish these plans now?')) return;
      publish.disabled = true;
      try {
        const next = await call('adminPlanConfigPublish', { revision, effectiveFrom: start.value, note: note.value });
        toast(start.value > view.today ? 'Scheduled for ' + start.value + '.' : 'Published.');
        if (start.value <= view.today && onLive) await onLive(); else draw(next);
      } catch (e) { toast('Not published. ' + (e && e.message ? e.message : '')); publish.disabled = false; }
    });

    const form = h('div', {}, plans.map((p) => p.card), h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, 'Badge text'), badge),
      h('label', { style: 'display:block' }, show, ' Show the feature list on the pricing page'),
      h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, 'Feature numbers not ready (left off the pricing page)'), notReady));
    form.addEventListener('input', stale);
    form.addEventListener('change', stale);
    root.replaceChildren(h('h3', {}, 'The four plans'),
      h('p', { class: 'muted' }, 'Open a plan to edit it. Prices do not include GST. Changes stay in the draft until you publish. The feature split is proposed and does not lock anything yet. Published prices and words show on the public pricing page.'),
      form, h('div', { class: 'row' }, save), preview,
      h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, 'Start date'), start),
      h('label', { style: 'display:block;margin:.4rem 0' }, h('span', { style: 'display:block' }, 'Note for the history (optional)'), note),
      h('div', { class: 'row' }, publish),
      view.versions.length ? h('details', {}, h('summary', {}, 'Publish history'), h('ul', {}, view.versions.map((v) => h('li', {},
        'Version ' + v.number + ', from ' + v.effectiveFrom + ': ' + (STATE[v.state] || v.state) + ' (' + v.publishedByEmail + ')' + (v.note ? ' - ' + v.note : ''))))) : '');
  }

  return (async () => {
    try { draw(await call('adminPlanConfigGet', {})); } catch (e) { status.textContent = 'The plan draft is not available yet. The server functions need to be published.'; }
  })();
}
