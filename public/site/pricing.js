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

// feature-compare (four-plan Phase 05b): every feature grouped by category, with the plans that include it.
const CAT_TEXT = {
  A: 'Your public school website, notices, gallery and enquiry forms.',
  B: 'Sign-in, roles and who is allowed to see and change what.',
  C: 'Classes, subjects, timetables and the academic year.',
  D: 'Student and staff records, admissions and documents.',
  E: 'Daily attendance, leave and day-to-day school operations.',
  F: 'Exams, marks, report cards and result publication.',
  G: 'Fee collection, receipts, documents and school finance.',
  H: 'Parent and student portals, messages and reports.',
  I: 'Your school website address, domain and set-up.',
  J: 'Plans, billing, invoices and subscription controls.',
  K: 'Extra tools that make school life easier.',
  L: 'Reliability, privacy, backups and support.',
  M: 'Advanced platform controls for larger schools.',
  N: 'Advanced tools for running school operations.',
  O: 'Smart attendance methods and staff workforce tools.',
  P: 'Library and digital learning.',
  Q: 'School administration and HR.',
  R: 'Finance tools and a better parent experience.',
  S: 'Premium insights for school leaders.',
  T: 'Cloud file storage for your school.',
};
export function groupFeatures(features) {
  const groups = new Map();
  for (const f of features || []) {
    const code = f.cat || '~';
    if (!groups.has(code)) groups.set(code, { code, name: f.category || 'Other features', items: [] });
    groups.get(code).items.push(f);
  }
  return [...groups.values()].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)).map((g) => ({ ...g, items: g.items.slice().sort((a, b) => a.id - b.id) }));
}
export const included = (f, planId) => RANK.indexOf(planId) >= RANK.indexOf(f.from);
export const countIn = (items, planId) => items.filter((f) => included(f, planId)).length;
const FC_STYLE = '.fc{margin-top:18px}.fc-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:14px 0}.fc-bar input[type=search]{flex:1 1 220px;min-width:180px;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.05);color:inherit;font:inherit}.fc-bar button{padding:8px 12px;border-radius:999px;border:1px solid rgba(255,255,255,.22);background:transparent;color:inherit;font:inherit;cursor:pointer}.fc-bar button[aria-pressed=true]{background:rgba(212,175,55,.22);border-color:rgba(212,175,55,.7)}.fc-legend{font-size:.9em;opacity:.8;margin:6px 0}.fc-cat{border:1px solid rgba(255,255,255,.12);border-radius:14px;margin:0 0 12px;padding:0 14px}.fc-cat>summary{cursor:pointer;padding:14px 0}.fc-name{font-weight:600}.fc-count{opacity:.75;margin-left:8px;font-size:.9em}.fc-desc{margin:0 0 8px;opacity:.8;font-size:.95em}.fc-cat table{margin-bottom:12px}.fc-id{display:block;font-size:.78em;opacity:.6;font-weight:400}.fc-yes{color:#d4af37;font-weight:700}.fc-no{opacity:.4}.fc-sum td,.fc-sum th{white-space:nowrap}.fc-empty{opacity:.8;padding:12px 0}';
function drawFeatures(data, plans) {
  const box = $('feature-box'); const list = data.features; const groups = groupFeatures(list);
  box.hidden = false; box.open = true;
  const head = box.querySelector('summary'); if (head) head.textContent = 'All ' + list.length + ' features, by category';
  if (!document.getElementById('fc-style')) document.head.append(el('style', { id: 'fc-style' }, FC_STYLE));
  const flat = box.querySelector('.scroll'); if (flat) flat.hidden = true;
  const old = box.querySelector('.fc'); if (old) old.remove();
  const nameOf = (id) => { const p = plans.find((x) => x.id === id); return p ? p.name : id.charAt(0).toUpperCase() + id.slice(1); };
  const titleOf = (g) => (g.code === '~' ? g.name : g.code + ' \u00b7 ' + g.name);
  const root = el('div', { class: 'fc' });
  const over = el('table', { class: 'cmp fc-sum' });
  table(over, 'Features included', plans, [...groups.map((g) => [titleOf(g), (p) => countIn(g.items, p.id) + ' of ' + g.items.length]), ['All features', (p) => countIn(list, p.id) + ' of ' + list.length]]);
  const state = { q: '', plan: 'all' };
  const search = el('input', { type: 'search', placeholder: 'Search the features', 'aria-label': 'Search the features' });
  const planBtns = [['all', 'All features'], ...plans.map((p) => [p.id, 'Included in ' + p.name])].map(([id, label]) => { const b = el('button', { type: 'button', 'aria-pressed': id === 'all' ? 'true' : 'false' }, label); b.addEventListener('click', () => { state.plan = id; planBtns.forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); apply(); }); return b; });
  const openAll = el('button', { type: 'button' }, 'Open all'); const closeAll = el('button', { type: 'button' }, 'Close all');
  const cats = groups.map((g) => {
    const rows = g.items.map((f) => ({ f, tr: el('tr', {}, el('th', { scope: 'row' }, f.name, el('span', { class: 'fc-id' }, 'Feature ' + String(f.id).padStart(3, '0') + ' \u00b7 starts at ' + nameOf(f.from))),
      ...plans.map((p) => (included(f, p.id) ? el('td', { 'aria-label': 'Included' }, el('span', { class: 'fc-yes' }, '\u2713')) : el('td', { 'aria-label': 'Not included' }, el('span', { class: 'fc-no' }, '\u2014'))))) }));
    const tbl = el('table', { class: 'cmp' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Feature'), ...plans.map((p) => el('th', { scope: 'col' }, p.name)))), el('tbody', {}, ...rows.map((r) => r.tr)));
    const count = el('span', { class: 'fc-count' });
    const det = el('details', { class: 'fc-cat', open: '' }, el('summary', {}, el('span', { class: 'fc-name' }, titleOf(g)), count),
      CAT_TEXT[g.code] ? el('p', { class: 'fc-desc' }, CAT_TEXT[g.code]) : null, el('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': titleOf(g) }, tbl));
    return { g, rows, det, count };
  });
  const empty = el('p', { class: 'fc-empty' }, 'No feature matches. Clear the search or choose another plan.'); empty.hidden = true;
  const apply = () => {
    const q = state.q.trim().toLowerCase(); let shown = 0;
    for (const c of cats) {
      let n = 0;
      for (const r of c.rows) { const ok = (!q || r.f.name.toLowerCase().includes(q) || String(r.f.id) === q.replace(/^0+/, '')) && (state.plan === 'all' || included(r.f, state.plan)); r.tr.hidden = !ok; if (ok) n += 1; }
      c.det.hidden = n === 0; c.count.textContent = n === c.rows.length ? n + ' features' : n + ' of ' + c.rows.length + ' shown'; shown += n;
      if (q && n) c.det.open = true;
    }
    empty.hidden = shown > 0;
  };
  search.addEventListener('input', () => { state.q = search.value; apply(); });
  openAll.addEventListener('click', () => cats.forEach((c) => { c.det.open = true; })); closeAll.addEventListener('click', () => cats.forEach((c) => { c.det.open = false; }));
  root.append(el('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Features in each plan, by category' }, over),
    el('p', { class: 'fc-legend' }, '\u2713 included in the plan \u00b7 \u2014 not included. Each plan also includes everything in the plan before it.'),
    el('div', { class: 'fc-bar' }, search, ...planBtns, openAll, closeAll), ...cats.map((c) => c.det), empty);
  box.append(root); apply();
}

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
    if ((data.features || []).length) drawFeatures(data, plans); else $('feature-box').hidden = true;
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
