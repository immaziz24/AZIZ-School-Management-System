// AZIZ Intelligence, Phase 1: financial analytics for the owner of a coaching centre.
// Every number comes from the owner-only coachingIntelligence callable. Nothing is invented here: when the server has too little data it sends null and this page shows "N/A".
const NS = 'http://www.w3.org/2000/svg';
const GOLD = '#D8B45F'; const GOLD2 = '#EACB80'; const POS = '#35C98D'; const NEG = '#EF6464'; const WARN = '#F2AD55'; const INFO = '#60A5FA'; const VIOLET = '#A78BFA';
const THEMES = { dark: { bg: '#131C2C', text: '#F5F7FA', mut: '#94A3B8', grid: '#243049' }, light: { bg: '#FFFFFF', text: '#0F172A', mut: '#64748B', grid: '#E2E8F0' } };
const SIZES = { '1920x1080': [1920, 1080], '3840x2160': [3840, 2160], '1080x1080': [1080, 1080], '1080x1920': [1080, 1920] };
const PERIODS = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['quarter', 'Quarterly'], ['half', 'Half-yearly'], ['year', 'Yearly'], ['all', 'All time'], ['custom', 'Custom']];
const PAGES = ['Executive Overview', 'Students', 'Classes & Batches', 'Fees & Collections', 'Revenue', 'Expenses', 'Profit & Cash Flow'];
const METHOD_NAMES = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', card: 'Card', other: 'Other' };
export { PAGES };

// ---------- dates (all in Asia/Kolkata calendar days, as plain YYYY-MM-DD text) ----------
const istToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const ms = (d) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
const fromMs = (n) => new Date(n).toISOString().slice(0, 10);
const addD = (d, n) => fromMs(ms(d) + n * 86400000);
const lastOfMonth = (y, m) => fromMs(Date.UTC(y, m, 0));
const pad = (n) => String(n).padStart(2, '0');
const monthStart = (y, m) => y + '-' + pad(m) + '-01';
const shiftMonths = (d, n) => { const t = Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + n; const y = Math.floor(t / 12); const m = (t % 12) + 1; return monthStart(y, m); };
const dmy = (d) => (d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '');
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (d) => ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4);
const mondayOf = (d) => { const wd = (new Date(ms(d)).getUTCDay() + 6) % 7; return addD(d, -wd); };
const fyStart = (d) => { const y = Number(d.slice(0, 4)); return Number(d.slice(5, 7)) >= 4 ? y : y - 1; };

// The range for a period type around an anchor day. Quarters and half years follow the Indian financial year (April to March).
export function rangeFor(type, anchor, custom) {
  if (type === 'day') return { from: anchor, to: anchor };
  if (type === 'week') { const f = mondayOf(anchor); return { from: f, to: addD(f, 6) }; }
  if (type === 'month') { const y = Number(anchor.slice(0, 4)); const m = Number(anchor.slice(5, 7)); return { from: monthStart(y, m), to: lastOfMonth(y, m) }; }
  if (type === 'quarter') { const fy = fyStart(anchor); const m = Number(anchor.slice(5, 7)); const idx = Math.floor(((m - 4 + 12) % 12) / 3); const f = shiftMonths(monthStart(fy, 4), idx * 3); return { from: f, to: addD(shiftMonths(f, 3), -1) }; }
  if (type === 'half') { const fy = fyStart(anchor); const m = Number(anchor.slice(5, 7)); const idx = Math.floor(((m - 4 + 12) % 12) / 6); const f = shiftMonths(monthStart(fy, 4), idx * 6); return { from: f, to: addD(shiftMonths(f, 6), -1) }; }
  if (type === 'year') { const fy = fyStart(anchor); return { from: monthStart(fy, 4), to: lastOfMonth(fy + 1, 3) }; }
  if (type === 'all') return { from: addD(anchor, -1800), to: anchor };
  return { from: custom.from, to: custom.to };
}
// Move to the neighbouring period (dir = -1 or +1).
export function stepAnchor(type, anchor, dir) {
  if (type === 'day') return addD(anchor, dir); if (type === 'week') return addD(anchor, 7 * dir); if (type === 'month') return shiftMonths(anchor, dir);
  if (type === 'quarter') return shiftMonths(anchor, 3 * dir); if (type === 'half') return shiftMonths(anchor, 6 * dir); if (type === 'year') return shiftMonths(anchor, 12 * dir); return anchor;
}
export function compareRange(type, range, mode) {
  if (mode === 'none') return { prevFrom: '', prevTo: '' };
  if (mode === 'year') return { prevFrom: shiftMonths(range.from, -12).slice(0, 8) + range.from.slice(8), prevTo: range.to > range.from && range.to.slice(5) === '02-29' ? shiftMonths(range.to, -12).slice(0, 8) + '28' : shiftMonths(range.to, -12).slice(0, 8) + range.to.slice(8) };
  const len = Math.round((ms(range.to) - ms(range.from)) / 86400000) + 1;
  if (['month', 'quarter', 'half', 'year'].includes(type)) { const n = { month: 1, quarter: 3, half: 6, year: 12 }[type]; const f = shiftMonths(range.from, -n); return { prevFrom: f, prevTo: addD(range.from, -1) }; }
  return { prevFrom: addD(range.from, -len), prevTo: addD(range.from, -1) };
}
export const grainFor = (range) => { const len = Math.round((ms(range.to) - ms(range.from)) / 86400000) + 1; return len <= 45 ? 'day' : len <= 120 ? 'week' : 'month'; };
export function periodLabel(type, range) {
  if (type === 'day') return dmy(range.from); if (type === 'month') return monthName(range.from);
  if (type === 'year') return 'FY ' + range.from.slice(0, 4) + '-' + range.to.slice(2, 4); if (type === 'all') return 'All time';
  if (type === 'quarter') return 'Q' + (Math.floor(((Number(range.from.slice(5, 7)) - 4 + 12) % 12) / 3) + 1) + ' FY ' + range.from.slice(0, 4) + '-' + String(fyStart(range.from) + 1).slice(2);
  if (type === 'half') return 'H' + (Math.floor(((Number(range.from.slice(5, 7)) - 4 + 12) % 12) / 6) + 1) + ' FY ' + range.from.slice(0, 4) + '-' + String(fyStart(range.from) + 1).slice(2);
  return dmy(range.from) + ' to ' + dmy(range.to);
}

// ---------- number formats ----------
export const money = (p) => (p === null || p === undefined ? 'N/A' : (p < 0 ? '-' : '') + '₹' + (Math.abs(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
export const short = (p) => { if (p === null || p === undefined) return 'N/A'; const r = Math.abs(p) / 100; const s = p < 0 ? '-' : ''; if (r >= 1e7) return s + '₹' + (r / 1e7).toFixed(2).replace(/\.?0+$/, '') + 'Cr'; if (r >= 1e5) return s + '₹' + (r / 1e5).toFixed(2).replace(/\.?0+$/, '') + 'L'; if (r >= 1e3) return s + '₹' + (r / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return s + '₹' + Math.round(r); };
const pctText = (v) => (v === null || v === undefined ? 'N/A' : v + '%');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Change against the comparison period. Returns null when there is nothing to compare with.
export function change(cur, prev) { if (cur === null || cur === undefined || prev === null || prev === undefined) return null; if (prev === 0) return cur === 0 ? { pct: 0, dir: 0 } : { pct: null, dir: cur > 0 ? 1 : -1 }; return { pct: Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10, dir: cur > prev ? 1 : cur < prev ? -1 : 0 }; }
const axisMax = (v) => { if (v <= 0) return 100; const p = 10 ** Math.floor(Math.log10(v)); const n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p; };
const csvCell = (v) => '"' + String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@\t\r])/, "'$1") + '"';
const rupeeCsv = (p) => (p === null || p === undefined ? '' : (p / 100).toFixed(2));

// ---------- SVG charts. Each returns an SVG string so the same picture can be shown on screen and exported as a PNG in either theme. ----------
const W = 640; const H = 300;
const open = (t, w = W, h = H) => '<svg xmlns="' + NS + '" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" font-family="Inter,Segoe UI,Arial,sans-serif">' + '<rect width="' + w + '" height="' + h + '" fill="' + t.bg + '"/>';
const legend = (t, items, y) => { let x = 16; return items.map((it) => { const g = '<rect x="' + x + '" y="' + (y - 8) + '" width="10" height="10" rx="2" fill="' + it.color + '"/><text x="' + (x + 15) + '" y="' + y + '" font-size="11" fill="' + t.mut + '">' + esc(it.name) + '</text>'; x += 24 + it.name.length * 6.3; return g; }).join(''); };
export function svgBars(t, { cats, series, stacked, fmt = short, tip = money }) {
  const L = 52; const R = 12; const T = 30; const B = 44; const pw = W - L - R; const ph = H - T - B; const n = cats.length || 1;
  const totals = cats.map((_, i) => (stacked ? series.reduce((a, s) => a + Math.max(0, s.vals[i] || 0), 0) : Math.max(0, ...series.map((s) => s.vals[i] || 0))));
  const top = axisMax(Math.max(1, ...totals)); const y = (v) => T + ph - (v / top) * ph; let out = open(t) + legend(t, series, 16);
  for (let k = 0; k <= 4; k++) { const v = (top / 4) * k; out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + t.grid + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" font-size="10" text-anchor="end" fill="' + t.mut + '">' + esc(fmt(v)) + '</text>'; }
  const slot = pw / n; const bw = Math.max(2, Math.min(36, (slot * 0.72) / (stacked ? 1 : series.length)));
  cats.forEach((c, i) => { const cx = L + slot * i + slot / 2; let acc = 0;
    series.forEach((s, j) => { const v = Math.max(0, s.vals[i] || 0); const h = (v / top) * ph; const x = stacked ? cx - bw / 2 : cx - (bw * series.length) / 2 + bw * j; const yy = stacked ? y(acc + v) : y(v); acc += v; if (h > 0) out += '<rect x="' + x.toFixed(1) + '" y="' + yy.toFixed(1) + '" width="' + (bw - 1).toFixed(1) + '" height="' + h.toFixed(1) + '" rx="2" fill="' + s.color + '"><title>' + esc(c + ' · ' + s.name + ': ' + tip(v)) + '</title></rect>'; });
    if (n <= 16 || i % Math.ceil(n / 16) === 0) out += '<text x="' + cx.toFixed(1) + '" y="' + (H - B + 16) + '" font-size="10" text-anchor="middle" fill="' + t.mut + '">' + esc(c) + '</text>'; });
  return out + '</svg>';
}
export function svgLines(t, { cats, series, fmt = short, area, tip = money }) {
  const L = 52; const R = 14; const T = 30; const B = 44; const pw = W - L - R; const ph = H - T - B; const n = cats.length;
  const all = series.flatMap((s) => s.vals.map((v) => v || 0)); const dots = (s) => s.vals.map((v, i) => [v, i]).filter(([v]) => v !== null && v !== undefined); const lo = Math.min(0, ...all); const hi = Math.max(1, ...all); const top = axisMax(hi); const bot = lo < 0 ? -axisMax(-lo) : 0;
  const y = (v) => T + ph - ((v - bot) / (top - bot)) * ph; const x = (i) => L + (n <= 1 ? pw / 2 : (pw * i) / (n - 1)); let out = open(t) + legend(t, series, 16);
  for (let k = 0; k <= 4; k++) { const v = bot + ((top - bot) / 4) * k; out += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="' + t.grid + '"/><text x="' + (L - 6) + '" y="' + (y(v) + 3) + '" font-size="10" text-anchor="end" fill="' + t.mut + '">' + esc(fmt(v)) + '</text>'; }
  series.forEach((s) => { const pts = dots(s).map(([v, i]) => x(i).toFixed(1) + ',' + y(v).toFixed(1)); if (area && pts.length > 1) out += '<polygon points="' + x(0).toFixed(1) + ',' + y(0).toFixed(1) + ' ' + pts.join(' ') + ' ' + x(n - 1).toFixed(1) + ',' + y(0).toFixed(1) + '" fill="' + s.color + '" opacity="0.14"/>';
    out += '<polyline fill="none" stroke="' + s.color + '" stroke-width="2.2" stroke-linejoin="round" stroke-dasharray="' + (s.dash || '') + '" points="' + pts.join(' ') + '"/>'; dots(s).forEach(([v, i]) => { out += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v || 0).toFixed(1) + '" r="3" fill="' + s.color + '"><title>' + esc(cats[i] + ' · ' + s.name + ': ' + (v === null || v === undefined ? 'N/A' : tip(v))) + '</title></circle>'; }); });
  cats.forEach((c, i) => { if (n <= 16 || i % Math.ceil(n / 16) === 0) out += '<text x="' + x(i).toFixed(1) + '" y="' + (H - B + 16) + '" font-size="10" text-anchor="middle" fill="' + t.mut + '">' + esc(c) + '</text>'; });
  return out + '</svg>';
}
export function svgDonut(t, { items, centre, fmt = money, lfmt = short }) {
  const dr = (it) => (it.drill ? ' data-drill="' + esc(it.drill) + '" style="cursor:pointer"' : '');
  const total = items.reduce((a, i) => a + Math.max(0, i.value), 0); let out = open(t); const cx = 170; const cy = 150; const r = 100; const r2 = 62;
  if (total <= 0) return out + '<text x="' + W / 2 + '" y="' + H / 2 + '" text-anchor="middle" font-size="13" fill="' + t.mut + '">No data in this period</text></svg>';
  let a0 = -Math.PI / 2;
  for (const it of items) { const v = Math.max(0, it.value); if (v <= 0) continue; const a1 = a0 + (v / total) * Math.PI * 2 - (items.length > 1 ? 0.012 : 0); const big = a1 - a0 > Math.PI ? 1 : 0; const p = (a, rr) => (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1);
    out += v / total > 0.9999 ? '<circle cx="' + cx + '" cy="' + cy + '" r="' + (r + r2) / 2 + '" fill="none" stroke="' + it.color + '" stroke-width="' + (r - r2) + '"><title>' + esc(it.name + ': ' + fmt(v)) + '</title></circle>' : '<path d="M' + p(a0, r) + ' A' + r + ' ' + r + ' 0 ' + big + ' 1 ' + p(a1, r) + ' L' + p(a1, r2) + ' A' + r2 + ' ' + r2 + ' 0 ' + big + ' 0 ' + p(a0, r2) + ' Z" fill="' + it.color + '"' + dr(it) + '><title>' + esc(it.name + ': ' + fmt(v) + ' (' + Math.round((v / total) * 1000) / 10 + '%)') + '</title></path>'; a0 += (v / total) * Math.PI * 2; }
  out += '<text x="' + cx + '" y="' + (cy - 2) + '" text-anchor="middle" font-size="18" font-weight="700" fill="' + t.text + '">' + esc(centre || short(total)) + '</text><text x="' + cx + '" y="' + (cy + 16) + '" text-anchor="middle" font-size="10" fill="' + t.mut + '">Total</text>';
  items.filter((i) => i.value > 0).slice(0, 10).forEach((it, k) => { const yy = 40 + k * 24; out += '<rect x="330" y="' + (yy - 9) + '" width="11" height="11" rx="2" fill="' + it.color + '"/><text x="348" y="' + yy + '" font-size="12" fill="' + t.text + '">' + esc(it.name.slice(0, 22)) + '</text><text x="' + (W - 14) + '" y="' + yy + '" text-anchor="end" font-size="12" fill="' + t.mut + '">' + esc(lfmt(it.value)) + ' · ' + Math.round((it.value / total) * 100) + '%</text>'; });
  return out + '</svg>';
}
// Horizontal bars: rankings and the ageing of dues.
export function svgHBars(t, { items, fmt = short, max }) {
  const rows = items.slice(0, 12); const rowH = Math.min(30, Math.floor((H - 20) / Math.max(1, rows.length))); const h = Math.max(H, rows.length * rowH + 24); const top = max || axisMax(Math.max(1, ...rows.map((r) => r.value))); let out = open(t, W, h);
  if (!rows.length) return out + '<text x="' + W / 2 + '" y="' + h / 2 + '" text-anchor="middle" font-size="13" fill="' + t.mut + '">No data in this period</text></svg>';
  rows.forEach((r, i) => { const y = 12 + i * rowH; const bw = Math.max(0, (r.value / top) * (W - 250)); out += '<text x="14" y="' + (y + rowH / 2 + 2) + '" font-size="12" fill="' + t.text + '">' + esc(String(r.name).slice(0, 18)) + '</text><rect x="130" y="' + (y + 3) + '" width="' + bw.toFixed(1) + '" height="' + (rowH - 8) + '" rx="3" fill="' + (r.color || GOLD) + '"' + (r.drill ? ' data-drill="' + esc(r.drill) + '" style="cursor:pointer"' : '') + '><title>' + esc(r.name + ': ' + (r.tip || fmt(r.value))) + '</title></rect><text x="' + (136 + bw).toFixed(1) + '" y="' + (y + rowH / 2 + 2) + '" font-size="11" fill="' + t.mut + '">' + esc(r.label || fmt(r.value)) + '</text>'; });
  return out + '</svg>';
}
export function svgGauge(t, { value, label, sub }) {
  let out = open(t); const cx = W / 2; const cy = 200; const r = 120; const v = value === null || value === undefined ? null : Math.max(0, Math.min(100, value)); const pt = (p, rr) => { const a = Math.PI + (p / 100) * Math.PI; return (cx + rr * Math.cos(a)).toFixed(1) + ' ' + (cy + rr * Math.sin(a)).toFixed(1); };
  out += '<path d="M' + pt(0, r) + ' A' + r + ' ' + r + ' 0 0 1 ' + pt(100, r) + '" fill="none" stroke="' + t.grid + '" stroke-width="22" stroke-linecap="round"/>';
  if (v !== null && v > 0) out += '<path d="M' + pt(0, r) + ' A' + r + ' ' + r + ' 0 ' + (v > 50 ? 1 : 0) + ' 1 ' + pt(v, r) + '" fill="none" stroke="' + (v >= 80 ? POS : v >= 50 ? WARN : NEG) + '" stroke-width="22" stroke-linecap="round"/>';
  out += '<text x="' + cx + '" y="' + (cy - 14) + '" text-anchor="middle" font-size="38" font-weight="700" fill="' + t.text + '">' + esc(v === null ? 'N/A' : v + '%') + '</text><text x="' + cx + '" y="' + (cy + 12) + '" text-anchor="middle" font-size="13" fill="' + t.mut + '">' + esc(label) + '</text>' + (sub ? '<text x="' + cx + '" y="' + (cy + 34) + '" text-anchor="middle" font-size="11" fill="' + t.mut + '">' + esc(sub) + '</text>' : '');
  return out + '</svg>';
}

// ---------- exporting ----------
const saveBlob = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
const fileSafe = (s) => String(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
export const exportName = (report, period, ext) => 'AZIZ-Coaching-' + fileSafe(report) + '-' + fileSafe(period) + '.' + ext;
// A chart as a finished picture: centre name and report title at the top, the chart in the middle, the AZIZ line at the bottom.
export async function chartPng({ svgFor, title, centre, period, size = '1920x1080', theme = 'dark', transparent }) {
  const [cw, ch] = SIZES[size] || SIZES['1920x1080']; const t = THEMES[theme] || THEMES.dark; const s = cw / 1920;
  const svgText = svgFor(t); const m = /viewBox="0 0 (\d+) (\d+)"/.exec(svgText); const sw = Number(m[1]); const sh = Number(m[2]);
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('The picture could not be made.')); i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgText); });
  const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch; const g = cv.getContext('2d');
  if (!transparent) { g.fillStyle = t.bg; g.fillRect(0, 0, cw, ch); }
  const head = 150 * s; const foot = 80 * s; g.textBaseline = 'alphabetic';
  g.fillStyle = theme === 'dark' ? GOLD : '#8A6A1C'; g.font = '700 ' + Math.round(40 * s) + 'px Inter,Segoe UI,Arial,sans-serif'; g.fillText(centre, 60 * s, 70 * s);
  g.fillStyle = t.text; g.font = '600 ' + Math.round(30 * s) + 'px Inter,Segoe UI,Arial,sans-serif'; g.fillText(title, 60 * s, 118 * s);
  g.fillStyle = t.mut; g.font = Math.round(24 * s) + 'px Inter,Segoe UI,Arial,sans-serif'; g.textAlign = 'right'; g.fillText(period, cw - 60 * s, 118 * s); g.textAlign = 'left';
  const aw = cw - 120 * s; const ah = ch - head - foot; const k = Math.min(aw / sw, ah / sh); const dw = sw * k; const dh = sh * k; if (!transparent || theme) g.drawImage(img, (cw - dw) / 2, head + (ah - dh) / 2, dw, dh);
  g.fillStyle = t.mut; g.font = Math.round(20 * s) + 'px Inter,Segoe UI,Arial,sans-serif'; g.textAlign = 'center'; g.fillText('Powered by AZIZ School Management System · azizschoolmanagementsystem.com', cw / 2, ch - 30 * s);
  return new Promise((res) => cv.toBlob(res, 'image/png'));
}

// ---------- page styling, added once ----------
function addStyle() {
  if (document.getElementById('iq-style')) return; const s = document.createElement('style'); s.id = 'iq-style';
  s.textContent = '.iq{--iq-bg:#080D17;--iq-card:#131C2C;--iq-line:#243049;--iq-gold:' + GOLD + ';--iq-mut:#94A3B8;color:#F5F7FA}.iq *{box-sizing:border-box}'
    + '.iq-filters{display:flex;flex-wrap:wrap;gap:.5rem;align-items:flex-end;background:var(--iq-card);border:1px solid var(--iq-line);border-radius:14px;padding:.8rem;margin:.4rem 0 1rem}.iq-filters label{display:grid;gap:.2rem;font-size:.72rem;color:var(--iq-mut)}.iq-filters select,.iq-filters input{background:#0D1424;color:#F5F7FA;border:1px solid var(--iq-line);border-radius:8px;padding:.45rem .55rem;font:inherit;min-width:0}.iq-filters .sp{flex:1}'
    + '.iq button{cursor:pointer;background:#0D1424;color:#F5F7FA;border:1px solid var(--iq-line);border-radius:8px;padding:.45rem .7rem;font:inherit}.iq button:hover{border-color:var(--iq-gold)}.iq button.gold{background:linear-gradient(135deg,' + GOLD + ',' + GOLD2 + ');color:#1a1405;border-color:transparent;font-weight:600}.iq button[aria-pressed=true],.iq button[aria-current=true]{border-color:var(--iq-gold);color:' + GOLD2 + '}'
    + '.iq-sub{display:flex;gap:.4rem;flex-wrap:wrap;margin:0 0 1rem}.iq-plabel{color:' + GOLD2 + ';font-weight:600;align-self:center;padding:0 .4rem}'
    + '.iq-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:.7rem;margin-bottom:1rem}.iq-kpi{background:var(--iq-card);border:1px solid var(--iq-line);border-radius:14px;padding:.8rem .9rem;display:grid;gap:.15rem;text-align:left;width:100%}.iq-kpi small{color:var(--iq-mut);font-size:.74rem}.iq-kpi b{font-size:1.28rem;color:#F5F7FA}.iq-kpi em{font-style:normal;font-size:.74rem;color:var(--iq-mut)}.iq-kpi .up{color:' + POS + '}.iq-kpi .down{color:' + NEG + '}.iq-kpi.pos b{color:' + POS + '}.iq-kpi.neg b{color:' + NEG + '}.iq-kpi.warn b{color:' + WARN + '}'
    + '.iq-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:.9rem;margin-bottom:1rem}.iq-card{background:var(--iq-card);border:1px solid var(--iq-line);border-radius:14px;padding:.8rem;min-width:0}.iq-card:fullscreen{padding:1.2rem;overflow:auto;background:var(--iq-bg)}.iq-card h3{margin:0;font-size:.95rem}.iq-card p.note{margin:.2rem 0 .5rem;color:var(--iq-mut);font-size:.78rem}.iq-tools{display:flex;gap:.3rem;flex-wrap:wrap;margin:.3rem 0 .5rem}.iq-tools button,.iq-tools select{font-size:.74rem;padding:.25rem .5rem;background:#0D1424;color:#F5F7FA;border:1px solid var(--iq-line);border-radius:7px}.iq-card svg{width:100%;height:auto;border-radius:10px;display:block}'
    + '.iq-table{overflow:auto;max-height:340px}.iq-table table{border-collapse:collapse;width:100%;font-size:.8rem}.iq-table th,.iq-table td{padding:.35rem .5rem;border-bottom:1px solid var(--iq-line);text-align:left;white-space:nowrap}.iq-table th{color:var(--iq-mut);font-weight:600;position:sticky;top:0;background:var(--iq-card)}.iq-table td.n,.iq-table th.n{text-align:right}'
    + '.iq-skel{height:90px;border-radius:14px;background:linear-gradient(90deg,#131C2C,#1b2740,#131C2C);background-size:200% 100%;animation:iqs 1.2s infinite}@keyframes iqs{to{background-position:-200% 0}}.iq-err{background:#2a1418;border:1px solid #5b2229;border-radius:12px;padding:.8rem;margin:.5rem 0}.iq-warn{background:#2a2112;border:1px solid #5b4722;border-radius:12px;padding:.6rem .8rem;margin:.5rem 0;font-size:.84rem}'
    + '.iq-drill{background:var(--iq-card);border:1px solid var(--iq-gold);border-radius:14px;padding:.8rem;margin-bottom:1rem}.iq-drill h3{margin:0 0 .4rem;font-size:.95rem;color:' + GOLD2 + '}.iq-quick{display:flex;gap:.5rem;flex-wrap:wrap;margin-bottom:1rem}.iq-sec{margin:1.2rem 0 .5rem;font-size:1.02rem;color:' + GOLD2 + '}'
    + '@media (max-width:600px){.iq-filters label{flex:1 1 44%}.iq-kpis{grid-template-columns:repeat(2,1fr)}}';
  document.head.append(s);
}

// ---------- the page ----------
const STATE = { tenant: '', page: 'Executive Overview', type: 'month', anchor: '', custom: { from: '', to: '' }, compare: 'previous', className: '', method: '', cache: null, key: '' };

export function mountIntelligence({ inst, call, h, body, page, go }) {
  addStyle(); const tenantId = inst.tenantId; const centre = inst.name || (inst.profile && inst.profile.centreName) || 'Coaching Centre'; const today = istToday();
  if (STATE.tenant !== tenantId) Object.assign(STATE, { tenant: tenantId, page: 'Executive Overview', type: 'month', anchor: today, custom: { from: addD(today, -29), to: today }, compare: 'previous', className: '', method: '', cache: null, key: '' });
  if (!STATE.anchor) STATE.anchor = today; if (page && PAGES.includes(page)) STATE.page = page;
  const root = h('div', { class: 'iq' }); body.append(root);
  const put = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter((x) => x !== null && x !== undefined && x !== false));
  const range = () => rangeFor(STATE.type, STATE.anchor, STATE.custom);
  const label = () => periodLabel(STATE.type, range());
  let content; let drill; const charts = [];

  // --- building blocks ---
  const kpi = (name, value, { cmp, tone, sub, good = 'up', onClick } = {}) => {
    let tag = null; if (cmp) { const c = cmp; if (c.pct === null) tag = h('em', { class: c.dir > 0 === (good === 'up') ? 'up' : 'down' }, (c.dir > 0 ? '▲' : '▼') + ' new'); else if (c.dir === 0) tag = h('em', {}, '● no change'); else tag = h('em', { class: (c.dir > 0) === (good === 'up') ? 'up' : 'down' }, (c.dir > 0 ? '▲ ' : '▼ ') + Math.abs(c.pct) + '%'); }
    return h(onClick ? 'button' : 'div', { class: 'iq-kpi' + (tone ? ' ' + tone : ''), type: onClick ? 'button' : undefined, onclick: onClick, title: onClick ? 'Click for the detail' : undefined }, h('small', {}, name), h('b', {}, value), tag, sub ? h('em', {}, sub) : null);
  };
  // A chart with its tools: table view, PNG in four sizes (dark or light), CSV, full screen.
  const chart = ({ title, note, svgFor, head, rows, report, drill: onDrill }) => {
    const box = h('div', { class: 'iq-card' }); const view = h('div', {}); let asTable = false; const sizeSel = h('select', { 'aria-label': 'Picture size' }, Object.keys(SIZES).map((k) => h('option', { value: k }, k.replace('x', ' × ')))); const themeSel = h('select', { 'aria-label': 'Picture theme' }, h('option', { value: 'dark' }, 'Dark'), h('option', { value: 'light' }, 'Light'));
    const msg = h('small', { style: 'color:var(--iq-mut)' });
    const draw = () => { if (asTable) put(view, h('div', { class: 'iq-table' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: i ? 'n' : '' }, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: i ? 'n' : '' }, c)))))))); else { const d = h('div', {}); d.innerHTML = svgFor(THEMES.dark); if (onDrill) d.addEventListener('click', (e) => { const t = e.target.closest && e.target.closest('[data-drill]'); if (t) onDrill(t.getAttribute('data-drill')); }); put(view, d); } };
    const csv = () => saveBlob(new Blob(['﻿' + [head.map(csvCell).join(',')].concat(rows.map((r) => r.map(csvCell).join(','))).join('\n')], { type: 'text/csv;charset=utf-8' }), exportName(report || title, label(), 'csv'));
    const png = async () => { msg.textContent = 'Making the picture.'; try { saveBlob(await chartPng({ svgFor, title, centre, period: label(), size: sizeSel.value, theme: themeSel.value }), exportName(report || title, label(), 'png')); msg.textContent = ''; } catch (e) { msg.textContent = e.message || 'The picture could not be made.'; } };
    const tBtn = h('button', { type: 'button', 'aria-pressed': 'false', onclick: () => { asTable = !asTable; tBtn.setAttribute('aria-pressed', String(asTable)); tBtn.textContent = asTable ? 'View chart' : 'View as table'; draw(); } }, 'View as table');
    const full = h('button', { type: 'button', onclick: () => { if (document.fullscreenElement) document.exitFullscreen(); else if (box.requestFullscreen) box.requestFullscreen(); else msg.textContent = 'Full screen is not available in this browser.'; } }, 'Full screen');
    put(box, h('h3', {}, title), note ? h('p', { class: 'note' }, note) : null, h('div', { class: 'iq-tools' }, tBtn, h('button', { type: 'button', onclick: png }, 'Download PNG'), sizeSel, themeSel, h('button', { type: 'button', onclick: csv }, 'CSV'), full), view, msg);
    draw(); return box;
  };
  const show = (title, el) => { put(drill, h('div', { class: 'iq-drill' }, h('h3', {}, title), el, h('button', { type: 'button', style: 'margin-top:.6rem', onclick: () => put(drill) }, 'Close'))); drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
  const tableEl = (head, rows) => (rows.length ? h('div', { class: 'iq-table' }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x, i) => h('th', { class: i ? 'n' : '' }, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c, i) => h('td', { class: i ? 'n' : '' }, c))))))) : h('p', { style: 'color:var(--iq-mut)' }, 'Nothing to show for this period.'));
  const sec = (t) => h('h2', { class: 'iq-sec' }, t);

  // --- the data ---
  const query = () => { const r = range(); const cmpR = compareRange(STATE.type, r, STATE.compare); return { tenantId, from: r.from, to: r.to, prevFrom: cmpR.prevFrom, prevTo: cmpR.prevTo, grain: grainFor(r), className: STATE.className, method: STATE.method, lifetime: STATE.type === 'all' || STATE.page === 'Profit & Cash Flow' }; };
  const FN = { Students: 'coachingStudentIntelligence', 'Classes & Batches': 'coachingClassIntelligence' };
  const fetchData = async (force) => { const q = query(); const fn = FN[STATE.page] || 'coachingIntelligence'; const key = fn + JSON.stringify(q); if (!force && STATE.cache && STATE.key === key) return STATE.cache; const d = await call(fn, force ? { ...q, _t: Date.now() } : q); STATE.cache = d; STATE.key = key; return d; };
  const catsOf = (d) => d.trend.map((r) => (d.period.grain === 'month' ? MON[Number(r.key.slice(5, 7)) - 1] + ' ' + r.key.slice(2, 4) : d.period.grain === 'week' ? dmy(r.from).slice(0, 5) : dmy(r.key).slice(0, 5)));
  const cmpOf = (d, f) => (d.previous ? change(f(d.current), f(d.previous)) : null);

  // --- pages ---
  const classChart = (d) => chart({ title: 'Class-wise collection', note: 'Billed against paid, by class.', report: 'Class-wise-Collection', svgFor: (t) => svgBars(t, { cats: d.classes.map((c) => c.className), series: [{ name: 'Billed', color: INFO, vals: d.classes.map((c) => c.billedPaise) }, { name: 'Collected', color: POS, vals: d.classes.map((c) => c.collectedPaise) }] }),
    head: ['Class', 'Students', 'Billed (₹)', 'Collected (₹)', 'Pending (₹)', 'Overdue (₹)', 'Collection %'], rows: d.classes.map((c) => [c.className, c.students, rupeeCsv(c.billedPaise), rupeeCsv(c.collectedPaise), rupeeCsv(c.pendingPaise), rupeeCsv(c.overduePaise), c.efficiency === null ? 'N/A' : c.efficiency]) });
  const expDonut = (d) => { const g = d.current.expense.groups; const items = [['Teacher salaries', d.current.expense.salariesAccruedPaise, GOLD], ['Rent', g.rent, INFO], ['Utilities', g.utilities, WARN], ['Marketing', g.marketing, VIOLET], ['Administrative', g.admin, POS], ['Other', g.other, '#64748B']].map(([name, value, color]) => ({ name, value, color }));
    return chart({ title: 'Expense distribution', note: 'Salaries are counted for the days of their month inside the period.', report: 'Expense-Distribution', svgFor: (t) => svgDonut(t, { items }), head: ['Group', 'Amount (₹)'], rows: items.map((i) => [i.name, rupeeCsv(i.value)]) }); };
  const revExp = (d) => chart({ title: 'Revenue vs expenses', note: 'Revenue is fees billed plus other income; expenses are salaries accrued plus day-to-day spending.', report: 'Revenue-vs-Expenses',
    svgFor: (t) => svgBars(t, { cats: catsOf(d), series: [{ name: 'Revenue', color: POS, vals: d.trend.map((r) => r.billedPaise + r.otherIncomePaise) }, { name: 'Expenses', color: NEG, vals: d.trend.map((r) => r.accruedPaise + r.expensesPaise) }] }),
    head: ['Period', 'Revenue (₹)', 'Expenses (₹)', 'Estimated profit (₹)'], rows: d.trend.map((r, i) => [catsOf(d)[i], rupeeCsv(r.billedPaise + r.otherIncomePaise), rupeeCsv(r.accruedPaise + r.expensesPaise), rupeeCsv(r.profitPaise)]) });
  const trendChart = (d, title, report, key1, name1, key2, name2) => chart({ title, report, svgFor: (t) => svgLines(t, { cats: catsOf(d), area: true, series: [{ name: name1, color: GOLD, vals: d.trend.map((r) => r[key1]) }].concat(key2 ? [{ name: name2, color: INFO, vals: d.trend.map((r) => r[key2]) }] : []).concat(d.trendPrev && d.trendPrev.length === d.trend.length ? [{ name: name1 + ' (compared)', color: '#64748B', dash: '5 4', vals: d.trendPrev.map((r) => r[key1]) }] : []) }),
    head: ['Period', name1 + ' (₹)'].concat(key2 ? [name2 + ' (₹)'] : []), rows: d.trend.map((r, i) => [catsOf(d)[i], rupeeCsv(r[key1])].concat(key2 ? [rupeeCsv(r[key2])] : [])) });

  const overview = (d) => { const c = d.current; const f = c.fees; const prev = d.previous;
    const lt = d.lifetime;
    return [
      h('div', { class: 'iq-kpis' }, kpi('Total students', String(d.centre.activeStudents), { sub: 'Active now · limit ' + (d.centre.limits ? d.centre.limits.students : '—') }), kpi('Active teachers', String(d.centre.teachers), { sub: 'Active now' }), kpi('Active batches', String(d.centre.batches)),
        kpi('Fees collected', money(c.cash.feesReceivedPaise), { cmp: cmpOf(d, (x) => x.cash.feesReceivedPaise), tone: 'pos', sub: 'Cash received', onClick: () => show('Fees collected by method', tableEl(['Method', 'Amount'], Object.entries(c.cash.byMethod).sort((a, b) => b[1] - a[1]).map(([m, v]) => [METHOD_NAMES[m] || m, money(v)]))) }),
        kpi('Pending fees', money(d.owed.totalPaise), { tone: 'warn', sub: d.owed.students + ' students owe · today', onClick: () => show('Ageing of dues', tableEl(['Age of dues', 'Amount'], [['Not yet due', d.owed.ageing.current], ['1–30 days late', d.owed.ageing.d30], ['31–60 days late', d.owed.ageing.d60], ['61–90 days late', d.owed.ageing.d90], ['Over 90 days late', d.owed.ageing.d90p]].map(([a, v]) => [a, money(v)]))) }),
        kpi('Total expenses', money(c.expense.incurredPaise), { cmp: cmpOf(d, (x) => x.expense.incurredPaise), good: 'down', sub: 'Salaries accrued + spending' }),
        kpi('Estimated profit', money(c.profit.operatingProfitPaise), { cmp: cmpOf(d, (x) => x.profit.operatingProfitPaise), tone: c.profit.operatingProfitPaise >= 0 ? 'pos' : 'neg', sub: 'Estimate, not accounting profit' }),
        kpi('Collection rate', pctText(f.efficiency), { cmp: cmpOf(d, (x) => x.fees.efficiency), sub: 'Paid ÷ billed in this period' }), kpi('Net cash', money(c.cash.netPaise), { tone: c.cash.netPaise >= 0 ? 'pos' : 'neg', sub: 'Cash in − cash out' }),
        kpi('Lifetime cash received', lt ? money(lt.feesReceivedPaise) : 'N/A', { sub: lt ? 'All fees ever received' : 'Shown on the Profit page' })),
      d.truncated ? h('div', { class: 'iq-warn' }, 'This period has more records than can be read at once, so the numbers may be partly incomplete. Choose a shorter period for exact figures.') : null,
      h('div', { class: 'iq-grid' }, revExp(d), trendChart(d, 'Fee collection trend', 'Collection-Trend', 'feesPaise', 'Fees received'), chart({ title: 'Collection target', note: 'Fees paid against fees billed in this period.', report: 'Collection-Target', svgFor: (t) => svgGauge(t, { value: f.efficiency, label: 'Collected', sub: money(f.allocatedPaise) + ' of ' + money(f.billedPaise) }), head: ['Billed (₹)', 'Collected (₹)', 'Pending (₹)', 'Collection %'], rows: [[rupeeCsv(f.billedPaise), rupeeCsv(f.allocatedPaise), rupeeCsv(f.outstandingPaise), f.efficiency === null ? 'N/A' : f.efficiency]] }), classChart(d), expDonut(d),
        h('div', { class: 'iq-card' }, h('h3', {}, 'Recent payments'), tableEl(['Date', 'Student', 'Receipt', 'Method', 'Amount'], d.recentPayments.map((p) => [dmy(p.paidOn), p.studentName, p.receiptNo, METHOD_NAMES[p.method] || p.method, money(p.amountPaise)])))),
      h('div', { class: 'iq-quick' }, h('button', { type: 'button', class: 'gold', onclick: () => go('Fees') }, 'Collect fees'), h('button', { type: 'button', onclick: () => go('Students') }, 'Add student'), h('button', { type: 'button', onclick: () => go('Expenses') }, 'Add expense'))]; };

  const feesPage = (d) => { const f = d.current.fees; const o = d.owed;
    const ageItems = [['Not yet due', o.ageing.current, POS], ['1–30 days', o.ageing.d30, WARN], ['31–60 days', o.ageing.d60, WARN], ['61–90 days', o.ageing.d90, NEG], ['Over 90 days', o.ageing.d90p, NEG]].map(([name, value, color]) => ({ name, value, color }));
    return [h('div', { class: 'iq-kpis' }, kpi('Fees billed', money(f.billedPaise), { cmp: cmpOf(d, (x) => x.fees.billedPaise), sub: 'Due in this period' }), kpi('Fees collected', money(f.allocatedPaise), { cmp: cmpOf(d, (x) => x.fees.allocatedPaise), tone: 'pos', sub: 'Paid against these fees' }), kpi('Still pending', money(f.outstandingPaise), { tone: 'warn', sub: 'From this period' }), kpi('Collection efficiency', pctText(f.efficiency), { cmp: cmpOf(d, (x) => x.fees.efficiency) }),
      kpi('Students paid', String(f.students.paid), { sub: 'Fully paid' }), kpi('Partially paid', String(f.students.partial)), kpi('Unpaid', String(f.students.unpaid), { tone: 'warn' }), kpi('Overdue students', String(o.overdueStudents), { tone: 'neg', sub: money(o.overduePaise) + ' · ' + o.overdueCharges + ' fee items' }),
      kpi('Discounts given', money(f.discountPaise), { good: 'down', sub: 'Waived: ' + money(f.waivedPaise) }), kpi('Advance held', money(o.advanceHeldPaise), { sub: 'Paid ahead, not yet used' }), kpi('Dues from earlier periods', money(o.previousPeriodPaise), { tone: 'warn' }), kpi('Receipts issued', String(d.current.cash.receipts))),
      h('div', { class: 'iq-grid' }, trendChart(d, 'Billed vs collected', 'Billed-vs-Collected', 'billedPaise', 'Billed', 'allocatedPaise', 'Collected'), chart({ title: 'Ageing of unpaid fees', note: 'Everything owed today, by how late it is.', report: 'Fee-Ageing', svgFor: (t) => svgHBars(t, { items: ageItems.map((a) => ({ ...a })) }), head: ['Age', 'Amount (₹)'], rows: ageItems.map((a) => [a.name, rupeeCsv(a.value)]) }), classChart(d),
        chart({ title: 'Payment methods', note: 'Fee payments received in this period.', report: 'Payment-Methods', svgFor: (t) => svgDonut(t, { items: Object.entries(d.current.cash.byMethod).map(([m, v], i) => ({ name: METHOD_NAMES[m] || m, value: v, color: [GOLD, INFO, POS, VIOLET, WARN, '#64748B'][i % 6] })) }), head: ['Method', 'Amount (₹)'], rows: Object.entries(d.current.cash.byMethod).map(([m, v]) => [METHOD_NAMES[m] || m, rupeeCsv(v)]) }),
        chart({ title: 'Fee types billed', note: 'Monthly tuition, admission, opening balance and other charges.', report: 'Fee-Types', svgFor: (t) => svgBars(t, { cats: Object.keys(f.byKind), series: [{ name: 'Billed', color: INFO, vals: Object.values(f.byKind).map((x) => x.billedPaise) }, { name: 'Paid', color: POS, vals: Object.values(f.byKind).map((x) => x.paidPaise) }] }), head: ['Type', 'Billed (₹)', 'Paid (₹)'], rows: Object.entries(f.byKind).map(([k, x]) => [k, rupeeCsv(x.billedPaise), rupeeCsv(x.paidPaise)]) }))]; };

  const revenuePage = (d) => { const r = d.current.revenue; const c = d.current; const src = [['Tuition', r.bySource.tuition, GOLD], ['Admission', r.bySource.admission, INFO], ['Other fees', r.bySource.other, VIOLET], ['Earlier balances', r.bySource.opening, WARN], ['Other income', c.cash.otherIncomePaise, POS]].map(([name, value, color]) => ({ name, value, color }));
    return [h('div', { class: 'iq-kpis' }, kpi('Billed revenue', money(r.billedRevenuePaise), { cmp: cmpOf(d, (x) => x.revenue.billedRevenuePaise), sub: 'Fees billed + other income' }), kpi('Cash received', money(c.cash.inPaise), { cmp: cmpOf(d, (x) => x.cash.inPaise), tone: 'pos', sub: 'Fees + other income' }), kpi('Revenue per student', money(r.perStudentBilledPaise), { sub: 'Billed ÷ students billed' }), kpi('Cash per student', money(r.perStudentCashPaise)),
      kpi('Tuition received', money(r.bySource.tuition)), kpi('Admission fees', money(r.bySource.admission)), kpi('Other income', money(c.cash.otherIncomePaise)), kpi('Advance received', money(c.cash.advanceReceivedPaise), { sub: 'Not counted as fee income' }), kpi('Refunds', money(c.cash.refundsPaise), { good: 'down' })),
      h('div', { class: 'iq-grid' }, trendChart(d, 'Revenue trend', 'Revenue-Trend', 'billedPaise', 'Fees billed', 'feesPaise', 'Fees received'), chart({ title: 'Revenue by source', note: 'Where the money received came from.', report: 'Revenue-by-Source', svgFor: (t) => svgDonut(t, { items: src }), head: ['Source', 'Amount (₹)'], rows: src.map((s) => [s.name, rupeeCsv(s.value)]) }), classChart(d),
        chart({ title: 'Class-wise revenue ranking', report: 'Class-Revenue-Ranking', svgFor: (t) => svgHBars(t, { items: [...d.classes].sort((a, b) => b.billedPaise - a.billedPaise).map((x) => ({ name: x.className, value: x.billedPaise, color: GOLD })) }), head: ['Rank', 'Class', 'Billed (₹)'], rows: [...d.classes].sort((a, b) => b.billedPaise - a.billedPaise).map((x, i) => [i + 1, x.className, rupeeCsv(x.billedPaise)]) }))]; };

  const expensePage = (d) => { const e = d.current.expense; const cats = Object.entries(e.byCategory || {}).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value); const prevE = d.previous && d.previous.expense;
    return [h('div', { class: 'iq-kpis' }, kpi('Total expenses', money(e.incurredPaise), { cmp: cmpOf(d, (x) => x.expense.incurredPaise), good: 'down', sub: 'Salaries accrued + spending' }), kpi('Teacher salaries', money(e.salariesAccruedPaise), { sub: 'Paid: ' + money(e.salariesPaidPaise) }), kpi('Salaries still owed', money(d.owed.salaryOwedPaise), { tone: 'warn', sub: 'Not counted as cash paid' }), kpi('Rent', money(e.groups.rent)), kpi('Utilities', money(e.groups.utilities)), kpi('Marketing', money(e.groups.marketing)), kpi('Administrative', money(e.groups.admin)), kpi('Other expenses', money(e.groups.other)),
      kpi('Recurring', money(e.recurringPaise), { sub: 'From monthly templates' }), kpi('One-time', money(e.oneTimePaise)), kpi('Cost per student', money(e.perStudentPaise), { good: 'down' }), kpi('Previous period', prevE ? money(prevE.incurredPaise) : 'N/A', { sub: 'For comparison' })),
      h('div', { class: 'iq-grid' }, expDonut(d), trendChart(d, 'Expense trend', 'Expense-Trend', 'expensesPaise', 'Day-to-day expenses', 'accruedPaise', 'Salaries accrued'),
        chart({ title: 'Expenses by category', report: 'Expenses-by-Category', svgFor: (t) => svgHBars(t, { items: cats.map((c) => ({ ...c, color: NEG })) }), head: ['Category', 'Amount (₹)'], rows: cats.map((c) => [c.name, rupeeCsv(c.value)]) }),
        chart({ title: 'Salary paid by teacher', report: 'Salary-by-Teacher', svgFor: (t) => svgHBars(t, { items: d.salaryByTeacher.map((x) => ({ name: x.name, value: x.paidPaise, color: GOLD })) }), head: ['Teacher', 'Paid (₹)'], rows: d.salaryByTeacher.map((x) => [x.name, rupeeCsv(x.paidPaise)]) }))]; };

  const profitPage = (d) => { const c = d.current; const p = c.profit; const fc = d.forecast; const lt = d.lifetime;
    return [h('div', { class: 'iq-warn' }, 'Estimated profit = fees billed + other income − salaries accrued − expenses − refunds. It is an estimate for management, not an accounting or tax figure.'),
      h('div', { class: 'iq-kpis' }, kpi('Estimated profit', money(p.operatingProfitPaise), { cmp: cmpOf(d, (x) => x.profit.operatingProfitPaise), tone: p.operatingProfitPaise >= 0 ? 'pos' : 'neg' }), kpi('Profit margin', pctText(p.marginPct), { sub: 'Profit ÷ revenue' }), kpi('Net cash flow', money(c.cash.netPaise), { cmp: cmpOf(d, (x) => x.cash.netPaise), tone: c.cash.netPaise >= 0 ? 'pos' : 'neg' }), kpi('Cash in', money(c.cash.inPaise), { tone: 'pos' }), kpi('Cash out', money(c.cash.outPaise), { good: 'down' }),
        kpi('Cost to cover', money(p.breakEvenPaise), { sub: 'Revenue needed to break even' }), kpi('Cost coverage', pctText(p.coveragePct), { sub: 'Revenue ÷ cost' }), kpi('Profit per student', money(p.perStudentPaise)), kpi('Lifetime cash received', lt ? money(lt.feesReceivedPaise) : 'N/A'),
        kpi('Next month billing', fc && fc.expectedBillingPaise !== null ? money(fc.expectedBillingPaise) : 'N/A', { sub: fc ? 'Estimate · ' + fc.cycle : '' }), kpi('Projected collection', fc && fc.projectedCollectionPaise !== null ? money(fc.projectedCollectionPaise) : 'N/A', { sub: fc && fc.collectionRatePct !== null ? 'Estimate at ' + fc.collectionRatePct + '% usual collection' : 'Needs 2 closed months of data' }), kpi('Projected surplus', fc && fc.projectedSurplusPaise !== null ? money(fc.projectedSurplusPaise) : 'N/A', { sub: 'Estimate', tone: fc && fc.projectedSurplusPaise < 0 ? 'neg' : '' })),
      h('div', { class: 'iq-grid' }, trendChart(d, 'Estimated profit trend', 'Profit-Trend', 'profitPaise', 'Estimated profit'), trendChart(d, 'Cash flow', 'Cash-Flow', 'inPaise', 'Cash in', 'outPaise', 'Cash out'),
        chart({ title: 'Cash in and out', note: 'Who gets the money out: salaries, expenses and refunds.', report: 'Cash-Out-Split', svgFor: (t) => svgDonut(t, { items: [['Salaries paid', c.cash.salariesPaidPaise, GOLD], ['Expenses paid', c.cash.expensesPaidPaise, NEG], ['Refunds', c.cash.refundsPaise, VIOLET]].map(([name, value, color]) => ({ name, value, color })) }), head: ['Item', 'Amount (₹)'], rows: [['Fees received', rupeeCsv(c.cash.feesReceivedPaise)], ['Other income', rupeeCsv(c.cash.otherIncomePaise)], ['Salaries paid', rupeeCsv(c.cash.salariesPaidPaise)], ['Expenses paid', rupeeCsv(c.cash.expensesPaidPaise)], ['Refunds', rupeeCsv(c.cash.refundsPaise)], ['Net cash', rupeeCsv(c.cash.netPaise)]] }),
        chart({ title: 'Monthly net cash', report: 'Net-Cash', svgFor: (t) => svgBars(t, { cats: catsOf(d), series: [{ name: 'Net cash', color: GOLD, vals: d.trend.map((r) => r.netPaise) }] }), head: ['Period', 'Net cash (₹)'], rows: d.trend.map((r, i) => [catsOf(d)[i], rupeeCsv(r.netPaise)]) }))]; };


  // --- Students (B011 to B020) ---
  const studentList = (title, rows) => show(title, tableEl(['Name', 'Class', 'Status', 'Joined'], rows.map((s) => [s.name, s.className, s.status, dmy(s.joiningDate)])));
  const studentsPage = (d) => { const c = d.current; const p = d.previous; const cp = (f) => (p ? change(f(c), f(p)) : null); const T = c.trend; const cats = T.map((r) => (d.period.grain === 'month' ? MON[Number(r.key.slice(5, 7)) - 1] + ' ' + r.key.slice(2, 4) : dmy(r.from).slice(0, 5)));
    const cnt = (v) => String(Math.round(v)); const pc = (v) => v + '%'; const all = d.students;
    const clsItems = Object.entries(c.classes).sort((a, b) => b[1] - a[1]).map(([name, value]) => ({ name, value, color: GOLD, label: String(value), tip: value + ' students', drill: 'class:' + name }));
    const g = c.gender; const genderItems = [['Male', g.male, INFO, 'male'], ['Female', g.female, VIOLET, 'female'], ['Other', g.other, WARN, 'other'], ['Not recorded', g.notRecorded, '#64748B', '']].map(([name, value, color, k]) => ({ name, value, color, drill: 'gender:' + k }));
    const months = c.avgEnrolmentDays === null ? 'N/A' : (c.avgEnrolmentDays / 30.4).toFixed(1) + ' months';
    const drillFn = (v) => { const [k, val] = [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)]; if (k === 'class') studentList('Active students in ' + val, all.filter((s) => s.status === 'active' && s.className === val)); else if (k === 'gender') studentList('Active students: ' + (val || 'gender not recorded'), all.filter((s) => s.status === 'active' && (s.gender || '') === val)); else if (k === 'status') studentList(val === 'active' ? 'Active students' : 'Students who left the centre', all.filter((s) => (val === 'active' ? s.status === 'active' : s.status !== 'active'))); };
    return [h('div', { class: 'iq-kpis' }, kpi('Registered students', String(c.registered), { sub: 'All students ever added', onClick: () => studentList('All registered students', all) }), kpi('Active students', String(c.active), { tone: 'pos', onClick: () => drillFn('status:active') }),
      kpi('New admissions', String(c.newAdmissions), { cmp: cp((x) => x.newAdmissions), onClick: () => studentList('Admitted in this period', all.filter((s) => s.joiningDate >= d.period.from && s.joiningDate <= d.period.to)) }),
      kpi('Left in this period', String(c.discontinuedInPeriod), { good: 'down', cmp: cp((x) => x.discontinuedInPeriod), sub: c.discontinuedNow + ' inactive or archived now', onClick: () => show('Students who left in this period', tableEl(['Name', 'Class', 'Date', 'Status', 'Reason'], c.left.map((l) => [l.name, l.className, dmy(l.date), l.to, l.reason])) ) }),
      kpi('Retention rate', pctText(c.retentionPct), { cmp: cp((x) => x.retentionPct), sub: 'Of students on the roll at the start' }), kpi('Dropout rate', pctText(c.dropoutPct), { good: 'down', cmp: cp((x) => x.dropoutPct) }), kpi('Student growth', pctText(c.growthPct), { cmp: cp((x) => x.growthPct), sub: c.activeAtStart + ' → ' + c.activeAtEnd + ' students' }),
      kpi('Average enrolment', months, { sub: 'Active students, joining to today' }), kpi('Plan capacity used', pctText(c.capacity.usedPct), { sub: c.capacity.active + ' of ' + c.capacity.limit + ' active students' })),
      c.undatedDiscontinued ? h('div', { class: 'iq-warn' }, c.undatedDiscontinued + ' inactive student(s) have no recorded date of leaving (added before status changes were logged), so they are left out of retention, dropout and growth. Counts of registered and active students are exact.') : null,
      d.truncated ? h('div', { class: 'iq-warn' }, 'There are more records than can be read at once, so some figures may be incomplete.') : null,
      h('div', { class: 'iq-grid' },
        chart({ title: 'Student growth', note: 'Active students at the end of each step.', report: 'Student-Growth', svgFor: (t) => svgLines(t, { cats, area: true, fmt: cnt, tip: cnt, series: [{ name: 'Active students', color: GOLD, vals: T.map((r) => r.activeAtEnd) }] }), head: ['Period', 'Active students'], rows: T.map((r, i) => [cats[i], r.activeAtEnd]) }),
        chart({ title: 'New admissions', report: 'New-Admissions', svgFor: (t) => svgBars(t, { cats, fmt: cnt, tip: cnt, series: [{ name: 'New admissions', color: POS, vals: T.map((r) => r.newAdmissions) }, { name: 'Left', color: NEG, vals: T.map((r) => r.discontinued) }] }), head: ['Period', 'New admissions', 'Left'], rows: T.map((r, i) => [cats[i], r.newAdmissions, r.discontinued]) }),
        chart({ title: 'Active vs discontinued', note: 'Click a slice to see the students.', report: 'Active-vs-Discontinued', drill: drillFn, svgFor: (t) => svgDonut(t, { fmt: (v) => v + ' students', lfmt: (v) => String(v), centre: String(c.registered), items: [{ name: 'Active', value: c.active, color: POS, drill: 'status:active' }, { name: 'Inactive', value: c.inactive, color: WARN, drill: 'status:left' }, { name: 'Archived', value: c.archived, color: '#64748B', drill: 'status:left' }] }), head: ['Status', 'Students'], rows: [['Active', c.active], ['Inactive', c.inactive], ['Archived', c.archived]] }),
        chart({ title: 'Class-wise student distribution', note: 'Click a bar to see the students.', report: 'Class-Distribution', drill: drillFn, svgFor: (t) => svgHBars(t, { items: clsItems, fmt: cnt }), head: ['Class', 'Active students'], rows: Object.entries(c.classes).map(([k, v]) => [k, v]) }),
        chart({ title: 'Retention trend', note: 'Share of students at the start of each step who stayed.', report: 'Retention-Trend', svgFor: (t) => svgLines(t, { cats, fmt: pc, tip: pc, series: [{ name: 'Retention %', color: POS, vals: T.map((r) => r.retentionPct) }] }), head: ['Period', 'Retention %'], rows: T.map((r, i) => [cats[i], r.retentionPct === null ? 'N/A' : r.retentionPct]) }),
        chart({ title: 'Subscription capacity', note: 'Active students against the plan limit.', report: 'Subscription-Capacity', svgFor: (t) => svgDonut(t, { fmt: (v) => v + ' students', lfmt: (v) => String(v), centre: c.capacity.active + '/' + c.capacity.limit, items: [{ name: 'In use', value: c.capacity.active, color: GOLD }, { name: 'Free', value: Math.max(0, c.capacity.limit - c.capacity.active), color: '#334155' }] }), head: ['Item', 'Students'], rows: [['In use', c.capacity.active], ['Limit', c.capacity.limit]] }),
        c.genderRecorded > 0 ? chart({ title: 'Gender distribution', note: 'Only where gender has been recorded.', report: 'Gender-Distribution', drill: drillFn, svgFor: (t) => svgDonut(t, { fmt: (v) => v + ' students', lfmt: (v) => String(v), centre: String(c.active), items: genderItems }), head: ['Gender', 'Students'], rows: genderItems.map((i) => [i.name, i.value]) })
          : h('div', { class: 'iq-card' }, h('h3', {}, 'Gender distribution'), h('p', { class: 'note' }, 'Gender has not been recorded for any active student, so nothing is shown. Add it in a student’s details (optional) and it will appear here.')),
        h('div', { class: 'iq-card' }, h('h3', {}, 'Admission timeline'), tableEl(['Date', 'Student', 'Class'], all.filter((s) => s.joiningDate >= d.period.from && s.joiningDate <= d.period.to).sort((a, b) => (a.joiningDate < b.joiningDate ? 1 : -1)).slice(0, 40).map((s) => [dmy(s.joiningDate), s.name, s.className]))))]; };

  // --- Classes and batches (C021 to C030) ---
  const PERF = { efficiency: ['Fee collection %', (x) => x.efficiency, (v) => v + '%'], attendancePct: ['Attendance %', (x) => x.attendancePct, (v) => v + '%'], examAvgPct: ['Average exam score %', (x) => x.examAvgPct, (v) => v + '%'], students: ['Students', (x) => x.students, (v) => String(v)], collectedPaise: ['Fees collected', (x) => x.collectedPaise, (v) => short(v)] };
  let perfKey = 'efficiency';
  const classesPage = (d) => { const cls = d.classes; const bat = d.batches; const T = (n) => (n === null || n === undefined ? 'N/A' : Math.round(n * 10) / 10 + '%');
    const report = (x) => { const bl = bat.filter((b) => b.className === x.className); put(drill, h('div', { class: 'iq-drill' }, h('h3', {}, x.className + ' — complete report'),
      h('div', { class: 'iq-kpis' }, kpi('Students', String(x.students)), kpi('Monthly fee', x.monthlyFeePaise ? money(x.monthlyFeePaise) : 'Not set'), kpi('Expected fees', money(x.expectedPaise)), kpi('Collected', money(x.collectedPaise), { tone: 'pos' }), kpi('Pending', money(x.pendingPaise), { tone: 'warn' }), kpi('Collection', T(x.efficiency)), kpi('Attendance', T(x.attendancePct)), kpi('Avg exam score', T(x.examAvgPct)), kpi('Fully paid', String(x.paid)), kpi('Part paid', String(x.partial)), kpi('Unpaid', String(x.unpaid))),
      h('p', {}, 'Teachers: ' + (x.teachers.length ? x.teachers.join(', ') : 'none assigned')), h('p', {}, 'Subjects: ' + (x.subjects.length ? x.subjects.join(', ') : 'none')),
      tableEl(['Batch', 'Students', 'Seats', 'Utilisation', 'Fee', 'Collected', 'Pending', 'Attendance'], bl.map((b) => [b.name, b.students, b.capacity || 'N/A', T(b.utilisationPct), b.feePaise ? money(b.feePaise) : '-', money(b.collectedPaise), money(b.pendingPaise), T(b.attendancePct)])), h('button', { type: 'button', style: 'margin-top:.6rem', onclick: () => put(drill) }, 'Close'))); drill.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };
    const cards = cls.map((x) => h('button', { type: 'button', class: 'iq-kpi', style: 'gap:.3rem', onclick: () => report(x), title: 'Open the full class report' }, h('small', {}, x.className + (x.configured ? '' : ' (not in settings)')), h('b', {}, x.students + ' students'),
      h('em', {}, x.batches.length + ' batch(es) · ' + x.teachers.length + ' teacher(s)'), h('em', {}, 'Fee ' + (x.monthlyFeePaise ? money(x.monthlyFeePaise) + '/month' : 'not set')), h('em', {}, 'Expected ' + short(x.expectedPaise) + ' · Collected ' + short(x.collectedPaise)), h('em', {}, 'Pending ' + short(x.pendingPaise) + ' · Paid ' + x.paid + ' / Part ' + x.partial + ' / Unpaid ' + x.unpaid), h('em', {}, 'Attendance ' + T(x.attendancePct) + ' · Exams ' + T(x.examAvgPct)), h('em', {}, x.subjects.length ? x.subjects.join(', ') : 'No subjects yet')));
    const rankBox = h('div', { class: 'iq-card' }); const drawRank = () => { const [name, get, fmt] = PERF[perfKey]; const ranked = cls.map((x) => ({ x, v: get(x) })).filter((r) => r.v !== null && r.v !== undefined).sort((a, b) => b.v - a.v);
      put(rankBox, h('h3', {}, 'Highest-performing class'), h('div', { class: 'iq-tools' }, h('label', { style: 'font-size:.78rem;color:var(--iq-mut)' }, 'Measure ', h('select', { onchange: (e) => { perfKey = e.target.value; drawRank(); } }, Object.entries(PERF).map(([k, v]) => h('option', { value: k, selected: k === perfKey ? true : undefined }, v[0]))))),
        ranked.length ? h('p', { style: 'color:' + GOLD2 }, 'Top: ' + ranked[0].x.className + ' (' + fmt(ranked[0].v) + ')') : h('p', { class: 'note' }, 'There is no data for this measure in the period.'), tableEl(['Rank', 'Class', name], ranked.map((r, i) => [i + 1, r.x.className, fmt(r.v)]))); };
    drawRank();
    return [h('div', { class: 'iq-kpis' }, kpi('Configured classes', String(cls.filter((x) => x.configured).length), { sub: 'From your settings' }), kpi('Active batches', String(d.subscription.batchesUsed), { sub: 'Plan allows ' + d.subscription.batchLimit }), kpi('Classroom seats', d.classroom.seats ? String(d.classroom.seats) : 'N/A', { sub: d.classroom.batchesWithCapacity + ' batch(es) with seats set' }), kpi('Classroom utilisation', T(d.classroom.utilisationPct), { sub: 'Students ÷ seats, where seats are set' })),
      h('div', { class: 'iq-warn' }, 'Two different limits: the plan allows ' + d.subscription.batchLimit + ' batches in total (subscription), while "seats" is the physical room size you can set for each batch. Utilisation is shown only where seats are set.'),
      d.truncated ? h('div', { class: 'iq-warn' }, 'There are more records than can be read at once, so some figures may be incomplete.') : null,
      sec('Classes'), h('div', { class: 'iq-kpis', style: 'grid-template-columns:repeat(auto-fill,minmax(260px,1fr))' }, cards),
      h('div', { class: 'iq-grid' }, rankBox,
        chart({ title: 'Students per batch', note: 'Against seats, where set.', report: 'Batch-Comparison', svgFor: (t) => svgBars(t, { cats: bat.map((b) => b.name.slice(0, 14)), fmt: (v) => String(Math.round(v)), tip: (v) => String(v), series: [{ name: 'Students', color: INFO, vals: bat.map((b) => b.students) }, { name: 'Seats', color: '#64748B', vals: bat.map((b) => b.capacity || 0) }] }), head: ['Batch', 'Class', 'Students', 'Seats', 'Utilisation %', 'Teachers'], rows: bat.map((b) => [b.name, b.className, b.students, b.capacity || 'N/A', b.utilisationPct === null ? 'N/A' : b.utilisationPct, b.teachers.join('; ')]) }),
        chart({ title: 'Class-wise fees', note: 'Expected, collected and pending for fees due in the period.', report: 'Class-Fees', svgFor: (t) => svgBars(t, { cats: cls.map((x) => x.className), series: [{ name: 'Expected', color: INFO, vals: cls.map((x) => x.expectedPaise) }, { name: 'Collected', color: POS, vals: cls.map((x) => x.collectedPaise) }, { name: 'Pending', color: WARN, vals: cls.map((x) => x.pendingPaise) }] }), head: ['Class', 'Expected (₹)', 'Collected (₹)', 'Pending (₹)', 'Collection %'], rows: cls.map((x) => [x.className, rupeeCsv(x.expectedPaise), rupeeCsv(x.collectedPaise), rupeeCsv(x.pendingPaise), x.efficiency === null ? 'N/A' : x.efficiency]) }),
        h('div', { class: 'iq-card' }, h('h3', {}, 'Class-wise financial ranking'), tableEl(['Rank', 'Class', 'Expected', 'Collected', 'Pending', 'Collection'], [...cls].sort((a, b) => b.collectedPaise - a.collectedPaise).map((x, i) => [i + 1, x.className, money(x.expectedPaise), money(x.collectedPaise), money(x.pendingPaise), T(x.efficiency)]))),
        h('div', { class: 'iq-card' }, h('h3', {}, 'Batches'), tableEl(['Batch', 'Class', 'Students', 'Teachers', 'Seats', 'Utilisation', 'Collected', 'Attendance', 'Exams'], bat.map((b) => [b.name, b.className, b.students, b.teachers.join(', ') || 'none', b.capacity || 'N/A', T(b.utilisationPct), money(b.collectedPaise), T(b.attendancePct), T(b.examAvgPct)]))))]; };

  // --- controls ---
  const filterBar = () => {
    const r = range(); const sel = (name, opts, val, on) => h('select', { name, onchange: (e) => on(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === val ? true : undefined }, l)));
    const classes = Array.from(new Set(((inst.profile && inst.profile.classes) || ['Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10']))); const redraw = () => { STATE.cache = null; draw(); };
    const date = h('input', { type: STATE.type === 'month' || STATE.type === 'quarter' || STATE.type === 'half' || STATE.type === 'year' ? 'month' : 'date', value: STATE.type === 'month' || STATE.type === 'quarter' || STATE.type === 'half' || STATE.type === 'year' ? STATE.anchor.slice(0, 7) : STATE.anchor, max: today, 'aria-label': 'Pick a date', onchange: (e) => { if (e.target.value) { STATE.anchor = e.target.value.length === 7 ? e.target.value + '-01' : e.target.value; redraw(); } } });
    const from = h('input', { type: 'date', value: STATE.custom.from, max: today, onchange: (e) => { STATE.custom.from = e.target.value; } }); const to = h('input', { type: 'date', value: STATE.custom.to, max: today, onchange: (e) => { STATE.custom.to = e.target.value; } });
    const msg = h('small', { style: 'color:#EF6464' });
    return h('div', { class: 'iq-filters' },
      h('label', {}, 'Period', sel('period', PERIODS, STATE.type, (v) => { STATE.type = v; if (v !== 'custom') STATE.anchor = STATE.anchor || today; redraw(); })),
      STATE.type === 'custom' ? [h('label', {}, 'From', from), h('label', {}, 'To', to), h('button', { type: 'button', class: 'gold', onclick: () => { if (!STATE.custom.from || !STATE.custom.to || STATE.custom.from > STATE.custom.to) { msg.textContent = 'Choose a start date that is not after the end date.'; return; } redraw(); } }, 'Apply')]
        : STATE.type === 'all' ? null : [h('button', { type: 'button', 'aria-label': 'Previous period', onclick: () => { STATE.anchor = stepAnchor(STATE.type, STATE.anchor, -1); redraw(); } }, '‹'), h('label', {}, 'Go to', date), h('button', { type: 'button', 'aria-label': 'Next period', disabled: r.to >= today ? true : undefined, onclick: () => { STATE.anchor = stepAnchor(STATE.type, STATE.anchor, 1); if (STATE.anchor > today) STATE.anchor = today; redraw(); } }, '›')],
      h('label', {}, 'Compare with', sel('compare', [['previous', 'Previous period'], ['year', 'Same period last year'], ['none', 'No comparison']], STATE.compare, (v) => { STATE.compare = v; redraw(); })),
      FN[STATE.page] ? null : h('label', {}, 'Class', sel('class', [['', 'All classes']].concat(classes.map((c) => [c, c])), STATE.className, (v) => { STATE.className = v; redraw(); })),
      FN[STATE.page] ? null : h('label', {}, 'Payment method', sel('method', [['', 'All methods']].concat(Object.entries(METHOD_NAMES)), STATE.method, (v) => { STATE.method = v; redraw(); })),
      h('span', { class: 'sp' }), h('span', { class: 'iq-plabel' }, label()), msg,
      h('button', { type: 'button', onclick: () => { Object.assign(STATE, { type: 'month', anchor: today, compare: 'previous', className: '', method: '' }); redraw(); } }, 'Reset'), h('button', { type: 'button', class: 'gold', onclick: () => { STATE.cache = null; draw(true); } }, 'Refresh'));
  };
  const subNav = () => h('div', { class: 'iq-sub', role: 'tablist' }, PAGES.map((p) => h('button', { type: 'button', role: 'tab', ...(STATE.page === p ? { 'aria-current': 'true' } : {}), onclick: () => { STATE.page = p; history.replaceState(null, '', '#Dashboard/' + encodeURIComponent(p)); draw(); } }, p)));

  const draw = async (force) => {
    put(root, subNav(), filterBar(), drill = h('div', {}), content = h('div', {}, h('div', { class: 'iq-kpis' }, Array.from({ length: 8 }, () => h('div', { class: 'iq-skel' })))));
    const mine = content; try {
      const d = await fetchData(force); if (mine !== content) return;
      const pages = { Students: studentsPage, 'Classes & Batches': classesPage, 'Executive Overview': overview, 'Fees & Collections': feesPage, Revenue: revenuePage, Expenses: expensePage, 'Profit & Cash Flow': profitPage };
      put(mine, !FN[STATE.page] && d.current.fees.students.billed === 0 && d.current.cash.receipts === 0 && d.current.expense.incurredPaise === 0 ? h('p', { style: 'color:var(--iq-mut)' }, 'No fees, payments or expenses were recorded in this period. Choose another period.') : null, pages[STATE.page](d), h('p', { style: 'color:var(--iq-mut);font-size:.75rem' }, 'Updated ' + new Date(d.generatedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST · Cash basis for money in and out; billed basis for revenue and profit.'));
    } catch (e) { if (mine !== content) return; const text = e && e.message && !/^internal$/i.test(e.message) ? e.message.replace(/^.*?: /, '') : 'The analytics could not be loaded. Check the internet and try again.'; put(mine, h('div', { class: 'iq-err' }, h('b', {}, 'Could not load analytics. '), text, h('div', { style: 'margin-top:.5rem' }, h('button', { type: 'button', class: 'gold', onclick: () => { STATE.cache = null; draw(true); } }, 'Try again')))); }
  };
  draw(); return true;
}
