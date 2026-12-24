// The public pricing page. Plans come from the server (the published version only). All text is shown as plain text.
// pricing-guard (four-plan Phase 05) and feature-compare (Phase 05b) are kept; redesign v2 adds the premium layout.
const URL_PLANS = 'https://asia-south1-aziz-school-management-system.cloudfunctions.net/publicPlans';
const PER = { Monthly: 'month', Quarterly: '3 months', 'Half-yearly': '6 months', Yearly: 'year' };
const MONTHS = { Monthly: 1, Quarterly: 3, 'Half-yearly': 6, Yearly: 12 };
const RANK = ['light', 'starter', 'elite', 'growth'];

export const rupees = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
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
    link: '/contact?topic=demo&plan=' + plan.id + '&cycle=' + encodeURIComponent(cycle),
  };
}

const el = (tag, attrs = {}, ...children) => {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  node.append(...children.filter((c) => c !== null && c !== ''));
  return node;
};
const $ = (id) => document.getElementById(id);
const SVGNS = 'http://www.w3.org/2000/svg';
const ICON = {
  globe: 'M12 3a9 9 0 100 18 9 9 0 000-18zm0 0c2.5 2.4 3.8 5.4 3.8 9s-1.3 6.6-3.8 9m0-18C9.5 5.4 8.2 8.4 8.2 12s1.3 6.6 3.8 9M3.5 9h17M3.5 15h17',
  lock: 'M6 11V8a6 6 0 0112 0v3M5 11h14v10H5z', book: 'M5 4h11a3 3 0 013 3v13H8a3 3 0 01-3-3zM5 17a3 3 0 013-3h11', people: 'M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zm-6 9a6 6 0 0112 0M17 11a3 3 0 100-6M21 20a5 5 0 00-4-4.9',
  cal: 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5', doc: 'M7 3h8l4 4v14H7zM14 3v5h5M10 13h6M10 17h6', card: 'M3 6h18v12H3zM3 10h18M7 15h3', chat: 'M4 5h16v11H9l-5 4z',
  shield: 'M12 3l8 3v6c0 5-3.4 8-8 9-4.6-1-8-4-8-9V6z', chart: 'M4 20V4M4 20h16M8 16v-5M13 16V8M18 16v-9', cloud: 'M7 18a4 4 0 010-8 5.5 5.5 0 0110.6 1.5A3.3 3.3 0 0117 18z', spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z',
};
const svg = (name) => { const s = document.createElementNS(SVGNS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'ic'); const p = document.createElementNS(SVGNS, 'path'); p.setAttribute('d', ICON[name] || ICON.spark); s.append(p); return s; };
const CAT_ICON = { A: 'globe', B: 'lock', C: 'book', D: 'people', E: 'cal', F: 'doc', G: 'card', H: 'chat', I: 'globe', J: 'card', K: 'spark', L: 'shield', M: 'shield', N: 'spark', O: 'cal', P: 'book', Q: 'people', R: 'card', S: 'chart', T: 'cloud' };

// Customer-friendly names. The technical definition stays in the registry; this is display only. Ids without an entry show the registry name.
const FRIENDLY = {
  9: 'Search-friendly, mobile-friendly school website', 10: 'Secure account login', 14: 'Safe passwords, reset and automatic sign-out', 42: 'Teachers enter marks only for their own classes',
  43: 'Easy and accurate marks entry', 44: 'Automatic totals, percentages and grades', 45: 'Principal review and approval of results', 46: 'Results reach families only after you publish them',
  50: 'Download and print school documents', 65: 'Automated school account setup', 66: 'Automatic school website creation', 99: 'Your own school web address, reserved for you',
  100: 'Domain checks and automatic security certificates', 102: 'Reliable background processing', 108: 'Protection against abuse and overload', 127: 'Cloud storage management',
  157: 'Advanced storage billing and usage controls', 41: 'Subject-wise maximum and pass marks', 36: 'No duplicate attendance for the same class and day', 37: 'Attendance corrections with a clear audit trail',
  55: 'Financial summaries and exports', 62: 'Dashboard summaries and reports', 33: 'Class-wise daily attendance',
};
const nameOf = (f) => FRIENDLY[f.id] || f.name;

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
const FC_STYLE = '';

// The plan that first includes a topic: the earliest plan among the features whose name matches. Read from the live feature list, never typed in.
const TOPICS = [
  ['Professional school website', /homepage/i], ['Student management', /student profile/i], ['Attendance management', /daily student attendance/i], ['Fees and payment records', /fee heads/i],
  ['Examination management', /exam creation/i], ['Student portal', /student dashboard/i], ['Parent portal', /parent dashboard/i], ['Homework and study materials', /homework/i],
  ['Advanced reporting', /configurable reports|performance reports/i], ['Custom domain mapping', /custom domain/i], ['Online fee payments', /payment gateway/i], ['Online exam engine', /online examination/i],
  ['Support ticket system', /support ticket/i], ['Biometric staff attendance', /biometric/i], ['Attendance-to-payroll reconciliation', /payroll/i], ['Predictive attendance insights', /predictive attendance/i],
];
const tierOf = (features, re) => { let best = -1; for (const f of features) if (re.test(f.name)) { const r = RANK.indexOf(f.from); if (best < 0 || r < best) best = r; } return best; };
const topicTier = (features, label) => tierOf(features, TOPICS.find((t) => t[0] === label)[1]);

const POSITION = { light: 'Essential tools for small and emerging schools.', starter: 'Build a connected digital school.', elite: 'The complete digital school experience.', growth: 'Built for ambitious institutions.' };
// Schools are registered by the AZIZ team (Batch 1), so a plan card asks for a demo; the plan and cycle travel along for the team.
const trialLink = (p, cycle) => '/contact?topic=demo&plan=' + p.id + '&cycle=' + encodeURIComponent(cycle);

// pricing-guard (four-plan Phase 05): stale = the latest prices could not be confirmed, so starting a plan is paused.
function draw(data, cycle, stale) {
  const feats = data.features || [];
  $('plan-cards').replaceChildren(...data.plans.map((p, i) => {
    const row = p.cycles.find((c) => c.cycle === cycle);
    const best = p.id === data.recommended;
    const monthlyEq = Math.round(row.price / MONTHS[cycle]);
    const fresh = feats.length ? TOPICS.filter((t) => topicTier(feats, t[0]) === RANK.indexOf(p.id)).slice(0, 5).map((t) => t[0]) : [];
    const prev = i > 0 ? data.plans[i - 1].name : '';
    return el('article', { class: 'pc' + (best ? ' pc-best' : '') },
      best && data.badge ? el('span', { class: 'pc-tag' }, data.badge) : null,
      el('h3', {}, p.name), el('p', { class: 'pc-pos' }, p.description || POSITION[p.id] || ''),
      el('div', { class: 'pc-price' }, el('span', { class: 'pc-amt' }, rupees(monthlyEq)), el('span', { class: 'pc-per' }, ' / month')),
      el('p', { class: 'pc-bill' }, MONTHS[cycle] === 1 ? 'Billed every month' : 'Billed ' + rupees(row.price) + ' every ' + PER[cycle]),
      el('p', { class: 'pc-save' }, row.savings > 0 ? 'You save ' + rupees(row.savings) + ' against monthly' : ' '),
      el('ul', { class: 'pc-cap' }, el('li', {}, el('b', {}, p.studentLimit.toLocaleString('en-IN')), ' students'), el('li', {}, el('b', {}, String(p.staffLimit)), ' staff'), el('li', {}, el('b', {}, storage(p.storageMb)), ' cloud storage')),
      el('ul', { class: 'pc-feat' }, prev ? el('li', { class: 'pc-all' }, 'Everything in ' + prev) : null, ...fresh.map((t) => el('li', {}, t)),
        p.featureCount ? el('li', { class: 'pc-total' }, p.featureCount + ' features in total') : null, p.supportTier ? el('li', {}, p.supportTier + ' support') : null),
      stale ? el('span', { class: 'btn pc-cta', role: 'link', 'aria-disabled': 'true', style: 'opacity:.5;cursor:not-allowed' }, 'Prices cannot be confirmed right now')
        : el('a', { class: 'btn pc-cta' + (best ? ' gold-bg' : ''), href: trialLink(p, cycle, row), 'aria-label': 'Book a demo for the ' + p.name + ' plan' }, 'Book a demo'),
      el('a', { class: 'pc-more', href: '#features' }, 'Explore features'));
  }));
  const rec = data.plans.find((p) => p.id === data.recommended) || data.plans[0]; const rrow = rec.cycles.find((c) => c.cycle === cycle);
  const bar = $('sticky-cta'); if (bar) { bar.replaceChildren(el('span', {}, rec.name + ' from ' + rupees(Math.round(rrow.price / MONTHS[cycle])) + ' / month'), stale ? el('span', {}) : el('a', { class: 'btn gold-bg', href: trialLink(rec, cycle, rrow) }, 'Book a demo')); }
}

// The onboarding and implementation fee, plan by plan, and the whole first-year cost, before anyone commits.
function drawOnboarding(data) {
  const body = $('onb-body'); const plans = data.plans;
  const head = el('tr', {}, el('th', { scope: 'col' }, 'Plan'), el('th', { scope: 'col' }, 'Onboarding & implementation (one time)'), ...Object.keys(MONTHS).map((c) => el('th', { scope: 'col' }, 'First ' + (MONTHS[c] === 1 ? 'month' : MONTHS[c] === 12 ? 'year' : MONTHS[c] + ' months') + ' billed')));
  const rows = plans.map((p) => el('tr', {}, el('th', { scope: 'row' }, p.name), el('td', {}, rupees(p.setupFee)), ...Object.keys(MONTHS).map((c) => { const r = p.cycles.find((x) => x.cycle === c); return el('td', {}, r ? rupees(r.price + p.setupFee) : '-'); })));
  const services = plans.filter((p) => p.setupServices).map((p) => el('li', {}, el('b', {}, p.name + ': '), p.setupServices));
  body.replaceChildren(
    el('p', {}, 'A separate one-time onboarding and implementation fee applies when you activate a paid subscription. It is shown here, and again when you choose a plan and before you pay.'),
    el('div', { class: 'scroll', tabindex: '0', role: 'region', 'aria-label': 'Onboarding and first payment by plan' }, el('table', { class: 'cmp' }, el('thead', {}, head), el('tbody', {}, ...rows))),
    el('h3', {}, 'What professional onboarding covers'),
    el('ul', { class: 'onb-list' }, ...[['Website configuration', 'Your school website is set up for you.'], ['Branding and customization', 'Your logo and school identity.'], ['Data migration', 'Existing student, staff and academic records, within the scope of your plan.'], ['Academic configuration', 'Classes, subjects, fees and permissions.'], ['Staff training', 'Training for your authorised staff.'], ['Implementation services', 'Guided preparation for launch.']].map(([a, b]) => el('li', {}, el('b', {}, a + ': '), b))),
    services.length ? el('ul', { class: 'onb-list' }, ...services) : null,
    el('h3', {}, 'Renewals'), el('p', {}, 'The onboarding fee is paid once and is not part of renewals. Prices are in Indian rupees. GST is not charged at present.'),
    el('p', { class: 'note' }, 'The onboarding fee is refunded in full if you ask within 7 days of paying and setup has not started. A subscription period that has started is not refunded; you can cancel any time before renewal. Details: refund & cancellation policy (/refund-policy).'));
}

// The plan finder: the cheapest plan that fits, worked out from the live plans and feature list.
function drawCalc(data) {
  const feats = data.features || []; const plans = data.plans; const out = $('calc-out');
  const num = (id) => Math.max(0, Number($(id).value) || 0);
  const run = () => {
    const students = num('calc-students'); const staff = num('calc-staff'); const mb = num('calc-gb') * 1024;
    const need = { portals: $('calc-portals').checked, adv: $('calc-adv').checked, dom: $('calc-dom').checked };
    const ok = plans.filter((p) => p.studentLimit >= students && p.staffLimit >= staff && p.storageMb >= mb && (!need.portals || p.portals)
      && (!need.adv || (feats.length && RANK.indexOf(p.id) >= topicTier(feats, 'Advanced reporting') && topicTier(feats, 'Advanced reporting') >= 0))
      && (!need.dom || (feats.length && RANK.indexOf(p.id) >= topicTier(feats, 'Custom domain mapping') && topicTier(feats, 'Custom domain mapping') >= 0)));
    const price = (p) => (p.cycles.find((c) => c.cycle === 'Monthly') || p.cycles[0]).price;
    ok.sort((a, b) => price(a) - price(b));
    if (!ok.length) { out.replaceChildren(el('h3', {}, 'Let us build a quotation for you'), el('p', {}, 'Your requirements are above what the plans offer. Tell us what you need and we will prepare a custom quotation.'), el('a', { class: 'btn gold-bg', href: '/contact' }, 'Request a quotation')); return; }
    const p = ok[0]; const per = students > 0 ? price(p) / students : price(p) / p.studentLimit; const row = p.cycles.find((c) => c.cycle === 'Monthly') || p.cycles[0];
    out.replaceChildren(el('span', { class: 'eyebrow' }, 'Recommended'), el('h3', {}, p.name),
      el('p', { class: 'calc-price' }, el('b', {}, rupees(price(p))), ' / month'),
      el('ul', {}, el('li', {}, 'Up to ' + p.studentLimit.toLocaleString('en-IN') + ' students'), el('li', {}, 'Up to ' + p.staffLimit + ' staff'), el('li', {}, storage(p.storageMb) + ' cloud storage'), el('li', {}, 'About ' + rupees(Math.round(per * 10) / 10) + ' per student per month' + (students > 0 ? '' : ' at full capacity'))),
      el('a', { class: 'btn gold-bg', href: trialLink(p, 'Monthly', row) }, 'Book a demo'),
      el('p', { class: 'note' }, 'Onboarding is charged separately. See the full cost breakdown above.'));
  };
  for (const id of ['calc-students', 'calc-staff', 'calc-gb', 'calc-portals', 'calc-adv', 'calc-dom']) { $(id).oninput = run; $(id).onchange = run; }
  run();
}

const table = (target, first, plans, rows) => target.replaceChildren(
  el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, first), ...plans.map((p) => el('th', { scope: 'col', class: p.rec ? 'rec' : '' }, p.name)))),
  el('tbody', {}, ...rows.map(([label, cell]) => el('tr', {}, el('th', { scope: 'row' }, label), ...plans.map((p) => el('td', { class: p.rec ? 'rec' : '' }, String(cell(p))))))));

// The quick comparison: the purchase differences that matter, about fourteen rows.
function drawQuick(data) {
  const feats = data.features || []; const plans = data.plans.map((p) => ({ ...p, rec: p.id === data.recommended }));
  const has = (label) => (p) => { const t = feats.length ? topicTier(feats, label) : -1; return t >= 0 && RANK.indexOf(p.id) >= t ? '✓' : '—'; };
  table($('compare-table'), 'What you get', plans, [
    ['Students', (p) => p.studentLimit.toLocaleString('en-IN')], ['Staff', (p) => p.staffLimit], ['Cloud storage', (p) => storage(p.storageMb)],
    ['School website', has('Professional school website')], ['Student management', has('Student management')], ['Attendance', has('Attendance management')], ['Fees management', has('Fees and payment records')],
    ['Examinations', has('Examination management')], ['Student portal', has('Student portal')], ['Parent portal', has('Parent portal')], ['Advanced reporting', has('Advanced reporting')], ['Custom domain', has('Custom domain mapping')],
    ['Support', (p) => p.supportTier || '—'], ['Total features', (p) => p.featureCount || '—'],
  ]);
}

// Every feature, by category, collapsed until opened. Sticky plan headings, search, plan filter, differences only, and two-plan compare on phones.
function drawFeatures(data, plans) {
  const box = $('feature-box'); box.hidden = false;
  const groups = groupFeatures(data.features); const all = data.features;
  const mq = typeof matchMedia === 'function' ? matchMedia('(max-width: 720px)') : { matches: false, addEventListener() {} };
  const state = { q: '', plan: '', diff: false, pair: [plans[1] ? plans[1].id : plans[0].id, plans[2] ? plans[2].id : plans[plans.length - 1].id], open: new Set() };
  const cols = () => (mq.matches ? plans.filter((p) => state.pair.includes(p.id)) : plans);
  const root = el('div', { class: 'fc' }); box.replaceChildren(root);
  const search = el('input', { type: 'search', placeholder: 'Search the features', 'aria-label': 'Search the features' });
  const planBtns = plans.map((p) => { const b = el('button', { type: 'button', 'aria-pressed': 'false' }, 'Included in ' + p.name); b.onclick = () => { state.plan = state.plan === p.id ? '' : p.id; sync(); }; return { p, b }; });
  const diffBtn = el('button', { type: 'button', 'aria-pressed': 'false' }, 'Differences only'); diffBtn.onclick = () => { state.diff = !state.diff; sync(); };
  const openAll = el('button', { type: 'button' }, 'Expand all'); const closeAll = el('button', { type: 'button' }, 'Collapse all'); const reset = el('button', { type: 'button' }, 'Reset filters');
  const sel = (n) => { const s = el('select', { 'aria-label': 'Plan ' + (n + 1) + ' to compare' }, ...plans.map((p) => el('option', { value: p.id }, p.name))); s.value = state.pair[n]; s.onchange = () => { state.pair[n] = s.value; sync(); }; return s; };
  const pair = el('div', { class: 'fc-pair' }, el('span', {}, 'Compare'), sel(0), el('span', {}, 'with'), sel(1));
  const head = el('div', { class: 'fc-head', role: 'row' });
  const empty = el('p', { class: 'fc-empty' }, 'No feature matches. Clear the search or choose another plan.'); empty.hidden = true;
  const cats = groups.map((g) => {
    const det = el('details', { class: 'fc-cat' }); const sum = el('summary', {});
    const count = el('span', { class: 'fc-n' }); const body = el('div', { class: 'fc-body' });
    sum.append(el('span', { class: 'fc-ico' }, svg(CAT_ICON[g.code])), el('span', { class: 'fc-title' }, g.name, CAT_TEXT[g.code] ? el('small', {}, CAT_TEXT[g.code]) : null), count, el('span', { class: 'fc-chev', 'aria-hidden': 'true' }, '▾'));
    det.append(sum, body); det.addEventListener('toggle', () => { if (det.open) state.open.add(g.code); else state.open.delete(g.code); });
    return { g, det, body, count };
  });
  const apply = () => {
    const q = state.q.trim().toLowerCase(); const shown = cols(); let total = 0;
    root.style.setProperty('--n', String(shown.length));
    head.replaceChildren(el('span', {}, 'Feature'), ...shown.map((p) => el('span', { class: p.id === data.recommended ? 'rec' : '' }, p.name)));
    for (const c of cats) {
      const rows = c.g.items.filter((f) => (!q || nameOf(f).toLowerCase().includes(q) || f.name.toLowerCase().includes(q)) && (!state.plan || included(f, state.plan)) && (!state.diff || f.from !== RANK[0]));
      total += rows.length; c.det.hidden = rows.length === 0;
      c.count.textContent = rows.length === c.g.items.length ? rows.length + ' features' : rows.length + ' of ' + c.g.items.length;
      c.body.replaceChildren(...rows.map((f) => el('div', { class: 'fc-row', role: 'row', title: nameOf(f) === f.name ? '' : f.name },
        el('span', { class: 'fc-name' }, nameOf(f), el('small', {}, 'Feature ' + String(f.id).padStart(3, '0') + ' · starts at ' + (plans.find((p) => p.id === f.from) || { name: f.from }).name)),
        ...shown.map((p) => included(f, p.id) ? el('span', { class: 'yes', 'aria-label': 'Included in ' + p.name }, '✓') : el('span', { class: 'no', 'aria-label': 'Not included in ' + p.name }, '—')))));
      if (q || state.plan || state.diff) c.det.open = rows.length > 0 && !!q; else c.det.open = state.open.has(c.g.code);
    }
    empty.hidden = total > 0; pair.hidden = !mq.matches;
  };
  const sync = () => { state.q = search.value; for (const { p, b } of planBtns) b.setAttribute('aria-pressed', String(state.plan === p.id)); diffBtn.setAttribute('aria-pressed', String(state.diff)); apply(); };
  search.oninput = sync; mq.addEventListener('change', sync);
  openAll.onclick = () => { for (const c of cats) state.open.add(c.g.code); sync(); for (const c of cats) if (!c.det.hidden) c.det.open = true; };
  closeAll.onclick = () => { state.open.clear(); sync(); for (const c of cats) c.det.open = false; };
  reset.onclick = () => { search.value = ''; state.q = ''; state.plan = ''; state.diff = false; sync(); };
  const totals = plans.map((p) => p.name + ' ' + countIn(all, p.id)).join(' · ');
  root.append(el('p', { class: 'fc-legend' }, 'All ' + all.length + ' features, by category (' + totals + '). Each plan also includes everything in the plan before it.'),
    el('div', { class: 'fc-bar' }, search, ...planBtns.map((x) => x.b), diffBtn, openAll, closeAll, reset), pair, head, ...cats.map((c) => c.det), empty);
  sync();
}

// The questions, with the answers read from the live plans where a plan matters.
function drawFaq(data) {
  const feats = data.features || []; const plans = data.plans; const nameAt = (i) => (plans[i] ? plans[i].name : '');
  const from = (label) => { const t = feats.length ? topicTier(feats, label) : -1; return t >= 0 && plans[t] ? plans[t].name : ''; };
  const dom = from('Custom domain mapping'); const portal = from('Student portal');
  const Q = [
    ['How do I get started?', 'Book a demo. The AZIZ team registers your school and emails the owner a login. You can explore every module, then choose a plan.'],
    ['Is a card needed for the demo?', 'No. You pay only when you choose a plan, by UPI, card, net banking or wallet through Razorpay.'],
    ['What is professional onboarding?', 'It is the guided set-up of your school on AZIZ: website, branding, data, academic set-up, staff training and launch. The details are under "View onboarding & pricing details".'],
    ['Is the onboarding charge recurring?', 'No. It is paid once and is not part of renewals.'],
    ['When do I pay?', 'When you choose a plan. The first payment is the plan price plus the one-time onboarding fee; renewals are the plan price only.'],
    ['Can I upgrade my subscription?', 'Yes. An upgrade is charged for the rest of the current period, and the new plan starts once the payment is confirmed.'],
    ['Can I downgrade my subscription?', 'Yes, normally from your next renewal. A downgrade gives no refund, and your records are kept.'],
    ['What happens if I exceed the student limit?', 'Each plan has a student limit. If your school is close to it, contact us to move to a larger plan. Nothing is deleted automatically.'],
    ['Is a school website included?', 'Yes. A school website is part of every plan.'],
    ['Can I connect my existing domain?', dom ? 'Custom domain mapping is available from the ' + dom + ' plan.' : 'Contact us about connecting your own domain.'],
    ['Are student and parent portals included?', portal ? 'Student and parent logins are available from the ' + portal + ' plan. ' + nameAt(0) + ' does not include them.' : 'Portal availability is shown in the comparison above.'],
    ['Can existing school data be imported?', 'Yes. Data migration is part of professional onboarding, within the scope of your plan. Ask us before you start.'],
    ['Are SMS and WhatsApp charges included?', 'Please contact us for details about SMS and WhatsApp messaging.'],
    ['Is the Android application included?', 'Please contact us for details about mobile apps.'],
    ['How is school data protected?', 'Each school’s data is kept separate, and people see only what their role allows. Read more on our Security page.'],
    ['What happens if a payment is missed?', 'A late payment has 7 days before the account becomes read-only. No data is deleted automatically.'],
    ['Are taxes included?', 'Prices are in Indian rupees. GST is not charged at present.'],
    ['Can I get a refund?', 'The onboarding fee is refunded in full if you ask within 7 days of paying and setup has not started. A subscription period that has started is not refunded. A double payment, or money taken without the plan being switched on, is always refunded in full. Approved refunds start within 5 to 7 working days. Read the refund & cancellation policy at /refund-policy.'],
    ['How do I cancel?', 'From Plan & billing in the owner account, or by writing to support@azizschoolmanagementsystem.com. The plan stays active to the end of the paid period and does not renew.'],
    ['What support and training are available?', plans.some((p) => p.supportTier) ? 'Support level and first-reply time for each plan are in the comparison above. Staff training is part of professional onboarding.' : 'Staff training is part of professional onboarding. Contact us for support details.'],
  ];
  $('faq-list').replaceChildren(...Q.map(([q, a]) => { return el('details', {}, el('summary', {}, q), el('p', {}, a)); }));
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

function moveIndicator() {
  const box = $('cycles'); const on = box.querySelector('input:checked'); const dot = $('cycle-dot'); if (!on || !dot) return;
  const lab = on.parentElement; dot.style.width = lab.offsetWidth + 'px'; dot.style.transform = 'translateX(' + lab.offsetLeft + 'px)';
}

async function start() {
  let shown = ''; let wired = false;
  const render = (res) => {
    const data = res.data; const status = $('plan-status');
    if (!data || !data.plans.length) {
      status.hidden = false; status.replaceChildren('Our plans are being updated. ', el('a', { href: '/contact' }, 'Contact us'), ' for prices, or ', el('a', { href: '/contact?topic=demo' }, 'book a demo'), '.');
      for (const id of ['cycles', 'plan-note', 'compare', 'calc', 'features', 'sticky-cta']) { const n = $(id); if (n) n.hidden = true; }
      $('plan-cards').replaceChildren(); return;
    }
    const plans = data.plans;
    if (res.stale) {
      status.hidden = false;
      status.replaceChildren('We could not reach the latest prices. These were last confirmed on ' + new Date(res.at).toLocaleDateString('en-IN') + '. Starting a plan is paused until the prices can be confirmed. ', el('button', { type: 'button', class: 'btn', onclick: () => refresh(true) }, 'Check again'));
    } else status.hidden = true;
    for (const id of ['cycles', 'plan-note', 'compare', 'calc']) $(id).hidden = false;
    if (!wired) { wired = true; $('cycles').addEventListener('change', (e) => { draw(last.data, e.target.value, last.stale); moveIndicator(); }); addEventListener('resize', moveIndicator); }
    draw(data, $('cycles').querySelector('input:checked').value, res.stale); moveIndicator();
    drawOnboarding(data); drawQuick(data); drawCalc(data); drawFaq(data);
    if ((data.features || []).length) { $('features').hidden = false; drawFeatures(data, plans); } else { $('features').hidden = true; }
  };
  let last = { data: null, stale: false };
  const refresh = async (force) => {
    const res = await load(); const sig = JSON.stringify(res.data) + '|' + res.stale;
    if (force || sig !== shown) { shown = sig; last = res; render(res); }
  };
  const dlg = $('onb'); $('onb-open').onclick = (e) => { e.preventDefault(); if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', ''); };
  $('onb-close').onclick = () => dlg.close(); dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  if ('IntersectionObserver' in window) new IntersectionObserver((es) => { const bar = $('sticky-cta'); bar.classList.toggle('show', !es[0].isIntersecting && es[0].boundingClientRect.top < 0); }).observe($('plan-cards'));
  await refresh(true);
  // An open page follows a publish within a minute: it asks again every 60 seconds while visible, and when the tab comes back.
  setInterval(() => { if (typeof document === 'undefined' || document.visibilityState !== 'hidden') refresh(false); }, REFRESH_MS);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(false); });
}
if (typeof document !== 'undefined' && document.getElementById('plan-cards')) start();
