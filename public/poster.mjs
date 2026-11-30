// AZIZ Tuition promotional posters: three templates (Imperial Gold, Signature Luxury, Royal Blue) drawn on a canvas at the real export size.
// Every word comes from the teacher's saved profile (buildCardModel). Empty fields are left out and the layout reflows.
// One engine, two compositions: wide (photo on the left, details on the right, banner along the bottom) and tall
// (centre title on top, photo on the left beside the details, banner along the bottom). Text sizes are fitted to the space.

export const POSTERS = {
  imperial: { name: 'Imperial Gold', style: 'Black, bronze and gold', bg: '#100E0C', surface: '#211A14', accent: '#D8AD62', text: '#FFF3DF', poster: true },
  signature: { name: 'Signature Luxury', style: 'Charcoal, curve and serif', bg: '#111110', surface: '#24211D', accent: '#D5A34F', text: '#F8EEDB', poster: true },
  royal: { name: 'Royal Blue', style: 'Royal blue and yellow', bg: '#062957', surface: '#041B3C', accent: '#FBCB43', text: '#FFFFFF', poster: true },
};
export const isPoster = (theme) => Object.prototype.hasOwnProperty.call(POSTERS, theme);

const SANS = 'Manrope, "Noto Sans Bengali", "Segoe UI", Arial, sans-serif';
const SERIF = '"Playfair Display", "Noto Serif Bengali", Georgia, serif';
export async function ensurePosterFonts() {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
  const jobs = ['800 60px Manrope', '700 60px Manrope', '600 60px Manrope', '500 60px Manrope', '700 60px "Playfair Display"', '600 60px "Playfair Display"'];
  try { await Promise.all(jobs.map((f) => document.fonts.load(f))); } catch { /* fallback fonts are used */ }
}

// ---------- small helpers ----------
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const hex = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => { const c = hex(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
const font = (g, weight, px, fam, italic) => { g.font = (italic ? 'italic ' : '') + weight + ' ' + Math.round(px) + 'px ' + fam; };
function rr(g, x, y, w, h, r) { const k = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath(); }
// Word wrap. Long single words are broken by characters so nothing runs out of its column.
function wrap(g, text, maxW) {
  const words = clean(text).replace(/\b(Class|KG|Std|Grade|Classes|Year)\s+(\d)/gi, '$1\u00a0$2').split(' ').filter(Boolean); const lines = []; let cur = '';
  for (const w0 of words) {
    let w = w0;
    while (g.measureText(w).width > maxW && w.length > 1) { let k = w.length - 1; while (k > 1 && g.measureText(w.slice(0, k)).width > maxW) k -= 1; if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, k)); w = w.slice(k); }
    const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW) cur = t; else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur); return lines;
}
// Balanced two-line split for big titles, so a name breaks as "Munna / Aziz" instead of leaving one short word behind.
function balance(g, text, maxW, maxLines) {
  const lines = wrap(g, text, maxW); if (lines.length !== 2 || maxLines < 2) return lines;
  const words = clean(text).split(' '); let best = lines; let bestD = Infinity;
  for (let i = 1; i < words.length; i += 1) { const a = words.slice(0, i).join(' '); const b = words.slice(i).join(' '); const wa = g.measureText(a).width; const wb = g.measureText(b).width; if (wa <= maxW && wb <= maxW && Math.abs(wa - wb) < bestD) { bestD = Math.abs(wa - wb); best = [a, b]; } }
  return best;
}
// Largest font size (from max down to min) at which the text fits in maxLines lines.
function fitText(g, text, maxW, maxPx, minPx, maxLines, setFont) {
  let px = maxPx; let lines = [];
  for (; px >= minPx; px -= Math.max(1, px * 0.04)) { setFont(px); lines = balance(g, text, maxW, maxLines); if (lines.length <= maxLines) return { px, lines }; }
  setFont(minPx); lines = balance(g, text, maxW, maxLines); return { px: minPx, lines: lines.slice(0, maxLines), cut: lines.length > maxLines };
}

// Outline icons (24-unit boxes, Lucide shapes, ISC licence) drawn with Path2D.
const ICONS = {
  phone: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'],
  pin: ['M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z', 'M15 10a3 3 0 1 1-6 0a3 3 0 1 1 6 0'],
  layers: ['m12 2 10 5-10 5L2 7l10-5Z', 'm2 17 10 5 10-5', 'm2 12 10 5 10-5'],
  users: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', 'M13 7a4 4 0 1 1-8 0a4 4 0 1 1 8 0', 'M22 21v-2a4 4 0 0 0-3-3.87', 'M16 3.13a4 4 0 0 1 0 7.75'],
  laptop: ['M20 16V7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9m16 0H4m16 0 1.28 2.55a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45L4 16'],
  book: ['M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z', 'M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z'],
  globe: ['M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0', 'M2 12h20', 'M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z'],
  award: ['M18 8a6 6 0 1 1-12 0a6 6 0 1 1 12 0', 'M15.477 12.89 17 22l-5-3-5 3 1.523-9.11'],
  clock: ['M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0', 'M12 6v6l4 2'],
  check: ['M20 6 9 17l-5-5'],
  chat: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
};
const P2D = typeof Path2D === 'function';
function icon(g, name, x, y, size, color, lw = 2) {
  if (!P2D || !ICONS[name]) return; g.save(); g.translate(x, y); g.scale(size / 24, size / 24); g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const d of ICONS[name]) g.stroke(new Path2D(d)); g.restore();
}

// ---------- content ----------
const cap = (s) => { const t = clean(s); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''; };
export function posterContent(m) {
  const rows = [];
  if (m.subjects && m.subjects.length) rows.push({ key: 'subjects', label: 'Subjects', icon: 'layers', list: m.subjects });
  if (m.classes) rows.push({ key: 'classes', label: 'Classes', icon: 'users', text: m.classes });
  if (m.services && m.services.length) rows.push({ key: 'teaching', label: 'Teaching', icon: 'laptop', text: m.services.map(cap).join(' · ') });
  if (m.medium && m.medium.length) rows.push({ key: 'medium', label: 'Medium', icon: 'globe', text: m.medium.join(', ') });
  if (m.boards && m.boards.length) rows.push({ key: 'board', label: 'Board', icon: 'book', text: m.boards.join(', ') });
  if (m.quals && m.quals.length) rows.push({ key: 'qual', label: 'Qualification', icon: 'award', text: m.quals[0] });
  if (m.exp) rows.push({ key: 'exp', label: 'Experience', icon: 'clock', text: m.exp });
  const location = [m.loc1, m.loc2].filter(Boolean).join(', ');
  const town = clean(m.loc2 ? m.loc2.split(',')[0].replace(/\s*–.*$/, '') : '') || clean(m.loc1 ? m.loc1.split(',').slice(-1)[0] : '');
  return { rows, location, town, phone: clean(m.phone), whatsapp: clean(m.whatsapp), admission: clean(m.admission), name: clean(m.name), centre: clean(m.centre), designation: clean(m.designation), tagline: clean(m.tagline) };
}

// ---------- the teacher picture ----------
// A background-removed cutout stands on the floor of its box (zoom and position from the photo controls).
// The original photograph fills its box without stretching.
function placeCutout(img, box, crop) {
  const c = { z: 1, cx: 0.5, cy: 0.5, ...(crop || {}) }; const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height;
  const z = Math.min(2.5, Math.max(0.6, Number(c.z) || 1));
  const s = Math.max(box.h / ih, (box.w * 0.92) / iw) * z; const dw = iw * s; const dh = ih * s;
  const x = box.x + box.w / 2 - dw / 2 - (Number(c.cx) - 0.5) * dw; const y = box.y + box.h - dh + Math.max(0, (Number(c.cy) - 0.5)) * dh * 0.8 - Math.max(0, 0.5 - Number(c.cy)) * dh * 0.2;
  return { x, y, w: dw, h: dh };
}
function coverRect(iw, ih, w, h, crop) {
  const c = { z: 1, cx: 0.5, cy: 0.5, ...(crop || {}) }; const z = Math.min(4, Math.max(1, Number(c.z) || 1));
  const scale = Math.max(w / iw, h / ih) * z; const vw = w / scale; const vh = h / scale;
  return { sx: Math.min(Math.max(0, c.cx * iw - vw / 2), Math.max(0, iw - vw)), sy: Math.min(Math.max(0, c.cy * ih - vh / 2), Math.max(0, ih - vh)), vw, vh };
}
function drawPerson(g, pic, box, clipPath, backdrop) {
  g.save(); if (clipPath) { clipPath(); g.clip(); }
  if (backdrop) backdrop(box);
  if (pic && pic.img) {
    if (pic.cutout) {
      const r = placeCutout(pic.img, box, pic.crop);
      g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = box.w * 0.05; g.shadowOffsetX = box.w * 0.015; g.drawImage(pic.img, r.x, r.y, r.w, r.h); g.shadowColor = 'transparent';
    } else { const r = coverRect(pic.img.naturalWidth || pic.img.width, pic.img.naturalHeight || pic.img.height, box.w, box.h, pic.crop); g.drawImage(pic.img, r.sx, r.sy, r.vw, r.vh, box.x, box.y, box.w, box.h); }
  } else if (pic && pic.initials) {
    const cx = box.x + box.w / 2; const cy = box.y + box.h * 0.45; const R = Math.min(box.w, box.h) * 0.24;
    g.strokeStyle = pic.ring; g.lineWidth = Math.max(2, R * 0.025); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    font(g, 700, R * 0.8, pic.fam); g.fillStyle = pic.ring; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(pic.initials, cx, cy + R * 0.03); g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  g.restore();
}
const initialsOf = (n) => clean(n).split(' ').filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();

// ---------- detail blocks (measured first, then drawn) ----------
// A block is { h, draw(y) }. Blocks are laid out top-down in the details column; spare height is shared out between them.
function infoRowsBlock(g, T, rows, x, w, s, style) {
  const out = [];
  for (const r of rows) {
    const value = r.list ? r.list.join(r.list.length > 1 ? ' · ' : '') : r.text;
    if (style === 'royal') {
      font(g, 800, T.head * s, SANS); const headH = T.head * s * 1.25;
      font(g, 700, T.info * s, SANS);
      let lines; if (r.list) { const cols = r.list.length > 5 ? Math.max(1, Math.min(3, Math.ceil(r.list.length / 4), Math.floor(w / (250 * s)))) : 1; const cw = (w - (cols - 1) * 20 * s) / cols; lines = r.list.map((it) => wrap(g, '• ' + it, cw)); const per = Math.ceil(r.list.length / cols); out.push({ h: headH + per * T.info * s * 1.3 + 14 * s, draw(y) { font(g, 800, T.head * s, SANS); g.fillStyle = T.c.accent; g.fillText(r.label.toUpperCase() + ':', x, y + T.head * s); font(g, 700, T.info * s, SANS); g.fillStyle = T.c.text; r.list.forEach((it, i) => { const col = Math.floor(i / per); const row = i % per; g.fillText(lines[i][0] + (lines[i].length > 1 ? '…' : ''), x + col * (cw + 20 * s), y + headH + (row + 1) * T.info * s * 1.3 - T.info * s * 0.25); }); } }); continue; }
      lines = wrap(g, value, w); out.push({ h: headH + lines.length * T.info * s * 1.3 + 14 * s, draw(y) { font(g, 800, T.head * s, SANS); g.fillStyle = T.c.accent; g.fillText(r.label.toUpperCase() + ':', x, y + T.head * s); font(g, 700, T.info * s, SANS); g.fillStyle = T.c.text; lines.forEach((l, i) => g.fillText(l, x, y + headH + (i + 1) * T.info * s * 1.3 - T.info * s * 0.25)); } });
      continue;
    }
    // Imperial: icon tile · gold label · divider · value. When the column is narrow the label sits above the value.
    const iconS = T.head * s * 1.9; font(g, 800, T.head * s, SANS); const labW = Math.max(...rows.map((q) => g.measureText(q.label.toUpperCase()).width)) + 6 * s;
    const inline = w - iconS - labW - 60 * s > w * 0.48; const vx = inline ? x + iconS + 22 * s + labW + 34 * s : x + iconS + 22 * s; const vw = x + w - vx;
    font(g, 500, T.info * s, SANS); const lines = wrap(g, value, vw); const lh = T.info * s * 1.28;
    const textH = (inline ? 0 : T.head * s * 1.5) + lines.length * lh; const rowH = Math.max(iconS, textH) + 30 * s;
    out.push({ h: rowH, sep: true, draw(y) {
      const iy = y + 15 * s; g.strokeStyle = rgba(T.c.accent, 0.75); g.lineWidth = 1.6 * s; rr(g, x, iy, iconS, iconS, iconS * 0.22); g.stroke(); g.fillStyle = rgba(T.c.accent, 0.07); g.fill(); icon(g, r.icon, x + iconS * 0.22, iy + iconS * 0.22, iconS * 0.56, T.c.accent, 1.7);
      const ty = y + 15 * s + Math.max(0, (iconS - textH) / 2);
      font(g, 800, T.head * s, SANS); g.fillStyle = T.c.accent; g.letterSpacing = (T.head * s * 0.08) + 'px';
      if (inline) { const ly = y + 15 * s + Math.max(iconS, textH) / 2 + T.head * s * 0.35; g.fillText(r.label.toUpperCase(), x + iconS + 22 * s, ly); g.letterSpacing = '0px'; g.fillStyle = rgba(T.c.accent, 0.5); g.fillRect(vx - 22 * s, y + 15 * s + Math.max(iconS, textH) / 2 - T.head * s * 0.9, 1.5 * s, T.head * s * 1.8); }
      else { g.fillText(r.label.toUpperCase(), vx, ty + T.head * s); g.letterSpacing = '0px'; }
      font(g, 500, T.info * s, SANS); g.fillStyle = T.c.text; const ty2 = inline ? y + 15 * s + Math.max(iconS, textH) / 2 - (lines.length * lh) / 2 : ty + T.head * s * 1.5;
      lines.forEach((l, i) => g.fillText(l, vx, ty2 + (i + 1) * lh - lh * 0.24));
    } });
  }
  return out;
}

// ---------- templates ----------
const THEME = {
  imperial: { c: { bg: '#100E0C', bg2: '#211A14', accent: '#D8AD62', light: '#F4D99B', text: '#FFF3DF', text2: '#D8D3CB', ink: '#17110A' }, name: 100, centre: 58, desig: 30, head: 26, info: 32, phone: 70 },
  signature: { c: { bg: '#111110', bg2: '#24211D', accent: '#D5A34F', light: '#F1CF89', text: '#F8EEDB', text2: '#D8D0C2', ink: '#1A140C' }, name: 100, centre: 64, desig: 34, head: 24, info: 31, phone: 64 },
  royal: { c: { bg: '#062957', bg2: '#041B3C', accent: '#FBCB43', light: '#FFE08A', text: '#FFFFFF', text2: '#E3ECF8', ink: '#041B3C' }, name: 92, centre: 76, desig: 40, head: 32, info: 32, phone: 62 },
};

function background(g, T, key, W, H, u) {
  const c = T.c;
  if (key === 'royal') {
    const l = g.createLinearGradient(0, 0, W * 0.4, H); l.addColorStop(0, '#0A3470'); l.addColorStop(0.55, c.bg); l.addColorStop(1, c.bg2); g.fillStyle = l; g.fillRect(0, 0, W, H);
    const r = g.createRadialGradient(W * 0.78, H * 0.3, 0, W * 0.78, H * 0.3, Math.max(W, H) * 0.6); r.addColorStop(0, 'rgba(70,130,220,.22)'); r.addColorStop(1, 'rgba(70,130,220,0)'); g.fillStyle = r; g.fillRect(0, 0, W, H);
    g.save(); g.globalAlpha = 0.05; g.fillStyle = '#ffffff'; for (let i = -2; i < 8; i += 1) { g.beginPath(); const x0 = W * (i / 6); g.moveTo(x0, 0); g.lineTo(x0 + 40 * u, 0); g.lineTo(x0 + 40 * u - H * 0.5, H); g.lineTo(x0 - H * 0.5, H); g.fill(); } g.restore();
    return;
  }
  const l = g.createLinearGradient(0, 0, W, H); l.addColorStop(0, key === 'imperial' ? '#17120D' : '#151413'); l.addColorStop(0.5, c.bg); l.addColorStop(1, key === 'imperial' ? '#1C150F' : '#0D0D0C'); g.fillStyle = l; g.fillRect(0, 0, W, H);
  const r = g.createRadialGradient(W * 0.82, H * 0.05, 0, W * 0.82, H * 0.05, Math.max(W, H) * 0.7); r.addColorStop(0, rgba(c.accent, key === 'imperial' ? 0.2 : 0.14)); r.addColorStop(1, rgba(c.accent, 0)); g.fillStyle = r; g.fillRect(0, 0, W, H);
  const r2 = g.createRadialGradient(W, H * 0.8, 0, W, H * 0.8, Math.max(W, H) * 0.45); r2.addColorStop(0, rgba(c.accent, 0.1)); r2.addColorStop(1, rgba(c.accent, 0)); g.fillStyle = r2; g.fillRect(0, 0, W, H);
  if (key === 'imperial') { g.save(); for (let i = 0; i < 3; i += 1) { const lg = g.createLinearGradient(W * (0.55 + i * 0.12), 0, W * (0.75 + i * 0.12), H); lg.addColorStop(0, rgba(c.accent, 0)); lg.addColorStop(0.5, rgba(c.accent, 0.05)); lg.addColorStop(1, rgba(c.accent, 0)); g.fillStyle = lg; g.beginPath(); g.moveTo(W * (0.62 + i * 0.13), 0); g.lineTo(W * (0.66 + i * 0.13), 0); g.lineTo(W * (0.5 + i * 0.13), H); g.lineTo(W * (0.46 + i * 0.13), H); g.fill(); } g.restore(); }
  if (key === 'signature') { g.save(); g.lineWidth = 2 * u; for (let i = 0; i < 2; i += 1) { const gr = g.createLinearGradient(W * 0.5, H, W, H * 0.6); gr.addColorStop(0, rgba(c.light, 0)); gr.addColorStop(0.6, rgba(c.light, 0.55 - i * 0.25)); gr.addColorStop(1, rgba(c.light, 0)); g.strokeStyle = gr; g.beginPath(); g.moveTo(W * 0.42, H * (1.02 + i * 0.03)); g.bezierCurveTo(W * 0.62, H * (0.9 + i * 0.03), W * 0.8, H * (0.7 + i * 0.04), W * 1.02, H * (0.66 + i * 0.05)); g.stroke(); } g.restore(); }
}
function photoBackdrop(g, T, key, u) {
  return (b) => {
    if (key === 'royal') { const r = g.createRadialGradient(b.x + b.w * 0.5, b.y + b.h * 0.45, 0, b.x + b.w * 0.5, b.y + b.h * 0.45, b.h * 0.6); r.addColorStop(0, 'rgba(90,150,235,.28)'); r.addColorStop(1, 'rgba(90,150,235,0)'); g.fillStyle = r; g.fillRect(b.x, b.y, b.w, b.h); return; }
    const l = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h); l.addColorStop(0, key === 'imperial' ? '#4A3A2A' : '#5A5249'); l.addColorStop(0.55, key === 'imperial' ? '#2A2119' : '#34302B'); l.addColorStop(1, '#141210'); g.fillStyle = l; g.fillRect(b.x, b.y, b.w, b.h);
    const r = g.createRadialGradient(b.x + b.w * 0.45, b.y + b.h * 0.35, 0, b.x + b.w * 0.45, b.y + b.h * 0.35, b.h * 0.55); r.addColorStop(0, 'rgba(255,225,170,.20)'); r.addColorStop(1, 'rgba(255,225,170,0)'); g.fillStyle = r; g.fillRect(b.x, b.y, b.w, b.h);
  };
}

// Bottom banner. Returns its height (drawn at y).
function bannerHeight(T, key, s, hasLoc) { return key === 'signature' ? T.phone * s * 1.9 : T.phone * s * (key === 'royal' ? 1.55 : hasLoc ? 1.75 : 1.6); }
function drawBanner(g, T, key, x, y, w, h, s, C, u) {
  const c = T.c;
  if (key === 'royal') {
    g.fillStyle = c.accent; g.fillRect(x, y, w, h);
    const label = 'Contact: '; font(g, 800, T.phone * s, SANS); let px = T.phone * s; const full = () => g.measureText(label + C.phone).width; while (full() > w * 0.9 && px > 20) { px -= 2; font(g, 800, px, SANS); }
    g.fillStyle = c.ink; g.textAlign = 'center'; g.fillText(label + C.phone, x + w / 2, y + h / 2 + px * 0.36); g.textAlign = 'left'; return;
  }
  const grad = g.createLinearGradient(x, y, x + w, y + h); grad.addColorStop(0, '#B98A45'); grad.addColorStop(0.35, c.light); grad.addColorStop(0.7, '#E2BE78'); grad.addColorStop(1, '#C69A52');
  if (key === 'imperial') { const sl = h * 0.35; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w - sl, y + h); g.lineTo(x, y + h); g.closePath(); g.fillStyle = grad; g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, y, w, 2 * u); }
  else { rr(g, x, y, w, h, h * 0.32); g.fillStyle = grad; g.fill(); g.strokeStyle = 'rgba(255,240,200,.6)'; g.lineWidth = 1.5 * u; g.stroke(); }
  // contents: [phone icon] [label] | big number | [pin] town   (imperial)  ·  [admission] | [phone] number   (signature)
  const ink = c.ink; const cy = y + h / 2; let cx = x + h * 0.4; const pad = h * 0.4;
  const items = [];
  if (key === 'imperial') items.push({ kind: 'call' }, { kind: 'num' }); else { if (C.admission) items.push({ kind: 'adm' }); items.push({ kind: 'num' }); }
  if (key === 'imperial' && C.town) items.push({ kind: 'town' });
  // size everything so it fits on one line
  let k = 1; const measure = () => { let tw = 0; for (const it of items) { if (it.kind === 'callIcon') { it.w = h * 0.62 * k; } else if (it.kind === 'call') { font(g, 800, T.head * s * 0.95 * k, SANS); g.letterSpacing = (T.head * s * 0.12 * k) + 'px'; it.w = h * 0.62 * k + 20 * s + g.measureText('CONTACT / CALL').width; g.letterSpacing = '0px'; } else if (it.kind === 'num') { font(g, 800, T.phone * s * k, SANS); it.w = (key === 'signature' ? h * 0.5 * k + 16 * s : 0) + g.measureText(C.phone).width; } else if (it.kind === 'town') { font(g, 700, T.phone * s * 0.62 * k, SANS); it.w = h * 0.55 * k + 22 * s + g.measureText(C.town).width; } else { font(g, 800, T.head * s * 1.15 * k, SANS); it.w = g.measureText(C.admission.toUpperCase()).width; } tw += it.w; } return tw + (items.length - 1) * 2 * pad + h * 0.8; };
  if (measure() > w * 1.0) { const call = items.find((it) => it.kind === 'call'); if (call) call.kind = 'callIcon'; }
  while (measure() > w && k > 0.45) k -= 0.04;
  if (key === 'signature') cx = x + (w - measure()) / 2 + h * 0.4;
  items.forEach((it, i) => {
    if (i > 0) { cx += pad; g.fillStyle = rgba(ink, 0.55); g.fillRect(cx, cy - h * 0.28, 2 * u, h * 0.56); cx += pad; }
    if (it.kind === 'callIcon') { const r = h * 0.31 * k; g.fillStyle = ink; g.beginPath(); g.arc(cx + r, cy, r, 0, Math.PI * 2); g.fill(); icon(g, 'phone', cx + r * 0.45, cy - r * 0.55, r * 1.1, c.light, 2.2); }
    else if (it.kind === 'call') { const r = h * 0.31 * k; g.fillStyle = ink; g.beginPath(); g.arc(cx + r, cy, r, 0, Math.PI * 2); g.fill(); icon(g, 'phone', cx + r * 0.45, cy - r * 0.55, r * 1.1, c.light, 2.2); font(g, 800, T.head * s * 0.95 * k, SANS); g.fillStyle = ink; g.letterSpacing = (T.head * s * 0.12 * k) + 'px'; g.fillText('CONTACT / CALL', cx + 2 * r + 20 * s, cy + T.head * s * 0.34 * k); g.letterSpacing = '0px'; }
    else if (it.kind === 'num') { let nx = cx; if (key === 'signature') { const r = h * 0.25 * k; g.fillStyle = ink; g.beginPath(); g.arc(cx + r, cy, r, 0, Math.PI * 2); g.fill(); icon(g, 'phone', cx + r * 0.45, cy - r * 0.55, r * 1.1, c.light, 2.2); nx = cx + 2 * r + 16 * s; } font(g, 800, T.phone * s * k, SANS); g.fillStyle = ink; g.fillText(C.phone, nx, cy + T.phone * s * k * 0.36); }
    else if (it.kind === 'town') { const r = h * 0.26 * k; g.fillStyle = ink; g.beginPath(); g.arc(cx + r, cy, r, 0, Math.PI * 2); g.fill(); icon(g, 'pin', cx + r * 0.45, cy - r * 0.55, r * 1.1, c.light, 2.2); font(g, 700, T.phone * s * 0.62 * k, SANS); g.fillStyle = ink; g.fillText(C.town, cx + 2 * r + 22 * s, cy + T.phone * s * 0.22 * k); }
    else { font(g, 800, T.head * s * 1.15 * k, SANS); g.fillStyle = ink; g.fillText(C.admission.toUpperCase(), cx, cy + T.head * s * 0.42 * k); }
    cx += it.w;
  });
}

// ---------- main ----------
export function drawPoster(canvas, model, design, images, opts = {}) {
  const key = isPoster(design && design.theme) ? design.theme : 'imperial'; const T0 = THEME[key];
  const W = opts.w; const H = opts.h; const scale = opts.scale || 1;
  canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale); const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.textBaseline = 'alphabetic';
  const u = Math.min(W, H) / 1080; const wide = W / H > 1.2; const story = H / W > 1.6; const C = posterContent(model); const hidden = [];
  const left = (design && design.align) !== 'right';
  const pic = images && (images.cutout || images.photo) ? { img: images.cutout || images.photo, cutout: !!images.cutout, crop: images.crop } : { initials: initialsOf(C.name), ring: T0.c.accent, fam: key === 'signature' ? SERIF : SANS };
  background(g, T0, key, W, H, u);
  // Safe areas: stories keep text clear of the app's own bars at the top and bottom.
  const M = (wide ? 56 : 60) * u; const topSafe = story ? 150 * u : 0; const botSafe = story ? 170 * u : 0;
  const hasBanner = !!C.phone;

  // try text scales from large to small; keep the largest whose details fit
  const scales = wide ? [1.35, 1.25, 1.15, 1.05, 1, 0.93, 0.86, 0.8] : story ? [1.6, 1.45, 1.35, 1.25, 1.15, 1.05, 1, 0.92, 0.85] : [1.45, 1.3, 1.15, 1.05, 1, 0.93, 0.86, 0.8];
  let plan = null; let rows = C.rows.slice();
  for (let pass = 0; pass < 8 && !plan; pass += 1) {
    // Prefer the normal photo width; if the text would have to shrink a lot, give the details more room instead.
    const ratios = wide ? [1, 0.88] : [1, 0.86];
    for (const pr of ratios) { for (const k of scales) { const p = layout(k * u, rows, pr); if (k < 0.9 && rows.length > 2) break; if (p.fits && (k >= 0.95 || pr === ratios[ratios.length - 1])) { plan = p; break; } } if (plan) break; }
    if (!plan) { if (rows.length > 1) { hidden.push(rows[rows.length - 1].label); rows = rows.slice(0, -1); } else { plan = layout(scales[scales.length - 1] * u, rows, 0.86); break; } }
  }
  plan.draw();
  return { hidden: [...new Set([...hidden, ...(plan.hidden || [])])], w: W, h: H, poster: key };

  function layout(s, rowsIn, pr = 1) {
    const T = T0; const lh = []; const banH = hasBanner ? bannerHeight(T, key, s, !!C.town) : 0;
    // ---- regions ----
    let titleBox = null; let photo; let col; let bannerY = H - botSafe - (key === 'royal' ? 0 : M * (key === 'signature' ? 0.8 : 0.0)) - banH;
    if (key === 'royal') bannerY = H - botSafe - banH - (story ? 0 : M * 0.55);
    if (key === 'imperial') bannerY = H - botSafe - banH - M * 0.55;
    const pw = (wide ? W * (key === 'royal' ? 0.4 : 0.38) : W * (story ? 0.5 : 0.47)) * pr;
    if (wide) {
      photo = { x: left ? 0 : W - pw, y: 0, w: pw, h: key === 'signature' ? H : bannerY - (key === 'imperial' ? 0 : M * 0.2) };
      if (key === 'royal') photo = { x: left ? M * 0.6 : W - pw - M * 0.6, y: M, w: pw, h: bannerY - M };
      const cx0 = left ? pw + (key === 'royal' ? M * 1.2 : M * 1.3) : M; col = { x: cx0, y: M + topSafe, w: W - pw - M * (key === 'royal' ? 2.4 : 2.3), h: (key === 'signature' ? bannerY : bannerY) - M * 0.6 - (M + topSafe) };
      if (key === 'signature') { col.h = H - M - (M + topSafe); }
    } else {
      // title across the top, then picture | details, then the banner
      const tw = W - 2 * M; font(g, key === 'signature' ? 700 : 800, T.centre * s, key === 'signature' ? SERIF : SANS);
      const tf = C.centre ? fitText(g, key === 'royal' ? C.centre.toUpperCase() : C.centre, tw, T.centre * s * (key === 'royal' ? 1.15 : 1), T.centre * s * 0.55, 2, (px) => font(g, key === 'signature' ? 700 : 800, px, key === 'signature' ? SERIF : SANS)) : null;
      const tagH = C.tagline && key !== 'royal' ? T.head * s * 1.9 : 0;
      const titleH = tf ? tf.lines.length * tf.px * 1.12 + tagH + 26 * s : 0;
      titleBox = { x: M, y: M * 0.9 + topSafe, w: tw, h: titleH, tf };
      const top = titleBox.y + titleH + 24 * s; const bottom = bannerY - (key === 'signature' ? 30 * s : 0);
      photo = { x: left ? (key === 'royal' ? 0 : 0) : W - pw, y: top, w: pw, h: bottom - top + (key === 'signature' ? 0 : 0) };
      const clear = key === 'imperial' ? Math.min(pw * 0.22, 150 * u) * 0.5 + 22 * s : key === 'signature' ? pw * 0.05 + 10 * s : 0;
      col = { x: left ? pw + 26 * s + clear : M, y: top + 10 * s, w: W - pw - 26 * s - M - clear, h: bottom - top - 30 * s };
    }
    // ---- details column blocks ----
    const blocks = []; const cx = col.x; const cw = col.w;
    const centreAlign = key === 'signature' && wide;
    if (wide && C.centre) {
      if (key === 'imperial') { font(g, 700, T.centre * s * 0.8, SERIF); const t = fitText(g, C.centre, cw * 0.62, T.centre * s * 0.8, 24 * s, 1, (px) => font(g, 700, px, SERIF)); blocks.push({ h: t.px * 1.3 + 22 * s, draw(y) { font(g, 700, t.px, SERIF); g.fillStyle = T.c.text; g.fillText(t.lines[0], cx, y + t.px); const ww = g.measureText(t.lines[0]).width; const lab = 'Tuition'; font(g, 500, t.px * 0.5, SANS); const lw = g.measureText(lab).width + t.px * 0.7; rr(g, cx + ww + 22 * s, y + t.px * 0.12, lw, t.px * 0.95, t.px * 0.47); g.strokeStyle = T.c.accent; g.lineWidth = 2 * s; g.stroke(); g.fillStyle = T.c.light; g.fillText(lab, cx + ww + 22 * s + t.px * 0.35, y + t.px * 0.78); const lx = cx + ww + 22 * s + lw + 28 * s; if (lx < cx + cw - 40 * s) { const lg = g.createLinearGradient(lx, 0, cx + cw, 0); lg.addColorStop(0, rgba(T.c.accent, 0.8)); lg.addColorStop(1, rgba(T.c.accent, 0)); g.fillStyle = lg; g.fillRect(lx, y + t.px * 0.6, cx + cw - lx, 2 * s); } } }); }
      else { const fam = key === 'signature' ? SERIF : SANS; const wt = key === 'signature' ? 700 : 800; const txt = key === 'royal' ? C.centre.toUpperCase() : C.centre; const t = fitText(g, txt, cw, T.centre * s * (key === 'royal' ? 0.95 : 1), 26 * s, 2, (px) => font(g, wt, px, fam)); const tagH = C.tagline && key === 'signature' ? T.head * s * 1.8 : 0;
        blocks.push({ h: t.lines.length * t.px * 1.12 + tagH + 18 * s, draw(y) { font(g, wt, t.px, fam); g.fillStyle = key === 'royal' ? T.c.accent : T.c.text; g.textAlign = centreAlign ? 'center' : 'left'; const ax = centreAlign ? cx + cw / 2 : cx; t.lines.forEach((l, i) => g.fillText(l, ax, y + t.px * (i + 0.9) * 1.1)); if (tagH) { font(g, 600, T.head * s * 0.8, SANS); g.letterSpacing = (T.head * s * 0.32) + 'px'; g.fillStyle = T.c.text2; g.fillText(C.tagline.toUpperCase(), ax, y + t.lines.length * t.px * 1.12 + T.head * s * 1.2); g.letterSpacing = '0px'; } g.textAlign = 'left'; } }); }
    }
    // eyebrow / name / designation
    if (key === 'signature') { const lab = 'MEET YOUR EDUCATOR'; blocks.push({ h: T.head * s * 1.7 + 14 * s, draw(y) { font(g, 800, T.head * s * 0.95, SANS); const lw = g.measureText(lab).width + T.head * s * 1.2; const bx = centreAlign ? cx : cx; const gr = g.createLinearGradient(bx, y, bx + lw, y); gr.addColorStop(0, '#C9974A'); gr.addColorStop(1, T.c.light); rr(g, bx, y, lw, T.head * s * 1.7, T.head * s * 0.35); g.fillStyle = gr; g.fill(); g.fillStyle = T.c.ink; g.fillText(lab, bx + T.head * s * 0.6, y + T.head * s * 1.18); } }); }
    if (key === 'royal' && C.designation) { font(g, 800, T.desig * s, SANS); const dl = wrap(g, C.designation, cw).slice(0, 2); blocks.push({ h: dl.length * T.desig * s * 1.2 + 4 * s, draw(y) { font(g, 800, T.desig * s, SANS); g.fillStyle = T.c.text; dl.forEach((l, i) => g.fillText(l, cx, y + T.desig * s * (1 + i * 1.2))); } }); }
    if (C.name) {
      const fam = key === 'signature' ? SERIF : SANS; const wt = key === 'signature' ? 700 : 800;
      const t = fitText(g, C.name, cw, T.name * s * (wide ? 1.05 : 1), T.name * s * 0.5, 2, (px) => font(g, wt, px, fam));
      if (t.cut) lh.push('part of the name');
      blocks.push({ h: t.lines.length * t.px * 1.06 + 8 * s, draw(y) { font(g, wt, t.px, fam); g.fillStyle = key === 'royal' ? T.c.accent : T.c.text; t.lines.forEach((l, i) => g.fillText(l, cx, y + t.px * (0.86 + i * 1.04))); } });
    }
    if (key !== 'royal' && C.designation) {
      const imp = key === 'imperial'; const dpx = imp ? T.desig * s * 0.8 : T.desig * s; const txt = imp ? C.designation.toUpperCase() : C.designation;
      const setD = (px) => { font(g, imp ? 700 : 500, px, SANS, !imp); g.letterSpacing = imp ? (px * 0.2) + 'px' : '0px'; };
      setD(dpx); const dl = wrap(g, txt, cw).slice(0, 2); g.letterSpacing = '0px'; const lh = dpx * 1.35;
      blocks.push({ h: dl.length * lh + 10 * s, draw(y) { setD(dpx); g.fillStyle = T.c.text2; dl.forEach((l, i) => g.fillText(l, cx, y + dpx * 1.05 + i * lh)); g.letterSpacing = '0px'; } });
    }
    // royal: classes • medium summary line under the name
    let rowsUse = rowsIn;
    if (key === 'royal') {
      const cls = rowsUse.find((r) => r.key === 'classes'); const med = rowsUse.find((r) => r.key === 'medium');
      const summary = [cls ? cls.text : '', med ? med.text + ' Medium' : ''].filter(Boolean).join(' • ');
      if (summary) { font(g, 700, T.info * s * 1.02, SANS); const ls = wrap(g, summary, cw); blocks.push({ h: ls.length * T.info * s * 1.3 + 10 * s, draw(y) { font(g, 700, T.info * s * 1.02, SANS); g.fillStyle = T.c.text; ls.forEach((l, i) => g.fillText(l, cx, y + T.info * s * (1 + i * 1.3))); } }); rowsUse = rowsUse.filter((r) => r !== cls && r !== med); }
    }
    // signature: classes | subjects side by side when there is room
    if (key === 'signature') {
      const sep = () => ({ h: 26 * s, draw(y) { const lg = g.createLinearGradient(cx, 0, cx + cw, 0); lg.addColorStop(0, rgba(T.c.accent, 0)); lg.addColorStop(0.5, rgba(T.c.accent, 0.6)); lg.addColorStop(1, rgba(T.c.accent, 0)); g.fillStyle = lg; g.fillRect(cx, y + 12 * s, cw, 1.5 * s); } });
      blocks.push(sep());
      const pills = rowsUse.slice(0, 4); const pair = pills.length >= 2 && cw > 560 * s ? pills.slice(0, 2) : null; const rest = pair ? pills.slice(2) : pills;
      const pillBlock = (r, x, w) => { font(g, 500, T.info * s, SANS); const val = r.list ? r.list.join(' · ') : r.text; const ls = wrap(g, val, w); const ph = T.head * s * 1.55; return { h: ph + 14 * s + ls.length * T.info * s * 1.28, draw(y) { icon(g, r.icon, x, y + ph * 0.05, ph * 0.9, T.c.accent, 1.8); font(g, 800, T.head * s * 0.95, SANS); const lw = g.measureText(r.label.toUpperCase()).width + T.head * s * 1.1; const px = x + ph * 1.25; const gr = g.createLinearGradient(px, y, px + lw, y); gr.addColorStop(0, '#C9974A'); gr.addColorStop(1, T.c.light); rr(g, px, y, lw, ph, ph * 0.22); g.fillStyle = gr; g.fill(); g.fillStyle = T.c.ink; g.fillText(r.label.toUpperCase(), px + T.head * s * 0.55, y + ph * 0.7); font(g, 500, T.info * s, SANS); g.fillStyle = T.c.text; ls.forEach((l, i) => g.fillText(l, x, y + ph + 14 * s + (i + 0.8) * T.info * s * 1.28)); } }; };
      if (pair) { const gw = (cw - 40 * s) / 2; const a = pillBlock(pair[0].key === 'classes' ? pair[0] : pair[1], cx, gw * 0.8); const b = pillBlock(pair[0].key === 'classes' ? pair[1] : pair[0], cx + gw * 0.8 + 40 * s, cw - gw * 0.8 - 40 * s); blocks.push({ h: Math.max(a.h, b.h), draw(y) { a.draw(y); b.draw(y); g.fillStyle = rgba(T.c.accent, 0.5); g.fillRect(cx + gw * 0.8 + 18 * s, y, 1.5 * s, Math.max(a.h, b.h)); } }); }
      for (const r of rest) blocks.push({ h: 0, draw() {} }, pillBlock(r, cx, cw));
      if (rowsUse.length > 4) for (const r of rowsUse.slice(4)) lh.push(r.label);
      if (C.location) { blocks.push(sep()); font(g, 600, T.info * s * 1.05, SANS); const ls = wrap(g, C.location, cw - T.info * s * 1.6); blocks.push({ h: ls.length * T.info * s * 1.3 + 8 * s, draw(y) { icon(g, 'pin', cx, y + 2 * s, T.info * s * 1.2, T.c.accent, 2); font(g, 600, T.info * s * 1.05, SANS); g.fillStyle = T.c.text; ls.forEach((l, i) => g.fillText(l, cx + T.info * s * 1.6, y + T.info * s * (1.05 + i * 1.3))); } }); }
      if (wide && hasBanner) { const bh = bannerHeight(T, key, s, false); blocks.push({ h: bh + 20 * s, banner: true, draw(y) { drawBanner(g, T, key, cx, y + 20 * s, cw, bh, s, C, u); } }); }
    } else {
      const rb = infoRowsBlock(g, T, rowsUse, cx, cw, s, key);
      if (key === 'imperial' && rb.length) blocks.push({ h: 20 * s, draw() {} });
      rb.forEach((b, i) => { blocks.push(b); if (key === 'imperial' && i < rb.length - 1) blocks.push({ h: 2 * s, draw(y) { const lg = g.createLinearGradient(cx, 0, cx + cw, 0); lg.addColorStop(0, rgba(T.c.accent, 0.35)); lg.addColorStop(1, rgba(T.c.accent, 0)); g.fillStyle = lg; g.fillRect(cx + 20 * s, y, cw - 20 * s, 1.5 * s); } }); });
      if (key === 'royal' && C.location) { font(g, 700, T.info * s * 0.92, SANS); const ls = wrap(g, C.location, cw); blocks.push({ h: T.head * s * 1.25 + ls.length * T.info * s * 1.22 + 14 * s, draw(y) { font(g, 800, T.head * s, SANS); g.fillStyle = T.c.accent; g.fillText('LOCATION:', cx, y + T.head * s); font(g, 700, T.info * s * 0.92, SANS); g.fillStyle = T.c.text; ls.forEach((l, i) => g.fillText(l, cx, y + T.head * s * 1.25 + (i + 1) * T.info * s * 1.22 - T.info * s * 0.2)); } }); }
      if (key === 'imperial' && C.location && !wide) { font(g, 500, T.info * s, SANS); }
      const note = [C.admission].filter(Boolean);
      if (C.admission) {
        if (key === 'royal') { font(g, 800, T.info * s * 0.95, SANS); const ls = wrap(g, '• ' + C.admission.toUpperCase(), cw - 40 * s); const bh = T.head * s * 1.3 + ls.length * T.info * s * 1.22 + 34 * s; blocks.push({ h: bh + 12 * s, draw(y) { g.fillStyle = T.c.accent; g.fillRect(cx, y + 8 * s, Math.min(cw, cw), bh); g.fillStyle = T.c.ink; font(g, 800, T.head * s * 0.9, SANS); g.fillText('Special Note:', cx + 20 * s, y + 8 * s + 14 * s + T.head * s * 0.9); font(g, 800, T.info * s * 0.95, SANS); ls.forEach((l, i) => g.fillText(l, cx + 20 * s, y + 8 * s + 14 * s + T.head * s * 1.3 + (i + 1) * T.info * s * 1.22 - T.info * s * 0.2)); } }); }
        else { font(g, 800, T.head * s, SANS); const lab = C.admission.toUpperCase(); const lw = Math.min(cw, g.measureText(lab).width + T.head * s * 1.4); blocks.push({ h: T.head * s * 1.9 + 18 * s, draw(y) { const gy = y + 14 * s; rr(g, cx, gy, lw, T.head * s * 1.9, T.head * s * 0.95); g.strokeStyle = T.c.accent; g.lineWidth = 2 * s; g.stroke(); g.fillStyle = rgba(T.c.accent, 0.12); g.fill(); font(g, 800, T.head * s, SANS); g.fillStyle = T.c.light; g.fillText(lab, cx + T.head * s * 0.7, gy + T.head * s * 1.3); } }); }
      }
      void note;
    }
    const total = blocks.reduce((a, b) => a + b.h, 0);
    const titleOk = !titleBox || !titleBox.tf || !titleBox.tf.cut;
    const fits = total <= col.h && titleOk;
    return { fits, hidden: lh, draw: () => paint(s, blocks, total) };

    function paint(sz, bl, tot) {
      // picture first, so the divider and text sit on top of it
      const clip = (() => {
        if (key === 'imperial') { const sl = Math.min(photo.w * 0.22, 150 * u); return () => { g.beginPath(); if (left) { g.moveTo(photo.x, photo.y); g.lineTo(photo.x + photo.w + sl * 0.5, photo.y); g.lineTo(photo.x + photo.w - sl * 0.5, photo.y + photo.h); g.lineTo(photo.x, photo.y + photo.h); } else { g.moveTo(photo.x - sl * 0.5, photo.y); g.lineTo(photo.x + photo.w, photo.y); g.lineTo(photo.x + photo.w, photo.y + photo.h); g.lineTo(photo.x + sl * 0.5, photo.y + photo.h); } g.closePath(); }; }
        if (key === 'signature') { const b = photo.w * 0.12; return () => { g.beginPath(); if (left) { g.moveTo(photo.x, photo.y); g.lineTo(photo.x + photo.w, photo.y); g.bezierCurveTo(photo.x + photo.w - b * 1.6, photo.y + photo.h * 0.35, photo.x + photo.w + b * 0.4, photo.y + photo.h * 0.7, photo.x + photo.w - b * 0.2, photo.y + photo.h); g.lineTo(photo.x, photo.y + photo.h); } else { g.moveTo(photo.x + photo.w, photo.y); g.lineTo(photo.x, photo.y); g.bezierCurveTo(photo.x + b * 1.6, photo.y + photo.h * 0.35, photo.x - b * 0.4, photo.y + photo.h * 0.7, photo.x + b * 0.2, photo.y + photo.h); g.lineTo(photo.x + photo.w, photo.y + photo.h); } g.closePath(); }; }
        if (pic.cutout) return () => { g.beginPath(); g.rect(photo.x - (left ? 0 : 0), photo.y - 40 * u, photo.w + 30 * u, photo.h + 40 * u); };
        return () => { rr(g, photo.x + (wide ? 0 : M * 0.5), photo.y, photo.w - (wide ? 0 : M * 0.5), photo.h, 14 * u); };
      })();
      const box = key === 'royal' && !pic.cutout && !wide ? { x: photo.x + M * 0.5, y: photo.y, w: photo.w - M * 0.5, h: photo.h } : photo;
      drawPerson(g, pic, box, clip, key === 'royal' && pic.cutout ? null : photoBackdrop(g, T0, key, u));
      // dividers
      if (key === 'imperial') { const sl = Math.min(photo.w * 0.22, 150 * u); const x0 = left ? photo.x + photo.w + sl * 0.5 : photo.x - sl * 0.5; const x1 = left ? photo.x + photo.w - sl * 0.5 : photo.x + sl * 0.5; const lg = g.createLinearGradient(x0, photo.y, x1, photo.y + photo.h); lg.addColorStop(0, '#FFE7A8'); lg.addColorStop(0.5, '#C9963F'); lg.addColorStop(1, '#F4D99B'); g.save(); g.shadowColor = rgba('#F4D99B', 0.6); g.shadowBlur = 18 * u; g.strokeStyle = lg; g.lineWidth = 5 * u; g.beginPath(); g.moveTo(x0, photo.y); g.lineTo(x1, photo.y + photo.h); g.stroke(); g.restore(); }
      if (key === 'signature') { const b = photo.w * 0.12; g.save(); g.shadowColor = rgba('#F1CF89', 0.7); g.shadowBlur = 24 * u; const lg = g.createLinearGradient(0, photo.y, 0, photo.y + photo.h); lg.addColorStop(0, '#FFE6A6'); lg.addColorStop(0.5, '#D5A34F'); lg.addColorStop(1, '#F1CF89'); g.strokeStyle = lg; g.lineWidth = 6 * u; g.beginPath(); if (left) { g.moveTo(photo.x + photo.w, photo.y); g.bezierCurveTo(photo.x + photo.w - b * 1.6, photo.y + photo.h * 0.35, photo.x + photo.w + b * 0.4, photo.y + photo.h * 0.7, photo.x + photo.w - b * 0.2, photo.y + photo.h); } else { g.moveTo(photo.x, photo.y); g.bezierCurveTo(photo.x + b * 1.6, photo.y + photo.h * 0.35, photo.x - b * 0.4, photo.y + photo.h * 0.7, photo.x + b * 0.2, photo.y + photo.h); } g.stroke(); g.restore(); }
      // title (tall formats)
      if (titleBox && titleBox.tf) {
        const t = titleBox.tf; const fam = key === 'signature' ? SERIF : SANS; font(g, key === 'signature' ? 700 : 800, t.px, fam); g.fillStyle = key === 'royal' ? T0.c.accent : T0.c.text; g.textAlign = 'center';
        t.lines.forEach((l, i) => g.fillText(l, W / 2, titleBox.y + t.px * (0.88 + i * 1.08)));
        if (C.tagline && key !== 'royal') { font(g, 600, T0.head * sz * 0.85, SANS); g.letterSpacing = (T0.head * sz * 0.3) + 'px'; g.fillStyle = T0.c.text2; g.fillText(C.tagline.toUpperCase(), W / 2, titleBox.y + t.lines.length * t.px * 1.12 + T0.head * sz * 1.2); g.letterSpacing = '0px'; }
        g.textAlign = 'left';
        if (key !== 'royal') { const yy = titleBox.y + titleBox.h - 8 * sz; const lg = g.createLinearGradient(M, 0, W - M, 0); lg.addColorStop(0, rgba(T0.c.accent, 0)); lg.addColorStop(0.5, rgba(T0.c.accent, 0.8)); lg.addColorStop(1, rgba(T0.c.accent, 0)); g.fillStyle = lg; g.fillRect(M, yy, W - 2 * M, 2 * sz); }
      }
      // details: spare height is shared between the blocks so the column never ends in a large empty gap
      const spare = Math.max(0, col.h - tot); const gaps = Math.max(1, bl.length - 1); const add = Math.min(spare / gaps, 48 * sz); const lead = Math.max(0, (spare - add * gaps) / 2);
      let y = col.y + lead;
      for (const b of bl) { b.draw(y); y += b.h + add; }
      // banner
      if (hasBanner && !(key === 'signature' && wide)) {
        const bx = key === 'signature' ? M : key === 'royal' ? 0 : 0; const bw = key === 'signature' ? W - 2 * M : key === 'royal' ? W : W - M * 0.6;
        drawBanner(g, T0, key, left || key !== 'imperial' ? bx : M * 0.6, bannerY, bw, banH, sz, C, u);
      }
    }
  }
}
