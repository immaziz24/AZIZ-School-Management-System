// AZIZ Tuition profile studio (Settings > Centre Profile): professional profile, centre details, photograph and logo, card designer, live preview and downloads.
// One server call loads everything and one saves everything. The card is drawn in the browser by profile-card.mjs, so the preview and the downloads are the same picture.
import { THEMES, FONT_PAIRS, SIZES, DEFAULT_DESIGN, designOf, buildCardModel, drawCard, ensureFonts, coverRect, paletteOf, contrastOf } from './profile-card.mjs?v=pc-3';
import { POSTERS, isPoster, drawPoster, ensurePosterFonts } from './poster.mjs?v=po-1';
import { removeBackground } from './bg-remove.mjs?v=bg-1';

const CLASS_OPTIONS = ['Nursery', 'KG 1', 'KG 2', 'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12', 'College / University'];
const SUBJECT_OPTIONS = ['English', 'Bengali', 'Hindi', 'Urdu', 'Sanskrit', 'Mathematics', 'Science', 'Physical Science', 'Life Science', 'Physics', 'Chemistry', 'Biology', 'Social Science', 'History', 'Geography', 'Economics', 'Accountancy', 'Computer Science'];
const BOARD_OPTIONS = ['WBBSE', 'WBCHSE', 'CBSE', 'ICSE', 'ISC', 'NIOS', 'State board', 'University syllabus'];
const MEDIUM_OPTIONS = ['Bengali', 'English', 'Hindi', 'Urdu'];
const SERVICE_OPTIONS = ['Offline tuition', 'Online tuition', 'Hybrid tuition', 'Home tuition', 'Individual tuition', 'Group tuition'];
const DAY_OPTIONS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const ADMISSION_OPTIONS = ['Admissions open', 'Limited seats', 'Waiting list', 'Admissions closed'];
const SHOW_LABELS = [['logo', 'Centre logo'], ['contact', 'Phone and WhatsApp'], ['email', 'Public email'], ['qual', 'Qualifications'], ['exp', 'Experience'], ['subjects', 'Subjects'], ['classes', 'Classes'], ['board', 'Education board'], ['medium', 'Teaching medium'],
  ['achievements', 'Achievements and awards'], ['services', 'Teaching services and timings'], ['bio', 'Biography'], ['address', 'Address'], ['admission', 'Admission status'], ['qr', 'QR code']];
export const PHOTO_MAX_UPLOAD = 5 * 1024 * 1024;
export const LOGO_MAX_UPLOAD = 2 * 1024 * 1024;
const PHOTO_MAX_BYTES = 600 * 1024; const LOGO_MAX_BYTES = 180 * 1024;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp'];

const CSS = `
.ps{--pg:#D4B367;--pg2:#E5C77D;--pc:#111827;--pe:#151E2E;--pl:#293346;--pm:#94A3B8;display:block;min-width:0}
.ps *{box-sizing:border-box}
.ps-top{display:flex;gap:.6rem;align-items:center;justify-content:space-between;flex-wrap:wrap;margin:0 0 .7rem}
.ps-top h2{margin:.1rem 0 .1rem;font-size:1.6rem}
.ps-status{display:inline-flex;align-items:center;gap:.45rem;font-size:.9rem;color:var(--pm)}
.ps-dot{width:9px;height:9px;border-radius:50%;background:#4ade80;display:inline-block}.ps-status.dirty .ps-dot{background:#f2ad55}.ps-status.err .ps-dot{background:#ef6464}
.ps-grid{display:grid;grid-template-columns:minmax(0,1fr);gap:1.1rem;align-items:start}
@media(min-width:1280px){.ps-grid{grid-template-columns:minmax(0,1fr) minmax(360px,460px)}.ps-side{position:sticky;top:.8rem}}
.ps-nav{display:flex;gap:.4rem;flex-wrap:wrap;margin:0 0 .8rem}
.ps-nav button{border:1px solid var(--pl);background:var(--pc);color:var(--pm);border-radius:99px;padding:.35rem .8rem;font-size:.85rem;cursor:pointer}
.ps-nav button:hover{color:#F4F1E8;border-color:var(--pg)}
.ps-card{background:var(--pc);border:1px solid var(--pl);border-radius:16px;padding:1.05rem;margin:0 0 1rem;scroll-margin-top:.8rem}
.ps-card>h3{margin:0 0 .15rem;font-size:1.15rem}.ps-card>.hint{margin:0 0 .8rem}
.ps-h4{margin:1rem 0 .4rem;font-size:.78rem;letter-spacing:.12em;text-transform:uppercase;color:var(--pg2)}
.ps-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:0 1rem}
.ps-fields .wide{grid-column:1/-1}
.ps label{display:block;margin:.35rem 0;font-size:.9rem;color:var(--pm)}
.ps label input,.ps label select,.ps label textarea{display:block;width:100%;margin-top:.25rem;background:rgba(6,10,20,.7);border:1px solid var(--line);border-radius:10px;padding:.6rem .8rem;color:#F4F1E8;font:inherit}
.ps label textarea{min-height:76px;resize:vertical}
.ps .ferr{display:block;color:#ff9a8a;font-size:.82rem;min-height:0}
.ps-chips{display:flex;flex-wrap:wrap;gap:.35rem;margin:.25rem 0 .2rem}
.ps-chip{border:1px solid var(--pl);background:var(--pe);color:#F4F1E8;border-radius:99px;padding:.28rem .75rem;font-size:.85rem;cursor:pointer}
.ps-chip[aria-pressed=true]{background:linear-gradient(120deg,#b88a2e,#f3dfa2 50%,#c9a24a);color:#120d02;border-color:transparent;font-weight:600}
.ps-add{display:flex;gap:.4rem;margin-top:.3rem}.ps-add input{flex:1;margin:0!important}
.ps button.ps-btn{border:1px solid var(--pl);background:var(--pe);color:#F4F1E8;border-radius:10px;padding:.5rem .9rem;cursor:pointer;font:inherit;font-size:.9rem}
.ps button.ps-btn:hover:not(:disabled){border-color:var(--pg)}.ps button.ps-btn.gold{background:linear-gradient(120deg,#b88a2e,#f3dfa2 50%,#c9a24a);color:#120d02;border:0;font-weight:600}
.ps button:disabled{opacity:.5;cursor:not-allowed}
.ps-row{display:flex;gap:.5rem;flex-wrap:wrap;align-items:center;margin:.5rem 0}
.ps-drop{border:1.5px dashed var(--pl);border-radius:14px;padding:1rem;text-align:center;color:var(--pm);cursor:pointer;background:rgba(6,10,20,.4);transition:border-color .15s,background .15s}
.ps-drop.over{border-color:var(--pg);background:rgba(201,162,74,.08)}
.ps-pic{display:flex;gap:1rem;flex-wrap:wrap;align-items:flex-start}
.ps-pic .thumb{width:132px;height:165px;border-radius:12px;border:1px solid var(--pl);background:#0b1224 center/cover no-repeat;display:grid;place-items:center;color:var(--pm);font-size:.8rem;overflow:hidden;flex:none}
.ps-pic .thumb canvas{width:100%;height:100%;display:block}
.ps-pic .logo{width:132px;height:132px;background-size:contain}
.ps-bar{height:8px;border-radius:99px;background:rgba(255,255,255,.08);overflow:hidden;margin:.5rem 0}.ps-bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#b88a2e,#f3dfa2);transition:width .25s}
.ps-bar.busy i{width:40%;animation:psb 1.1s ease-in-out infinite alternate}@keyframes psb{from{margin-left:0}to{margin-left:60%}}
.ps-themes{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:.6rem}
.ps-theme{border:2px solid var(--pl);border-radius:12px;background:var(--pe);padding:.35rem;cursor:pointer;color:#F4F1E8;text-align:center;font-size:.78rem}
.ps-theme[aria-pressed=true]{border-color:var(--pg2);box-shadow:0 0 0 2px rgba(229,199,125,.25)}
.ps-theme canvas{width:100%;height:auto;display:block;border-radius:6px;margin-bottom:.3rem}
.ps-range{display:grid;grid-template-columns:150px 1fr 44px;gap:.6rem;align-items:center;margin:.35rem 0;font-size:.9rem;color:var(--pm)}
.ps-range input{margin:0!important;padding:0!important;border:0!important;background:none!important}
.ps-range output{text-align:right;color:#F4F1E8}
.ps-toggles{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:.1rem .8rem}
.ps-toggles label{display:flex;gap:.5rem;align-items:center;margin:.2rem 0;color:#F4F1E8}.ps-toggles input{width:auto!important;margin:0!important}
.ps-colors{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:.6rem}.ps-colors input[type=color]{height:40px;padding:2px!important}
.ps-prev{background:var(--pc);border:1px solid var(--pl);border-radius:16px;padding:.9rem}
.ps-stage{background:#0b1224;border-radius:12px;padding:.6rem;display:grid;place-items:center;border:1px solid var(--pl)}
.ps-stage canvas{max-width:100%;max-height:70vh;width:auto;height:auto;display:block;border-radius:4px}
.ps-seg{display:flex;flex-wrap:wrap;gap:.3rem;margin:.6rem 0}
.ps-seg button{flex:1 1 auto;border:1px solid var(--pl);background:var(--pe);color:var(--pm);border-radius:9px;padding:.35rem .5rem;font-size:.78rem;cursor:pointer;line-height:1.25}
.ps-seg button[aria-pressed=true]{border-color:var(--pg2);color:#F4F1E8;background:rgba(201,162,74,.15)}
.ps-note{font-size:.85rem;color:var(--pm);margin:.4rem 0}.ps-warn{color:#f2ad55}
.ps-msg{min-height:1.2em;font-size:.9rem;margin:.4rem 0}.ps-msg.err{color:#ff9a8a}.ps-msg.ok{color:#86efac}
.ps-modal{position:fixed;inset:0;background:rgba(2,6,16,.82);z-index:1000;display:grid;place-items:center;padding:1rem;overflow:auto}
.ps-dlg{background:#0f172a;border:1px solid var(--pl);border-radius:16px;padding:1rem;width:min(560px,100%);max-height:96vh;overflow:auto;color:#F4F1E8}
.ps-dlg h3{margin:.1rem 0 .6rem}
.ps-crop{display:grid;place-items:center;margin:.5rem 0}.ps-crop canvas{touch-action:none;cursor:grab;border-radius:10px;border:1px solid var(--pl);max-width:100%;background:#000}
.ps-full{position:fixed;inset:0;background:rgba(0,0,0,.94);z-index:1100;display:grid;place-items:center;padding:1rem}.ps-full canvas{max-width:96vw;max-height:92vh;width:auto;height:auto}
.ps-full button{position:fixed;top:.8rem;right:.8rem}
.ps{container-type:inline-size}
.ps-main>section.ps-card{display:none}.ps-main>section.ps-card.on{display:block;animation:psin .2s ease both}
@keyframes psin{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.ps-grid[data-tab=ps-preview]{grid-template-columns:minmax(0,1fr)!important}.ps-grid[data-tab=ps-preview] .ps-main{display:none}
.ps-grid[data-tab=ps-preview] .ps-side{position:static;width:100%;max-width:760px;justify-self:center}
@container (max-width:899px){.ps-grid:not([data-tab=ps-preview]) .ps-side{display:none}}
.ps-nav .ps-num{display:inline-grid;place-items:center;width:20px;height:20px;margin-right:8px;border-radius:50%;border:1px solid currentColor;font-size:.7rem;opacity:.7}
.ps-nav button{display:inline-flex;align-items:center;justify-content:center}.ps-nav button[aria-current=true] .ps-num{background:#D7B66E;border-color:#D7B66E;color:#16110A;opacity:1}
.ps-pager{display:flex;align-items:center;justify-content:space-between;gap:.6rem;flex-wrap:wrap;margin-top:1.2rem;padding-top:1rem;border-top:1px solid var(--pl)}
.ps-step{font-size:.82rem;color:var(--pm)}
@media(prefers-reduced-motion:reduce){.ps-main>section.ps-card.on{animation:none}}
@media(max-width:640px){.ps-range{grid-template-columns:1fr 44px}.ps-range span{grid-column:1/-1}.ps-card{padding:.8rem}}
`;
const css = () => { if (typeof document === 'undefined' || typeof document.getElementById !== 'function' || typeof document.head === 'undefined' || document.getElementById('ps-css')) return; const s = document.createElement('style'); s.id = 'ps-css'; s.textContent = CSS; document.head.appendChild(s); };

// ---------- pictures ----------
export function checkPictureFile(file, maxBytes) {
  if (!file) return 'Choose a picture first.';
  const name = String(file.name || '').toLowerCase();
  const okType = ACCEPT.includes(file.type) || (!file.type && /\.(jpe?g|png|webp)$/.test(name));
  if (!okType) return 'That file type is not supported. Please choose a JPG, JPEG, PNG or WebP picture.';
  if (file.size > maxBytes) return 'That picture is ' + (file.size / 1048576).toFixed(1) + ' MB. The limit is ' + Math.round(maxBytes / 1048576) + ' MB. Choose a smaller picture.';
  if (file.size < 100) return 'That file looks empty. Choose another picture.';
  return '';
}
const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('That picture could not be opened. It may be damaged. Try another one.')); i.src = src; });
const fileToUrl = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('That file could not be read.')); r.readAsDataURL(file); });
const dataBytes = (u) => Math.round((String(u).length - String(u).indexOf(',') - 1) * 0.75);
// Scales the picture down (never up), keeps its proportions and compresses it until it is small enough to store. A transparent PNG keeps a white background.
export function optimise(img, { maxSide, maxBytes, keepAlpha }) {
  let w = img.naturalWidth || img.width; let hgt = img.naturalHeight || img.height; const k = Math.min(1, maxSide / Math.max(w, hgt)); w = Math.max(1, Math.round(w * k)); hgt = Math.max(1, Math.round(hgt * k));
  for (let round = 0; round < 6; round += 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = hgt; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    if (!keepAlpha) { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, hgt); }
    g.drawImage(img, 0, 0, w, hgt);
    if (keepAlpha) { const png = c.toDataURL('image/png'); if (dataBytes(png) <= maxBytes) return { dataUrl: png, w, h: hgt, bytes: dataBytes(png) }; }
    for (const q of [0.9, 0.82, 0.74, 0.66, 0.58, 0.5]) { const jpg = c.toDataURL('image/jpeg', q); if (dataBytes(jpg) <= maxBytes) return { dataUrl: jpg, w, h: hgt, bytes: dataBytes(jpg) }; }
    w = Math.round(w * 0.82); hgt = Math.round(hgt * 0.82);
  }
  throw new Error('That picture is too detailed to shrink enough. Try a smaller one.');
}

// ---------- PDF (one picture on one page) ----------
export function jpegToPdf(jpeg, wPx, hPx, pageW, pageH) {
  const W = Math.round(pageW * 100) / 100; const H = Math.round(pageH * 100) / 100; const enc = new TextEncoder(); const parts = []; const offsets = []; let len = 0;
  const push = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const obj = (n, body) => { offsets[n] = len; push(n + ' 0 obj\n'); body(); push('\nendobj\n'); };
  obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => push('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'));
  obj(4, () => { push('<< /Type /XObject /Subtype /Image /Width ' + wPx + ' /Height ' + hPx + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpeg.length + ' >>\nstream\n'); push(jpeg); push('\nendstream'); });
  const content = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
  obj(5, () => push('<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream'));
  const xref = len; push('xref\n0 6\n0000000000 65535 f \n'); for (let i = 1; i <= 5; i += 1) push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  const out = new Uint8Array(len); let p = 0; for (const b of parts) { out.set(b, p); p += b.length; } return out;
}
const dataUrlBytes = (u) => { const b = atob(String(u).slice(String(u).indexOf(',') + 1)); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i += 1) a[i] = b.charCodeAt(i); return a; };
const slug = (s) => String(s || 'teacher').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'teacher';

// ---------- the studio ----------
export function mountProfileStudio(env) {
  css();
  const { inst, profile, api, h, setDirty, failText } = env;
  const ST = { ready: false, pro: {}, centre: {}, design: designOf(null), crop: { z: 1, cx: 0.5, cy: 0.5, shape: 'portrait' }, photo: '', logo: '', newPhoto: '', newLogo: '', removePhoto: false, removeLogo: false, dirty: false, saving: false, savedAt: 0, basic: {}, errors: {}, hidden: [], qrTooLong: false, cutout: '', newCutout: '', bgState: '', bgMsg: '', bgTried: '' };
  const imgs = { photo: null, logo: null, cutout: null };
  const root = h('div', { class: 'ps' });
  const $ = (sel, from = root) => from.querySelector(sel);
  const mark = () => { ST.dirty = true; if (setDirty) setDirty(true); status(); };
  const status = () => { const s = $('.ps-status'); if (!s) return; s.className = 'ps-status' + (ST.dirty ? ' dirty' : '') + (ST.errors._fail ? ' err' : ''); s.lastChild.textContent = ST.saving ? 'Saving…' : ST.dirty ? 'Unsaved changes' : ST.savedAt ? 'All changes saved' : 'No changes yet'; };
  const beforeUnload = (e) => { if (!root.isConnected) { window.removeEventListener('beforeunload', beforeUnload); return; } if (ST.dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { if (root.isConnected) schedule(); });

  const effectiveProfile = () => ({ ...profile, ...ST.basic });
  const studioNow = () => ({ pro: ST.pro, centre: ST.centre, design: ST.design });
  const photoSrc = () => (ST.removePhoto ? '' : ST.newPhoto || ST.photo);
  const logoSrc = () => (ST.removeLogo ? '' : ST.newLogo || ST.logo);
  // The background-removed copy always belongs to the photograph on show: a new photograph never uses the old copy.
  const cutoutSrc = () => (ST.removePhoto ? '' : ST.newPhoto ? ST.newCutout : (ST.newCutout || ST.cutout));
  const setImgs = async () => {
    const [p, l] = [photoSrc(), logoSrc()];
    try { imgs.photo = p ? await loadImage(p) : null; } catch { imgs.photo = null; }
    try { imgs.logo = l ? await loadImage(l) : null; } catch { imgs.logo = null; }
    const cu = cutoutSrc(); try { imgs.cutout = cu ? await loadImage(cu) : null; } catch { imgs.cutout = null; }
  };
  // Poster templates: the photo controls move and zoom the teacher picture inside the poster.
  const posterImages = (design) => {
    const d = design || ST.design; const z = Number(d.posterZoom) || 1; const px = (Number(d.posterX) || 0) / 100; const py = (Number(d.posterY) || 0) / 100;
    const useCut = d.bgRemove !== false && imgs.cutout;
    if (useCut) return { cutout: imgs.cutout, crop: { z, cx: 0.5 - px * 0.5, cy: 0.5 + py * 0.5 } };
    const c = ST.crop || {}; const cl = (v) => Math.min(1, Math.max(0, v));
    return { photo: imgs.photo, crop: { z: Math.min(4, Math.max(1, (Number(c.z) || 1) * Math.max(1, z))), cx: cl((Number(c.cx) || 0.5) - px * 0.5), cy: cl((Number(c.cy) || 0.5) - py * 0.5) } };
  };
  // One drawing call for both kinds of design: the classic cards and the poster templates.
  const paintDesign = (c, model, design, sizeKey, scale) => {
    const sz = SIZES[sizeKey] || SIZES.portrait;
    if (isPoster(design.theme)) return drawPoster(c, model, design, posterImages(design), { w: sz.w, h: sz.h, scale });
    return drawCard(c, model, design, { photo: imgs.photo, logo: imgs.logo, crop: ST.crop }, { size: sizeKey, scale });
  };

  // --- drawing ---
  let raf = 0; let thumbTimer = 0;
  const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; renderPreview(); }); clearTimeout(thumbTimer); thumbTimer = setTimeout(renderThumbs, 350); };
  const modelNow = () => buildCardModel(effectiveProfile(), studioNow());
  async function renderPreview() {
    const c = $('.ps-stage canvas'); if (!c) return; const model = modelNow(); ensureFonts(ST.design, JSON.stringify([model.name, model.centre, model.subjects, model.quals]));
    const size = SIZES[ST.design.size] || SIZES.portrait; const box = $('.ps-stage'); const cssW = Math.min(box ? box.clientWidth - 20 : 420, 520) || 420; const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (isPoster(ST.design.theme)) ensurePosterFonts(); const r = paintDesign(c, model, ST.design, SIZES[ST.design.size] ? ST.design.size : 'portrait', (cssW * dpr) / size.w);
    c.style.width = cssW + 'px'; c.style.height = Math.round(cssW * size.h / size.w) + 'px'; ST.hidden = r.hidden; ST.qrTooLong = model.qrTooLong; const n = $('.ps-fitnote'); if (n) note(n, r.hidden, model);
  }
  const HIDE_LABEL = { quals: 'qualifications', exp: 'experience', subjects: 'subjects', classes: 'classes', boards: 'boards', medium: 'medium', award: 'achievements', services: 'teaching services', timings: 'batch timings', bio: 'biography' };
  const note = (n, hidden, model) => {
    n.textContent = ''; const bits = [];
    if (hidden.length) bits.push('To keep the text easy to read, this size leaves out: ' + hidden.map((k) => HIDE_LABEL[k] || String(k).toLowerCase()).join(', ') + '. Choose a taller size or hide fields you do not need.');
    if (model.qrTooLong) bits.push('The QR code was skipped because that web address is too long. Use a shorter address.');
    if (!model.name) bits.push('Add the teacher\'s name to complete the card.');
    const p = paletteOf(ST.design); if (!isPoster(ST.design.theme) && contrastOf(p.text, p.bg) < 4.5) bits.push('Text and background colours are too close. Pick colours with stronger contrast.');
    if (isPoster(ST.design.theme) && ST.bgState === 'fail') bits.push('Background removal did not work, so the original photograph is used. Open Card Designer and press Retry.');
    if (!isPoster(ST.design.theme) && typeof document !== 'undefined' && document.fonts && document.fonts.check && !document.fonts.check('600 20px "' + (FONT_PAIRS.find((f) => f.id === ST.design.font) || FONT_PAIRS[0]).head + '"')) bits.push('The premium fonts are still loading or could not load. Check your internet connection; downloads wait for them.');
    n.className = 'ps-note ps-fitnote' + (bits.length ? ' ps-warn' : ''); n.textContent = bits.join(' ');
  };
  async function renderThumbs() {
    const model = modelNow(); ensureFonts(ST.design, JSON.stringify([model.name, model.centre]));
    for (const c of root.querySelectorAll('.ps-theme canvas')) { const t = c.dataset.theme; const sk = isPoster(t) ? 'portrait34' : 'portrait'; paintDesign(c, model, { ...ST.design, theme: t, bg: '', accent: '', text: '', size: sk }, sk, 150 / SIZES[sk].w); }
  }

  // --- field builders ---
  const setIn = (scope, key, val) => { (scope === 'pro' ? ST.pro : ST.centre)[key] = val; if (scope === 'pro' && key === 'name') ST.basic.fullName = val; if (scope === 'centre' && key === 'name') ST.basic.tuitionName = val; if (scope === 'pro' && key === 'mobile') ST.basic.mobile = val; mark(); schedule(); };
  const errSpan = (id) => h('span', { class: 'ferr', 'data-err': id });
  const text = (scope, key, label, o = {}) => {
    const data = scope === 'pro' ? ST.pro : ST.centre; const v = data[key] == null ? '' : data[key];
    const el = o.area ? h('textarea', { name: scope + '.' + key, maxlength: o.max || 300, placeholder: o.ph || '' }, v) : h('input', { name: scope + '.' + key, type: o.type || 'text', value: v, maxlength: o.max || 120, placeholder: o.ph || '', inputmode: o.mode, ...(o.type === 'number' ? { min: o.min, max: o.maxv } : {}) });
    el.addEventListener('input', () => setIn(scope, key, el.value));
    return h('label', { class: o.wide ? 'wide' : '' }, label, el, errSpan(scope + '.' + key));
  };
  const pick = (scope, key, label, options, o = {}) => {
    const data = scope === 'pro' ? ST.pro : ST.centre; const wrap = h('div', {}); const chips = h('div', { class: 'ps-chips' }); const draw = () => {
      const cur = Array.isArray(data[key]) ? data[key] : []; const all = [...options, ...cur.filter((x) => !options.includes(x))];
      chips.replaceChildren(...all.map((opt) => h('button', { type: 'button', class: 'ps-chip', 'aria-pressed': cur.includes(opt) ? 'true' : 'false', onclick: () => { const now = Array.isArray(data[key]) ? [...data[key]] : []; data[key] = now.includes(opt) ? now.filter((x) => x !== opt) : [...now, opt]; draw(); mark(); schedule(); } }, opt)));
    };
    draw(); const add = h('input', { type: 'text', maxlength: 40, placeholder: 'Add your own' }); const addBtn = h('button', { type: 'button', class: 'ps-btn', onclick: () => { const t = add.value.trim(); if (!t) return; if (!Array.isArray(data[key])) data[key] = []; if (!data[key].includes(t)) data[key].push(t); add.value = ''; draw(); mark(); schedule(); } }, 'Add');
    add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addBtn.click(); } });
    wrap.append(h('span', { style: 'font-size:.9rem;color:var(--pm)' }, label), chips, ...(o.custom === false ? [] : [h('div', { class: 'ps-add' }, add, addBtn)]), errSpan(scope + '.' + key));
    return h('div', { class: 'wide', style: 'margin:.4rem 0' }, wrap);
  };
  const dropdown = (scope, key, label, options, blank) => {
    const data = scope === 'pro' ? ST.pro : ST.centre; const el = h('select', { name: scope + '.' + key }, h('option', { value: '' }, blank), options.map((o) => h('option', { value: o, selected: data[key] === o ? true : undefined }, o)));
    el.addEventListener('change', () => setIn(scope, key, el.value)); return h('label', {}, label, el, errSpan(scope + '.' + key));
  };

  // --- section 1 and 2: text ---
  const sectionPro = () => h('section', { class: 'ps-card', id: 'ps-pro' }, h('h3', {}, 'Professional Profile'), h('p', { class: 'hint' }, 'Only the name is required. Everything else is optional and appears on the card only when you fill it in.'),
    h('div', { class: 'ps-fields' }, text('pro', 'name', 'Teacher\'s full name *', { max: 80 }), text('pro', 'designation', 'Professional designation', { max: 80, ph: 'For example Senior Mathematics Mentor' }),
      text('pro', 'mobile', 'Mobile number', { type: 'tel', max: 20, mode: 'tel' }), text('pro', 'whatsapp', 'WhatsApp number', { type: 'tel', max: 20, mode: 'tel' }),
      text('pro', 'publicEmail', 'Professional email (shown only if you switch it on)', { type: 'email', max: 120 }), text('pro', 'bio', 'Short professional biography', { area: true, max: 500, wide: true })),
    h('h4', { class: 'ps-h4' }, 'Academic information'),
    h('div', { class: 'ps-fields' }, text('pro', 'qualification', 'Highest educational qualification', { max: 100 }), text('pro', 'university', 'University or institution', { max: 100 }),
      text('pro', 'extraQuals', 'Additional qualifications', { area: true, max: 200, wide: true }), text('pro', 'certifications', 'Professional certifications', { area: true, max: 200, wide: true }),
      text('pro', 'experienceYears', 'Years of teaching experience', { type: 'number', min: 0, maxv: 70, max: 2, mode: 'numeric' }), text('pro', 'specialization', 'Subject specialization', { max: 100 }),
      pick('pro', 'subjects', 'Subjects taught', SUBJECT_OPTIONS), pick('pro', 'classes', 'Classes taught', CLASS_OPTIONS), pick('pro', 'boards', 'Education boards supported', BOARD_OPTIONS), pick('pro', 'medium', 'Teaching medium', MEDIUM_OPTIONS),
      text('pro', 'methodology', 'Teaching methodology', { area: true, max: 300, wide: true }), text('pro', 'achievements', 'Academic achievements', { area: true, max: 300, wide: true }), text('pro', 'awards', 'Awards and recognitions', { area: true, max: 200, wide: true })),
    h('h4', { class: 'ps-h4' }, 'Teaching services'),
    h('div', { class: 'ps-fields' }, pick('pro', 'services', 'Ways you teach', SERVICE_OPTIONS, { custom: false }), pick('pro', 'days', 'Available teaching days', DAY_OPTIONS, { custom: false }),
      text('pro', 'hours', 'Available teaching hours', { max: 60, ph: 'For example 4 PM – 8 PM' }), dropdown('pro', 'admission', 'Admission status', ADMISSION_OPTIONS, 'Not shown'),
      (() => { const el = h('select', { name: 'teachingMode' }, ['offline', 'online', 'hybrid'].map((o) => h('option', { value: o, selected: ST.basic.teachingMode === o ? true : undefined }, o.charAt(0).toUpperCase() + o.slice(1)))); el.addEventListener('change', () => { ST.basic.teachingMode = el.value; mark(); schedule(); }); return h('label', {}, 'Main teaching mode (used across AZIZ)', el, errSpan('teachingMode')); })()));
  const sectionCentre = () => h('section', { class: 'ps-card', id: 'ps-centre' }, h('h3', {}, 'Tuition Centre Information'), h('p', { class: 'hint' }, 'Used on your card and receipts. Your registered account email is never shown on the card.'),
    h('div', { class: 'ps-fields' }, text('centre', 'name', 'Tuition centre name', { max: 100 }), text('centre', 'tagline', 'Professional tagline', { max: 100 }), text('centre', 'estYear', 'Establishment year', { type: 'number', min: 1900, maxv: new Date().getFullYear(), mode: 'numeric', max: 4 }),
      (() => { const el = h('input', { name: 'locality', type: 'text', value: ST.basic.locality || '', maxlength: 120 }); el.addEventListener('input', () => { ST.basic.locality = el.value; mark(); schedule(); }); return h('label', {}, 'Locality or area (required for your account)', el, errSpan('locality')); })(),
      text('centre', 'address', 'Complete address', { max: 160, wide: true }), text('centre', 'landmark', 'Landmark', { max: 80 }), text('centre', 'city', 'City or locality', { max: 60 }), text('centre', 'district', 'District', { max: 60 }), text('centre', 'state', 'State', { max: 60 }),
      text('centre', 'pin', 'PIN code', { max: 6, mode: 'numeric' }), text('centre', 'phone', 'Contact number', { type: 'tel', max: 20, mode: 'tel' }), text('centre', 'whatsapp', 'WhatsApp number', { type: 'tel', max: 20, mode: 'tel' }),
      text('centre', 'mapsUrl', 'Google Maps location URL', { type: 'url', max: 300, wide: true }), text('centre', 'website', 'Website URL', { type: 'url', max: 300 }), text('centre', 'facebook', 'Facebook page', { type: 'url', max: 300 }),
      text('centre', 'instagram', 'Instagram profile', { max: 300, ph: 'https://instagram.com/… or @handle' }), text('centre', 'youtube', 'YouTube channel', { type: 'url', max: 300 }), dropdown('centre', 'admission', 'Admission status (centre)', ADMISSION_OPTIONS, 'Not shown'),
      pick('centre', 'classes', 'Available classes', CLASS_OPTIONS), pick('centre', 'subjects', 'Available subjects', SUBJECT_OPTIONS), text('centre', 'timings', 'Batch timings', { max: 160, wide: true, ph: 'For example Morning 7–9 AM, Evening 4–8 PM' })));

  // --- section 3: photo and logo ---
  const picMsg = h('p', { class: 'ps-msg', role: 'status' }); const bar = h('div', { class: 'ps-bar' }, h('i'));
  const say = (m, kind) => { picMsg.textContent = m || ''; picMsg.className = 'ps-msg' + (kind ? ' ' + kind : ''); };
  const progress = (pct, busy) => { bar.className = 'ps-bar' + (busy ? ' busy' : ''); bar.firstChild.style.width = busy ? '' : pct + '%'; };
  const fileInput = (accept, onFile) => { const i = h('input', { type: 'file', accept, hidden: true, 'aria-label': 'Choose a picture' }); i.style.display = 'none'; i.addEventListener('change', () => { const f = i.files && i.files[0]; i.value = ''; if (f) onFile(f); }); return i; };
  const thumbs = { photo: h('div', { class: 'thumb', role: 'img', 'aria-label': 'Profile photograph' }), logo: h('div', { class: 'thumb logo', role: 'img', 'aria-label': 'Centre logo' }) };
  const paintThumbs = () => {
    const p = photoSrc(); thumbs.photo.replaceChildren(); thumbs.photo.style.backgroundImage = ''; if (p && imgs.photo) { const c = document.createElement('canvas'); c.width = 132 * 2; c.height = 165 * 2; const g = c.getContext('2d'); const r = coverRect(imgs.photo.naturalWidth, imgs.photo.naturalHeight, c.width, c.height, ST.crop); g.drawImage(imgs.photo, r.sx, r.sy, r.vw, r.vh, 0, 0, c.width, c.height); thumbs.photo.append(c); } else thumbs.photo.textContent = 'No photograph';
    const l = logoSrc(); thumbs.logo.textContent = ''; thumbs.logo.style.backgroundImage = l ? 'url(' + l + ')' : ''; if (!l) thumbs.logo.textContent = 'No logo';
    const has = !!p; for (const b of root.querySelectorAll('[data-needs-photo]')) b.disabled = !has; for (const b of root.querySelectorAll('[data-needs-logo]')) b.disabled = !l;
  };
  async function openCropper(src, fromFile) {
    let img; try { img = await loadImage(src); } catch (e) { say(e.message, 'err'); return; }
    const st = { ...ST.crop }; const iw = img.naturalWidth; const ih = img.naturalHeight; const overlay = h('div', { class: 'ps-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Edit photograph' });
    const cv = h('canvas', { tabindex: '0', 'aria-label': 'Photograph crop. Drag to reposition, or use the arrow keys. Plus and minus zoom.' }); const dims = () => (st.shape === 'square' ? [360, 360] : [320, 400]);
    const draw = () => { const [w, hh] = dims(); cv.width = w * 2; cv.height = hh * 2; cv.style.width = w + 'px'; cv.style.height = hh + 'px'; const g = cv.getContext('2d'); const r = coverRect(iw, ih, cv.width, cv.height, st); g.drawImage(img, r.sx, r.sy, r.vw, r.vh, 0, 0, cv.width, cv.height); g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; for (const f of [1 / 3, 2 / 3]) { g.beginPath(); g.moveTo(cv.width * f, 0); g.lineTo(cv.width * f, cv.height); g.stroke(); g.beginPath(); g.moveTo(0, cv.height * f); g.lineTo(cv.width, cv.height * f); g.stroke(); } };
    const clampC = () => { const [w, hh] = dims(); const sc = Math.max(w / iw, hh / ih) * st.z; const vw = w / sc; const vh = hh / sc; st.cx = Math.min(1 - vw / iw / 2, Math.max(vw / iw / 2, st.cx)); st.cy = Math.min(1 - vh / ih / 2, Math.max(vh / ih / 2, st.cy)); };
    const zoom = h('input', { type: 'range', min: '1', max: '4', step: '0.01', value: String(st.z), 'aria-label': 'Zoom' }); const setZ = (z) => { st.z = Math.min(4, Math.max(1, z)); zoom.value = String(st.z); clampC(); draw(); };
    zoom.addEventListener('input', () => setZ(Number(zoom.value)));
    let drag = null; cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, cx: st.cx, cy: st.cy }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const [w, hh] = dims(); const sc = Math.max(w / iw, hh / ih) * st.z; st.cx = drag.cx - (e.clientX - drag.x) / sc / iw; st.cy = drag.cy - (e.clientY - drag.y) / sc / ih; clampC(); draw(); });
    const end = () => { drag = null; cv.style.cursor = 'grab'; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); setZ(st.z + (e.deltaY < 0 ? 0.1 : -0.1)); }, { passive: false });
    cv.addEventListener('keydown', (e) => { const step = 0.02 / st.z; const m = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key]; if (m) { e.preventDefault(); st.cx += m[0]; st.cy += m[1]; clampC(); draw(); } else if (e.key === '+' || e.key === '=') setZ(st.z + 0.1); else if (e.key === '-') setZ(st.z - 0.1); });
    const shapeBtns = ['portrait', 'square'].map((s) => h('button', { type: 'button', 'aria-pressed': st.shape === s ? 'true' : 'false', onclick: () => { st.shape = s; shapeBtns.forEach((b, i) => b.setAttribute('aria-pressed', ['portrait', 'square'][i] === s ? 'true' : 'false')); clampC(); draw(); } }, s === 'portrait' ? 'Portrait 4:5' : 'Square 1:1'));
    const apply = h('button', { type: 'button', class: 'ps-btn gold', onclick: () => { try {
      if (fromFile) { const o = optimise(img, { maxSide: 1400, maxBytes: PHOTO_MAX_BYTES, keepAlpha: false }); ST.newPhoto = o.dataUrl; ST.removePhoto = false; }
      ST.crop = { ...st }; clampC(); overlay.remove(); mark(); if (fromFile) { ST.newCutout = ''; ST.bgState = ''; ST.bgTried = ''; } await_().then(() => { if (fromFile && ST.design.bgRemove !== false) cutBackground(); }); say('Photograph ready. Press Save Profile to keep it.', 'ok'); progress(100, false);
    } catch (e) { say(e.message, 'err'); } } }, 'Apply');
    const await_ = async () => { await setImgs(); paintThumbs(); schedule(); };
    overlay.addEventListener('keydown', (e) => { if (e.key === 'Escape') overlay.remove(); });
    overlay.append(h('div', { class: 'ps-dlg' }, h('h3', {}, 'Edit photograph'), h('p', { class: 'hint' }, 'Drag to reposition. Zoom to frame the face. The picture is never stretched.'), h('div', { class: 'ps-crop' }, cv),
      h('div', { class: 'ps-seg' }, ...shapeBtns), h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', 'aria-label': 'Zoom out', onclick: () => setZ(st.z - 0.2) }, '−'), zoom, h('button', { type: 'button', class: 'ps-btn', 'aria-label': 'Zoom in', onclick: () => setZ(st.z + 0.2) }, '+')),
      h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { st.z = 1; st.cx = 0.5; st.cy = 0.5; zoom.value = '1'; clampC(); draw(); } }, 'Reset crop'), apply, h('button', { type: 'button', class: 'ps-btn', onclick: () => overlay.remove() }, 'Cancel'))));
    document.body.append(overlay); clampC(); draw(); cv.focus();
  }
  async function takePhoto(file) {
    const bad = checkPictureFile(file, PHOTO_MAX_UPLOAD); if (bad) { say(bad, 'err'); return; }
    say('Reading picture…'); progress(0, true);
    try { const url = await fileToUrl(file); progress(100, false); say(''); ST.crop = { z: 1, cx: 0.5, cy: 0.5, shape: ST.crop.shape }; await openCropper(url, true); } catch (e) { progress(0, false); say(e.message, 'err'); }
  }
  async function takeLogo(file) {
    const bad = checkPictureFile(file, LOGO_MAX_UPLOAD); if (bad) { say(bad, 'err'); return; }
    try { const url = await fileToUrl(file); const img = await loadImage(url); const o = optimise(img, { maxSide: 480, maxBytes: LOGO_MAX_BYTES, keepAlpha: file.type === 'image/png' }); ST.newLogo = o.dataUrl; ST.removeLogo = false; mark(); await setImgs(); paintThumbs(); schedule(); say('Logo ready. Press Save Profile to keep it.', 'ok'); } catch (e) { say(e.message, 'err'); }
  }
  const photoPick = fileInput('image/jpeg,image/png,image/webp', takePhoto); const logoPick = fileInput('image/jpeg,image/png,image/webp', takeLogo);
  const drop = h('div', { class: 'ps-drop', role: 'button', tabindex: '0', 'aria-label': 'Upload a photograph. Click, press Enter, or drop a file here.' }, 'Drop a photograph here, or click to choose one', h('br'), h('small', {}, 'JPG, PNG or WebP, up to 5 MB'));
  drop.addEventListener('click', () => photoPick.click()); drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); photoPick.click(); } });
  for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
  for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); });
  drop.addEventListener('drop', (e) => { const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) takePhoto(f); });
  const sectionPhoto = () => h('section', { class: 'ps-card', id: 'ps-photo' }, h('h3', {}, 'Profile Photo & Logo'), h('p', { class: 'hint' }, 'Your original stays saved until a new one is uploaded successfully.'),
    h('div', { class: 'ps-pic' }, thumbs.photo, h('div', { style: 'flex:1;min-width:240px' }, drop, h('div', { class: 'ps-row' },
      h('button', { type: 'button', class: 'ps-btn gold', onclick: () => photoPick.click() }, 'Upload Photo'),
      h('button', { type: 'button', class: 'ps-btn', 'data-needs-photo': '1', onclick: () => { const s = photoSrc(); if (s) openCropper(s, false); } }, 'Edit Photo'),
      h('button', { type: 'button', class: 'ps-btn', 'data-needs-photo': '1', onclick: () => { ST.removePhoto = true; ST.newPhoto = ''; ST.newCutout = ''; ST.bgState = ''; mark(); setImgs().then(() => { paintThumbs(); schedule(); }); say('Photograph will be removed when you save.', ''); } }, 'Remove')), bar, picMsg)),
    h('h4', { class: 'ps-h4' }, 'Centre logo'), h('div', { class: 'ps-pic' }, thumbs.logo, h('div', { style: 'flex:1;min-width:240px' }, h('p', { class: 'hint' }, 'JPG, PNG or WebP up to 2 MB. It is resized automatically.'), h('div', { class: 'ps-row' },
      h('button', { type: 'button', class: 'ps-btn', onclick: () => logoPick.click() }, 'Upload logo'),
      h('button', { type: 'button', class: 'ps-btn', 'data-needs-logo': '1', onclick: () => { ST.removeLogo = true; ST.newLogo = ''; mark(); setImgs().then(() => { paintThumbs(); schedule(); }); } }, 'Remove logo')))), photoPick, logoPick);

  // --- section 4: designer ---
  const dset = (k, v) => { ST.design[k] = v; mark(); schedule(); };
  const range = (label, key, lo, hi, step, fmt) => { const out = h('output', {}, fmt(ST.design[key])); const el = h('input', { type: 'range', min: lo, max: hi, step, value: ST.design[key], 'aria-label': label }); el.addEventListener('input', () => { dset(key, Number(el.value)); out.textContent = fmt(Number(el.value)); }); return h('div', { class: 'ps-range' }, h('span', {}, label), el, out); };
  const seg = (items, get, set) => { const wrap = h('div', { class: 'ps-seg' }); const draw = () => wrap.replaceChildren(...items.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': get() === v ? 'true' : 'false', onclick: () => { set(v); draw(); } }, l))); draw(); return wrap; };
  const themeGallery = (list) => { const wrap = h('div', { class: 'ps-themes' }); const draw = () => wrap.replaceChildren(...Object.entries(list).map(([k, t]) => { const c = h('canvas', { 'data-theme': k, width: 150, height: t.poster ? 200 : 188 }); return h('button', { type: 'button', class: 'ps-theme', 'aria-pressed': ST.design.theme === k ? 'true' : 'false', 'aria-label': t.name + ', ' + t.style, onclick: () => { const was = isPoster(ST.design.theme); ST.design.theme = k; ST.design.bg = ''; ST.design.accent = ''; ST.design.text = ''; mark();
      // switching between a poster template and a classic card changes which controls apply
      if (was !== isPoster(k)) { if (isPoster(k) && ST.design.size === 'portrait') ST.design.size = 'portrait34'; rebuildDesign(); syncSizes(); } else { for (const b of root.querySelectorAll('.ps-theme')) b.setAttribute('aria-pressed', b.querySelector('canvas').dataset.theme === k ? 'true' : 'false'); renderThumbs(); const cs = root.querySelectorAll('.ps-colors input[type=color]'); cs.forEach((i) => { i.value = '#000000'; }); syncColors(); }
      if (isPoster(k) && photoSrc() && !cutoutSrc() && ST.design.bgRemove !== false) cutBackground(); schedule(); } }, c, h('div', {}, t.name)); })); draw(); return wrap; };
  const syncSizes = () => { for (const b of root.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', b.dataset.size === ST.design.size ? 'true' : 'false'); };
  // --- background removal (runs on this device; the original photograph is always kept) ---
  let bgRun = null;
  const bgSync = (pct) => {
    for (const n of root.querySelectorAll('.ps-bgmsg')) { n.textContent = ST.bgMsg || (cutoutSrc() ? 'Background removed.' : ''); n.className = 'ps-msg ps-bgmsg' + (ST.bgState === 'fail' ? ' err' : ST.bgState === 'ok' ? ' ok' : ''); }
    for (const b of root.querySelectorAll('.ps-bgbar')) b.firstChild.style.width = ST.bgState === 'busy' ? Math.max(5, pct || 5) + '%' : ST.bgState === 'ok' ? '100%' : '0%';
    for (const b of root.querySelectorAll('[data-bg-run]')) { b.disabled = ST.bgState === 'busy' || !photoSrc(); b.textContent = ST.bgState === 'busy' ? 'Removing…' : ST.bgState === 'fail' ? 'Retry' : cutoutSrc() ? 'Reprocess' : 'Remove background'; }
  };
  function cutBackground(force) {
    const src = photoSrc(); if (!src || !imgs.photo) { ST.bgMsg = 'Upload a photograph first.'; bgSync(); return Promise.resolve(); }
    if (bgRun) return bgRun; if (!force && ST.bgTried === src) return Promise.resolve();
    ST.bgTried = src; ST.bgState = 'busy'; ST.bgMsg = 'Removing the background…'; bgSync(5);
    bgRun = (async () => {
      try {
        const r = await removeBackground(imgs.photo, { onStage: (m, pct) => { ST.bgMsg = m; bgSync(pct); } });
        if (photoSrc() !== src) return; // the photograph changed while this was running
        ST.newCutout = r.dataUrl; ST.bgState = 'ok'; ST.bgMsg = 'Background removed. Press Save Profile to keep it.'; mark(); await setImgs(); schedule(); renderThumbs();
      } catch (e) {
        ST.bgState = 'fail'; const m = e && e.message && !(e instanceof TypeError) ? e.message : '';
        ST.bgMsg = (m || 'The background remover could not load. Check your internet connection.') + ' Your original photograph is used for now. Press Retry to try again.'; schedule();
      } finally { bgRun = null; bgSync(); }
    })();
    return bgRun;
  }
  const posterPanel = () => h('div', { class: 'ps-posterctl' },
    h('h4', { class: 'ps-h4' }, 'Poster photograph'), h('p', { class: 'hint' }, 'Posters use your photograph with the background removed. It is done on this device and your original photograph is always kept.'),
    h('div', { class: 'ps-toggles' }, h('label', {}, h('input', { type: 'checkbox', checked: ST.design.bgRemove !== false ? true : undefined, onchange: (e) => { dset('bgRemove', e.target.checked); if (e.target.checked && !cutoutSrc()) cutBackground(); } }), 'Use the background-removed photograph')),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn gold', 'data-bg-run': '1', onclick: () => { if (ST.design.bgRemove === false) dset('bgRemove', true); cutBackground(true).then(rebuildDesign); } }, 'Remove background'),
      h('button', { type: 'button', class: 'ps-btn', 'data-needs-photo': '1', onclick: () => { dset('bgRemove', false); rebuildDesign(); } }, 'Restore original'),
      h('button', { type: 'button', class: 'ps-btn', onclick: () => photoPick.click() }, photoSrc() ? 'Replace photo' : 'Upload photo')),
    h('div', { class: 'ps-bar ps-bgbar' }, h('i')), h('p', { class: 'ps-msg ps-bgmsg', role: 'status' }),
    range('Photo zoom', 'posterZoom', 0.6, 2.5, 0.05, (v) => Math.round(v * 100) + '%'), range('Move left / right', 'posterX', -50, 50, 1, (v) => String(v)), range('Move up / down', 'posterY', -50, 50, 1, (v) => String(v)),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { ST.design.posterZoom = 1; ST.design.posterX = 0; ST.design.posterY = 0; mark(); rebuildDesign(); schedule(); } }, 'Reset photo position')));
  const colorIn = (label, key) => { const el = h('input', { type: 'color', value: '#000000', 'data-k': key, 'aria-label': label }); el.addEventListener('input', () => { dset(key, el.value.toUpperCase()); }); return h('label', {}, label, el); };
  const syncColors = () => { const p = paletteOf(ST.design); for (const i of root.querySelectorAll('.ps-colors input[type=color]')) i.value = ({ bg: p.bg, accent: p.accent, text: p.text })[i.dataset.k]; };
  const sectionDesign = () => { const poster = isPoster(ST.design.theme); return h('section', { class: 'ps-card', id: 'ps-design' }, h('h3', {}, 'Profile Card Designer'), h('p', { class: 'hint' }, 'Every change shows on the preview straight away.'),
    h('h4', { class: 'ps-h4' }, 'Poster templates'), h('p', { class: 'hint' }, 'Bold promotional posters with a large teacher photograph. Every word comes from your saved profile.'), themeGallery(POSTERS),
    h('h4', { class: 'ps-h4' }, 'Classic cards'), themeGallery(THEMES),
    ...(poster ? [posterPanel()] : []),
    h('div', { class: 'ps-classicctl', hidden: poster ? true : undefined }, h('h4', { class: 'ps-h4' }, 'Typography'), seg(FONT_PAIRS.map((f) => [f.id, f.name]), () => ST.design.font, (v) => dset('font', v)),
    h('h4', { class: 'ps-h4' }, 'Colours'), h('div', { class: 'ps-colors' }, colorIn('Background', 'bg'), colorIn('Accent', 'accent'), colorIn('Text', 'text'), h('label', {}, ' ', h('button', { type: 'button', class: 'ps-btn', style: 'display:block;width:100%;margin-top:.25rem', onclick: () => { ST.design.bg = ''; ST.design.accent = ''; ST.design.text = ''; mark(); syncColors(); schedule(); } }, 'Use theme colours'))),
    h('h4', { class: 'ps-h4' }, 'Portrait'), range('Portrait size', 'portraitSize', 0.36, 0.5, 0.01, (v) => Math.round(v * 100) + '%'), range('Move left / right', 'portraitX', -50, 50, 1, (v) => String(v)), range('Move up / down', 'portraitY', -50, 50, 1, (v) => String(v)),
    seg([['left', 'Portrait on the left'], ['right', 'Portrait on the right']], () => ST.design.align, (v) => dset('align', v)),
    h('h4', { class: 'ps-h4' }, 'Border and finish'), seg([['none', 'No border'], ['fine', 'Fine border'], ['double', 'Double border']], () => ST.design.border, (v) => dset('border', v)),
    h('div', { class: 'ps-toggles' }, h('label', {}, h('input', { type: 'checkbox', checked: ST.design.shadow ? true : undefined, onchange: (e) => dset('shadow', e.target.checked) }), 'Soft shadow behind the portrait')),
    h('h4', { class: 'ps-h4' }, 'Tagline'), h('label', {}, 'Custom tagline for the card (leave empty to use the centre tagline)', (() => { const el = h('input', { type: 'text', maxlength: 100, value: ST.design.tagline || '' }); el.addEventListener('input', () => dset('tagline', el.value)); return el; })()),
    h('h4', { class: 'ps-h4' }, 'What appears on the card'), h('div', { class: 'ps-toggles' }, SHOW_LABELS.map(([k, l]) => h('label', {}, h('input', { type: 'checkbox', checked: ST.design.show[k] ? true : undefined, onchange: (e) => { ST.design.show = { ...ST.design.show, [k]: e.target.checked }; mark(); schedule(); } }), l))),
    h('h4', { class: 'ps-h4' }, 'QR code'), h('label', {}, 'The QR code links to', (() => { const el = h('select', {}, [['website', 'My website'], ['whatsapp', 'My WhatsApp number'], ['maps', 'My Google Maps location']].map(([v, l]) => h('option', { value: v, selected: ST.design.qrTarget === v ? true : undefined }, l))); el.addEventListener('change', () => dset('qrTarget', el.value)); return el; })()),
    h('p', { class: 'ps-note' }, 'The QR code appears only when you switch it on above and the matching address is filled in.')),
    ...(poster ? [h('h4', { class: 'ps-h4' }, 'What appears on the poster'), h('div', { class: 'ps-toggles' }, SHOW_LABELS.filter(([k]) => ['contact', 'qual', 'exp', 'subjects', 'classes', 'board', 'medium', 'services', 'address', 'admission'].includes(k)).map(([k, l]) => h('label', {}, h('input', { type: 'checkbox', checked: ST.design.show[k] ? true : undefined, onchange: (e) => { ST.design.show = { ...ST.design.show, [k]: e.target.checked }; mark(); schedule(); } }), l)))] : []),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { if (window.confirm('Reset the card design to the default? Your information is not changed.')) { const keep = ST.design.size; const th = ST.design.theme; ST.design = { ...designOf(null), size: keep, theme: isPoster(th) ? th : designOf(null).theme }; mark(); rebuildDesign(); schedule(); } } }, 'Reset Design'))); };
  const rebuildDesign = () => { const old = $('#ps-design'); if (old) { const n = withPager(sectionDesign()); if (old.classList.contains('on')) n.classList.add('on'); old.replaceWith(n); } syncColors(); renderThumbs(); bgSync(); };

  // --- exports ---
  const sizeKey = () => (SIZES[ST.design.size] ? ST.design.size : 'portrait');
  // teacher name, template and ratio, for example munna-aziz-royal-blue-portrait-3-4
  const fileBase = (model, size) => slug(model.name) + '-' + slug(((POSTERS[ST.design.theme] || THEMES[ST.design.theme] || {}).name) || 'profile-card').slice(0, 30) + '-' + slug((SIZES[size] || {}).label || size);
  async function renderFull(size) {
    const model = modelNow(); await ensureFonts(ST.design, JSON.stringify([model.name, model.centre, model.subjects, model.quals, model.bio]), true); await setImgs();
    if (isPoster(ST.design.theme)) await ensurePosterFonts();
    const c = document.createElement('canvas'); paintDesign(c, model, { ...ST.design, size }, size, 1); return c;
  }
  const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Your browser could not make that file. Try a smaller size.'))), type, q));
  const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const busy = (on, label) => { for (const b of root.querySelectorAll('[data-export]')) b.disabled = on; const m = $('.ps-expmsg'); if (m) { m.textContent = on ? label : ''; m.className = 'ps-msg ps-expmsg'; } };
  async function download(kind) {
    const size = sizeKey(); const model = modelNow(); if (!model.name) { fail('Add the teacher\'s name before downloading.'); return; }
    busy(true, 'Preparing ' + kind.toUpperCase() + '…');
    try {
      const c = await renderFull(size); const base = fileBase(model, size);
      if (kind === 'png') save(await toBlob(c, 'image/png'), base + '.png');
      else if (kind === 'jpg') save(await toBlob(c, 'image/jpeg', 0.95), base + '.jpg');
      else { const jpeg = dataUrlBytes(c.toDataURL('image/jpeg', 0.95)); const a4 = size === 'a4'; const a4l = size === 'a4l'; save(new Blob([jpegToPdf(jpeg, c.width, c.height, a4 ? 595.28 : a4l ? 841.89 : c.width * 0.75, a4 ? 841.89 : a4l ? 595.28 : c.height * 0.75)], { type: 'application/pdf' }), base + '.pdf'); }
      busy(false); const e = $('.ps-expmsg'); if (e) { e.textContent = 'Downloaded ' + kind.toUpperCase() + ' (' + c.width + ' × ' + c.height + ').'; e.className = 'ps-msg ps-expmsg ok'; }
    } catch (e) { fail(e.message || 'Could not prepare the download.'); }
  }
  const fail = (msg) => { busy(false); const e = $('.ps-expmsg'); if (e) { e.textContent = msg; e.className = 'ps-msg ps-expmsg err'; } };
  async function share() {
    const model = modelNow(); if (!model.name) { fail('Add the teacher\'s name before sharing.'); return; } busy(true, 'Preparing to share…');
    try {
      const size = sizeKey(); const c = await renderFull(size); const blob = await toBlob(c, 'image/png'); const file = new File([blob], fileBase(model, size) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) { try { await navigator.share({ files: [file], title: model.name + (model.centre ? ' · ' + model.centre : '') }); busy(false); return; } catch (e) { if (e && e.name === 'AbortError') { busy(false); return; } } }
      save(blob, file.name); busy(false); const e = $('.ps-expmsg'); if (e) { e.textContent = 'Sharing is not available on this device, so the picture was downloaded instead.'; e.className = 'ps-msg ps-expmsg ok'; }
    } catch (e) { fail(e.message || 'Could not share.'); }
  }
  async function fullscreen() {
    const model = modelNow(); await ensureFonts(ST.design, JSON.stringify([model.name, model.centre]), true); const size = SIZES[sizeKey()]; const k = Math.min((window.innerWidth * 0.96) / size.w, (window.innerHeight * 0.92) / size.h);
    if (isPoster(ST.design.theme)) await ensurePosterFonts(); const c = document.createElement('canvas'); paintDesign(c, model, ST.design, sizeKey(), k * Math.min(2, window.devicePixelRatio || 1)); c.style.width = Math.round(size.w * k) + 'px'; c.style.height = Math.round(size.h * k) + 'px';
    const ov = h('div', { class: 'ps-full', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Full screen preview' }, c, h('button', { type: 'button', class: 'ps-btn gold', onclick: () => ov.remove() }, 'Close')); ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); }); ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') ov.remove(); });
    document.body.append(ov); ov.querySelector('button').focus();
  }

  // --- saving ---
  const applyErrors = (errs) => { for (const n of root.querySelectorAll('[data-err]')) n.textContent = errs[n.dataset.err] || ''; };
  const BASIC_MAP = { fullName: 'pro.name', tuitionName: 'centre.name', mobile: 'pro.mobile', teachingMode: 'teachingMode', locality: 'locality' };
  async function saveAll() {
    if (ST.saving) return; const msg = $('.ps-savemsg'); const say2 = (t, k) => { if (msg) { msg.textContent = t; msg.className = 'ps-msg ps-savemsg' + (k ? ' ' + k : ''); } };
    applyErrors({}); ST.errors = {}; if (!String(ST.pro.name || '').trim() || String(ST.pro.name).trim().length < 2) { applyErrors({ 'pro.name': 'Enter the teacher\'s full name.' }); say2('Please fix the highlighted field.', 'err'); ($('[name="pro.name"]') || {}).focus && $('[name="pro.name"]').focus(); return; }
    ST.saving = true; status(); for (const b of root.querySelectorAll('[data-save]')) b.disabled = true; say2('Saving…'); const hasPic = !!(ST.newPhoto || ST.newLogo || ST.newCutout); if (hasPic) { progress(0, true); say('Uploading pictures…'); }
    try {
      const changed = {}; for (const k of Object.keys(BASIC_MAP)) if (ST.basic[k] !== undefined && ST.basic[k] !== (profile[k] ?? '')) changed[k] = ST.basic[k];
      if (Object.keys(changed).length) await env.persist(changed);
      const body = { values: { pro: ST.pro, centre: ST.centre, design: ST.design, photoCrop: ST.crop } };
      if (ST.newPhoto) body.photo = { dataUrl: ST.newPhoto }; else if (ST.removePhoto) body.photo = { remove: true };
      if (ST.newLogo) body.logo = { dataUrl: ST.newLogo }; else if (ST.removeLogo) body.logo = { remove: true };
      if (ST.newCutout && !ST.removePhoto) body.cutout = { dataUrl: ST.newCutout };
      const r = await api('institutionStudioSave', body);
      if (ST.newPhoto) { ST.photo = ST.newPhoto; ST.newPhoto = ''; ST.cutout = ''; } if (body.cutout) ST.cutout = body.cutout.dataUrl; ST.newCutout = ''; if (ST.removePhoto) { ST.photo = ''; ST.cutout = ''; ST.removePhoto = false; } if (ST.newLogo) { ST.logo = ST.newLogo; ST.newLogo = ''; } if (ST.removeLogo) { ST.logo = ''; ST.removeLogo = false; }
      ST.dirty = false; ST.savedAt = (r && r.updatedAt) || Date.now(); if (setDirty) setDirty(false); progress(hasPic ? 100 : 0, false); if (hasPic) say('Pictures saved.', 'ok'); say2('Saved.', 'ok');
    } catch (er) {
      const errs = (er && er.details && er.details.errors) || {}; const mapped = {}; for (const [k, v] of Object.entries(errs)) mapped[BASIC_MAP[k] || k] = v; applyErrors(mapped); ST.errors._fail = true;
      progress(0, false); say2((failText ? failText(er) : (er && er.message)) || 'Could not save. Your changes are still here. Try again.', 'err');
      const first = root.querySelector('[data-err]:not(:empty)'); const fsec = first && first.closest && first.closest('section.ps-card'); if (fsec && fsec.id) showTab(fsec.id); if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } finally { ST.saving = false; for (const b of root.querySelectorAll('[data-save]')) b.disabled = false; status(); }
  }

  // --- preview panel ---
  const sidePanel = () => h('aside', { class: 'ps-side', id: 'ps-preview' }, h('div', { class: 'ps-prev' }, h('h3', { style: 'margin:0 0 .5rem;font-size:1.1rem' }, 'Preview & Download'),
    h('div', { class: 'ps-stage' }, h('canvas', { role: 'img', 'aria-label': 'Live preview of your profile card' })),
    h('div', { class: 'ps-seg', role: 'group', 'aria-label': 'Card size' }, ...Object.entries(SIZES).map(([k, s]) => h('button', { type: 'button', 'data-size': k, 'aria-pressed': ST.design.size === k ? 'true' : 'false', onclick: () => { ST.design.size = k; mark(); for (const b of root.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', b.dataset.size === k ? 'true' : 'false'); schedule(); } }, s.label, h('br'), h('small', {}, s.note)))),
    h('p', { class: 'ps-note ps-fitnote' }),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: fullscreen }, 'Preview Full Screen'), h('button', { type: 'button', class: 'ps-btn', onclick: () => showTab('ps-design') }, 'Change Theme')),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn gold', 'data-export': '1', onclick: () => download('png') }, 'Download PNG'), h('button', { type: 'button', class: 'ps-btn', 'data-export': '1', onclick: () => download('jpg') }, 'Download JPG'), h('button', { type: 'button', class: 'ps-btn', 'data-export': '1', onclick: () => download('pdf') }, 'Download PDF'), h('button', { type: 'button', class: 'ps-btn', 'data-export': '1', onclick: share }, 'Share Profile Card')),
    h('p', { class: 'ps-msg ps-expmsg', role: 'status' }),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn gold', 'data-save': '1', onclick: saveAll }, 'Save Profile'), h('span', { class: 'ps-status' }, h('i', { class: 'ps-dot' }), h('span', {}, 'No changes yet'))),
    h('p', { class: 'ps-msg ps-savemsg', role: 'status' })));

  // Section tabs: one section is shown at a time. Back / Next move between them; nothing scrolls the page.
  const TABS = [['Professional Profile', 'ps-pro'], ['Tuition Centre', 'ps-centre'], ['Photo & Logo', 'ps-photo'], ['Card Designer', 'ps-design'], ['Preview & Download', 'ps-preview']];
  const showTab = (id) => {
    ST.tab = id; const grid = root.querySelector('.ps-grid'); if (grid) grid.setAttribute('data-tab', id);
    for (const b of root.querySelectorAll('.ps-nav button')) { if (b.dataset.target === id) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
    for (const [, sid] of TABS) { const sec = root.querySelector('#' + sid); if (sec) sec.classList.toggle('on', sid === id); }
    const navEl = root.querySelector('.ps-nav'); if (navEl && navEl.getBoundingClientRect && navEl.getBoundingClientRect().top < 0 && navEl.scrollIntoView) navEl.scrollIntoView({ block: 'start' });
    if (id === 'ps-preview') schedule();
  };
  const nav = () => h('nav', { class: 'ps-nav', role: 'tablist', 'aria-label': 'Profile sections' }, ...TABS.map(([l, id], i) => h('button', { type: 'button', role: 'tab', 'data-target': id, 'aria-controls': id, 'aria-current': i === 0 ? 'true' : undefined, onclick: () => showTab(id) }, h('span', { class: 'ps-num' }, String(i + 1)), h('span', {}, l))));
  // Back / Next row at the end of each section.
  const pager = (id) => { const i = TABS.findIndex((t) => t[1] === id); const prev = TABS[i - 1]; const next = TABS[i + 1];
    return h('div', { class: 'ps-pager' }, prev ? h('button', { type: 'button', class: 'ps-btn', onclick: () => showTab(prev[1]) }, '← ' + prev[0]) : h('span'), h('span', { class: 'ps-step' }, 'Step ' + (i + 1) + ' of ' + TABS.length),
      next ? h('button', { type: 'button', class: 'ps-btn gold', onclick: () => showTab(next[1]) }, 'Next: ' + next[0] + ' →') : h('span')); };
  const withPager = (sec) => { sec.append(pager(sec.id)); return sec; };

  // --- load ---
  const build = async () => {
    root.replaceChildren(h('div', { class: 'ps-top' }, h('div', {}, h('h2', {}, 'Centre profile'), h('p', { class: 'hint', style: 'margin:0' }, 'Your professional profile and personal branding card.'))), h('p', { class: 'hint', role: 'status' }, 'Loading your profile…'));
    let d; try { d = await api('institutionStudioGet', {}); } catch (er) { root.replaceChildren(h('div', { class: 'ps-card' }, h('h3', {}, 'Could not load your profile'), h('p', { class: 'hint' }, (failText ? failText(er) : (er && er.message)) || 'Check your internet connection and try again.'), h('button', { type: 'button', class: 'ps-btn gold', onclick: build }, 'Try again'))); return; }
    ST.pro = { ...(d.pro || {}) }; ST.centre = { ...(d.centre || {}) }; ST.design = designOf(d.design); if (d.photoCrop) ST.crop = { ...ST.crop, ...d.photoCrop }; ST.photo = (d.photo && d.photo.dataUrl) || ''; ST.logo = (d.logo && d.logo.dataUrl) || ''; ST.cutout = (d.cutout && d.cutout.dataUrl) || ''; ST.savedAt = d.updatedAt || 0;
    // Existing accounts start from what they registered with, so the card works on day one and nothing is lost.
    ST.basic = { fullName: profile.fullName || '', tuitionName: profile.tuitionName || '', mobile: profile.mobile || '', teachingMode: profile.teachingMode || 'offline', locality: profile.locality || '' };
    if (!ST.pro.name) ST.pro.name = profile.fullName || ''; if (!ST.pro.mobile) ST.pro.mobile = profile.mobile || ''; if (!ST.centre.name) ST.centre.name = profile.tuitionName || '';
    if (!(Array.isArray(ST.pro.subjects) && ST.pro.subjects.length) && Array.isArray(profile.subjects)) ST.pro.subjects = [...profile.subjects]; if (!(Array.isArray(ST.pro.classes) && ST.pro.classes.length) && Array.isArray(profile.classes)) ST.pro.classes = [...profile.classes];
    await setImgs(); ST.ready = true;
    root.replaceChildren(h('div', { class: 'ps-top' }, h('div', {}, h('h2', {}, 'Centre profile'), h('p', { class: 'hint', style: 'margin:0' }, 'Your professional profile and personal branding card.'))), nav(),
      h('div', { class: 'ps-grid' }, h('div', { class: 'ps-main' }, withPager(sectionPro()), withPager(sectionCentre()), withPager(sectionPhoto()), withPager(sectionDesign()), h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn gold', 'data-save': '1', onclick: saveAll }, 'Save Profile'))), sidePanel()));
    syncColors(); paintThumbs(); schedule(); renderThumbs(); status(); showTab(ST.tab || 'ps-pro');
    // A poster template with a saved photograph but no background-removed copy yet: make one once, in the background.
    if (isPoster(ST.design.theme) && ST.photo && !ST.cutout && ST.design.bgRemove !== false) cutBackground();
  };
  build();
  root.__studio = { state: ST, saveAll, renderFull, download, schedule, takePhoto, takeLogo };
  return root;
}
