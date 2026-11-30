// AZIZ Tuition profile card: a luxury personal-branding card drawn in the browser (canvas). The same drawing code makes the live preview and
// the downloads, so an exported file always matches what the teacher sees. Nothing is invented: an empty field is never drawn.
import { qrMatrix } from './qr.mjs';

export const THEMES = {
  obsidian: { name: 'Royal Obsidian', style: 'Black and champagne gold', bg: '#080808', surface: '#191919', accent: '#D5B775', text: '#F5F1E8' },
  midnight: { name: 'Midnight Royal', style: 'Navy and gold', bg: '#071222', surface: '#172D4C', accent: '#DFBF7D', text: '#F4F6FA' },
  emerald: { name: 'Emerald Prestige', style: 'Emerald and antique gold', bg: '#061C18', surface: '#174638', accent: '#D8BC83', text: '#F2F5EE' },
  ivory: { name: 'Ivory Signature', style: 'Minimal editorial', bg: '#F9F5EA', surface: '#E4DAC8', accent: '#80633D', text: '#24211D' },
  burgundy: { name: 'Burgundy Elite', style: 'Burgundy and rose gold', bg: '#230D18', surface: '#582639', accent: '#E2BD86', text: '#FFF5ED' },
  platinum: { name: 'Platinum Noir', style: 'Charcoal and platinum', bg: '#13151A', surface: '#353A43', accent: '#C8CDD6', text: '#F4F5F7' },
};
export const FONT_PAIRS = [
  { id: 'cormorant', name: 'Cormorant Garamond + Manrope', head: 'Cormorant Garamond', body: 'Manrope' },
  { id: 'playfair', name: 'Playfair Display + Inter', head: 'Playfair Display', body: 'Inter' },
  { id: 'cinzel', name: 'Cinzel + DM Sans', head: 'Cinzel', body: 'DM Sans' },
  { id: 'baskerville', name: 'Libre Baskerville + Montserrat', head: 'Libre Baskerville', body: 'Montserrat' },
];
export const SIZES = {
  square: { w: 1080, h: 1080, label: 'Square 1:1', note: '1080 × 1080' },
  portrait34: { w: 1080, h: 1440, label: 'Portrait 3:4', note: '1080 × 1440' },
  portrait: { w: 1080, h: 1350, label: 'Portrait 4:5', note: '1080 × 1350' },
  story: { w: 1080, h: 1920, label: 'Story 9:16', note: '1080 × 1920' },
  landscape: { w: 1920, h: 1080, label: 'Landscape 16:9', note: '1920 × 1080' },
  l32: { w: 1800, h: 1200, label: 'Landscape 3:2', note: '1800 × 1200', poster: true },
  l43: { w: 1600, h: 1200, label: 'Landscape 4:3', note: '1600 × 1200', poster: true },
  banner: { w: 2000, h: 1000, label: 'Banner 2:1', note: '2000 × 1000', poster: true },
  a4: { w: 2480, h: 3508, label: 'A4 portrait', note: '2480 × 3508' },
  a4l: { w: 3508, h: 2480, label: 'A4 landscape', note: '3508 × 2480' },
};
export const DEFAULT_DESIGN = {
  theme: 'obsidian', font: 'cormorant', bg: '', accent: '', text: '', portraitSize: 0.43, portraitX: 0, portraitY: 0, align: 'left', border: 'fine', shadow: true, tagline: '',
  qrTarget: 'website', size: 'portrait', bgRemove: true, posterZoom: 1, posterX: 0, posterY: 0,
  // V2 designer (posters and business cards); empty means the template's own choice
  headFont: '', bodyFont: '', nameScale: 1, centreScale: 1, infoScale: 1, phoneScale: 1, portraitScale: 1, spacing: 1, cropMode: 'auto', logoPos: 'auto', footer: '',
  cardPhoto: true, bleed: false, marks: false,
  show: { logo: true, contact: true, email: false, qual: true, exp: true, subjects: true, classes: true, board: true, medium: true, achievements: true, services: true, bio: true, address: true, admission: true, qr: false,
    name: true, centre: true, designation: true, whatsapp: true, website: true, timings: true },
};
export const designOf = (d) => {
  const x = d && typeof d === 'object' ? d : {};
  return { ...DEFAULT_DESIGN, ...x, show: { ...DEFAULT_DESIGN.show, ...(x.show || {}) } };
};

// ---------- colour helpers ----------
const HEX = /^#[0-9a-fA-F]{6}$/;
const rgb = (hex) => { const n = parseInt(String(hex).slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (a) => '#' + a.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const x = rgb(a); const y = rgb(b); return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t)); };
const rgba = (hex, a) => { const c = rgb(hex); return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')'; };
const luminance = (hex) => { const c = rgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
export const contrastOf = (a, b) => { const l1 = luminance(a); const l2 = luminance(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
export function paletteOf(design) {
  const d = designOf(design); const t = THEMES[d.theme] || THEMES.obsidian;
  const bg = HEX.test(d.bg) ? d.bg : t.bg; const accent = HEX.test(d.accent) ? d.accent : t.accent; const text = HEX.test(d.text) ? d.text : t.text;
  const surface = HEX.test(d.bg) ? mix(bg, text, 0.1) : t.surface;
  return { bg, surface, accent, text, dark: luminance(bg) < 0.4, key: THEMES[d.theme] ? d.theme : 'obsidian' };
}

// ---------- text helpers ----------
const BN = /[ঀ-৿]/;
export const hasBengali = (s) => BN.test(String(s || ''));
const stack = (family, kind, sample) => '"' + family + '"' + (BN.test(sample || '') ? (kind === 'head' ? ',"Noto Serif Bengali"' : ',"Noto Sans Bengali"') : ',"Noto Serif Bengali","Noto Sans Bengali"') + (kind === 'head' ? ',Georgia,"Times New Roman",serif' : ',"Segoe UI",Arial,sans-serif');
function wrap(g, text, maxW) {
  const out = [];
  for (const para of String(text).split(/\n+/)) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const test = line ? line + ' ' + word : word;
      if (g.measureText(test).width <= maxW) { line = test; continue; }
      if (line) { out.push(line); line = ''; }
      if (g.measureText(word).width <= maxW) { line = word; continue; }
      let part = '';
      for (const ch of [...word]) { if (g.measureText(part + ch).width > maxW && part) { out.push(part); part = ch; } else part += ch; }
      line = part;
    }
    if (line) out.push(line);
  }
  return out;
}
const clip = (g, text, maxW) => { let t = String(text); if (g.measureText(t).width <= maxW) return t; while (t.length > 1 && g.measureText(t + '…').width > maxW) t = t.slice(0, -1); return t + '…'; };
const rr = (g, x, y, w, h, r) => { const k = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + k, y); g.arcTo(x + w, y, x + w, y + h, k); g.arcTo(x + w, y + h, x, y + h, k); g.arcTo(x, y + h, x, y, k); g.arcTo(x, y, x + w, y, k); g.closePath(); };

// ---------- card content ----------
const clean = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
const list = (a) => (Array.isArray(a) ? a : []).map(clean).filter(Boolean);
export function compactClasses(items) {
  const nums = []; const rest = [];
  for (const c of items) { const m = /^Class (\d{1,2})$/.exec(c); if (m) nums.push(Number(m[1])); else rest.push(c); }
  nums.sort((a, b) => a - b); const parts = [];
  for (let i = 0; i < nums.length;) { let j = i; while (j + 1 < nums.length && nums[j + 1] === nums[j] + 1) j += 1; parts.push(j - i >= 2 ? 'Class ' + nums[i] + '–' + nums[j] : nums.slice(i, j + 1).map((n) => 'Class ' + n).join(', ')); i = j + 1; }
  return [...rest, ...parts].join(', ');
}
const waLink = (n) => { const d = String(n || '').replace(/\D/g, ''); return d.length === 10 ? 'https://wa.me/91' + d : d.length >= 11 ? 'https://wa.me/' + d : ''; };
// Everything the card may show, after the teacher's visibility choices. Account email is never used; only a public email the teacher typed and chose to show.
export function buildCardModel(profile, studio) {
  const pf = profile || {}; const st = studio || {}; const p = st.pro || {}; const c = st.centre || {}; const d = designOf(st.design); const s = d.show;
  const name = clean(p.name) || clean(pf.fullName); const centre = clean(c.name) || clean(pf.tuitionName);
  const quals = []; if (s.qual) { const q1 = [clean(p.qualification), clean(p.university)].filter(Boolean).join(' · '); if (q1) quals.push(q1); if (clean(p.extraQuals)) quals.push(clean(p.extraQuals)); if (clean(p.certifications)) quals.push(clean(p.certifications)); }
  const yrs = Number(p.experienceYears); const exp = s.exp && Number.isFinite(yrs) && yrs > 0 ? yrs + (yrs === 1 ? ' year' : ' years') + ' of teaching' + (clean(p.specialization) ? ' · ' + clean(p.specialization) : '') : (s.exp && clean(p.specialization) ? clean(p.specialization) : '');
  const subj = list(p.subjects).length ? list(p.subjects) : list(c.subjects).length ? list(c.subjects) : list(pf.subjects);
  const cls = list(p.classes).length ? list(p.classes) : list(c.classes).length ? list(c.classes) : list(pf.classes);
  const services = list(p.services).length ? list(p.services) : (pf.teachingMode ? [pf.teachingMode.charAt(0).toUpperCase() + pf.teachingMode.slice(1) + ' tuition'] : []);
  const days = list(p.days); const hours = clean(p.hours);
  const award = [clean(p.achievements), clean(p.awards)].filter(Boolean).join('\n');
  const phone = clean(c.phone) || clean(p.mobile) || clean(pf.mobile); const wa = s.whatsapp === false ? '' : clean(p.whatsapp) || clean(c.whatsapp);
  const loc1 = [clean(c.landmark), clean(c.address)].filter(Boolean).join(', ') || (!clean(c.address) ? clean(pf.locality) : '');
  const loc2 = [clean(c.city), clean(c.district), clean(c.state)].filter(Boolean).join(', ') + (clean(c.pin) ? ' – ' + clean(c.pin) : '');
  const target = d.qrTarget; const qrText = !s.qr ? '' : target === 'whatsapp' ? waLink(wa || phone) : target === 'maps' ? clean(c.mapsUrl) : clean(c.website);
  let qrOk = false; if (qrText) { try { qrMatrix(qrText); qrOk = true; } catch { qrOk = false; } }
  return {
    name, showName: s.name !== false, designation: s.designation === false ? '' : clean(p.designation), centre: s.centre === false ? '' : centre, centreName: centre, tagline: clean(d.tagline) || clean(c.tagline), est: clean(c.estYear) ? 'Est. ' + clean(c.estYear) : '',
    quals, exp, subjects: s.subjects ? subj : [], classes: s.classes ? compactClasses(cls) : '', boards: s.board ? list(p.boards) : [], medium: s.medium ? list(p.medium) : [],
    award: s.achievements ? award : '', services: s.achievements || s.services ? (s.services ? services : []) : [], schedule: s.services ? [days.length ? days.join(', ') : '', hours].filter(Boolean).join(' · ') : '',
    bio: s.bio ? clean(p.bio) : '', admission: s.admission ? (clean(p.admission) || clean(c.admission)) : '', phone: s.contact ? phone : '', whatsapp: s.contact ? wa : '', email: s.email ? clean(p.publicEmail) : '',
    loc1: s.address ? loc1 : '', loc2: s.address ? loc2 : '', timings: s.services && s.timings !== false ? clean(c.timings) : '', website: s.website !== false ? clean(c.website) : '', newBatch: s.admission ? clean(c.newBatch) : '', qrText: qrOk ? qrText : '', qrTooLong: !!qrText && !qrOk, logo: !!s.logo,
  };
}
export const needsBengali = (m) => hasBengali(Object.values(m).filter((v) => typeof v === 'string').join(' ') + (m.subjects || []).join(' ') + (m.quals || []).join(' '));

// ---------- fonts ----------
let fontsLink = false;
export function fontFamilies(design) { const f = FONT_PAIRS.find((x) => x.id === designOf(design).font) || FONT_PAIRS[0]; return [f.head, f.body, 'Noto Serif Bengali', 'Noto Sans Bengali']; }
const fontJobs = new Map();
// Starts loading the card fonts (once per font pair). A preview does not wait for them; a download passes wait = true and waits up to 5 seconds,
// so an exported file never silently uses a fallback font on a normal connection.
export async function ensureFonts(design, sample, wait = false) {
  if (typeof document === 'undefined') return;
  if (!fontsLink) {
    fontsLink = true;
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@400;500;600;700&family=Manrope:wght@400;500;600;700&family=Playfair+Display:ital,wght@400;500;600;700&family=Inter:wght@400;500;600;700&family=Cinzel:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&family=Libre+Baskerville:ital,wght@400;700&family=Montserrat:wght@400;500;600;700&family=Noto+Serif+Bengali:wght@400;600;700&family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap';
    document.head.appendChild(l);
  }
  if (!document.fonts || !document.fonts.load) return;
  const bn = hasBengali(sample); const [head, body] = fontFamilies(design); const key = head + '|' + body + '|' + (bn ? 'bn' : '');
  if (!fontJobs.has(key)) {
    const jobs = [document.fonts.load('600 40px "' + head + '"', 'Aa'), document.fonts.load('700 40px "' + head + '"', 'Aa'), document.fonts.load('400 20px "' + body + '"', 'Aa'), document.fonts.load('600 20px "' + body + '"', 'Aa')];
    if (bn) jobs.push(document.fonts.load('700 40px "Noto Serif Bengali"', '\u0985\u0986'), document.fonts.load('400 20px "Noto Sans Bengali"', '\u0985\u0986'));
    fontJobs.set(key, Promise.race([Promise.all(jobs.map((j) => j.catch(() => null))), new Promise((r) => setTimeout(r, 5000))]));
  }
  if (wait) await fontJobs.get(key);
}

// ---------- images ----------
// Draws an image to fill a box without ever stretching it. crop = { z: zoom (1 to 4), cx, cy: centre of the visible part, 0 to 1 }.
export function coverRect(iw, ih, w, h, crop) {
  const c = { z: 1, cx: 0.5, cy: 0.5, ...(crop || {}) }; const z = Math.min(4, Math.max(1, Number(c.z) || 1));
  const scale = Math.max(w / iw, h / ih) * z; const vw = w / scale; const vh = h / scale;
  const sx = Math.min(Math.max(0, c.cx * iw - vw / 2), Math.max(0, iw - vw)); const sy = Math.min(Math.max(0, c.cy * ih - vh / 2), Math.max(0, ih - vh));
  return { sx, sy, vw, vh };
}
function drawImg(g, img, x, y, w, h, crop) { const r = coverRect(img.naturalWidth || img.width, img.naturalHeight || img.height, w, h, crop); g.drawImage(img, r.sx, r.sy, r.vw, r.vh, x, y, w, h); }

// ---------- theme backgrounds (each theme has its own surface treatment) ----------
function seeded(n) { let a = n >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function foil(g, x0, y0, x1, y1, accent) { const l = g.createLinearGradient(x0, y0, x1, y1); l.addColorStop(0, mix(accent, '#ffffff', 0.35)); l.addColorStop(0.35, accent); l.addColorStop(0.7, mix(accent, '#000000', 0.28)); l.addColorStop(1, mix(accent, '#ffffff', 0.18)); return l; }
function paintBackground(g, W, H, P, u) {
  const { bg, surface, accent, text, key } = P; g.fillStyle = bg; g.fillRect(0, 0, W, H); const r = seeded(7);
  if (key === 'obsidian') {
    const l = g.createRadialGradient(W * 0.18, -H * 0.05, 0, W * 0.18, -H * 0.05, Math.max(W, H) * 0.95); l.addColorStop(0, rgba(accent, 0.16)); l.addColorStop(0.5, rgba(accent, 0.04)); l.addColorStop(1, rgba(accent, 0)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    g.strokeStyle = rgba(text, 0.03); g.lineWidth = 1 * u; for (let x = 0; x < W; x += 14 * u) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
  } else if (key === 'midnight') {
    const l = g.createLinearGradient(0, 0, W, H); l.addColorStop(0, mix(bg, surface, 0.1)); l.addColorStop(1, mix(bg, '#000000', 0.25)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    g.strokeStyle = rgba(accent, 0.09); g.lineWidth = 1.5 * u; for (let i = 0; i < 9; i += 1) { g.beginPath(); g.arc(W, H, (150 + i * 95) * u, 0, Math.PI * 2); g.stroke(); }
    g.strokeStyle = rgba(accent, 0.05); for (let i = 0; i < 5; i += 1) { g.beginPath(); g.arc(0, 0, (120 + i * 110) * u, 0, Math.PI * 2); g.stroke(); }
  } else if (key === 'emerald') {
    const l = g.createRadialGradient(W * 0.7, H * 0.3, 0, W * 0.7, H * 0.3, Math.max(W, H)); l.addColorStop(0, mix(bg, surface, 0.55)); l.addColorStop(1, mix(bg, '#000000', 0.2)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    g.strokeStyle = rgba(accent, 0.07); g.lineWidth = 1.2 * u; const s = 54 * u;
    for (let x = -H; x < W + H; x += s) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x + H, H); g.stroke(); g.beginPath(); g.moveTo(x + H, 0); g.lineTo(x, H); g.stroke(); }
  } else if (key === 'ivory') {
    g.fillStyle = mix(bg, '#ffffff', 0.25); g.fillRect(0, 0, W, H);
    for (let i = 0; i < Math.round(W * H / 900); i += 1) { g.fillStyle = rgba('#8a7650', 0.035 + r() * 0.04); g.fillRect(r() * W, r() * H, (0.6 + r() * 1.6) * u, (0.6 + r() * 1.6) * u); }
    const l = g.createLinearGradient(0, 0, W, 0); l.addColorStop(0, rgba(surface, 0)); l.addColorStop(1, rgba(surface, 0.7)); g.fillStyle = l; g.fillRect(0, 0, W, H);
  } else if (key === 'burgundy') {
    const l = g.createRadialGradient(W * 0.3, H * 0.4, 0, W * 0.3, H * 0.4, Math.max(W, H) * 0.9); l.addColorStop(0, mix(bg, surface, 0.7)); l.addColorStop(0.6, bg); l.addColorStop(1, mix(bg, '#000000', 0.4)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    g.strokeStyle = rgba(accent, 0.05); g.lineWidth = 1 * u; for (let y = 0; y < H; y += 9 * u) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  } else {
    const l = g.createLinearGradient(0, 0, W, H); l.addColorStop(0, mix(bg, surface, 0.35)); l.addColorStop(0.5, bg); l.addColorStop(1, mix(bg, surface, 0.2)); g.fillStyle = l; g.fillRect(0, 0, W, H);
    g.lineWidth = 1 * u; for (let i = 0; i < Math.round(W * H / 5000); i += 1) { const x = r() * W; const y = r() * H; const len = (30 + r() * 120) * u; g.strokeStyle = rgba(accent, 0.02 + r() * 0.035); g.beginPath(); g.moveTo(x, y); g.lineTo(x + len, y + len * 0.35); g.stroke(); }
    g.fillStyle = rgba(surface, 0.55); g.beginPath(); g.moveTo(W, 0); g.lineTo(W - 220 * u, 0); g.lineTo(W, 220 * u); g.closePath(); g.fill(); g.beginPath(); g.moveTo(0, H); g.lineTo(220 * u, H); g.lineTo(0, H - 220 * u); g.closePath(); g.fill();
  }
  const vg = g.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.45, W / 2, H / 2, Math.max(W, H) * 0.8); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, P.dark ? 'rgba(0,0,0,0.35)' : 'rgba(80,60,30,0.10)'); g.fillStyle = vg; g.fillRect(0, 0, W, H);
}
function paintBorder(g, W, H, P, u, style) {
  if (style === 'none') return; const a = P.accent;
  g.strokeStyle = rgba(a, 0.55); g.lineWidth = 1.5 * u; g.strokeRect(28 * u, 28 * u, W - 56 * u, H - 56 * u);
  if (style === 'double') { g.lineWidth = 1 * u; g.strokeStyle = rgba(a, 0.22); g.strokeRect(38 * u, 38 * u, W - 76 * u, H - 76 * u); }
}
// A fine editorial rule that fades out, with no ornament.
function separator(g, x, y, w, P, u) {
  const l = g.createLinearGradient(x, y, x + w, y); l.addColorStop(0, rgba(P.accent, 0.9)); l.addColorStop(0.6, rgba(P.accent, 0.35)); l.addColorStop(1, rgba(P.accent, 0));
  g.strokeStyle = l; g.lineWidth = 1.4 * u; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke();
}
const initials = (n) => clean(n).split(' ').filter(Boolean).slice(0, 2).map((w) => [...w][0]).join('').toUpperCase();

// ---------- the card ----------
// canvas: any canvas. size: key of SIZES. scale: 1 for a download, smaller for a preview (the picture is the same, only the pixel count differs).
// images: { photo, logo } loaded image elements or null. Returns { hidden: [labels of fields left out to keep the text readable] }.
export function drawCard(canvas, model, designIn, images, opts = {}) {
  const design = designOf(designIn); const P = paletteOf(design); const size = SIZES[opts.size || design.size] || SIZES.portrait; const W = size.w; const H = size.h; const scale = opts.scale || 1;
  canvas.width = Math.max(1, Math.round(W * scale)); canvas.height = Math.max(1, Math.round(H * scale));
  const g = canvas.getContext('2d'); g.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0); g.textBaseline = 'alphabetic';
  const m = model; const fp = FONT_PAIRS.find((x) => x.id === design.font) || FONT_PAIRS[0]; const sample = Object.values(m).filter((v) => typeof v === 'string').join(' ') + (m.subjects || []).join(' ') + (m.quals || []).join(' ') + (m.services || []).join(' ');
  const HEAD = stack(fp.head, 'head', sample); const BODY = stack(fp.body, 'body', sample);
  const sideBySide = W / H >= 1; const u = (sideBySide ? H : W) / 1080; const M = 64 * u;
  paintBackground(g, W, H, P, u); paintBorder(g, W, H, P, u, design.border);
  const left = design.align !== 'right'; const ps = Math.min(0.5, Math.max(0.36, Number(design.portraitSize) || 0.43));
  const photo = images && images.photo; const logo = images && images.logo && m.logo ? images.logo : null; const hidden = [];
  let pbox; let dbox; let extFoot = null; let footTop = 0;
  if (sideBySide) { const pw = W * ps; pbox = { x: left ? M : W - M - pw, y: M, w: pw, h: H - 2 * M }; const gap = 56 * u; dbox = { x: left ? pbox.x + pw + gap : M, y: M, w: W - 2 * M - pw - gap, h: H - 2 * M }; }

  // --- portrait panel ---
  const drawPortrait = () => {
    const { x, y, w, h } = pbox; const rad = 4 * u;
    if (design.shadow) { g.save(); g.shadowColor = 'rgba(0,0,0,' + (P.dark ? 0.55 : 0.28) + ')'; g.shadowBlur = 46 * u; g.shadowOffsetY = 18 * u; g.fillStyle = P.surface; rr(g, x, y, w, h, rad); g.fill(); g.restore(); }
    g.save(); rr(g, x, y, w, h, rad); g.clip();
    if (photo) {
      const nudge = { cx: 0.5 + (Number(design.portraitX) || 0) / 200, cy: 0.5 + (Number(design.portraitY) || 0) / 200 }; const crop = images.crop || {};
      drawImg(g, photo, x, y, w, h, { z: crop.z || 1, cx: Math.min(1, Math.max(0, (crop.cx == null ? 0.5 : crop.cx) + (nudge.cx - 0.5))), cy: Math.min(1, Math.max(0, (crop.cy == null ? 0.5 : crop.cy) + (nudge.cy - 0.5))) });
      const sh = g.createLinearGradient(0, y + h * 0.55, 0, y + h); sh.addColorStop(0, rgba(P.bg, 0)); sh.addColorStop(1, rgba(P.bg, P.dark ? 0.55 : 0.28)); g.fillStyle = sh; g.fillRect(x, y, w, h);
    } else {
      const l = g.createLinearGradient(x, y, x + w, y + h); l.addColorStop(0, mix(P.surface, '#ffffff', P.dark ? 0.06 : 0.3)); l.addColorStop(1, mix(P.surface, '#000000', 0.25)); g.fillStyle = l; g.fillRect(x, y, w, h);
      const cx = x + w / 2; const cy = y + h / 2; const R = Math.min(w, h) * 0.3; g.strokeStyle = rgba(P.accent, 0.55); g.lineWidth = 1.5 * u; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
      g.fillStyle = P.accent; g.textAlign = 'center'; g.font = '600 ' + Math.round(R * 0.8) + 'px ' + HEAD; g.fillText(initials(m.name), cx, cy + R * 0.28); g.textAlign = 'left';
    }
    g.restore();
    g.strokeStyle = rgba(P.accent, 0.6); g.lineWidth = 1.2 * u; rr(g, x, y, w, h, rad); g.stroke();
  };

  // --- header (logo, centre name, tagline, separator) ---
  const drawHeader = (x, y, w) => {
    let tx = x; const logoS = 84 * u; let hy = y;
    if (logo) { g.save(); rr(g, x, y, logoS, logoS, 8 * u); g.fillStyle = rgba('#ffffff', P.dark ? 0.94 : 1); g.fill(); g.clip(); const pad = 6 * u; const iw = logo.naturalWidth || logo.width; const ih = logo.naturalHeight || logo.height; const k = Math.min((logoS - 2 * pad) / iw, (logoS - 2 * pad) / ih); g.drawImage(logo, x + (logoS - iw * k) / 2, y + (logoS - ih * k) / 2, iw * k, ih * k); g.restore(); tx = x + logoS + 22 * u; }
    const tw = w - (tx - x); let ty = hy;
    if (m.centre) { let px = 40 * u; g.fillStyle = P.text; g.font = '700 ' + px + 'px ' + HEAD; let lines = wrap(g, m.centre, tw); while (lines.length > 2 && px > 26 * u) { px -= 2 * u; g.font = '700 ' + px + 'px ' + HEAD; lines = wrap(g, m.centre, tw); } lines = lines.slice(0, 2); lines.forEach((ln, i) => g.fillText(ln, tx, ty + px * 0.9 + i * px * 1.08)); ty += lines.length * px * 1.08 + 6 * u; }
    if (m.tagline) { const px = 15 * u; g.fillStyle = P.accent; g.font = '600 ' + px + 'px ' + BODY; g.save(); if ('letterSpacing' in g) g.letterSpacing = (2.6 * u) + 'px'; const t = clip(g, m.tagline.toUpperCase(), tw); g.fillText(t, tx, ty + px * 0.95); g.restore(); ty += px * 1.7; }
    if (!m.centre && !logo && !m.tagline) return 0; const hh = Math.max(ty - hy, logo ? logoS : 0) + 14 * u; separator(g, x, hy + hh, w, P, u); return hh + 22 * u;
  };

  // --- footer (admission, contact, place, QR) ---
  const footerBlock = (x, w, fs) => {
    const qrS = m.qrText ? 132 * u : 0; const tw = w - (qrS ? qrS + 26 * u : 0);
    const px = 22 * u * fs; const lab = 14.5 * u * fs; const ops = [];
    if (m.admission) ops.push({ h: 40 * u * fs + 16 * u, draw: (y) => { g.font = '700 ' + 15 * u * fs + 'px ' + BODY; g.save(); if ('letterSpacing' in g) g.letterSpacing = (2 * u) + 'px'; const t = clip(g, m.admission.toUpperCase(), tw - 36 * u); const pw = g.measureText(t).width + 36 * u; g.fillStyle = foil(g, x, y, x + pw, y + 40 * u, P.accent); rr(g, x, y, pw, 40 * u * fs, 20 * u); g.fill(); g.fillStyle = P.bg; g.fillText(t, x + 18 * u, y + 26 * u * fs); g.restore(); } });
    const contact = []; if (m.phone) contact.push(['CALL', m.phone]); if (m.whatsapp) contact.push(['WHATSAPP', m.whatsapp]); if (m.email) contact.push(['EMAIL', m.email]);
    if (contact.length) {
      g.font = '600 ' + px + 'px ' + BODY; const need = contact.reduce((a, c) => a + g.measureText(c[1]).width + 30 * u, 0); const row = need <= tw;
      if (row) ops.push({ h: lab + 8 * u + px + 16 * u, draw: (y) => { let cx = x; const gap = (tw - contact.reduce((a, c) => a + g.measureText(c[1]).width, 0)) / Math.max(1, contact.length); contact.forEach(([l, v]) => { g.font = '700 ' + lab + 'px ' + BODY; g.fillStyle = P.accent; g.save(); if ('letterSpacing' in g) g.letterSpacing = (2.2 * u) + 'px'; g.fillText(l, cx, y + lab); g.restore(); g.font = '600 ' + px + 'px ' + BODY; g.fillStyle = P.text; g.fillText(v, cx, y + lab + 8 * u + px); cx += g.measureText(v).width + Math.min(gap, 70 * u); }); } });
      else contact.forEach(([l, v]) => ops.push({ h: px * 1.5, draw: (y) => { g.font = '700 ' + lab + 'px ' + BODY; g.fillStyle = P.accent; g.save(); if ('letterSpacing' in g) g.letterSpacing = (2 * u) + 'px'; g.fillText(l, x, y + px * 0.95); const lw = g.measureText(l).width + 16 * u; g.restore(); g.font = '600 ' + px + 'px ' + BODY; g.fillStyle = P.text; g.fillText(clip(g, v, tw - lw), x + Math.max(lw, 124 * u), y + px * 0.95); } }));
    }
    if (m.loc1 || m.loc2) { g.font = '500 ' + px * 0.9 + 'px ' + BODY; const lines = []; if (m.loc1) lines.push(...wrap(g, m.loc1, tw).slice(0, 2)); if (m.loc2) lines.push(clip(g, m.loc2, tw)); ops.push({ h: lines.length * px * 1.25 + 4 * u, draw: (y) => { g.font = '500 ' + px * 0.9 + 'px ' + BODY; g.fillStyle = rgba(P.text, 0.86); lines.forEach((ln, i) => g.fillText(ln, x, y + px * 0.9 + i * px * 1.25)); } }); }
    const hgt = ops.reduce((a, o) => a + o.h, 0);
    return { height: Math.max(hgt, qrS), qrS, ops, hgt, run: (y0) => { let y = y0; ops.forEach((o) => { o.draw(y); y += o.h; }); } };
  };

  // --- details column: blocks that can be dropped, in order of least important first ---
  const detail = () => {
    const x = dbox.x; const w = dbox.w; let y = dbox.y; const room = sideBySide ? 1 : 1;
    void room; let hh = 0;
    if (sideBySide) hh = drawHeader(x, y, w); else hh = 0;
    return { x, w, y: y + hh };
  };
  // Tall formats: centre name across the top, portrait on one side with the details beside it, contact details across the bottom.
  if (!sideBySide) {
    const hh = drawHeader(M, M, W - 2 * M); extFoot = footerBlock(M, W - 2 * M, 1); footTop = H - M - extFoot.height;
    const top0 = M + hh + 6 * u; const mainBottom = extFoot.height ? footTop - 44 * u : H - M; const mainH = Math.max(200 * u, mainBottom - top0);
    const pw = (W - 2 * M) * ps; const ph = Math.min(mainH, pw * (H / W > 1.6 ? 1.95 : 1.5)); const gap = 44 * u;
    pbox = { x: left ? M : W - M - pw, y: top0, w: pw, h: ph }; dbox = { x: left ? M + pw + gap : M, y: top0, w: W - 2 * M - pw - gap, h: mainH };
  }
  drawPortrait();
  const dd = detail(); const x0 = dd.x; const w0 = dd.w; const top = dd.y; const bottom = dbox.y + dbox.h;
  const rowsAll = [];
  if (m.quals.length) rowsAll.push({ k: 'quals', label: 'Qualification', value: m.quals.join('\n'), pr: 9 });
  if (m.exp) rowsAll.push({ k: 'exp', label: 'Experience', value: m.exp, pr: 9 });
  if (m.subjects.length) rowsAll.push({ k: 'subjects', label: 'Subjects', value: m.subjects.join(' · '), pr: 9 });
  if (m.classes) rowsAll.push({ k: 'classes', label: 'Classes', value: m.classes, pr: 8 });
  if (m.boards.length) rowsAll.push({ k: 'boards', label: 'Board', value: m.boards.join(' · '), pr: 5 });
  if (m.medium.length) rowsAll.push({ k: 'medium', label: 'Medium', value: m.medium.join(' · '), pr: 5 });
  if (m.award) rowsAll.push({ k: 'award', label: 'Recognition', value: m.award, pr: 3 });
  if (m.services.length || m.schedule) rowsAll.push({ k: 'services', label: 'Teaching', value: [m.services.join(' · '), m.schedule].filter(Boolean).join('\n'), pr: 4 });
  if (m.timings) rowsAll.push({ k: 'timings', label: 'Batch timings', value: m.timings, pr: 2 });
  if (m.bio) rowsAll.push({ k: 'bio', label: '', value: m.bio, pr: 1, bio: true });

  const attempt = (rows, fs) => {
    // name and designation
    let ny = top; const nameMax = (sideBySide ? 88 : 66) * u * fs; let npx = nameMax; g.font = '700 ' + npx + 'px ' + HEAD; let nl = wrap(g, m.name, w0);
    while (nl.length > 2 && npx > nameMax * 0.62) { npx -= 3 * u; g.font = '700 ' + npx + 'px ' + HEAD; nl = wrap(g, m.name, w0); } nl = nl.slice(0, 3);
    const nameH = nl.length * npx * 1.04; ny += nameH; g.font = '600 ' + 19 * u * fs + 'px ' + BODY; if ('letterSpacing' in g) g.letterSpacing = (3 * u) + 'px'; const dl = m.designation ? wrap(g, m.designation.toUpperCase(), w0).slice(0, 2) : []; if ('letterSpacing' in g) g.letterSpacing = '0px'; let dH = 0; if (dl.length) dH = dl.length * 19 * u * fs * 1.45 + 12 * u;
    const foot = extFoot ? { height: 0, qrS: 0, run: () => {} } : footerBlock(x0, w0, fs); const footH = foot.height + (foot.height ? 34 * u : 0);
    const stacked = w0 < 640 * u; const labW = stacked ? 0 : 168 * u; const vx = x0 + labW; const vw = w0 - labW; const px = 23 * u * fs; const lab = 15 * u * fs; const gapRow = 18 * u * fs;
    const meas = rows.map((r) => { g.font = (r.bio ? 'italic 500 ' : '500 ') + (r.bio ? px * 1.06 : px) + 'px ' + (r.bio ? HEAD : BODY); const lines = wrap(g, r.value, stacked ? w0 : vw); const cap = r.k === 'bio' ? 5 : r.k === 'award' || r.k === 'quals' ? 3 : r.k === 'subjects' ? 3 : 2; return { r, lines: lines.slice(0, cap), cut: lines.length > cap, lh: (r.bio ? px * 1.06 : px) * 1.32 }; });
    const rowsH = meas.reduce((a, c) => a + (stacked && c.r.label ? lab * 1.6 : 0) + c.lines.length * c.lh + gapRow, 0);
    const need = nameH + dH + 18 * u + rowsH + footH + 10 * u; const have = bottom - top;
    return { fits: need <= have, need, have, draw: () => {
      let y = top; g.fillStyle = P.text; g.font = '700 ' + npx + 'px ' + HEAD; nl.forEach((ln, i) => g.fillText(ln, x0, y + npx * 0.86 + i * npx * 1.04)); y += nameH;
      if (dl.length) { g.font = '600 ' + 19 * u * fs + 'px ' + BODY; g.fillStyle = P.accent; g.save(); if ('letterSpacing' in g) g.letterSpacing = (3 * u) + 'px'; dl.forEach((t, i) => g.fillText(t, x0, y + 19 * u * fs * 1.3 + i * 19 * u * fs * 1.45)); g.restore(); y += dH; }
      y += 8 * u; separator(g, x0, y, 120 * u, P, u); y += 24 * u;
      meas.forEach(({ r, lines, cut, lh }) => {
        if (r.label) { g.font = '700 ' + lab + 'px ' + BODY; g.fillStyle = P.accent; g.save(); if ('letterSpacing' in g) g.letterSpacing = (1.6 * u) + 'px'; g.fillText(r.label.toUpperCase(), x0, y + lab + (stacked ? 0 : (lh - lab) / 2 + 1 * u)); g.restore(); if (stacked) y += lab * 1.6; }
        g.font = (r.bio ? 'italic 500 ' : '500 ') + (r.bio ? px * 1.06 : px) + 'px ' + (r.bio ? HEAD : BODY); g.fillStyle = r.bio ? rgba(P.text, 0.88) : P.text;
        lines.forEach((ln, i) => { const t = cut && i === lines.length - 1 ? clip(g, ln + ' …', stacked ? w0 : vw) : ln; g.fillText(t, r.label && !stacked ? vx : x0, y + (r.bio ? px * 1.06 : px) * 0.98 + i * lh); }); y += lines.length * lh + gapRow;
      });
      // footer stuck to the bottom of the column
      const fy = bottom - foot.height; if (foot.height) { g.strokeStyle = rgba(P.accent, 0.45); g.lineWidth = 1 * u; g.beginPath(); g.moveTo(x0, fy - 18 * u); g.lineTo(x0 + w0, fy - 18 * u); g.stroke(); }
      foot.run(fy);
      if (foot.qrS) { const q = qrMatrix(m.qrText); const S = foot.qrS; const qx = x0 + w0 - S; const qy = bottom - S; g.fillStyle = '#ffffff'; rr(g, qx, qy, S, S, 6 * u); g.fill(); const cell = (S - 16 * u) / q.size; g.fillStyle = '#111111'; for (let r2 = 0; r2 < q.size; r2 += 1) for (let c2 = 0; c2 < q.size; c2 += 1) if (q.modules[r2][c2]) g.fillRect(qx + 8 * u + c2 * cell, qy + 8 * u + r2 * cell, cell + 0.4, cell + 0.4); }
    } };
  };
  // Try full size, then slightly smaller (never below 85%), then drop the least important rows one at a time.
  const order = [...rowsAll].sort((a, b) => a.pr - b.pr); let rows = [...rowsAll]; let chosen = null;
  for (;;) {
    for (const fs of [...(!sideBySide && H / W > 1.6 ? [1.3, 1.2, 1.1] : []), 1, 0.94, 0.88, 0.85]) { const t = attempt(rows, fs); if (t.fits) { chosen = t; break; } }
    if (chosen || !rows.length) break;
    const drop = order.find((r) => rows.includes(r)); rows = rows.filter((r) => r !== drop); hidden.push(drop.k);
  }
  (chosen || attempt([], 0.85)).draw();
  if (extFoot && extFoot.height) {
    const fx = M; const fw = W - 2 * M; g.strokeStyle = rgba(P.accent, 0.4); g.lineWidth = 1 * u; g.beginPath(); g.moveTo(fx, footTop - 22 * u); g.lineTo(fx + fw, footTop - 22 * u); g.stroke();
    extFoot.run(footTop);
    if (extFoot.qrS) { const q = qrMatrix(m.qrText); const S = extFoot.qrS; const qx = fx + fw - S; const qy = H - M - S; g.fillStyle = '#ffffff'; rr(g, qx, qy, S, S, 6 * u); g.fill(); const cell = (S - 16 * u) / q.size; g.fillStyle = '#111111'; for (let r2 = 0; r2 < q.size; r2 += 1) for (let c2 = 0; c2 < q.size; c2 += 1) if (q.modules[r2][c2]) g.fillRect(qx + 8 * u + c2 * cell, qy + 8 * u + r2 * cell, cell + 0.4, cell + 0.4); }
  }
  return { hidden, size: { w: W, h: H } };
}
