// AZIZ Tuition profile studio (Settings > Centre Profile): professional profile, centre details, photograph and logo, card designer, live preview and downloads.
// One server call loads everything and one saves everything. The card is drawn in the browser by profile-card.mjs, so the preview and the downloads are the same picture.
import { THEMES, FONT_PAIRS, SIZES, DEFAULT_DESIGN, designOf, buildCardModel, drawCard, ensureFonts, coverRect, paletteOf, contrastOf } from './profile-card.mjs?v=pc-4';
import { POSTERS, isPoster, drawPoster, ensurePosterFonts, fontsOf, COLLECTIONS, CROP_MODES, FONT_CHOICES, POSTER_FORMATS } from './poster.mjs?v=po-3';
import { drawPremiumPoster, isPremiumPoster, isPremiumCard, ensurePremiumFonts, FRONT_DEF, BACK_DEF } from './premium.mjs?v=pr-2';
import { BIZCARDS, isBizCard, drawBizCard, CARD_FORMATS, ensureCardFonts, pagesToPdf } from './bizcard.mjs?v=bc-3';
import { removeBackground, refineCutout, encodeCutout, BG_MODEL } from './bg-remove.mjs?v=bg-3';
import { qrMatrix } from './qr.mjs';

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
.ps-theme{display:flex;flex-direction:column;align-items:stretch;border:2px solid var(--pl);border-radius:12px;background:var(--pe);padding:.35rem;cursor:pointer;color:#F4F1E8;text-align:center;font-size:.78rem}
.ps-theme[aria-pressed=true]{border-color:var(--pg2);box-shadow:0 0 0 2px rgba(229,199,125,.25)}
.ps-theme canvas{width:100%;height:auto;display:block;border-radius:6px;margin-bottom:.3rem}
.ps-themes.wide{grid-template-columns:repeat(auto-fill,minmax(140px,1fr))}
.ps-theme:hover{border-color:var(--pg)}.ps-tname{white-space:normal;line-height:1.25;min-height:2.5em;display:grid;place-items:center}
.ps-colls{display:flex;flex-wrap:wrap;gap:.35rem;margin:0 0 .6rem}
.ps-colls button{border:1px solid var(--pl);background:var(--pe);color:var(--pm);border-radius:10px;padding:.45rem .75rem;font:inherit;font-size:.86rem;cursor:pointer;display:inline-flex;gap:.45rem;align-items:center}
.ps-colls button[aria-selected=true]{color:#F4F1E8;border-color:var(--pg2);background:rgba(201,162,74,.15)}
.ps-count{font-size:.72rem;background:rgba(255,255,255,.08);border-radius:99px;padding:.05rem .45rem}
.ps-dz{display:grid;grid-template-columns:minmax(0,1fr);gap:1rem}.ps-dz>div{min-width:0}
#ps-design{container-type:inline-size}
@container (min-width:620px){.ps-dz{grid-template-columns:minmax(0,1.5fr) minmax(250px,1fr)}.ps-dz-b{position:sticky;top:.8rem;align-self:start}}
.ps-cutbox{max-height:62vh;overflow:auto;border:1px solid var(--pl);border-radius:10px;margin:.5rem 0;display:grid;place-items:start center;background:#000}.ps-cutbox canvas{touch-action:none;cursor:crosshair;display:block}
.ps-dlg.wide{width:min(640px,100%)}
.ps-zoom{justify-content:flex-end}.ps-zoom .ps-dims{margin-right:auto}
.ps-stage{overflow:auto;max-height:78vh}
.ps-grid[data-tab=ps-design]{grid-template-columns:minmax(0,1fr)}
@media(min-width:1280px){.ps-grid[data-tab=ps-design]{grid-template-columns:minmax(0,1fr) minmax(380px,520px)}}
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
  // Batch 10: "unsaved" means something really differs from what was loaded or last saved, so moving between Settings pages
  // no longer asks to leave when nothing was changed.
  const sig = () => JSON.stringify([ST.pro, ST.centre, ST.design, ST.crop, ST.basic, (ST.newPhoto || '').length, (ST.newLogo || '').length, ST.removePhoto, ST.removeLogo, !!ST.newCutout]);
  const clean = () => { ST.cleanSig = sig(); };
  const mark = () => { ST.dirty = ST.cleanSig === undefined ? true : sig() !== ST.cleanSig; if (setDirty) setDirty(ST.dirty); status(); };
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
  // Which collection a template belongs to, and which output sizes suit it.
  const CLASSIC_SIZES = ['square', 'portrait34', 'portrait', 'story', 'landscape', 'a4', 'a4l'];
  const collOf = (t) => (isBizCard(t) ? 'card' : isPoster(t) ? POSTERS[t].collection : 'profile');
  const formatsFor = (t) => (isBizCard(t) ? Object.keys(CARD_FORMATS) : isPoster(t) ? POSTER_FORMATS : CLASSIC_SIZES);
  const fmtInfo = (k) => (CARD_FORMATS[k] ? { label: CARD_FORMATS[k].label, note: '300 DPI print' } : SIZES[k] || SIZES.portrait);
  const fixSize = () => { const f = formatsFor(ST.design.theme); if (!f.includes(ST.design.size)) ST.design.size = isBizCard(ST.design.theme) ? 'card_in' : isPoster(ST.design.theme) ? 'portrait34' : 'portrait'; };
  const templatesOf = (coll) => { const out = {}; for (const [k, t] of Object.entries(POSTERS)) if (t.collection === coll) out[k] = t; if (coll === 'card') Object.assign(out, BIZCARDS); if (coll === 'profile') Object.assign(out, THEMES); return out; };
  const qrOf = (model) => { if (!model.qrText) return null; try { return qrMatrix(model.qrText); } catch { return null; } };
  // Poster and business-card pictures: the background-removed photograph when it exists and is switched on.
  const posterImages = (design, model) => {
    const d = design || ST.design; const useCut = d.bgRemove !== false && imgs.cutout;
    return { photo: imgs.photo, cutout: useCut ? imgs.cutout : null, logo: imgs.logo, qr: model ? qrOf(model) : null, mode: d.cropMode, zoom: d.posterZoom, dx: d.posterX, dy: d.posterY, crop: ST.crop,
      adjust: { bright: Number(d.photoBright) || 0, contrast: Number(d.photoContrast) || 0, sat: Number(d.photoSat) || 0 }, shadow: d.photoShadow == null ? 60 : Number(d.photoShadow), feather: Number(d.photoFeather) || 0 };
  };
  // One drawing call for every kind of design: classic cards, posters and business cards. Returns { hidden, warnings, w, h }.
  const paintDesign = (c, model, design, sizeKey, scale, side) => {
    if (isBizCard(design.theme)) { const fk = CARD_FORMATS[sizeKey] ? sizeKey : 'card_in'; const r = drawBizCard(c, model, design, posterImages(design, model), { format: fk, side: side || ST.cardSide || 'front', scale }); return { hidden: [], warnings: r.warnings, w: r.w, h: r.h, mmW: r.mmW, mmH: r.mmH, trim: r.trim, slug: r.slug }; }
    const sz = SIZES[sizeKey] || SIZES.portrait;
    if (isPremiumPoster(design.theme)) { const r = drawPremiumPoster(c, model, design, posterImages(design, model), { w: sz.w, h: sz.h, scale }); return { ...r, w: sz.w, h: sz.h }; }
    if (isPoster(design.theme)) { const r = drawPoster(c, model, design, posterImages(design, model), { w: sz.w, h: sz.h, scale }); return { ...r, w: sz.w, h: sz.h }; }
    const r = drawCard(c, model, design, { photo: imgs.photo, logo: imgs.logo, crop: ST.crop }, { size: sizeKey, scale }); return { ...r, warnings: [], w: sz.w, h: sz.h };
  };
  const loadFontsFor = (t, wait) => { const job = isPremiumPoster(t) || isPremiumCard(t) ? Promise.all([ensurePremiumFonts(), ensurePosterFonts(['Noto Sans Bengali', 'Noto Sans Devanagari'])]) : isBizCard(t) ? ensureCardFonts(t) : isPoster(t) ? ensurePosterFonts(fontsOf(t, ST.design)) : null; return wait ? job : undefined; };

  // --- drawing ---
  let raf = 0; let thumbTimer = 0;
  const schedule = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; renderPreview(); }); clearTimeout(thumbTimer); thumbTimer = setTimeout(renderThumbs, 350); };
  const modelNow = () => buildCardModel(effectiveProfile(), studioNow());
  async function renderPreview() {
    const c = $('.ps-stage canvas'); if (!c) return; const model = modelNow(); ensureFonts(ST.design, JSON.stringify([model.name, model.centre, model.subjects, model.quals])); loadFontsFor(ST.design.theme);
    fixSize(); const sk = ST.design.size; const box = $('.ps-stage'); const dpr = Math.min(2, window.devicePixelRatio || 1);
    const probe = isBizCard(ST.design.theme) ? paintDesign(document.createElement('canvas'), model, ST.design, sk, 0.05) : fmtInfo(sk);
    const wide = probe.w / probe.h; const zoom = ST.zoom || 1; const maxW = (box ? box.clientWidth - 20 : 420) || 420; const maxH = (typeof window !== 'undefined' ? window.innerHeight * 0.7 : 700);
    const cssW = Math.max(160, Math.min(maxW, maxH * wide) * zoom); const r = paintDesign(c, model, ST.design, sk, (cssW * dpr) / probe.w);
    c.style.width = Math.round(cssW) + 'px'; c.style.height = Math.round(cssW / wide) + 'px'; c.style.maxWidth = zoom > 1 ? 'none' : ''; c.style.maxHeight = zoom > 1 ? 'none' : '';
    ST.hidden = r.hidden; ST.warnings = r.warnings || []; ST.qrTooLong = model.qrTooLong; const n = $('.ps-fitnote'); if (n) note(n, r.hidden, model, r.warnings);
    for (const e of root.querySelectorAll('.ps-dims')) e.textContent = isBizCard(ST.design.theme) ? r.w + ' × ' + r.h + ' px · ' + (Math.round(r.mmW * 10) / 10) + ' × ' + (Math.round(r.mmH * 10) / 10) + ' mm' + (ST.design.bleed ? ' (includes 3 mm bleed' + (ST.design.marks ? ' and crop-mark margin' : '') + ')' : ' (trim size)') + ' · 300 DPI' : r.w + ' × ' + r.h + ' px';
  }
  const HIDE_LABEL = { quals: 'qualifications', exp: 'experience', subjects: 'subjects', classes: 'classes', boards: 'boards', medium: 'medium', award: 'achievements', services: 'teaching services', timings: 'batch timings', bio: 'biography' };
  const note = (n, hidden, model, warnings) => {
    n.textContent = ''; const bits = [];
    if (isPoster(ST.design.theme) || isBizCard(ST.design.theme)) { for (const w of warnings || []) bits.push(w); hidden = []; }
    if (hidden.length) bits.push('To keep the text easy to read, this size leaves out: ' + hidden.map((k) => HIDE_LABEL[k] || String(k).toLowerCase()).join(', ') + '. Choose a taller size or hide fields you do not need.');
    if (model.qrTooLong) bits.push('The QR code was skipped because that web address is too long. Use a shorter address.');
    if (!model.name) bits.push('Add the teacher\'s name to complete the card.');
    const p = paletteOf(ST.design); if (!isPoster(ST.design.theme) && !isBizCard(ST.design.theme) && contrastOf(p.text, p.bg) < 4.5) bits.push('Text and background colours are too close. Pick colours with stronger contrast.');
    if ((isPoster(ST.design.theme) || isPremiumPoster(ST.design.theme)) && ST.bgState === 'fail') bits.push('Background removal did not work, so the original photograph is used. Open Card Designer and press Retry.');
    if (!isPoster(ST.design.theme) && !isBizCard(ST.design.theme) && typeof document !== 'undefined' && document.fonts && document.fonts.check && !document.fonts.check('600 20px "' + (FONT_PAIRS.find((f) => f.id === ST.design.font) || FONT_PAIRS[0]).head + '"')) bits.push('The premium fonts are still loading or could not load. Check your internet connection; downloads wait for them.');
    n.className = 'ps-note ps-fitnote' + (bits.length ? ' ps-warn' : ''); n.textContent = bits.join(' ');
  };
  async function renderThumbs() {
    const model = modelNow(); ensureFonts(ST.design, JSON.stringify([model.name, model.centre]));
    for (const c of root.querySelectorAll('.ps-theme canvas')) {
      const t = c.dataset.theme; const base = { ...ST.design, theme: t, bg: '', accent: '', text: '', headFont: '', bodyFont: '', bleed: false, marks: false };
      if (isBizCard(t)) { loadFontsFor(t); paintDesign(c, model, base, 'card_in', 300 / 1063, 'front'); continue; }
      if (isPoster(t)) loadFontsFor(t); const sk = isPoster(t) ? 'portrait34' : 'portrait'; paintDesign(c, model, { ...base, size: sk }, sk, 300 / SIZES[sk].w);
    }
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
      (() => { const el = h('select', { name: 'teachingMode' }, ST.basic.teachingMode ? null : h('option', { value: '', selected: true }, 'Not set yet'), ['offline', 'online', 'hybrid'].map((o) => h('option', { value: o, selected: ST.basic.teachingMode === o ? true : undefined }, o.charAt(0).toUpperCase() + o.slice(1)))); el.addEventListener('change', () => { ST.basic.teachingMode = el.value; mark(); schedule(); }); return h('label', {}, 'Main teaching mode (used across AZIZ)', el, errSpan('teachingMode')); })()));
  const sectionCentre = () => h('section', { class: 'ps-card', id: 'ps-centre' }, h('h3', {}, 'Tuition Centre Information'), h('p', { class: 'hint' }, 'Used on your card and receipts. Your registered account email is never shown on the card.'),
    h('div', { class: 'ps-fields' }, text('centre', 'name', 'Tuition centre name', { max: 100 }), text('centre', 'tagline', 'Professional tagline', { max: 100 }), text('centre', 'estYear', 'Establishment year', { type: 'number', min: 1900, maxv: new Date().getFullYear(), mode: 'numeric', max: 4 }),
      (() => { const el = h('input', { name: 'locality', type: 'text', value: ST.basic.locality || '', maxlength: 120 }); el.addEventListener('input', () => { ST.basic.locality = el.value; mark(); schedule(); }); return h('label', {}, 'Locality or area', el, errSpan('locality')); })(),
      text('centre', 'address', 'Complete address', { max: 160, wide: true }), text('centre', 'landmark', 'Landmark', { max: 80 }), text('centre', 'city', 'City or locality', { max: 60 }), text('centre', 'district', 'District', { max: 60 }), text('centre', 'state', 'State', { max: 60 }),
      text('centre', 'pin', 'PIN code', { max: 6, mode: 'numeric' }), text('centre', 'phone', 'Contact number', { type: 'tel', max: 20, mode: 'tel' }), text('centre', 'whatsapp', 'WhatsApp number', { type: 'tel', max: 20, mode: 'tel' }),
      text('centre', 'mapsUrl', 'Google Maps location URL', { type: 'url', max: 300, wide: true }), text('centre', 'website', 'Website URL', { type: 'url', max: 300 }), text('centre', 'facebook', 'Facebook page', { type: 'url', max: 300 }),
      text('centre', 'instagram', 'Instagram profile', { max: 300, ph: 'https://instagram.com/… or @handle' }), text('centre', 'youtube', 'YouTube channel', { type: 'url', max: 300 }), dropdown('centre', 'admission', 'Admission status (centre)', ADMISSION_OPTIONS, 'Not shown'),
      pick('centre', 'classes', 'Available classes', CLASS_OPTIONS), pick('centre', 'subjects', 'Available subjects', SUBJECT_OPTIONS), text('centre', 'timings', 'Batch timings', { max: 160, wide: true, ph: 'For example Morning 7–9 AM, Evening 4–8 PM' }), text('centre', 'newBatch', 'New batch details (used only by the New Batch poster)', { max: 120, wide: true, ph: 'For example Class 9 Science · starts 5 January' })));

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
      ST.crop = { ...st }; clampC(); overlay.remove(); mark(); if (fromFile) { ST.newCutout = ''; ST.bgState = ''; ST.bgTried = ''; ST.lastBg = null; } await_().then(() => { if (fromFile && ST.design.bgRemove !== false) cutBackground(); }); say('Photograph ready. Press Save Profile to keep it.', 'ok'); progress(100, false);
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
  const range = (label, key, lo, hi, step, fmt, def = 1) => { const v0 = ST.design[key] == null ? def : ST.design[key]; const out = h('output', {}, fmt(v0)); const el = h('input', { type: 'range', min: lo, max: hi, step, value: v0, 'aria-label': label }); el.addEventListener('input', () => { dset(key, Number(el.value)); out.textContent = fmt(Number(el.value)); }); return h('div', { class: 'ps-range' }, h('span', {}, label), el, out); };
  const seg = (items, get, set) => { const wrap = h('div', { class: 'ps-seg' }); const draw = () => wrap.replaceChildren(...items.map(([v, l]) => h('button', { type: 'button', 'aria-pressed': get() === v ? 'true' : 'false', onclick: () => { set(v); draw(); } }, l))); draw(); return wrap; };
  const choose = (label, key, options) => { const el = h('select', {}, options.map(([v, l]) => h('option', { value: v, selected: (ST.design[key] || '') === v ? true : undefined }, l))); el.addEventListener('change', () => { dset(key, el.value); loadFontsFor(ST.design.theme); }); return h('label', {}, label, el); };
  const pct = (v) => Math.round(v * 100) + '%';
  const pickTheme = (k) => {
    const was = isPoster(ST.design.theme) || isBizCard(ST.design.theme); const kindChanged = (isBizCard(k) !== isBizCard(ST.design.theme)) || (was !== (isPoster(k) || isBizCard(k)));
    ST.design.theme = k; ST.design.bg = ''; ST.design.accent = ''; ST.design.text = ''; ST.coll = collOf(k); fixSize(); mark();
    if (kindChanged) rebuildDesign(); else { for (const b of root.querySelectorAll('.ps-theme')) b.setAttribute('aria-pressed', b.dataset.theme === k ? 'true' : 'false'); syncColors(); }
    syncSizes(); if ((isPoster(k) || isPremiumPoster(k) || isBizCard(k)) && photoSrc() && !cutoutSrc() && ST.design.bgRemove !== false) cutBackground(); schedule();
  };
  // Gallery: collection tabs with counts, then correct-ratio thumbnails with the name underneath.
  const themeGallery = () => {
    const coll = ST.coll || collOf(ST.design.theme); const list = templatesOf(coll);
    const tabs = h('div', { class: 'ps-colls', role: 'tablist', 'aria-label': 'Template collections' }, ...COLLECTIONS.map((c) => h('button', { type: 'button', role: 'tab', 'aria-selected': c.id === coll ? 'true' : 'false', onclick: () => { ST.coll = c.id; rebuildDesign(); } }, c.name, h('span', { class: 'ps-count' }, String(Object.keys(templatesOf(c.id)).length)))));
    const grid = h('div', { class: 'ps-themes' + (coll === 'card' ? ' wide' : '') }, ...Object.entries(list).map(([k, t]) => { const ratio = isBizCard(k) ? [300, 167] : t.poster ? [300, 400] : [300, 375];
      return h('button', { type: 'button', class: 'ps-theme', 'data-theme': k, 'aria-pressed': ST.design.theme === k ? 'true' : 'false', 'aria-label': t.name + ', ' + t.style, title: t.style, onclick: () => pickTheme(k) }, h('canvas', { 'data-theme': k, width: ratio[0], height: ratio[1] }), h('div', { class: 'ps-tname' }, (t.n ? t.n + ' · ' : '') + t.name)); }));
    return h('div', {}, tabs, coll === 'profile' ? h('p', { class: 'hint' }, Object.keys(templatesOf('profile')).length + ' profile cards: three modern designs and the classic medallion portraits.') : coll === 'admission' ? h('p', { class: 'hint' }, 'These posters only show an admission headline you have set yourself. Nothing is made up.') : coll === 'card' ? h('p', { class: 'hint' }, 'Print-ready business cards at 300 DPI, with front and back.') : h('p', { class: 'hint' }, 'Large teacher photograph, bold headline and your contact strip.'), grid);
  };
  const syncSizes = () => { for (const b of root.querySelectorAll('[data-size]')) b.setAttribute('aria-pressed', b.dataset.size === ST.design.size ? 'true' : 'false'); };
  // --- background removal (runs on this device; the original photograph is always kept) ---
  let bgRun = null;
  const bgSync = (p) => {
    for (const n of root.querySelectorAll('.ps-bgmsg')) { n.textContent = ST.bgMsg || (cutoutSrc() ? 'Background removed.' : ''); n.className = 'ps-msg ps-bgmsg' + (ST.bgState === 'fail' ? ' err' : ST.bgState === 'ok' ? ' ok' : ''); }
    for (const b of root.querySelectorAll('.ps-bgbar')) b.firstChild.style.width = ST.bgState === 'busy' ? Math.max(5, p || 5) + '%' : ST.bgState === 'ok' ? '100%' : '0%';
    for (const b of root.querySelectorAll('[data-bg-run]')) { b.disabled = ST.bgState === 'busy' || !photoSrc(); b.textContent = ST.bgState === 'busy' ? 'Removing…' : ST.bgState === 'fail' ? 'Retry' : cutoutSrc() ? 'Remove again' : 'Remove background'; }
    for (const b of root.querySelectorAll('[data-bg-edit]')) b.disabled = ST.bgState === 'busy' || !cutoutSrc();
  };
  function cutBackground(force, auto) {
    const src = photoSrc(); if (!src || !imgs.photo) { ST.bgMsg = 'Upload a photograph first.'; bgSync(); return Promise.resolve(); }
    if (bgRun) return bgRun; if (!force && ST.bgTried === src) return Promise.resolve();
    ST.bgTried = src; ST.bgState = 'busy'; ST.bgMsg = 'Removing the background…'; bgSync(5);
    bgRun = (async () => {
      try {
        const r = await removeBackground(imgs.photo, { onStage: (m, p) => { ST.bgMsg = m; bgSync(p); } });
        if (photoSrc() !== src) return; // the photograph changed while this was running
        ST.lastBg = { orig: r.rgbaOriginal, W: r.srcW, H: r.srcH, low: r.low, src };
        ST.newCutout = r.dataUrl; ST.bgState = 'ok';
        // Batch 10: the copy made by itself when the page opens is saved straight away (when nothing else was changed), so it is not
        // made again on every visit and does not count as an unsaved change.
        if (auto && !ST.dirty) { ST.bgMsg = 'Background removed and saved.'; await setImgs(); schedule(); renderThumbs(); await saveAll(); }
        else { ST.bgMsg = 'Background removed. Check the edges with Edit cut-out, then press Save Profile.'; mark(); await setImgs(); schedule(); renderThumbs(); }
      } catch (e) {
        ST.bgState = 'fail'; const m = e && e.message && !(e instanceof TypeError) ? e.message : '';
        ST.bgMsg = (m || 'The background remover could not load. Check your internet connection.') + ' Your original photograph is used for now. Press Retry to try again.'; schedule();
      } finally { bgRun = null; bgSync(); }
    })();
    return bgRun;
  }
  // Cut-out editor: before / after, erase and restore brushes, edge softness and refinement, zoom.
  async function openCutEditor() {
    const cu = cutoutSrc(); const ph = photoSrc(); if (!cu || !ph) return; let cut; let photo; try { [cut, photo] = await Promise.all([loadImage(cu), loadImage(ph)]); } catch (e) { say(e.message, 'err'); return; }
    const W = cut.naturalWidth; const H = cut.naturalHeight; const aligned = Math.abs(W / H - photo.naturalWidth / photo.naturalHeight) < 0.01;
    const work = document.createElement('canvas'); work.width = W; work.height = H; const wg = work.getContext('2d', { willReadFrequently: true }); wg.drawImage(cut, 0, 0);
    const pho = document.createElement('canvas'); pho.width = W; pho.height = H; pho.getContext('2d').drawImage(photo, 0, 0, W, H);
    const first = wg.getImageData(0, 0, W, H); const undo = [];
    const st = { tool: 'erase', size: 40, view: 'after', zoom: 1, bg: 'dark', strength: 0.5, softness: 0.3 };
    const cv = h('canvas', { tabindex: '0', 'aria-label': 'Cut-out. Drag to paint with the chosen brush.' }); const box = h('div', { class: 'ps-cutbox' }, cv);
    const fitW = () => Math.min(520, (window.innerWidth || 600) - 80); const draw = () => { const k = (fitW() / W) * st.zoom; cv.width = Math.round(W * k); cv.height = Math.round(H * k); cv.style.width = cv.width + 'px'; const g = cv.getContext('2d');
      if (st.bg === 'check') { for (let y = 0; y < cv.height; y += 12) for (let x = 0; x < cv.width; x += 12) { g.fillStyle = ((x + y) / 12) % 2 ? '#cfd4dc' : '#ffffff'; g.fillRect(x, y, 12, 12); } } else { g.fillStyle = st.bg === 'light' ? '#F6F1E6' : '#14120F'; g.fillRect(0, 0, cv.width, cv.height); }
      g.drawImage(st.view === 'before' ? pho : work, 0, 0, cv.width, cv.height); };
    const brush = (x, y) => { const r = st.size; const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; const tg = tmp.getContext('2d'); const rg = tg.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, 'rgba(0,0,0,1)'); rg.addColorStop(0.6, 'rgba(0,0,0,1)'); rg.addColorStop(1, 'rgba(0,0,0,0)'); tg.fillStyle = rg; tg.beginPath(); tg.arc(x, y, r, 0, Math.PI * 2); tg.fill();
      if (st.tool === 'erase') { wg.globalCompositeOperation = 'destination-out'; wg.drawImage(tmp, 0, 0); wg.globalCompositeOperation = 'source-over'; }
      else if (aligned) { tg.globalCompositeOperation = 'source-in'; tg.drawImage(pho, 0, 0); wg.drawImage(tmp, 0, 0); } };
    let down = false; const at = (e) => { const b = cv.getBoundingClientRect(); return [((e.clientX - b.left) / b.width) * W, ((e.clientY - b.top) / b.height) * H]; };
    cv.addEventListener('pointerdown', (e) => { if (st.view === 'before') return; down = true; cv.setPointerCapture(e.pointerId); undo.push(wg.getImageData(0, 0, W, H)); if (undo.length > 15) undo.shift(); brush(...at(e)); draw(); });
    cv.addEventListener('pointermove', (e) => { if (!down) return; brush(...at(e)); draw(); }); const up = () => { down = false; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    const msg = h('p', { class: 'ps-msg', role: 'status' }, aligned ? '' : 'This cut-out was made with the older remover, so the restore brush is off. Press Remove again to use it.');
    const canRefine = ST.lastBg && ST.lastBg.src === ph;
    const reRefine = () => { if (!canRefine) return; const L = ST.lastBg; const r = refineCutout(new Uint8ClampedArray(L.orig), L.W, L.H, L.low.alpha, L.low.w, L.low.h, { strength: st.strength, softness: st.softness }); const c2 = document.createElement('canvas'); c2.width = L.W; c2.height = L.H; c2.getContext('2d').putImageData(new ImageData(r.rgba, L.W, L.H), 0, 0); undo.push(wg.getImageData(0, 0, W, H)); wg.clearRect(0, 0, W, H); wg.drawImage(c2, 0, 0, W, H); draw(); msg.textContent = 'Edges refined (' + Math.round(r.coverage * 100) + '% of the picture is you, ' + r.specksRemoved + ' stray spots removed).'; };
    const slider = (label, key, lo, hi, stp, onEnd) => { const out = h('output', {}, String(st[key])); const el = h('input', { type: 'range', min: lo, max: hi, step: stp, value: st[key], 'aria-label': label, disabled: onEnd && !canRefine ? true : undefined }); el.addEventListener('input', () => { st[key] = Number(el.value); out.textContent = key === 'size' ? el.value + ' px' : pct(st[key]); if (!onEnd) draw(); }); if (onEnd) el.addEventListener('change', onEnd); out.textContent = key === 'size' ? st[key] + ' px' : pct(st[key]); return h('div', { class: 'ps-range' }, h('span', {}, label), el, out); };
    const ov = h('div', { class: 'ps-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Edit cut-out' });
    const apply = h('button', { type: 'button', class: 'ps-btn gold', onclick: () => { try { const d = wg.getImageData(0, 0, W, H); const enc = encodeCutout(d.data, W, H, 650 * 1024); ST.newCutout = enc.dataUrl; ST.bgState = 'ok'; ST.bgMsg = 'Cut-out updated. Press Save Profile to keep it.'; mark(); ov.remove(); setImgs().then(() => { schedule(); renderThumbs(); bgSync(); }); } catch (e) { msg.textContent = e.message; msg.className = 'ps-msg err'; } } }, 'Use this cut-out');
    ov.append(h('div', { class: 'ps-dlg wide' }, h('h3', {}, 'Edit cut-out'), h('p', { class: 'hint' }, 'Paint with Erase to remove leftover background, or Restore to bring back hair, shoulders or glasses. Your original photograph is never changed.'),
      seg([['after', 'After'], ['before', 'Before']], () => st.view, (v) => { st.view = v; draw(); }),
      seg([['erase', 'Erase brush'], ['restore', 'Restore brush']], () => st.tool, (v) => { st.tool = v === 'restore' && !aligned ? 'erase' : v; }),
      slider('Brush size', 'size', 6, 160, 1), slider('Edge softness', 'softness', 0, 1, 0.05, reRefine), slider('Refinement strength', 'strength', 0, 1, 0.05, reRefine),
      ...(canRefine ? [] : [h('p', { class: 'ps-note' }, 'Edge softness and refinement work right after Remove background on this device.')]),
      seg([['dark', 'Dark check'], ['light', 'Light check'], ['check', 'Transparency']], () => st.bg, (v) => { st.bg = v; draw(); }),
      h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { st.zoom = Math.max(1, st.zoom - 0.5); draw(); } }, 'Zoom out'), h('button', { type: 'button', class: 'ps-btn', onclick: () => { st.zoom = Math.min(4, st.zoom + 0.5); draw(); } }, 'Zoom in'), h('button', { type: 'button', class: 'ps-btn', onclick: () => { const u = undo.pop(); if (u) { wg.putImageData(u, 0, 0); draw(); } } }, 'Undo'), h('button', { type: 'button', class: 'ps-btn', onclick: () => { undo.push(wg.getImageData(0, 0, W, H)); wg.putImageData(first, 0, 0); draw(); } }, 'Reset')),
      box, msg, h('div', { class: 'ps-row' }, apply, h('button', { type: 'button', class: 'ps-btn', onclick: () => ov.remove() }, 'Cancel'))));
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') ov.remove(); }); document.body.append(ov); draw(); cv.focus();
  }
  const sgn = (v) => (v > 0 ? '+' : '') + v;
  const photoPanel = () => h('div', { class: 'ps-posterctl' },
    h('h4', { class: 'ps-h4' }, 'Teacher photograph'), h('p', { class: 'hint' }, 'The background is removed on this device with the ' + BG_MODEL.name + ' model (' + BG_MODEL.licence + '). Your original photograph is always kept.'),
    h('div', { class: 'ps-toggles' }, h('label', {}, h('input', { type: 'checkbox', checked: ST.design.bgRemove !== false ? true : undefined, onchange: (e) => { dset('bgRemove', e.target.checked); if (e.target.checked && !cutoutSrc()) cutBackground(); } }), 'Use the background-removed photograph'),
      ...(isBizCard(ST.design.theme) ? [h('label', {}, h('input', { type: 'checkbox', checked: ST.design.cardPhoto !== false ? true : undefined, onchange: (e) => dset('cardPhoto', e.target.checked) }), 'Show my photograph on the card')] : [])),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn gold', 'data-bg-run': '1', onclick: () => { if (ST.design.bgRemove === false) dset('bgRemove', true); cutBackground(true).then(bgSync); } }, 'Remove background'),
      h('button', { type: 'button', class: 'ps-btn', 'data-bg-edit': '1', onclick: openCutEditor }, 'Edit cut-out'),
      h('button', { type: 'button', class: 'ps-btn', 'data-needs-photo': '1', onclick: () => { dset('bgRemove', false); rebuildDesign(); } }, 'Restore original'),
      h('button', { type: 'button', class: 'ps-btn', onclick: () => photoPick.click() }, photoSrc() ? 'Replace photo' : 'Upload photo')),
    h('div', { class: 'ps-bar ps-bgbar' }, h('i')), h('p', { class: 'ps-msg ps-bgmsg', role: 'status' }),
    h('h4', { class: 'ps-h4' }, 'Photo look'), range('Brightness', 'photoBright', -30, 30, 1, sgn, 0), range('Contrast', 'photoContrast', -30, 30, 1, sgn, 0), range('Colour', 'photoSat', -40, 30, 1, sgn, 0),
    range('Shadow behind the photo', 'photoShadow', 0, 100, 5, (v) => v + '%', 60), range('Soften cut-out edge', 'photoFeather', 0, 10, 1, String, 0),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { Object.assign(ST.design, { photoBright: 0, photoContrast: 0, photoSat: 0, photoShadow: 60, photoFeather: 0 }); mark(); rebuildDesign(); schedule(); } }, 'Reset photo look')),
    ...(isBizCard(ST.design.theme) ? [] : [choose('Crop', 'cropMode', CROP_MODES), range('Portrait size', 'portraitScale', 0.85, 1.15, 0.01, pct), range('Photo zoom', 'posterZoom', 0.6, 2.5, 0.05, pct), range('Move left / right', 'posterX', -50, 50, 1, String), range('Move up / down', 'posterY', -50, 50, 1, String),
      h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { Object.assign(ST.design, { posterZoom: 1, posterX: 0, posterY: 0, portraitScale: 1, cropMode: 'auto' }); mark(); rebuildDesign(); schedule(); } }, 'Reset photo position'))]));
  const FONT_OPTS = [['', 'Template font'], ...FONT_CHOICES.map((f) => [f, f])];
  const customPanel = () => h('div', {},
    h('h4', { class: 'ps-h4' }, 'Colours and fonts'),
    h('div', { class: 'ps-colors' }, colorIn('Accent', 'accent'), colorIn('Text', 'text'), h('label', {}, ' ', h('button', { type: 'button', class: 'ps-btn', style: 'display:block;width:100%;margin-top:.25rem', onclick: () => { ST.design.accent = ''; ST.design.text = ''; mark(); syncColors(); schedule(); } }, 'Template colours'))),
    h('div', { class: 'ps-fields' }, choose('Heading font', 'headFont', FONT_OPTS), choose('Body font', 'bodyFont', FONT_OPTS)),
    h('h4', { class: 'ps-h4' }, 'Text sizes'), range('Name', 'nameScale', 0.8, 1.2, 0.02, pct), range('Centre name', 'centreScale', 0.8, 1.2, 0.02, pct), range('Details', 'infoScale', 0.85, 1.2, 0.02, pct), range('Phone number', 'phoneScale', 0.8, 1.2, 0.02, pct), range('Spacing', 'spacing', 0.8, 1.25, 0.05, pct),
    h('h4', { class: 'ps-h4' }, 'Layout'), isPremiumPoster(ST.design.theme) ? seg([['auto', 'Template layout'], ['left', 'Photo on the left'], ['right', 'Photo on the right']], () => ST.design.photoSide || 'auto', (v) => dset('photoSide', v)) : seg([['left', 'Photo on the left'], ['right', 'Photo on the right']], () => ST.design.align, (v) => dset('align', v)),
    h('div', { class: 'ps-fields' }, choose('Logo position', 'logoPos', [['auto', 'Automatic'], ['left', 'Top left'], ['right', 'Top right'], ['none', 'Hide logo']]), choose('Contact strip', 'footer', [['', 'Template style'], ['slant', 'Slanted strip'], ['pill', 'Rounded strip'], ['bar', 'Bar'], ['full', 'Full-width band']])));
  const POSTER_SHOW = [['name', 'Name'], ['centre', 'Centre name'], ['designation', 'Designation'], ['qual', 'Qualifications'], ['exp', 'Experience'], ['subjects', 'Subjects'], ['classes', 'Classes'], ['board', 'Board'], ['medium', 'Medium'], ['services', 'Teaching mode and services'], ['timings', 'Timings'], ['contact', 'Phone'], ['whatsapp', 'WhatsApp'], ['address', 'Address'], ['admission', 'Admission status'], ['logo', 'Logo'], ['qr', 'QR code']];
  const CARD_SHOW = [['name', 'Name'], ['centre', 'Centre name'], ['designation', 'Designation'], ['qual', 'Qualification'], ['subjects', 'Subjects'], ['classes', 'Classes'], ['services', 'Services'], ['contact', 'Phone'], ['whatsapp', 'WhatsApp'], ['email', 'Public email'], ['website', 'Website'], ['address', 'Address'], ['logo', 'Logo'], ['qr', 'QR code']];
  const showList = (list) => h('div', { class: 'ps-toggles' }, list.map(([k, l]) => h('label', {}, h('input', { type: 'checkbox', checked: ST.design.show[k] !== false && ST.design.show[k] ? true : undefined, onchange: (e) => { ST.design.show = { ...ST.design.show, [k]: e.target.checked }; mark(); schedule(); } }), l)));
  const qrPick = () => h('label', {}, 'The QR code links to', (() => { const el = h('select', {}, [['website', 'My website'], ['whatsapp', 'My WhatsApp number'], ['maps', 'My Google Maps location']].map(([v, l]) => h('option', { value: v, selected: ST.design.qrTarget === v ? true : undefined }, l))); el.addEventListener('change', () => dset('qrTarget', el.value)); return el; })());
  const FRONT_LABELS = [['centre', 'Centre name'], ['designation', 'Designation'], ['qual', 'Qualifications'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp (if different)'], ['email', 'Email'], ['website', 'Website'], ['loc', 'Location'], ['spec', 'Main subjects']];
  const BACK_LABELS = [['subjects', 'Subjects'], ['classes', 'Classes'], ['boards', 'Boards'], ['medium', 'Medium'], ['teaching', 'Teaching mode'], ['exp', 'Experience'], ['timings', 'Timings'], ['phone', 'Phone'], ['whatsapp', 'WhatsApp'], ['email', 'Email'], ['website', 'Website'], ['address', 'Address'], ['qr', 'QR code']];
  const sideList = (dkey, defs, labels) => h('div', { class: 'ps-toggles' }, labels.map(([k, l]) => h('label', {}, h('input', { type: 'checkbox', checked: ({ ...defs, ...(ST.design[dkey] || {}) })[k] ? true : undefined, onchange: (e) => { ST.design[dkey] = { ...(ST.design[dkey] || {}), [k]: e.target.checked }; mark(); schedule(); } }), l)));
  const cardPanel = () => h('div', {}, h('h4', { class: 'ps-h4' }, 'Card side and print'),
    seg([['front', 'Front'], ['back', 'Back']], () => ST.cardSide || 'front', (v) => { ST.cardSide = v; schedule(); }),
    h('div', { class: 'ps-toggles' }, h('label', {}, h('input', { type: 'checkbox', checked: ST.design.bleed ? true : undefined, onchange: (e) => dset('bleed', e.target.checked) }), 'Add 3 mm bleed (for printers)'), h('label', {}, h('input', { type: 'checkbox', checked: ST.design.marks ? true : undefined, onchange: (e) => dset('marks', e.target.checked) }), 'Show crop marks')),
    h('p', { class: 'ps-note' }, 'Trim size is the finished card. Bleed adds 3 mm of background on every side that the printer cuts away. Keep it off when printing at home.'),
    h('h4', { class: 'ps-h4' }, 'On the front'), sideList('cardFront', FRONT_DEF, FRONT_LABELS), h('h4', { class: 'ps-h4' }, 'On the back'), sideList('cardBack', BACK_DEF, BACK_LABELS),
    h('p', { class: 'ps-note' }, 'Only details you have filled in are shown. If a side runs out of room, the least important lines are left out and listed under the preview.'));
  const colorIn = (label, key) => { const el = h('input', { type: 'color', value: '#000000', 'data-k': key, 'aria-label': label }); el.addEventListener('input', () => { dset(key, el.value.toUpperCase()); }); return h('label', {}, label, el); };
  const syncColors = () => { const t = POSTERS[ST.design.theme]; const p = t ? { bg: t.bg, accent: ST.design.accent || t.pal.accent, text: ST.design.text || t.pal.text } : paletteOf(ST.design); for (const i of root.querySelectorAll('.ps-colors input[type=color]')) { const v = ({ bg: p.bg, accent: p.accent, text: p.text })[i.dataset.k]; if (/^#[0-9a-fA-F]{6}$/.test(v || '')) i.value = v; } };
  const classicPanel = () => h('div', { class: 'ps-classicctl' }, h('h4', { class: 'ps-h4' }, 'Typography'), seg(FONT_PAIRS.map((f) => [f.id, f.name]), () => ST.design.font, (v) => dset('font', v)),
    h('h4', { class: 'ps-h4' }, 'Colours'), h('div', { class: 'ps-colors' }, colorIn('Background', 'bg'), colorIn('Accent', 'accent'), colorIn('Text', 'text'), h('label', {}, ' ', h('button', { type: 'button', class: 'ps-btn', style: 'display:block;width:100%;margin-top:.25rem', onclick: () => { ST.design.bg = ''; ST.design.accent = ''; ST.design.text = ''; mark(); syncColors(); schedule(); } }, 'Use theme colours'))),
    h('h4', { class: 'ps-h4' }, 'Portrait'), range('Portrait size', 'portraitSize', 0.36, 0.5, 0.01, pct), range('Move left / right', 'portraitX', -50, 50, 1, String), range('Move up / down', 'portraitY', -50, 50, 1, String),
    seg([['left', 'Portrait on the left'], ['right', 'Portrait on the right']], () => ST.design.align, (v) => dset('align', v)),
    h('h4', { class: 'ps-h4' }, 'Border and finish'), seg([['none', 'No border'], ['fine', 'Fine border'], ['double', 'Double border']], () => ST.design.border, (v) => dset('border', v)),
    h('div', { class: 'ps-toggles' }, h('label', {}, h('input', { type: 'checkbox', checked: ST.design.shadow ? true : undefined, onchange: (e) => dset('shadow', e.target.checked) }), 'Soft shadow behind the portrait')),
    h('h4', { class: 'ps-h4' }, 'What appears on the card'), showList(SHOW_LABELS));
  const sectionDesign = () => { const t = ST.design.theme; const poster = isPoster(t) || isPremiumPoster(t); const card = isBizCard(t);
    return h('section', { class: 'ps-card', id: 'ps-design' }, h('h3', {}, 'Card Designer'), h('p', { class: 'hint' }, COLLECTIONS.reduce((n, c) => n + Object.keys(templatesOf(c.id)).length, 0) + ' templates in ' + COLLECTIONS.length + ' collections. Every word comes from your saved profile; empty fields are left out.'),
      themeGallery(),
      h('div', { class: 'ps-dz' },
        h('div', { class: 'ps-dz-a' }, ...(poster || card ? [photoPanel(), customPanel()] : [classicPanel()])),
        h('div', { class: 'ps-dz-b' }, ...(card ? [cardPanel()] : []), h('h4', { class: 'ps-h4' }, 'What appears'), poster || card ? showList(card ? CARD_SHOW : POSTER_SHOW) : h('p', { class: 'ps-note' }, 'Choose fields in the panel on the left.'),
          h('h4', { class: 'ps-h4' }, 'QR code'), qrPick(), h('p', { class: 'ps-note' }, 'The QR code appears only when it is switched on and the matching address is filled in.'),
          h('h4', { class: 'ps-h4' }, 'Tagline'), h('label', {}, 'Custom tagline (leave empty to use the centre tagline)', (() => { const el = h('input', { type: 'text', maxlength: 100, value: ST.design.tagline || '' }); el.addEventListener('input', () => dset('tagline', el.value)); return el; })()),
          h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => { if (window.confirm('Reset the design to the template default? Your information is not changed.')) { const keep = ST.design.size; const th = ST.design.theme; ST.design = { ...designOf(null), size: keep, theme: th }; mark(); rebuildDesign(); schedule(); } } }, 'Reset Design')))));
  };
  const rebuildDesign = () => { const old = $('#ps-design'); if (old) { const n = withPager(sectionDesign()); if (old.classList.contains('on')) n.classList.add('on'); old.replaceWith(n); } const sz = $('.ps-sizes'); if (sz) sz.replaceWith(sizeButtons()); const ex = $('.ps-exports'); if (ex) ex.replaceWith(exportButtons()); syncColors(); renderThumbs(); bgSync(); };

  // --- exports ---
  const sizeKey = () => { fixSize(); return ST.design.size; };
  const tName = () => ((POSTERS[ST.design.theme] || BIZCARDS[ST.design.theme] || THEMES[ST.design.theme] || {}).name) || 'profile-card';
  // teacher name, template and size, for example munna-aziz-royal-blue-portrait-3-4 or munna-aziz-royal-navy-india-90-50-mm-front
  const fileBase = (model, size, side) => slug(model.name || model.centreName) + '-' + slug(tName()).slice(0, 30) + '-' + slug(fmtInfo(size).label || size) + (side ? '-' + side : '');
  async function renderFull(size, side) {
    const model = modelNow(); await ensureFonts(ST.design, JSON.stringify([model.name, model.centre, model.subjects, model.quals, model.bio]), true); await setImgs();
    await loadFontsFor(ST.design.theme, true); // exports wait for the fonts, so the file matches the preview
    const c = document.createElement('canvas'); const r = paintDesign(c, model, { ...ST.design, size }, size, 1, side); c.__info = r; return c;
  }
  const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Your browser could not make that file. Try a smaller size.'))), type, q));
  const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const busy = (on, label) => { for (const b of root.querySelectorAll('[data-export]')) b.disabled = on; const m = $('.ps-expmsg'); if (m) { m.textContent = on ? label : ''; m.className = 'ps-msg ps-expmsg'; } };
  const done = (t) => { busy(false); const e = $('.ps-expmsg'); if (e) { e.textContent = t; e.className = 'ps-msg ps-expmsg ok'; } };
  // kind: png | jpg | pdf | front | back | duplex (cards)
  async function download(kind) {
    const size = sizeKey(); const model = modelNow(); if (!model.name) { fail('Add the teacher\'s name before downloading.'); return; }
    const card = isBizCard(ST.design.theme); busy(true, 'Preparing ' + (kind === 'duplex' ? 'double-sided PDF' : kind.toUpperCase()) + '…');
    try {
      if (card && (kind === 'pdf' || kind === 'duplex' || kind === 'front' || kind === 'back')) {
        const sides = kind === 'duplex' ? ['front', 'back'] : kind === 'pdf' ? [ST.cardSide || 'front'] : [kind];
        if (kind === 'front' || kind === 'back') { const c = await renderFull(size, kind); save(await toBlob(c, 'image/png'), fileBase(model, size, kind) + '.png'); done('Downloaded the card ' + kind + ' as PNG (' + c.width + ' × ' + c.height + ' px, 300 DPI).'); return; }
        const pages = []; for (const sd of sides) { const c = await renderFull(size, sd); pages.push({ jpeg: dataUrlBytes(c.toDataURL('image/jpeg', 0.96)), w: c.width, h: c.height, mmW: c.__info.mmW, mmH: c.__info.mmH, trimMm: (c.__info.trim.x / c.__info.w) * c.__info.mmW, bleedMm: ((c.__info.slug || 0) / c.__info.w) * c.__info.mmW }); }
        save(new Blob([pagesToPdf(pages)], { type: 'application/pdf' }), fileBase(model, size, kind === 'duplex' ? 'front-and-back' : sides[0]) + '.pdf');
        done('Downloaded a ' + pages.length + '-page print PDF, ' + (Math.round(pages[0].mmW * 10) / 10) + ' × ' + (Math.round(pages[0].mmH * 10) / 10) + ' mm per page' + (ST.design.bleed ? ' including 3 mm bleed.' : ' (trim size).')); return;
      }
      const side = card ? ST.cardSide || 'front' : undefined; const c = await renderFull(size, side); const base = fileBase(model, size, side);
      if (kind === 'png') save(await toBlob(c, 'image/png'), base + '.png');
      else if (kind === 'jpg') save(await toBlob(c, 'image/jpeg', 0.95), base + '.jpg');
      else { const jpeg = dataUrlBytes(c.toDataURL('image/jpeg', 0.95)); const a4 = size === 'a4'; const a4l = size === 'a4l'; save(new Blob([jpegToPdf(jpeg, c.width, c.height, a4 ? 595.28 : a4l ? 841.89 : c.width * 0.75, a4 ? 841.89 : a4l ? 595.28 : c.height * 0.75)], { type: 'application/pdf' }), base + '.pdf'); }
      done('Downloaded ' + kind.toUpperCase() + ' (' + c.width + ' × ' + c.height + ').');
    } catch (e) { fail(e.message || 'Could not prepare the download.'); }
  }
  const fail = (msg) => { busy(false); const e = $('.ps-expmsg'); if (e) { e.textContent = msg; e.className = 'ps-msg ps-expmsg err'; } };
  async function share() {
    const model = modelNow(); if (!model.name) { fail('Add the teacher\'s name before sharing.'); return; } busy(true, 'Preparing to share…');
    try {
      const size = sizeKey(); const side = isBizCard(ST.design.theme) ? ST.cardSide || 'front' : undefined; const c = await renderFull(size, side); const blob = await toBlob(c, 'image/png'); const file = new File([blob], fileBase(model, size, side) + '.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) { try { await navigator.share({ files: [file], title: model.name + (model.centre ? ' · ' + model.centre : '') }); busy(false); return; } catch (e) { if (e && e.name === 'AbortError') { busy(false); return; } } }
      save(blob, file.name); done('Sharing is not available on this device, so the picture was downloaded instead.');
    } catch (e) { fail(e.message || 'Could not share.'); }
  }
  async function fullscreen() {
    const model = modelNow(); await ensureFonts(ST.design, JSON.stringify([model.name, model.centre]), true); await loadFontsFor(ST.design.theme, true);
    const probe = paintDesign(document.createElement('canvas'), model, ST.design, sizeKey(), 0.05); const k = Math.min((window.innerWidth * 0.96) / probe.w, (window.innerHeight * 0.9) / probe.h);
    const c = document.createElement('canvas'); paintDesign(c, model, ST.design, sizeKey(), k * Math.min(2, window.devicePixelRatio || 1)); c.style.width = Math.round(probe.w * k) + 'px'; c.style.height = Math.round(probe.h * k) + 'px';
    const ov = h('div', { class: 'ps-full', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Full screen preview' }, c, h('button', { type: 'button', class: 'ps-btn gold', onclick: () => ov.remove() }, 'Close')); ov.addEventListener('click', (e) => { if (e.target === ov) ov.remove(); }); ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') ov.remove(); });
    document.body.append(ov); ov.querySelector('button').focus();
  }
  const sizeButtons = () => h('div', { class: 'ps-seg ps-sizes', role: 'group', 'aria-label': 'Output size' }, ...formatsFor(ST.design.theme).map((k) => { const s = fmtInfo(k); return h('button', { type: 'button', 'data-size': k, 'aria-pressed': ST.design.size === k ? 'true' : 'false', onclick: () => { ST.design.size = k; mark(); syncSizes(); schedule(); } }, s.label, h('br'), h('small', {}, s.note)); }));
  const exportButtons = () => { const card = isBizCard(ST.design.theme); const b = (label, kind, gold) => h('button', { type: 'button', class: 'ps-btn' + (gold ? ' gold' : ''), 'data-export': '1', onclick: () => download(kind) }, label);
    return h('div', { class: 'ps-exports' }, card ? h('div', { class: 'ps-row' }, b('Download front (PNG)', 'front', true), b('Download back (PNG)', 'back'), b('Double-sided print PDF', 'duplex'), b('This side as PDF', 'pdf'), b('JPG', 'jpg'))
      : h('div', { class: 'ps-row' }, b('Download PNG', 'png', true), b('Download JPG', 'jpg'), b('Download PDF', 'pdf')), h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', 'data-export': '1', onclick: share }, 'Share Profile Card'))); };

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
      ST.dirty = false; clean(); ST.savedAt = (r && r.updatedAt) || Date.now(); if (setDirty) setDirty(false); progress(hasPic ? 100 : 0, false); if (hasPic) say('Pictures saved.', 'ok'); say2('Saved.', 'ok');
    } catch (er) {
      const errs = (er && er.details && er.details.errors) || {}; const mapped = {}; for (const [k, v] of Object.entries(errs)) mapped[BASIC_MAP[k] || k] = v; applyErrors(mapped); ST.errors._fail = true;
      progress(0, false); say2((failText ? failText(er) : (er && er.message)) || 'Could not save. Your changes are still here. Try again.', 'err');
      const first = root.querySelector('[data-err]:not(:empty)'); const fsec = first && first.closest && first.closest('section.ps-card'); if (fsec && fsec.id) showTab(fsec.id); if (first && first.scrollIntoView) first.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } finally { ST.saving = false; for (const b of root.querySelectorAll('[data-save]')) b.disabled = false; status(); }
  }

  // --- preview panel ---
  const sidePanel = () => h('aside', { class: 'ps-side', id: 'ps-preview' }, h('div', { class: 'ps-prev' }, h('h3', { style: 'margin:0 0 .5rem;font-size:1.1rem' }, 'Preview & Download'),
    h('div', { class: 'ps-stage' }, h('canvas', { role: 'img', 'aria-label': 'Live preview of your design' })),
    h('div', { class: 'ps-row ps-zoom' }, h('span', { class: 'ps-note ps-dims' }), h('button', { type: 'button', class: 'ps-btn', 'aria-label': 'Zoom out', onclick: () => { ST.zoom = Math.max(1, (ST.zoom || 1) - 0.5); schedule(); } }, '−'), h('button', { type: 'button', class: 'ps-btn', 'aria-label': 'Zoom in', onclick: () => { ST.zoom = Math.min(3, (ST.zoom || 1) + 0.5); schedule(); } }, '+'), h('button', { type: 'button', class: 'ps-btn', onclick: fullscreen }, 'Preview Full Screen')),
    sizeButtons(), h('p', { class: 'ps-note ps-fitnote' }),
    h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn', onclick: () => showTab('ps-design') }, 'Change template')),
    exportButtons(), h('p', { class: 'ps-msg ps-expmsg', role: 'status' }),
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
    ST.basic = { fullName: profile.fullName || '', tuitionName: profile.tuitionName || '', mobile: profile.mobile || '', teachingMode: profile.teachingMode || '', locality: profile.locality || '' };
    if (!ST.pro.name) ST.pro.name = profile.fullName || ''; if (!ST.pro.mobile) ST.pro.mobile = profile.mobile || ''; if (!ST.centre.name) ST.centre.name = profile.tuitionName || '';
    if (!(Array.isArray(ST.pro.subjects) && ST.pro.subjects.length) && Array.isArray(profile.subjects)) ST.pro.subjects = [...profile.subjects]; if (!(Array.isArray(ST.pro.classes) && ST.pro.classes.length) && Array.isArray(profile.classes)) ST.pro.classes = [...profile.classes];
    await setImgs(); ST.ready = true; ST.coll = collOf(ST.design.theme); fixSize();
    root.replaceChildren(h('div', { class: 'ps-top' }, h('div', {}, h('h2', {}, 'Centre profile'), h('p', { class: 'hint', style: 'margin:0' }, 'Your professional profile and personal branding card.'))), nav(),
      h('div', { class: 'ps-grid' }, h('div', { class: 'ps-main' }, withPager(sectionPro()), withPager(sectionCentre()), withPager(sectionPhoto()), withPager(sectionDesign()), h('div', { class: 'ps-row' }, h('button', { type: 'button', class: 'ps-btn gold', 'data-save': '1', onclick: saveAll }, 'Save Profile'))), sidePanel()));
    syncColors(); paintThumbs(); schedule(); renderThumbs(); clean(); ST.dirty = false; if (setDirty) setDirty(false); status(); showTab(ST.tab || 'ps-pro');
    // A poster template with a saved photograph but no background-removed copy yet: make one once, in the background.
    if ((isPoster(ST.design.theme) || isPremiumPoster(ST.design.theme) || isBizCard(ST.design.theme)) && ST.photo && !ST.cutout && ST.design.bgRemove !== false) cutBackground(false, true);
  };
  build();
  root.__studio = { state: ST, saveAll, renderFull, download, schedule, takePhoto, takeLogo };
  return root;
}
