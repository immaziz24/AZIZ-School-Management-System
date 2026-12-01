// AZIZ Tuition business cards: 6 designs, front and back, 4 print sizes at 300 DPI with optional 3 mm bleed and crop marks.
// Every word comes from the teacher's saved profile; nothing is invented, and only the public email is ever printed.
import { icon, subjectOf, ensurePosterFonts } from './poster.mjs?v=po-3';
import { drawPremiumCard, isPremiumCard } from './premium.mjs?v=pr-2';

export const CARD_FORMATS = {
  card_in: { label: 'India 90 × 50 mm', mmW: 90, mmH: 50 },
  card_us: { label: 'US 3.5 × 2 in', mmW: 88.9, mmH: 50.8 },
  card_eu: { label: 'Europe 85 × 55 mm', mmW: 85, mmH: 55 },
  card_v: { label: 'Vertical 50 × 90 mm', mmW: 50, mmH: 90 },
};
export const isCardFormat = (k) => Object.prototype.hasOwnProperty.call(CARD_FORMATS, k);
export const DPI = 300; export const BLEED_MM = 3; const SLUG_MM = 6;
export const mmPx = (mm) => Math.round((mm / 25.4) * DPI);

const GOLD = ['#B98A45', '#F4D99B', '#E2BE78', '#C69A52'];
export const BIZCARDS = {
  bc_gold: { n: '09', name: 'Black Gold Executive', collection: 'card', style: 'Matte black, gold foil look', bg: '#0F0E0C', surface: '#1E1B16', accent: '#D8AD62', text: '#FFF3DF', card: true,
    pal: { g: ['#1A1712', '#0F0E0C'], accent: '#D8AD62', text: '#FFF3DF', text2: '#CFC6B8', metal: GOLD, ink: '#17110A', photoBg: '#2A241C' }, fonts: { name: ['Playfair Display', 700], body: 'Manrope' }, front: 'split', mark: 'line' },
  bc_navy: { n: '10', name: 'Royal Navy', collection: 'card', style: 'Deep navy with gold', bg: '#0B1C3F', surface: '#132B5C', accent: '#E7C26A', text: '#FFFFFF', card: true,
    pal: { g: ['#13306A', '#0A1A3A'], accent: '#E7C26A', text: '#FFFFFF', text2: '#C9D5EC', metal: ['#C9A24B', '#F6DC93', '#E7C26A', '#C9A24B'], ink: '#0A1A3A', photoBg: '#1B3A78' }, fonts: { name: ['Montserrat', 800], body: 'Montserrat' }, front: 'band', mark: 'band' },
  bc_ivory: { n: '11', name: 'Minimal Ivory', collection: 'card', style: 'Ivory, black type, quiet', bg: '#F8F4EA', surface: '#ECE4D3', accent: '#9A7440', text: '#1E1B17', card: true, light: true,
    pal: { g: ['#FBF8F1', '#F3EDE0'], accent: '#9A7440', text: '#1E1B17', text2: '#5A5146', metal: ['#9A7440', '#C9A56A', '#B08A50', '#9A7440'], ink: '#FBF8F1', photoBg: '#E8DFCC' }, fonts: { name: ['DM Serif Display', 400], body: 'Manrope' }, front: 'centered', mark: 'line' },
  bc_portrait: { n: '12', name: 'Portrait Signature', collection: 'card', style: 'Your photo fills one side', bg: '#111110', surface: '#24211D', accent: '#D5A34F', text: '#F8EEDB', card: true,
    pal: { g: ['#1B1916', '#0D0C0B'], accent: '#D5A34F', text: '#F8EEDB', text2: '#D3CABA', metal: GOLD, ink: '#1A140C', photoBg: '#2C2721' }, fonts: { name: ['Playfair Display', 700], body: 'Manrope' }, front: 'portrait', mark: 'curve' },
  bc_emerald: { n: '13', name: 'Emerald Classic', collection: 'card', style: 'Emerald and champagne', bg: '#08231D', surface: '#0F3A30', accent: '#D8BC83', text: '#F2F5EE', card: true,
    pal: { g: ['#0E372D', '#061A15'], accent: '#D8BC83', text: '#F2F5EE', text2: '#C9D8D0', metal: GOLD, ink: '#08231D', photoBg: '#14473B' }, fonts: { name: ['Cormorant Garamond', 700], body: 'Manrope' }, front: 'split', mark: 'line' },
  bc_platinum: { n: '14', name: 'Platinum Corporate', collection: 'card', style: 'White and graphite, corporate', bg: '#FFFFFF', surface: '#EEF0F3', accent: '#3B4250', text: '#14171C', card: true, light: true,
    pal: { g: ['#FFFFFF', '#F1F3F6'], accent: '#3B4250', text: '#14171C', text2: '#535B68', metal: ['#8E949C', '#E5E8EC', '#B9BEC6', '#8E949C'], ink: '#FFFFFF', photoBg: '#E3E6EA' }, fonts: { name: ['Inter', 800], body: 'Inter' }, front: 'band', mark: 'bar' },
};
export const isBizCard = (t) => Object.prototype.hasOwnProperty.call(BIZCARDS, t);
export const cardFonts = (t) => { const c = BIZCARDS[t] || BIZCARDS.bc_gold; return [c.fonts.name[0], c.fonts.body]; };
export const ensureCardFonts = (t) => ensurePosterFonts(cardFonts(t));

const SERIF = ['Playfair Display', 'Cormorant Garamond', 'DM Serif Display'];
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => { const c = hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
const font = (g, w, px, fam) => { g.font = w + ' ' + Math.max(1, Math.round(px)) + 'px "' + fam + '", "Noto Sans Bengali", "Noto Sans Devanagari", ' + (SERIF.includes(fam) ? 'Georgia, serif' : 'Arial, sans-serif'); };
const metal = (g, x0, y0, x1, y1, m) => { const l = g.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, m[0]); l.addColorStop(0.4, m[1]); l.addColorStop(0.7, m[2]); l.addColorStop(1, m[3]); return l; };
function rr(g, x, y, w, h, r) { const k = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath(); }
// Largest size (down to min) at which the text fits on one line; null when it does not fit even at min.
function fit(g, text, maxW, px, min, wt, fam) { for (let p = px; p >= min; p -= Math.max(0.5, p * 0.03)) { font(g, wt, p, fam); if (g.measureText(text).width <= maxW) return p; } return null; }
function twoLines(g, text, maxW, px, min, wt, fam) {
  const one = fit(g, text, maxW, px, px * 0.78, wt, fam); if (one) return { px: one, lines: [text] };
  const words = clean(text).split(' ');
  for (let p = px; p >= min; p -= Math.max(0.5, p * 0.03)) { font(g, wt, p, fam); let best = null; let d = Infinity; for (let i = 1; i < words.length; i += 1) { const a = words.slice(0, i).join(' '); const b = words.slice(i).join(' '); const wa = g.measureText(a).width; const wb = g.measureText(b).width; if (wa <= maxW && wb <= maxW && Math.abs(wa - wb) < d) { d = Math.abs(wa - wb); best = [a, b]; } } if (best) return { px: p, lines: best }; }
  const p = fit(g, text, maxW, px, min * 0.6, wt, fam); return p ? { px: p, lines: [text] } : { px: min, lines: [text], cut: true };
}
function wrapItems(g, items, maxW, sep = ' · ') { const lines = []; let cur = ''; for (const it of items) { const t = cur ? cur + sep + it : it; if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = it; } } if (cur) lines.push(cur); return lines; }

export function cardContent(m) {
  const services = (m.services || []).map(clean).filter(Boolean);
  return {
    name: clean(m.name), designation: clean(m.designation), centre: clean(m.centre), quals: (m.quals || []).slice(0, 1).map(clean).join(''),
    phone: clean(m.phone), whatsapp: clean(m.whatsapp), email: clean(m.email), website: clean(m.website), address: [m.loc1, m.loc2].map(clean).filter(Boolean).join(', '),
    subjects: (m.subjects || []).map(clean).filter(Boolean), classes: clean(m.classes), services, qrText: m.qrText || '', logo: !!m.logo,
  };
}

// Size of the image for a format: trim, plus bleed, plus a slug for crop marks.
export function cardSize(format, opt = {}) {
  const f = CARD_FORMATS[format] || CARD_FORMATS.card_in; const tw = mmPx(f.mmW); const th = mmPx(f.mmH);
  const bleed = opt.bleed ? mmPx(BLEED_MM) : 0; const slug = opt.marks ? mmPx(SLUG_MM) : 0;
  return { tw, th, bleed, slug, w: tw + 2 * (bleed + slug), h: th + 2 * (bleed + slug), mmW: f.mmW + 2 * ((opt.bleed ? BLEED_MM : 0) + (opt.marks ? SLUG_MM : 0)), mmH: f.mmH + 2 * ((opt.bleed ? BLEED_MM : 0) + (opt.marks ? SLUG_MM : 0)) };
}

// design: { theme, cardPhoto (bool), bleed, marks }. images: { photo, cutout, logo, qr (matrix), crop }. opts: { format, side: 'front'|'back', scale }.
export function drawBizCard(canvas, model, design, images, opts = {}) {
  const d = design || {}; const key = isBizCard(d.theme) ? d.theme : 'bc_gold'; const T = BIZCARDS[key]; const P = T.pal;
  const sz = cardSize(opts.format, { bleed: !!d.bleed, marks: !!d.marks }); const scale = opts.scale || 1;
  if (isPremiumCard(key)) return drawPremiumCard(canvas, model, d, images, { size: sz, side: opts.side, scale });
  canvas.width = Math.max(1, Math.round(sz.w * scale)); canvas.height = Math.max(1, Math.round(sz.h * scale));
  const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.textBaseline = 'alphabetic';
  const C = cardContent(model); const warnings = [];
  const off = sz.slug + sz.bleed; // trim box starts here
  const W = sz.tw; const H = sz.th; const vert = H > W; const u = Math.min(W, H) / 591; // 591 px = 50 mm at 300 DPI
  const safe = mmPx(4); // text stays 4 mm inside the trim
  if (sz.slug) { g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, sz.w, sz.h); }
  g.save(); g.translate(off, off);
  // background fills the bleed too
  const bx = -sz.bleed; const by = -sz.bleed; const bw = W + 2 * sz.bleed; const bh = H + 2 * sz.bleed;
  const lg = g.createLinearGradient(bx, by, bx + bw, by + bh); lg.addColorStop(0, P.g[0]); lg.addColorStop(1, P.g[1]); g.fillStyle = lg; g.fillRect(bx, by, bw, bh);
  const pic = images && (images.cutout || images.photo) && d.cardPhoto !== false ? { img: images.cutout || images.photo, cutout: !!images.cutout, crop: images.crop } : null;
  const ctx = { g, T, P, C, W, H, u, safe, bleed: sz.bleed, pic, images: images || {}, warnings, vert };
  if (opts.side === 'back') drawBack(ctx); else drawFront(ctx);
  g.restore();
  if (sz.slug) drawMarks(g, sz);
  return { w: sz.w, h: sz.h, trim: { x: off, y: off, w: W, h: H }, slug: sz.slug, mmW: sz.mmW, mmH: sz.mmH, warnings, theme: key };
}

function drawMarks(g, sz) {
  const o = sz.slug + sz.bleed; const L = sz.slug * 0.8; g.strokeStyle = '#000000'; g.lineWidth = 1;
  const xs = [o, o + sz.tw]; const ys = [o, o + sz.th];
  for (const x of xs) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, L); g.moveTo(x, sz.h - L); g.lineTo(x, sz.h); g.stroke(); }
  for (const y of ys) { g.beginPath(); g.moveTo(0, y); g.lineTo(L, y); g.moveTo(sz.w - L, y); g.lineTo(sz.w, y); g.stroke(); }
}

function accentMark(ctx, x, y, w) { const { g, T, P, u } = ctx; if (T.mark === 'bar') { g.fillStyle = P.accent; g.fillRect(x, y, 70 * u, 5 * u); return; } g.fillStyle = metal(g, x, y, x + w, y, P.metal); g.fillRect(x, y, w, 2.5 * u); }

function portraitInto(ctx, box, shape) {
  const { g, P, pic, u, T } = ctx; if (!pic) return false; const img = pic.img; const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height;
  g.save();
  if (shape === 'circle') { const r = Math.min(box.w, box.h) / 2; const cx = box.x + box.w / 2; const cy = box.y + box.h / 2; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = P.photoBg; g.fill(); g.clip(); }
  else { g.beginPath(); g.rect(box.x, box.y, box.w, box.h); g.clip(); if (pic.cutout) { const R = Math.min(box.w * 0.5, box.h * 0.45); const gx = box.x + box.w / 2; const gy = box.y + box.h * 0.36; const rg = g.createRadialGradient(gx, gy, 0, gx, gy, R); rg.addColorStop(0, rgba(P.accent, T.light ? 0.22 : 0.2)); rg.addColorStop(1, rgba(P.accent, 0)); g.fillStyle = rg; g.beginPath(); g.arc(gx, gy, R, 0, Math.PI * 2); g.fill(); } }
  if (pic.cutout) {
    const s = subjectOf(img) || { top: 0.05, headH: 0.2, headCx: 0.5, bottom: 1, headW: 0.3 };
    const span = shape === 'circle' ? 2.5 : 3.6; const top = s.top * ih; const winH = s.headH * ih * span; const sc = (box.h * (shape === 'circle' ? 1.02 : 1.0)) / winH;
    let sc2 = sc; const bottomPx = (s.bottom || 1) * ih; if (shape !== 'circle' && (bottomPx - top) * sc2 < box.h * 0.94) sc2 = (box.h * 0.94) / (bottomPx - top); // short photos: grow until the person reaches the bottom edge
    const x = box.x + box.w / 2 - s.headCx * iw * sc2; const y = box.y + box.h * (shape === 'circle' ? 0.1 : 0.06) - top * sc2;
    g.shadowColor = T.light ? 'rgba(0,0,0,.18)' : 'rgba(0,0,0,.45)'; g.shadowBlur = 16 * u; g.drawImage(img, x, y, iw * sc2, ih * sc2); g.shadowColor = 'transparent';
  } else {
    const c = { z: 1, cx: 0.5, cy: 0.38, ...(pic.crop || {}) }; const k = Math.max(box.w / iw, box.h / ih) * Math.max(1, c.z || 1); const vw = box.w / k; const vh = box.h / k;
    const sx = Math.min(Math.max(0, c.cx * iw - vw / 2), Math.max(0, iw - vw)); const sy = Math.min(Math.max(0, (c.cy == null ? 0.38 : c.cy) * ih - vh / 2), Math.max(0, ih - vh));
    g.drawImage(img, sx, sy, vw, vh, box.x, box.y, box.w, box.h);
  }
  g.restore();
  if (shape === 'circle') { const r = Math.min(box.w, box.h) / 2; g.save(); g.strokeStyle = metal(g, box.x, box.y, box.x + box.w, box.y + box.h, P.metal); g.lineWidth = 4 * u; g.beginPath(); g.arc(box.x + box.w / 2, box.y + box.h / 2, r - 2 * u, 0, Math.PI * 2); g.stroke(); g.restore(); }
  return true;
}

function logoInto(ctx, x, y, size, alignRight) {
  const { g, images, C } = ctx; const L = images.logo; if (!L || !C.logo) return 0; const iw = L.naturalWidth || L.width; const ih = L.naturalHeight || L.height; const k = Math.min(size / iw, size / ih); const w = iw * k;
  g.drawImage(L, alignRight ? x - w : x, y + (size - ih * k) / 2, w, ih * k); return w;
}

// name, designation, centre and phone, top-aligned inside a column
function identity(ctx, x, y, w, h, align, dry) {
  const { g, T, P, C, u, warnings } = ctx; const body = T.fonts.body; const [nf, nw] = T.fonts.name; const cx = align === 'center' ? x + w / 2 : x;
  const parts = [];
  if (C.centre) { const p = fit(g, C.centre.toUpperCase(), w, 22 * u, 13 * u, 700, body); if (p) parts.push({ h: p * 1.7, draw(yy) { font(g, 700, p, body); g.letterSpacing = (p * 0.14) + 'px'; g.fillStyle = P.accent; g.textAlign = align; g.fillText(C.centre.toUpperCase(), align === 'center' ? cx + p * 0.07 : cx, yy + p); g.letterSpacing = '0px'; } }); else warnings.push('The centre name is too long for this card and was left off.'); }
  if (C.name) { const t = twoLines(g, C.name, w, 66 * u, 34 * u, nw, nf); if (t.cut) warnings.push('The name is too long for this card size.'); parts.push({ h: t.lines.length * t.px * 1.08 + 6 * u, draw(yy) { font(g, nw, t.px, nf); g.fillStyle = P.text; g.textAlign = align; t.lines.forEach((l, i) => g.fillText(l, cx, yy + t.px * (0.86 + i * 1.06))); } }); }
  if (C.designation) { const p = fit(g, C.designation, w, 26 * u, 16 * u, 500, body); const txt = p ? [C.designation] : null; if (txt) parts.push({ h: p * 1.5, draw(yy) { font(g, 500, p, body); g.fillStyle = P.text2; g.textAlign = align; g.fillText(C.designation, cx, yy + p * 1.05); } }); }
  if (C.quals) { const p = fit(g, C.quals, w, 21 * u, 14 * u, 500, body); if (p) parts.push({ h: p * 1.45, draw(yy) { font(g, 500, p, body); g.fillStyle = P.text2; g.textAlign = align; g.fillText(C.quals, cx, yy + p); } }); }
  parts.push({ h: 22 * u, draw(yy) { const lw = Math.min(w, 220 * u); accentMark(ctx, align === 'center' ? cx - lw / 2 : cx, yy + 9 * u, lw); } });
  if (C.phone) { const p = fit(g, C.phone, w - 44 * u, 40 * u, 24 * u, 800, body) || 24 * u; parts.push({ h: p * 1.45, draw(yy) { font(g, 800, p, body); const tw = g.measureText(C.phone).width + p * 1.15; const sx = align === 'center' ? cx - tw / 2 : cx; icon(g, 'phone', sx, yy + p * 0.12, p * 0.9, P.accent, 2.2); g.fillStyle = P.text; g.textAlign = 'left'; g.fillText(C.phone, sx + p * 1.15, yy + p * 0.92); } }); }
  const total = parts.reduce((a, b) => a + b.h, 0); const gap = Math.max(0, Math.min(14 * u, (h - total) / Math.max(1, parts.length - 1))); const tot2 = total + gap * (parts.length - 1);
  if (dry) return total + Math.min(14 * u, gap || 14 * u) * (parts.length - 1);
  if (tot2 > h + 1) warnings.push('Some text is tight on this card size; check the preview.');
  let yy = y + Math.max(0, (h - tot2) / 2); for (const p of parts) { p.draw(yy); yy += p.h + gap; } g.textAlign = 'left';
}

function drawFront(ctx) {
  const { g, T, P, W, H, u, safe, bleed, pic, vert } = ctx; const style = T.front;
  if (vert) { // vertical card: logo/centre, photo, identity
    let y = safe + 6 * u; const lw = logoInto(ctx, W / 2 - 40 * u, y, 80 * u); y += lw ? 92 * u : 0;
    const r = pic ? W * 0.56 : 0; const idH = identity(ctx, safe, 0, W - 2 * safe, H, 'center', true) || 0; const group = r + (r ? 34 * u : 0) + idH;
    y = Math.max(y, y + (H - safe - y - group) / 2);
    if (pic) { portraitInto(ctx, { x: W / 2 - r / 2, y, w: r, h: r }, 'circle'); y += r + 34 * u; }
    identity(ctx, safe, y, W - 2 * safe, idH + 2, 'center'); return;
  }
  if (!pic) {
    if (style === 'band') { g.fillStyle = metal(g, 0, 0, W, 0, P.metal); g.fillRect(-bleed, H - 26 * u, W + 2 * bleed, 26 * u + bleed); }
    const lw = logoInto(ctx, W / 2 - 45 * u, safe + 4 * u, 90 * u); const top = safe + (lw ? 100 * u : 10 * u);
    if (style === 'centered') { g.strokeStyle = rgba(P.accent, 0.6); g.lineWidth = 1.5 * u; g.strokeRect(mmPx(2.5), mmPx(2.5), W - 2 * mmPx(2.5), H - 2 * mmPx(2.5)); }
    identity(ctx, safe + 20 * u, top, W - 2 * safe - 40 * u, H - top - safe - (style === 'band' ? 26 * u : 0), 'center'); return;
  }
  if (style === 'portrait') {
    const pw = W * 0.42; portraitInto(ctx, { x: -bleed, y: -bleed, w: pw + bleed, h: H + 2 * bleed }, 'rect');
    // soft blend from the photo into the card, then a gold curve
    const fade = g.createLinearGradient(pw - 90 * u, 0, pw, 0); fade.addColorStop(0, rgba(P.g[1], 0)); fade.addColorStop(1, rgba(P.g[1], 1)); g.fillStyle = fade; g.fillRect(pw - 90 * u, -bleed, 90 * u, H + 2 * bleed);
    g.save(); g.strokeStyle = metal(g, pw, 0, pw, H, P.metal); g.lineWidth = 4 * u; g.beginPath(); g.moveTo(pw + 10 * u, -bleed); g.bezierCurveTo(pw - 40 * u, H * 0.35, pw + 40 * u, H * 0.7, pw - 6 * u, H + bleed); g.stroke(); g.restore();
    logoInto(ctx, W - safe, safe, 64 * u, true);
    identity(ctx, pw + 46 * u, safe, W - pw - 46 * u - safe, H - 2 * safe, 'left'); return;
  }
  if (style === 'band') {
    const bw = W * 0.36; g.fillStyle = rgba(P.accent, ctx.T.light ? 0.08 : 0.1); g.fillRect(-bleed, -bleed, bw + bleed, H + 2 * bleed);
    g.fillStyle = metal(g, bw, 0, bw, H, P.metal); g.fillRect(bw, -bleed, 5 * u, H + 2 * bleed);
    const r = Math.min(bw - 50 * u, H - 2 * safe - 20 * u); portraitInto(ctx, { x: bw / 2 - r / 2, y: H / 2 - r / 2, w: r, h: r }, 'circle');
    logoInto(ctx, W - safe, safe, 60 * u, true);
    identity(ctx, bw + 40 * u, safe, W - bw - 40 * u - safe, H - 2 * safe, 'left'); return;
  }
  if (style === 'centered') { g.strokeStyle = rgba(P.accent, 0.6); g.lineWidth = 1.5 * u; g.strokeRect(mmPx(2.5), mmPx(2.5), W - 2 * mmPx(2.5), H - 2 * mmPx(2.5)); }
  // split: cut-out or round photo on the left, gold divider, identity right
  const pw = W * 0.38; const r = Math.min(pw - 40 * u, H - 2 * safe);
  if (pic.cutout && style !== 'centered') portraitInto(ctx, { x: 0, y: 0, w: pw, h: H }, 'rect'); else portraitInto(ctx, { x: pw / 2 - r / 2, y: H / 2 - r / 2, w: r, h: r }, 'circle');
  if (style !== 'centered') { g.save(); g.strokeStyle = metal(g, pw, 0, pw + 40 * u, H, P.metal); g.lineWidth = 3.5 * u; g.beginPath(); g.moveTo(pw + 26 * u, -bleed); g.lineTo(pw - 6 * u, H + bleed); g.stroke(); g.restore(); }
  logoInto(ctx, W - safe, safe, 60 * u, true);
  identity(ctx, pw + 46 * u, safe, W - pw - 46 * u - safe, H - 2 * safe, 'left');
}

function drawBack(ctx) {
  const { g, T, P, C, W, H, u, safe, bleed, images, warnings, vert } = ctx; const body = T.fonts.body;
  // header strip with the centre (or teacher) name
  const head = C.centre || C.name; const hh = 74 * u;
  g.fillStyle = T.light ? rgba(P.accent, 0.1) : 'rgba(255,255,255,0.05)'; g.fillRect(-bleed, -bleed, W + 2 * bleed, hh + bleed);
  g.fillStyle = metal(g, 0, 0, W, 0, P.metal); g.fillRect(-bleed, hh, W + 2 * bleed, 3 * u);
  const lw = logoInto(ctx, safe, (hh - 50 * u) / 2, 50 * u);
  if (head) { const p = fit(g, head, W - 2 * safe - (lw ? lw + 16 * u : 0), 30 * u, 16 * u, 700, T.fonts.name[0]) || 16 * u; font(g, 700, p, T.fonts.name[0]); g.fillStyle = P.text; g.fillText(head, safe + (lw ? lw + 16 * u : 0), hh / 2 + p * 0.36); }
  const qr = images.qr && C.qrText ? images.qr : null;
  const top = hh + 22 * u; const bottom = H - safe;
  const qs = qr ? Math.min(150 * u, (vert ? W * 0.42 : (bottom - top))) : 0;
  const avail = W - 2 * safe - (qs ? qs + 26 * u : 0) - 30 * u; const colW = vert ? W - 2 * safe : avail * 0.42; const colR = vert ? colW : avail * 0.58;
  const left = []; const right = [];
  const sec = (label, lines) => ({ label, lines });
  if (C.subjects.length) left.push(sec('SUBJECTS', C.subjects));
  if (C.classes) left.push(sec('CLASSES', [C.classes]));
  if (C.services.length) left.push(sec('SERVICES', C.services));
  const contact = [];
  if (C.phone) contact.push(['phone', C.phone]);
  if (C.whatsapp && C.whatsapp !== C.phone) contact.push(['chat', C.whatsapp]);
  if (C.email) contact.push(['mail', C.email]);
  if (C.website) contact.push(['globe', C.website.replace(/^https?:\/\//, '')]);
  if (C.address) contact.push(['pin', C.address]);
  const room = bottom - top - (vert && qs ? qs + 14 * u : 0);
  const sum = (a) => a.reduce((x, y) => x + y.h, 0);
  const clip1 = (t, w, wt, px) => { font(g, wt, px, body); let x = t; while (g.measureText(x).width > w && x.length > 4) x = x.slice(0, -2) + '…'; return x; };
  let fs; let ls; let L; let R;
  const measure = (f) => {
    fs = f; ls = fs * 1.34;
    L = left.map((s) => { font(g, 500, fs, body); const lines = s.lines.length > 1 || s.label === 'SUBJECTS' ? wrapItems(g, s.lines, colW) : wrapTxt(g, s.lines[0], colW); return { ...s, wrapped: lines, h: fs * 1.25 + lines.length * ls + 10 * u }; });
    R = contact.map(([ic, t]) => { const wt = ic === 'phone' ? 800 : 600; let px = fs * (ic === 'phone' ? 1.08 : 1); const mw = colR - fs * 1.5; font(g, wt, px, body);
      if (ic === 'pin') { const lines = wrapTxt(g, t, mw).slice(0, 2); return { ic, lines, px, h: lines.length * ls + 6 * u }; }
      while (g.measureText(t).width > mw && px > fs * 0.78) { px -= 0.5 * u; font(g, wt, px, body); }
      if (g.measureText(t).width <= mw) return { ic, lines: [t], px, h: ls + 6 * u };
      const cut = Math.max(t.indexOf('@'), t.indexOf('/')); const lines = cut > 0 ? [t.slice(0, cut), t.slice(cut)].map((x) => clip1(x, mw, wt, px)) : [clip1(t, mw, wt, px)]; return { ic, lines, px, h: lines.length * ls + 6 * u }; });
    return vert ? sum(L) + sum(R) + 14 * u <= room : sum(L) <= room && sum(R) <= room;
  };
  let ok = false; for (let f = 27 * u; f >= 17 * u; f -= 0.5 * u) if (measure(f)) { ok = true; break; }
  if (!ok) {
    if (vert) { while (sum(L) + sum(R) + 14 * u > room && L.length) { warnings.push('Left off the back to fit: ' + L[L.length - 1].label.toLowerCase() + '.'); L = L.slice(0, -1); } }
    else { while (sum(L) > room && L.length) { warnings.push('Left off the back to fit: ' + L[L.length - 1].label.toLowerCase() + '.'); L = L.slice(0, -1); } while (sum(R) > room && R.length > 1) R = R.slice(0, -1); }
  }
  const drawSec = (s, x, y) => { font(g, 800, fs * 0.72, body); g.letterSpacing = (fs * 0.12) + 'px'; g.fillStyle = P.accent; g.fillText(s.label, x, y + fs * 0.8); g.letterSpacing = '0px'; font(g, 500, fs, body); g.fillStyle = P.text; s.wrapped.forEach((l, i) => g.fillText(l, x, y + fs * 1.25 + (i + 0.8) * ls)); };
  const drawCon = (c, x, y) => { icon(g, c.ic, x, y + ls * 0.12, fs * 0.95, P.accent, 2); font(g, c.ic === 'phone' ? 800 : 600, c.px || fs, body); g.fillStyle = P.text; c.lines.forEach((l, i) => g.fillText(l, x + fs * 1.5, y + (i + 0.8) * ls)); };
  if (vert) {
    let y = top; for (const s of L) { drawSec(s, safe, y); y += s.h; } y += 8 * u; for (const c of R) { drawCon(c, safe, y); y += c.h; }
    if (qs) drawQR(g, qr, W / 2 - qs / 2, bottom - qs, qs);
  } else {
    const spareL = Math.max(0, room - sum(L)); let y = top + Math.min(spareL / 2, 20 * u); for (const s of L) { drawSec(s, safe, y); y += s.h; }
    const x2 = safe + colW + 30 * u; const spareR = Math.max(0, room - sum(R)); y = top + Math.min(spareR / 2, 30 * u); for (const c of R) { drawCon(c, x2, y); y += c.h; }
    if (qs) { drawQR(g, qr, W - safe - qs, top + (room - qs) / 2, qs); font(g, 600, 14 * u, body); g.fillStyle = P.text2; g.textAlign = 'center'; g.fillText('Scan', W - safe - qs / 2, Math.min(H - mmPx(2), top + (room + qs) / 2 + 18 * u)); g.textAlign = 'left'; }
  }
  if (!L.length && !R.length) warnings.push('There are no details for the back of the card yet. Add subjects, classes or contact details.');
}
function wrapTxt(g, text, maxW) { const words = clean(text).split(' '); const out = []; let cur = ''; for (const w of words) { const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW || !cur) cur = t; else { out.push(cur); cur = w; } } if (cur) out.push(cur); return out; }
function drawQR(g, m0, x, y, size) { const m = m0 && m0.modules ? m0.modules : m0; const n = m.length; const q = 4; const cell = size / (n + q * 2); g.fillStyle = '#FFFFFF'; rr(g, x, y, size, size, size * 0.05); g.fill(); g.fillStyle = '#111111'; for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (m[r][c]) g.fillRect(x + (c + q) * cell, y + (r + q) * cell, cell + 0.4, cell + 0.4); }

// ---------- PDF with one or more pages, each page exactly the card's physical size ----------
// pages: [{ jpeg: Uint8Array, w, h (pixels), mmW, mmH }]
export function pagesToPdf(pages) {
  const enc = new TextEncoder(); const parts = []; const offsets = []; let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offsets[n] = len; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length; const kids = pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ');
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push('<< /Type /Pages /Kids [' + kids + '] /Count ' + n + ' >>'));
  pages.forEach((p, i) => {
    const W = Math.round((p.mmW / 25.4) * 72 * 1000) / 1000; const H = Math.round((p.mmH / 25.4) * 72 * 1000) / 1000; const base = 3 + i * 3;
    // trimMm / bleedMm: distance from the page edge to the finished card and to the bleed edge, so print software knows where to cut
    const pt = (mm) => Math.round(((mm || 0) / 25.4) * 72 * 1000) / 1000; const box = (mm) => { const o = pt(mm); return '[' + o + ' ' + o + ' ' + Math.round((W - o) * 1000) / 1000 + ' ' + Math.round((H - o) * 1000) / 1000 + ']'; };
    obj(base, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /BleedBox ' + box(p.bleedMm) + ' /TrimBox ' + box(p.trimMm) + ' /Resources << /XObject << /Im0 ' + (base + 1) + ' 0 R >> >> /Contents ' + (base + 2) + ' 0 R >>'));
    obj(base + 1, () => { push('<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\nstream\n'); push(p.jpeg); push('\nendstream'); });
    const content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q'; obj(base + 2, () => push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
  });
  const total = 3 + n * 3; const xref = len; push('xref\n0 ' + total + '\n0000000000 65535 f \n'); for (let i = 1; i < total; i += 1) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  const out = new Uint8Array(len); let q = 0; for (const b of parts) { out.set(b, q); q += b.length; } return out;
}
