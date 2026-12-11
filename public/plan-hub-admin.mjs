// Super Admin: Plan overview cards and one tab bar joining every plan screen (Phase 04, Rev 2).
// Read-only. It changes nothing; every card reads existing server functions and shows "not available" if one fails.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name)(data || {})).data;
const rs = (n) => '₹' + Math.round(Number(n) || 0).toLocaleString('en-IN');
// The 12 tabs of the Rev 2 spec, and the screen each one opens.
export const TABS = [
  ['Overview', '#/planhub'], ['Plans', '#/plans'], ['Feature Manager', '#/planregistry'], ['Limits', '#/plantools/limits'], ['Add-ons', '#/addons'], ['Discounts', '#/billing'],
  ['Trials', '#/trials'], ['School overrides', '#/features'], ['Subscriptions', '#/plantools/change'], ['History', '#/plans'], ['Publish', '#/plans'], ['Analytics', '#/analytics'],
];
const ROUTES = new Set(['planhub', 'plans', 'planregistry', 'plantools', 'addons', 'billing', 'trials', 'features', 'analytics', 'pricingrev', 'gst']);
const STYLE = '.ph-bar{display:flex;gap:.35rem;flex-wrap:wrap;margin:0 0 1rem;padding:.5rem;border:1px solid var(--line);border-radius:8px}.ph-bar a{padding:.35rem .7rem;border-radius:6px;text-decoration:none;color:inherit;font-size:.9rem}.ph-bar a:focus-visible,.ph-bar a:hover{outline:2px solid var(--gold,#c9a227)}.ph-bar a[aria-current=page]{background:var(--navy,#0b2447);color:#fff}'
  + '.ph-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:.75rem;margin:1rem 0}.ph-card{border:1px solid var(--line);border-radius:8px;padding:.8rem}.ph-card b{display:block;font-size:1.4rem}.ph-row{display:flex;gap:.5rem;flex-wrap:wrap;margin:.5rem 0}';

function currentKey() { const parts = location.hash.replace(/^#\//, '').split('/'); return parts[0] === 'plantools' ? '#/plantools/' + (parts[1] || 'change') : '#/' + parts[0]; }
export function barNode(h) {
  const here = currentKey();
  return h('nav', { class: 'ph-bar', 'aria-label': 'Plans and pricing sections', id: 'ph-bar' }, h('style', {}, STYLE),
    TABS.map(([label, href], i) => { const a = h('a', { href }, label); if (href === here && TABS.findIndex((t) => t[1] === here) === i) a.setAttribute('aria-current', 'page'); return a; }),
    (() => { const g = h('a', { href: '#/gst' }, 'GST and tax'); if (here === '#/gst') g.setAttribute('aria-current', 'page'); return g; })(),
    (() => { const a = h('a', { href: '#/pricingrev' }, 'Revenue report'); if (here === '#/pricingrev') a.setAttribute('aria-current', 'page'); return a; })());
}
<<<<<<< HEAD
<<<<<<< HEAD
// Puts the bar above every plan screen. Called once when Super Admin opens.
export function installPlanBar(h) {
=======
// Auto prices: type the monthly price and the other three cycles fill in by themselves (3 months about 3% off, 6 months 10% off, 12 months 2 months free).
// Every price still ends in 49 or 99, and you can overwrite any of them afterwards.
=======
// Auto prices: change the monthly price and the other three cycles move by the same percentage (a 60% rise in the monthly price raises them 60%).
// Each price is rounded so it ends in 49 or 99. You can still type over any of them afterwards.
>>>>>>> feat/aziz-one-mark1
const snap = (x) => (x < 100 ? Math.max(1, Math.round(x)) : Math.max(1, Math.round(x / 50) * 50 - 1));
export function autoPrices(monthly) {
  const m = Number(monthly); if (!Number.isFinite(m) || m <= 0) return null;
  return { quarterly: Math.min(snap(m * 2.9), Math.floor(m * 3)), halfYearly: Math.min(snap(m * 5.4), Math.floor(m * 6)), yearly: Math.min(snap(m * 10), Math.floor(m * 12)) };
}
export function scalePrices(base, monthly) {
  const m = Number(monthly); if (!Number.isFinite(m) || m <= 0) return null;
  const b = base || {}; const bm = Number(b.monthly);
  if (!(bm > 0) || !(Number(b.quarterly) > 0) || !(Number(b.halfYearly) > 0) || !(Number(b.yearly) > 0)) return autoPrices(m);
  const k = m / bm;
  return { quarterly: Math.min(snap(b.quarterly * k), Math.floor(m * 3)), halfYearly: Math.min(snap(b.halfYearly * k), Math.floor(m * 6)), yearly: Math.min(snap(b.yearly * k), Math.floor(m * 12)) };
}
const labelOf = (input) => ((input.closest('label') || {}).innerText || '').trim();
export function installAutoPrices() {
  if (installAutoPrices.done) return; installAutoPrices.done = true;
  const boxOf = (t) => t.closest('details') || t.closest('form') || t.closest('section') || document;
  const find = (box, re) => [...box.querySelectorAll('input[type=number]')].find((i) => re.test(labelOf(i)));
  const isMonthly = (t) => t && t.tagName === 'INPUT' && t.type === 'number' && /^Monthly price/i.test(labelOf(t));
  const bases = new WeakMap();
  // The prices as they are when you click into the monthly box. Every key you type is worked out from these, so nothing drifts.
  document.addEventListener('focusin', (e) => {
    const t = e.target; if (!isMonthly(t)) return; const box = boxOf(t);
    const v = (re) => { const el = find(box, re); return el ? Number(el.value) : 0; };
    bases.set(t, { monthly: Number(t.value), quarterly: v(/^Quarterly price/i), halfYearly: v(/^Half-yearly price/i), yearly: v(/^Yearly price/i) });
  }, true);
  document.addEventListener('input', (e) => {
    const t = e.target; if (!isMonthly(t)) return; const box = boxOf(t);
    const prices = scalePrices(bases.get(t), t.value); if (!prices) return;
    const set = (re, v) => { const el = find(box, re); if (el && el !== t) { el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } };
    set(/^Quarterly price/i, prices.quarterly); set(/^Half-yearly price/i, prices.halfYearly); set(/^Yearly price/i, prices.yearly);
  }, true);
}
// Puts the bar above every plan screen. Called once when Super Admin opens.
export function installPlanBar(h) {
  installAutoPrices();
>>>>>>> feat/aziz-one-mark1
  const box = document.getElementById('view'); if (!box || box.dataset.phWatch) return; box.dataset.phWatch = '1';
  const put = () => {
    const key = location.hash.replace(/^#\//, '').split('/')[0];
    const old = document.getElementById('ph-bar');
    if (!ROUTES.has(key)) { if (old) old.remove(); return; }
    if (old && old.parentNode === box && box.firstChild === old) return;
    if (old) old.remove();
    if (box.querySelector('.spin')) return; // wait until the screen has drawn
    box.insertBefore(barNode(h), box.firstChild);
  };
  new MutationObserver(put).observe(box, { childList: true });
  addEventListener('hashchange', () => setTimeout(put, 50));
}

export async function viewPlanHub({ h, show }) {
  const stuff = { plans: null, rev: null, cfg: null, feat: null, jobs: null };
  const jobs = [['plans', 'adminPlanList'], ['rev', 'adminRevenueAnalytics'], ['cfg', 'adminPlanConfigGet'], ['feat', 'adminFeatureDraftGet'], ['jobs', 'adminPlanOverviewJobs']];
  const out = h('div', {}); let q = ''; let state = 'all';
  show(h('div', {}, h('style', {}, STYLE), h('h2', {}, 'Plan overview'), h('p', { class: 'muted' }, 'Read-only summary. Open a tab above to change anything.'), out));
  out.replaceChildren(h('div', { class: 'muted' }, 'Loading...'));
  await Promise.all(jobs.map(async ([k, fn]) => { try { stuff[k] = await call(fn); } catch (e) { stuff[k] = null; } }));
  const na = 'not available';
  const plans = stuff.plans ? stuff.plans.items : null; const rev = stuff.rev;
  const drafts = (stuff.cfg ? (stuff.cfg.changes || []).length : 0) + (stuff.feat ? (stuff.feat.changed || []).length : 0);
  const card = (label, value, note) => h('div', { class: 'ph-card' }, h('span', { class: 'muted' }, label), h('b', {}, value), note ? h('span', { class: 'muted' }, note) : null);
  const draw = () => {
    const by = new Map(((rev && rev.byPlan) || []).map((r) => [String(r.plan), r]));
    const rows = (plans || []).filter((p) => (state === 'all' || (state === 'active') === p.active) && (!q || (p.name + ' ' + p.id).toLowerCase().includes(q.toLowerCase())));
    out.replaceChildren(
      h('div', { class: 'ph-cards' },
        card('Active plans', plans ? String(plans.filter((p) => p.active).length) : na, plans ? 'of ' + plans.length : ''),
        card('Subscribers', rev ? String((rev.payingSchools || 0) + ((rev.trial && rev.trial.inTrial) || 0)) : na, rev ? (rev.payingSchools || 0) + ' paying, ' + ((rev.trial && rev.trial.inTrial) || 0) + ' on trial' : ''),
        card('Monthly recurring revenue', rev ? rs(rev.mrr) : na, rev ? 'Yearly: ' + rs(rev.arr) : ''),
        card('Draft changes waiting', stuff.cfg || stuff.feat ? String(drafts) : na, 'Plans and feature plans, not published'),
        card('Failed background jobs', stuff.jobs ? String(stuff.jobs.failed) : na, stuff.jobs ? 'in the last ' + stuff.jobs.checked + ' runs' : '')),
      stuff.jobs && stuff.jobs.items.length ? h('p', { class: 'muted' }, 'Failed: ' + stuff.jobs.items.map((j) => j.id).join(', ')) : null,
      h('div', { class: 'ph-row' }, h('input', { type: 'search', placeholder: 'Search plans', maxlength: '40', 'aria-label': 'Search plans', value: q, oninput: (e) => { q = e.target.value; draw(); out.querySelector('input[type=search]').focus(); } }),
        h('select', { 'aria-label': 'Filter plans', onchange: (e) => { state = e.target.value; draw(); } }, [['all', 'All plans'], ['active', 'Active only'], ['off', 'Switched off']].map(([v, l]) => h('option', { value: v, selected: state === v }, l)))),
      h('table', { style: 'width:100%;border-collapse:collapse' }, h('thead', {}, h('tr', {}, ['Plan', 'Status', 'Monthly price', 'Schools', 'MRR'].map((t) => h('th', { style: 'text-align:left;padding:6px;border-bottom:1px solid var(--line)' }, t)))),
        h('tbody', {}, plans ? rows.map((p) => { const b = by.get(p.id); return h('tr', {}, [p.name, p.active ? 'Active' : 'Off', rs(p.monthlyPrice), b ? String(b.schools) : '0', b ? rs(b.mrr) : rs(0)].map((c) => h('td', { style: 'padding:6px;border-bottom:1px solid var(--line)' }, c))); }) : [h('tr', {}, h('td', { colspan: '5' }, 'Plans ' + na))])));
  };
  draw();
}
