// Batch 98: "Download PDF" for anything the app prints. The PDF is made in the browser and saved straight to Downloads with its
// name already set ("Payslip - Arjun Nair - October 2026.pdf"), so nobody types a file name. Print stays as a separate button.
// html2canvas (MIT, served from our own site, loaded only when someone clicks Download) turns the page part into a picture;
// the picture is cut into A4 pages at blank lines, so a row is not split between two pages.
const A4W = 794; const A4H = 1123; // CSS pixels at 96 dpi
let loading = null;
function loadH2C(win = window) {
  if (win.html2canvas) return Promise.resolve(win.html2canvas);
  if (win === window && loading) return loading;
  const p = new Promise((ok, bad) => { const s = win.document.createElement('script'); s.src = '/html2canvas.min.js?v=1.4.1'; s.onload = () => (win.html2canvas ? ok(win.html2canvas) : bad(new Error('PDF maker missing')));
    s.onerror = () => bad(new Error('The PDF maker could not load. Check the internet and try again.')); win.document.head.append(s); });
  if (win === window) loading = p.catch((e) => { loading = null; throw e; });
  return p;
}
// A name Windows accepts, ending in .pdf
export function pdfName(t) { const n = String(t || 'Document').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'Document'; return /\.pdf$/i.test(n) ? n : n + '.pdf'; }

export function pdfFromJpegs(pages, pageW = 595.28, pageH = 841.89) {
  const enc = new TextEncoder(); const parts = []; const offs = []; let len = 0; const n = pages.length;
  const put = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; put(id + ' 0 obj\n'); put(body); put('\nendobj\n'); };
  put('%PDF-1.4\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>'); obj(2, '<< /Type /Pages /Kids [' + pages.map((_, i) => (3 + i * 3) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
  pages.forEach((p, i) => { const pg = 3 + i * 3; const im = pg + 1; const ct = pg + 2; const h = pageW * p.h / p.w; const ph = Math.max(pageH, h);
    obj(pg, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pageW + ' ' + ph.toFixed(2) + '] /Resources << /XObject << /Im0 ' + im + ' 0 R >> >> /Contents ' + ct + ' 0 R >>');
    offs[im] = len; put(im + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>\nstream\n'); put(p.jpeg); put('\nendstream\nendobj\n');
    const cs = 'q ' + pageW + ' 0 0 ' + h.toFixed(2) + ' 0 ' + (ph - h).toFixed(2) + ' cm /Im0 Do Q'; obj(ct, '<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream'); });
  const total = 3 + n * 3; const xref = len; let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n'; for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF');
  const out = new Uint8Array(len); let q = 0; for (const b of parts) { out.set(b, q); q += b.length; } return out;
}
const jpeg = (cv) => { const b64 = cv.toDataURL('image/jpeg', 0.92).split(',')[1]; const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; };
export function saveBytes(bytes, name) {
  const blob = new Blob([bytes], { type: 'application/pdf' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = pdfName(name);
  a.style.display = 'none'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000); return a.download;
}
// A row of pixels that is (almost) all white: a safe place to cut a page.
function blankRow(ctx, y, w) { const d = ctx.getImageData(0, y, w, 1).data; for (let i = 0; i < d.length; i += 16) if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) return false; return true; }
// One tall picture -> A4 pages (with a margin), cut at blank rows.
function pagesOf(cv, scale) {
  const margin = Math.round(28 * scale); const W = cv.width; const contentW = W; const pageH = Math.round((A4H / A4W) * (W + 2 * margin)) - 2 * margin;
  const ctx = cv.getContext('2d', { willReadFrequently: true }); const out = []; let y = 0;
  while (y < cv.height) {
    let end = Math.min(cv.height, y + pageH);
    if (end < cv.height) { const min = y + Math.round(pageH * 0.6); let k = end; while (k > min && !blankRow(ctx, k, W)) k -= 2; if (k > min) end = k; }
    const pg = document.createElement('canvas'); pg.width = contentW + 2 * margin; pg.height = pageH + 2 * margin; const g = pg.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, pg.width, pg.height); g.drawImage(cv, 0, y, W, end - y, margin, margin, W, end - y);
    out.push({ jpeg: jpeg(pg), w: pg.width, h: pg.height }); y = end;
  }
  return out;
}
// The print look on screen: white paper, dark text, no buttons or boxes to type in.
const LIGHT = '.pdfx,.pdfx *{color:#14181f!important;background:transparent!important;box-shadow:none!important;text-shadow:none!important;-webkit-text-fill-color:#14181f!important;border-color:#c9ccd3!important}'
  + '.pdfx{background:#fff!important;padding:8px 4px}.pdfx,.pdfx *{font-family:"Segoe UI",Arial,Helvetica,sans-serif!important;font-variant-ligatures:none!important;font-feature-settings:"liga" 0,"kern" 0!important;font-kerning:none!important;word-spacing:1px}.pdfx button,.pdfx input,.pdfx select,.pdfx textarea,.pdfx .no-print,.pdfx .ph-noprint,.pdfx .noprint,.pdfx .ph-edit,.pdfx [hidden]{display:none!important}'
  + '.pdfx .print-only,.pdfx .ph-printonly{display:block!important}.pdfx .ph-sec h4.ph-noprint{display:block!important;margin:14px 0 6px;font:700 16px Georgia,serif}.pdfx img{max-width:100%}'
  + '.pdfx .print-only{font:700 18px/1.3 Georgia,serif;margin:0 0 10px}.pdfx .print-logo{height:44px;vertical-align:middle;margin-right:10px}.pdfx table{border-collapse:collapse;width:100%}.pdfx th,.pdfx td{border-bottom:1px solid #dcdfe5!important;padding:6px 8px;text-align:left}';
// Save any part of the page as a PDF. node: the element; name: the file name; opts.all: show every tab of a profile.
export async function elementToPdf(node, name, opts = {}) {
  const h2c = await loadH2C();
  if (!document.getElementById('pdfx-style')) { const st = document.createElement('style'); st.id = 'pdfx-style'; st.textContent = LIGHT; document.head.append(st); }
  const holder = document.createElement('div'); holder.setAttribute('aria-hidden', 'true'); holder.style.cssText = 'position:fixed;left:-12000px;top:0;width:' + (opts.width || A4W - 56) + 'px;z-index:-1';
  const copy = node.cloneNode(true); copy.removeAttribute('hidden'); copy.classList.add('pdfx'); copy.style.cssText += ';position:static;width:100%;max-height:none;overflow:visible;border:0;margin:0';
  if (opts.all !== false) for (const x of copy.querySelectorAll('.ph-sec')) x.style.display = '';
  else for (const x of [...copy.querySelectorAll('.ph-sec')]) if (x.style.display === 'none') x.remove();
  if (opts.heading) { const p = document.createElement('p'); p.className = 'print-only'; p.textContent = opts.heading; copy.prepend(p); }
  holder.append(copy); document.body.append(holder);
  try { await new Promise((r) => setTimeout(r, 60)); const scale = 2; const cv = await h2c(copy, { scale, backgroundColor: '#ffffff', logging: false, useCORS: true });
    return saveBytes(pdfFromJpegs(pagesOf(cv, scale)), name); }
  finally { holder.remove(); }
}
// Each element becomes exactly one A4 page (payslips). Elements may live in another same-site document (an iframe).
export async function pagesToPdf(nodes, name, win = window) {
  const h2c = await loadH2C(win); const pages = [];
  for (const n of nodes) { const cv = await h2c(n, { scale: 2, backgroundColor: '#ffffff', logging: false });
    const margin = 56; const W = cv.width + 2 * margin; const H = Math.round(W * A4H / A4W); const pg = document.createElement('canvas'); pg.width = W; pg.height = Math.max(H, cv.height + 2 * margin);
    const g = pg.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, pg.width, pg.height); g.drawImage(cv, margin, margin); pages.push({ jpeg: jpeg(pg), w: pg.width, h: pg.height }); }
  return saveBytes(pdfFromJpegs(pages), name);
}
