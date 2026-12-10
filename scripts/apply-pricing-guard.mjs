// Four-plan Phase 05: makes the public pricing page and sign-up safe when prices change or the server cannot be reached.
// Edits public/site/pricing.js, public/site/pricing.html, public/platform.mjs and functions/plancfg.js in place (keeps line endings).
// Safe to re-run. Nothing is published and no price changes. Needs a Functions deploy (schoolPlanChoose) and a merge to main to go live.
import fs from 'node:fs';
const patch = (file, marker, fn) => {
  let raw = fs.readFileSync(file, 'utf8'); if (raw.includes(marker)) return console.log('already done: ' + file);
  const crlf = raw.includes('\r\n'); const s = raw.replace(/\r\n/g, '\n'); const out = fn(s);
  fs.writeFileSync(file, crlf ? out.replace(/\n/g, '\r\n') : out); console.log('edited: ' + file);
};
const once = (s, a, b) => { const i = s.indexOf(a); if (i < 0 || s.indexOf(a, i + 1) >= 0) throw new Error('not found exactly once: ' + a.slice(0, 60)); return s.replace(a, () => b); };

patch('public/site/pricing.js', 'pricing-guard', (s0) => {
  let s = s0;
  s = once(s, 'function draw(data, cycle) {', "// pricing-guard (four-plan Phase 05): stale = the latest prices could not be confirmed, so starting a plan is paused.\nfunction draw(data, cycle, stale) {");
  s = once(s, "    const f = cardFacts(p, cycle);\n", "    const f = cardFacts(p, cycle);\n    const row = p.cycles.find((c) => c.cycle === cycle);\n    const link = f.link.replace('#signup', '&price=' + encodeURIComponent(row.price) + '#signup'); // the price the visitor saw; sign-up checks it again\n");
  s = once(s, "      el('a', { class: 'btn' + (best ? ' gold-bg' : ''), href: f.link, 'aria-label': 'Start free trial with ' + p.name }, 'Start free trial'));",
    "      stale ? el('span', { class: 'btn', role: 'link', 'aria-disabled': 'true', style: 'opacity:.5;cursor:not-allowed' }, 'Prices cannot be confirmed right now')\n        : el('a', { class: 'btn' + (best ? ' gold-bg' : ''), href: link, 'aria-label': 'Start free trial with ' + p.name }, 'Start free trial'));");
  const a = s.indexOf('async function start() {'); const b = s.indexOf("if (typeof document !== 'undefined') start();");
  if (a < 0 || b < a) throw new Error('start() not found');
  const fresh = `const CACHE = 'aziz-pricing-last'; const MAX_AGE = 7 * 86400000; const REFRESH_MS = 60000;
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
      table($('feature-table'), 'Feature', plans, data.features.map((f) => [f.name, (p) => (RANK.indexOf(p.id) >= RANK.indexOf(f.from) ? '\\u2726' : '\\u2014')]));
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
`;
  s = s.slice(0, a) + fresh + s.slice(b);
  return s;
});

patch('public/site/pricing.html', '/pricing.js?v=p5-1', (s) => once(s, '/pricing.js?v=p4-1', '/pricing.js?v=p5-1')); // the host keeps pricing.js for 7 days, so the version must change

patch('public/platform.mjs', 'priceState', (s0) => {
  let s = s0;
  const anchor = 'async function rememberPick(schoolId) {\n  if (!hasPick) return;\n';
  s = once(s, anchor, `// Four-plan Phase 05: the price the visitor saw travels in the address. It is checked against the published price again here; if it
// changed, the visitor must accept the new price before the school is created. If it cannot be checked, the plan is not recorded.
const shownPrice = Number(new URLSearchParams(location.search).get('price') || '');
let priceState = hasPick && shownPrice > 0 ? 'checking' : 'none'; let confirmedPrice = shownPrice;
const priceBox = document.createElement('label'); const priceTick = document.createElement('input'); priceTick.type = 'checkbox'; const priceText = document.createElement('span');
priceBox.hidden = true; priceBox.append(priceTick, ' ', priceText); signup.form.prepend(priceBox);
if (priceState === 'checking') {
  (async () => {
    try {
      const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
      const view = (await httpsCallable(getFunctions(app, 'asia-south1'), 'publicPlans', { timeout: 8000 })({})).data;
      const row = ((view.plans || []).find((p) => p.id === picked.planId) || { cycles: [] }).cycles.find((c) => c.cycle === picked.cycle);
      if (!row) { priceState = 'unknown'; return; }
      if (Number(row.price) === shownPrice) { priceState = 'ok'; return; }
      priceState = 'changed'; confirmedPrice = Number(row.price);
      priceText.textContent = 'The price changed since you looked: it is now \\u20b9' + Number(row.price).toLocaleString('en-IN') + ' per ' + picked.cycle.toLowerCase() + ' cycle (you saw \\u20b9' + shownPrice.toLocaleString('en-IN') + '). Tick to accept the new price.';
      priceBox.hidden = false;
    } catch { priceState = 'unknown'; }
  })();
}
async function rememberPick(schoolId) {
  if (!hasPick || priceState === 'unknown' || priceState === 'checking') return; // price not confirmed: the school is made, the plan is chosen later
`);
  s = once(s, "})({ schoolId, ...picked });", "})({ schoolId, ...picked, ...(priceState === 'ok' || priceState === 'changed' ? { expectedPrice: confirmedPrice } : {}) });");
  s = once(s, "signup.form.addEventListener('submit', async (event) => {\n  event.preventDefault();\n", "signup.form.addEventListener('submit', async (event) => {\n  event.preventDefault();\n  if (priceState === 'changed' && !priceTick.checked) { signup.status.textContent = 'The price changed. Tick the box at the top of the form to accept the new price, or go back to the pricing page.'; return; }\n");
  return s;
});

patch('functions/plancfg.js', 'expectedPrice', (s) => once(s, "      const record = { planId, cycleMonths:", "      // Four-plan Phase 05: if the visitor confirmed a price, the server only records the plan when it is still that price.\n      if (data && data.expectedPrice !== undefined && Number(data.expectedPrice) !== quote.recurringMinor / 100) throw new HttpsError('failed-precondition', 'The price changed to Rs ' + (quote.recurringMinor / 100) + '. Open the pricing page again to confirm it.');\n      const record = { planId, cycleMonths:"));
