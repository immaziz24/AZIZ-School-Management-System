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

// pricing-guard (four-plan Phase 05): stale = the latest prices could not be confirmed, so starting a plan is paused.
function draw(data, cycle, stale) {
  $('plan-cards').replaceChildren(...data.plans.map((p) => {
    const f = cardFacts(p, cycle);
    const row = p.cycles.find((c) => c.cycle === cycle);
    const link = f.link.replace('#signup', '&price=' + encodeURIComponent(row.price) + '#signup'); // the price the visitor saw; sign-up checks it again
    const best = p.id === data.recommended;
    return el('div', { class: 'card price' + (best ? ' feat' : '') },
      best && data.badge ? el('span', { class: 'tag' }, data.badge) : null,
      el('h3', {}, p.name), p.description ? el('p', {}, p.description) : null,
      el('div', { class: 'amt' }, el('span', {}, f.price), el('small', {}, f.per)),
      el('p', { class: 'sub' }, f.monthly), f.savings ? el('p', { class: 'sub gold' }, f.savings) : null,
      el('p', { class: 'sub' }, f.setup), el('p', { class: 'sub' }, f.firstYear),
      el('ul', {}, el('li', {}, 'Up to ' + p.studentLimit.toLocaleString('en-IN') + ' students'), el('li', {}, 'Up to ' + p.staffLimit + ' staff'), el('li', {}, storage(p.storageMb) + ' file storage'),
        p.featureCount ? el('li', {}, p.featureCount + ' features') : null, p.supportTier ? el('li', {}, p.supportTier + ' support') : null),
      stale ? el('span', { class: 'btn', role: 'link', 'aria-disabled': 'true', style: 'opacity:.5;cursor:not-allowed' }, 'Prices cannot be confirmed right now')
        : el('a', { class: 'btn' + (best ? ' gold-bg' : ''), href: link, 'aria-label': 'Start free trial with ' + p.name }, 'Start free trial'));
  }));
}

const table = (target, first, plans, rows) => target.replaceChildren(
  el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, first), ...plans.map((p) => el('th', { scope: 'col' }, p.name)))),
  el('tbody', {}, ...rows.map(([label, cell]) => el('tr', {}, el('th', { scope: 'row' }, label), ...plans.map((p) => el('td', {}, String(cell(p))))))));

const CACHE = 'aziz-pricing-last'; const MAX_AGE = 7 * 86400000; const REFRESH_MS = 60000;
// Gets the published plans. If the server cannot be reached, returns the last release this browser confirmed (never invented prices),
// marked stale, for at most 7 days. An empty release clears the saved copy.
export async function load(fetchFn = fetch, store = (typeof localStorage !== 'undefined' ? localStorage : null), now = Date.now()) {
  try {
    const response = await fetchFn(URL_PLANS, { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: '{"data":{}}' });
    if (!response.ok) throw new Error('status ' + response.status);
    const data = (await response.json()).result;
    if (!data || !Array.isArray(data.plans)) throw new Error('bad answer');
    try { if (store) { if (data.plans.length) store.setItem(CACHE, JSON.stringify({ at: now, data })); else store.removeItem(CACHE); } } catch { /* private mode */ }
    return { data, stale: false, at: now };
  } catch {
    try { const c = store ? JSON.parse(store.getItem(CACHE) || 'null') : null; if (c && c.data && Array.isArray(c.data.plans) && c.data.plans.length && now - c.at < MAX_AGE && now >= c.at) return { data: c.data, stale: true, at: c.at }; } catch { /* none */ }
    return { data: null, stale: false, at: now };
  }
}

async function start() {
  let shown = ''; let wired = false;
  const render = (res) => {
    const data = res.data; const status = $('plan-status');
    if (!data || !data.plans.length) {
      status.hidden = false; status.replaceChildren('Our plans are being updated. ', el('a', { href: '/contact' }, 'Contact us'), ' for prices, or ', el('a', { href: '/app#signup' }, 'start your free trial'), '.');
      $('cycles').hidden = true; $('plan-note').hidden = true; $('compare').hidden = true; $('plan-cards').replaceChildren(); return;
    }
    const plans = data.plans;
    if (res.stale) {
      status.hidden = false;
      status.replaceChildren('We could not reach the latest prices. These were last confirmed on ' + new Date(res.at).toLocaleDateString('en-IN') + '. Starting a plan is paused until the prices can be confirmed. ', el('button', { type: 'button', class: 'btn', onclick: () => refresh(true) }, 'Check again'));
    } else status.hidden = true;
    $('cycles').hidden = false; $('plan-note').hidden = false; $('compare').hidden = false;
    if (!wired) { wired = true; $('cycles').addEventListener('change', (e) => draw(last.data, e.target.value, last.stale)); }
    draw(data, $('cycles').querySelector('input:checked').value, res.stale);
    table($('compare-table'), 'What you get', plans, [
      ['Students', (p) => p.studentLimit.toLocaleString('en-IN')], ['Staff', (p) => p.staffLimit], ['File storage', (p) => storage(p.storageMb)],
      ['Student and parent logins', (p) => (p.portals ? 'Included' : 'Not included')], ['Support', (p) => p.supportTier || '-'],
      ['First reply', (p) => p.responseTime || '-'], ['Setup includes', (p) => p.setupServices || '-'],
    ]);
    if ((data.features || []).length) {
      $('feature-box').hidden = false;
      table($('feature-table'), 'Feature', plans, data.features.map((f) => [f.name, (p) => (RANK.indexOf(p.id) >= RANK.indexOf(f.from) ? '\u2726' : '\u2014')]));
    }
  };
  let last = { data: null, stale: false };
  const refresh = async (force) => {
    const res = await load(); const sig = JSON.stringify(res.data) + '|' + res.stale;
    if (force || sig !== shown) { shown = sig; last = res; render(res); }
  };
  await refresh(true);
  // An open page follows a publish within a minute: it asks again every 60 seconds while visible, and when the tab comes back.
  setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh(false); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(false); });
}
if (typeof document !== 'undefined') start();
