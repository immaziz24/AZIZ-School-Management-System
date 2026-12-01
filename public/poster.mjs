// AZIZ Tuition poster engine (V2). Configuration-driven: every template is a set of layers, palette, fonts and component styles,
// and every format has its own composition (tall, story or wide), not a stretched copy. Drawn on a canvas at the real export size,
// so the preview and the downloaded file are the same picture. Every word comes from the teacher's saved profile; empty fields are left out.

// ---------- collections and templates ----------
export const COLLECTIONS = [
  { id: 'promo', name: 'Promotional Posters' },
  { id: 'card', name: 'Business Cards' },
  { id: 'profile', name: 'Profile Cards' },
  { id: 'admission', name: 'Admission Posters' },
];
const GOLD = ['#B98A45', '#F4D99B', '#E2BE78', '#C69A52'];
const SILVER = ['#8E949C', '#F1F3F6', '#C9CED6', '#9BA1AA'];
const ROSE = ['#B07A62', '#F6D5C3', '#E3AE94', '#B98470'];
export const POSTERS = {
  imperial: { n: '01', name: 'Imperial Gold', collection: 'promo', style: 'Obsidian black, diagonal gold divider', bg: '#100E0C', surface: '#211A14', accent: '#D8AD62', text: '#FFF3DF', poster: true,
    pal: { g: ['#1B140E', '#100E0C', '#1C150F'], accent: '#D8AD62', light: '#F4D99B', text: '#FFF3DF', text2: '#D8D3CB', ink: '#17110A', metal: GOLD, spot: [255, 214, 150] },
    fonts: { title: ['Manrope', 800], name: ['Manrope', 800], body: 'Manrope' }, divider: 'diagonal', info: 'rows', banner: 'slant', deco: 'rays', desigCase: 'upper' },
  signature: { n: '02', name: 'Signature Luxury', collection: 'promo', style: 'Charcoal, curved gold divider, serif', bg: '#111110', surface: '#24211D', accent: '#D5A34F', text: '#F8EEDB', poster: true,
    pal: { g: ['#181614', '#111110', '#0B0B0A'], accent: '#D5A34F', light: '#F1CF89', text: '#F8EEDB', text2: '#D8D0C2', ink: '#1A140C', metal: GOLD, spot: [255, 222, 170] },
    fonts: { title: ['Playfair Display', 700], name: ['Playfair Display', 700], body: 'Manrope' }, divider: 'curve', info: 'pills', banner: 'pill', deco: 'curves', eyebrow: 'MEET YOUR EDUCATOR', desigItalic: true },
  royal: { n: '03', name: 'Royal Blue', collection: 'promo', style: 'Royal blue and yellow', bg: '#062957', surface: '#041B3C', accent: '#FBCB43', text: '#FFFFFF', poster: true,
    pal: { g: ['#0B3878', '#062957', '#03183A'], accent: '#FBCB43', light: '#FFE08A', text: '#FFFFFF', text2: '#E3ECF8', ink: '#041B3C', metal: ['#F5B91E', '#FFE08A', '#FBCB43', '#F2B417'], spot: [90, 150, 235] },
    fonts: { title: ['Manrope', 800], name: ['Manrope', 800], body: 'Manrope' }, divider: 'none', info: 'bullets', banner: 'full', deco: 'stripes', titleUpper: true, nameAccent: true },
  emerald_p: { n: '04', name: 'Emerald Prestige', collection: 'promo', style: 'Emerald and champagne gold, serif', bg: '#061C18', surface: '#174638', accent: '#D8BC83', text: '#F2F5EE', poster: true,
    pal: { g: ['#0D3329', '#08231D', '#03120F'], accent: '#D8BC83', light: '#F0DDB0', text: '#F2F5EE', text2: '#CFDCD5', ink: '#0B1F19', metal: GOLD, spot: [190, 235, 205] },
    fonts: { title: ['Cormorant Garamond', 700], name: ['Cormorant Garamond', 700], body: 'Manrope' }, divider: 'curve', info: 'list', banner: 'pill', deco: 'curves', eyebrow: 'YOUR TEACHER', desigItalic: true },
  burgundy_p: { n: '05', name: 'Burgundy Elite', collection: 'promo', style: 'Wine gradients, rose-gold accents', bg: '#230D18', surface: '#582639', accent: '#E6B89C', text: '#FFF5ED', poster: true,
    pal: { g: ['#4A1729', '#2A0E1B', '#13050B'], accent: '#E6B89C', light: '#F6D5C3', text: '#FFF5ED', text2: '#EBD3CB', ink: '#2A0E1B', metal: ROSE, spot: [255, 190, 170] },
    fonts: { title: ['Playfair Display', 700], name: ['DM Serif Display', 400], body: 'Manrope' }, divider: 'arc', info: 'list', banner: 'bar', deco: 'rings', desigItalic: true },
  ivory_p: { n: '06', name: 'Ivory Signature', collection: 'promo', style: 'Warm ivory, black type, restrained gold', bg: '#F9F5EA', surface: '#E4DAC8', accent: '#9A7440', text: '#1E1B17', poster: true, light: true,
    pal: { g: ['#FFFCF5', '#F7F0E2', '#ECE1CB'], accent: '#9A7440', light: '#C9A56A', text: '#1E1B17', text2: '#5A5146', ink: '#FBF6EA', metal: ['#1E1B17', '#3A332B', '#2A251F', '#1E1B17'], spot: [255, 235, 200] },
    fonts: { title: ['DM Serif Display', 400], name: ['DM Serif Display', 400], body: 'Manrope' }, divider: 'none', info: 'list', banner: 'bar', deco: 'frame', desigCase: 'upper' },
  midnight_p: { n: '07', name: 'Midnight Platinum', collection: 'promo', style: 'Midnight navy, platinum accents', bg: '#071222', surface: '#172D4C', accent: '#C8CDD6', text: '#F4F6FA', poster: true,
    pal: { g: ['#10203E', '#081427', '#030912'], accent: '#C8CDD6', light: '#F1F3F6', text: '#F4F6FA', text2: '#C9D2E0', ink: '#0A1426', metal: SILVER, spot: [160, 190, 255] },
    fonts: { title: ['Montserrat', 800], name: ['Montserrat', 800], body: 'Montserrat' }, divider: 'diagonal', info: 'rows', banner: 'slant', deco: 'rays', desigCase: 'upper' },
  obsidian_exec: { n: '08', name: 'Obsidian Executive', collection: 'promo', style: 'Matte black, bold white type', bg: '#0E0F11', surface: '#1E2024', accent: '#FFFFFF', text: '#FFFFFF', poster: true,
    pal: { g: ['#1B1C20', '#0F1012', '#060607'], accent: '#E8E8E8', light: '#FFFFFF', text: '#FFFFFF', text2: '#B9BDC4', ink: '#0F1012', metal: ['#DADDE2', '#FFFFFF', '#EDEFF2', '#D2D5DA'], spot: [210, 220, 235] },
    fonts: { title: ['Outfit', 800], name: ['Outfit', 800], body: 'Outfit' }, divider: 'none', info: 'rows', banner: 'bar', deco: 'geo', desigCase: 'upper' },
  // Collection C: profile cards
  glass: { n: '15', name: 'Modern Glass', collection: 'profile', style: 'Dark glass panels, soft gradients', bg: '#0F1528', surface: '#1B2440', accent: '#9CC0FF', text: '#F3F6FF', poster: true,
    pal: { g: ['#18223F', '#0E1428', '#080B17'], accent: '#9CC0FF', light: '#D6E4FF', text: '#F3F6FF', text2: '#BFCBE6', ink: '#0B1022', metal: ['#7FA6F5', '#D6E4FF', '#A9C5FF', '#86AAF3'], spot: [120, 160, 255] },
    fonts: { title: ['Outfit', 700], name: ['Outfit', 800], body: 'Outfit' }, divider: 'glass', info: 'list', banner: 'pill', deco: 'blobs' },
  editorial: { n: '16', name: 'Editorial Profile', collection: 'profile', style: 'Magazine portrait, elegant serif', bg: '#F1ECE4', surface: '#E2DACB', accent: '#8C6A3B', text: '#151515', poster: true, light: true,
    pal: { g: ['#F6F2EB', '#EFE9DF', '#E3DACB'], accent: '#8C6A3B', light: '#B8935A', text: '#151515', text2: '#4A4540', ink: '#F6F2EB', metal: ['#151515', '#2C2A27', '#1F1E1C', '#151515'], spot: [255, 245, 225] },
    fonts: { title: ['Playfair Display', 600], name: ['Playfair Display', 700], body: 'Inter' }, divider: 'none', info: 'list', banner: 'bar', deco: 'lines', desigItalic: true, bigPortrait: true },
  minimal: { n: '17', name: 'Minimal Professional', collection: 'profile', style: 'Clean white, calm accent', bg: '#FFFFFF', surface: '#F1F3F5', accent: '#0F766E', text: '#111827', poster: true, light: true,
    pal: { g: ['#FFFFFF', '#F7F8F8', '#EEF1F1'], accent: '#0F766E', light: '#14B8A6', text: '#111827', text2: '#4B5563', ink: '#FFFFFF', metal: ['#0F766E', '#14B8A6', '#0F766E', '#0D6B63'], spot: [200, 240, 235] },
    fonts: { title: ['Inter', 700], name: ['Inter', 800], body: 'Inter' }, divider: 'none', info: 'list', banner: 'bar', deco: 'none' },
  // Collection D: admission and marketing
  admissions: { n: '18', name: 'Admissions Open', collection: 'admission', style: 'Bold crimson and gold, shows your admission status', bg: '#5A0A14', surface: '#7A0E1A', accent: '#FFD54A', text: '#FFFFFF', poster: true,
    pal: { g: ['#8A1020', '#5A0A14', '#2A0408'], accent: '#FFD54A', light: '#FFE68A', text: '#FFFFFF', text2: '#F5DADA', ink: '#3A060C', metal: ['#F2B417', '#FFE68A', '#FFD54A', '#F2B417'], spot: [255, 140, 120] },
    fonts: { title: ['Montserrat', 800], name: ['Montserrat', 800], body: 'Montserrat' }, divider: 'none', info: 'bullets', banner: 'full', deco: 'stripes', titleUpper: true, nameAccent: true, headline: 'admission' },
  home: { n: '19', name: 'Home Tuition', collection: 'admission', style: 'For teachers who offer home tuition', bg: '#0B463F', surface: '#0F5B52', accent: '#FFC857', text: '#FFFFFF', poster: true,
    pal: { g: ['#11665B', '#0B463F', '#052622'], accent: '#FFC857', light: '#FFE19A', text: '#FFFFFF', text2: '#D7EDE9', ink: '#06302B', metal: ['#F2B02E', '#FFE19A', '#FFC857', '#F2B02E'], spot: [140, 235, 215] },
    fonts: { title: ['Outfit', 800], name: ['Outfit', 800], body: 'Outfit' }, divider: 'none', info: 'bullets', banner: 'full', deco: 'stripes', titleUpper: true, nameAccent: true, headline: 'home' },
  batch: { n: '20', name: 'New Batch Launch', collection: 'admission', style: 'Announces your new batch', bg: '#1C1140', surface: '#2B1B5A', accent: '#FFA94D', text: '#FFFFFF', poster: true,
    pal: { g: ['#33206B', '#1C1140', '#0C0722'], accent: '#FFA94D', light: '#FFD3A1', text: '#FFFFFF', text2: '#DCD3F2', ink: '#1C1140', metal: ['#F28C28', '#FFD3A1', '#FFA94D', '#F28C28'], spot: [180, 150, 255] },
    fonts: { title: ['Outfit', 800], name: ['Outfit', 800], body: 'Outfit' }, divider: 'none', info: 'bullets', banner: 'full', deco: 'rings', titleUpper: true, nameAccent: true, headline: 'batch' },
};
export const isPoster = (theme) => Object.prototype.hasOwnProperty.call(POSTERS, theme);
export const POSTER_FORMATS = ['square', 'portrait34', 'portrait', 'story', 'landscape', 'l32', 'l43', 'banner', 'a4', 'a4l'];
export const CROP_MODES = [['auto', 'Automatic'], ['head', 'Head and shoulders'], ['chest', 'Chest up'], ['waist', 'Waist up'], ['three', 'Three-quarter'], ['full', 'Full body']];
export const FONT_CHOICES = ['Playfair Display', 'Cormorant Garamond', 'DM Serif Display', 'Manrope', 'Montserrat', 'Inter', 'Outfit'];

// ---------- fonts ----------
const FONT_CSS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&family=DM+Serif+Display&family=Inter:wght@400;500;600;700;800&family=Manrope:wght@400;500;600;700;800&family=Montserrat:wght@500;600;700;800&family=Noto+Sans+Bengali:wght@500;600;700&family=Noto+Sans+Devanagari:wght@500;600;700&family=Outfit:wght@500;600;700;800&family=Playfair+Display:wght@600;700&display=swap';
export async function ensurePosterFonts(families) {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
  if (!document.querySelector('link[data-poster-fonts]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONT_CSS; l.setAttribute('data-poster-fonts', '1'); document.head.append(l); }
  const list = families && families.length ? families : ['Manrope', 'Playfair Display'];
  const jobs = []; for (const f of list) for (const w of [500, 700, 800]) jobs.push('' + w + ' 40px "' + f + '"');
  jobs.push('600 40px "Noto Sans Bengali"', '600 40px "Noto Sans Devanagari"');
  try { await Promise.race([Promise.all(jobs.map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 6000))]); } catch { /* fallback fonts are used */ }
}
export const fontsOf = (theme, design) => { const t = POSTERS[theme] || POSTERS.imperial; const d = design || {}; return [...new Set([d.headFont || t.fonts.name[0], d.headFont || t.fonts.title[0], d.bodyFont || t.fonts.body])]; };
const SERIFS = ['Playfair Display', 'Cormorant Garamond', 'DM Serif Display'];
const stack = (f) => '"' + f + '", "Noto Sans Bengali", "Noto Sans Devanagari", ' + (SERIFS.includes(f) ? 'Georgia, serif' : '"Segoe UI", Arial, sans-serif');

// ---------- helpers ----------
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const hexRgb = (h) => { const n = parseInt(String(h).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (h, a) => { const c = Array.isArray(h) ? h : hexRgb(h); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
const HEX = /^#[0-9a-fA-F]{6}$/;
function setFont(g, w, px, fam, italic) { g.font = (italic ? 'italic ' : '') + w + ' ' + Math.max(1, Math.round(px)) + 'px ' + stack(fam); }
function rr(g, x, y, w, h, r) { const k = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath(); }
const KEEP = /\b(Class|KG|Std|Grade|Classes|Year|LKG|UKG)\s+(\d)/gi;
function wrap(g, text, maxW) {
  const words = clean(text).replace(KEEP, '$1 $2').split(' ').filter(Boolean); const lines = []; let cur = '';
  for (const w0 of words) {
    let w = w0;
    while (g.measureText(w).width > maxW && w.length > 1) { let k = w.length - 1; while (k > 1 && g.measureText(w.slice(0, k)).width > maxW) k -= 1; if (cur) { lines.push(cur); cur = ''; } lines.push(w.slice(0, k)); w = w.slice(k); }
    const t = cur ? cur + ' ' + w : w; if (g.measureText(t).width <= maxW) cur = t; else { if (cur) lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur); return lines;
}
// Lists (subjects) wrap between items, never inside one, and a line never starts with the separator.
function wrapItems(g, items, maxW, sep = ' · ') {
  const lines = []; let cur = '';
  for (const it0 of items) { const it = clean(it0); if (!it) continue; const t = cur ? cur + sep + it : it; if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = it; } }
  if (cur) lines.push(cur); return lines.flatMap((l) => (g.measureText(l).width > maxW ? wrap(g, l, maxW) : [l]));
}
// Spaced capitals (taglines): spacing and size shrink together until the line fits.
function spacedFit(g, text, maxW, px, wt, fam, track) { let p = px; for (; p > 8; p -= 0.5) { setFont(g, wt, p, fam); g.letterSpacing = (p * track) + 'px'; if (g.measureText(text).width <= maxW) break; } return p; }
function balance(g, text, maxW) {
  const words = clean(text).split(' '); if (words.length < 2) return wrap(g, text, maxW); let best = null; let bestD = Infinity;
  for (let i = 1; i < words.length; i += 1) { const a = words.slice(0, i).join(' '); const b = words.slice(i).join(' '); const wa = g.measureText(a).width; const wb = g.measureText(b).width; if (wa <= maxW && wb <= maxW && Math.abs(wa - wb) < bestD) { bestD = Math.abs(wa - wb); best = [a, b]; } }
  return best || wrap(g, text, maxW);
}
// Names: one line if it fits at 72% or more of the full size, otherwise two balanced lines.
function fitName(g, text, maxW, px, fam, wt, minPx) {
  for (let p = px; p >= px * 0.72; p -= Math.max(1, p * 0.03)) { setFont(g, wt, p, fam); if (g.measureText(text).width <= maxW) return { px: p, lines: [text] }; }
  for (let p = px; p >= minPx; p -= Math.max(1, p * 0.03)) { setFont(g, wt, p, fam); const l = balance(g, text, maxW); if (l.length <= 2 && l.every((x) => g.measureText(x).width <= maxW)) return { px: p, lines: l }; }
  setFont(g, wt, minPx, fam); const l = wrap(g, text, maxW); return { px: minPx, lines: l.slice(0, 2), cut: l.length > 2 };
}
function fitLines(g, text, maxW, px, minPx, maxLines, apply) {
  for (let p = px; p >= minPx; p -= Math.max(1, p * 0.04)) { apply(p); const l = maxLines === 2 ? balance(g, text, maxW) : wrap(g, text, maxW); if (l.length <= maxLines && l.every((x) => g.measureText(x).width <= maxW)) return { px: p, lines: l }; }
  apply(minPx); const l = wrap(g, text, maxW); return { px: minPx, lines: l.slice(0, maxLines), cut: l.length > maxLines };
}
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
  home: ['m3 10 9-7 9 7v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 22V12h6v10'],
  chat: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
  mail: ['M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'm22 6-10 7L2 6'],
  web: ['M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0', 'M2 12h20'],
  cal: ['M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M16 2v4', 'M8 2v4', 'M3 10h18'],
};
export function icon(g, name, x, y, size, color, lw = 2) {
  if (typeof Path2D !== 'function' || !ICONS[name]) return; g.save(); g.translate(x, y); g.scale(size / 24, size / 24); g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
  for (const d of ICONS[name]) g.stroke(new Path2D(d)); g.restore();
}
const mk = (w, h) => { if (typeof document !== 'undefined') { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; } return new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); };
const metalGrad = (g, x0, y0, x1, y1, m) => { const l = g.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, m[0]); l.addColorStop(0.35, m[1]); l.addColorStop(0.7, m[2]); l.addColorStop(1, m[3]); return l; };

// ---------- content (only what the teacher entered and chose to show) ----------
const cap = (s) => { const t = clean(s); return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''; };
export function posterContent(m) {
  const rows = [];
  if (m.subjects && m.subjects.length) rows.push({ key: 'subjects', label: 'Subjects', icon: 'layers', list: m.subjects });
  if (m.classes) rows.push({ key: 'classes', label: 'Classes', icon: 'users', text: m.classes });
  const teach = [...new Set([...(m.mode ? [cap(m.mode)] : []), ...((m.services || []).map(cap))])];
  if (teach.length) rows.push({ key: 'teaching', label: 'Teaching', icon: 'laptop', text: teach.join(' · ') });
  if (m.medium && m.medium.length) rows.push({ key: 'medium', label: 'Medium', icon: 'globe', text: m.medium.join(', ') });
  if (m.boards && m.boards.length) rows.push({ key: 'board', label: 'Board', icon: 'book', text: m.boards.join(', ') });
  if (m.quals && m.quals.length) rows.push({ key: 'qual', label: 'Qualification', icon: 'award', text: m.quals[0] });
  if (m.exp) rows.push({ key: 'exp', label: 'Experience', icon: 'clock', text: m.exp });
  if (m.timings) rows.push({ key: 'timings', label: 'Timings', icon: 'cal', text: m.timings });
  const location = [m.loc1, m.loc2].filter(Boolean).join(', ');
  const town = clean(m.loc2 ? m.loc2.split(',')[0].replace(/\s*–.*$/, '') : '') || clean(m.loc1 ? m.loc1.split(',').slice(-1)[0] : '');
  const services = (m.services || []).map((s) => clean(s).toLowerCase());
  return { rows, location, town, phone: clean(m.phone), whatsapp: clean(m.whatsapp), email: clean(m.email), admission: clean(m.admission), name: clean(m.name), centre: clean(m.centre), designation: clean(m.designation), tagline: clean(m.tagline),
    homeTuition: services.includes('home tuition'), newBatch: clean(m.newBatch), qrText: m.qrText || '', logo: !!m.logo };
}
// Headline of an admission poster: only from what the teacher set. Returns '' when the teacher has not supplied it.
export function headlineOf(key, C) {
  const t = POSTERS[key]; if (!t || !t.headline) return { text: '', sub: '' };
  if (t.headline === 'admission') return C.admission ? { text: C.admission.toUpperCase(), sub: '' } : { text: '', sub: '', missing: 'Set an admission status (Professional Profile or Tuition Centre) to use the Admissions Open poster.' };
  if (t.headline === 'home') return C.homeTuition ? { text: 'HOME TUITION AVAILABLE', sub: '' } : { text: '', sub: '', missing: 'Tick "Home tuition" in your teaching services to use the Home Tuition poster.' };
  if (t.headline === 'batch') return C.newBatch ? { text: 'NEW BATCH', sub: C.newBatch } : { text: '', sub: '', missing: 'Add your new batch details (Tuition Centre step) to use the New Batch poster.' };
  return { text: '', sub: '' };
}

// ---------- the teacher portrait ----------
const subjectCache = typeof WeakMap === 'function' ? new WeakMap() : null;
export function subjectOf(img) {
  if (!img) return null; if (subjectCache && subjectCache.has(img)) return subjectCache.get(img);
  let info = null;
  try {
    const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height; const k = Math.min(1, 240 / Math.max(iw, ih)); const w = Math.max(8, Math.round(iw * k)); const h = Math.max(8, Math.round(ih * k));
    const c = mk(w, h); const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
    info = analyse((x, y) => d[(y * w + x) * 4 + 3] / 255, w, h);
  } catch { info = null; }
  if (subjectCache && info) subjectCache.set(img, info); return info;
}
// Same algorithm as bg-remove.mjs analyseSubject (kept here so the poster module has no dependency on the model code).
function analyse(alphaAt, W, H) {
  const rows = new Float32Array(H); const left = new Int32Array(H).fill(-1); const right = new Int32Array(H).fill(-1);
  for (let y = 0; y < H; y += 1) { let n = 0; for (let x = 0; x < W; x += 1) if (alphaAt(x, y) > 0.5) { n += 1; if (left[y] < 0) left[y] = x; right[y] = x; } rows[y] = n; }
  let top = 0; const minW = W * 0.015; while (top < H && rows[top] < minW) top += 1; let bot = H - 1; while (bot > top && rows[bot] < minW) bot -= 1;
  if (top >= bot) return { top: 0, bottom: 1, left: 0, right: 1, headH: 0.3, headCx: 0.5, headW: 0.4, ok: false };
  const ph = bot - top; let L = W; let R = 0; for (let y = top; y <= bot; y += 1) if (left[y] >= 0) { L = Math.min(L, left[y]); R = Math.max(R, right[y]); }
  let headW = 0; let headRow = top; for (let y = top; y < top + ph * 0.22 && y <= bot; y += 1) if (rows[y] > headW) { headW = rows[y]; headRow = y; }
  let neck = -1; let neckW = Infinity; for (let y = headRow; y < Math.min(bot, top + ph * 0.5); y += 1) { if (rows[y] < neckW) { neckW = rows[y]; neck = y; } if (rows[y] > headW * 1.6) break; }
  let headH = neck > top ? neck - top : ph * 0.2; if (headH < ph * 0.08 || headH > ph * 0.6) headH = Math.min(ph, Math.max(ph * 0.12, Math.min(ph * 0.35, headW * 1.35)));
  const cy = Math.round(top + headH * 0.5); const headCx = left[cy] >= 0 ? (left[cy] + right[cy]) / 2 : (L + R) / 2;
  return { top: top / H, bottom: (bot + 1) / H, left: L / W, right: (R + 1) / W, headH: headH / H, headCx: headCx / W, headW: headW / W, ok: true };
}
const CROP_SPAN = { head: 2.7, chest: 3.9, waist: 5.6, three: 7.8, full: 99 };
// Where the cut-out goes inside its zone: the crop window (head to chest, by default) fills the zone height and its bottom edge sits on the zone floor.
export function placeSubject(iw, ih, info, zone, opt = {}) {
  const s0 = info || { top: 0.05, bottom: 1, headH: 0.22, headCx: 0.5, headW: 0.35 };
  const mode = CROP_SPAN[opt.mode] ? opt.mode : 'chest';
  const top = s0.top * ih; const headH = s0.headH * ih; const bottom = s0.bottom * ih;
  const winTop = Math.max(0, top - headH * 0.32); const winBot = Math.min(bottom, top + headH * CROP_SPAN[mode]); const winH = Math.max(headH * 1.5, winBot - winTop);
  let sc = (zone.h * (opt.fill || 0.97)) / winH;
  const headWpx = (s0.headW || 0.3) * iw * sc; if (headWpx > zone.w * 0.62) sc *= (zone.w * 0.62) / headWpx; // the head never fills the whole zone width
  sc *= Math.min(2.5, Math.max(0.6, Number(opt.zoom) || 1));
  const anchorX = zone.x + zone.w * (opt.ax == null ? 0.5 : opt.ax) + (Number(opt.dx) || 0) / 100 * zone.w * 0.5;
  const x = anchorX - s0.headCx * iw * sc; const y = zone.y + zone.h - (winBot - (winBot === bottom ? 0 : 0)) * sc + (Number(opt.dy) || 0) / 100 * zone.h * 0.5;
  return { x, y, w: iw * sc, h: ih * sc, headY: y + (top + headH * 0.45) * sc, headX: anchorX, headR: headH * sc * 0.9 };
}
function coverRect(iw, ih, w, h, crop) {
  const c = { z: 1, cx: 0.5, cy: 0.5, ...(crop || {}) }; const z = Math.min(4, Math.max(1, Number(c.z) || 1));
  const scale = Math.max(w / iw, h / ih) * z; const vw = w / scale; const vh = h / scale;
  return { sx: Math.min(Math.max(0, c.cx * iw - vw / 2), Math.max(0, iw - vw)), sy: Math.min(Math.max(0, c.cy * ih - vh / 2), Math.max(0, ih - vh)), vw, vh };
}
// Draws the teacher into a zone with lighting: spotlight behind the head, soft ambient shadow, a faint rim light and a fade into the background.
// No panel is drawn behind the teacher; an original (not cut-out) photograph is feathered into the background instead of sitting in a box.
function drawPortrait(g, T, pic, zone, sc, opt) {
  const P = T.pal; const u = opt.u; const clip = opt.clip;
  if (!pic || !pic.img) { // no photograph: monogram
    const cx = zone.x + zone.w / 2; const cy = zone.y + zone.h * 0.45; const R = Math.min(zone.w, zone.h) * 0.26;
    g.save(); g.strokeStyle = rgba(P.accent, 0.9); g.lineWidth = Math.max(2, R * 0.03); g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
    setFont(g, 700, R * 0.8, opt.nameFont[0]); g.fillStyle = P.accent; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(opt.initials, cx, cy + R * 0.03); g.restore(); return;
  }
  const img = pic.img; const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height;
  const L = mk(zone.w * sc, zone.h * sc); const lg = L.getContext('2d'); lg.scale(sc, sc); lg.translate(-zone.x, -zone.y);
  let head = { x: zone.x + zone.w * 0.5, y: zone.y + zone.h * 0.3, r: zone.h * 0.25 };
  if (pic.cutout) {
    const p = placeSubject(iw, ih, subjectOf(img), zone, { mode: pic.mode, zoom: pic.zoom, dx: pic.dx, dy: pic.dy, ax: opt.ax });
    head = { x: p.headX, y: p.headY, r: p.headR };
    lg.save(); lg.shadowColor = T.light ? 'rgba(60,45,25,.28)' : 'rgba(0,0,0,.55)'; lg.shadowBlur = 46 * u; lg.shadowOffsetX = 14 * u * (opt.ax > 0.5 ? -1 : 1); lg.shadowOffsetY = 10 * u; lg.drawImage(img, p.x, p.y, p.w, p.h); lg.restore();
    if (!T.light) { lg.save(); lg.shadowColor = rgba(P.light, 0.42); lg.shadowBlur = 10 * u; lg.drawImage(img, p.x, p.y, p.w, p.h); lg.restore(); }
    lg.drawImage(img, p.x, p.y, p.w, p.h);
  } else {
    const r = coverRect(iw, ih, zone.w, zone.h, { z: Math.max(1, (pic.crop && pic.crop.z) || 1) * Math.max(1, Number(pic.zoom) || 1), cx: pic.crop ? pic.crop.cx : 0.5, cy: pic.crop && pic.crop.cy != null ? pic.crop.cy : 0.4 });
    lg.drawImage(img, r.sx, r.sy, r.vw, r.vh, zone.x, zone.y, zone.w, zone.h);
    // feather the edges that meet the design so there is no hard rectangle
    lg.globalCompositeOperation = 'destination-out';
    const side = opt.ax > 0.5 ? 'left' : 'right'; const fw = zone.w * 0.22;
    const gx = side === 'right' ? lg.createLinearGradient(zone.x + zone.w - fw, 0, zone.x + zone.w, 0) : lg.createLinearGradient(zone.x + fw, 0, zone.x, 0);
    gx.addColorStop(0, 'rgba(0,0,0,0)'); gx.addColorStop(1, 'rgba(0,0,0,1)'); lg.fillStyle = gx; lg.fillRect(zone.x, zone.y, zone.w, zone.h);
    if (opt.featherTop) { const gt = lg.createLinearGradient(0, zone.y + zone.h * 0.12, 0, zone.y); gt.addColorStop(0, 'rgba(0,0,0,0)'); gt.addColorStop(1, 'rgba(0,0,0,1)'); lg.fillStyle = gt; lg.fillRect(zone.x, zone.y, zone.w, zone.h * 0.12); }
    lg.globalCompositeOperation = 'source-over';
  }
  if (opt.fade !== false) { // fade into the floor (the banner or the bottom edge)
    lg.globalCompositeOperation = 'destination-out'; const fh = zone.h * (opt.fadeH || 0.16); const gb = lg.createLinearGradient(0, zone.y + zone.h - fh, 0, zone.y + zone.h); gb.addColorStop(0, 'rgba(0,0,0,0)'); gb.addColorStop(1, 'rgba(0,0,0,.92)'); lg.fillStyle = gb; lg.fillRect(zone.x - 10, zone.y + zone.h - fh, zone.w + 20, fh); lg.globalCompositeOperation = 'source-over';
  }
  // spotlight behind the head, then the layer
  g.save(); if (clip) { clip(); g.clip(); }
  // the glow reaches zero well inside the zone, so it never shows a box edge
  const spR = Math.min(zone.w * 0.62, zone.h * 0.55); const sp = g.createRadialGradient(head.x, head.y + head.r * 0.4, 0, head.x, head.y + head.r * 0.4, spR); sp.addColorStop(0, rgba(P.spot, T.light ? 0.5 : 0.26)); sp.addColorStop(0.5, rgba(P.spot, T.light ? 0.16 : 0.08)); sp.addColorStop(1, rgba(P.spot, 0));
  g.fillStyle = sp; g.beginPath(); g.arc(head.x, head.y + head.r * 0.4, spR, 0, Math.PI * 2); g.fill();
  g.drawImage(L, zone.x, zone.y, zone.w, zone.h); g.restore();
}

// ---------- background, decoration and dividers ----------
function drawBackground(g, T, W, H, u) {
  const P = T.pal; const l = g.createLinearGradient(0, 0, W * 0.55, H); l.addColorStop(0, P.g[0]); l.addColorStop(0.55, P.g[1]); l.addColorStop(1, P.g[2]); g.fillStyle = l; g.fillRect(0, 0, W, H);
  const glow = (x, y, r, a) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, rgba(T.light ? P.spot : hexRgb(P.accent), a)); rg.addColorStop(1, rgba(T.light ? P.spot : hexRgb(P.accent), 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H); };
  glow(W * 0.85, H * 0.08, Math.max(W, H) * 0.65, T.light ? 0.5 : 0.13); glow(W * 1.0, H * 0.85, Math.max(W, H) * 0.45, T.light ? 0.3 : 0.07);
  // fine grain so large flat areas do not look like a plain fill
  g.save(); g.globalAlpha = T.light ? 0.035 : 0.05; let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  g.fillStyle = T.light ? '#000' : '#fff'; for (let i = 0; i < 1400 * (W * H) / (1080 * 1350); i += 1) g.fillRect(rnd() * W, rnd() * H, 1.4 * u, 1.4 * u); g.restore();
  const d = T.deco; g.save();
  if (d === 'rays') { for (let i = 0; i < 3; i += 1) { const lg = g.createLinearGradient(W * (0.55 + i * 0.12), 0, W * (0.75 + i * 0.12), H); lg.addColorStop(0, rgba(P.accent, 0)); lg.addColorStop(0.5, rgba(P.accent, 0.045)); lg.addColorStop(1, rgba(P.accent, 0)); g.fillStyle = lg; g.beginPath(); g.moveTo(W * (0.62 + i * 0.13), 0); g.lineTo(W * (0.665 + i * 0.13), 0); g.lineTo(W * (0.5 + i * 0.13), H); g.lineTo(W * (0.455 + i * 0.13), H); g.fill(); } }
  if (d === 'curves') { g.lineWidth = 2 * u; for (let i = 0; i < 3; i += 1) { const gr = g.createLinearGradient(W * 0.45, H, W, H * 0.55); gr.addColorStop(0, rgba(P.light, 0)); gr.addColorStop(0.6, rgba(P.light, 0.42 - i * 0.12)); gr.addColorStop(1, rgba(P.light, 0)); g.strokeStyle = gr; g.beginPath(); g.moveTo(W * 0.4, H * (1.02 + i * 0.025)); g.bezierCurveTo(W * 0.62, H * (0.9 + i * 0.03), W * 0.8, H * (0.7 + i * 0.035), W * 1.02, H * (0.64 + i * 0.045)); g.stroke(); } }
  if (d === 'stripes') { g.globalAlpha = 0.05; g.fillStyle = '#ffffff'; for (let i = -3; i < 9; i += 1) { const x0 = W * (i / 6); g.beginPath(); g.moveTo(x0, 0); g.lineTo(x0 + 38 * u, 0); g.lineTo(x0 + 38 * u - H * 0.5, H); g.lineTo(x0 - H * 0.5, H); g.fill(); } }
  if (d === 'rings') { g.lineWidth = 1.6 * u; for (let i = 0; i < 4; i += 1) { g.strokeStyle = rgba(P.light, 0.16 - i * 0.03); g.beginPath(); g.arc(W * 0.95, H * 0.06, Math.min(W, H) * (0.22 + i * 0.09), 0, Math.PI * 2); g.stroke(); } }
  if (d === 'geo') { g.strokeStyle = rgba('#FFFFFF', 0.12); g.lineWidth = 1.5 * u; const s = Math.min(W, H); g.beginPath(); g.moveTo(W - s * 0.42, 0); g.lineTo(W, s * 0.42); g.stroke(); g.beginPath(); g.moveTo(W - s * 0.3, 0); g.lineTo(W, s * 0.3); g.stroke(); g.fillStyle = rgba('#FFFFFF', 0.06); g.beginPath(); g.moveTo(W - s * 0.18, 0); g.lineTo(W, 0); g.lineTo(W, s * 0.18); g.fill(); }
  if (d === 'blobs') { const b = (x, y, r, c, a) => { const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, rgba(c, a)); rg.addColorStop(1, rgba(c, 0)); g.fillStyle = rg; g.fillRect(0, 0, W, H); }; b(W * 0.15, H * 0.15, Math.max(W, H) * 0.5, '#5B7CFA', 0.25); b(W * 0.9, H * 0.55, Math.max(W, H) * 0.5, '#9B5BFA', 0.18); b(W * 0.5, H * 1.05, Math.max(W, H) * 0.4, '#38BDF8', 0.12); }
  if (d === 'frame') { g.strokeStyle = rgba(P.accent, 0.55); g.lineWidth = 1.5 * u; const m = 22 * u; g.strokeRect(m, m, W - 2 * m, H - 2 * m); }
  if (d === 'lines') { g.fillStyle = rgba(P.text, 0.85); g.fillRect(0, 0, W, 6 * u); }
  g.restore();
}

// ---------- detail blocks: { h, draw(y) } measured first, then drawn ----------
function infoBlocks(g, T, rows, x, w, s, F) {
  const P = T.pal; const out = []; const body = F.body; const style = T.info;
  for (const r of rows) {
    if (style === 'bullets') {
      setFont(g, 800, F.head * s, body); const headH = F.head * s * 1.3; setFont(g, 700, F.info * s, body); const lh = F.info * s * 1.3;
      if (r.list) {
        const maxItem = Math.max(...r.list.map((it) => g.measureText('• ' + it).width)); const colsFit = Math.max(1, Math.floor((w + 24 * s) / (maxItem + 24 * s)));
        const cols = Math.min(3, colsFit, r.list.length > 3 ? Math.ceil(r.list.length / 2) : 1); const per = Math.ceil(r.list.length / cols); const cw = (w - (cols - 1) * 24 * s) / cols;
        out.push({ h: headH + per * lh + 10 * s, draw(y) { setFont(g, 800, F.head * s, body); g.fillStyle = P.accent; g.fillText(r.label.toUpperCase() + ':', x, y + F.head * s); setFont(g, 700, F.info * s, body); g.fillStyle = P.text; r.list.forEach((it, i) => { const c = Math.floor(i / per); const k = i % per; let t = '• ' + it; while (g.measureText(t).width > cw && t.length > 3) t = t.slice(0, -2) + '…'; g.fillText(t, x + c * (cw + 24 * s), y + headH + (k + 1) * lh - lh * 0.22); }); } });
        continue;
      }
      const ls = wrap(g, r.text, w); out.push({ h: headH + ls.length * lh + 10 * s, draw(y) { setFont(g, 800, F.head * s, body); g.fillStyle = P.accent; g.fillText(r.label.toUpperCase() + ':', x, y + F.head * s); setFont(g, 700, F.info * s, body); g.fillStyle = P.text; ls.forEach((l, i) => g.fillText(l, x, y + headH + (i + 1) * lh - lh * 0.22)); } });
      continue;
    }
    if (style === 'pills' || style === 'list') {
      const pill = style === 'pills'; const ph = F.head * s * 1.5; setFont(g, 500, F.info * s, body); const lh = F.info * s * 1.3;
      const ls = r.list ? wrapItems(g, r.list, w) : wrap(g, r.text, w);
      const labH = pill ? ph + 10 * s : F.head * s * 1.35;
      out.push({ h: labH + ls.length * lh + 6 * s, draw(y) {
        setFont(g, 800, F.head * s * (pill ? 0.92 : 0.95), body);
        if (pill) { icon(g, r.icon, x, y + ph * 0.08, ph * 0.84, P.accent, 1.8); const lw = g.measureText(r.label.toUpperCase()).width + F.head * s * 1.1; const px = x + ph * 1.2; const gr = metalGrad(g, px, y, px + lw, y + ph, P.metal); rr(g, px, y, lw, ph, ph * 0.22); g.fillStyle = gr; g.fill(); g.fillStyle = P.ink; g.fillText(r.label.toUpperCase(), px + F.head * s * 0.55, y + ph * 0.7); }
        else { g.letterSpacing = (F.head * s * 0.16) + 'px'; g.fillStyle = P.accent; g.fillText(r.label.toUpperCase(), x, y + F.head * s * 0.95); g.letterSpacing = '0px'; }
        setFont(g, 500, F.info * s, body); g.fillStyle = P.text; ls.forEach((l, i) => g.fillText(l, x, y + labH + (i + 0.8) * lh));
      } });
      continue;
    }
    // rows: icon tile · label · value (label above the value when the column is narrow)
    const iconS = F.head * s * 1.9; setFont(g, 800, F.head * s, body); const labW = Math.max(...rows.map((q) => g.measureText(q.label.toUpperCase()).width)) + 8 * s;
    const inline = w > 700 * s && w - iconS - labW - 60 * s > w * 0.5; const vx = inline ? x + iconS + 22 * s + labW + 30 * s : x + iconS + 22 * s; const vw = x + w - vx;
    setFont(g, 500, F.info * s, body); const ls = r.list ? wrapItems(g, r.list, vw) : wrap(g, r.text, vw); const lh = F.info * s * 1.28;
    const textH = (inline ? 0 : F.head * s * 1.45) + ls.length * lh; const rowH = Math.max(iconS, textH) + 26 * s;
    out.push({ h: rowH, draw(y) {
      const iy = y + 13 * s; g.strokeStyle = rgba(P.accent, 0.75); g.lineWidth = 1.6 * s; rr(g, x, iy, iconS, iconS, iconS * 0.24); g.stroke(); g.fillStyle = rgba(P.accent, 0.08); g.fill(); icon(g, r.icon, x + iconS * 0.22, iy + iconS * 0.22, iconS * 0.56, P.accent, 1.7);
      const mid = y + 13 * s + Math.max(iconS, textH) / 2; setFont(g, 800, F.head * s, body); g.fillStyle = P.accent; g.letterSpacing = (F.head * s * 0.1) + 'px';
      if (inline) { g.fillText(r.label.toUpperCase(), x + iconS + 22 * s, mid + F.head * s * 0.36); g.letterSpacing = '0px'; g.fillStyle = rgba(P.accent, 0.45); g.fillRect(vx - 16 * s, mid - F.head * s * 0.9, 1.5 * s, F.head * s * 1.8); }
      else { g.fillText(r.label.toUpperCase(), vx, y + 13 * s + Math.max(0, (iconS - textH) / 2) + F.head * s); g.letterSpacing = '0px'; }
      setFont(g, 500, F.info * s, body); g.fillStyle = P.text; const ty = inline ? mid - (ls.length * lh) / 2 : y + 13 * s + Math.max(0, (iconS - textH) / 2) + F.head * s * 1.45;
      ls.forEach((l, i) => g.fillText(l, vx, ty + (i + 1) * lh - lh * 0.24));
    } });
  }
  return out;
}

// ---------- contact banner ----------
function bannerH(T, F, s) { return F.phone * s * (T.banner === 'pill' ? 1.85 : T.banner === 'bar' ? 1.65 : T.banner === 'full' ? 1.55 : 1.75); }
function drawBanner(g, T, F, x, y, w, h, s, C, u, kind) {
  const P = T.pal; const st = kind || T.banner; const ink = P.ink; const body = F.body;
  if (st === 'full') {
    const gr = metalGrad(g, x, y, x + w, y + h, P.metal); g.fillStyle = gr; g.fillRect(x, y, w, h);
    const parts = []; if (C.phone) parts.push('Contact: ' + C.phone); if (C.whatsapp && C.whatsapp !== C.phone) parts.push('WhatsApp: ' + C.whatsapp);
    let px = F.phone * s; setFont(g, 800, px, body); const txt = parts.join('   |   '); while (g.measureText(txt).width > w * 0.9 && px > 16) { px -= 2; setFont(g, 800, px, body); }
    g.fillStyle = ink; g.textAlign = 'center'; g.fillText(txt, x + w / 2, y + h / 2 + px * 0.36); g.textAlign = 'left'; return;
  }
  const gr = metalGrad(g, x, y, x + w, y + h, P.metal);
  if (st === 'slant') { const sl = h * 0.42; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w - sl, y + h); g.lineTo(x, y + h); g.closePath(); g.fillStyle = gr; g.fill(); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, y, w - 2, 2 * u); }
  else if (st === 'pill') { rr(g, x, y, w, h, h * 0.32); g.fillStyle = T.divider === 'glass' ? rgba('#FFFFFF', 0.1) : gr; g.fill(); g.strokeStyle = T.divider === 'glass' ? rgba('#FFFFFF', 0.25) : 'rgba(255,240,200,.55)'; g.lineWidth = 1.5 * u; g.stroke(); }
  else { rr(g, x, y, w, h, h * 0.12); g.fillStyle = gr; g.fill(); }
  const fg = T.divider === 'glass' && st === 'pill' ? P.text : ink; const iconBg = T.divider === 'glass' && st === 'pill' ? P.accent : ink; const iconFg = T.divider === 'glass' && st === 'pill' ? P.ink : P.light;
  const items = [];
  if (st === 'slant') items.push({ kind: 'call' });
  if (C.admission && (st === 'pill' || st === 'bar') && !T.headline) items.push({ kind: 'adm' });
  if (C.phone) items.push({ kind: 'num', text: C.phone, ic: 'phone' });
  if (C.whatsapp && C.whatsapp !== C.phone && w > 1300 * u) items.push({ kind: 'num', text: C.whatsapp, ic: 'chat', small: true });
  if (C.town && st !== 'pill') items.push({ kind: 'town' });
  const cy = y + h / 2; const pad = h * 0.34;
  let k = 1; const measure = () => { let tw = 0; for (const it of items) { if (it.kind === 'call') { setFont(g, 800, F.head * s * 0.92 * k, body); g.letterSpacing = (F.head * s * 0.1 * k) + 'px'; it.w = h * 0.62 * k + (it.noLabel ? 0 : 18 * s + g.measureText('CONTACT / CALL').width); g.letterSpacing = '0px'; } else if (it.kind === 'num') { setFont(g, 800, F.phone * s * k * (it.small ? 0.62 : 1), body); it.w = h * 0.52 * k + 14 * s + g.measureText(it.text).width; } else if (it.kind === 'town') { setFont(g, 700, F.phone * s * 0.58 * k, body); it.w = h * 0.5 * k + 18 * s + g.measureText(C.town).width; } else { setFont(g, 800, F.head * s * 1.1 * k, body); it.w = g.measureText(C.admission.toUpperCase()).width; } tw += it.w; } return tw + Math.max(0, items.length - 1) * 2 * pad + h * 0.7; };
  if (measure() > w) { const c = items.find((it) => it.kind === 'call'); if (c) c.noLabel = true; }
  for (const drop of ['town', 'adm']) { if (measure() > w) { const t = items.findIndex((it) => it.kind === drop); if (t >= 0) items.splice(t, 1); } }
  while (measure() > w && k > 0.55) k -= 0.03;
  let cx = st === 'slant' ? x + h * 0.4 : x + (w - measure()) / 2 + h * 0.35;
  const disc = (ic, r) => { g.fillStyle = iconBg; g.beginPath(); g.arc(cx + r, cy, r, 0, Math.PI * 2); g.fill(); icon(g, ic, cx + r * 0.45, cy - r * 0.55, r * 1.1, iconFg, 2.2); };
  items.forEach((it, i) => {
    if (i > 0) { cx += pad; g.fillStyle = rgba(fg === ink ? hexRgb(ink) : hexRgb(P.text), 0.45); g.fillRect(cx, cy - h * 0.27, 2 * u, h * 0.54); cx += pad; }
    if (it.kind === 'call') { const r = h * 0.31 * k; disc('phone', r); if (!it.noLabel) { setFont(g, 800, F.head * s * 0.92 * k, body); g.fillStyle = fg; g.letterSpacing = (F.head * s * 0.1 * k) + 'px'; g.fillText('CONTACT / CALL', cx + 2 * r + 18 * s, cy + F.head * s * 0.33 * k); g.letterSpacing = '0px'; } }
    else if (it.kind === 'num') { const r = h * 0.26 * k; if (!items.some((q) => q.kind === 'call') || it.ic !== 'phone') disc(it.ic, r); else { cx -= h * 0.52 * k + 14 * s; } setFont(g, 800, F.phone * s * k * (it.small ? 0.62 : 1), body); g.fillStyle = fg; g.fillText(it.text, cx + 2 * r + 14 * s, cy + F.phone * s * k * (it.small ? 0.22 : 0.36)); if (items.some((q) => q.kind === 'call') && it.ic === 'phone') cx += h * 0.52 * k + 14 * s; }
    else if (it.kind === 'town') { const r = h * 0.25 * k; disc('pin', r); setFont(g, 700, F.phone * s * 0.58 * k, body); g.fillStyle = fg; g.fillText(C.town, cx + 2 * r + 18 * s, cy + F.phone * s * 0.2 * k); }
    else { setFont(g, 800, F.head * s * 1.1 * k, body); g.fillStyle = fg; g.fillText(C.admission.toUpperCase(), cx, cy + F.head * s * 0.4 * k); }
    cx += it.w;
  });
}

// ---------- QR ----------
export function drawQR(g, m0, x, y, size, dark, light) {
  if (!m0) return; const matrix = m0.modules || m0; const n = matrix.length; const q = 4; const cell = size / (n + q * 2);
  g.fillStyle = light; rr(g, x, y, size, size, size * 0.06); g.fill(); g.fillStyle = dark;
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (matrix[r][c]) g.fillRect(x + (c + q) * cell, y + (r + q) * cell, cell + 0.4, cell + 0.4);
}

// ---------- main ----------
// design: the saved design. images: { photo, cutout, logo, mode, zoom, dx, dy, crop, qr (matrix) }. opts: { w, h, scale }.
// Returns { hidden: [labels left out to keep text readable], warnings: [], w, h, poster }.
export function drawPoster(canvas, model, design, images, opts = {}) {
  const key = isPoster(design && design.theme) ? design.theme : 'imperial'; const base = POSTERS[key]; const d = design || {};
  const T = { ...base, pal: { ...base.pal } };
  if (d.accent && HEX.test(d.accent)) { T.pal.accent = d.accent; }
  if (d.text && HEX.test(d.text)) T.pal.text = d.text;
  const W = opts.w; const H = opts.h; const scale = opts.scale || 1;
  canvas.width = Math.max(1, Math.round(W * scale)); canvas.height = Math.max(1, Math.round(H * scale)); const g = canvas.getContext('2d'); g.setTransform(scale, 0, 0, scale, 0, 0); g.textBaseline = 'alphabetic';
  const u = Math.min(W, H) / 1080; const ar = W / H; const mode = ar >= 0.95 ? 'wide' : ar <= 0.62 ? 'story' : 'tall';
  const C = posterContent(model); const warnings = []; const HL = headlineOf(key, C); if (HL.missing) warnings.push(HL.missing);
  const nameFont = d.headFont && FONT_CHOICES.includes(d.headFont) ? [d.headFont, 700] : T.fonts.name; const titleFont = d.headFont && FONT_CHOICES.includes(d.headFont) ? [d.headFont, 700] : T.fonts.title; const body = d.bodyFont && FONT_CHOICES.includes(d.bodyFont) ? d.bodyFont : T.fonts.body;
  const k01 = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 1));
  const F = { name: 92 * k01(d.nameScale, 0.8, 1.2), centre: 60 * k01(d.centreScale, 0.8, 1.2), desig: 30, head: 24 * k01(d.infoScale, 0.85, 1.2), info: 31 * k01(d.infoScale, 0.85, 1.2), phone: 64 * k01(d.phoneScale, 0.8, 1.2), body };
  const gapK = k01(d.spacing, 0.8, 1.25);
  const left = d.align !== 'right';
  const pic = images && (images.cutout || images.photo) ? { img: images.cutout || images.photo, cutout: !!images.cutout, mode: images.mode === 'auto' || !images.mode ? 'chest' : images.mode, zoom: images.zoom, dx: images.dx, dy: images.dy, crop: images.crop } : null;
  const initials = clean(C.name).split(' ').filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();
  drawBackground(g, T, W, H, u);
  const M = (mode === 'wide' ? 56 : 60) * u; const topSafe = mode === 'story' ? 150 * u : 0; const botSafe = mode === 'story' ? 170 * u : 0;
  const scales = mode === 'wide' ? [2, 1.8, 1.6, 1.4, 1.3, 1.2, 1.1, 1.02, 0.95, 0.9, 0.85, 0.8] : mode === 'story' ? [2, 1.8, 1.6, 1.5, 1.4, 1.3, 1.2, 1.1, 1.02, 0.95, 0.9] : [2, 1.8, 1.6, 1.45, 1.35, 1.25, 1.15, 1.06, 1, 0.94, 0.9, 0.85];
  const rowsAll = C.rows.slice(); let rows = rowsAll.slice(); const hidden = []; let plan = null;
  for (let pass = 0; pass < 10 && !plan; pass += 1) {
    for (const sq of (mode === 'story' ? [1, 0.86, 0.74] : [1])) { for (const k of scales) { if (k < 0.92 && rows.length > 2) break; const p = layout(k * u, rows, sq); if (p.fits) { plan = p; break; } } if (plan) break; }
    if (!plan) { if (rows.length > 1) { hidden.push(rows[rows.length - 1].label); rows = rows.slice(0, -1); } else { plan = layout(scales[scales.length - 1] * u, rows); plan.forced = true; } }
  }
  plan.draw();
  if (plan.cutName) warnings.push('The name is too long for this size; part of it is hidden.');
  if (hidden.length) warnings.push('To keep text readable, this size leaves out: ' + hidden.map((x) => x.toLowerCase()).join(', ') + '. Choose a taller size or hide fields you do not need.');
  return { hidden, warnings, w: W, h: H, poster: key, mode };

  function layout(s, rowsIn, squeeze = 1) {
    const P = T.pal; const banStyle = d.footer && ['slant', 'pill', 'bar', 'full'].includes(d.footer) ? d.footer : T.banner;
    const TB = { ...T, banner: banStyle };
    const banH = C.phone ? bannerH(TB, F, s) : 0;
    const pK = k01(d.portraitScale, 0.85, 1.15);
    let photo; let col; let titleBox = null; let bannerBox = null; let headBox = null; let cutName = false;
    // ---------- regions ----------
    if (mode === 'wide') {
      const pw = Math.min(W * 0.46, W * (ar > 1.85 ? 0.33 : ar > 1.6 ? 0.38 : 0.42) * pK * (T.bigPortrait ? 1.08 : 1));
      const fullBan = banStyle === 'full' || banStyle === 'slant';
      const banY = H - (banStyle === 'full' ? 0 : M * 0.45) - banH;
      photo = { x: left ? 0 : W - pw, y: banStyle === 'full' || banStyle === 'slant' ? 0 : 0, w: pw, h: (fullBan && C.phone ? banY : H) };
      const clear = T.divider === 'diagonal' ? Math.min(pw * 0.2, 150 * u) * 0.5 + 24 * s : T.divider === 'curve' ? pw * 0.06 + 14 * s : 0;
      col = { x: left ? pw + M * 0.9 + clear : M, y: M * 0.9, w: W - pw - M * 1.9 - clear, h: 0 };
      if (fullBan && C.phone) { bannerBox = { x: banStyle === 'full' ? 0 : 0, y: banY, w: banStyle === 'full' ? W : W - M * 0.6, h: banH }; col.h = banY - M * 0.5 - col.y; }
      else { col.h = H - M * 0.9 - col.y; }
    } else if (mode === 'tall') {
      const tw = W - 2 * M; const tf = C.centre ? fitLines(g, T.titleUpper ? C.centre.toUpperCase() : C.centre, tw, F.centre * s * (T.titleUpper ? 1.1 : 1), F.centre * s * 0.55, 2, (px) => setFont(g, titleFont[1], px, titleFont[0])) : null;
      const tagH = C.tagline && !T.titleUpper ? F.head * s * 1.9 : 0; const titleH = tf ? tf.lines.length * tf.px * 1.1 + tagH + 22 * s : 0;
      titleBox = { x: M, y: M * 0.85 + topSafe, w: tw, h: titleH, tf };
      let top = titleBox.y + titleH + (titleH ? 20 * s : 0);
      if (HL.text) { setFont(g, 800, F.centre * s * 0.95, body); const hh = F.centre * s * 1.35 + (HL.sub ? F.info * s * 1.6 : 0); headBox = { x: M, y: top, w: W - 2 * M, h: hh }; top += hh + 22 * s; }
      const banY = H - botSafe - banH - (banStyle === 'full' ? 0 : M * 0.5);
      if (C.phone) bannerBox = banStyle === 'full' ? { x: 0, y: banY, w: W, h: banH } : banStyle === 'slant' ? { x: left ? 0 : M * 0.6, y: banY, w: W - M * 0.6, h: banH } : { x: M, y: banY, w: W - 2 * M, h: banH };
      const bottom = C.phone ? banY - 10 * s : H - botSafe - M * 0.6;
      const pw = W * 0.47 * pK * (T.bigPortrait ? 1.08 : 1);
      photo = { x: left ? 0 : W - pw, y: top, w: pw, h: bottom - top };
      const clear = T.divider === 'diagonal' ? Math.min(pw * 0.2, 150 * u) * 0.5 + 20 * s : T.divider === 'curve' ? pw * 0.05 + 10 * s : 0;
      col = { x: left ? pw + 22 * s + clear : M, y: top + 6 * s, w: W - pw - 22 * s - M - clear, h: bottom - top - 16 * s };
    } else { // story: title, large portrait centred, name and details below
      const tw = W - 2 * M; const tf = C.centre ? fitLines(g, T.titleUpper ? C.centre.toUpperCase() : C.centre, tw, F.centre * s * 0.9, F.centre * s * 0.5, 2, (px) => setFont(g, titleFont[1], px, titleFont[0])) : null;
      const tagH = C.tagline && !T.titleUpper ? F.head * s * 1.7 : 0; const titleH = tf ? tf.lines.length * tf.px * 1.1 + tagH + 18 * s : 0;
      titleBox = { x: M, y: M * 0.6 + topSafe, w: tw, h: titleH, tf }; let top = titleBox.y + titleH + 12 * s;
      if (HL.text) { const hh = F.centre * s * 1.2 + (HL.sub ? F.info * s * 1.5 : 0); headBox = { x: M, y: top, w: W - 2 * M, h: hh }; top += hh + 16 * s; }
      const banY = H - botSafe - banH - M * 0.4; if (C.phone) bannerBox = banStyle === 'full' ? { x: 0, y: banY, w: W, h: banH } : { x: M * 0.6, y: banY, w: W - M * 1.2, h: banH };
      const ph = Math.min(H * 0.38 * pK * squeeze, (banY - top) * 0.55);
      photo = { x: 0, y: top, w: W, h: ph };
      col = { x: M, y: top + ph - 8 * s, w: W - 2 * M, h: banY - (top + ph) - 6 * s };
    }
    // ---------- details column ----------
    const blocks = []; const cx = col.x; const cw = col.w; const centreAlign = mode === 'story';
    if (mode === 'wide' && C.centre) {
      const t = fitLines(g, T.titleUpper ? C.centre.toUpperCase() : C.centre, cw, F.centre * s * 0.78, 24 * s, 2, (px) => setFont(g, titleFont[1], px, titleFont[0]));
      const tagH = C.tagline && !T.titleUpper ? F.head * s * 1.6 : 0;
      blocks.push({ h: t.lines.length * t.px * 1.1 + tagH + 10 * s, draw(y) { setFont(g, titleFont[1], t.px, titleFont[0]); g.fillStyle = T.titleUpper ? P.accent : P.text; t.lines.forEach((l, i) => g.fillText(l, cx, y + t.px * (0.9 + i * 1.1))); if (tagH) { spacedFit(g, C.tagline.toUpperCase(), cw, F.head * s * 0.75, 600, body, 0.3); g.fillStyle = P.text2; g.fillText(C.tagline.toUpperCase(), cx, y + t.lines.length * t.px * 1.1 + F.head * s * 0.9); g.letterSpacing = '0px'; } } });
    }
    if (mode === 'wide' && HL.text) {
      setFont(g, 800, F.centre * s * 0.72, body); const hh = F.centre * s * 1.05 + (HL.sub ? F.info * s * 1.5 : 0);
      blocks.push({ h: hh + 8 * s, draw(y) { drawHeadline(g, T, F, s, { x: cx, y, w: cw, h: hh }, HL, body, false); } });
    }
    if (T.eyebrow && mode !== 'story') { const lab = T.eyebrow; blocks.push({ h: F.head * s * 1.7 + 12 * s, draw(y) { setFont(g, 800, F.head * s * 0.9, body); const lw = g.measureText(lab).width + F.head * s * 1.2; rr(g, cx, y, lw, F.head * s * 1.6, F.head * s * 0.3); g.fillStyle = metalGrad(g, cx, y, cx + lw, y, P.metal); g.fill(); g.fillStyle = P.ink; g.fillText(lab, cx + F.head * s * 0.6, y + F.head * s * 1.12); } }); }
    if (C.name && model.showName !== false) {
      const t = fitName(g, C.name, cw, F.name * s * (mode === 'wide' ? 1.0 : mode === 'story' ? 1.05 : 0.95), nameFont[0], nameFont[1], F.name * s * 0.5); if (t.cut) cutName = true;
      blocks.push({ h: t.lines.length * t.px * 1.05 + 6 * s, draw(y) { setFont(g, nameFont[1], t.px, nameFont[0]); g.fillStyle = T.nameAccent ? P.accent : P.text; g.textAlign = centreAlign ? 'center' : 'left'; const ax = centreAlign ? cx + cw / 2 : cx; if (!T.light) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 12 * s; } t.lines.forEach((l, i) => g.fillText(l, ax, y + t.px * (0.84 + i * 1.03))); g.shadowColor = 'transparent'; g.textAlign = 'left'; } });
    }
    if (C.designation) {
      const up = T.desigCase === 'upper'; const it = !!T.desigItalic; const dpx = F.desig * s * (up ? 0.82 : 1); const txt = up ? C.designation.toUpperCase() : C.designation;
      const setD = (px) => { setFont(g, up ? 700 : 500, px, body, it); g.letterSpacing = up ? (px * 0.18) + 'px' : '0px'; };
      setD(dpx); const dl = wrap(g, txt, cw).slice(0, 2); g.letterSpacing = '0px'; const lh = dpx * 1.32;
      blocks.push({ h: dl.length * lh + 8 * s, draw(y) { setD(dpx); g.fillStyle = P.text2; g.textAlign = centreAlign ? 'center' : 'left'; const ax = centreAlign ? cx + cw / 2 : cx; dl.forEach((l, i) => g.fillText(l, ax, y + dpx * 1.02 + i * lh)); g.letterSpacing = '0px'; g.textAlign = 'left'; } });
    }
    // separator
    if (T.info !== 'bullets') blocks.push({ h: 22 * s, draw(y) { const lg = g.createLinearGradient(cx, 0, cx + cw, 0); lg.addColorStop(0, rgba(P.accent, centreAlign ? 0 : 0.7)); lg.addColorStop(0.5, rgba(P.accent, 0.5)); lg.addColorStop(1, rgba(P.accent, 0)); g.fillStyle = lg; g.fillRect(cx, y + 10 * s, cw, 1.5 * s); } });
    // details: story uses two columns when there is room
    const twoCol = rowsIn.length > 1 && (mode === 'story' || (mode === 'wide' && cw > 860 * s));
    if (twoCol) {
      const half = (cw - 36 * s) / 2; const a = []; const b = []; rowsIn.forEach((r, i) => (i % 2 ? b : a).push(r));
      const A = infoBlocks(g, T, a, cx, half, s, F); const B = infoBlocks(g, T, b, cx + half + 36 * s, half, s, F);
      for (let i = 0; i < Math.max(A.length, B.length); i += 1) { const x1 = A[i]; const x2 = B[i]; blocks.push({ h: Math.max(x1 ? x1.h : 0, x2 ? x2.h : 0), draw(y) { if (x1) x1.draw(y); if (x2) x2.draw(y); } }); }
    } else { for (const bk of infoBlocks(g, T, rowsIn, cx, cw, s, F)) blocks.push(bk); }
    if (C.location && T.info === 'bullets') { setFont(g, 700, F.info * s * 0.92, body); const ls = wrap(g, C.location, cw); blocks.push({ h: F.head * s * 1.3 + ls.length * F.info * s * 1.22 + 8 * s, draw(y) { setFont(g, 800, F.head * s, body); g.fillStyle = P.accent; g.fillText('LOCATION:', cx, y + F.head * s); setFont(g, 700, F.info * s * 0.92, body); g.fillStyle = P.text; ls.forEach((l, i) => g.fillText(l, cx, y + F.head * s * 1.3 + (i + 1) * F.info * s * 1.22 - F.info * s * 0.2)); } }); }
    else if (C.location) { setFont(g, 600, F.info * s * 0.95, body); const ls = wrap(g, C.location, cw - F.info * s * 1.6); blocks.push({ h: ls.length * F.info * s * 1.3 + 10 * s, draw(y) { icon(g, 'pin', cx, y + 2 * s, F.info * s * 1.15, P.accent, 2); setFont(g, 600, F.info * s * 0.95, body); g.fillStyle = P.text; ls.forEach((l, i) => g.fillText(l, cx + F.info * s * 1.6, y + F.info * s * (1.0 + i * 1.3))); } }); }
    if (C.admission && !T.headline) {
      if (T.info === 'bullets') { setFont(g, 800, F.info * s * 0.95, body); const ls = wrap(g, '• ' + C.admission.toUpperCase(), cw - 40 * s); const bh = F.head * s * 1.3 + ls.length * F.info * s * 1.22 + 30 * s; blocks.push({ h: bh + 10 * s, draw(y) { g.fillStyle = P.accent; rr(g, cx, y + 6 * s, cw, bh, 6 * s); g.fill(); g.fillStyle = P.ink; setFont(g, 800, F.head * s * 0.9, body); g.fillText('Special Note:', cx + 20 * s, y + 6 * s + 12 * s + F.head * s * 0.9); setFont(g, 800, F.info * s * 0.95, body); ls.forEach((l, i) => g.fillText(l, cx + 20 * s, y + 6 * s + 12 * s + F.head * s * 1.3 + (i + 1) * F.info * s * 1.22 - F.info * s * 0.2)); } }); }
      else if (banStyle === 'slant' || banStyle === 'full') { setFont(g, 800, F.head * s, body); const lab = C.admission.toUpperCase(); const lw = Math.min(cw, g.measureText(lab).width + F.head * s * 1.4); blocks.push({ h: F.head * s * 1.9 + 14 * s, draw(y) { const gy = y + 10 * s; rr(g, cx, gy, lw, F.head * s * 1.9, F.head * s * 0.95); g.strokeStyle = P.accent; g.lineWidth = 2 * s; g.stroke(); g.fillStyle = rgba(P.accent, 0.12); g.fill(); setFont(g, 800, F.head * s, body); g.fillStyle = T.light ? P.accent : P.light; g.fillText(lab, cx + F.head * s * 0.7, gy + F.head * s * 1.3); } }); }
    }
    const qrM = images && images.qr && C.qrText ? images.qr : null;
    if (qrM && mode !== 'story') { const qs = Math.min(170 * s, cw * 0.3); blocks.push({ h: qs + 12 * s, draw(y) { drawQR(g, qrM, cx, y + 6 * s, qs, '#111111', '#FFFFFF'); setFont(g, 600, F.head * s * 0.8, body); g.fillStyle = P.text2; g.fillText('Scan to contact', cx + qs + 16 * s, y + 6 * s + qs / 2); } }); }
    if (mode === 'wide' && C.phone && !bannerBox) { const bh = banH; blocks.push({ h: bh + 18 * s, draw(y) { drawBanner(g, TB, F, cx, y + 18 * s, cw, bh, s, C, u); } }); }
    const total = blocks.reduce((a, b) => a + b.h, 0) * 1;
    const titleOk = !titleBox || !titleBox.tf || !titleBox.tf.cut;
    const fits = total <= col.h && titleOk && !cutName;
    return { fits, cutName, draw: () => paint() };

    function paint() {
      // portrait first, then dividers and text over it
      const P2 = T.pal; let clipFn = null;
      if (T.divider === 'diagonal' && mode !== 'story') { const sl = Math.min(photo.w * 0.2, 150 * u); clipFn = () => { g.beginPath(); if (left) { g.moveTo(photo.x, photo.y - 2); g.lineTo(photo.x + photo.w + sl * 0.5, photo.y - 2); g.lineTo(photo.x + photo.w - sl * 0.5, photo.y + photo.h); g.lineTo(photo.x, photo.y + photo.h); } else { g.moveTo(photo.x - sl * 0.5, photo.y); g.lineTo(photo.x + photo.w, photo.y); g.lineTo(photo.x + photo.w, photo.y + photo.h); g.lineTo(photo.x + sl * 0.5, photo.y + photo.h); } g.closePath(); }; }
      if (T.divider === 'curve' && mode !== 'story') { const b = photo.w * 0.12; clipFn = () => { g.beginPath(); if (left) { g.moveTo(photo.x, photo.y - 2); g.lineTo(photo.x + photo.w, photo.y - 2); g.bezierCurveTo(photo.x + photo.w - b * 1.6, photo.y + photo.h * 0.35, photo.x + photo.w + b * 0.4, photo.y + photo.h * 0.7, photo.x + photo.w - b * 0.2, photo.y + photo.h); g.lineTo(photo.x, photo.y + photo.h); } else { g.moveTo(photo.x + photo.w, photo.y); g.lineTo(photo.x, photo.y); g.bezierCurveTo(photo.x + b * 1.6, photo.y + photo.h * 0.35, photo.x - b * 0.4, photo.y + photo.h * 0.7, photo.x + b * 0.2, photo.y + photo.h); g.lineTo(photo.x + photo.w, photo.y + photo.h); } g.closePath(); }; }
      if (T.divider === 'arc' && mode !== 'story') { const R = Math.min(photo.w, photo.h) * 0.46; const ccx = photo.x + photo.w * 0.5; const ccy = photo.y + photo.h * 0.42; g.save(); g.lineWidth = 3 * u; g.strokeStyle = metalGrad(g, ccx - R, ccy - R, ccx + R, ccy + R, P2.metal); g.beginPath(); g.arc(ccx, ccy, R, Math.PI * 0.85, Math.PI * 2.15); g.stroke(); g.strokeStyle = rgba(P2.light, 0.25); g.lineWidth = 1.5 * u; g.beginPath(); g.arc(ccx, ccy, R * 1.08, Math.PI * 0.9, Math.PI * 2.1); g.stroke(); g.restore(); }
      if (T.divider === 'glass') { const pad = 28 * u; g.save(); rr(g, col.x - pad, col.y - pad * 0.6, col.w + pad * 2, Math.min(col.h, blocksH()) + pad * 1.2, 26 * u); g.fillStyle = rgba('#FFFFFF', 0.06); g.fill(); g.strokeStyle = rgba('#FFFFFF', 0.16); g.lineWidth = 1.5 * u; g.stroke(); g.restore(); }
      const ax = mode === 'story' ? 0.5 : left ? 0.5 : 0.5;
      drawPortrait(g, T, pic, photo, scale, { u, clip: clipFn, ax: mode === 'story' ? 0.5 : left ? 0.48 : 0.52, nameFont, initials, fade: true, fadeH: mode === 'story' ? 0.3 : 0.14, featherTop: mode !== 'wide' });
      void ax;
      if (T.divider === 'diagonal' && mode !== 'story') { const sl = Math.min(photo.w * 0.2, 150 * u); const x0 = left ? photo.x + photo.w + sl * 0.5 : photo.x - sl * 0.5; const x1 = left ? photo.x + photo.w - sl * 0.5 : photo.x + sl * 0.5; g.save(); g.shadowColor = rgba(P2.light, 0.45); g.shadowBlur = 14 * u; g.strokeStyle = metalGrad(g, x0, photo.y, x1, photo.y + photo.h, P2.metal); g.lineWidth = 5 * u; g.beginPath(); g.moveTo(x0, photo.y); g.lineTo(x1, photo.y + photo.h); g.stroke(); g.restore(); }
      if (T.divider === 'curve' && mode !== 'story') { const b = photo.w * 0.12; g.save(); g.shadowColor = rgba(P2.light, 0.5); g.shadowBlur = 16 * u; const lg = g.createLinearGradient(0, photo.y, 0, photo.y + photo.h); lg.addColorStop(0, P2.metal[1]); lg.addColorStop(0.5, P2.metal[0]); lg.addColorStop(1, P2.metal[2]); g.strokeStyle = lg; g.lineWidth = 6 * u; g.beginPath(); if (left) { g.moveTo(photo.x + photo.w, photo.y); g.bezierCurveTo(photo.x + photo.w - b * 1.6, photo.y + photo.h * 0.35, photo.x + photo.w + b * 0.4, photo.y + photo.h * 0.7, photo.x + photo.w - b * 0.2, photo.y + photo.h); } else { g.moveTo(photo.x, photo.y); g.bezierCurveTo(photo.x + b * 1.6, photo.y + photo.h * 0.35, photo.x - b * 0.4, photo.y + photo.h * 0.7, photo.x + b * 0.2, photo.y + photo.h); } g.stroke(); g.restore(); }
      // logo
      const logoImg = images && images.logo && C.logo && d.logoPos !== 'none' ? images.logo : null;
      if (logoImg) { const ls = 86 * u; const lx = d.logoPos === 'right' || (mode === 'wide' && left) ? W - M * 0.7 - ls : M * 0.7; const ly = M * 0.5 + topSafe; const iw = logoImg.naturalWidth || logoImg.width; const ih = logoImg.naturalHeight || logoImg.height; const k = Math.min(ls / iw, ls / ih); g.drawImage(logoImg, lx + (ls - iw * k) / 2, ly + (ls - ih * k) / 2, iw * k, ih * k); }
      // title
      if (titleBox && titleBox.tf) {
        const t = titleBox.tf; setFont(g, titleFont[1], t.px, titleFont[0]); g.fillStyle = T.titleUpper ? P2.accent : P2.text; g.textAlign = 'center'; if (!T.light) { g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 10 * u; }
        t.lines.forEach((l, i) => g.fillText(l, W / 2, titleBox.y + t.px * (0.86 + i * 1.08))); g.shadowColor = 'transparent';
        if (C.tagline && !T.titleUpper) { spacedFit(g, C.tagline.toUpperCase(), W - 2 * M, F.head * s * 0.82, 600, body, 0.32); g.fillStyle = P2.text2; g.fillText(C.tagline.toUpperCase(), W / 2, titleBox.y + t.lines.length * t.px * 1.1 + F.head * s * 1.15); g.letterSpacing = '0px'; }
        g.textAlign = 'left';
        if (!T.titleUpper) { const yy = titleBox.y + titleBox.h - 6 * s; const lg = g.createLinearGradient(M, 0, W - M, 0); lg.addColorStop(0, rgba(P2.accent, 0)); lg.addColorStop(0.5, rgba(P2.accent, 0.75)); lg.addColorStop(1, rgba(P2.accent, 0)); g.fillStyle = lg; g.fillRect(M, yy, W - 2 * M, 2 * s); }
      }
      if (headBox) drawHeadline(g, T, F, s, headBox, HL, body, true);
      // details: spare height is shared between the blocks (bounded), so the column never ends in a large empty gap
      const tot = blocks.reduce((a, b) => a + b.h, 0); const spare = Math.max(0, col.h - tot); const gaps = Math.max(1, blocks.length - 1);
      const add = Math.min(spare / gaps, 42 * s * gapK); const lead = mode === 'story' ? 0 : Math.max(0, (spare - add * gaps) / 2);
      let y = col.y + lead; for (const b of blocks) { b.draw(y); y += b.h + add; }
      if (bannerBox) drawBanner(g, TB, F, bannerBox.x, bannerBox.y, bannerBox.w, bannerBox.h, s, C, u);
    }
    function blocksH() { const tot = blocks.reduce((a, b) => a + b.h, 0); const spare = Math.max(0, col.h - tot); const gaps = Math.max(1, blocks.length - 1); return tot + Math.min(spare / gaps, 42 * s * gapK) * gaps; }
  }
}
function drawHeadline(g, T, F, s, box, HL, body, centre) {
  const P = T.pal; const mainH = box.h - (HL.sub ? F.info * s * 1.5 : 0);
  g.save(); g.fillStyle = metalGrad(g, box.x, box.y, box.x + box.w, box.y + mainH, P.metal); rr(g, box.x, box.y, box.w, mainH, mainH * 0.18); g.fill();
  let px = F.centre * s * (centre ? 0.9 : 0.66); setFont(g, 800, px, body); while (g.measureText(HL.text).width > box.w * 0.9 && px > 14) { px -= 2; setFont(g, 800, px, body); }
  g.fillStyle = P.ink; g.textAlign = centre ? 'center' : 'left'; g.letterSpacing = (px * 0.04) + 'px'; g.fillText(HL.text, centre ? box.x + box.w / 2 : box.x + mainH * 0.35, box.y + mainH / 2 + px * 0.36); g.letterSpacing = '0px';
  if (HL.sub) { let sp = F.info * s * 1.05; setFont(g, 700, sp, body); while (g.measureText(HL.sub).width > box.w && sp > 12) { sp -= 1; setFont(g, 700, sp, body); } g.fillStyle = P.text; g.fillText(HL.sub, centre ? box.x + box.w / 2 : box.x, box.y + mainH + sp * 1.25); }
  g.textAlign = 'left'; g.restore();
}
