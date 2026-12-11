// The public pricing page. Plans come from the server (the published version only). All text is shown as plain text.
const URL_PLANS = 'https://asia-south1-aziz-school-management-system.cloudfunctions.net/publicPlans';
const PER = { Monthly: 'month', Quarterly: '3 months', 'Half-yearly': '6 months', Yearly: 'year' };
const MONTHS = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Yearly: 12 };
const RANK = ['light', 'starter', 'elite', 'growth'];

export const rupees = (n) => '\u20b9' + Number(n || 0).toLocaleString('en-IN');
export const storage = (mb) => (mb >= 1024 ? Math.round(mb / 102.4) / 10 + ' GB' : mb + ' MB');
// What a card says for one billing cycle.
export function cardFacts(plan, cycle) {
  const row = plan.cycles.find((c) => c.cycle === cycle);
  return {
    price: rupees(row.price), per: ' / ' + PER[cycle],
    monthly: MONTHS[cycle] === 1 ? 'Billed every month' : 'Works out to ' + rupees(Math.round(row.price / MONTHS[cycle])) + ' a month',
    savings: row.savings > 0 ? 'You save ' + rupees(row.savings) + ' against monthly' : '',
    setup: 'Setup fee ' + rupees(plan.setupFee) + ', one time',
    firstYear: 'First year with setup: ' + rupees(row.firstYear),
    link: '/app?plan=' + plan.id + '&cycle=' + encodeURIComponent(cycle) + '#signup',
  };
}

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children.filter((c) => c !== null && c !== ''));
  return node;
};
const $ = (id) => document.getElementById(id);

function draw(data, cycle) {
  $('plan-cards').replaceChildren(...data.plans.map((p) => {
    const f = cardFacts(p, cycle);
    const best = p.id === data.recommended;
    return el('div', { class: 'card price' + (best ? ' feat' : '') },
      best && data.badge ? el('span', { class: 'tag' }, data.badge) : null,
      el('h3', {}, p.name), p.description ? el('p', {}, p.description) : null,
      el('div', { class: 'amt' }, el('span', {}, f.price), el('small', {}, f.per)),
      el('p', { class: 'sub' }, f.monthly), f.savings ? el('p', { class: 'sub gold' }, f.savings) : null,
      el('p', { class: 'sub' }, f.setup), el('p', { class: 'sub' }, f.firstYear),
      el('ul', {}, el('li', {}, 'Up to ' + p.studentLimit.toLocaleString('en-IN') + ' students'), el('li', {}, 'Up to ' + p.staffLimit + ' staff'), el('li', {}, storage(p.storageMb) + ' file storage'),
        p.featureCount ? el('li', {}, p.featureCount + ' features') : null, p.supportTier ? el('li', {}, p.supportTier + ' support') : null),
      el('a', { class: 'btn' + (best ? ' gold-bg' : ''), href: f.link, 'aria-label': 'Start free trial with ' + p.name }, 'Start free trial'));
  }));
}

const table = (target, first, plans, rows) => target.replaceChildren(
  el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, first), ...plans.map((p) => el('th', { scope: 'col' }, p.name)))),
  el('tbody', {}, ...rows.map(([label, cell]) => el('tr', {}, el('th', { scope: 'row' }, label), ...plans.map((p) => el('td', {}, String(cell(p))))))));

async function start() {
  let data;
  try {
    const response = await fetch(URL_PLANS, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"data":{}}' });
    if (!response.ok) throw new Error('status ' + response.status);
    data = (await response.json()).result;
  } catch { data = null; }
  if (!data || !data.plans.length) {
    $('plan-status').replaceChildren('Our plans are being updated. ', el('a', { href: '/contact' }, 'Contact us'), ' for prices, or ', el('a', { href: '/app#signup' }, 'start your free trial'), '.');
    return;
  }
  const plans = data.plans;
  $('plan-status').hidden = true; $('cycles').hidden = false; $('plan-note').hidden = false; $('compare').hidden = false;
  $('cycles').addEventListener('change', (e) => draw(data, e.target.value));
  draw(data, $('cycles').querySelector('input:checked').value);
  table($('compare-table'), 'What you get', plans, [
    ['Students', (p) => p.studentLimit.toLocaleString('en-IN')], ['Staff', (p) => p.staffLimit], ['File storage', (p) => storage(p.storageMb)],
    ['Student and parent logins', (p) => (p.portals ? 'Included' : 'Not included')], ['Support', (p) => p.supportTier || '-'],
    ['First reply', (p) => p.responseTime || '-'], ['Setup includes', (p) => p.setupServices || '-'],
  ]);
  if (data.features.length) {
    $('feature-box').hidden = false;
    table($('feature-table'), 'Feature', plans, data.features.map((f) => [f.name, (p) => (RANK.indexOf(p.id) >= RANK.indexOf(f.from) ? '\u2726' : '\u2014')]));
  }
}
if (typeof document !== 'undefined') start();
