// Pricing page: the full feature comparison, grouped by category (four-plan Phase 05b).
// Run from the project folder: node scripts\apply-feature-compare.mjs   (safe to run again)
import fs from 'node:fs';
const read = (f) => { const t = fs.readFileSync(f, 'utf8'); return { text: t.replace(/\r\n/g, '\n'), crlf: t.includes('\r\n') }; };
const write = (f, o) => fs.writeFileSync(f, o.crlf ? o.text.replace(/\n/g, '\r\n') : o.text);
const need = (f) => { if (!fs.existsSync(f)) { console.error('Run this from the project folder. Missing ' + f); process.exit(1); } };
const FC = `// feature-compare (four-plan Phase 05b): every feature grouped by category, with the plans that include it.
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
  const titleOf = (g) => (g.code === '~' ? g.name : g.code + ' \\u00b7 ' + g.name);
  const root = el('div', { class: 'fc' });
  const over = el('table', { class: 'cmp fc-sum' });
  table(over, 'Features included', plans, [...groups.map((g) => [titleOf(g), (p) => countIn(g.items, p.id) + ' of ' + g.items.length]), ['All features', (p) => countIn(list, p.id) + ' of ' + list.length]]);
  const state = { q: '', plan: 'all' };
  const search = el('input', { type: 'search', placeholder: 'Search the features', 'aria-label': 'Search the features' });
  const planBtns = [['all', 'All features'], ...plans.map((p) => [p.id, 'Included in ' + p.name])].map(([id, label]) => { const b = el('button', { type: 'button', 'aria-pressed': id === 'all' ? 'true' : 'false' }, label); b.addEventListener('click', () => { state.plan = id; planBtns.forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false')); apply(); }); return b; });
  const openAll = el('button', { type: 'button' }, 'Open all'); const closeAll = el('button', { type: 'button' }, 'Close all');
  const cats = groups.map((g) => {
    const rows = g.items.map((f) => ({ f, tr: el('tr', {}, el('th', { scope: 'row' }, f.name, el('span', { class: 'fc-id' }, 'Feature ' + String(f.id).padStart(3, '0') + ' \\u00b7 starts at ' + nameOf(f.from))),
      ...plans.map((p) => (included(f, p.id) ? el('td', { 'aria-label': 'Included' }, el('span', { class: 'fc-yes' }, '\\u2713')) : el('td', { 'aria-label': 'Not included' }, el('span', { class: 'fc-no' }, '\\u2014'))))) }));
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
    el('p', { class: 'fc-legend' }, '\\u2713 included in the plan \\u00b7 \\u2014 not included. Each plan also includes everything in the plan before it.'),
    el('div', { class: 'fc-bar' }, search, ...planBtns, openAll, closeAll), ...cats.map((c) => c.det), empty);
  box.append(root); apply();
}

`;
let changed = 0;

// 1. Server: every feature carries its category letter and name.
{ const f = 'functions/plancfg.js'; need(f); const o = read(f);
  if (o.text.includes('feature-compare')) console.log('already done: ' + f);
  else {
    const a = "const { names: FEATURE_NAMES } = require('./feature-names.json');\n";
    const b = "return FEATURE_NAMES.map((name, i) => ({ id: i + 1, name, from: from(i + 1) })).filter((f) => !skip.has(f.id));";
    if (!o.text.includes(a) || !o.text.includes(b)) { console.error(f + ' is not the expected version. Nothing changed.'); process.exit(1); }
    o.text = o.text.replace(a, a + "// feature-compare: category letter and name of each feature, from the one registry.\nconst CATS = (() => { try { const m = {}; for (const r of require('./plan-registry-v2.json').features) { const s = String(r.category || ''); m[r.id] = [s.charAt(0), s.slice(2)]; } return m; } catch { return {}; } })();\n");
    o.text = o.text.replace(b, "return FEATURE_NAMES.map((name, i) => ({ id: i + 1, name, from: from(i + 1), cat: (CATS[i + 1] || ['', ''])[0], category: (CATS[i + 1] || ['', ''])[1] })).filter((f) => !skip.has(f.id));");
    write(f, o); console.log('edited ' + f); changed += 1;
  } }

// 2. Page script.
{ const f = 'public/site/pricing.js'; need(f); const o = read(f);
  if (o.text.includes('feature-compare')) console.log('already done: ' + f);
  else {
    const mark = 'const CACHE = \'aziz-pricing-last\';';
    const oldBlock = "    if ((data.features || []).length) {\n      $('feature-box').hidden = false;\n      table($('feature-table'), 'Feature', plans, data.features.map((f) => [f.name, (p) => (RANK.indexOf(p.id) >= RANK.indexOf(f.from) ? '\\u2726' : '\\u2014')]));\n    }\n";
    if (!o.text.includes(mark) || !o.text.includes(oldBlock)) { console.error(f + ' is not the expected version. Nothing changed.'); process.exit(1); }
    o.text = o.text.replace(mark, FC + mark).replace(oldBlock, "    if ((data.features || []).length) drawFeatures(data, plans); else $('feature-box').hidden = true;\n");
    write(f, o); console.log('edited ' + f); changed += 1;
  } }

// 3. Page: a new version number so browsers fetch the new script.
{ const f = 'public/site/pricing.html'; need(f); const o = read(f);
  if (o.text.includes('/pricing.js?v=p6-1')) console.log('already done: ' + f);
  else if (!o.text.includes('/pricing.js?v=p5-1')) { console.error(f + ' is not the expected version. Nothing changed.'); process.exit(1); }
  else { o.text = o.text.replace('/pricing.js?v=p5-1', '/pricing.js?v=p6-1'); write(f, o); console.log('edited ' + f); changed += 1; } }
console.log(changed ? 'done' : 'nothing to do');
