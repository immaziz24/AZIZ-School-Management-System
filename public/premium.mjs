// AZIZ premium graphics engine (V3). Layered Canvas 2D renderer for the rebuilt templates.
// Layers, in order: base background, texture, ambient light, geometric decoration, metallic accents,
// photograph shadow, photograph, branding, name, academic details, icons, contact, admission call to action.
// Every word comes from the teacher's saved profile; empty fields are left out and the layout re-balances.
// Fonts are bundled (SIL Open Font License, see public/fonts/OFL-*.txt) so the preview and the download match.
import { icon, subjectOf } from './poster.mjs?v=po-3';

// ---------- fonts ----------
const FONT_FILES = [
  ['AZ Cardo', 'cardo-700.woff', '700', 'normal'], ['AZ Cardo', 'cardo-400.woff', '400', 'normal'], ['AZ Cardo', 'cardo-400i.woff', '400', 'italic'],
  ['AZ Montserrat', 'montserrat-var.woff', '100 900', 'normal'], ['AZ DM Sans', 'dmsans-var.woff', '100 1000', 'normal'],
];
const INDIC = "'Noto Sans Bengali','Noto Sans Devanagari'";
export const PF = {
  serif: "'AZ Cardo','Playfair Display',Georgia," + INDIC + ',serif',
  sans: "'AZ Montserrat','Montserrat'," + INDIC + ',Arial,sans-serif',
  body: "'AZ DM Sans','DM Sans','Inter'," + INDIC + ',Arial,sans-serif',
};
let fontsP = null;
export function ensurePremiumFonts() {
  if (typeof FontFace !== 'function' || typeof document === 'undefined') return Promise.resolve(false);
  if (!fontsP) {
    fontsP = Promise.all(FONT_FILES.map(([fam, file, weight, style]) => {
      const f = new FontFace(fam, 'url(' + new URL('./fonts/' + file, import.meta.url).href + ')', { weight, style, display: 'block' });
      return f.load().then((x) => { document.fonts.add(x); return true; }).catch(() => false);
    })).then((r) => r.every(Boolean));
  }
  return fontsP;
}

// ---------- small helpers ----------
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (c, a) => { const v = Array.isArray(c) ? c : hexRgb(c); return 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + a + ')'; };
const mk = (w, h) => { const W = Math.max(1, Math.round(w)); const H = Math.max(1, Math.round(h)); if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; } return new OffscreenCanvas(W, H); };
const font = (g, wt, px, fam, italic) => { g.font = (italic ? 'italic ' : '') + wt + ' ' + Math.max(1, Math.round(px)) + 'px ' + fam; };
const track = (g, em) => { if ('letterSpacing' in g) g.letterSpacing = em ? Math.round(em * 100) / 100 + 'px' : '0px'; };
// text width including letter spacing (some browsers ignore letterSpacing in measureText)
const tw = (g, t, sp = 0) => g.measureText(t).width + (('letterSpacing' in g) ? 0 : 0) + (sp && !('letterSpacing' in g) ? sp * t.length : 0);
const INDIC_RE = /[\u0900-\u097F\u0980-\u09FF]/; // letter spacing breaks Bengali and Hindi conjuncts, so it is never applied to them
function spaced(g, t, x, y, sp, align = 'left') {
  if (INDIC_RE.test(t)) sp = 0; // letter-spaced text with a fallback for browsers without letterSpacing
  if ('letterSpacing' in g) { track(g, sp); g.textAlign = align; g.fillText(t, align === 'center' ? x + sp / 2 : x, y); track(g, 0); g.textAlign = 'left'; return; }
  const w = [...t].reduce((s, ch) => s + g.measureText(ch).width + sp, -sp); let cx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  for (const ch of t) { g.fillText(ch, cx, y); cx += g.measureText(ch).width + sp; }
}
const spacedW = (g, t, sp) => { if (INDIC_RE.test(t)) sp = 0; if ('letterSpacing' in g) { track(g, sp); const w = g.measureText(t).width; track(g, 0); return w; } return [...t].reduce((s, ch) => s + g.measureText(ch).width + sp, -sp); };
const titleCase = (s) => (s && s === s.toLowerCase() ? s.replace(/(^|[\s,(/-])(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase()) : s);
function rr(g, x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function rnd(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

// word wrap; balance() spreads two lines evenly
function wrapWords(g, text, maxW) {
  const words = clean(text).split(' '); const lines = []; let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (!cur || g.measureText(t).width <= maxW) cur = t; else { lines.push(cur); cur = w; } }
  if (cur) lines.push(cur); return lines;
}
function balance(g, text, maxW, lines) {
  const one = wrapWords(g, text, maxW); const n = lines || one.length; if (n < 2) return one;
  const words = clean(text).split(' '); let best = one; let bestScore = Infinity;
  if (n === 2) for (let i = 1; i < words.length; i += 1) { const a = words.slice(0, i).join(' '); const b = words.slice(i).join(' '); const wa = g.measureText(a).width; const wb = g.measureText(b).width; if (wa > maxW || wb > maxW) continue; const sc = Math.abs(wa - wb); if (sc < bestScore) { bestScore = sc; best = [a, b]; } }
  return best;
}
// a list of items wrapped so a separator never ends or starts a line
function wrapItems(g, items, maxW, sep = '  ·  ') {
  const lines = []; let cur = [];
  for (const it of items) { const t = [...cur, it].join(sep); if (!cur.length || g.measureText(t).width <= maxW) cur.push(it); else { lines.push(cur); cur = [it]; } }
  if (cur.length) lines.push(cur);
  // even out: move items from a crowded line to a short last line when that fits
  for (let k = 0; k < 3 && lines.length > 1; k += 1) {
    const last = lines[lines.length - 1]; const prev = lines[lines.length - 2]; if (prev.length < 2) break;
    const moved = [prev[prev.length - 1], ...last]; const pw = g.measureText(prev.slice(0, -1).join(sep)).width; const lw = g.measureText(moved.join(sep)).width;
    if (lw <= maxW && lw <= pw * 1.02 && g.measureText(last.join(sep)).width < pw * 0.6) { prev.pop(); lines[lines.length - 1] = moved; } else break;
  }
  return lines;
}
function drawItems(g, line, x, y, sep, color, sepColor, align = 'left', maxW = 0) {
  const parts = []; line.forEach((it, i) => { if (i) parts.push([sep, sepColor]); parts.push([it, color]); });
  const total = parts.reduce((s, p) => s + g.measureText(p[0]).width, 0); let cx = align === 'center' ? x - total / 2 : align === 'right' ? x + maxW - total : x;
  for (const [t, c] of parts) { g.fillStyle = c; g.fillText(t, cx, y); cx += g.measureText(t).width; }
}

// ---------- metal and light ----------
export const GOLD = ['#6E4E1E', '#B8873C', '#F2D592', '#FFF3D0', '#DDAE5C', '#9C7130', '#5E4219'];
export const GOLD_TEXT = ['#C99A45', '#E6C07A', '#FBE6B2', '#FFF5D8', '#F1D08D', '#DDB062', '#C49443'];
export const PLATINUM = ['#5D636C', '#AEB4BD', '#EEF1F5', '#FFFFFF', '#C9CED6', '#8A9099', '#4C5159'];
function metal(g, x0, y0, x1, y1, m = GOLD) { const l = g.createLinearGradient(x0, y0, x1, y1); const st = [0, 0.18, 0.38, 0.5, 0.64, 0.84, 1]; st.forEach((s, i) => l.addColorStop(s, m[i])); return l; }
function glow(g, x, y, r, c, a, sx = 1, sy = 1) { g.save(); g.translate(x, y); g.scale(sx, sy); const rg = g.createRadialGradient(0, 0, 0, 0, 0, r); rg.addColorStop(0, rgba(c, a)); rg.addColorStop(0.45, rgba(c, a * 0.42)); rg.addColorStop(1, rgba(c, 0)); g.fillStyle = rg; g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); }
function grain(g, W, H, u, a, seed = 7, light = true) {
  const r = rnd(seed); g.save(); const n = Math.round(2600 * (W * H) / (1080 * 1440));
  for (let i = 0; i < n; i += 1) { g.globalAlpha = a * (0.4 + r() * 0.6); g.fillStyle = (r() > 0.5) === light ? '#fff' : '#000'; g.fillRect(r() * W, r() * H, 1.3 * u, 1.3 * u); }
  g.restore();
}
function brushed(g, W, H, u, a, angle = -0.42) { // very fine brushed-metal lines
  g.save(); g.globalAlpha = a; g.strokeStyle = '#FFE9C2'; g.lineWidth = Math.max(0.6, 0.8 * u); g.translate(W / 2, H / 2); g.rotate(angle); const R = Math.hypot(W, H); const r = rnd(11);
  for (let y = -R; y < R; y += 7 * u) { g.globalAlpha = a * (0.35 + r() * 0.65); g.beginPath(); g.moveTo(-R, y); g.lineTo(R, y); g.stroke(); }
  g.restore();
}
function vignette(g, W, H, a) { const rg = g.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.62); rg.addColorStop(0, 'rgba(0,0,0,0)'); rg.addColorStop(1, 'rgba(0,0,0,' + a + ')'); g.fillStyle = rg; g.fillRect(0, 0, W, H); }
function beam(g, x, y, ang, len, w0, w1, c, a) { // soft light beam
  g.save(); g.translate(x, y); g.rotate(ang); const lg = g.createLinearGradient(0, 0, len, 0); lg.addColorStop(0, rgba(c, a)); lg.addColorStop(1, rgba(c, 0)); g.fillStyle = lg;
  g.filter = 'blur(' + Math.round(w0 * 0.6) + 'px)'; g.beginPath(); g.moveTo(0, -w0 / 2); g.lineTo(len, -w1 / 2); g.lineTo(len, w1 / 2); g.lineTo(0, w0 / 2); g.closePath(); g.fill(); g.restore();
}
// a tapered metallic ribbon along a cubic curve; profile gives the width at t = 0, 0.5 and 1
function ribbon(g, p, wid, m, u, shine = 0.4) {
  const N = 90; const P = (t) => { const s = 1 - t; return [s * s * s * p[0][0] + 3 * s * s * t * p[1][0] + 3 * s * t * t * p[2][0] + t * t * t * p[3][0], s * s * s * p[0][1] + 3 * s * s * t * p[1][1] + 3 * s * t * t * p[2][1] + t * t * t * p[3][1]]; };
  const L = []; const R = [];
  for (let i = 0; i <= N; i += 1) {
    const t = i / N; const a = P(Math.max(0, t - 0.005)); const b = P(Math.min(1, t + 0.005)); const c = P(t); let nx = -(b[1] - a[1]); let ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const w = (t < 0.5 ? wid[0] + (wid[1] - wid[0]) * Math.sin((t / 0.5) * Math.PI / 2) : wid[2] + (wid[1] - wid[2]) * Math.sin(((1 - t) / 0.5) * Math.PI / 2)) / 2;
    L.push([c[0] + nx * w, c[1] + ny * w]); R.push([c[0] - nx * w, c[1] - ny * w]);
  }
  const path = () => { g.beginPath(); g.moveTo(L[0][0], L[0][1]); for (const q of L) g.lineTo(q[0], q[1]); for (let i = R.length - 1; i >= 0; i -= 1) g.lineTo(R[i][0], R[i][1]); g.closePath(); };
  g.save(); g.shadowColor = 'rgba(255,196,110,' + (0.35 * shine) + ')'; g.shadowBlur = 26 * u; path(); g.fillStyle = metal(g, p[0][0], p[0][1], p[3][0], p[3][1], m); g.fill(); g.restore();
  // a bright highlight along one edge gives the metal its depth
  g.save(); g.globalAlpha = 0.55 * shine; g.strokeStyle = '#FFF6DC'; g.lineWidth = Math.max(0.7, 1.1 * u); g.beginPath(); L.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.stroke(); g.restore();
}
function hairline(g, x0, y0, x1, y1, c, a, lw) { const lg = g.createLinearGradient(x0, y0, x1, y1); lg.addColorStop(0, rgba(c, 0)); lg.addColorStop(0.5, rgba(c, a)); lg.addColorStop(1, rgba(c, 0)); g.strokeStyle = lg; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
function diamond(g, x, y, r, fill) { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y); g.lineTo(x, y + r); g.lineTo(x - r, y); g.closePath(); g.fillStyle = fill; g.fill(); }

// ---------- content ----------
const cap = (s) => clean(s).replace(/^\w/, (c) => c.toUpperCase());
export function premiumContent(m) {
  const mode = clean(m.mode); const services = (m.services || []).map(clean).filter(Boolean);
  const teach = [...new Set([...(mode ? [cap(mode)] : []), ...services.map(cap)])];
  const town = titleCase(clean(m.loc2 ? m.loc2.split(',')[0].replace(/\s*–.*$/, '') : '') || clean(m.loc1 ? m.loc1.split(',').slice(-1)[0] : ''));
  return {
    name: clean(m.name), centre: clean(m.centre), designation: clean(m.designation), tagline: clean(m.tagline), quals: (m.quals || []).map(clean).filter(Boolean), exp: clean(m.exp),
    subjects: (m.subjects || []).map(clean).filter(Boolean), classes: clean(m.classes), boards: (m.boards || []).map(clean).filter(Boolean), medium: (m.medium || []).map(clean).filter(Boolean),
    teach, timings: clean(m.timings), phone: clean(m.phone), whatsapp: clean(m.whatsapp), email: clean(m.email), website: clean(m.website),
    address: titleCase([m.loc1, m.loc2].map(clean).filter(Boolean).join(', ')), town, admission: clean(m.admission), qrText: m.qrText || '',
  };
}
// the rows of academic details, most important first; later rows are dropped first when space runs out
function infoRows(C) {
  const rows = [];
  if (C.subjects.length) rows.push({ key: 'subjects', label: 'Subjects', icon: 'layers', items: C.subjects });
  if (C.classes) rows.push({ key: 'classes', label: 'Classes', icon: 'users', text: C.classes });
  if (C.teach.length) rows.push({ key: 'teaching', label: 'Teaching', icon: 'laptop', items: C.teach });
  if (C.quals.length) rows.push({ key: 'qual', label: 'Qualification', icon: 'award', items: C.quals });
  if (C.exp) rows.push({ key: 'exp', label: 'Experience', icon: 'clock', text: C.exp });
  if (C.boards.length) rows.push({ key: 'board', label: 'Board', icon: 'book', items: C.boards });
  if (C.medium.length) rows.push({ key: 'medium', label: 'Medium', icon: 'globe', items: C.medium });
  if (C.timings) rows.push({ key: 'timings', label: 'Timings', icon: 'cal', text: C.timings });
  return rows;
}

// ---------- the photograph ----------
// Places a cut-out so the head sits at a chosen point and the body runs off the bottom of the zone.
function placeCut(img, zone, opt) {
  const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height; const s0 = subjectOf(img) || { top: 0.04, bottom: 1, headH: 0.24, headCx: 0.5 };
  const head = s0.headH * ih; const topPx = s0.top * ih;
  // scale from the head height: the head takes headK of the zone height (bigger for close portraits)
  // a photo cut off at the bottom (chest-up) is scaled to fill the zone from the head to the floor; a full-length photo is scaled by its head
  const cutAtFloor = s0.bottom > 0.97; const fillSc = cutAtFloor ? (zone.h * (1 - opt.headTop)) / Math.max(1, (s0.bottom - s0.top) * ih) : 0;
  let sc = Math.max((zone.h * opt.headK) / Math.max(1, head), fillSc);
  const maxHead = zone.w * (opt.maxHeadW || 0.5); if ((s0.headW || 0.3) * iw * sc > maxHead) sc = maxHead / ((s0.headW || 0.3) * iw);
  sc *= Math.min(1.6, Math.max(0.7, Number(opt.zoom) || 1));
  const w = iw * sc; const h = ih * sc; const x = zone.x + zone.w * opt.ax - s0.headCx * w + (Number(opt.dx) || 0) / 100 * zone.w * 0.5;
  let y = zone.y + zone.h * opt.headTop - topPx * sc + (Number(opt.dy) || 0) / 100 * zone.h * 0.5;
  const bottom = y + s0.bottom * h; if (s0.bottom > 0.97 && bottom < zone.y + zone.h) y += zone.y + zone.h - bottom; // never float above the floor
  return { x, y, w, h, headX: zone.x + zone.w * opt.ax, headY: y + (topPx + head * 0.5) * sc, headR: head * sc * 0.6, cutL: s0.left < 0.012, cutR: s0.right > 0.988 };
}
// Draws the teacher with a cast shadow, a warm grade that matches the scene and a fade into the floor. No outline or glow is drawn around the person.
function drawPerson(g, pic, zone, u, L) {
  if (!pic || !pic.img) return null;
  const img = pic.img; const adj = pic.adjust || {};
  const filt = 'brightness(' + (1 + (adj.bright || 0) / 100) + ') contrast(' + (1 + (adj.contrast || 0) / 100) + ') saturate(' + (1 + (adj.sat || 0) / 100) + ')';
  if (!pic.cutout) return drawFramed(g, pic, zone, u, L, filt);
  const p = placeCut(img, zone, { headK: L.headK, headTop: L.headTop, ax: L.ax, maxHeadW: L.maxHeadW, zoom: pic.zoom, dx: pic.dx, dy: pic.dy });
  const S = mk(zone.w, zone.h); const s = S.getContext('2d'); s.translate(-zone.x, -zone.y);
  if (typeof s.filter === 'string') s.filter = filt; s.drawImage(img, p.x, p.y, p.w, p.h); s.filter = 'none';
  // feather: soften the cut-out edge by multiplying its alpha with a blurred copy of itself
  const fe = Math.max(0, Math.min(12, Number(pic.feather) || 0)); if (fe > 0 && typeof s.filter === 'string') { const F = mk(zone.w, zone.h); const f = F.getContext('2d'); f.filter = 'blur(' + (fe * u * 0.6).toFixed(2) + 'px)'; f.drawImage(S, 0, 0); s.save(); s.setTransform(1, 0, 0, 1, 0, 0); s.globalCompositeOperation = 'destination-in'; s.drawImage(F, 0, 0); s.restore(); }
  // where the photograph itself was cropped through the body (an arm cut by the frame), fade that side instead of showing a straight edge
  s.globalCompositeOperation = 'destination-out';
  for (const [on, x0, x1] of [[p.cutR, p.x + p.w - p.w * 0.1, p.x + p.w], [p.cutL, p.x + p.w * 0.1, p.x]]) if (on) { const eg = s.createLinearGradient(x0, 0, x1, 0); eg.addColorStop(0, 'rgba(0,0,0,0)'); eg.addColorStop(1, 'rgba(0,0,0,1)'); s.fillStyle = eg; s.fillRect(Math.min(x0, x1), p.y, Math.abs(x1 - x0) + 1, p.h); }
  s.globalCompositeOperation = 'source-over';
  // grade: a warm key light from the text side and shade on the far side and the lower body, kept inside the person (source-atop)
  s.globalCompositeOperation = 'source-atop';
  const kx = L.keyFromRight ? zone.x + zone.w : zone.x; const kg = s.createLinearGradient(kx, 0, L.keyFromRight ? zone.x : zone.x + zone.w, 0);
  kg.addColorStop(0, rgba(L.key, 0.13)); kg.addColorStop(0.55, rgba(L.key, 0.0)); kg.addColorStop(1, 'rgba(0,0,0,0.22)'); s.fillStyle = kg; s.fillRect(zone.x, zone.y, zone.w, zone.h);
  const lo = s.createLinearGradient(0, zone.y + zone.h * 0.55, 0, zone.y + zone.h); lo.addColorStop(0, 'rgba(0,0,0,0)'); lo.addColorStop(1, 'rgba(8,5,2,' + (L.lowShade == null ? 0.5 : L.lowShade) + ')'); s.fillStyle = lo; s.fillRect(zone.x, zone.y, zone.w, zone.h);
  // fade into the floor
  s.globalCompositeOperation = 'destination-out'; const fh = zone.h * (L.fade || 0.12); const fd = s.createLinearGradient(0, zone.y + zone.h - fh, 0, zone.y + zone.h); fd.addColorStop(0, 'rgba(0,0,0,0)'); fd.addColorStop(1, 'rgba(0,0,0,1)'); s.fillStyle = fd; s.fillRect(zone.x, zone.y + zone.h - fh, zone.w, fh);
  // back light (behind the head, never an outline), cast shadow, then the person
  if (L.L && !L.noBackdrop) backdrop(g, L.L, p, zone, u);
  glow(g, p.headX + (L.keyFromRight ? 0.15 : -0.15) * p.headR, p.headY + p.headR * 0.3, p.headR * 3.4, L.back, L.backA);
  const shA = pic.shadow == null ? 0.6 : Math.max(0, Math.min(1, pic.shadow / 100)) * 0.9;
  if (shA > 0) { g.save(); g.shadowColor = 'rgba(0,0,0,' + shA + ')'; g.shadowBlur = 50 * u; g.shadowOffsetX = (L.keyFromRight ? -22 : 22) * u; g.shadowOffsetY = 14 * u; g.drawImage(S, zone.x, zone.y); g.restore(); }
  g.drawImage(S, zone.x, zone.y); return p;
}
// An ordinary photograph (no cut-out): sits in an arched window with a fine metal frame and a soft inner shade.
function drawFramed(g, pic, zone, u, L, filt) {
  const img = pic.img; const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height; const fr = L.frame || zone;
  const z = Math.max(1, Number(pic.zoom) || 1) * Math.max(1, (pic.crop && pic.crop.z) || 1); const sc = Math.max(fr.w / iw, fr.h / ih) * z;
  const cx = pic.crop ? pic.crop.cx : 0.5; const cy = pic.crop && pic.crop.cy != null ? pic.crop.cy : 0.38;
  const dw = iw * sc; const dh = ih * sc; const x = fr.x + fr.w / 2 - cx * dw + (Number(pic.dx) || 0) / 100 * fr.w * 0.5; const y = fr.y + fr.h * 0.42 - cy * dh + (Number(pic.dy) || 0) / 100 * fr.h * 0.5;
  const shape = () => { const r = fr.w / 2; g.beginPath(); g.moveTo(fr.x, fr.y + fr.h); g.lineTo(fr.x, fr.y + r); g.arc(fr.x + r, fr.y + r, r, Math.PI, 0); g.lineTo(fr.x + fr.w, fr.y + fr.h); g.closePath(); };
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 40 * u; g.shadowOffsetY = 16 * u; shape(); g.fillStyle = '#000'; g.fill(); g.restore();
  g.save(); shape(); g.clip(); if (typeof g.filter === 'string') g.filter = filt; g.drawImage(img, x, Math.min(fr.y, y), dw, dh); g.filter = 'none';
  const sh = g.createLinearGradient(0, fr.y + fr.h * 0.6, 0, fr.y + fr.h); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,.45)'); g.fillStyle = sh; g.fillRect(fr.x, fr.y, fr.w, fr.h); g.restore();
  g.save(); shape(); g.strokeStyle = metal(g, fr.x, fr.y, fr.x + fr.w, fr.y + fr.h, L.metal); g.lineWidth = 4 * u; g.stroke(); g.restore();
  g.save(); const inset = 12 * u; const r = fr.w / 2 - inset; g.beginPath(); g.moveTo(fr.x + inset, fr.y + fr.h - inset); g.lineTo(fr.x + inset, fr.y + inset + r); g.arc(fr.x + fr.w / 2, fr.y + inset + r, r, Math.PI, 0); g.lineTo(fr.x + fr.w - inset, fr.y + fr.h - inset); g.strokeStyle = rgba(L.accent, 0.45); g.lineWidth = 1.2 * u; g.stroke(); g.restore();
  return { headX: fr.x + fr.w / 2, headY: fr.y + fr.h * 0.3, headR: fr.w * 0.2 };
}
function monogram(g, name, x, y, R, u, L) {
  const ini = clean(name).split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'A';
  glow(g, x, y, R * 2.2, L.back, 0.35); g.save(); g.lineWidth = 3 * u; g.strokeStyle = metal(g, x - R, y - R, x + R, y + R, L.metal); g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.stroke();
  font(g, 700, R * 0.9, PF.serif); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = metal(g, x - R, y - R, x + R, y + R, L.metal); g.fillText(ini, x, y + R * 0.04); g.restore(); g.textBaseline = 'alphabetic';
}

// ---------- shared pieces ----------
function iconTile(g, name, x, y, s, u, L, tint = 'rgba(255,236,196,') { // icon in a rounded metal-edged tile
  g.save(); rr(g, x, y, s, s, s * 0.26); const fill = g.createLinearGradient(x, y, x, y + s); fill.addColorStop(0, tint + '.10)'); fill.addColorStop(1, tint + '.02)'); g.fillStyle = fill; g.fill();
  g.lineWidth = Math.max(1, 1.6 * u); g.strokeStyle = metal(g, x, y, x + s, y + s, L.metal); g.stroke(); g.restore();
  icon(g, name, x + s * 0.24, y + s * 0.24, s * 0.52, L.accent, 1.8);
}
function cropMarks(g, sz, u) {
  if (!sz.slug) return; const off = sz.slug + sz.bleed; const len = sz.slug * 0.75; g.save(); g.strokeStyle = '#000'; g.lineWidth = Math.max(1, 1.2 * u);
  const xs = [off, off + sz.tw]; const ys = [off, off + sz.th];
  for (const x of xs) for (const y of ys) { const dx = x === off ? -1 : 1; const dy = y === off ? -1 : 1; g.beginPath(); g.moveTo(x, y + dy * (sz.bleed + 2)); g.lineTo(x, y + dy * (sz.bleed + len)); g.moveTo(x + dx * (sz.bleed + 2), y); g.lineTo(x + dx * (sz.bleed + len), y); g.stroke(); }
  g.restore();
}

// ---------- template looks ----------
// A look holds everything that makes a template distinct: palette, metal, background, decoration, photo backdrop,
// composition, type, detail-row style and contact-bar style.
const ROSE = ['#6B3F2E', '#B07A62', '#F6D5C3', '#FFF0E6', '#E3AE94', '#9C6A55', '#5E382A'];
const CHAMP = ['#6A5A3A', '#B39A62', '#EBDDB4', '#FFF8E4', '#D8BC83', '#A08550', '#5C4D30'];
const YELLOW = ['#9A6A00', '#E0A21A', '#FFE08A', '#FFF4C8', '#FBCB43', '#C98E0E', '#8A5E00'];
const WHITE_M = ['#8D9097', '#D6D8DC', '#FFFFFF', '#FFFFFF', '#E8E9EC', '#B4B7BD', '#7C7F86'];
const INK_M = ['#000000', '#2A251F', '#4A4238', '#5A5146', '#3A332B', '#221E19', '#000000'];
const DARK_GOLD = ['#6E5025', '#8C6A3B', '#A7834C', '#B8935A', '#9A7440', '#7F5F32', '#5E4420'];
const TEAL_M = ['#064E48', '#0F766E', '#14B8A6', '#5EEAD4', '#14B8A6', '#0F766E', '#064E48'];
const ORANGE_M = ['#8A4300', '#E07A1F', '#FFD3A1', '#FFF0DE', '#FFA94D', '#C86A12', '#7A3B00'];
const BLUE_M = ['#3D63B8', '#7FA6F5', '#D6E4FF', '#F2F6FF', '#A9C5FF', '#6A8FE0', '#344F94'];
const look = (o) => ({ dark: true, bg: 'luxe', deco: 'ribbons', backdrop: '', side: 'left', comp: 'split', nameFont: 'serif', nameUpper: false, rows: 'tiles', bar: 'slant', rule: true, metalText: GOLD_TEXT, eyebrow: 'Your educator', backA: 0.5, ...o });
export const LOOKS = {
  // Collection A: promotional posters
  imperial: look({ base: ['#16110B', '#0B0806', '#050403'], accent: '#D9AE62', light: '#F3D79A', text: '#FBF1DC', text2: '#D9CDB8', ink: '#1A1206', metal: GOLD, key: [255, 206, 140], back: [178, 122, 54], backA: 0.55 }),
  signature: look({ base: ['#1E1B17', '#100F0D', '#070706'], accent: '#D5A34F', light: '#F1CF89', text: '#F8EEDB', text2: '#D8D0C2', ink: '#1A140C', metal: GOLD, key: [255, 222, 170], back: [150, 110, 60], backA: 0.4, bg: 'spot', deco: 'arcs', backdrop: 'arch', side: 'right', rows: 'labels', bar: 'pill', rule: false, eyebrow: 'Meet your educator' }),
  royal: look({ base: ['#0D3F86', '#072B5E', '#031A3D'], accent: '#FBCB43', light: '#FFE08A', text: '#FFFFFF', text2: '#E3ECF8', ink: '#04204A', metal: YELLOW, metalText: YELLOW, key: [255, 230, 160], back: [70, 130, 230], band: '#1556B5', bg: 'bold', deco: 'stripes', backdrop: 'disc', disc: [251, 203, 67], discA: 0.95, nameFont: 'sans', nameUpper: true, nameAccentLast: true, rows: 'chips', bar: 'full', rule: false, eyebrow: 'Your teacher' }),
  emerald_p: look({ base: ['#0F3B30', '#08261F', '#031410'], accent: '#D8BC83', light: '#F0DDB0', text: '#F2F5EE', text2: '#CFDCD5', ink: '#0B1F19', metal: CHAMP, metalText: CHAMP, key: [230, 240, 200], back: [60, 150, 110], backA: 0.45, bg: 'velvet', sheen: [120, 220, 170], deco: 'waves', backdrop: 'ring', side: 'right', rows: 'labels', eyebrow: 'Your teacher' }),
  burgundy_p: look({ base: ['#521A2E', '#2E0F1D', '#14050B'], accent: '#E6B89C', light: '#F6D5C3', text: '#FFF5ED', text2: '#EBD3CB', ink: '#2A0E1B', metal: ROSE, metalText: ROSE, key: [255, 200, 180], back: [170, 70, 90], bg: 'velvet', sheen: [255, 170, 170], deco: 'rings', backdrop: 'slab', rows: 'tiles', bar: 'pill', rule: false, eyebrow: 'Your mentor' }),
  ivory_p: look({ dark: false, base: ['#FFFCF5', '#F6EFE0', '#EADFC8'], accent: '#9A7440', light: '#8C6A3B', text: '#1E1B17', text2: '#5A5146', ink: '#FBF6EA', metal: INK_M, metalText: DARK_GOLD, key: [255, 240, 210], back: [214, 190, 150], bg: 'paper', deco: 'frame', backdrop: 'block', block: '#E6D9C0', side: 'right', rows: 'labels', bar: 'flat', rule: false }),
  midnight_p: look({ base: ['#12244A', '#0A1630', '#040A18'], accent: '#C8CDD6', light: '#F1F3F6', text: '#F4F6FA', text2: '#C9D2E0', ink: '#0A1426', metal: PLATINUM, metalText: PLATINUM, key: [200, 215, 255], back: [80, 120, 220], bg: 'geo', deco: 'lines', nameFont: 'sans', nameUpper: true, rows: 'tiles', bar: 'slant' }),
  obsidian_exec: look({ base: ['#1D1E22', '#0F1013', '#060607'], accent: '#E8E8E8', light: '#FFFFFF', text: '#FFFFFF', text2: '#B9BDC4', ink: '#0F1012', metal: WHITE_M, metalText: WHITE_M, key: [235, 240, 250], back: [120, 125, 140], backA: 0.4, bg: 'spot', spot: [190, 196, 210], deco: 'geo', backdrop: 'slab', side: 'right', nameFont: 'sans', nameUpper: true, rows: 'chips', bar: 'full', rule: false }),
  // Collection C: modern profile cards
  glass: look({ base: ['#1A2547', '#0E1530', '#070B1A'], accent: '#9CC0FF', light: '#D6E4FF', text: '#F3F6FF', text2: '#BFCBE6', ink: '#0B1022', metal: BLUE_M, metalText: BLUE_M, key: [170, 200, 255], back: [100, 140, 255], backA: 0.45, bg: 'glass', blobs: [[90, 120, 255], [170, 90, 255], [40, 200, 220]], deco: 'none', backdrop: 'panel', comp: 'stack', nameFont: 'sans', rows: 'labels', bar: 'pill', eyebrow: 'Teacher profile' }),
  editorial: look({ dark: false, base: ['#F7F3EC', '#EFE8DC', '#E2D8C6'], accent: '#8C6A3B', light: '#6E5025', text: '#151515', text2: '#4A4540', ink: '#F6F2EB', metal: INK_M, metalText: DARK_GOLD, key: [255, 240, 220], back: [200, 180, 150], backA: 0.45, bg: 'paper', deco: 'mag', side: 'left', rows: 'labels', bar: 'pill', rule: true, eyebrow: 'Profile' }),
  minimal: look({ dark: false, base: ['#FFFFFF', '#F7F9F9', '#EDF2F1'], accent: '#0F766E', light: '#0F766E', text: '#111827', text2: '#4B5563', ink: '#FFFFFF', metal: TEAL_M, metalText: TEAL_M, key: [230, 250, 245], back: [160, 225, 215], bg: 'clean', deco: 'none', backdrop: 'disc', disc: [204, 240, 234], discA: 1, comp: 'stack', nameFont: 'sans', rows: 'labels', bar: 'pill', rule: false, eyebrow: 'Teacher profile' }),
  // Collection D: admission and marketing
  admissions: look({ base: ['#8A1020', '#5A0A14', '#2A0408'], accent: '#FFD54A', light: '#FFE68A', text: '#FFFFFF', text2: '#F5DADA', ink: '#3A060C', metal: YELLOW, metalText: YELLOW, key: [255, 220, 180], back: [255, 90, 80], backA: 0.4, band: '#A3162A', bg: 'bold', deco: 'stripes', backdrop: 'disc', disc: [255, 213, 74], discA: 0.92, side: 'right', headline: 'admission', nameFont: 'sans', nameUpper: true, rows: 'chips', bar: 'full', rule: false }),
  home: look({ base: ['#11665B', '#0B463F', '#052622'], accent: '#FFC857', light: '#FFE19A', text: '#FFFFFF', text2: '#D7EDE9', ink: '#06302B', metal: YELLOW, metalText: YELLOW, key: [255, 235, 190], back: [60, 200, 170], backA: 0.45, band: '#137468', bg: 'bold', deco: 'waves', backdrop: 'arch', headline: 'home', nameFont: 'sans', nameUpper: true, rows: 'chips', bar: 'full', rule: false, eyebrow: 'Your home tutor' }),
  batch: look({ base: ['#33206B', '#1C1140', '#0C0722'], accent: '#FFA94D', light: '#FFD3A1', text: '#FFFFFF', text2: '#DCD3F2', ink: '#1C1140', metal: ORANGE_M, metalText: ORANGE_M, key: [255, 220, 190], back: [150, 110, 255], backA: 0.45, bg: 'glass', blobs: [[140, 90, 255], [255, 140, 60], [90, 60, 200]], deco: 'rings', backdrop: 'disc', disc: [255, 169, 77], discA: 0.9, side: 'right', headline: 'batch', nameFont: 'sans', nameUpper: true, rows: 'chips', bar: 'pill', rule: false }),
  // Classic profile cards: a medallion portrait, each with its own finish
  obsidian: look({ base: ['#141210', '#0A0908', '#030303'], accent: '#D5B775', light: '#F0DDA8', text: '#F5F1E8', text2: '#D6CFC2', ink: '#14100A', metal: GOLD, key: [255, 220, 170], back: [160, 120, 60], comp: 'medallion', deco: 'frame', rows: 'labels', bar: 'slant' }),
  midnight: look({ base: ['#12244A', '#0A1630', '#040A18'], accent: '#DFBF7D', light: '#F2DCA8', text: '#F4F6FA', text2: '#C9D2E0', ink: '#0A1426', metal: GOLD, key: [255, 225, 180], back: [80, 120, 220], bg: 'geo', comp: 'medallion', deco: 'arcs', rows: 'tiles', bar: 'pill' }),
  emerald: look({ base: ['#0F3B30', '#08261F', '#031410'], accent: '#D8BC83', light: '#F0DDB0', text: '#F2F5EE', text2: '#CFDCD5', ink: '#0B1F19', metal: CHAMP, metalText: CHAMP, key: [230, 240, 200], back: [60, 150, 110], bg: 'velvet', sheen: [120, 220, 170], comp: 'medallion', deco: 'waves', rows: 'labels', bar: 'flat' }),
  ivory: look({ dark: false, base: ['#FFFCF5', '#F6EFE0', '#EADFC8'], accent: '#80633D', light: '#6E5025', text: '#24211D', text2: '#5A5146', ink: '#FBF6EA', metal: INK_M, metalText: DARK_GOLD, key: [255, 240, 210], back: [214, 190, 150], bg: 'paper', comp: 'medallion', deco: 'frame', rows: 'labels', bar: 'flat' }),
  burgundy: look({ base: ['#521A2E', '#2E0F1D', '#14050B'], accent: '#E2BD86', light: '#F4DCAF', text: '#FFF5ED', text2: '#EBD3CB', ink: '#2A0E1B', metal: GOLD, key: [255, 210, 180], back: [170, 70, 90], bg: 'velvet', sheen: [255, 170, 170], comp: 'medallion', deco: 'rings', rows: 'tiles', bar: 'pill' }),
  platinum: look({ base: ['#23262D', '#13151A', '#08090B'], accent: '#C8CDD6', light: '#F1F3F6', text: '#F4F5F7', text2: '#C2C7D0', ink: '#13151A', metal: PLATINUM, metalText: PLATINUM, key: [220, 230, 250], back: [110, 120, 140], bg: 'spot', spot: [170, 180, 200], comp: 'medallion', deco: 'lines', nameFont: 'sans', rows: 'chips', bar: 'slant' }),
};
const CARD_LOOKS = {
  bc_gold: { ...LOOKS.imperial, front: 'split' },
  bc_navy: look({ base: ['#13306A', '#0A1A3A', '#050D20'], accent: '#E7C26A', light: '#F6DC93', text: '#FFFFFF', text2: '#C9D5EC', ink: '#0A1A3A', metal: GOLD, key: [255, 225, 170], back: [60, 110, 220], front: 'band' }),
  bc_ivory: look({ dark: false, base: ['#FFFDF8', '#F7F1E4', '#EDE3CF'], accent: '#9A7440', light: '#7F5F32', text: '#1E1B17', text2: '#5A5146', ink: '#FBF8F1', metal: DARK_GOLD, metalText: DARK_GOLD, key: [255, 240, 210], back: [214, 190, 150], front: 'centered' }),
  bc_portrait: look({ base: ['#1E1B17', '#0D0C0B', '#050505'], accent: '#D5A34F', light: '#F1CF89', text: '#F8EEDB', text2: '#D3CABA', ink: '#1A140C', metal: GOLD, key: [255, 222, 170], back: [150, 110, 60], front: 'portrait' }),
  bc_emerald: look({ base: ['#0E372D', '#061A15', '#020C09'], accent: '#D8BC83', light: '#F0DDB0', text: '#F2F5EE', text2: '#C9D8D0', ink: '#08231D', metal: CHAMP, metalText: CHAMP, key: [230, 240, 200], back: [60, 150, 110], front: 'arch' }),
  bc_platinum: look({ dark: false, base: ['#FFFFFF', '#F4F5F7', '#E7E9ED'], accent: '#3B4250', light: '#3B4250', text: '#14171C', text2: '#535B68', ink: '#FFFFFF', metal: PLATINUM, metalText: ['#2A2F38', '#3B4250', '#535B68', '#6A7280', '#4A515E', '#3B4250', '#2A2F38'], key: [235, 240, 250], back: [190, 196, 210], front: 'strip' }),
};
export const PREMIUM_POSTERS = new Set(Object.keys(LOOKS));
export const PREMIUM_CARDS = new Set(Object.keys(CARD_LOOKS));
const isPremium = (k) => Object.prototype.hasOwnProperty.call(LOOKS, k);
export const isPremiumPoster = (k) => isPremium(k);
export const isPremiumCard = (k) => PREMIUM_CARDS.has(k);
const mix = (a, b, t) => { const A = hexRgb(a); const B = Array.isArray(b) ? b : hexRgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };

// ---------- backgrounds ----------
function background(g, W, H, u, L, focus) {
  const lg = g.createLinearGradient(0, 0, W * 0.4, H); lg.addColorStop(0, L.base[0]); lg.addColorStop(0.55, L.base[1]); lg.addColorStop(1, L.base[2]); g.fillStyle = lg; g.fillRect(0, 0, W, H);
  const M = Math.max(W, H); const D = Math.hypot(W, H);
  if (L.bg === 'luxe') {
    glow(g, focus.x, focus.y, M * 0.6, L.back.map((v) => Math.round(v * 0.68)), 0.42, 1, 1.1); glow(g, W * 0.92, H * 0.04, M * 0.55, L.key.map((v) => Math.round(v * 0.84)), 0.16); glow(g, W * 0.75, H * 0.62, M * 0.4, L.back.map((v) => Math.round(v * 0.5)), 0.18);
    brushed(g, W, H, u, 0.022); grain(g, W, H, u, 0.045);
    beam(g, W * 0.02, -H * 0.02, 0.95, D * 0.7, 60 * u, 260 * u, L.key, 0.07); beam(g, W * 0.3, -H * 0.04, 1.08, D * 0.6, 30 * u, 160 * u, L.key, 0.05);
    const r = rnd(29); g.save(); if (typeof g.filter === 'string') g.filter = 'blur(' + Math.round(6 * u) + 'px)';
    for (let i = 0; i < 9; i += 1) { const bx = focus.x + (r() - 0.5) * Math.min(W, H) * 0.7; const by = focus.y + (r() - 0.6) * Math.min(W, H) * 0.5; g.globalAlpha = 0.05 + r() * 0.08; g.fillStyle = rgba(L.key, 1); g.beginPath(); g.arc(bx, by, (14 + r() * 34) * u, 0, Math.PI * 2); g.fill(); }
    g.restore(); vignette(g, W, H, 0.6);
  } else if (L.bg === 'spot') { // a single theatre spotlight on the teacher
    glow(g, focus.x, focus.y - H * 0.05, M * 0.55, L.spot || L.back, 0.5, 1.1, 1.3); beam(g, focus.x, -H * 0.1, Math.PI / 2, H * 0.9, 120 * u, 520 * u, L.spot || L.key, 0.06);
    grain(g, W, H, u, 0.05); vignette(g, W, H, 0.75);
  } else if (L.bg === 'velvet') { // deep velvet with diagonal satin sheens
    const rg = g.createRadialGradient(focus.x, focus.y, 0, focus.x, focus.y, M * 0.8); rg.addColorStop(0, rgba(L.base[0], 0.9)); rg.addColorStop(1, rgba(L.base[2], 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H);
    for (const [x, a, w] of [[0.15, 0.06, 220], [0.55, 0.045, 320], [0.95, 0.05, 180]]) beam(g, W * x, -H * 0.05, 1.15, D, w * u, w * 2.2 * u, L.sheen || L.key, a);
    glow(g, focus.x, focus.y, M * 0.45, L.back, 0.3); grain(g, W, H, u, 0.04); vignette(g, W, H, 0.65);
  } else if (L.bg === 'geo') { // a fine engineering grid with diagonal light
    g.save(); g.strokeStyle = rgba(L.accent, 0.05); g.lineWidth = 1 * u; for (let x = 0; x < W; x += 48 * u) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 48 * u) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); } g.restore();
    glow(g, focus.x, focus.y, M * 0.55, L.back, 0.35); glow(g, W, 0, M * 0.5, L.key, 0.08); beam(g, W * 0.1, -H * 0.05, 1.0, D * 0.8, 40 * u, 240 * u, L.key, 0.06);
    grain(g, W, H, u, 0.035); vignette(g, W, H, 0.6);
  } else if (L.bg === 'glass') { // large soft colour fields seen through frosted glass
    g.save(); if (typeof g.filter === 'string') g.filter = 'blur(' + Math.round(90 * u) + 'px)';
    const pos = [[0.15, 0.2, 0.42], [0.9, 0.35, 0.38], [0.5, 0.95, 0.45]]; L.blobs.forEach((c, i) => { g.globalAlpha = 0.55; g.fillStyle = rgba(c, 1); g.beginPath(); g.arc(W * pos[i][0], H * pos[i][1], M * pos[i][2], 0, Math.PI * 2); g.fill(); });
    g.restore(); grain(g, W, H, u, 0.05); vignette(g, W, H, 0.5);
  } else if (L.bg === 'paper') { // warm paper with a soft window light
    glow(g, W * 0.2, H * 0.1, M * 0.8, [255, 255, 255], 0.55); glow(g, focus.x, focus.y, M * 0.45, L.back, 0.22); grain(g, W, H, u, 0.05, 13, false);
    const vg = g.createLinearGradient(0, H * 0.7, 0, H); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(60,40,10,.07)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
  } else if (L.bg === 'clean') {
    glow(g, focus.x, focus.y, M * 0.5, L.back, 0.25); grain(g, W, H, u, 0.025, 17, false);
  } else if (L.bg === 'bold') { // strong diagonal colour bands for announcement posters
    g.save(); g.fillStyle = rgba(L.band, 0.55); g.beginPath(); g.moveTo(W * 0.55, 0); g.lineTo(W, 0); g.lineTo(W, H * 0.55); g.closePath(); g.fill();
    g.fillStyle = rgba(L.band, 0.35); g.beginPath(); g.moveTo(0, H * 0.6); g.lineTo(W * 0.45, H); g.lineTo(0, H); g.closePath(); g.fill(); g.restore();
    glow(g, focus.x, focus.y, M * 0.5, L.back, 0.35); grain(g, W, H, u, 0.04); vignette(g, W, H, 0.5);
  }
}
// ---------- decoration (behind the teacher and the text) ----------
function decoration(g, W, H, u, L, mode, focus, right, m) {
  const D = L.deco; const a = L.dark ? 1 : 0.8;
  if (D === 'ribbons') {
    if (mode === 'wide') {
      ribbon(g, [[-W * 0.02, H * 0.84], [W * 0.3, H * 1.02], [W * 0.66, H * 0.86], [W * 1.02, H * 0.94]], [2 * u, 20 * u, 3 * u], L.metal, u, 0.6);
      ribbon(g, [[-W * 0.02, H * 0.9], [W * 0.36, H * 1.06], [W * 0.7, H * 0.92], [W * 1.02, H * 1.0]], [1 * u, 7 * u, 1 * u], L.metal, u, 0.4);
      g.save(); g.globalAlpha = 0.5; for (let i = 0; i < 3; i += 1) { g.strokeStyle = rgba(L.accent, 0.35 - i * 0.08); g.lineWidth = 1 * u; g.beginPath(); g.arc(W * 1.06, -H * 0.1, H * (0.42 + i * 0.07), Math.PI * 0.5, Math.PI * 0.98); g.stroke(); } g.restore();
      return;
    }
    const fy = mode === 'story' ? 0.9 : 0.86;
    ribbon(g, [[-W * 0.04, H * (fy - 0.1)], [W * 0.3, H * (fy + 0.1)], [W * 0.66, H * (fy - 0.02)], [W * 1.04, H * (fy + 0.05)]], [2 * u, 24 * u, 3 * u], L.metal, u, 0.65);
    ribbon(g, [[-W * 0.04, H * (fy - 0.05)], [W * 0.36, H * (fy + 0.14)], [W * 0.7, H * (fy + 0.04)], [W * 1.04, H * (fy + 0.1)]], [1 * u, 8 * u, 1 * u], L.metal, u, 0.45);
    g.save(); for (let i = 0; i < 4; i += 1) { g.strokeStyle = rgba(L.accent, 0.2 - i * 0.04); g.lineWidth = 1.1 * u; g.beginPath(); g.arc(W * 1.02, -H * 0.01, W * (0.12 + i * 0.045), Math.PI * 0.5, Math.PI * 1.0); g.stroke(); } g.restore();
  } else if (D === 'arcs') { // concentric metal arcs rising from the corner opposite the photograph
    const cx = right ? 0 : W; const cy = H; const R0 = Math.min(W, H);
    g.save(); for (let i = 0; i < 7; i += 1) { g.strokeStyle = rgba(L.accent, (0.32 - i * 0.04) * a); g.lineWidth = (i === 1 ? 2.4 : 1) * u; g.beginPath(); g.arc(cx, cy, R0 * (0.32 + i * 0.075), right ? -Math.PI / 2 : Math.PI, right ? 0 : Math.PI * 1.5); g.stroke(); } g.restore();
  } else if (D === 'waves') { // flowing fine lines through the lower third
    g.save(); for (let i = 0; i < 9; i += 1) { g.strokeStyle = rgba(L.accent, (0.16 + (i % 3 === 0 ? 0.14 : 0)) * a); g.lineWidth = (i % 3 === 0 ? 1.8 : 1) * u; g.beginPath(); for (let x = 0; x <= W; x += 8 * u) { const y = H * (0.74 + i * 0.012) + Math.sin(x / W * Math.PI * 2.2 + i * 0.35) * H * 0.035; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); } g.restore();
  } else if (D === 'rings') { // halo rings around the portrait
    g.save(); for (let i = 0; i < 4; i += 1) { g.strokeStyle = rgba(L.accent, (0.28 - i * 0.05) * a); g.lineWidth = (i ? 1 : 2.2) * u; g.setLineDash(i === 2 ? [3 * u, 9 * u] : []); g.beginPath(); g.arc(focus.x, focus.y, Math.min(W, H) * (0.26 + i * 0.07), 0, Math.PI * 2); g.stroke(); } g.restore();
    const r = rnd(41); for (let i = 0; i < 14; i += 1) { const t = r() * Math.PI * 2; const R = Math.min(W, H) * (0.3 + r() * 0.2); g.fillStyle = rgba(L.light, 0.25 + r() * 0.35); g.beginPath(); g.arc(focus.x + Math.cos(t) * R, focus.y + Math.sin(t) * R, (1.5 + r() * 3) * u, 0, Math.PI * 2); g.fill(); }
  } else if (D === 'frame') { // a fine double frame with diamond corners
    const i0 = m * 0.32; const i1 = i0 + 9 * u; g.save(); g.strokeStyle = metal(g, 0, 0, W, H, L.metal); g.lineWidth = 2 * u; g.strokeRect(i0, i0, W - 2 * i0, H - 2 * i0); g.globalAlpha = 0.5; g.lineWidth = 1 * u; g.strokeRect(i1, i1, W - 2 * i1, H - 2 * i1); g.restore();
    for (const [x, y] of [[i0, i0], [W - i0, i0], [i0, H - i0], [W - i0, H - i0]]) diamond(g, x, y, 9 * u, metal(g, x - 9 * u, y, x + 9 * u, y, L.metal));
  } else if (D === 'stripes') { // bold metallic diagonal stripes in the top corner
    const x0 = right ? W * 0.02 : W * 0.78; g.save(); for (let i = 0; i < 3; i += 1) { const w = (i === 1 ? 26 : 10) * u; const off = i * 40 * u; g.fillStyle = metal(g, x0, 0, x0 + 300 * u, 300 * u, L.metal); g.globalAlpha = i === 1 ? 0.95 : 0.55; g.beginPath(); if (right) { g.moveTo(x0 - off - 220 * u, 0); g.lineTo(x0 - off - 220 * u + w, 0); g.lineTo(x0 - off + w, 220 * u); g.lineTo(x0 - off, 220 * u); } else { g.moveTo(x0 + off, 0); g.lineTo(x0 + off + w, 0); g.lineTo(x0 + off + w + 220 * u, 220 * u); g.lineTo(x0 + off + 220 * u, 220 * u); } g.closePath(); g.fill(); } g.restore();
  } else if (D === 'geo') { // large translucent angular planes
    g.save(); g.fillStyle = rgba(L.accent, 0.05); g.strokeStyle = rgba(L.accent, 0.22); g.lineWidth = 1.2 * u;
    const tri = (p) => { g.beginPath(); g.moveTo(p[0][0], p[0][1]); p.slice(1).forEach((q) => g.lineTo(q[0], q[1])); g.closePath(); g.fill(); g.stroke(); };
    tri([[W, 0], [W * 0.55, 0], [W, H * 0.42]]); tri([[0, H], [0, H * 0.62], [W * 0.38, H]]); tri([[W, H * 0.5], [W * 0.82, H * 0.66], [W, H * 0.8]]); g.restore();
  } else if (D === 'lines') { // vertical pinstripes on the text side
    g.save(); const x0 = right ? 0 : W * 0.5; const x1 = right ? W * 0.5 : W; for (let x = x0; x < x1; x += 22 * u) { g.strokeStyle = rgba(L.accent, 0.045); g.lineWidth = 1 * u; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } g.restore();
    ribbon(g, [[-W * 0.02, H * 0.93], [W * 0.3, H * 0.86], [W * 0.7, H * 0.98], [W * 1.02, H * 0.9]], [1 * u, 7 * u, 1 * u], L.metal, u, 0.4);
  } else if (D === 'mag') { // magazine masthead rules
    g.save(); g.fillStyle = L.text; g.fillRect(m, m * 0.42, W - 2 * m, 5 * u); g.fillRect(m, m * 0.42 + 11 * u, W - 2 * m, 1.2 * u); g.fillRect(m, H - m * 0.42 - 1.2 * u, W - 2 * m, 1.2 * u); g.restore();
  }
}
// ---------- the shape behind the teacher ----------
function backdrop(g, L, p, zone, u) {
  const B = L.backdrop; if (!B) return;
  const cx = p.headX; const R = Math.min(zone.w * 0.42, zone.h * 0.34);
  const panelFill = (x0, y0, x1, y1) => { const lg = g.createLinearGradient(x0, y0, x1, y1); lg.addColorStop(0, L.dark ? mix(L.base[0], [255, 255, 255], 0.07) : mix(L.base[2], [0, 0, 0], 0.04)); lg.addColorStop(1, L.dark ? rgba(L.base[1], 0.9) : L.base[1]); return lg; };
  g.save();
  if (B === 'arch') { const w = Math.min(zone.w * 0.8, R * 2.1); const x = cx - w / 2; const y = Math.max(zone.y + 14 * u, p.headY - p.headR * 2.2); const r = w / 2; const shape = () => { g.beginPath(); g.moveTo(x, zone.y + zone.h); g.lineTo(x, y + r); g.arc(x + r, y + r, r, Math.PI, 0); g.lineTo(x + w, zone.y + zone.h); g.closePath(); };
    g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 40 * u; shape(); g.fillStyle = panelFill(x, y, x + w, zone.y + zone.h); g.fill(); g.shadowColor = 'transparent'; g.lineWidth = 3 * u; g.strokeStyle = metal(g, x, y, x + w, y + w, L.metal); g.stroke(); }
  else if (B === 'disc') { const r = R * 1.05; const y = p.headY + p.headR * 0.9; const rg = g.createRadialGradient(cx - r * 0.3, y - r * 0.3, r * 0.1, cx, y, r); rg.addColorStop(0, rgba(L.disc.map((v) => Math.min(255, v + 30)), L.discA)); rg.addColorStop(1, rgba(L.disc, L.discA)); g.fillStyle = rg; g.beginPath(); g.arc(cx, y, r, 0, Math.PI * 2); g.fill(); }
  else if (B === 'ring') { const y = p.headY + p.headR * 0.8; for (let i = 0; i < 2; i += 1) { g.lineWidth = (i ? 1.2 : 3) * u; g.strokeStyle = i ? rgba(L.accent, 0.5) : metal(g, cx - R, y - R, cx + R, y + R, L.metal); g.beginPath(); g.arc(cx, y, R * (1.08 + i * 0.07), 0, Math.PI * 2); g.stroke(); } g.fillStyle = rgba(L.back, 0.12); g.beginPath(); g.arc(cx, y, R * 1.08, 0, Math.PI * 2); g.fill(); }
  else if (B === 'slab') { const w = R * 1.9; const h = zone.h * 0.85; g.translate(cx, zone.y + zone.h - h / 2); g.rotate(-0.07); g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 40 * u; rr(g, -w / 2, -h / 2, w, h, 26 * u); g.fillStyle = panelFill(-w / 2, -h / 2, w / 2, h / 2); g.fill(); g.shadowColor = 'transparent'; g.lineWidth = 2.4 * u; g.strokeStyle = metal(g, -w / 2, -h / 2, w / 2, h / 2, L.metal); g.stroke(); }
  else if (B === 'panel') { const w = Math.min(zone.w * 0.86, R * 2.4); const y = Math.max(zone.y + 14 * u, p.headY - p.headR * 2); const h = zone.y + zone.h - y; rr(g, cx - w / 2, y, w, h + 40 * u, 40 * u); g.fillStyle = 'rgba(255,255,255,.07)'; g.fill(); g.lineWidth = 1.5 * u; g.strokeStyle = 'rgba(255,255,255,.22)'; g.stroke(); }
  else if (B === 'block') { const w = R * 1.9; const x = cx - w / 2 + 30 * u; const y = Math.max(zone.y + 40 * u, p.headY - p.headR * 1.4); g.fillStyle = L.block; g.fillRect(x, y, w, zone.y + zone.h - y); g.strokeStyle = rgba(L.accent, 0.7); g.lineWidth = 1.4 * u; g.strokeRect(x - 22 * u, y - 22 * u, w, zone.y + zone.h - y); }
  g.restore();
}

// ---------- poster ----------
// Headlines for the announcement posters come only from what the teacher set; without it the poster says so in a warning and shows no headline.
function headlineOf(L, m, C) {
  if (!L.headline) return {};
  const services = (m.services || []).map((x) => clean(x).toLowerCase());
  if (L.headline === 'admission') return C.admission ? { text: C.admission.toUpperCase() } : { missing: 'Set an admission status (Professional Profile or Tuition Centre) to show the Admissions Open headline.' };
  if (L.headline === 'home') return services.includes('home tuition') ? { text: 'HOME TUITION AVAILABLE' } : { missing: 'Tick "Home tuition" in your teaching services to show the Home Tuition headline.' };
  if (L.headline === 'batch') return clean(m.newBatch) ? { text: 'NEW BATCH', sub: clean(m.newBatch) } : { missing: 'Add your new batch details (Tuition Centre step) to show the New Batch headline.' };
  return {};
}
// design keys used: nameScale, infoScale, phoneScale, portraitScale, spacing, photoSide, footer, accent, text, bg; photo settings arrive in images.
export function drawPremiumPoster(canvas, model, design, images, opts = {}) {
  const d = design || {}; const key = isPremium(d.theme) ? d.theme : 'imperial'; const L = { ...LOOKS[key] };
  const hex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
  if (hex(d.accent)) L.accent = d.accent; if (hex(d.text)) L.text = d.text; if (hex(d.bg)) L.base = [mix(d.bg, [255, 255, 255], 0.06), d.bg, mix(d.bg, [0, 0, 0], 0.5)];
  if (d.footer) L.bar = d.footer === 'bar' ? 'flat' : d.footer;
  const W = opts.w; const H = opts.h; const scale = opts.scale || 1; canvas.width = Math.max(1, Math.round(W * scale)); canvas.height = Math.max(1, Math.round(H * scale));
  const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.textBaseline = 'alphabetic';
  const ar = W / H; const mode = ar >= 0.95 ? 'wide' : ar <= 0.62 ? 'story' : 'tall'; const u = mode === 'wide' ? H / 1080 * Math.min(1.15, Math.max(0.9, ar / 1.6)) : W / 1080;
  const stack = mode === 'story' || (mode === 'tall' && L.comp !== 'split'); // centred layouts
  const C = premiumContent(model); const warnings = []; const hidden = []; const HL = headlineOf(L, model, C); if (HL.missing) warnings.push(HL.missing);
  const k = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 1)); const nameK = k(d.nameScale, 0.8, 1.2); const infoK = k(d.infoScale, 0.85, 1.2); const phoneK = k(d.phoneScale, 0.8, 1.2); const gapK = k(d.spacing, 0.8, 1.25); const portK = k(d.portraitScale, 0.85, 1.15); const centreK = k(d.centreScale, 0.8, 1.2);
  const right = d.photoSide === 'left' ? false : d.photoSide === 'right' ? true : L.side === 'right'; const m = (mode === 'wide' ? 60 : 64) * u;
  const pic = images && (images.cutout || images.photo) ? { img: images.cutout || images.photo, cutout: !!images.cutout, zoom: images.zoom, dx: images.dx, dy: images.dy, crop: images.crop, adjust: images.adjust, shadow: images.shadow, feather: images.feather } : null;
  const SERIF = L.nameFont === 'serif'; const NAMEF = SERIF ? PF.serif : PF.sans; const NAMEW = SERIF ? 700 : 800;

  // ---- branding block (centre name, logo, headline, tagline); measured first so the layout can make room for it ----
  const brand = (x, y, w, align, gg = g) => { // returns bottom
    let yy = y; const cx = align === 'center' ? x + w / 2 : x;
    if (C.centre) {
      let px = (mode === 'story' ? 58 : mode === 'wide' ? 40 : 52) * u * centreK * (HL.text ? 0.8 : 1); let lines;
      for (;; px *= 0.94) { font(gg, 700, px, PF.serif); lines = spacedW(gg, C.centre.toUpperCase(), 0.14 * px) <= w ? [C.centre.toUpperCase()] : balance(gg, C.centre.toUpperCase(), w * 0.92, 2); if (lines.every((l) => spacedW(gg, l, 0.14 * px) <= w) || px < 26 * u) break; }
      const logoW = images && images.logo ? px * 1.25 : 0;
      const lw1 = Math.max(...lines.map((l) => spacedW(gg, l, 0.14 * px))); const gx0 = align === 'center' ? cx - lw1 / 2 : x; gg.fillStyle = metal(gg, gx0, yy, gx0 + lw1, yy + px * lines.length * 0.6, L.metalText);
      lines.forEach((l, i) => { const ly = yy + px * (0.9 + i * 1.08); if (logoW && i === 0) { const lw0 = spacedW(gg, l, 0.14 * px); const lx = align === 'center' ? cx - lw0 / 2 - logoW - 12 * u : x; try { gg.save(); gg.beginPath(); gg.arc(lx + logoW / 2, ly - px * 0.34, logoW / 2, 0, Math.PI * 2); gg.clip(); gg.drawImage(images.logo, lx, ly - px * 0.34 - logoW / 2, logoW, logoW); gg.restore(); } catch (e) { gg.restore(); } spaced(gg, l, align === 'center' ? cx + (logoW + 12 * u) / 2 : x + logoW + 14 * u, ly, 0.14 * px, align); } else spaced(gg, l, cx, ly, 0.14 * px, align); });
      yy += px * (0.9 + (lines.length - 1) * 1.08) + 18 * u;
    }
    if (HL.text) { // the announcement headline: big metal capitals, wrapped and fitted to the width
      let px = (mode === 'wide' ? 84 : mode === 'story' ? 118 : 104) * u; let lines;
      for (;; px *= 0.95) { font(gg, 800, px, PF.sans); lines = gg.measureText(HL.text).width <= w ? [HL.text] : balance(gg, HL.text, w, 2); if (lines.every((l) => gg.measureText(l).width <= w) || px < 40 * u) break; }
      const lw = Math.max(...lines.map((l) => gg.measureText(l).width)); const gx0 = align === 'center' ? cx - lw / 2 : x;
      gg.save(); gg.shadowColor = 'rgba(0,0,0,.35)'; gg.shadowBlur = 16 * u; gg.shadowOffsetY = 5 * u; gg.fillStyle = metal(gg, gx0, yy, gx0 + lw, yy + px * lines.length, L.metal); gg.textAlign = align; lines.forEach((l, i) => gg.fillText(l, cx, yy + px * (0.86 + i * 1.0))); gg.restore(); gg.textAlign = 'left';
      yy += px * (0.86 + (lines.length - 1)) + 14 * u;
      if (HL.sub) { const sp = 30 * u; font(gg, 600, sp, PF.body); gg.fillStyle = L.text; const sl = wrapWords(gg, HL.sub, w).slice(0, 2); gg.textAlign = align; sl.forEach((l, i) => gg.fillText(l, cx, yy + sp * (1 + i * 1.3))); gg.textAlign = 'left'; yy += sp * (1 + (sl.length - 1) * 1.3) + 12 * u; }
    }
    if (C.tagline) { const px = (mode === 'story' ? 24 : 20) * u; font(gg, 600, px, PF.sans); gg.fillStyle = rgba(L.text2, 0.85); const t = C.tagline.toUpperCase(); const sp = 0.32 * px; const tw0 = Math.min(w, spacedW(gg, t, sp)); spaced(gg, t, cx, yy + px, sp, align); if (align === 'center') { hairline(gg, cx - tw0 / 2 - 120 * u, yy + px * 0.62, cx - tw0 / 2 - 16 * u, yy + px * 0.62, L.accent, 0.9, 1.2 * u); hairline(gg, cx + tw0 / 2 + 16 * u, yy + px * 0.62, cx + tw0 / 2 + 120 * u, yy + px * 0.62, L.accent, 0.9, 1.2 * u); } yy += px * 1.5 + 8 * u; }
    return yy;
  };
  const scratch = mk(4, 4).getContext('2d'); const hasBrand = !!(C.centre || C.tagline || HL.text);

  // ---- composition per shape ----
  const full = L.bar === 'full'; const barH = (mode === 'story' ? 132 : mode === 'wide' ? 112 : 124) * u * phoneK * (full ? 1.05 : 1);
  const barY = full ? H - barH : H - m * (mode === 'story' ? 1.1 : 0.75) - barH;
  let headerH = 0; if (mode !== 'wide') headerH = hasBrand ? brand(m, m * 0.62, W - 2 * m, 'center', scratch) + 26 * u : 40 * u;
  let photo; let col; let personL; let medal = null;
  if (mode === 'tall' && !stack) {
    const pw = W * 0.54; photo = { x: right ? W - pw : 0, y: headerH, w: pw, h: barY + barH * 0.55 - headerH };
    col = { x: right ? m : pw + 34 * u, y: headerH + 24 * u, w: W - pw - 34 * u - m, h: barY - headerH - 52 * u };
    personL = { headK: 0.2 * portK, headTop: 0.07, ax: 0.5, maxHeadW: 0.46 * portK, keyFromRight: !right, fade: 0.1 };
  } else if (mode === 'wide') {
    const pw = Math.min(W * 0.42, H * 0.95); photo = { x: right ? W - pw : 0, y: 0, w: pw, h: H };
    col = { x: right ? m : pw + 20 * u, y: m * 0.9, w: W - pw - m - 20 * u, h: barY - m * 0.9 - 30 * u };
    personL = { headK: 0.27 * portK, headTop: 0.09, ax: right ? 0.45 : 0.55, keyFromRight: !right, fade: 0.08 };
  } else {
    const ph = H * (mode === 'story' ? 0.46 : 0.4) * (HL.text && mode === 'tall' ? 0.9 : 1);
    const ov = mode === 'story' ? 70 * u : 10 * u; photo = { x: 0, y: headerH - 10 * u, w: W, h: ph }; col = { x: m * 1.1, y: photo.y + photo.h - ov, w: W - m * 2.2, h: barY - (photo.y + photo.h) + ov - 30 * u };
    personL = { headK: (mode === 'story' ? 0.4 : 0.44) * portK, headTop: 0.06, ax: 0.5, maxHeadW: mode === 'story' ? 0.4 : 0.42, keyFromRight: true, fade: mode === 'story' ? 0.3 : 0.2, lowShade: 0.3 };
  }
  if (L.comp === 'medallion') { // a round portrait; the head rises out of the top of the medallion
    const R = Math.min(photo.w * 0.36, photo.h * 0.4) * portK; medal = { cx: photo.x + photo.w / 2, cy: photo.y + photo.h * 0.56, R };
    if (mode === 'wide') medal.cy = photo.y + photo.h * 0.46;
    if (mode !== 'wide') { const top = medal.cy + R + 34 * u; col.h += col.y - top; col.y = top; }
    personL = { headK: 0.46, headTop: 0.1, ax: 0.5, maxHeadW: 0.8, keyFromRight: !right, fade: 0, lowShade: 0.35 };
  }
  Object.assign(personL, { key: L.key, back: L.back, backA: L.dark ? L.backA : L.backA * 0.6, metal: L.metal, accent: L.accent, L });
  if (!pic || !pic.cutout) { const fw = Math.min(photo.w * 0.78, (photo.h - 40 * u) * 0.72); personL.frame = { x: photo.x + (photo.w - fw) / 2, y: photo.y + 30 * u, w: fw, h: Math.min(photo.h - 60 * u, fw / 0.72) }; }

  // ---- layers 1-5: background, texture, light, decoration, metal ----
  const focus = medal ? { x: medal.cx, y: medal.cy - medal.R * 0.3 } : { x: photo.x + photo.w * personL.ax, y: photo.y + photo.h * 0.3 };
  background(g, W, H, u, L, focus);
  decoration(g, W, H, u, L, mode, focus, right, m);

  // ---- layers 6-7: photograph, its backdrop and shadow ----
  if (medal) drawMedallion(g, pic, medal, u, personL, C);
  else if (pic) drawPerson(g, pic, photo, u, personL); else monogram(g, C.name, photo.x + photo.w / 2, photo.y + photo.h * 0.42, Math.min(photo.w, photo.h) * 0.2, u, personL);
  // a fine vertical metal rule separates picture and text in the split layouts
  if (!stack && !medal && L.rule) { const rx = right ? photo.x + 4 * u : photo.x + photo.w - 6 * u; const y0 = mode === 'wide' ? m : photo.y + 30 * u; const y1 = mode === 'wide' ? H - m : barY - 18 * u; g.save(); g.globalAlpha = 0.9; const lgr = g.createLinearGradient(0, y0, 0, y1); lgr.addColorStop(0, rgba(L.accent, 0)); lgr.addColorStop(0.25, rgba(L.light, 0.9)); lgr.addColorStop(0.75, rgba(L.accent, 0.8)); lgr.addColorStop(1, rgba(L.accent, 0)); g.fillStyle = lgr; g.fillRect(rx, y0, 2.2 * u, y1 - y0); diamond(g, rx + 1.1 * u, y0 + (y1 - y0) * 0.5, 7 * u, metal(g, rx - 7 * u, 0, rx + 7 * u, 0, L.metal)); g.restore(); }

  // ---- layer 8: branding ----
  if (mode !== 'wide' && hasBrand) { const yb = brand(m, m * 0.62, W - 2 * m, 'center'); hairline(g, m, yb + 12 * u, W - m, yb + 12 * u, L.accent, 0.55, 1.2 * u); }

  // ---- layers 9-11: name, designation and academic details, fitted to the column ----
  const rowsAll = infoRows(C); const rows = rowsAll.slice(); const align = stack ? 'center' : 'left';
  const chipPad = (vpx) => vpx * 0.62; const chipGap = 12 * u;
  const chipLines = (items, maxW, vpx) => { font(g, 600, vpx, PF.body); const out = []; let cur = []; let cw = 0; for (const it of items) { const w0 = g.measureText(it).width + 2 * chipPad(vpx); if (cur.length && cw + chipGap + w0 > maxW) { out.push(cur); cur = []; cw = 0; } cur.push(it); cw += (cur.length > 1 ? chipGap : 0) + w0; } if (cur.length) out.push(cur); return out; };
  const build = (s) => {
    const B = []; const cw = col.w;
    if (mode === 'wide' && hasBrand) B.push({ h: brand(col.x, 0, col.w, 'left', scratch) + 44 * u, brand: true });
    if (C.name) {
      const nm = L.nameUpper ? C.name.toUpperCase() : C.name; const base = (L.nameUpper ? 96 : 112) * (SERIF ? 1 : 0.92);
      let px = base * u * nameK * s; font(g, NAMEW, px, NAMEF); let lines = [nm];
      if (g.measureText(nm).width > cw) { lines = balance(g, nm, cw, 2); while (lines.some((l) => g.measureText(l).width > cw) && px > 60 * u) { px *= 0.95; font(g, NAMEW, px, NAMEF); lines = balance(g, nm, cw, 2); }
        if (lines.some((l) => g.measureText(l).width > cw)) { lines = wrapWords(g, nm, cw); while ((lines.length > 3 || lines.some((l) => g.measureText(l).width > cw)) && px > 36 * u) { px *= 0.95; font(g, NAMEW, px, NAMEF); lines = wrapWords(g, nm, cw); } } }
      B.push({ eyebrow: true, h: 34 * u * s + 14 * u * gapK });
      B.push({ name: true, px, lines, h: px * (lines.length * (SERIF ? 0.98 : 1.0)) + 6 * u });
    }
    if (C.designation) { const px = 25 * u * s; font(g, 600, px, PF.sans); const t = C.designation.toUpperCase(); const lines = spacedW(g, t, 0.18 * px) > cw ? balance(g, t, cw * 0.86, 2) : [t]; B.push({ desig: true, px, lines, h: px * 1.45 * lines.length + 6 * u }); }
    B.push({ gap: true, h: 30 * u * gapK * s });
    const big = mode === 'story' ? 1.22 : 1; const vpx = Math.max(27 * u, 34 * u * infoK * s * big * (L.rows === 'chips' ? 0.9 : 1)); const lpx = Math.max(19 * u, 21 * u * infoK * s * big); const tile = Math.max(40 * u, 46 * u * infoK * s);
    const mkRow = (r, vw0) => {
      const items = r.items || (r.text.includes(', ') ? r.text.split(/,\s*/) : null);
      const head = L.rows === 'tiles' && !stack ? tile + 8 * u : lpx * 1.75;
      if (L.rows === 'chips') { const lines = chipLines(items || [r.text], vw0, vpx); return { row: r, chips: true, lines, vpx, lpx, tile, head, h: head + lines.length * (vpx * 1.72 + 10 * u) }; }
      font(g, 500, vpx, PF.body); const lines = r.items ? wrapItems(g, r.items, vw0) : items ? wrapItems(g, items, vw0, ', ') : wrapWords(g, r.text, vw0).map((l) => [l]);
      return { row: r, lines, vpx, lpx, tile, head, h: head + lines.length * vpx * 1.28 };
    };
    const pairs = mode === 'wide' && rows.length > 2 && cw > 700 * u; const half = (cw - 40 * u) / 2; const out = [];
    if (pairs) { out.push(mkRow(rows[0], cw)); for (let i = 1; i < rows.length; i += 2) { const a = mkRow(rows[i], half); const b2 = rows[i + 1] ? mkRow(rows[i + 1], half) : null; out.push({ pair: [a, b2], h: Math.max(a.h, b2 ? b2.h : 0) }); } }
    else rows.forEach((r) => out.push(mkRow(r, cw)));
    out.forEach((o, i) => { o.sep = i < out.length - 1; if (o.sep) o.h += 24 * u * gapK * s; B.push(o); });
    return B;
  };
  const total = (B) => B.reduce((a, b) => a + b.h, 0);
  const avail = col.h - (C.admission && !HL.text ? 64 * u : 0);
  let s = 1.12; let B = build(s);
  while (total(B) > avail && s > 0.8) { s -= 0.03; B = build(s); }
  while (total(B) > avail && rows.length > 1) { const r = rows.pop(); hidden.push(r.label); B = build(s); }
  if (hidden.length) warnings.push('Left out to keep the text readable: ' + hidden.join(', ') + '. Try a taller size.');
  const spare = Math.max(0, avail - total(B)); const lead = Math.min(spare * 0.3, 60 * u); const per = B.length > 1 ? Math.min(46 * u, (spare - lead) / (B.length - 1)) : 0;
  let y = col.y + lead; const cx = col.x + (align === 'center' ? col.w / 2 : 0);
  if (L.backdrop === 'panel' && stack) { g.save(); rr(g, col.x - 36 * u, y - 24 * u, col.w + 72 * u, total(B) + per * (B.length - 1) + 30 * u, 34 * u); g.fillStyle = 'rgba(255,255,255,.06)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 1.4 * u; g.stroke(); g.restore(); }
  const tileFill = L.dark ? 'rgba(255,236,196,' : 'rgba(40,30,10,';
  for (const b of B) {
    if (b.brand) { const yb = brand(col.x, y, col.w, 'left') + 18 * u; hairline(g, col.x, yb - 4 * u, col.x + col.w * 0.9, yb - 4 * u, L.accent, 0.55, 1.2 * u); y += b.h + per; continue; }
    else if (b.eyebrow) { const px = 20 * u; font(g, 700, px, PF.sans); g.fillStyle = L.accent; const t = L.eyebrow.toUpperCase(); const sp = 0.3 * px; const lw0 = 46 * u; if (align === 'center') { const w0 = spacedW(g, t, sp); hairline(g, cx - w0 / 2 - lw0 - 14 * u, y + px * 0.6, cx - w0 / 2 - 14 * u, y + px * 0.6, L.accent, 1, 1.4 * u); spaced(g, t, cx, y + px * 0.95, sp, 'center'); hairline(g, cx + w0 / 2 + 14 * u, y + px * 0.6, cx + w0 / 2 + lw0 + 14 * u, y + px * 0.6, L.accent, 1, 1.4 * u); } else { g.fillStyle = metal(g, col.x, 0, col.x + lw0, 0, L.metal); g.fillRect(col.x, y + px * 0.55, lw0, 2 * u); g.fillStyle = L.accent; spaced(g, t, col.x + lw0 + 14 * u, y + px * 0.95, sp, 'left'); } }
    else if (b.name) {
      font(g, NAMEW, b.px, NAMEF); g.save(); if (L.dark) { const grd = g.createLinearGradient(0, y, 0, y + b.h); grd.addColorStop(0, '#FFFBF1'); grd.addColorStop(1, L.text); g.fillStyle = grd; g.shadowColor = 'rgba(0,0,0,.45)'; g.shadowBlur = 18 * u; g.shadowOffsetY = 4 * u; } else g.fillStyle = L.text;
      g.textAlign = align; b.lines.forEach((l, i) => g.fillText(l, cx, y + b.px * (0.8 + i * (SERIF ? 0.98 : 1.0)))); g.restore(); g.textAlign = 'left';
      if (L.nameAccentLast && b.lines.length) { const i = b.lines.length - 1; const l = b.lines[i]; const sp0 = l.lastIndexOf(' '); if (sp0 > 0 || i > 0) { const last = sp0 > 0 ? l.slice(sp0 + 1) : l; font(g, NAMEW, b.px, NAMEF); const full0 = g.measureText(l).width; const lx = (align === 'center' ? cx - full0 / 2 : cx) + full0 - g.measureText(last).width; g.fillStyle = L.accent; g.fillText(last, lx, y + b.px * (0.8 + i)); } }
    }
    else if (b.desig) { font(g, 600, b.px, PF.sans); g.fillStyle = L.light; b.lines.forEach((l, i) => spaced(g, l, cx, y + b.px * (1.05 + i * 1.45), 0.18 * b.px, align)); }
    else if (b.row || b.pair) {
      const drawRow = (b, x0, w0) => {
        const r = b.row; const tx = align === 'center' ? cx : x0;
        font(g, 700, b.lpx, PF.sans); g.fillStyle = L.accent; const lab = r.label.toUpperCase();
        if (L.rows === 'tiles' && !stack) { iconTile(g, r.icon, x0, y, b.tile, u, L, tileFill); g.fillStyle = L.accent; spaced(g, lab, x0 + b.tile + 18 * u, y + b.tile / 2 + b.lpx * 0.36, 0.2 * b.lpx, 'left'); }
        else if (align === 'center') { const lw = spacedW(g, lab, 0.2 * b.lpx); spaced(g, lab, tx, y + b.lpx * 1.05, 0.2 * b.lpx, 'center'); diamond(g, tx - lw / 2 - 16 * u, y + b.lpx * 0.68, 4 * u, L.accent); diamond(g, tx + lw / 2 + 16 * u, y + b.lpx * 0.68, 4 * u, L.accent); }
        else { g.fillStyle = metal(g, x0, 0, x0 + 26 * u, 0, L.metal); g.fillRect(x0, y + b.lpx * 0.62, 26 * u, 2.4 * u); g.fillStyle = L.accent; spaced(g, lab, x0 + 38 * u, y + b.lpx * 1.0, 0.2 * b.lpx, 'left'); }
        const vy = y + b.head;
        if (b.chips) {
          font(g, 600, b.vpx, PF.body); const pad = chipPad(b.vpx); const ch = b.vpx * 1.72;
          b.lines.forEach((ln, i) => { const ws = ln.map((t) => g.measureText(t).width + 2 * pad); const tot = ws.reduce((a, c) => a + c, 0) + chipGap * (ln.length - 1); let xx = align === 'center' ? tx - tot / 2 : x0; const yy = vy + i * (ch + 10 * u);
            ln.forEach((t, j) => { g.save(); rr(g, xx, yy, ws[j], ch, ch / 2); g.fillStyle = L.dark ? rgba(L.accent, 0.13) : rgba(L.accent, 0.1); g.fill(); g.lineWidth = 1.4 * u; g.strokeStyle = rgba(L.accent, 0.6); g.stroke(); g.restore(); g.fillStyle = L.text; g.fillText(t, xx + pad, yy + ch * 0.5 + b.vpx * 0.35); xx += ws[j] + chipGap; }); });
        } else {
          font(g, 500, b.vpx, PF.body); const comma = !r.items && r.text.includes(', ');
          b.lines.forEach((ln, i) => drawItems(g, i < b.lines.length - 1 && comma ? [...ln.slice(0, -1), ln[ln.length - 1] + ','] : ln, tx, vy + b.vpx * (0.92 + i * 1.28), comma ? ', ' : '  ·  ', L.text, comma ? L.text : L.accent, align === 'center' ? 'center' : 'left'));
        }
      };
      if (b.pair) { drawRow(b.pair[0], col.x, (col.w - 40 * u) / 2); if (b.pair[1]) drawRow(b.pair[1], col.x + (col.w + 40 * u) / 2, (col.w - 40 * u) / 2); } else drawRow(b, col.x, col.w);
      if (b.sep && !stack) hairline(g, col.x, y + b.h - 12 * u * gapK, col.x + col.w, y + b.h - 12 * u * gapK, L.accent, 0.3, 1 * u);
    }
    y += b.h + per;
  }

  // ---- layer 13: admission call to action (only when the teacher set an admission status and no headline shows it already) ----
  if (C.admission && !HL.text) {
    const px = 21 * u; font(g, 700, px, PF.sans); const t = C.admission.toUpperCase(); const sp = 0.16 * px; const w0 = spacedW(g, t, sp) + 64 * u; const h0 = 46 * u;
    const ax = stack ? (W - w0) / 2 : col.x; const ay = barY - h0 - 22 * u;
    g.save(); rr(g, ax, ay, w0, h0, h0 / 2); g.fillStyle = L.dark ? 'rgba(20,14,6,.82)' : 'rgba(255,255,255,.88)'; g.fill(); g.lineWidth = 1.6 * u; g.strokeStyle = metal(g, ax, ay, ax + w0, ay + h0, L.metal); g.stroke(); g.restore();
    g.fillStyle = '#3CC274'; g.beginPath(); g.arc(ax + 26 * u, ay + h0 / 2, 6 * u, 0, Math.PI * 2); g.fill(); g.fillStyle = L.dark ? L.light : L.text; spaced(g, t, ax + 44 * u, ay + h0 / 2 + px * 0.36, sp, 'left');
  }

  // ---- layer 12: contact bar ----
  if (C.phone || C.town) drawBar(g, C, L, { W, H, u, m, mode, right, photo, barY, barH, phoneK });
  return { hidden, warnings, w: W, h: H, poster: true, mode, premium: true };
}
// The contact strip: slanted metal, rounded glass pill, flat metal bar or a full-width band.
function drawBar(g, C, L, o) {
  const { W, u, m, mode, right, photo, barY, barH, phoneK } = o; const st = L.bar;
  let bx = mode === 'wide' ? (right ? m * 0.6 : photo.w * 0.62) : m * 0.55; let bw = mode === 'wide' ? W - bx - m * 0.4 - (right ? photo.w * 0.38 : 0) : W - m * 1.1;
  if (st === 'full') { bx = -2; bw = W + 4; }
  const sl = st === 'slant' ? barH * 0.42 : 0; const pill = st === 'pill';
  const shape = () => { if (pill) { rr(g, bx, barY, bw, barH, barH / 2); return; } if (!sl) { rr(g, bx, barY, bw, barH, st === 'full' ? 0 : 8 * u); return; } g.beginPath(); g.moveTo(bx + sl, barY); g.lineTo(bx + bw, barY); g.lineTo(bx + bw - sl, barY + barH); g.lineTo(bx, barY + barH); g.closePath(); };
  g.save(); g.shadowColor = 'rgba(0,0,0,' + (L.dark ? 0.55 : 0.18) + ')'; g.shadowBlur = 34 * u; g.shadowOffsetY = st === 'full' ? -6 * u : 12 * u; shape();
  g.fillStyle = pill ? (L.dark ? 'rgba(8,6,4,.62)' : 'rgba(255,255,255,.9)') : metal(g, bx, barY, bx + bw, barY + barH * 1.4, L.metal); g.fill(); g.restore();
  if (pill) { g.save(); shape(); g.lineWidth = 2.4 * u; g.strokeStyle = metal(g, bx, barY, bx + bw, barY + barH, L.metal); g.stroke(); g.restore(); }
  else { g.save(); shape(); g.clip(); const bv = g.createLinearGradient(0, barY, 0, barY + barH); bv.addColorStop(0, 'rgba(255,250,230,.45)'); bv.addColorStop(0.08, 'rgba(255,250,230,0)'); bv.addColorStop(0.85, 'rgba(60,40,10,0)'); bv.addColorStop(1, 'rgba(60,40,10,.35)'); g.fillStyle = bv; g.fillRect(bx, barY, bw, barH); g.globalAlpha = 0.06; brushed(g, W, o.H, u, 1, 0); g.restore(); }
  const ink = pill ? L.text : L.ink; const lab = pill ? L.accent : rgba(ink, 0.72); const cy0 = barY + barH / 2;
  let x = bx + (st === 'full' ? m * 0.9 : pill ? barH * 0.28 : sl * 0.9 + 18 * u);
  const R = barH * 0.31; g.fillStyle = pill ? metal(g, x, cy0 - R, x + 2 * R, cy0 + R, L.metal) : ink; g.beginPath(); g.arc(x + R, cy0, R, 0, Math.PI * 2); g.fill(); icon(g, 'phone', x + R - R * 0.52, cy0 - R * 0.52, R * 1.04, pill ? L.ink : L.light, 2); x += 2 * R + 22 * u;
  const right0 = bx + bw - (st === 'full' ? m * 0.9 : pill ? barH * 0.4 : sl + 20 * u); let townW = 0;
  if (C.town) { font(g, 700, 30 * u * phoneK, PF.sans); townW = Math.min(g.measureText(C.town).width + R * 1.6 + 30 * u, (right0 - x) * 0.4); }
  if (C.phone) {
    const label = C.whatsapp && C.whatsapp === C.phone ? 'CALL / WHATSAPP' : 'CALL';
    let px = barH * 0.5; font(g, 800, px, PF.sans); const maxPW = right0 - x - townW - 40 * u; while (g.measureText(C.phone).width > maxPW && px > 24 * u) { px *= 0.95; font(g, 800, px, PF.sans); }
    font(g, 700, 15 * u * phoneK, PF.sans); g.fillStyle = lab; spaced(g, label, x, cy0 - px * 0.42, 3 * u, 'left');
    font(g, 800, px, PF.sans); g.fillStyle = ink; g.fillText(C.phone, x, cy0 + px * 0.5);
  }
  if (C.town && townW) { const tx = right0 - townW; g.fillStyle = rgba(pill ? L.accent : ink, 0.35); g.fillRect(tx, barY + barH * 0.22, 2 * u, barH * 0.56); const R2 = barH * 0.2; icon(g, 'pin', tx + 20 * u, cy0 - R2, R2 * 2, pill ? L.accent : ink, 2.2); font(g, 700, 30 * u * phoneK, PF.sans); g.fillStyle = ink; let t = C.town; while (g.measureText(t).width > townW - R2 * 2 - 40 * u && t.length > 3) t = t.slice(0, -2) + '…'; g.fillText(t, tx + 20 * u + R2 * 2 + 14 * u, cy0 + 11 * u); }
}
// The classic medallion: a metal ring with the portrait inside; the head may rise above the ring.
function drawMedallion(g, pic, M, u, PL, C) {
  const { cx, cy, R } = M; const L = PL.L;
  glow(g, cx, cy, R * 2, L.back, L.dark ? 0.45 : 0.3);
  g.save(); g.shadowColor = 'rgba(0,0,0,' + (L.dark ? 0.55 : 0.2) + ')'; g.shadowBlur = 40 * u; g.shadowOffsetY = 14 * u; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2);
  const rg = g.createRadialGradient(cx, cy - R * 0.4, R * 0.1, cx, cy, R); rg.addColorStop(0, L.dark ? mix(L.base[0], [255, 255, 255], 0.12) : '#FFFFFF'); rg.addColorStop(1, L.dark ? L.base[1] : L.base[2]); g.fillStyle = rg; g.fill(); g.restore();
  if (pic && pic.cutout) {
    const zone = { x: cx - R * 1.3, y: cy - R * 1.32, w: R * 2.6, h: R * 2.32 };
    g.save(); g.beginPath(); g.arc(cx, cy, R - 2 * u, 0, Math.PI * 2); g.rect(cx - R * 0.98, zone.y, R * 1.96, cy - zone.y); g.clip('nonzero');
    drawPerson(g, { ...pic, shadow: 0 }, zone, u, { ...PL, backA: 0, noBackdrop: true }); g.restore();
  } else if (pic) {
    const img = pic.img; const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height; const sc = (2 * R / Math.min(iw, ih)) * Math.max(1, Number(pic.zoom) || 1); const ccx = pic.crop ? pic.crop.cx : 0.5; const ccy = pic.crop && pic.crop.cy != null ? pic.crop.cy : 0.4;
    g.save(); g.beginPath(); g.arc(cx, cy, R - 2 * u, 0, Math.PI * 2); g.clip(); g.drawImage(img, cx - ccx * iw * sc, cy - ccy * ih * sc, iw * sc, ih * sc); g.restore();
  } else monogram(g, C.name, cx, cy, R * 0.6, u, PL);
  // lower part of the ring drawn over the portrait; with a cut-out the top stays open so the head rises out of it
  const open = pic && pic.cutout; g.save(); g.lineWidth = 6 * u; g.strokeStyle = metal(g, cx - R, cy - R, cx + R, cy + R, L.metal); g.beginPath(); if (open) g.arc(cx, cy, R, -0.08 * Math.PI, 1.08 * Math.PI); else g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  g.lineWidth = 1.3 * u; g.globalAlpha = 0.55; g.strokeStyle = L.accent; g.beginPath(); g.arc(cx, cy, R + 12 * u, open ? -0.12 * Math.PI : 0, open ? 1.12 * Math.PI : Math.PI * 2); g.stroke(); g.restore();
  if (open) for (const a of [-0.08 * Math.PI, 1.08 * Math.PI]) diamond(g, cx + Math.cos(a) * R, cy + Math.sin(a) * R, 8 * u, metal(g, cx - R, cy, cx + R, cy, L.metal));
}

// ---------- business card: Black Gold Executive ----------
// which details the teacher shows on each side of the card (the Card layout panel)
export const FRONT_DEF = { centre: true, designation: true, qual: true, phone: true, loc: true, spec: true, whatsapp: false, email: false, website: false };
export const BACK_DEF = { subjects: true, classes: true, boards: true, medium: true, teaching: true, exp: true, timings: true, phone: true, whatsapp: true, email: true, website: true, address: true, qr: true };
const CARD_MIN = 27; // px at 300 DPI (about 6.5 pt): nothing on a card is drawn smaller
export function cardInfo(m) {
  const C = premiumContent(m); const spec = C.subjects.slice(0, 3);
  return { ...C, spec: spec.length ? spec.join(' · ') + (C.subjects.length > 3 ? ' & more' : '') : '' };
}
export function drawPremiumCard(canvas, model, design, images, opts) {
  const sz = opts.size; const scale = opts.scale || 1; canvas.width = Math.max(1, Math.round(sz.w * scale)); canvas.height = Math.max(1, Math.round(sz.h * scale));
  const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.textBaseline = 'alphabetic';
  const L = CARD_LOOKS[design.theme] || CARD_LOOKS.bc_gold; const MT = L.metal; const off = sz.slug + sz.bleed; const W = sz.tw; const H = sz.th; const vertical = H > W; const u = (vertical ? W : H) / 591;
  const C = cardInfo(model); const warnings = []; const side = opts.side === 'back' ? 'back' : 'front';
  if (sz.slug) { g.fillStyle = '#fff'; g.fillRect(0, 0, sz.w, sz.h); }
  // background reaches the bleed edge; nothing is stretched, the content stays inside the safe area
  g.save(); g.beginPath(); g.rect(sz.slug, sz.slug, sz.w - 2 * sz.slug, sz.h - 2 * sz.slug); g.clip(); g.translate(off, off);
  const BX = -sz.bleed; const BY = -sz.bleed; const BW = W + 2 * sz.bleed; const BH = H + 2 * sz.bleed;
  const lg = g.createLinearGradient(BX, BY, BX + BW * 0.6, BY + BH); lg.addColorStop(0, L.base[0]); lg.addColorStop(0.6, L.base[1]); lg.addColorStop(1, L.base[2]); g.fillStyle = lg; g.fillRect(BX, BY, BW, BH);
  const safe = 4 / 25.4 * 300 * (W / (opts.trimPxW || W)); const S = { x: safe, y: safe, w: W - 2 * safe, h: H - 2 * safe };
  const sup = (fn) => { g.save(); fn(); g.restore(); };
  sup(() => { g.beginPath(); g.rect(BX, BY, BW, BH); g.clip(); grain(g, BW + 2 * BX, BH + 2 * BY, u * 0.7, L.dark ? 0.05 : 0.035, 5, L.dark); if (L.dark) brushed(g, W, H, u * 0.7, 0.025); });
  const usePhoto = design.cardPhoto !== false && images && (images.cutout || images.photo);
  const pic = usePhoto ? { img: images.cutout || images.photo, cutout: !!images.cutout, zoom: images.zoom, dx: images.dx, dy: images.dy, crop: images.crop, adjust: images.adjust, shadow: images.shadow, feather: images.feather } : null;
  const FR = { ...FRONT_DEF, ...(design.cardFront || {}) }; const BK = { ...BACK_DEF, ...(design.cardBack || {}) };
  const glowC = L.back.map((v) => Math.round(v * 0.85)); const PL = (o) => ({ keyFromRight: true, fade: 0, lowShade: L.dark ? 0.45 : 0.2, key: L.key, back: L.back, backA: L.dark ? 0.5 : 0.3, metal: MT, accent: L.accent, ...o });
  const minPx = CARD_MIN * u * (591 / 591);
  if (side === 'front') {
    let textBox; const F0 = L.front;
    const vrule = (rx) => { const gr = g.createLinearGradient(0, S.y, 0, H - S.y); gr.addColorStop(0, rgba(L.accent, 0)); gr.addColorStop(0.5, L.light); gr.addColorStop(1, rgba(L.accent, 0)); g.fillStyle = gr; g.fillRect(rx, S.y * 0.6, 2.4 * u, H - S.y * 1.2); diamond(g, rx + 1.2 * u, H / 2, 8 * u, metal(g, rx - 8 * u, 0, rx + 8 * u, 0, MT)); };
    if (vertical) {
      const ph = H * 0.4; glow(g, W / 2, ph * 0.5, W * 0.9, glowC, L.dark ? 0.6 : 0.35); if (L.dark) vignette(g, W, H, 0.45);
      if (pic) { g.save(); g.beginPath(); g.rect(BX, BY, BW, ph - BY); g.clip(); drawPerson(g, pic, { x: 0, y: BY, w: W, h: ph - BY }, u, PL({ headK: 0.34, headTop: 0.12, ax: 0.5, maxHeadW: 0.5, lowShade: 0.5, frame: { x: W * 0.25, y: S.y, w: W * 0.5, h: ph - S.y - 20 * u } })); g.restore(); }
      else monogram(g, C.name, W / 2, ph * 0.55, W * 0.2, u, { back: L.back, metal: MT });
      const gr = g.createLinearGradient(S.x, 0, W - S.x, 0); gr.addColorStop(0, rgba(L.accent, 0)); gr.addColorStop(0.5, L.light); gr.addColorStop(1, rgba(L.accent, 0)); g.fillStyle = gr; g.fillRect(S.x * 0.6, ph, W - S.x * 1.2, 2.4 * u); diamond(g, W / 2, ph + 1.2 * u, 8 * u, metal(g, W / 2 - 8 * u, 0, W / 2 + 8 * u, 0, MT));
      textBox = { x: S.x, y: ph + 30 * u, w: S.w, h: H - ph - 30 * u - S.y, align: 'center' };
    } else if (F0 === 'split' || F0 === 'arch') { // photograph on the left, metal rule, text on the right
      const pw = W * 0.38; glow(g, pw * 0.5, H * 0.38, H * 0.85, glowC, 0.6); vignette(g, W, H, 0.5);
      ribbon(g, [[W * 0.5, H + sz.bleed], [W * 0.72, H * 0.88], [W * 0.88, H * 1.04], [W + sz.bleed, H * 0.86]], [1.5 * u, 8 * u, 1.5 * u], MT, u, 0.5);
      if (pic) { g.save(); g.beginPath(); g.rect(BX, BY, pw - BX, BH); g.clip(); drawPerson(g, pic, { x: BX, y: 0, w: pw - BX, h: H + sz.bleed }, u, PL({ headK: 0.3, headTop: F0 === 'arch' ? 0.12 : 0.07, ax: 0.52, maxHeadW: 0.6, L: F0 === 'arch' ? { ...L, backdrop: 'arch' } : null, frame: { x: S.x, y: S.y + 10 * u, w: pw - S.x - 30 * u, h: S.h - 10 * u } })); g.restore(); }
      else monogram(g, C.name, pw / 2, H / 2, H * 0.22, u, { back: L.back, metal: MT });
      vrule(pw); textBox = { x: pw + 44 * u, y: S.y, w: W - pw - 44 * u - S.x, h: S.h, align: 'left' };
    } else if (F0 === 'portrait') { // the photograph fills the right side and melts into the card
      const pw = W * 0.46; const px0 = W - pw; glow(g, px0 + pw * 0.5, H * 0.35, H * 0.9, glowC, 0.65); vignette(g, W, H, 0.45);
      g.save(); for (let i = 0; i < 4; i += 1) { g.strokeStyle = rgba(L.accent, 0.2 - i * 0.04); g.lineWidth = 1.2 * u; g.beginPath(); g.arc(-sz.bleed, H + sz.bleed, H * (0.3 + i * 0.09), -Math.PI / 2, 0); g.stroke(); } g.restore();
      if (pic) { g.save(); g.beginPath(); g.rect(px0, BY, pw + sz.bleed, BH); g.clip(); drawPerson(g, pic, { x: px0, y: 0, w: pw + sz.bleed, h: H + sz.bleed }, u, PL({ headK: 0.34, headTop: 0.06, ax: 0.5, maxHeadW: 0.62, keyFromRight: false, frame: { x: px0 + 30 * u, y: S.y, w: pw - 30 * u - S.x, h: S.h } })); g.restore();
        const fd = g.createLinearGradient(px0, 0, px0 + pw * 0.28, 0); fd.addColorStop(0, rgba(L.base[1], 1)); fd.addColorStop(1, rgba(L.base[1], 0)); g.fillStyle = fd; g.fillRect(px0 - 1, BY, pw * 0.28, BH); }
      else monogram(g, C.name, px0 + pw / 2, H / 2, H * 0.22, u, { back: L.back, metal: MT });
      textBox = { x: S.x + 10 * u, y: S.y, w: px0 - S.x - 10 * u, h: S.h, align: 'left' };
    } else if (F0 === 'band') { // text on the left, photograph on the right, a metal band along the foot of the card
      const pw = W * 0.36; const px0 = W - pw; glow(g, px0 + pw * 0.5, H * 0.4, H * 0.8, glowC, 0.6); vignette(g, W, H, 0.4);
      const bh = 22 * u; g.fillStyle = metal(g, BX, H - bh, W, H, MT); g.fillRect(BX, H - bh, BW, bh + sz.bleed); g.fillStyle = rgba(L.light, 0.9); g.fillRect(BX, H - bh - 6 * u, BW, 1.4 * u);
      if (pic) { g.save(); g.beginPath(); g.rect(px0, BY, pw + sz.bleed, H - bh - 6 * u - BY); g.clip(); drawPerson(g, pic, { x: px0, y: 0, w: pw + sz.bleed, h: H - bh - 6 * u }, u, PL({ headK: 0.32, headTop: 0.08, ax: 0.48, maxHeadW: 0.62, keyFromRight: false, L: { ...L, backdrop: 'disc', disc: hexRgb(L.accent), discA: 0.22 }, frame: { x: px0 + 20 * u, y: S.y, w: pw - 20 * u - S.x, h: S.h - bh } })); g.restore(); }
      else monogram(g, C.name, px0 + pw / 2, H / 2, H * 0.22, u, { back: L.back, metal: MT });
      vrule(px0 - 20 * u); textBox = { x: S.x, y: S.y, w: px0 - S.x - 64 * u, h: S.h - bh, align: 'left' };
    } else if (F0 === 'centered') { // quiet ivory: a round portrait on the left, the text set centred in the remaining space
      const R = H * 0.27; const mx = S.x + R + 10 * u; const my = H / 2; glow(g, mx, my, R * 2.2, L.back, 0.35);
      g.save(); g.beginPath(); g.arc(mx, my, R, 0, Math.PI * 2); g.fillStyle = mix(L.base[2], [0, 0, 0], 0.05); g.fill(); g.clip();
      if (pic) drawPerson(g, { ...pic, shadow: 0 }, { x: mx - R * 1.3, y: my - R * 1.1, w: R * 2.6, h: R * 2.1 }, u, PL({ headK: 0.42, headTop: 0.1, ax: 0.5, maxHeadW: 0.7, backA: 0, frame: { x: mx - R, y: my - R, w: 2 * R, h: 2 * R } })); g.restore();
      if (!pic) monogram(g, C.name, mx, my, R * 0.6, u, { back: L.back, metal: MT });
      g.save(); g.lineWidth = 3 * u; g.strokeStyle = metal(g, mx - R, my - R, mx + R, my + R, MT); g.beginPath(); g.arc(mx, my, R, 0, Math.PI * 2); g.stroke(); g.globalAlpha = 0.5; g.lineWidth = 1 * u; g.beginPath(); g.arc(mx, my, R + 10 * u, 0, Math.PI * 2); g.stroke(); g.restore();
      g.save(); g.strokeStyle = rgba(L.accent, 0.5); g.lineWidth = 1.2 * u; g.strokeRect(S.x * 0.55, S.x * 0.55, W - S.x * 1.1, H - S.x * 1.1); g.restore();
      const tx = mx + R + 40 * u; textBox = { x: tx, y: S.y, w: W - tx - S.x, h: S.h, align: 'center' };
    } else { // strip: a graphite column with the portrait, clean white text area
      const sw = W * 0.34; g.fillStyle = (() => { const gr = g.createLinearGradient(0, 0, sw, H); gr.addColorStop(0, '#2B2F37'); gr.addColorStop(1, '#14171C'); return gr; })(); g.fillRect(BX, BY, sw - BX, BH);
      g.fillStyle = metal(g, sw, 0, sw, H, MT); g.fillRect(sw, BY, 5 * u, BH);
      const R = sw * 0.36; glow(g, sw / 2, H * 0.42, R * 2, [120, 130, 150], 0.5);
      if (pic) { g.save(); g.beginPath(); g.rect(BX, BY, sw - BX, BH); g.clip(); drawPerson(g, pic, { x: BX, y: 0, w: sw - BX, h: H + sz.bleed }, u, PL({ headK: 0.3, headTop: 0.08, ax: 0.53, maxHeadW: 0.62, lowShade: 0.5, L: { ...L, dark: true, backdrop: 'ring', base: ['#3A3F48', '#22262D', '#14171C'] }, frame: { x: S.x, y: S.y, w: sw - S.x - 24 * u, h: S.h } })); g.restore(); }
      else monogram(g, C.name, sw / 2, H / 2, H * 0.22, u, { back: [150, 160, 180], metal: MT });
      textBox = { x: sw + 52 * u, y: S.y, w: W - sw - 52 * u - S.x, h: S.h, align: 'left' };
    }
    // fit the text: shrink together, never below the minimum size; low-priority lines go first
    const T = textBox; const al = T.align; const ax = al === 'center' ? T.x + T.w / 2 : T.x;
    let items = [];
    const make = (s) => { const out = [];
      if (C.centre && FR.centre) { let px = Math.max(minPx, 26 * u * s); const t = C.centre.toUpperCase(); let sp = 0.16 * px; font(g, 700, px, PF.sans); while (spacedW(g, t, sp) > T.w && sp > 0.04 * px) sp *= 0.8; let lines = [t]; if (spacedW(g, t, sp) > T.w) lines = balance(g, t, T.w / (1 + sp / px), 2); out.push({ k: 'centre', px, sp, lines, h: px * (1.9 + (lines.length - 1) * 1.25) }); }
      if (C.name) { let px = 66 * u * s; font(g, 700, px, PF.serif); while (g.measureText(C.name).width > T.w && px > 40 * u) { px *= 0.95; font(g, 700, px, PF.serif); } const lines = g.measureText(C.name).width > T.w ? balance(g, C.name, T.w, 2) : [C.name]; out.push({ k: 'name', px, lines, h: px * (0.95 * lines.length) + 8 * u }); }
      if (C.designation && FR.designation) { const px = Math.max(minPx, 26 * u * s); font(g, 600, px, PF.sans); const t = C.designation.toUpperCase(); let sp = 0.12 * px; while (spacedW(g, t, sp) > T.w && sp > 0.03 * px) sp *= 0.8; const lines = spacedW(g, t, sp) > T.w ? balance(g, t, T.w / (1 + sp / px), 2) : [t]; out.push({ k: 'desig', px, lines, h: px * (1.55 + (lines.length - 1) * 1.3), sp, opt: 1 }); }
      if (C.quals.length && FR.qual) { const px = Math.max(minPx, 29 * u * s); font(g, 400, px, PF.serif, true); out.push({ k: 'qual', px, lines: wrapWords(g, C.quals.join(' · '), T.w).slice(0, 2), h: 0, opt: 3 }); out[out.length - 1].h = px * 1.32 * out[out.length - 1].lines.length + 4 * u; }
      out.push({ k: 'rule', h: 26 * u * s });
      if (C.phone && FR.phone) { const px = Math.max(minPx, 37 * u * s); out.push({ k: 'phone', px, h: px * 1.55 }); }
      for (const [k0, ic, v] of [['whatsapp', 'chat', C.whatsapp && C.whatsapp !== C.phone ? C.whatsapp : ''], ['email', 'mail', C.email], ['website', 'globe', C.website.replace(/^https?:\/\//, '')]]) if (v && FR[k0]) { const px = Math.max(minPx, 26 * u * s); out.push({ k: 'line', ic, v, px, h: px * 1.45, opt: 2 }); }
      if ((C.address || C.town) && FR.loc) { const px = Math.max(minPx, 27 * u * s); font(g, 500, px, PF.body); out.push({ k: 'loc', px, lines: wrapWords(g, C.address || C.town, T.w - px * 1.5).slice(0, 2), h: 0, opt: 2 }); const b = out[out.length - 1]; b.h = px * 1.35 * b.lines.length + 4 * u; }
      if (C.spec && FR.spec) { const px = Math.max(minPx, 26 * u * s); font(g, 600, px, PF.sans); out.push({ k: 'spec', px, lines: wrapWords(g, C.spec, T.w).slice(0, 1), h: px * 1.5, opt: 4 }); }
      return out; };
    let s = 1.08; items = make(s); const sum = () => items.reduce((a, b) => a + b.h, 0);
    while (sum() > T.h && s > 0.8) { s -= 0.03; items = make(s); }
    for (let pri = 4; sum() > T.h && pri >= 1; pri -= 1) { const i = items.findIndex((b) => b.opt === pri); if (i >= 0) { warnings.push('Front: left out ' + items[i].k); items.splice(i, 1); } }
    let y = T.y + Math.max(0, (T.h - sum()) / 2);
    for (const b of items) {
      if (b.k === 'centre') { font(g, 700, b.px, PF.sans); g.fillStyle = metal(g, T.x, 0, T.x + T.w, 0, L.metalText); b.lines.forEach((l, i) => spaced(g, l, ax, y + b.px * (1 + i * 1.25), b.sp, al)); }
      if (b.k === 'name') { font(g, 700, b.px, PF.serif); g.save(); if (L.dark) { g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 10 * u; } g.fillStyle = L.text; g.textAlign = al; b.lines.forEach((l, i) => g.fillText(l, ax, y + b.px * (0.82 + i * 0.95))); g.restore(); g.textAlign = 'left'; }
      if (b.k === 'desig') { font(g, 600, b.px, PF.sans); g.fillStyle = L.light; b.lines.forEach((l, i) => spaced(g, l, ax, y + b.px * (1.1 + i * 1.3), b.sp, al)); }
      if (b.k === 'qual') { font(g, 400, b.px, PF.serif, true); g.fillStyle = L.text2; g.textAlign = al; b.lines.forEach((l, i) => g.fillText(l, ax, y + b.px * (1.0 + i * 1.32))); g.textAlign = 'left'; }
      if (b.k === 'rule') { const x0 = al === 'center' ? ax - T.w * 0.3 : T.x; g.fillStyle = metal(g, x0, 0, x0 + T.w * 0.6, 0, MT); g.fillRect(x0, y + b.h * 0.45, al === 'center' ? T.w * 0.6 : T.w * 0.42, 2 * u); }
      if (b.k === 'phone') { font(g, 700, b.px, PF.sans); const iw = b.px * 1.2; const w0 = g.measureText(C.phone).width + iw; const x0 = al === 'center' ? ax - w0 / 2 : T.x; icon(g, 'phone', x0, y + b.px * 0.32, b.px * 0.9, L.accent, 2.2); g.fillStyle = L.text; g.fillText(C.phone, x0 + iw, y + b.px * 1.1); }
      if (b.k === 'line') { font(g, 500, b.px, PF.body); const iw = b.px * 1.5; let px = b.px; while (g.measureText(b.v).width > T.w - iw && px > minPx * 0.9) { px *= 0.96; font(g, 500, px, PF.body); } const w0 = g.measureText(b.v).width + iw; const x0 = al === 'center' ? ax - w0 / 2 : T.x; icon(g, b.ic, x0, y + b.px * 0.22, b.px * 0.95, L.accent, 2.2); g.fillStyle = L.text2; g.fillText(b.v, x0 + iw, y + b.px * 1.0); }
      if (b.k === 'loc') { font(g, 500, b.px, PF.body); const iw = b.px * 1.5; b.lines.forEach((l, i) => { const w0 = g.measureText(l).width + (i ? 0 : iw); const x0 = al === 'center' ? ax - w0 / 2 : T.x; if (!i) icon(g, 'pin', x0, y + b.px * 0.2, b.px * 0.95, L.accent, 2.2); g.fillStyle = L.text2; g.fillText(l, al === 'center' ? x0 + (i ? 0 : iw) : T.x + iw, y + b.px * (1.0 + i * 1.35)); }); }
      if (b.k === 'spec') { font(g, 600, b.px, PF.sans); g.fillStyle = L.accent; g.textAlign = al; g.fillText(b.lines[0], ax, y + b.px * 1.15); g.textAlign = 'left'; }
      y += b.h;
    }
  } else {
    // back: academic details on one side, every contact route on the other, QR when there is a real destination
    glow(g, W * 0.85, H * 0.1, W * 0.6, glowC, L.dark ? 0.3 : 0.2); if (L.dark) vignette(g, W, H, 0.45);
    // each card keeps its own finish on the back
    if (L.front === 'band') { const bh = 22 * u; g.fillStyle = metal(g, BX, H - bh, W, H, MT); g.fillRect(BX, H - bh * 0.6, BW, bh * 0.6 + sz.bleed); }
    else if (L.front === 'centered') { g.save(); g.strokeStyle = rgba(L.accent, 0.5); g.lineWidth = 1.2 * u; g.strokeRect(S.x * 0.55, S.x * 0.55, W - S.x * 1.1, H - S.x * 1.1); g.restore(); }
    else if (L.front === 'strip') { const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#2B2F37'); gr.addColorStop(1, '#14171C'); g.fillStyle = gr; g.fillRect(BX, BY, S.x * 0.5 - BX, BH); g.fillStyle = metal(g, 0, 0, 0, H, MT); g.fillRect(S.x * 0.5, BY, 3 * u, BH); }
    else if (L.front === 'arch') { g.save(); g.globalAlpha = 0.35; g.lineWidth = 2 * u; g.strokeStyle = metal(g, 0, 0, W, H, MT); const w = H * 0.6; const x = W - S.x * 0.4 - w; const y = H * 0.3; g.beginPath(); g.moveTo(x, H + sz.bleed); g.lineTo(x, y + w / 2); g.arc(x + w / 2, y + w / 2, w / 2, Math.PI, 0); g.lineTo(x + w, H + sz.bleed); g.stroke(); g.restore(); }
    g.save(); for (let i = 0; i < 4; i += 1) { g.strokeStyle = rgba(L.accent, 0.22 - i * 0.045); g.lineWidth = 1.2 * u; g.beginPath(); g.arc(W + sz.bleed * 0.5, H + sz.bleed * 0.5, (vertical ? W : H) * (0.18 + i * 0.07), Math.PI, Math.PI * 1.5); g.stroke(); } g.restore();
    let y = S.y;
    if (C.centre || C.name) { const px = Math.max(minPx, 26 * u); font(g, 700, px, PF.sans); const t = (C.centre || C.name).toUpperCase(); g.fillStyle = metal(g, S.x, 0, S.x + S.w, 0, L.metalText); spaced(g, t, vertical ? W / 2 : S.x, y + px, 0.16 * px, vertical ? 'center' : 'left'); hairline(g, S.x, y + px * 1.75, W - S.x, y + px * 1.75, L.accent, 0.8, 1.4 * u); y += px * 2.4; }
    const det = [];
    if (C.subjects.length && BK.subjects) det.push(['Subjects', C.subjects]);
    if (C.classes && BK.classes) det.push(['Classes', C.classes]);
    if (C.boards.length && BK.boards) det.push(['Boards', C.boards.join(', ')]);
    if (C.medium.length && BK.medium) det.push(['Medium', C.medium.join(', ')]);
    if (C.teach.length && BK.teaching) det.push(['Teaching', C.teach]);
    if (C.exp && BK.exp) det.push(['Experience', C.exp]);
    if (C.timings && BK.timings) det.push(['Timings', C.timings]);
    const con = [];
    if (C.phone && BK.phone) con.push(['phone', C.phone + (C.whatsapp && C.whatsapp === C.phone && BK.whatsapp ? '  (WhatsApp)' : '')]); if (C.whatsapp && BK.whatsapp && (C.whatsapp !== C.phone || !BK.phone)) con.push(['chat', C.whatsapp]);
    if (C.email && BK.email) con.push(['mail', C.email]); if (C.website && BK.website) con.push(['globe', C.website.replace(/^https?:\/\//, '')]); if ((C.address || C.town) && BK.address) con.push(['pin', C.address || C.town]);
    const qr = BK.qr && images && images.qr && (C.qrText || images.qr) ? images.qr : null;
    const areaH = H - S.y - y; const colGap = 40 * u;
    const leftW = vertical ? S.w : S.w * 0.52; const rightX = vertical ? S.x : S.x + leftW + colGap; const rightW = vertical ? S.w : S.w - leftW - colGap;
    const layout = (s) => { // returns heights
      const lpx = Math.max(minPx * 0.86, 21 * u * s); const vpx = Math.max(minPx, 27 * u * s); const cpx = Math.max(minPx, 27 * u * s);
      font(g, 500, vpx, PF.body); const D = det.map(([l, v]) => ({ l, lines: Array.isArray(v) ? listLines(g, v, leftW, 3) : wrapWords(g, v, leftW).slice(0, 3), lpx, vpx })); D.forEach((b) => { b.h = lpx * 1.25 + b.lines.length * vpx * 1.22 + 10 * u * s; });
      font(g, 500, cpx, PF.body); const K = con.map(([ic, v]) => ({ ic, lines: (ic === 'mail' || ic === 'globe') ? [v] : wrapWords(g, v, rightW - cpx * 1.5).slice(0, 2), cpx })); K.forEach((b) => { b.h = b.lines.length * cpx * 1.25 + 12 * u * s; });
      return { D, K, lpx, vpx, cpx };
    };
    let s = 1.3; let LY = layout(s); /* sparse backs use larger text; full ones shrink to the minimum size */ const hsum = (A) => A.reduce((a, b) => a + b.h, 0); const qrS = qr ? Math.min(150 * u, rightW * 0.42) : 0;
    const fits = () => (vertical ? hsum(LY.D) + hsum(LY.K) + qrS + 20 * u <= areaH : hsum(LY.D) <= areaH && hsum(LY.K) + (qr ? 0 : 0) <= areaH);
    while (!fits() && s > 0.8) { s -= 0.04; LY = layout(s); }
    while (!fits() && det.length > 2) { warnings.push('Back: left out ' + det.pop()[0]); LY = layout(s); }
    if (!vertical) y += Math.max(0, (areaH - Math.max(hsum(LY.D), hsum(LY.K) + (qr ? qrS + 16 * u : 0))) * 0.35);
    let yl = y;
    for (const b of LY.D) { font(g, 700, b.lpx, PF.sans); g.fillStyle = L.accent; spaced(g, b.l.toUpperCase(), vertical ? W / 2 : S.x, yl + b.lpx, 0.16 * b.lpx, vertical ? 'center' : 'left'); font(g, 500, b.vpx, PF.body); g.fillStyle = L.text; g.textAlign = vertical ? 'center' : 'left'; b.lines.forEach((l, i) => g.fillText(l, vertical ? W / 2 : S.x, yl + b.lpx * 1.25 + b.vpx * (1.0 + i * 1.22))); g.textAlign = 'left'; yl += b.h; }
    let yr = vertical ? yl + 10 * u : y; if (!vertical) { g.fillStyle = rgba(L.accent, 0.35); g.fillRect(rightX - colGap / 2, y, 1.2 * u, H - S.y - y); }
    for (const b of LY.K) {
      font(g, 500, b.cpx, PF.body); const iw = b.cpx * 1.5; let px = b.cpx; let line = b.lines[0];
      if (b.lines.length === 1) { while (g.measureText(line).width > rightW - iw && px > minPx * 0.92) { px *= 0.96; font(g, 500, px, PF.body); } if (g.measureText(line).width > rightW - iw) { const cut = Math.max(line.indexOf('@'), line.indexOf('/')); b.lines = cut > 0 ? [line.slice(0, cut), line.slice(cut)] : wrapWords(g, line, rightW - iw).slice(0, 2); b.h = b.lines.length * px * 1.25 + 12 * u; } }
      icon(g, b.ic, rightX, yr + px * 0.18, px * 0.95, L.accent, 2.2); g.fillStyle = L.text; b.lines.forEach((l, i) => g.fillText(l, rightX + iw, yr + px * (1.0 + i * 1.25))); yr += b.h;
    }
    if (qr) { const qx = vertical ? (W - qrS) / 2 : W - S.x - qrS; const qy = H - S.y - qrS; if (vertical || qy > yr + 6 * u) { drawQRBox(g, qr, qx, qy, qrS, u, MT); } else warnings.push('Back: QR code left out (not enough room)'); }
  }
  g.restore();
  cropMarks(g, sz, u);
  return { w: sz.w, h: sz.h, trim: { x: off, y: off, w: W, h: H }, slug: sz.slug, mmW: sz.mmW, mmH: sz.mmH, warnings, theme: design.theme, premium: true };
}
// a list wrapped to at most n lines; when it does not fit, the last line ends with "+N more" (nothing is cut silently)
function listLines(g, items, w, n) {
  let lines = wrapItems(g, items, w, ' · '); if (lines.length <= n) return lines.map((l) => l.join(' · '));
  for (let k = items.length - 1; k > 0; k -= 1) { const shown = items.slice(0, k); const more = '+' + (items.length - k) + ' more'; lines = wrapItems(g, [...shown, more], w, ' · '); if (lines.length <= n) return lines.map((l) => l.join(' · ')); }
  return [items[0]];
}
function drawQRBox(g, m0, x, y, size, u, MT = GOLD) {
  const matrix = m0.modules || m0; const n = matrix.length; const q = 3; const cell = size / (n + q * 2);
  g.save(); rr(g, x, y, size, size, 10 * u); g.fillStyle = '#FBF5E8'; g.fill(); g.lineWidth = 2 * u; g.strokeStyle = metal(g, x, y, x + size, y + size, MT); g.stroke(); g.fillStyle = '#16110A';
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (matrix[r][c]) g.fillRect(x + (c + q) * cell, y + (r + q) * cell, cell + 0.4, cell + 0.4);
  g.restore();
}
