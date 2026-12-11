// Analytics for tuition and coaching owners: students, growth, retention, fees by session, older dues, promotion progress, expected vs received.
// Every number is worked out from your real records for the dates you choose, and each section says what it counts. CSV per section or everything, and print / save as PDF.
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === 'class') e.className = v; else if (k === 'style') e.style.cssText = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v); }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
  return e;
};
const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); for (const c of kids.flat()) if (c != null) e.append(c.nodeType ? c : document.createTextNode(String(c))); return e; };
const rupees = (p) => '₹' + ((p || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const say = (e) => String((e && (e.message || (e.details && e.details.message))) || 'Something went wrong. Please try again.').replace(/^functions\//, '');
const dmy = (s) => (s ? String(s).split('-').reverse().join('-') : '');
const pc = (v) => (v == null ? '—' : v + '%');
const cell = 'padding:.35rem .5rem;border-bottom:1px solid #8883;text-align:left;vertical-align:top';
const COLORS = ['#2e7d32', '#b8892b', '#b00020', '#1565c0', '#6a1b9a', '#546e7a'];
const PERIODS = [['daily', 'Today'], ['weekly', 'Last 7 days'], ['monthly', 'This month'], ['quarterly', 'This quarter'], ['halfyearly', 'This half-year'], ['yearly', 'This year'], ['session', 'An academic session'], ['custom', 'Choose dates']];
const csvCell = (v) => { const s = String(v == null ? '' : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCsv = (rows) => '﻿' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
function download(name, content) { const a = el('a', { href: URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })), download: name }); document.body.append(a); a.click(); a.remove(); }
const STATUS_NAME = { active: 'Active', paused: 'Paused', discontinued: 'Discontinued', graduated: 'Graduated', archived: 'Archived', inactive: 'Inactive' };

// Charts are drawn as plain SVG so they print and need no library.
export function barChart(items, { money = false, width = 520 } = {}) {
  const max = Math.max(1, ...items.map((i) => i.value)); const row = 26; const label = 130; const h = items.length * row + 6; const fmt = (v) => (money ? rupees(v) : String(v));
  return svg('svg', { viewBox: '0 0 ' + width + ' ' + h, width: '100%', style: 'max-width:' + width + 'px', role: 'img', 'aria-label': items.map((i) => i.label + ' ' + fmt(i.value)).join(', ') },
    items.map((i, n) => { const w = Math.round(((width - label - 90) * i.value) / max); return svg('g', {}, svg('text', { x: 0, y: n * row + 17, 'font-size': 12, fill: 'currentColor' }, i.label), svg('rect', { x: label, y: n * row + 4, width: Math.max(w, i.value ? 2 : 0), height: 16, rx: 3, fill: i.color || COLORS[n % COLORS.length] }), svg('text', { x: label + w + 6, y: n * row + 17, 'font-size': 12, fill: 'currentColor' }, fmt(i.value))); }));
}
export function groupChart(rows, keys, { money = true, width = 560 } = {}) {
  const max = Math.max(1, ...rows.flatMap((r) => keys.map((k) => r[k.key]))); const gw = Math.max(36, Math.floor((width - 10) / Math.max(rows.length, 1))); const w = Math.max(width, rows.length * gw + 10); const H = 170; const base = H - 28;
  return svg('svg', { viewBox: '0 0 ' + w + ' ' + H, width: '100%', style: 'max-width:' + w + 'px', role: 'img', 'aria-label': 'Chart: ' + keys.map((k) => k.label).join(' and ') + ' by month' },
    rows.map((r, n) => svg('g', {}, keys.map((k, j) => { const bh = Math.round(((base - 8) * r[k.key]) / max); const bw = Math.floor((gw - 8) / keys.length); return svg('rect', { x: 8 + n * gw + j * bw, y: base - bh, width: bw - 2, height: bh, rx: 2, fill: k.color }, svg('title', {}, r.month + ' ' + k.label + ': ' + (money ? rupees(r[k.key]) : r[k.key]))); }), svg('text', { x: 8 + n * gw, y: H - 10, 'font-size': 10, fill: 'currentColor' }, r.month.slice(2)))));
}

export function mountAnalytics({ body, inst, call }) {
  const tenantId = inst.tenantId; const api = (n, d) => call(n, { tenantId, ...(d || {}) });
  const root = el('div', { class: 'analytics' }); body.append(root);
  const S = { f: { period: 'monthly', month: '', sessionId: '', from: '', to: '', className: '' }, r: null, msg: '', bad: false, busy: false };
  const note = (t, bad) => el('p', { role: 'status', 'aria-live': 'polite', style: 'min-height:1.2em;margin:.4rem 0;color:' + (bad ? '#b00020' : '#2e7d32') }, t);
  const card = (k, v, color) => el('div', { style: 'border:1px solid #8884;border-radius:10px;padding:.6rem .8rem;min-width:130px' }, el('div', { style: 'font-size:.85em;opacity:.8' }, k), el('div', { style: 'font-size:1.25em;font-weight:600' + (color ? ';color:' + color : '') }, v));
  const table = (heads, rows) => el('div', { style: 'overflow:auto' }, el('table', { style: 'border-collapse:collapse;width:100%;min-width:420px' }, el('thead', {}, el('tr', {}, heads.map((t) => el('th', { style: cell }, t)))), el('tbody', {}, rows.map((r) => el('tr', {}, r.map((c) => el('td', { style: cell }, c)))))));
  const field = (label, input) => el('label', { style: 'display:inline-block;margin:.2rem .8rem .2rem 0' }, el('span', { style: 'display:block;font-size:.85em;opacity:.85' }, label), input);
  const sel = (opts, value, onchange) => { const s = el('select', {}, opts.map(([v, t]) => el('option', { value: v, ...(v === value ? { selected: 'selected' } : {}) }, t))); s.addEventListener('change', () => onchange(s.value)); return s; };
  const run = async () => { S.busy = true; draw(); try { S.r = await api('tuitionAnalytics', S.f); S.msg = ''; S.bad = false; } catch (e) { S.msg = say(e); S.bad = true; } S.busy = false; draw(); };
  const section = (id, title, def, kids, csv) => el('section', { style: 'border:1px solid #8883;border-radius:12px;padding:.8rem 1rem;margin:1rem 0', 'aria-labelledby': 'an-' + id }, el('div', { style: 'display:flex;justify-content:space-between;gap:.5rem;flex-wrap:wrap;align-items:center' }, el('h3', { id: 'an-' + id, style: 'margin:0' }, title), csv ? el('button', { type: 'button', class: 'an-hide', onclick: () => download('AZIZ-' + id + '-' + S.r.range.from + '-to-' + S.r.range.to + '.csv', toCsv(csv())) }, 'Download CSV') : null), el('p', { style: 'opacity:.75;margin:.3rem 0 .6rem;font-size:.9em' }, def), ...kids);

  function filters() {
    const f = S.f; const m = el('input', { type: 'month', value: f.month, 'aria-label': 'Month' }); m.addEventListener('change', () => { f.month = m.value; });
    const a = el('input', { type: 'date', value: f.from }), b = el('input', { type: 'date', value: f.to }); a.addEventListener('change', () => { f.from = a.value; }); b.addEventListener('change', () => { f.to = b.value; });
    return el('div', { class: 'an-hide', style: 'margin:.5rem 0' }, field('Period', sel(PERIODS, f.period, (v) => { f.period = v; draw(); })), f.period === 'monthly' ? field('Month (optional)', m) : null,
      f.period === 'session' ? field('Session', sel([['', 'Current'], ...((S.r && S.r.sessions) || []).map((s) => [s.id, s.name])], f.sessionId, (v) => { f.sessionId = v; })) : null, f.period === 'custom' ? [field('From', a), field('To', b)] : null,
      field('Class', sel([['', 'All classes'], ...((S.r && S.r.classes) || []).map((c) => [c, c])], f.className, (v) => { f.className = v; })), el('button', { type: 'button', class: 'gold', disabled: S.busy, onclick: run }, 'Show'), ' ',
      S.r ? el('button', { type: 'button', onclick: () => { document.body.classList.add('an-printing'); window.print(); setTimeout(() => document.body.classList.remove('an-printing'), 500); } }, 'Print or save as PDF') : null, ' ',
      S.r ? el('button', { type: 'button', onclick: () => download('AZIZ-analytics-' + S.r.range.from + '-to-' + S.r.range.to + '.csv', toCsv(allCsv())) }, 'Download everything (CSV)') : null);
  }
  function allCsv() { const r = S.r; const out = [['AZIZ analytics', r.institutionName], ['Period', dmy(r.range.from) + ' to ' + dmy(r.range.to)], ['Class', r.meta.className || 'All']]; for (const s of SECTIONS) { out.push([], [s.title], ...s.csv(r)); } return out; }
  const SECTIONS = [
    { id: 'status', title: 'Students by status', csv: (r) => [['Status', 'Students'], ...Object.entries(r.status.distribution).map(([k, v]) => [STATUS_NAME[k] || k, v]), [], ['Class', 'Active', 'Paused', 'Discontinued', 'Graduated', 'Archived'], ...r.status.byClass.map((c) => [c.className, c.active, c.paused, c.discontinued, c.graduated, c.archived])] },
    { id: 'growth', title: 'Admissions and growth', csv: (r) => [['Month', 'Admitted', 'Left', 'Graduated', 'Net change'], ...r.growth.months.map((m) => [m.month, m.admitted, m.left, m.graduated, m.net])] },
    { id: 'retention', title: 'Retention and dropout', csv: (r) => [['Class', 'Active before period', 'Dropped out', 'Dropout %'], ...r.retention.byClass.map((c) => [c.className, c.opening, c.dropped, c.dropoutPercent == null ? '' : c.dropoutPercent]), ['All', r.retention.opening, r.retention.dropped, r.retention.dropoutPercent == null ? '' : r.retention.dropoutPercent]] },
    { id: 'sessions', title: 'Fees by session', csv: (r) => [['Session', 'Current charges', 'Historical receivables', 'Discounts', 'Waived', 'Collected', 'Outstanding', 'Collected %'], ...r.sessions.rows.map((s) => [s.name, s.current / 100, s.historical / 100, s.discounts / 100, s.waived / 100, s.collected / 100, s.outstanding / 100, s.collectionPercent == null ? '' : s.collectionPercent]), ['Advance credits', r.sessions.advanceCreditsPaise / 100]] },
    { id: 'older-dues', title: 'Older dues recovery', csv: (r) => [['Measure', 'Rupees'], ['Still owed from before ' + r.recovery.sinceCycle, r.recovery.owedNowPaise / 100], ['Recovered in the period', r.recovery.recoveredPaise / 100], ['Recovery %', r.recovery.recoveryPercent == null ? '' : r.recovery.recoveryPercent], [], ['Age', 'Owed'], ...r.recovery.aging.map((a) => [a.name, a.paise / 100]), [], ['Student', 'Class', 'Owed'], ...r.recovery.top.map((t) => [t.name, t.className, t.paise / 100])] },
    { id: 'promotion', title: 'Promotion progress', csv: (r) => [['Measure', 'Students'], ['Enrolled in ' + r.promotion.from, r.promotion.total], ['Decided for ' + r.promotion.to, r.promotion.decided], ['Still to decide', r.promotion.pending], ...Object.entries(r.promotion.kinds).map(([k, v]) => [k, v])] },
    { id: 'collections', title: 'Expected and received fees', csv: (r) => [['Month', 'Expected', 'Received'], ...r.collections.months.map((m) => [m.month, m.expectedPaise / 100, m.receivedPaise / 100]), [], ['Received in the period', r.collections.receivedPaise / 100], ['For this period\'s fees', r.collections.split.thisPeriod / 100], ['Older dues', r.collections.split.older / 100], ['Fees due later', r.collections.split.ahead / 100], ['Advance', r.collections.split.advance / 100]] },
  ];
  const csvFor = (id) => () => SECTIONS.find((s) => s.id === id).csv(S.r);

  function results() {
    const r = S.r; const st = r.status, g = r.growth, rt = r.retention, ss = r.sessions, rc = r.recovery, pr = r.promotion, co = r.collections; const k = [];
    k.push(section('status', 'Students by status', st.note, [el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.4rem 0' }, card('All students', st.total), ...Object.entries(st.distribution).map(([key, v], i) => card(STATUS_NAME[key] || key, v, COLORS[i % COLORS.length]))), st.total ? barChart(Object.entries(st.distribution).map(([key, v], i) => ({ label: STATUS_NAME[key] || key, value: v, color: COLORS[i % COLORS.length] }))) : null,
      st.byClass.length > 1 ? table(['Class', 'Active', 'Paused', 'Discontinued', 'Graduated', 'Archived'], st.byClass.map((c) => [c.className, c.active, c.paused, c.discontinued, c.graduated, c.archived])) : null], csvFor('status')));
    k.push(section('growth', 'Admissions and growth', g.note, [el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.4rem 0' }, card('Admitted in the period', g.admitted), card('Active at start', g.activeAtStart), card('Active at end', g.activeAtEnd), card('Change', (g.change > 0 ? '+' : '') + g.change + ' (' + pc(g.growthPercent) + ')', g.change < 0 ? '#b00020' : '#2e7d32')),
      groupChart(g.months, [{ key: 'admitted', label: 'Admitted', color: '#2e7d32' }, { key: 'left', label: 'Left', color: '#b00020' }], { money: false }), table(['Month', 'Admitted', 'Left', 'Graduated', 'Net'], g.months.map((m) => [m.month, m.admitted, m.left, m.graduated, m.net]))], csvFor('growth')));
    k.push(section('retention', 'Retention and dropout', rt.note, [el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.4rem 0' }, card('Active before the period', rt.opening), card('Dropped out', rt.dropped, rt.dropped ? '#b00020' : ''), card('Graduated', rt.graduated), card('Retention', pc(rt.retentionPercent), '#2e7d32'), card('Dropout', pc(rt.dropoutPercent), rt.dropped ? '#b00020' : '')),
      rt.byClass.length ? table(['Class', 'Active before', 'Dropped out', 'Dropout %'], rt.byClass.map((c) => [c.className, c.opening, c.dropped, pc(c.dropoutPercent)])) : null], csvFor('retention')));
    k.push(section('sessions', 'Fees by session', ss.note, [ss.rows.length ? table(['Session', 'Current charges', 'Historical receivables', 'Discounts', 'Waived', 'Collected', 'Outstanding', 'Collected %'], ss.rows.map((s) => [s.name, rupees(s.current), rupees(s.historical), rupees(s.discounts), rupees(s.waived), rupees(s.collected), rupees(s.outstanding), pc(s.collectionPercent)])) : el('p', {}, 'No fees yet.'), el('p', {}, 'Advance credits held: ' + rupees(ss.advanceCreditsPaise))], csvFor('sessions')));
    k.push(section('older-dues', 'Older dues recovery', rc.note, [el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.4rem 0' }, card('Still owed (older)', rupees(rc.owedNowPaise), rc.owedNowPaise ? '#b00020' : ''), card('Recovered in the period', rupees(rc.recoveredPaise), '#2e7d32'), card('Recovery', pc(rc.recoveryPercent)), card('Students owing', rc.students)),
      rc.owedNowPaise ? barChart(rc.aging.map((a) => ({ label: a.name, value: a.paise })), { money: true }) : null, rc.top.length ? table(['Student', 'Class', 'Owed'], rc.top.map((t) => [t.name, t.className, rupees(t.paise)])) : null], csvFor('older-dues')));
    k.push(section('promotion', 'Promotion progress', pr.note, [pr.total ? el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.4rem 0' }, card('Enrolled in ' + pr.from, pr.total), card('Decided', pr.decided, '#2e7d32'), card('Still to decide', pr.pending, pr.pending ? '#b8892b' : ''), card('Progress', pc(pr.progressPercent))) : null, pr.total ? barChart([{ label: 'Decided', value: pr.decided, color: '#2e7d32' }, { label: 'Still to decide', value: pr.pending, color: '#b8892b' }]) : null, Object.keys(pr.kinds).length ? table(['Decision', 'Students'], Object.entries(pr.kinds).map(([a, b]) => [a, b])) : null], csvFor('promotion')));
    k.push(section('collections', 'Expected and received fees', co.note, [el('div', { style: 'display:flex;gap:.6rem;flex-wrap:wrap;margin:.4rem 0' }, card('Expected (fees due)', rupees(co.expectedPaise)), card('Collected of those', rupees(co.collectedOfExpectedPaise), '#2e7d32'), card('Still pending', rupees(co.pendingOfExpectedPaise), co.pendingOfExpectedPaise ? '#b00020' : ''), card('Collection', pc(co.collectionPercent)), card('Received in the period', rupees(co.receivedPaise))),
      table(['Received in the period went to', 'Rupees'], [['This period\'s fees', rupees(co.split.thisPeriod)], ['Older dues', rupees(co.split.older)], ['Fees due later', rupees(co.split.ahead)], ['Advance', rupees(co.split.advance)]]), groupChart(co.months, [{ key: 'expectedPaise', label: 'Expected', color: '#b8892b' }, { key: 'receivedPaise', label: 'Received', color: '#2e7d32' }]),
      el('p', { style: 'font-size:.85em' }, el('span', { style: 'color:#b8892b' }, '■ Expected  '), el('span', { style: 'color:#2e7d32' }, '■ Received'))], csvFor('collections')));
    return k;
  }
  function draw() {
    if (!document.getElementById('an-style')) document.head.appendChild(el('style', { id: 'an-style' }, '@media print{body.an-printing *{visibility:hidden!important}body.an-printing .analytics,body.an-printing .analytics *{visibility:visible!important}body.an-printing .analytics{position:absolute;left:0;top:0;width:100%}body.an-printing .an-hide{display:none!important}}'));
    const kids = [el('h2', {}, 'Analytics'), S.busy ? el('p', {}, 'Please wait…') : null, note(S.msg, S.bad), filters()];
    if (S.r) kids.push(el('p', { style: 'opacity:.85' }, (S.r.institutionName ? S.r.institutionName + ' · ' : '') + S.r.range.label + ': ' + dmy(S.r.range.from) + ' to ' + dmy(S.r.range.to) + (S.r.meta.className ? ' · ' + S.r.meta.className : ' · all classes') + ' · ' + S.r.meta.students + ' students'), ...results());
    root.replaceChildren(...kids.filter(Boolean));
  }
  draw(); run();
}
