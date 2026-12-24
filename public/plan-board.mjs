// Batch 4 (24 Dec 2026): the plan board, shown to the Super Admin (on a school's page) and to the school owner (in Plan, billing and support).
// Top: a switch for the billing period (only one is on). Then the four plans with this school's own prices and what each one opens,
// then the extras (add-ons) with their prices. Everything is plain text; no HTML from the server is used.
import { ownerCount, ownerTotal } from './plan-modules.mjs?v=pm1-1';
const CYCLES = [['Monthly', 1, 'month'], ['Quarterly', 3, '3 months'], ['Half-yearly', 6, '6 months'], ['Yearly', 12, 'year']];
const RANK = ['light', 'starter', 'elite', 'growth'];
const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const storage = (mb) => (!mb ? 'Cloud storage' : mb >= 1024 ? Math.round(mb / 102.4) / 10 + ' GB cloud storage' : mb + ' MB cloud storage');
// The headline items, the same list as the public pricing page: each is shown on the first plan that includes it.
const TOPICS = [
  ['Professional school website', /homepage/i], ['Student management', /student profile/i], ['Attendance management', /daily student attendance/i], ['Fees and payment records', /fee heads/i],
  ['Examination management', /exam creation/i], ['Student portal', /student dashboard/i], ['Parent portal', /parent dashboard/i], ['Homework and study materials', /homework/i],
  ['Advanced reporting', /configurable reports|performance reports/i], ['Custom domain mapping', /custom domain/i], ['Online fee payments', /payment gateway/i], ['Online exam engine', /online examination/i],
  ['Support ticket system', /support ticket/i], ['Biometric staff attendance', /biometric/i], ['Attendance-to-payroll reconciliation', /payroll/i], ['Predictive attendance insights', /predictive attendance/i],
];
const POSITION = { light: 'Essential tools for small and emerging schools.', starter: 'Build a connected digital school.', elite: 'The complete digital school experience.', growth: 'Built for ambitious institutions.' };
const ADDON_PER = { monthly: ' / month', fixed: ' one time', from: ' one time (from)', amount: '' };
export function topicsFor(features, planId) {
  const tier = (re) => { let best = -1; for (const f of features || []) if (re.test(f.name)) { const r = RANK.indexOf(f.from); if (best < 0 || r < best) best = r; } return best; };
  return TOPICS.filter(([, re]) => tier(re) === RANK.indexOf(planId)).map(([t]) => t);
}

const STYLE = '.pb{margin:12px 0}.pb-cyc{display:inline-flex;gap:4px;padding:5px;border:1px solid #3a3320;border-radius:999px;margin:6px 0 16px;flex-wrap:wrap}'
  + '.pb-cyc button{width:auto;border-radius:999px;padding:8px 16px;background:transparent;border:0;color:#e9e4d6;cursor:pointer;font-weight:600}.pb-cyc button[aria-checked="true"]{background:linear-gradient(135deg,#c9a227,#e8c766);color:#111}'
  + '.pb-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px}.pb-card{position:relative;border:1px solid #2a3350;border-radius:16px;padding:18px 16px;background:#0d1426;display:flex;flex-direction:column;gap:6px}'
  + '.pb-card.best{border-color:#c9a227}.pb-card.mine{border:2px solid #3ecf8e}.pb-tag{position:absolute;top:-11px;left:16px;font-size:.72rem;font-weight:700;letter-spacing:.06em;padding:3px 10px;border-radius:999px;background:#c9a227;color:#111}.pb-card.mine .pb-tag{background:#3ecf8e}'
  + '.pb-card h4{margin:6px 0 0;font-size:1.25rem}.pb-amt{font-size:1.7rem;font-weight:700}.pb-muted{opacity:.75;font-size:.86rem;margin:0}.pb-card ul{list-style:none;padding:0;margin:6px 0;display:flex;flex-direction:column;gap:4px;font-size:.9rem}'
  + '.pb-card li::before{content:"✓ ";color:#c9a227}.pb-card .pb-cta{margin-top:auto}.pb-card .pb-cta button{width:100%}.pb-card.sel{outline:3px solid #e8c766}.pb-your{color:#e8c766;font-size:.8rem;font-weight:600}'
  + '.pb-add{margin-top:18px}.pb-add table{width:100%;border-collapse:collapse}.pb-add td,.pb-add th{padding:8px;border-bottom:1px solid #1f2a40;text-align:left;font-size:.92rem}.pb-add button{width:auto}';

const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on') && typeof v === 'function') n.addEventListener(k.slice(2), v); else if (v !== false && v !== undefined && v !== null) n.setAttribute(k, v === true ? '' : v); }
  n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== ''));
  return n;
};

// opts: { data (planOptions / admin get answer), mode: 'owner' | 'admin', cycle?, onChoose(planId, cycle), onUpgrade(planId), onSwitch(planId), onAddon(addon), selected? }
// Returns the element. The caller decides what each button does.
export function planBoard(opts) {
  if (!document.getElementById('pb-style')) document.head.append(el('style', { id: 'pb-style' }, STYLE));
  const d = opts.data || {}; const plans = d.plans || []; const stage = d.stage || ''; const cur = d.current || {};
  const started = ['active', 'suspended', 'cancelled'].includes(stage) || ['active', 'suspended', 'cancelled'].includes(cur.status);
  const curCycle = (CYCLES.find((c) => c[1] === Number(cur.cycleMonths)) || CYCLES[0])[0];
  let cycle = opts.cycle || (started ? curCycle : d.chosen ? (CYCLES.find((c) => c[1] === d.chosen.cycleMonths) || CYCLES[0])[0] : 'Monthly');
  let selected = opts.selected || '';
  const root = el('div', { class: 'pb' });
  const draw = () => {
    const cyc = el('div', { class: 'pb-cyc', role: 'radiogroup', 'aria-label': 'Billing period' }, ...CYCLES.map(([name]) => {
      const b = el('button', { type: 'button', role: 'radio', 'aria-checked': String(name === cycle) }, name);
      b.addEventListener('click', () => { cycle = name; draw(); if (opts.onCycle) opts.onCycle(cycle); });
      return b;
    }));
    const curRank = RANK.indexOf(cur.plan);
    const cards = plans.map((p, i) => {
      const row = p.cycles.find((c) => c.cycle === cycle);
      const months = CYCLES.find((c) => c[0] === cycle)[1]; const per = CYCLES.find((c) => c[0] === cycle)[2];
      const mine = started && p.id === cur.plan; const best = !started && p.id === d.recommended;
      const topics = topicsFor(d.features, p.id).slice(0, 6);
      let cta = null;
      if (!row) cta = el('p', { class: 'pb-muted' }, 'Not offered ' + cycle.toLowerCase());
      else if (opts.mode === 'owner') {
        if (!started && !opts.readOnlyView) cta = el('button', { type: 'button', class: 'gold', onclick: () => opts.onChoose && opts.onChoose(p.id, cycle) }, d.chosen && d.chosen.planId === p.id && d.chosen.cycleMonths === months ? 'Chosen ✓ (choose again)' : 'Choose ' + p.name);
        else if (mine) cta = el('p', { class: 'pb-your' }, 'Your current plan' + (cur.renewsOn ? ' · renews on ' + cur.renewsOn : ''));
        else if (stage === 'active' && RANK.indexOf(p.id) > curRank) cta = el('button', { type: 'button', class: 'gold', onclick: () => opts.onUpgrade && opts.onUpgrade(p.id) }, 'Upgrade to ' + p.name);
        else if (stage === 'active') cta = el('p', { class: 'pb-muted' }, 'To move to a smaller plan, contact AZIZ.');
      } else if (opts.mode === 'admin') {
        if (!started) cta = el('button', { type: 'button', class: selected === p.id ? 'btn gold' : 'btn', onclick: () => { selected = p.id; draw(); if (opts.onSelect) opts.onSelect(p.id, cycle); } }, selected === p.id ? 'Selected ✓' : 'Select ' + p.name);
        else if (mine) cta = el('p', { class: 'pb-your' }, 'Current plan' + (cur.renewsOn ? ' · renews on ' + cur.renewsOn : ''));
        else if (stage === 'active') cta = el('button', { type: 'button', class: 'btn', onclick: () => opts.onSwitch && opts.onSwitch(p.id) }, 'Change to ' + p.name);
      }
      return el('article', { class: 'pb-card' + (best ? ' best' : '') + (mine ? ' mine' : '') + (selected === p.id && opts.mode === 'admin' && !started ? ' sel' : ''), 'data-plan': p.id },
        mine ? el('span', { class: 'pb-tag' }, 'YOUR PLAN') : best && d.badge ? el('span', { class: 'pb-tag' }, d.badge) : null,
        el('h4', {}, p.name), el('p', { class: 'pb-muted' }, p.description || POSITION[p.id] || ''),
        row ? el('div', {}, el('span', { class: 'pb-amt' }, inr(Math.round(row.price / months))), el('span', { class: 'pb-muted' }, ' / month')) : null,
        row ? el('p', { class: 'pb-muted' }, (months === 1 ? 'Billed every month' : 'Billed ' + inr(row.price) + ' every ' + per) + (row.special ? ' · your price' : '')) : null,
        !started && row ? el('p', { class: 'pb-muted' }, 'One-time setup fee ' + inr(p.setupFee) + (p.setupSpecial ? ' (your price)' : '') + ' · first payment ' + inr(row.price + p.setupFee)) : null,
        el('ul', {}, el('li', {}, p.studentLimit ? p.studentLimit.toLocaleString('en-IN') + ' students' : 'No student limit'), el('li', {}, p.staffLimit ? p.staffLimit + ' staff' : 'No staff limit'), el('li', {}, storage(p.storageMb)),
          i > 0 ? el('li', {}, 'Everything in ' + plans[i - 1].name) : null, ...topics.map((t) => el('li', {}, t)),
          p.featureCount ? el('li', {}, p.featureCount + ' features in total') : null, el('li', {}, ownerCount(p.id) + ' of ' + ownerTotal() + ' school modules'), p.supportTier ? el('li', {}, p.supportTier + ' support') : null),
        el('div', { class: 'pb-cta' }, cta));
    });
    const addons = (d.addons || []).filter((a) => a.key);
    const addTable = addons.length ? el('div', { class: 'pb-add' }, el('h4', {}, 'Extras (add-ons)'),
      el('p', { class: 'pb-muted' }, opts.mode === 'owner' ? 'Need more? Ask for an extra; AZIZ confirms the price and switches it on.' : 'Prices are set in Add-on services. Owners can ask for these from their Plan page.'),
      el('table', {}, el('tbody', {}, ...addons.map((a) => el('tr', {}, el('td', {}, a.name), el('td', {}, a.type === 'amount' ? 'As quoted' : inr(a.price) + ADDON_PER[a.type]),
        el('td', {}, opts.mode === 'owner' && opts.onAddon && !opts.readOnlyView ? el('button', { type: 'button', onclick: () => opts.onAddon(a) }, 'Ask for this') : null)))))) : null;
    root.replaceChildren(...[cyc, el('div', { class: 'pb-grid' }, ...cards), addTable].filter(Boolean));
  };
  draw();
  root.getCycle = () => cycle; root.getSelected = () => selected;
  return root;
}
