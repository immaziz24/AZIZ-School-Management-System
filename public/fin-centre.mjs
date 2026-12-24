// Financial Intelligence Centre (schools), Batch 1: Overview, Students, Classes, Fee structures and Settings for the owner, principal and fee office,
// and the family view in the parent portal. Every number comes from the server (schoolFinance / schoolFinMine); nothing is invented here.
// When a figure has no data the page says so. Money arrives in paise and is shown in rupees.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { buildPdf, csvText } from './intelligence-export.mjs?v=iq-2';
import { openReceipt } from './receipt.mjs?v=rx-2';

const fns = getFunctions(app, 'asia-south1');
const api = (schoolId) => async (action, data) => (await httpsCallable(fns, 'schoolFinance', { timeout: 540000 })({ schoolId, action, ...(data || {}) })).data;
const T = { midnight: '#0B101C', navy: '#131B2B', navy2: '#1B2539', line: '#2A3550', champagne: '#C6A45D', ivory: '#F4F0E6', mut: '#A9B1C3', emerald: '#39B980', ruby: '#D96A70', amber: '#E0A84F', sky: '#6FA8DC', violet: '#A28BD4' };
const SERIES = [T.champagne, T.sky, T.emerald, T.violet, T.amber, T.ruby, '#8FB3A0', '#C58FB8'];
const METHOD = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', online: 'Online (Razorpay)', card: 'Card', other: 'Other' };
const STATUS = { full: 'Fully paid', partial: 'Partly paid', unpaid: 'Unpaid', none: 'Nothing billed' };
const STATE = { paid: 'Paid', part: 'Part paid', unpaid: 'Unpaid', waived: 'Waived' };
const FREQ = [['once', 'One time'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annual', 'Annual'], ['installments', 'Installments']];
const money = (p) => (p == null ? 'N/A' : '\u20b9' + (Number(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const short = (p) => { const r = Number(p || 0) / 100; return r >= 1e7 ? '\u20b9' + (r / 1e7).toFixed(2) + ' Cr' : r >= 1e5 ? '\u20b9' + (r / 1e5).toFixed(2) + ' L' : r >= 1e3 ? '\u20b9' + (r / 1e3).toFixed(1) + 'k' : '\u20b9' + r.toLocaleString('en-IN'); };
const pct = (v) => (v == null ? 'N/A' : v.toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '%');
const dmy = (s) => (s ? String(s).slice(0, 10).split('-').reverse().join('-') : '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (c) => MON[Number(String(c).slice(5, 7)) - 1] + ' ' + String(c).slice(2, 4);
const errText = (e) => (e && /^functions\/(failed-precondition|invalid-argument|permission-denied|not-found|already-exists|unauthenticated)$/.test(String(e.code)) ? e.message : 'Something went wrong. Check your connection and try again.');
function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) { if (v == null || v === false) continue; if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs || {})) e.setAttribute(k, v); for (const c of kids.flat(9)) if (c != null) e.append(c instanceof Node ? c : document.createTextNode(String(c))); return e; };
const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const fileSafe = (t) => String(t || 'report').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const istNow = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16).replace('T', ' ');

const CSS = `
.fc{--mid:${T.midnight};--navy:${T.navy};--navy2:${T.navy2};--line:${T.line};--gold:${T.champagne};--ivory:${T.ivory};--mut:${T.mut};--ok:${T.emerald};--bad:${T.ruby};color:var(--ivory);font-variant-numeric:tabular-nums;margin:0 0 18px}
.fc *{box-sizing:border-box}.fc h4,.fc h5{font-family:inherit;margin:14px 0 8px;color:var(--ivory)}.fc .mut{color:var(--mut);font-size:.88em}
.fc .tabs{display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--line);padding-bottom:8px;margin-bottom:10px}
.fc .tab{background:transparent;border:1px solid var(--line);color:var(--ivory);border-radius:999px;padding:6px 14px;cursor:pointer;font:inherit;font-size:.92em}
.fc .tab[aria-selected=true]{background:var(--gold);color:var(--mid);border-color:var(--gold);font-weight:600}
.fc .bar{position:sticky;top:0;z-index:3;display:flex;flex-wrap:wrap;gap:8px;align-items:end;background:var(--mid);padding:8px 0;border-bottom:1px solid var(--line);margin-bottom:12px}
.fc label.f{display:flex;flex-direction:column;font-size:.78em;color:var(--mut);gap:3px}.fc select,.fc input{background:var(--navy);color:var(--ivory);border:1px solid var(--line);border-radius:8px;padding:6px 8px;font:inherit;font-size:.92em;min-height:34px}
.fc button.b{background:var(--navy2);color:var(--ivory);border:1px solid var(--gold);border-radius:8px;padding:7px 12px;cursor:pointer;font:inherit;font-size:.9em}.fc button.b.p{background:var(--gold);color:var(--mid);font-weight:600}
.fc button.b:disabled{opacity:.5;cursor:not-allowed}.fc button:focus-visible,.fc select:focus-visible,.fc input:focus-visible,.fc .kpi:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.fc .kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}.fc .kpi{background:var(--navy);border:1px solid var(--line);border-radius:12px;padding:12px;cursor:pointer;text-align:left;color:inherit;font:inherit}
.fc .kpi .n{font-size:.78em;color:var(--mut)}.fc .kpi .v{font-size:1.35em;font-weight:700;margin-top:4px}.fc .kpi .s{font-size:.75em;color:var(--mut);margin-top:3px}
.fc .grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:12px}.fc .card{background:var(--navy);border:1px solid var(--line);border-radius:12px;padding:12px;min-width:0}
.fc .card h5{margin:0 0 8px;display:flex;justify-content:space-between;gap:8px;align-items:center}.fc .card h5 .acts{display:flex;gap:6px}.fc .card h5 button{font-size:.75em;padding:3px 8px}
.fc table{width:100%;border-collapse:collapse;font-size:.88em}.fc th,.fc td{padding:6px 8px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}.fc td.r,.fc th.r{text-align:right}
.fc .scroll{overflow-x:auto}.fc .pill{display:inline-block;border-radius:999px;padding:1px 8px;font-size:.78em;border:1px solid var(--line)}
.fc .pill.ok{color:var(--ok);border-color:var(--ok)}.fc .pill.bad{color:var(--bad);border-color:var(--bad)}.fc .pill.warn{color:${T.amber};border-color:${T.amber}}
.fc .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:6px}.fc .tile{border:1px solid var(--line);border-radius:10px;padding:6px 8px;font-size:.8em}
.fc .tile.paid{border-color:var(--ok)}.fc .tile.overdue{border-color:var(--bad)}.fc .tile.part{border-color:${T.amber}}.fc .tile b{display:block}
.fc .msg{min-height:1.2em;font-size:.9em}.fc .msg.bad{color:var(--bad)}.fc .msg.ok{color:var(--ok)}.fc details summary{cursor:pointer;color:var(--mut);font-size:.82em;margin-top:6px}
.fc .skel{height:90px;border-radius:12px;background:linear-gradient(90deg,var(--navy),var(--navy2),var(--navy));background-size:200% 100%;animation:fcs 1.2s infinite}@keyframes fcs{to{background-position:-200% 0}}
.fc .rows .row{display:grid;grid-template-columns:2fr 1fr 1fr 1fr 1fr auto;gap:8px;align-items:center;padding:8px;border-bottom:1px solid var(--line);cursor:pointer}.fc .rows .row:hover{background:var(--navy2)}
.fc .head{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center}.fc .chips{display:flex;gap:6px;flex-wrap:wrap}
.fc .hd{display:grid;grid-template-columns:2fr 1.2fr 1fr 1fr 1fr 1.4fr auto;gap:6px;align-items:end;padding:8px;border:1px solid var(--line);border-radius:10px;margin-bottom:6px}
@media (max-width:900px){.fc .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.fc .grid2{grid-template-columns:1fr}.fc .hd{grid-template-columns:1fr 1fr}}
@media (max-width:640px){.fc .rows .row{grid-template-columns:1fr 1fr}.fc .rows .row .hide-s{display:none}.fc .kpi .v{font-size:1.1em}}
`;
function style() { if (!document.getElementById('fc-style')) document.head.append(h('style', { id: 'fc-style' }, CSS)); }

// ---------- charts (SVG with inline colours, so PNG export draws the same picture) ----------
function wrapChart(title, svg, table, fileName) {
  const png = () => svgToPng(svg, fileName || title);
  return h('div', { class: 'card' }, h('h5', {}, h('span', {}, title), h('span', { class: 'acts' }, h('button', { class: 'b', type: 'button', onclick: png, 'aria-label': 'Download ' + title + ' as PNG' }, 'PNG'))),
    svg, h('details', {}, h('summary', {}, 'Show the numbers as a table'), table));
}
function dataTable(head, rows) { return h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: i ? 'r' : '' }, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((x, i) => h('td', { class: i ? 'r' : '' }, x))))))); }
function barsChart(groups, series, { height = 230, fmt = short } = {}) {
  // groups: [{label, values:[paise per series]}]; series: [{name, color}]
  const W = 640; const H = height; const L = 56; const B = 46; const top = 22; const max = Math.max(1, ...groups.flatMap((g) => g.values));
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': series.map((x) => x.name).join(' and ') + ' by ' + groups.length + ' groups', style: 'background:' + T.navy });
  for (let i = 0; i <= 4; i++) { const y = top + ((H - B - top) * i) / 4; svg.append(s('line', { x1: L, x2: W - 8, y1: y, y2: y, stroke: T.line })); svg.append(s('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: T.mut, 'font-family': 'sans-serif' }, fmt((max * (4 - i)) / 4))); }
  const gw = (W - L - 8) / Math.max(1, groups.length); const bw = Math.min(26, (gw * 0.75) / series.length);
  groups.forEach((g, gi) => { const x0 = L + gi * gw + (gw - bw * series.length) / 2;
    g.values.forEach((v, si) => { const bh = ((H - B - top) * v) / max; const r = s('rect', { x: x0 + si * bw, y: H - B - bh, width: bw - 2, height: Math.max(0, bh), fill: series[si].color, rx: 2 }); r.append(s('title', {}, g.label + ' - ' + series[si].name + ': ' + money(v))); svg.append(r); });
    svg.append(s('text', { x: L + gi * gw + gw / 2, y: H - B + 14, 'text-anchor': 'middle', 'font-size': 10, fill: T.ivory, 'font-family': 'sans-serif' }, String(g.label).slice(0, 12))); });
  series.forEach((x, i) => { svg.append(s('rect', { x: L + i * 140, y: H - 16, width: 10, height: 10, fill: x.color })); svg.append(s('text', { x: L + i * 140 + 14, y: H - 7, 'font-size': 10, fill: T.ivory, 'font-family': 'sans-serif' }, x.name)); });
  return svg;
}
function lineChart(points, { height = 210, color = T.champagne, name = 'Collected' } = {}) {
  const W = 640; const H = height; const L = 56; const B = 30; const top = 16; const max = Math.max(1, ...points.map((p) => p.value));
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': name + ' by month', style: 'background:' + T.navy });
  for (let i = 0; i <= 4; i++) { const y = top + ((H - B - top) * i) / 4; svg.append(s('line', { x1: L, x2: W - 8, y1: y, y2: y, stroke: T.line })); svg.append(s('text', { x: L - 6, y: y + 4, 'text-anchor': 'end', 'font-size': 10, fill: T.mut, 'font-family': 'sans-serif' }, short((max * (4 - i)) / 4))); }
  const step = (W - L - 16) / Math.max(1, points.length - 1); const xy = points.map((p, i) => [L + 8 + i * step, H - B - ((H - B - top) * p.value) / max]);
  if (xy.length) svg.append(s('polyline', { points: xy.map((p) => p.join(',')).join(' '), fill: 'none', stroke: color, 'stroke-width': 2.5 }));
  xy.forEach(([x, y], i) => { const c = s('circle', { cx: x, cy: y, r: 3.5, fill: color }); c.append(s('title', {}, points[i].label + ': ' + money(points[i].value))); svg.append(c); svg.append(s('text', { x, y: H - 10, 'text-anchor': 'middle', 'font-size': 9.5, fill: T.ivory, 'font-family': 'sans-serif' }, points[i].label)); });
  return svg;
}
function donut(parts, { size = 210, center = '' } = {}) {
  const total = parts.reduce((t, p) => t + p.value, 0); const W = 420; const H = size; const R = 78; const r = 48; const cx = 105; const cy = H / 2;
  const svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': parts.map((p) => p.label + ' ' + p.value).join(', '), style: 'background:' + T.navy });
  let a = -Math.PI / 2;
  if (!total) svg.append(s('circle', { cx, cy, r: (R + r) / 2, fill: 'none', stroke: T.line, 'stroke-width': R - r }));
  for (const p of parts) { if (!p.value) continue; const b = a + (Math.PI * 2 * p.value) / total; const large = b - a > Math.PI ? 1 : 0; const pt = (rad, ang) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const [x1, y1] = pt(R, a); const [x2, y2] = pt(R, b - 1e-6); const [x3, y3] = pt(r, b - 1e-6); const [x4, y4] = pt(r, a);
    const path = s('path', { d: `M${x1} ${y1}A${R} ${R} 0 ${large} 1 ${x2} ${y2}L${x3} ${y3}A${r} ${r} 0 ${large} 0 ${x4} ${y4}Z`, fill: p.color }); path.append(s('title', {}, p.label + ': ' + p.text)); svg.append(path); a = b; }
  svg.append(s('text', { x: cx, y: cy + 5, 'text-anchor': 'middle', 'font-size': 15, 'font-weight': 700, fill: T.ivory, 'font-family': 'sans-serif' }, center));
  parts.forEach((p, i) => { svg.append(s('rect', { x: 215, y: 30 + i * 24, width: 12, height: 12, fill: p.color, rx: 2 })); svg.append(s('text', { x: 233, y: 40 + i * 24, 'font-size': 11.5, fill: T.ivory, 'font-family': 'sans-serif' }, p.label + ' - ' + p.text)); });
  return svg;
}
async function svgToPng(svg, name) {
  const vb = svg.viewBox.baseVal; const scale = 2; const xml = new XMLSerializer().serializeToString(svg);
  const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml); await img.decode();
  const cv = document.createElement('canvas'); cv.width = vb.width * scale; cv.height = vb.height * scale; const g = cv.getContext('2d'); g.fillStyle = T.navy; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  cv.toBlob((b) => b && saveBlob(b, fileSafe(name) + '.png'), 'image/png');
}

// ---------- date presets for the filter bar ----------
function presetRange(key, today, year) {
  const d = (n) => new Date(Date.parse(today + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const wd = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7; const y = Number(today.slice(0, 4)); const m = Number(today.slice(5, 7));
  const q0 = Math.floor((m - 1) / 3) * 3 + 1; const h0 = m <= 6 ? 1 : 7; const pad = (n) => String(n).padStart(2, '0');
  switch (key) {
    case 'today': return [today, today]; case 'yesterday': return [d(-1), d(-1)]; case 'week': return [d(-wd), today]; case 'month': return [today.slice(0, 8) + '01', today];
    case 'quarter': return [y + '-' + pad(q0) + '-01', today]; case 'half': return [y + '-' + pad(h0) + '-01', today]; default: return [year.startDate, year.endDate < today ? year.endDate : today];
  }
}
const PRESETS = [['year', 'Academic year'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'This week'], ['month', 'This month'], ['quarter', 'This quarter'], ['half', 'This half-year'], ['custom', 'Custom']];

// ================= owner / principal / fee office =================
export async function mountFinOwner(box, { schoolId, schoolName = 'School', onEnabledChange } = {}) {
  style(); const call = api(schoolId); const root = h('div', { class: 'fc' }); box.replaceChildren(root);
  let st; const msg = h('p', { class: 'msg', role: 'status' });
  root.append(h('p', { class: 'mut' }, 'Loading the Financial Centre.'));
  try { st = await call('status'); } catch (e) { root.replaceChildren(h('p', { class: 'msg bad' }, errText(e)), h('button', { class: 'b', type: 'button', onclick: () => mountFinOwner(box, { schoolId, schoolName, onEnabledChange }) }, 'Retry')); return; }
  if (onEnabledChange) onEnabledChange(st.enabled);
  if (!st.enabled) { root.replaceChildren(introCard()); return; }
  const filters = { yearId: st.activeYearId, preset: 'year', from: '', to: '', classId: '', sectionId: '', method: '' };
  const tabs = [['overview', 'Overview'], ['collections', 'Collections'], ['transactions', 'Transactions'], ['students', 'Students'], ['classes', 'Classes'], ['refunds', 'Refunds'], ['gateway', 'Payment gateway'], ['structures', 'Fee structures'], ['settings', 'Settings']];
  let current = 'overview'; const view = h('div', {});
  const tabBar = h('div', { class: 'tabs', role: 'tablist' }, tabs.map(([k, label]) => h('button', { class: 'tab', type: 'button', role: 'tab', 'aria-selected': String(k === current), onclick: () => go(k) }, label)));
  root.replaceChildren(h('div', { class: 'head' }, h('h4', {}, 'Financial Centre'), h('span', { class: 'mut' }, st.canWrite ? 'Owner' : st.role === 'accountant' ? 'Fee office (view)' : 'Principal (view)')), tabBar, view, msg);
  function go(k, extra) { current = k; [...tabBar.children].forEach((b, i) => b.setAttribute('aria-selected', String(tabs[i][0] === k))); ({ overview, collections, transactions, students, classes, refunds, gateway, structures, settings })[k](extra); }
  const yearSel = () => h('select', { onchange: (e) => { filters.yearId = e.target.value; go(current); } }, st.years.map((y) => h('option', { value: y.id, selected: y.id === filters.yearId }, y.label + (y.status === 'active' ? ' (active)' : ''))));
  const loading = () => view.replaceChildren(h('div', { class: 'kpis' }, [1, 2, 3, 4].map(() => h('div', { class: 'skel' }))));
  const failBox = (e, again) => view.replaceChildren(h('p', { class: 'msg bad' }, errText(e)), h('button', { class: 'b', type: 'button', onclick: again }, 'Retry'));

  function introCard() {
    const out = h('div', {}); const pmsg = h('p', { class: 'msg', role: 'status' });
    const card = h('div', { class: 'card' }, h('h4', {}, 'Financial Centre (new)'),
      h('p', {}, 'Switch on real bills for every student: fee structures by class with monthly, quarterly, one-time and installment fees, late fees, a full ledger per student, class finance and an overview dashboard.'),
      h('p', { class: 'mut' }, 'Your current fee amounts, payments and concessions are copied into bills once. They are never changed or deleted, so you can switch off at any time and the Fees page works as before.'),
      st.canWrite ? h('button', { class: 'b p', type: 'button', onclick: doPreview }, 'Preview the switch-on') : h('p', { class: 'mut' }, 'The school owner can switch this on.'), pmsg, out);
    async function doPreview(ev) {
      ev.target.disabled = true; pmsg.className = 'msg'; pmsg.textContent = 'Checking every student. This can take a minute.';
      try {
        const p = await call('preview'); pmsg.textContent = '';
        out.replaceChildren(h('h5', {}, 'What switching on will do'), dataTable(['Item', 'Count'], [['Academic years', p.counts.years], ['Class fee structures', p.counts.structures], ['Students placed in a class (all years)', p.counts.students], ['Bills to create', p.counts.bills], ['Payments allocated', p.counts.payments], ['Concessions applied', p.counts.concessions]]),
          dataTable(['Totals (all years)', 'Amount'], [['Billed after concessions', money(p.totals.netPaise)], ['Paid against bills', money(p.totals.paidPaise)], ['Still owed', money(p.totals.balancePaise)], ['Advance (paid more than billed)', money(p.totals.advancePaise)]]),
          p.mismatchCount ? h('div', {}, h('p', { class: 'msg bad' }, p.mismatchCount + ' student(s) would show a different balance than today. Check them before switching on:'),
            dataTable(['Student', 'Year', 'Old due', 'New due', 'Old balance', 'New balance'], p.mismatches.map((m) => [m.studentId, m.yearId, money(m.oldDuePaise), money(m.newNetPaise), money(m.oldBalancePaise), money(m.newBalancePaise)])))
            : h('p', { class: 'msg ok' }, 'Every student\'s balance matches what the Fees page shows today.'),
          p.orphanPayments ? h('p', { class: 'mut' }, p.orphanPayments + ' payment(s) are for a year in which the student has no class. They stay as receipts and show as an advance once the student is placed.') : null,
          h('button', { class: 'b p', type: 'button', onclick: doEnable }, 'Switch on the Financial Centre'));
      } catch (e) { pmsg.className = 'msg bad'; pmsg.textContent = errText(e); } finally { ev.target.disabled = false; }
    }
    async function doEnable(ev) {
      if (!confirm('Switch on the Financial Centre? Bills are created for every student. Your old records are kept and you can switch off later.')) return;
      ev.target.disabled = true; pmsg.className = 'msg'; pmsg.textContent = 'Creating bills. Please keep this page open.';
      try { const r = await call('enable'); pmsg.className = 'msg ok'; pmsg.textContent = 'Switched on. ' + (r.counts ? r.counts.bills + ' bills created.' : ''); setTimeout(() => mountFinOwner(box, { schoolId, schoolName, onEnabledChange }), 800); }
      catch (e) { pmsg.className = 'msg bad'; pmsg.textContent = errText(e); ev.target.disabled = false; }
    }
    return card;
  }

  // ---------- Overview ----------
  async function overview() {
    loading(); const year = st.years.find((y) => y.id === filters.yearId) || st.years[0];
    const [from, to] = filters.preset === 'custom' ? [filters.from, filters.to] : presetRange(filters.preset, st.today, year);
    let d; try { d = await call('overview', { yearId: filters.yearId, from, to, classId: filters.classId, sectionId: filters.sectionId, method: filters.method }); } catch (e) { failBox(e, overview); return; }
    const classOpts = [['', 'All classes'], ...d.classes.map((c) => [c.classId, c.name])];
    const custom = h('span', { style: filters.preset === 'custom' ? 'display:contents' : 'display:none' },
      h('label', { class: 'f' }, 'From', h('input', { type: 'date', value: from, onchange: (e) => { filters.from = e.target.value; } })), h('label', { class: 'f' }, 'To', h('input', { type: 'date', value: to, onchange: (e) => { filters.to = e.target.value; } })),
      h('button', { class: 'b', type: 'button', onclick: overview }, 'Apply'));
    const bar = h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()),
      h('label', { class: 'f' }, 'Payment dates', h('select', { onchange: (e) => { filters.preset = e.target.value; if (e.target.value === 'custom') { custom.style.display = 'contents'; filters.from = from; filters.to = to; } else overview(); } }, PRESETS.map(([k, l]) => h('option', { value: k, selected: k === filters.preset }, l)))),
      custom, h('label', { class: 'f' }, 'Class', h('select', { onchange: (e) => { filters.classId = e.target.value; overview(); } }, classOpts.map(([v, l]) => h('option', { value: v, selected: v === filters.classId }, l)))),
      h('label', { class: 'f' }, 'Method', h('select', { onchange: (e) => { filters.method = e.target.value; overview(); } }, [['', 'All methods'], ...Object.entries(METHOD)].map(([v, l]) => h('option', { value: v, selected: v === filters.method }, l)))),
      h('span', { class: 'mut', style: 'margin-left:auto' }, 'Updated ' + new Date(d.refreshedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })),
      h('button', { class: 'b', type: 'button', onclick: overview, 'aria-label': 'Refresh' }, 'Refresh'));
    const k = d.kpi; const drill = (status, extra) => () => go('students', { status, ...extra });
    const kp = (name, value, sub, onclick) => h('button', { class: 'kpi', type: 'button', onclick, title: onclick ? 'Open the matching students' : '' }, h('div', { class: 'n' }, name), h('div', { class: 'v' }, value), sub ? h('div', { class: 's' }, sub) : null);
    const rangeText = dmy(d.range[0]) + ' to ' + dmy(d.range[1]);
    const kpis = h('div', { class: 'kpis' },
      kp('Total fees billed', money(k.A001), 'after ' + money(d.totals.concessionPaise) + ' concessions', drill('')), kp('Collected against bills', money(k.A002), 'this year\'s bills', drill('full')),
      kp('Outstanding', money(k.A003), k.students + ' students', drill('owing')), kp('Collection efficiency', pct(k.A011), 'collected / billed', drill('')),
      kp('Overdue', money(k.A010), k.overdueStudents + ' students past due date', drill('overdue')), kp('Today', money(k.A004), 'yesterday ' + money(k.yesterday)),
      kp('This week', money(k.A005), 'Monday to today'), kp('This month', money(k.A006)), kp('Academic year collection', money(k.A007), 'by payment date'),
      kp('Online', money(k.A008), rangeText), kp('Offline', money(k.A009), 'cash, UPI, bank, cheque - ' + rangeText), kp('Refunded', money(k.A015), rangeText, () => go('refunds')),
      kp('Fully paid students', String(k.A012), '', drill('full')), kp('Partly paid students', String(k.A013), '', drill('partial')), kp('Unpaid students', String(k.A014), '', drill('unpaid')),
      kp('Advance held', money(d.totals.advancePaise), 'paid more than billed'));
    const cls = d.classes;
    const c1 = wrapChart('Billed vs collected by class', barsChart(cls.map((c) => ({ label: c.name, values: [c.billedPaise, c.collectedPaise] })), [{ name: 'Billed', color: T.sky }, { name: 'Collected', color: T.champagne }]),
      dataTable(['Class', 'Billed', 'Collected', 'Outstanding'], cls.map((c) => [c.name, money(c.billedPaise), money(c.collectedPaise), money(c.outstandingPaise)])), 'billed-vs-collected');
    const c2 = wrapChart('Collections by month', lineChart(d.months.map((m) => ({ label: monthLabel(m.month), value: m.paise }))), dataTable(['Month', 'Collected'], d.months.map((m) => [monthLabel(m.month), money(m.paise)])), 'collections-by-month');
    const stParts = [['full', T.emerald], ['partial', T.amber], ['unpaid', T.ruby], ['none', T.mut]].map(([key, color]) => ({ label: STATUS[key], value: d.status[key], text: String(d.status[key]), color }));
    const c3 = wrapChart('Payment status of students', donut(stParts, { center: String(k.students) }), dataTable(['Status', 'Students'], stParts.map((p) => [p.label, p.text])), 'payment-status');
    const mParts = Object.entries(d.methods).map(([m, v], i) => ({ label: METHOD[m] || m, value: v, text: short(v), color: SERIES[i % SERIES.length] }));
    const c4 = wrapChart('Payment methods (' + rangeText + ')', donut(mParts, { center: short(mParts.reduce((t, p) => t + p.value, 0)) }), dataTable(['Method', 'Amount'], mParts.map((p) => [p.label, money(p.value)])), 'payment-methods');
    const recent = h('div', { class: 'card' }, h('h5', {}, 'Recent transactions'), d.recent.length ? dataTable(['Receipt', 'Date', 'Student', 'Method', 'Amount'], d.recent.map((r) => [r.receiptNo, dmy(r.date), r.name, METHOD[r.method] || r.method, money(r.paise)])) : h('p', { class: 'mut' }, 'No payments yet.'));
    const quick = h('div', { class: 'chips', style: 'margin:10px 0' }, h('button', { class: 'b', type: 'button', onclick: () => go('collections') }, 'Record a payment'),
      h('button', { class: 'b', type: 'button', onclick: () => go('students') }, 'Find a student'), st.canWrite ? h('button', { class: 'b', type: 'button', onclick: () => go('structures') }, 'Fee structures') : null,
      h('button', { class: 'b', type: 'button', onclick: () => go('classes') }, 'Class report'));
    view.replaceChildren(bar, quick, k.students ? kpis : h('p', { class: 'mut' }, 'No students are placed in a class for this year yet.'), h('div', { class: 'grid2' }, c1, c2, c3, c4), h('div', { style: 'margin-top:12px' }, recent));
  }

  // ---------- Students ----------
  async function students(extra) {
    loading(); let d; try { d = await call('students', { yearId: filters.yearId }); } catch (e) { failBox(e, () => students(extra)); return; }
    const f = { q: '', classId: (extra && extra.classId) || filters.classId || '', status: (extra && extra.status) || '', page: 0 };
    const list = h('div', { class: 'rows' }); const count = h('span', { class: 'mut' });
    const match = (r) => (!f.classId || r.classId === f.classId) && (!f.status || (f.status === 'owing' ? r.balancePaise > 0 : f.status === 'overdue' ? r.overduePaise > 0 : r.status === f.status))
      && (!f.q || (r.name + ' ' + r.admissionNo + ' ' + r.guardianName).toLowerCase().includes(f.q.toLowerCase()));
    const PAGE = 50;
    function paint() {
      const rows = d.rows.filter(match); const page = rows.slice(f.page * PAGE, f.page * PAGE + PAGE); count.textContent = rows.length + ' student(s)';
      list.replaceChildren(h('div', { class: 'row', style: 'cursor:default;color:var(--mut);font-size:.8em' }, h('span', {}, 'Student'), h('span', { class: 'hide-s' }, 'Class'), h('span', {}, 'Billed'), h('span', { class: 'hide-s' }, 'Paid'), h('span', {}, 'Balance'), h('span', {}, '')),
        ...page.map((r) => h('div', { class: 'row', tabIndex: 0, role: 'button', onclick: () => profile(r.studentId), onkeydown: (e) => { if (e.key === 'Enter') profile(r.studentId); } },
          h('span', {}, h('b', {}, r.name), h('div', { class: 'mut' }, r.admissionNo)), h('span', { class: 'hide-s' }, r.className + (r.sectionName ? ' ' + r.sectionName : '')), h('span', {}, money(r.netPaise)), h('span', { class: 'hide-s' }, money(r.paidPaise)),
          h('span', {}, money(r.balancePaise), r.overduePaise ? h('div', { class: 'mut', style: 'color:' + T.ruby }, money(r.overduePaise) + ' overdue') : null), statusPill(r.status))),
        rows.length > PAGE ? h('div', { class: 'chips', style: 'margin-top:8px' }, h('button', { class: 'b', type: 'button', disabled: f.page === 0, onclick: () => { f.page -= 1; paint(); } }, 'Previous'), h('span', { class: 'mut' }, 'Page ' + (f.page + 1) + ' of ' + Math.ceil(rows.length / PAGE)),
          h('button', { class: 'b', type: 'button', disabled: (f.page + 1) * PAGE >= rows.length, onclick: () => { f.page += 1; paint(); } }, 'Next')) : null,
        rows.length ? null : h('p', { class: 'mut' }, 'No students match.'));
    }
    const exportCsv = () => saveBlob(new Blob([csvText(['Admission no', 'Student', 'Class', 'Section', 'Billed (Rs)', 'Paid (Rs)', 'Balance (Rs)', 'Overdue (Rs)', 'Advance (Rs)', 'Status', 'Next due'],
      d.rows.filter(match).map((r) => [r.admissionNo, r.name, r.className, r.sectionName, r.netPaise / 100, r.paidPaise / 100, r.balancePaise / 100, r.overduePaise / 100, r.advancePaise / 100, STATUS[r.status] || r.status, r.nextDueOn]))], { type: 'text/csv' }), 'students-fees-' + d.year.label + '.csv');
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), h('label', { class: 'f', style: 'flex:1;min-width:160px' }, 'Search', h('input', { type: 'search', placeholder: 'Name, admission no or parent', oninput: (e) => { f.q = e.target.value; f.page = 0; paint(); } })),
      h('label', { class: 'f' }, 'Class', h('select', { onchange: (e) => { f.classId = e.target.value; f.page = 0; paint(); } }, [['', 'All classes'], ...d.classes.map((c) => [c.id, c.name])].map(([v, l]) => h('option', { value: v, selected: v === f.classId }, l)))),
      h('label', { class: 'f' }, 'Status', h('select', { onchange: (e) => { f.status = e.target.value; f.page = 0; paint(); } }, [['', 'All'], ['owing', 'Owes something'], ['overdue', 'Overdue'], ['full', 'Fully paid'], ['partial', 'Partly paid'], ['unpaid', 'Unpaid']].map(([v, l]) => h('option', { value: v, selected: v === f.status }, l)))),
      count, h('button', { class: 'b', type: 'button', onclick: exportCsv }, 'CSV')), list);
    paint();
  }
  const statusPill = (x) => h('span', { class: 'pill ' + (x === 'full' ? 'ok' : x === 'unpaid' ? 'bad' : x === 'partial' ? 'warn' : '') }, STATUS[x] || x);

  async function profile(studentId) {
    loading(); let p; try { p = await call('student', { studentId }); } catch (e) { failBox(e, () => profile(studentId)); return; }
    view.replaceChildren(h('div', { class: 'chips', style: 'margin-bottom:8px' }, h('button', { class: 'b', type: 'button', onclick: () => go('students') }, 'Back to students'),
      h('button', { class: 'b', type: 'button', onclick: () => go('collections', { studentId }) }, 'Record a payment'),
      h('button', { class: 'b', type: 'button', onclick: () => go('transactions', { studentId }) }, 'All transactions'),
      h('button', { class: 'b', type: 'button', onclick: () => statementPdf(p, schoolName) }, 'Download statement (PDF)')), profileView(p, { canWrite: st.canWrite, onAdjust: (data) => call('adjust', data), reload: () => profile(studentId), categories: st.categories, names: st.categoryNames,
        openReceipt: (no) => showReceipt(() => call('receipt', { receiptNo: no })) }));
  }

  // ---------- Classes ----------
  async function classes() {
    loading(); let d; try { d = await call('classes', { yearId: filters.yearId }); } catch (e) { failBox(e, classes); return; }
    const rows = d.classes; const head = ['Class / section', 'Students', 'Billed', 'Collected', 'Outstanding', 'Efficiency', 'Paid', 'Part', 'Unpaid'];
    const line = (c) => [c.name, c.students, money(c.billedPaise), money(c.collectedPaise), money(c.outstandingPaise), pct(c.efficiency), c.full, c.partial, c.unpaid];
    const table = h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: i ? 'r' : '' }, x)))), h('tbody', {}, rows.map((c) => [
      h('tr', { style: 'cursor:pointer', onclick: () => go('students', { classId: c.id }), title: 'Open this class\'s students' }, line(c).map((x, i) => h('td', { class: i ? 'r' : '', style: i ? '' : 'font-weight:600' }, x))),
      ...c.sections.filter(() => c.sections.length > 1 || c.sections[0].id !== '-').map((sec) => h('tr', {}, line({ ...sec, name: '   Section ' + sec.name }).map((x, i) => h('td', { class: i ? 'r' : 'mut' }, x))))]))));
    const months = rows.length ? rows[0].months.map((m) => m.month) : [];
    const exportCsv = () => saveBlob(new Blob([csvText(['Class', 'Section', 'Students', 'Billed (Rs)', 'Collected (Rs)', 'Outstanding (Rs)', 'Overdue (Rs)', 'Efficiency %', 'Fully paid', 'Partly paid', 'Unpaid', ...months.map(monthLabel), 'Year revenue (Rs)'],
      rows.flatMap((c) => [c, ...c.sections.map((sec) => ({ ...sec, cls: c.name }))].map((x) => [x.cls || x.name, x.cls ? x.name : '', x.students, x.billedPaise / 100, x.collectedPaise / 100, x.outstandingPaise / 100, x.overduePaise / 100, x.efficiency ?? '', x.full, x.partial, x.unpaid, ...x.months.map((m) => m.paise / 100), x.revenuePaise / 100])))], { type: 'text/csv' }), 'class-finance-' + d.year.label + '.csv');
    const exportPdf = () => saveBlob(new Blob([buildPdf({ centre: schoolName, title: 'Class finance report', period: 'Academic year ' + d.year.label, generatedAt: istNow(), kpis: [
      { name: 'Billed', value: money(rows.reduce((t, c) => t + c.billedPaise, 0)) }, { name: 'Collected', value: money(rows.reduce((t, c) => t + c.collectedPaise, 0)) }, { name: 'Outstanding', value: money(rows.reduce((t, c) => t + c.outstandingPaise, 0)) },
      { name: 'Students', value: String(rows.reduce((t, c) => t + c.students, 0)) }], sections: [{ title: 'Classes and sections', head, rows: rows.flatMap((c) => [line(c), ...c.sections.map((sec) => line({ ...sec, name: '- Section ' + sec.name }))]) },
      { title: 'Revenue by month', head: ['Class', ...months.map(monthLabel)], rows: rows.map((c) => [c.name, ...c.months.map((m) => short(m.paise))]) }] })], { type: 'application/pdf' }), 'class-finance-' + d.year.label + '.pdf');
    const cmp = wrapChart('Collection efficiency by class', barsChart(rows.map((c) => ({ label: c.name, values: [c.efficiency == null ? 0 : Math.round(c.efficiency * 100)] })), [{ name: 'Collected of billed (%)', color: T.emerald }], { fmt: (v) => Math.round(v / 100) + '%' }),
      dataTable(['Class', 'Efficiency'], rows.map((c) => [c.name, pct(c.efficiency)])), 'class-efficiency');
    const rev = wrapChart('Revenue by month (all classes)', lineChart(months.map((m, i) => ({ label: monthLabel(m), value: rows.reduce((t, c) => t + c.months[i].paise, 0) }))), dataTable(['Month', ...rows.map((c) => c.name)], months.map((m, i) => [monthLabel(m), ...rows.map((c) => money(c.months[i].paise))])), 'class-revenue');
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), h('span', { style: 'margin-left:auto' }), h('button', { class: 'b', type: 'button', onclick: exportCsv }, 'CSV'), h('button', { class: 'b', type: 'button', onclick: exportPdf }, 'PDF')),
      rows.length ? h('div', {}, h('div', { class: 'card' }, h('h5', {}, 'Classes (click a class to see its students)'), table), h('div', { class: 'grid2' }, cmp, rev)) : h('p', { class: 'mut' }, 'No students are placed in a class for this year yet.'));
  }

  // ---------- Fee structures ----------
  async function structures() {
    loading(); let d; try { d = await call('structures', { yearId: filters.yearId }); } catch (e) { failBox(e, structures); return; }
    let classId = (d.classes[0] || {}).id || ''; const smsg = h('p', { class: 'msg', role: 'status' }); const editor = h('div', {});
    const catName = (c) => st.categoryNames[c] || c;
    function paint() {
      const cur = d.structures.find((x) => x.classId === classId); const heads = ((cur || {}).heads || []).map((x) => ({ ...x }));
      const rowsBox = h('div', {});
      const headRow = (hd) => {
        const amount = h('input', { type: 'number', min: 0, step: 1, value: hd.frequency === 'installments' ? '' : (hd.amountPaise || 0) / 100, 'aria-label': 'Amount in rupees', disabled: !st.canWrite || hd.frequency === 'installments' });
        const due = h('input', { type: hd.frequency === 'monthly' || hd.frequency === 'quarterly' ? 'number' : 'date', min: 1, max: 28, value: hd.frequency === 'monthly' || hd.frequency === 'quarterly' ? hd.dueDay || 10 : hd.dueOn || d.year.startDate, 'aria-label': 'Due date or day', disabled: !st.canWrite || hd.frequency === 'installments' });
        const inst = h('input', { placeholder: 'Installments: 2026-04-10=5000, 2026-10-10=5000', value: (hd.installments || []).map((i) => i.dueOn + '=' + i.amountPaise / 100).join(', '), style: hd.frequency === 'installments' ? 'grid-column:1/-1' : 'display:none;grid-column:1/-1', disabled: !st.canWrite, 'aria-label': 'Installments' });
        const freq = h('select', { disabled: !st.canWrite, 'aria-label': 'How often', onchange: () => { hd.frequency = freq.value; read(); rowsBox.replaceChildren(...heads.map(headRow)); } }, FREQ.map(([v, l]) => h('option', { value: v, selected: v === (hd.frequency || 'once') }, l)));
        const name = h('input', { value: hd.name || '', placeholder: 'Fee name', maxLength: 60, disabled: !st.canWrite, 'aria-label': 'Fee name' });
        const cat = h('select', { disabled: !st.canWrite, 'aria-label': 'Category' }, st.categories.map((c) => h('option', { value: c, selected: c === hd.category }, catName(c))));
        const opt = h('input', { type: 'checkbox', checked: hd.optional === true, disabled: !st.canWrite }); const only = h('input', { type: 'checkbox', checked: hd.newOnly === true, disabled: !st.canWrite });
        const ids = h('input', { placeholder: 'Student ids for this optional fee, comma separated', value: (hd.studentIds || []).join(', '), style: hd.optional ? 'grid-column:1/-1' : 'display:none;grid-column:1/-1', disabled: !st.canWrite });
        opt.addEventListener('change', () => { ids.style.display = opt.checked ? '' : 'none'; });
        hd.read = () => { Object.assign(hd, { name: name.value.trim(), category: cat.value, frequency: freq.value, optional: opt.checked, newOnly: only.checked, studentIds: ids.value.split(/[\s,]+/).filter(Boolean),
          amount: Number(amount.value), ...(freq.value === 'monthly' || freq.value === 'quarterly' ? { dueDay: Number(due.value) } : { dueOn: due.value }),
          installments: inst.value.split(',').map((x) => x.trim()).filter(Boolean).map((x) => { const [dt, a] = x.split('='); return { dueOn: (dt || '').trim(), amount: Number(a) }; }) }); };
        return h('div', { class: 'hd' }, h('label', { class: 'f' }, 'Fee name', name), h('label', { class: 'f' }, 'Category', cat), h('label', { class: 'f' }, 'How often', freq), h('label', { class: 'f' }, 'Amount (Rs)' + (hd.frequency === 'monthly' ? ' per month' : hd.frequency === 'quarterly' ? ' per quarter' : ''), amount),
          h('label', { class: 'f' }, hd.frequency === 'monthly' || hd.frequency === 'quarterly' ? 'Due day of month' : 'Due date', due), h('span', { class: 'f', style: 'font-size:.8em;color:var(--mut)' }, h('label', {}, opt, ' Optional (chosen students)'), h('label', {}, only, ' New admissions only')),
          st.canWrite ? h('button', { class: 'b', type: 'button', 'aria-label': 'Remove this fee', onclick: () => { read(); heads.splice(heads.indexOf(hd), 1); rowsBox.replaceChildren(...heads.map(headRow)); } }, 'Remove') : h('span'), inst, ids);
      };
      const read = () => heads.forEach((x) => x.read && x.read());
      rowsBox.replaceChildren(...heads.map(headRow));
      const save = async (ev) => {
        read(); ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Saving.';
        try {
          const r = await call('structureSave', { yearId: d.year.id, classId, heads: heads.map(({ read: _r, amountPaise: _a, ...x }) => x), note: note.value });
          const i = r.impact; smsg.className = 'msg ok';
          smsg.replaceChildren('Saved as version ' + r.version + '. ' + i.students + ' student(s) in this class: ' + i.newBills + ' new bill(s), ' + i.changedUnpaid + ' unpaid bill(s) would change, ' + i.removedUnpaid + ' unpaid bill(s) would be cancelled, ' + i.lockedPaid + ' paid bill(s) stay as they are. ',
            h('label', {}, upd, ' Also update unpaid bills'), ' ', h('button', { class: 'b p', type: 'button', onclick: issue }, 'Issue bills now'));
          d = await call('structures', { yearId: d.year.id });
        } catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); } finally { ev.target.disabled = false; }
      };
      const upd = h('input', { type: 'checkbox' }); const note = h('input', { placeholder: 'Note for the history (optional)', maxLength: 200, style: 'min-width:260px' });
      const issue = async (ev) => { ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Issuing bills.';
        try { const r = await call('structureApply', { yearId: d.year.id, classId, updateUnpaid: upd.checked }); smsg.className = 'msg ok'; smsg.textContent = 'Done for ' + r.students + ' student(s): ' + r.created + ' new, ' + r.updated + ' updated, ' + r.cancelled + ' cancelled. Paid bills were not changed.'; }
        catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); ev.target.disabled = false; } };
      const history = h('div', {});
      const showHistory = async () => { history.replaceChildren(h('p', { class: 'mut' }, 'Loading history.')); try { const r = await call('structureLog', { yearId: d.year.id, classId });
        history.replaceChildren(r.versions.length ? dataTable(['Version', 'When', 'By', 'Fees', 'Note'], r.versions.map((v) => ['v' + v.version, new Date(v.at).toLocaleString('en-IN'), v.byEmail || '-', v.heads.map((x) => x.name + ' ' + money(x.amountPaise) + (x.frequency !== 'once' ? ' (' + x.frequency + ')' : '')).join('; '), v.note || ''])) : h('p', { class: 'mut' }, 'No saved versions yet.')); }
        catch (e) { history.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); } };
      const total = heads.reduce((t, x) => t + (x.frequency === 'monthly' ? (x.amountPaise || 0) * 12 : x.frequency === 'quarterly' ? (x.amountPaise || 0) * 4 : x.amountPaise || 0), 0);
      editor.replaceChildren(h('div', { class: 'card' }, h('h5', {}, h('span', {}, (d.classes.find((c) => c.id === classId) || {}).name + ' - ' + d.year.label + (cur ? ' (version ' + cur.version + ')' : ' (not set)')), h('span', { class: 'mut' }, 'Yearly total about ' + money(total))),
        rowsBox, st.canWrite ? h('div', { class: 'chips' }, h('button', { class: 'b', type: 'button', onclick: () => { read(); heads.push({ name: '', category: 'tuition', frequency: 'once', amountPaise: 0, dueOn: d.year.startDate }); rowsBox.replaceChildren(...heads.map(headRow)); } }, 'Add a fee'),
          note, h('button', { class: 'b p', type: 'button', onclick: save }, 'Save structure'), h('button', { class: 'b', type: 'button', onclick: issue }, 'Issue bills for this class')) : h('p', { class: 'mut' }, 'Only the owner can change fee structures.'),
        smsg, h('details', { ontoggle: (e) => { if (e.target.open) showHistory(); } }, h('summary', {}, 'Revision history'), history)));
    }
    const copyFrom = h('select', {}, st.years.filter((y) => y.id !== d.year.id).map((y) => h('option', { value: y.id }, y.label)));
    const copy = async (ev) => { if (!copyFrom.value) return; ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Copying.';
      try { const r = await call('structureCopy', { fromYearId: copyFrom.value, toYearId: d.year.id }); smsg.className = 'msg ok'; smsg.textContent = r.copied + ' class structure(s) copied, ' + r.skipped + ' skipped because this year already has them. Due dates moved to this year. Issue bills when ready.'; d = await call('structures', { yearId: d.year.id }); paint(); }
      catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); } finally { ev.target.disabled = false; } };
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'Academic year', yearSel()), h('label', { class: 'f' }, 'Class', h('select', { onchange: (e) => { classId = e.target.value; smsg.textContent = ''; paint(); } }, d.classes.map((c) => h('option', { value: c.id }, c.name + (d.structures.some((x) => x.classId === c.id) ? '' : ' (not set)'))))),
      st.canWrite && copyFrom.options.length ? h('span', { style: 'display:contents' }, h('label', { class: 'f' }, 'Copy all classes from', copyFrom), h('button', { class: 'b', type: 'button', onclick: copy }, 'Copy year')) : null,
      st.canWrite ? h('button', { class: 'b', type: 'button', style: 'margin-left:auto', onclick: async (ev) => { ev.target.disabled = true; smsg.className = 'msg'; smsg.textContent = 'Issuing bills for every class.'; try { const r = await call('structureApply', { yearId: d.year.id, classId: '' }); smsg.className = 'msg ok'; smsg.textContent = 'Done for ' + r.students + ' student(s): ' + r.created + ' new bill(s).'; } catch (e) { smsg.className = 'msg bad'; smsg.textContent = errText(e); } finally { ev.target.disabled = false; } } }, 'Issue bills for all classes') : null),
      h('p', { class: 'mut' }, 'Saving a structure never changes bills already issued. Issue bills to create the new ones; tick "Also update unpaid bills" to change bills nobody has paid yet. Paid bills always stay as they were.'), editor);
    paint();
  }

  // ---------- Collections: record a payment (G002 to G006, G010) ----------
  async function collections(extra) {
    if (!['owner', 'accountant'].includes(st.role)) { view.replaceChildren(h('p', { class: 'mut' }, 'Only the owner or the fee office records payments.')); return; }
    loading(); let d; try { d = await call('students', { yearId: filters.yearId }); } catch (e) { failBox(e, () => collections(extra)); return; }
    const cmsg = h('p', { class: 'msg', role: 'status' }); const info = h('p', { class: 'mut' });
    const stu = h('select', { 'aria-label': 'Student', onchange: () => showStudent() }, h('option', { value: '' }, 'Choose a student'), d.rows.map((r) => h('option', { value: r.studentId, selected: extra && extra.studentId === r.studentId }, r.name + ' (' + (r.admissionNo || r.studentId) + ') - ' + r.className + ' - owes ' + money(r.balancePaise))));
    const find = h('input', { type: 'search', placeholder: 'Type to find a student', oninput: () => { const q = find.value.toLowerCase(); [...stu.options].forEach((o, i) => { if (i) o.hidden = q && !o.textContent.toLowerCase().includes(q); }); } });
    const amount = h('input', { type: 'number', min: 1, step: 1, required: true, 'aria-label': 'Amount in rupees' }); const date = h('input', { type: 'date', value: st.today, max: st.today });
    const method = h('select', { onchange: () => fields() }, [['cash', 'Cash'], ['upi', 'UPI'], ['bank', 'Bank transfer'], ['cheque', 'Cheque'], ['card', 'Card (POS machine)'], ['other', 'Other']].map(([v, l]) => h('option', { value: v }, l)));
    const note = h('input', { placeholder: 'Note (optional)', maxLength: 120 }); const dup = h('input', { type: 'checkbox' }); const dupBox = h('label', { hidden: true }, dup, ' Record anyway (it is really a second payment)');
    const det = {}; const detBox = h('div', { class: 'chips' });
    const inp = (k, label, attrs) => { det[k] = h('input', attrs || {}); return h('label', { class: 'f' }, label, det[k]); };
    const sel = (k, label, opts) => { det[k] = h('select', {}, opts.map(([v, l]) => h('option', { value: v }, l))); return h('label', { class: 'f' }, label, det[k]); };
    function fields() { for (const k of Object.keys(det)) delete det[k]; const m = method.value;
      detBox.replaceChildren(...(m === 'upi' ? [inp('utr', 'UPI UTR / reference', { maxLength: 30, placeholder: '12-digit UTR' }), sel('app', 'App', [['', '-'], ['gpay', 'Google Pay'], ['phonepe', 'PhonePe'], ['paytm', 'Paytm'], ['bhim', 'BHIM'], ['bank_app', 'Bank app']]), inp('account', 'Received in (optional)', { maxLength: 40 })]
        : m === 'bank' ? [inp('utr', 'Transfer reference (UTR)', { maxLength: 30 }), sel('mode', 'Type', [['neft', 'NEFT'], ['rtgs', 'RTGS'], ['imps', 'IMPS'], ['other', 'Other']]), inp('senderBank', 'Sender bank (optional)', { maxLength: 40 })]
        : m === 'cheque' ? [inp('chequeNo', 'Cheque number', { maxLength: 6, inputMode: 'numeric' }), inp('chequeDate', 'Cheque date', { type: 'date' }), inp('bankName', 'Bank', { maxLength: 40 })]
        : m === 'card' ? [sel('cardType', 'Card', [['debit', 'Debit card'], ['credit', 'Credit card']]), inp('last4', 'Last 4 digits (optional)', { maxLength: 4, inputMode: 'numeric' }), sel('network', 'Network', [['', '-'], ['visa', 'Visa'], ['mastercard', 'Mastercard'], ['rupay', 'RuPay'], ['amex', 'Amex']]), inp('posRef', 'Machine reference (optional)', { maxLength: 30 })]
        : m === 'other' ? [inp('description', 'How it was paid', { maxLength: 60 }), inp('reference', 'Reference (optional)', { maxLength: 30 })] : [h('span', { class: 'mut' }, 'Cash: no reference needed.')]));
      if (m === 'cheque') detBox.append(h('p', { class: 'mut', style: 'width:100%' }, 'A cheque counts only after you mark it cleared in Transactions. The parent gets an acknowledgement now and the receipt when it clears.'));
    }
    async function showStudent() { const r = d.rows.find((x) => x.studentId === stu.value); info.textContent = r ? 'Billed ' + money(r.netPaise) + ', paid ' + money(r.paidPaise) + ', balance ' + money(r.balancePaise) + (r.overduePaise ? ' (' + money(r.overduePaise) + ' overdue)' : '') + (r.nextDueOn ? '. Next due ' + dmy(r.nextDueOn) : '') : ''; if (r && !amount.value && r.balancePaise > 0) amount.value = r.balancePaise / 100; }
    const save = async (ev) => { ev.preventDefault(); const b = ev.submitter || ev.target.querySelector('button'); b.disabled = true; cmsg.className = 'msg'; cmsg.textContent = 'Saving.';
      try {
        const r = await call('recordPayment', { studentId: stu.value, yearId: filters.yearId, amount: Number(amount.value), method: method.value, date: date.value, note: note.value, confirmDuplicate: dup.checked, details: Object.fromEntries(Object.entries(det).map(([k, e]) => [k, e.value])) });
        cmsg.className = 'msg ok'; cmsg.textContent = (r.pending ? 'Cheque saved, waiting to clear. Acknowledgement ' : 'Payment saved. Receipt ') + r.receiptNo + '.'; dup.checked = false; dupBox.hidden = true; amount.value = ''; note.value = '';
        showReceipt(async () => r.receipt, 'original'); d = await call('students', { yearId: filters.yearId }); showStudent();
      } catch (e) { cmsg.className = 'msg bad'; cmsg.textContent = errText(e); if (String(e.code) === 'functions/already-exists') dupBox.hidden = false; } finally { b.disabled = false; } };
    view.replaceChildren(h('div', { class: 'card' }, h('h5', {}, 'Record a payment'), h('form', { onsubmit: save },
      h('div', { class: 'chips' }, h('label', { class: 'f', style: 'flex:1;min-width:200px' }, 'Find', find), h('label', { class: 'f', style: 'flex:2;min-width:260px' }, 'Student', stu)), info,
      h('div', { class: 'chips' }, h('label', { class: 'f' }, 'Amount (Rs)', amount), h('label', { class: 'f' }, 'Paid on', date), h('label', { class: 'f' }, 'Method', method), h('label', { class: 'f', style: 'flex:1' }, 'Note', note)), detBox, dupBox,
      h('div', { class: 'chips', style: 'margin-top:8px' }, h('button', { class: 'b p', type: 'submit' }, 'Save payment and make receipt'))), cmsg,
      h('p', { class: 'mut' }, 'Every payment gets the next receipt number for this year. The same student, amount, method and date, or a reference number already used, is stopped as a possible duplicate.')));
    fields(); if (extra && extra.studentId) showStudent();
  }

  // ---------- Transactions (G001, G007, G008, G009) ----------
  async function transactions(extra) {
    const f = { from: '', to: '', method: '', status: '', q: '', studentId: (extra && extra.studentId) || '' };
    const yearRow = st.years.find((y) => y.id === filters.yearId) || st.years[0]; const [df, dt] = presetRange('month', st.today, yearRow); f.from = extra && extra.studentId ? yearRow.startDate : df; f.to = dt;
    const out = h('div', {}); const tmsg = h('p', { class: 'msg', role: 'status' });
    const STATUS_T = { posted: 'Paid', pending: 'Cheque waiting', bounced: 'Cheque bounced', reversed: 'Reversed', 'refund-done': 'Refunded', 'refund-requested': 'Refund asked', 'refund-processing': 'Refund in progress', 'refund-rejected': 'Refund rejected', 'pending-online': 'Online, not finished', abandoned: 'Online, abandoned', failed: 'Online, failed' };
    const pill = (x) => h('span', { class: 'pill ' + (x === 'posted' || x === 'refund-done' ? 'ok' : ['bounced', 'reversed', 'failed', 'abandoned', 'refund-rejected'].includes(x) ? 'bad' : 'warn') }, STATUS_T[x] || x);
    async function load() {
      out.replaceChildren(h('div', { class: 'skel' })); let d; try { d = await call('transactions', f); } catch (e) { out.replaceChildren(h('p', { class: 'msg bad' }, errText(e))); return; }
      const t = d.totals; const act = (label, fn) => h('button', { class: 'b', type: 'button', style: 'font-size:.78em;padding:3px 8px', onclick: fn }, label);
      const doIt = async (fn, done) => { tmsg.className = 'msg'; tmsg.textContent = 'Working.'; try { await fn(); tmsg.className = 'msg ok'; tmsg.textContent = done; load(); } catch (e) { tmsg.className = 'msg bad'; tmsg.textContent = errText(e); } };
      const canRec = ['owner', 'accountant'].includes(st.role);
      const actions = (r) => { const a = [];
        if (r.kind === 'payment' && r.status !== 'reversed') a.push(act('Receipt', () => showReceipt(() => call('receipt', { receiptNo: r.id }))));
        if (r.kind === 'refund' && r.status === 'refund-done' && r.receiptNo && r.receiptNo.startsWith('CN')) a.push(act('Credit note', () => creditNotePdf(call, r.id, schoolName)));
        if (canRec && r.kind === 'payment' && r.status === 'pending') { a.push(act('Cleared', () => doIt(() => call('chequeStatus', { paymentId: r.id, status: 'cleared' }), 'Cheque cleared. Receipt made.'))); a.push(act('Bounced', () => { const why = prompt('Why did the cheque bounce?', 'Insufficient funds'); if (why !== null) doIt(() => call('chequeStatus', { paymentId: r.id, status: 'bounced', reason: why }), 'Marked bounced. It does not count.'); })); }
        if (canRec && r.kind === 'payment' && r.status === 'posted') a.push(act('Refund', () => refundDialog(r)));
        if (st.canWrite && r.kind === 'payment' && r.status === 'posted' && r.method !== 'online') a.push(act('Reverse', () => { const why = prompt('Reverse receipt ' + r.receiptNo + ' for ' + money(r.paise) + '? Write the reason:'); if (why) doIt(() => call('reversePayment', { paymentId: r.id, reason: why }), 'Payment reversed.'); }));
        return h('span', { class: 'chips' }, a); };
      function refundDialog(r) {
        const amt = prompt('Refund how much (whole rupees) of ' + money(r.paise) + '?', String(r.paise / 100)); if (amt === null) return;
        const why = prompt('Reason for the refund:'); if (!why) return;
        const data = { paymentId: r.id, amount: Number(amt), reason: why };
        if (st.canWrite) { if (r.method === 'online') { if (!confirm('Refund ' + money(Number(amt) * 100) + ' to the parent through Razorpay now?')) { doIt(() => call('refundRequest', data), 'Refund request saved.'); return; } data.approveNow = true; }
          else { const how = prompt('How is the money paid back? Type cash, bank, upi or cheque', 'cash'); if (!how) return; data.approveNow = true; data.paidBy = how.trim().toLowerCase(); if (data.paidBy !== 'cash') { const ref = prompt('Reference of the money paid back (UTR or cheque number):'); if (!ref) return; data.reference = ref; } } }
        doIt(() => call('refundRequest', data), st.canWrite ? 'Refund done. Credit note made.' : 'Refund request sent to the owner.');
      }
      const csv = () => saveBlob(new Blob([csvText(['Date', 'Type', 'Receipt / note', 'Student', 'Method', 'Amount (Rs)', 'Status', 'Reference', 'Gateway fee (Rs)', 'GST on fee (Rs)', 'By', 'Reason'], d.rows.map((r) => [r.date, r.kind, r.receiptNo, r.name, METHOD[r.method] || r.method, r.paise / 100, STATUS_T[r.status] || r.status, r.ref, (r.feePaise || 0) / 100, (r.taxPaise || 0) / 100, r.by, r.reason]))], { type: 'text/csv' }), 'transactions-' + d.from + '-to-' + d.to + '.csv');
      out.replaceChildren(h('div', { class: 'kpis' }, [['Collected', money(t.collectedPaise)], ['Refunded', money(t.refundedPaise)], ['Cheques waiting', money(t.pendingPaise)], ['Razorpay fees + GST', money(t.gatewayFeePaise + t.gatewayTaxPaise)]].map(([n, v]) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v' }, v)))),
        h('div', { class: 'head', style: 'margin:8px 0' }, h('span', { class: 'mut' }, t.count + ' entries' + (t.failed ? ', ' + t.failed + ' failed, unfinished or bounced' : '') + (d.more ? ' (first 2000 shown; narrow the dates)' : '')), h('button', { class: 'b', type: 'button', onclick: csv }, 'CSV')),
        d.rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Date', 'Receipt', 'Student', 'Method', 'Amount', 'Status', 'Reference', ''].map((x, i) => h('th', { class: i === 4 ? 'r' : '' }, x)))),
          h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, dmy(r.date)), h('td', {}, r.receiptNo || '-'), h('td', {}, r.name), h('td', {}, METHOD[r.method] || r.method), h('td', { class: 'r', style: r.paise < 0 ? 'color:' + T.ruby : '' }, money(r.paise)),
            h('td', {}, pill(r.status), r.reason ? h('div', { class: 'mut' }, r.reason) : null), h('td', { class: 'mut' }, r.ref || ''), h('td', {}, actions(r))))))) : h('p', { class: 'mut' }, 'Nothing in these dates.'));
    }
    const fromI = h('input', { type: 'date', value: f.from, onchange: (e) => { f.from = e.target.value; load(); } }); const toI = h('input', { type: 'date', value: f.to, onchange: (e) => { f.to = e.target.value; load(); } });
    let qTimer = null;
    view.replaceChildren(h('div', { class: 'bar' }, h('label', { class: 'f' }, 'From', fromI), h('label', { class: 'f' }, 'To', toI),
      h('label', { class: 'f' }, 'Method', h('select', { onchange: (e) => { f.method = e.target.value; load(); } }, [['', 'All methods'], ...Object.entries(METHOD)].map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'f' }, 'Status', h('select', { onchange: (e) => { f.status = e.target.value; load(); } }, [['', 'All'], ['posted', 'Paid'], ['pending', 'Cheques waiting'], ['bounced', 'Bounced'], ['reversed', 'Reversed'], ['refund', 'Refunds'], ['pending-online', 'Online, not finished'], ['abandoned', 'Online, abandoned'], ['failed', 'Online, failed']].map(([v, l]) => h('option', { value: v }, l)))),
      h('label', { class: 'f', style: 'flex:1;min-width:160px' }, 'Search', h('input', { type: 'search', placeholder: 'Name, receipt, UTR, cheque no', oninput: (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { f.q = e.target.value; load(); }, 350); } })),
      f.studentId ? h('button', { class: 'b', type: 'button', onclick: () => { f.studentId = ''; load(); } }, 'Show all students') : null), tmsg, out);
    load();
  }

  // ---------- Refunds (G008, H009, I008) ----------
  async function refunds() {
    loading(); let d; try { d = await call('refunds'); } catch (e) { failBox(e, refunds); return; } const rmsg = h('p', { class: 'msg', role: 'status' });
    const decide = async (r, approve) => { const data = { refundId: r.id, approve };
      if (approve && r.route !== 'razorpay') { const how = prompt('How is the money paid back? Type cash, bank, upi or cheque', 'cash'); if (!how) return; data.paidBy = how.trim().toLowerCase(); if (data.paidBy !== 'cash') { const ref = prompt('Reference of the money paid back:'); if (!ref) return; data.reference = ref; } }
      if (approve && r.route === 'razorpay' && !confirm('Refund ' + money(r.paise) + ' to the parent through Razorpay now?')) return;
      if (!approve) { data.note = prompt('Why is it rejected?') || ''; }
      rmsg.className = 'msg'; rmsg.textContent = 'Working.'; try { await call('refundDecide', data); rmsg.className = 'msg ok'; rmsg.textContent = approve ? 'Refund done. Credit note made.' : 'Refund rejected.'; refunds(); } catch (e) { rmsg.className = 'msg bad'; rmsg.textContent = errText(e); } };
    const S2 = { requested: 'Waiting for owner', processing: 'Razorpay working', done: 'Done', rejected: 'Rejected' };
    view.replaceChildren(h('p', { class: 'mut' }, 'Ask for a refund from Transactions (Refund button). The owner approves it here. Razorpay payments go back to the parent through Razorpay; others are paid back by you and recorded with a reference. Each refund gets a credit note.'), rmsg,
      d.rows.length ? h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Asked', 'Student', 'Against receipt', 'Amount', 'Reason', 'Route', 'Status', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, d.rows.map((r) => h('tr', {}, h('td', {}, r.requestedAt ? new Date(r.requestedAt).toLocaleDateString('en-IN') : dmy(r.date)), h('td', {}, r.name), h('td', {}, r.receiptNo), h('td', { class: 'r' }, money(r.paise)), h('td', {}, r.reason, r.lastError ? h('div', { class: 'msg bad' }, r.lastError) : null),
          h('td', {}, r.route === 'razorpay' ? 'Razorpay' + (r.source ? ' (dashboard)' : '') : 'Paid back by school'), h('td', {}, S2[r.status] || r.status),
          h('td', {}, h('span', { class: 'chips' }, r.status === 'requested' && st.canWrite ? [h('button', { class: 'b p', type: 'button', onclick: () => decide(r, true) }, 'Approve'), h('button', { class: 'b', type: 'button', onclick: () => decide(r, false) }, 'Reject')] : null,
            r.creditNoteNo ? h('button', { class: 'b', type: 'button', onclick: () => creditNotePdf(call, r.id, schoolName, r) }, 'Credit note ' + r.creditNoteNo) : null))))))) : h('p', { class: 'mut' }, 'No refunds yet.'));
  }

  // ---------- Payment gateway (H006, H007, H008, H010) ----------
  async function gateway() {
    loading(); let hd; try { hd = await call('gatewayHealth'); } catch (e) { failBox(e, gateway); return; }
    if (!hd.connected) { view.replaceChildren(h('p', { class: 'mut' }, 'Razorpay is not connected. Connect it in the "Online fee payment (your own Razorpay)" box on this Fees page.')); return; }
    const gmsg = h('p', { class: 'msg', role: 'status' }); const rep = h('div', {});
    const canRec = ['owner', 'accountant'].includes(st.role);
    const health = () => h('div', { class: 'kpis' },
      [['Mode', hd.mode === 'live' ? 'LIVE (real money)' : 'TEST (no real money)', hd.keyId], ['Online payment', hd.enabled ? 'On' : 'Off', 'connected ' + (hd.connectedOn ? dmy(hd.connectedOn) : '')],
        ['Last sync', hd.lastSyncAt ? new Date(hd.lastSyncAt).toLocaleString('en-IN') : 'Not yet', hd.lastSyncAt ? (hd.lastSyncOk ? 'OK - ' + hd.lastResult.checked + ' checked, ' + hd.lastResult.recovered + ' recovered' : 'Failed: ' + hd.lastError) : 'runs every 6 hours'],
        ['Success rate (7 days)', pct(hd.week.successRate), hd.week.paid + ' paid of ' + hd.week.started + ' started, ' + hd.week.abandoned + ' abandoned, ' + hd.week.failed + ' failed'],
        ...(hd.keyCheck ? [['Key check', hd.keyCheck.ok ? 'Working' : 'Problem', hd.keyCheck.ok ? hd.keyCheck.ms + ' ms' : hd.keyCheck.error]] : [])]
        .map(([n, v, sub]) => h('div', { class: 'kpi' }, h('div', { class: 'n' }, n), h('div', { class: 'v', style: n === 'Key check' && !hd.keyCheck.ok ? 'color:' + T.ruby : '' }, v), h('div', { class: 's' }, sub))));
    const hBox = h('div', {}, health());
    const run = async (label, fn) => { gmsg.className = 'msg'; gmsg.textContent = label; try { await fn(); gmsg.textContent = ''; } catch (e) { gmsg.className = 'msg bad'; gmsg.textContent = errText(e); } };
    const yr = st.years.find((y) => y.id === filters.yearId) || st.years[0]; const [mf, mt] = presetRange('month', st.today, yr);
    const fromI = h('input', { type: 'date', value: mf }); const toI = h('input', { type: 'date', value: mt });
    const report = () => run('Asking Razorpay for settlements.', async () => { const r = await call('settlements', { from: fromI.value, to: toI.value }); const t = r.totals;
      rep.replaceChildren(r.note ? h('p', { class: 'mut' }, r.note) : null,
        dataTable(['Online money (' + dmy(r.from) + ' to ' + dmy(r.to) + ')', 'Amount'], [['Gross received online', money(t.grossPaise)], ['Refunded through Razorpay', '-' + money(t.refundsPaise)], ['Razorpay fees', '-' + money(t.feesPaise)], ['GST on Razorpay fees', money(t.taxPaise) + ' (inside the fees)'], ['Expected in your bank', money(t.netExpectedPaise)], ['Settled to your bank (in these dates)', money(t.settledPaise)], ['Payments not settled yet', t.unsettledCount + ' (' + money(t.unsettledPaise) + ')']]),
        r.settlements.length ? h('div', {}, h('h5', {}, 'Settlements'), dataTable(['Date', 'UTR', 'Amount', 'Fees', 'GST', 'Payments', 'Ours', 'Status'], r.settlements.map((x) => [new Date(x.at).toLocaleDateString('en-IN'), x.utr || '-', money(x.amountPaise), money(x.feesPaise), money(x.taxPaise), x.items, x.ourPayments + ' (' + money(x.ourAmountPaise) + ')', x.status]))) : null,
        r.unsettled.length ? h('details', {}, h('summary', {}, 'Payments not yet settled (' + r.unsettled.length + ')'), dataTable(['Receipt', 'Date', 'Amount', 'Razorpay id'], r.unsettled.map((u) => [u.receiptNo, dmy(u.date), money(u.paise), u.paymentId]))) : null); });
    view.replaceChildren(hBox, h('div', { class: 'chips', style: 'margin:10px 0' },
      canRec ? h('button', { class: 'b p', type: 'button', onclick: () => run('Checking Razorpay.', async () => { const r = await call('gatewaySync'); hd = await call('gatewayHealth'); hBox.replaceChildren(health()); gmsg.className = 'msg ok'; gmsg.textContent = 'Synced: ' + r.checked + ' payment(s) checked, ' + r.recovered + ' recorded that the browser missed, ' + r.feesFilled + ' fee(s) filled in, ' + r.failures + ' failure(s) noted, ' + r.dashboardRefunds + ' dashboard refund(s) booked.'; }) }, 'Sync with Razorpay now') : null,
      h('button', { class: 'b', type: 'button', onclick: () => run('Checking the keys.', async () => { hd = await call('gatewayHealth', { check: true }); hBox.replaceChildren(health()); }) }, 'Check the keys')), gmsg,
      h('div', { class: 'card' }, h('h5', {}, 'Settlements and charges'), h('div', { class: 'chips' }, h('label', { class: 'f' }, 'From', fromI), h('label', { class: 'f' }, 'To', toI), h('button', { class: 'b', type: 'button', onclick: report }, 'Show')), rep),
      h('p', { class: 'mut' }, 'Payments are confirmed by Razorpay\'s own records, never by the browser alone. Every 6 hours AZIZ also checks Razorpay for payments the browser missed, Razorpay fees and refunds made in your Razorpay dashboard. Test payments are never mixed into live totals: test and live keys are separate accounts.'));
  }

  // ---------- Settings ----------
  async function settings() {
    const lf = st.lateFee || {}; const m = h('p', { class: 'msg', role: 'status' });
    const on = h('input', { type: 'checkbox', checked: lf.on === true, disabled: !st.canWrite }); const grace = h('input', { type: 'number', min: 0, max: 90, value: lf.graceDays || 0, disabled: !st.canWrite });
    const flat = h('input', { type: 'number', min: 0, step: 1, value: (lf.flatPaise || 0) / 100, disabled: !st.canWrite }); const per = h('input', { type: 'number', min: 0, step: 1, value: (lf.perDayPaise || 0) / 100, disabled: !st.canWrite }); const cap = h('input', { type: 'number', min: 0, step: 1, value: (lf.capPaise || 0) / 100, disabled: !st.canWrite });
    const cats = h('input', { value: st.categories.filter((c) => !['tuition', 'admission', 'exam', 'transport', 'library', 'lab', 'computer', 'sports', 'hostel', 'uniform', 'books', 'development', 'excursion', 'events', 'canteen', 'other'].includes(c)).join(', '), placeholder: 'e.g. robotics, swimming', disabled: !st.canWrite, style: 'min-width:280px' });
    const save = async () => { m.className = 'msg'; m.textContent = 'Saving.'; try { await call('settingsSave', { lateFee: { on: on.checked, graceDays: Number(grace.value), flat: Number(flat.value), perDay: Number(per.value), cap: Number(cap.value) }, categories: cats.value.split(',').map((x) => x.trim()).filter(Boolean) }); st = await call('status'); m.className = 'msg ok'; m.textContent = 'Saved. Late fees are added once a day, early morning.'; } catch (e) { m.className = 'msg bad'; m.textContent = errText(e); } };
    const action = (label, what, confirmText) => h('button', { class: 'b', type: 'button', disabled: !st.canWrite, onclick: async (ev) => { if (confirmText && !confirm(confirmText)) return; ev.target.disabled = true; m.className = 'msg'; m.textContent = 'Working.'; try { const r = await call(what); m.className = 'msg ok'; m.textContent = what === 'rebuild' ? 'Rebuilt ' + r.students + ' student ledgers.' : 'Switched off.'; if (what === 'disable') setTimeout(() => mountFinOwner(box, { schoolId, schoolName, onEnabledChange }), 600); } catch (e) { m.className = 'msg bad'; m.textContent = errText(e); } finally { ev.target.disabled = false; } } }, label);
    view.replaceChildren(h('div', { class: 'card' }, h('h5', {}, 'Late fee'), h('p', { class: 'mut' }, 'Added as its own bill when a fee is still unpaid after the grace days. A flat amount, an amount per day, or both, up to the cap (0 = no cap). It stops growing once the fee is paid.'),
      h('div', { class: 'chips' }, h('label', {}, on, ' Charge late fees'), h('label', { class: 'f' }, 'Grace days', grace), h('label', { class: 'f' }, 'Flat (Rs)', flat), h('label', { class: 'f' }, 'Per day (Rs)', per), h('label', { class: 'f' }, 'Cap (Rs)', cap))),
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Your own fee categories'), h('p', { class: 'mut' }, 'Built in: ' + ['tuition', 'admission', 'exam', 'transport', 'library', 'lab', 'computer', 'sports', 'hostel', 'uniform', 'books', 'development', 'excursion', 'events', 'canteen', 'other'].map(catNameOf).join(', ') + '.'), cats),
      st.canWrite ? h('div', { class: 'chips', style: 'margin-top:10px' }, h('button', { class: 'b p', type: 'button', onclick: save }, 'Save settings')) : null,
      h('div', { class: 'card', style: 'margin-top:10px' }, h('h5', {}, 'Ledger'), h('p', { class: 'mut' }, 'Switched on ' + (st.enabledAt ? new Date(st.enabledAt).toLocaleString('en-IN') : '') + '. Rebuild recalculates every student from the stored records (the totals stay the same unless something was missed). Switching off returns the Fees page and parent portal to the old screens; the bills are kept.'),
        h('div', { class: 'chips' }, action('Rebuild all ledgers', 'rebuild'), action('Switch off', 'disable', 'Switch off the Financial Centre? The old Fees screens come back. Bills are kept and switching on again reuses them.'))), m);
    function catNameOf(c) { return st.categoryNames[c] || c; }
  }

  go('overview');
}

// Opens a receipt in the receipt designer (A4, A5, A6, thermal, PDF, print, share). load() returns the server's receipt; reprints are counted as duplicate copies.
async function showReceipt(load, copy = 'duplicate') {
  try { const r = await load(); if (!r) return; await openReceipt({ h }, { data: r, copy: r.kind === 'ack' ? 'original' : copy }); }
  catch (e) { alert(errText(e)); }
}
async function creditNotePdf(call, refundId, schoolName, row) {
  try {
    const d = row || (await call('refunds')).rows.find((x) => x.id === refundId); if (!d) return;
    const pdf = buildPdf({ centre: schoolName, title: 'Credit note ' + d.creditNoteNo, period: 'Refund against receipt ' + d.receiptNo, generatedAt: istNow(),
      kpis: [{ name: 'Refunded', value: money(d.paise) }, { name: 'Student', value: d.name }, { name: 'Date', value: dmy(d.date) }, { name: 'Paid back', value: d.route === 'razorpay' ? 'Through Razorpay' : 'By the school' }],
      sections: [{ title: 'Details', head: ['Item', 'Value'], rows: [['Credit note', d.creditNoteNo], ['Against receipt', d.receiptNo], ['Reason', d.reason], ['Amount', money(d.paise)]] }] });
    saveBlob(new Blob([pdf], { type: 'application/pdf' }), 'credit-note-' + d.creditNoteNo + '.pdf');
  } catch (e) { alert(errText(e)); }
}
// A student's profile (owner view and family view share it).
function profileView(p, { canWrite = false, onAdjust, reload, categories = [], names = {}, family = false, openReceipt: openR = null } = {}) {
  const out = h('div', {});
  out.append(h('div', { class: 'head' }, h('h4', {}, p.student.name + (p.student.admissionNo ? ' (' + p.student.admissionNo + ')' : '')), p.student.guardianName ? h('span', { class: 'mut' }, 'Parent: ' + p.student.guardianName) : null));
  if (!p.years.length) { out.append(h('p', { class: 'mut' }, 'No fee records yet.')); return out; }
  out.append(h('div', { class: 'kpis' }, h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Billed (all years)'), h('div', { class: 'v' }, money(p.lifetime.netPaise))), h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Paid'), h('div', { class: 'v' }, money(p.lifetime.paidPaise))),
    h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Outstanding'), h('div', { class: 'v' }, money(p.lifetime.balancePaise)), p.priorDuePaise ? h('div', { class: 's' }, money(p.priorDuePaise) + ' from earlier years') : null),
    h('div', { class: 'kpi' }, h('div', { class: 'n' }, 'Advance'), h('div', { class: 'v' }, money(p.lifetime.advancePaise)))));
  for (const y of p.years) {
    const t = y.totals; const msg = h('p', { class: 'msg', role: 'status' });
    const tiles = h('div', { class: 'tiles' }, y.months.map((m) => h('div', { class: 'tile ' + m.state, title: monthLabel(m.month) + ': ' + money(m.balancePaise) + ' to pay' }, h('b', {}, monthLabel(m.month)), money(m.netPaise), h('div', { class: 'mut' }, m.state === 'paid' ? 'Paid' : m.state === 'overdue' ? 'Overdue ' + money(m.overduePaise) : m.state === 'part' ? 'Part paid' : m.state === 'due' ? 'Due' : 'Upcoming'))));
    const bills = dataTable(['Fee', 'Due', 'Amount', 'Concession', 'Adjust', 'Net', 'Paid', 'Balance', 'Status'], y.bills.map((b) => [b.name, dmy(b.dueOn), money(b.grossPaise), b.concessionPaise ? '-' + money(b.concessionPaise) : '', b.adjustPaise ? money(b.adjustPaise) : '', money(b.netPaise), money(b.paidPaise), money(b.balancePaise),
      (b.overduePaise ? 'Overdue' : STATE[b.state] || b.state)]));
    const timeline = h('ul', { style: 'margin:0;padding-left:18px' }, y.timeline.map((e) => h('li', { style: 'margin:3px 0' }, dmy(e.date) + ' - ' + e.text + ' ' + money(e.paise))));
    const box = h('div', { class: 'card', style: 'margin-top:12px' }, h('h5', {}, h('span', {}, y.label + (y.className ? ' - ' + y.className + (y.sectionName ? ' ' + y.sectionName : '') : '')), statusPillPlain(t.status)),
      h('p', {}, 'Billed ' + money(t.grossPaise) + (t.concessionPaise ? ', concession -' + money(t.concessionPaise) : '') + (t.adjustPaise ? ', adjustments ' + money(t.adjustPaise) : '') + ' = ' + money(t.netPaise) + '. Paid ' + money(t.paidPaise) + '. Balance ' + money(t.balancePaise)
        + (t.overduePaise ? ' (' + money(t.overduePaise) + ' overdue)' : '') + (t.advancePaise ? '. Advance ' + money(t.advancePaise) : '') + (t.writtenOffPaise ? '. Written off ' + money(t.writtenOffPaise) : '') + '.'),
      y.months.length ? h('div', {}, h('h5', {}, 'Months'), tiles) : null,
      y.deadlines.length ? h('p', {}, h('b', {}, 'Next to pay: '), y.deadlines.slice(0, 4).map((x) => x.name + ' ' + money(x.balancePaise) + ' by ' + dmy(x.dueOn) + (x.overdue ? ' (overdue)' : '')).join('; ')) : h('p', { class: 'msg ok' }, 'Nothing left to pay for this year.'),
      h('details', { open: !family }, h('summary', {}, 'Bills'), bills), h('details', {}, h('summary', {}, 'Payment timeline'), timeline),
      y.payments.length ? h('details', { open: family }, h('summary', {}, 'Receipts'), h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Receipt', 'Date', 'Method', 'Amount', 'Status', ''].map((x) => h('th', {}, x)))),
        h('tbody', {}, y.payments.map((x) => h('tr', {}, h('td', {}, x.receiptNo), h('td', {}, dmy(x.date)), h('td', {}, METHOD[x.method] || x.method), h('td', { class: 'r' }, money(x.paise)),
          h('td', {}, x.voided ? 'Reversed' : x.status === 'pending' ? 'Cheque waiting' : x.status === 'bounced' ? 'Cheque bounced' : 'Paid'),
          h('td', {}, openR && !x.voided && x.status !== 'bounced' && (!family || x.hasReceipt) ? h('button', { class: 'b', type: 'button', style: 'font-size:.78em;padding:3px 8px', onclick: () => openR(x.id) }, x.status === 'pending' ? 'Acknowledgement' : 'Receipt') : null))))))) : null,
      y.concessions.length ? h('details', {}, h('summary', {}, 'Concessions'), dataTable(['Date', 'Kind', 'Amount'], y.concessions.map((c) => [dmy(c.givenOn), c.kind || '-', money(c.paise)]))) : null,
      !family && y.adjustments.length ? h('details', {}, h('summary', {}, 'Adjustments'), dataTable(['Date', 'Amount', 'Reason', 'By'], y.adjustments.map((a) => [dmy(a.date), money(a.paise), a.reason, a.byEmail]))) : null);
    if (canWrite && onAdjust) {
      const bill = h('select', {}, h('option', { value: '' }, 'New extra charge'), y.bills.map((b) => h('option', { value: b.id }, b.name + ' (' + money(b.netPaise) + ')')));
      const amt = h('input', { type: 'number', step: 1, placeholder: 'Rs (minus to reduce)', style: 'width:150px' }); const why = h('input', { placeholder: 'Reason (required)', maxLength: 200, style: 'min-width:200px' });
      const nm = h('input', { placeholder: 'Charge name', maxLength: 60 }); const cat = h('select', {}, categories.map((c) => h('option', { value: c }, names[c] || c)));
      const due = h('input', { type: 'date', value: p.today });
      const extraBox = h('span', { style: 'display:contents' }, nm, cat, due); bill.addEventListener('change', () => { extraBox.style.display = bill.value ? 'none' : 'contents'; });
      box.append(h('details', {}, h('summary', {}, 'Adjust a bill or add an extra charge'), h('div', { class: 'chips', style: 'margin-top:6px' }, bill, extraBox, amt, why,
        h('button', { class: 'b', type: 'button', onclick: async (ev) => { ev.target.disabled = true; msg.className = 'msg'; msg.textContent = 'Saving.';
          try { await onAdjust({ studentId: p.student.studentId, yearId: y.yearId, billId: bill.value || undefined, amount: Number(amt.value), reason: why.value, name: nm.value, category: cat.value, dueOn: due.value }); msg.className = 'msg ok'; msg.textContent = 'Saved.'; reload && reload(); }
          catch (e) { msg.className = 'msg bad'; msg.textContent = errText(e); ev.target.disabled = false; } } }, 'Save'))), msg);
    }
    out.append(box);
  }
  if (p.years.length > 1) out.append(h('div', { class: 'card', style: 'margin-top:12px' }, h('h5', {}, 'Year by year'), dataTable(['Year', 'Class', 'Billed', 'Paid', 'Balance'], p.years.map((y) => [y.label, y.className, money(y.totals.netPaise), money(y.totals.paidPaise), money(y.totals.balancePaise)]))));
  return out;
}
const statusPillPlain = (x) => h('span', { class: 'pill ' + (x === 'full' ? 'ok' : x === 'unpaid' ? 'bad' : x === 'partial' ? 'warn' : '') }, STATUS[x] || x);

function statementPdf(p, schoolName) {
  const sections = [];
  for (const y of p.years) {
    sections.push({ title: y.label + (y.className ? ' - ' + y.className : ''), note: 'Billed ' + money(y.totals.grossPaise) + ', concession ' + money(y.totals.concessionPaise) + ', net ' + money(y.totals.netPaise) + ', paid ' + money(y.totals.paidPaise) + ', balance ' + money(y.totals.balancePaise) + (y.totals.advancePaise ? ', advance ' + money(y.totals.advancePaise) : '') + '.',
      head: ['Fee', 'Due', 'Net', 'Paid', 'Balance'], rows: y.bills.map((b) => [b.name, dmy(b.dueOn), money(b.netPaise), money(b.paidPaise), money(b.balancePaise)]) });
    if (y.payments.length) sections.push({ title: 'Receipts ' + y.label, head: ['Receipt', 'Date', 'Method', 'Amount', 'Status'], rows: y.payments.map((x) => [x.receiptNo, dmy(x.date), METHOD[x.method] || x.method, money(x.paise), x.voided ? 'Voided' : 'Paid']) });
  }
  const pdf = buildPdf({ centre: schoolName, title: 'Fee statement', period: p.student.name + (p.student.admissionNo ? ' (' + p.student.admissionNo + ')' : ''), generatedAt: istNow(),
    kpis: [{ name: 'Billed', value: money(p.lifetime.netPaise) }, { name: 'Paid', value: money(p.lifetime.paidPaise) }, { name: 'Outstanding', value: money(p.lifetime.balancePaise) }, { name: 'Advance', value: money(p.lifetime.advancePaise) }], sections });
  saveBlob(new Blob([pdf], { type: 'application/pdf' }), 'fee-statement-' + fileSafe(p.student.name) + '.pdf');
}

// ================= parent portal =================
// Shows the family's bills when the school switched the Financial Centre on. onData(enabled, balancePaise) lets the old screen hide its summary.
export async function mountFinParent(box, { schoolId, studentId, schoolName = 'School', onData } = {}) {
  style(); box.replaceChildren();
  let p; try { p = (await httpsCallable(fns, 'schoolFinMine')({ schoolId, studentId })).data; } catch { if (onData) onData(false); return; }
  if (!p || !p.enabled) { if (onData) onData(false); return; }
  if (onData) onData(true, p.lifetime.balancePaise);
  const openR = (no) => showReceipt(async () => (await httpsCallable(fns, 'schoolFinMine')({ schoolId, studentId, receiptNo: no })).data.receipt);
  const root = h('div', { class: 'fc' }, h('div', { class: 'chips', style: 'margin-bottom:6px' }, h('button', { class: 'b', type: 'button', onclick: () => statementPdf(p, schoolName) }, 'Download fee statement (PDF)')), profileView(p, { family: true, openReceipt: openR }));
  box.append(root);
}

export const _test = { presetRange, money, short, pct };
