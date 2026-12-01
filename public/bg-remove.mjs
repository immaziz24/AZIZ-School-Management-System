// AZIZ Tuition: background removal for the teacher photograph, done on the teacher's own device. The photograph is never uploaded for this step.
// Model: MODNet portrait matting (github.com/ZHKKKe/MODNet). Code, models and demos are released under the Apache License 2.0, so commercial use is allowed.
// Runtime: onnxruntime-web (Microsoft, MIT licence). Both load from public CDNs the first time a teacher uses this, then stay in the browser cache.
// Pipeline: model alpha (about 512 px) -> upscale -> guided filter at full resolution (edges follow the real hair and shoulders)
// -> remove stray background specks -> edge strength and softness -> colour decontamination (removes the white or grey fringe) -> transparent picture.
// The pure steps below (refine, decontaminate, analyse) have no browser dependencies, so tests run them directly.

export const BG_MODEL = { name: 'MODNet', licence: 'Apache-2.0', source: 'https://github.com/ZHKKKe/MODNet', weights: 'https://huggingface.co/Xenova/modnet', runtime: 'onnxruntime-web 1.29.0 (MIT)' };
const ORT_DIR = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.29.0/dist/';
const MODEL_URL = 'https://huggingface.co/Xenova/modnet/resolve/main/onnx/model.onnx';

// ---------- pure image maths ----------
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
// Box mean over a (2r+1) square, using a summed-area table. Edges use the pixels that exist.
export function boxMean(src, W, H, r) {
  const S = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y += 1) { let row = 0; for (let x = 0; x < W; x += 1) { row += src[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y += 1) {
    const y0 = Math.max(0, y - r); const y1 = Math.min(H - 1, y + r);
    for (let x = 0; x < W; x += 1) {
      const x0 = Math.max(0, x - r); const x1 = Math.min(W - 1, x + r); const n = (x1 - x0 + 1) * (y1 - y0 + 1);
      out[y * W + x] = (S[(y1 + 1) * (W + 1) + x1 + 1] - S[y0 * (W + 1) + x1 + 1] - S[(y1 + 1) * (W + 1) + x0] + S[y0 * (W + 1) + x0]) / n;
    }
  }
  return out;
}
// Bilinear upscale of a small alpha map to W x H.
export function upscale(a, w, h, W, H) {
  const out = new Float32Array(W * H); const sx = w / W; const sy = h / H;
  for (let y = 0; y < H; y += 1) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5); const y0 = Math.min(h - 1, Math.floor(fy)); const y1 = Math.min(h - 1, y0 + 1); const ty = fy - y0;
    for (let x = 0; x < W; x += 1) {
      const fx = Math.max(0, (x + 0.5) * sx - 0.5); const x0 = Math.min(w - 1, Math.floor(fx)); const x1 = Math.min(w - 1, x0 + 1); const tx = fx - x0;
      const top = a[y0 * w + x0] * (1 - tx) + a[y0 * w + x1] * tx; const bot = a[y1 * w + x0] * (1 - tx) + a[y1 * w + x1] * tx;
      out[y * W + x] = top * (1 - ty) + bot * ty;
    }
  }
  return out;
}
// Guided filter (He et al.): the alpha edge snaps to edges in the photograph itself.
export function guidedFilter(I, p, W, H, r, eps) {
  const N = W * H; const Ip = new Float32Array(N); const II = new Float32Array(N);
  for (let i = 0; i < N; i += 1) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
  const mI = boxMean(I, W, H, r); const mp = boxMean(p, W, H, r); const mIp = boxMean(Ip, W, H, r); const mII = boxMean(II, W, H, r);
  const A = new Float32Array(N); const B = new Float32Array(N);
  for (let i = 0; i < N; i += 1) { const cov = mIp[i] - mI[i] * mp[i]; const v = mII[i] - mI[i] * mI[i]; A[i] = cov / (v + eps); B[i] = mp[i] - A[i] * mI[i]; }
  const mA = boxMean(A, W, H, r); const mB = boxMean(B, W, H, r); const q = new Float32Array(N);
  for (let i = 0; i < N; i += 1) q[i] = clamp01(mA[i] * I[i] + mB[i]);
  return q;
}
// Keep the person: the largest solid region, plus any large piece (an arm, a raised hand). Small islands of background are cleared.
export function keepMainRegions(a, W, H, minShare = 0.04) {
  const N = W * H; const lab = new Int32Array(N).fill(-1); const sizes = []; const stack = new Int32Array(N);
  for (let s = 0; s < N; s += 1) {
    if (lab[s] !== -1 || a[s] < 0.5) continue; const id = sizes.length; let top = 0; let n = 0; stack[top++] = s; lab[s] = id;
    while (top) { const i = stack[--top]; n += 1; const x = i % W; const y = (i - x) / W;
      if (x > 0 && lab[i - 1] === -1 && a[i - 1] >= 0.5) { lab[i - 1] = id; stack[top++] = i - 1; }
      if (x < W - 1 && lab[i + 1] === -1 && a[i + 1] >= 0.5) { lab[i + 1] = id; stack[top++] = i + 1; }
      if (y > 0 && lab[i - W] === -1 && a[i - W] >= 0.5) { lab[i - W] = id; stack[top++] = i - W; }
      if (y < H - 1 && lab[i + W] === -1 && a[i + W] >= 0.5) { lab[i + W] = id; stack[top++] = i + W; } }
    sizes.push(n);
  }
  if (!sizes.length) return { alpha: a, removed: 0, area: 0 };
  const big = Math.max(...sizes); const keep = sizes.map((n) => n >= big * minShare);
  // pixels near a dropped island fade out too (their soft edge belonged to the island)
  const out = new Float32Array(a); let removed = 0;
  for (let i = 0; i < N; i += 1) if (lab[i] >= 0 && !keep[lab[i]]) { out[i] = 0; removed += 1; }
  if (removed) { const drop = new Float32Array(N); for (let i = 0; i < N; i += 1) drop[i] = lab[i] >= 0 && !keep[lab[i]] ? 1 : 0; const d = boxMean(drop, W, H, 2); for (let i = 0; i < N; i += 1) if (d[i] > 0 && (lab[i] < 0)) out[i] *= 1 - Math.min(1, d[i] * 2); }
  return { alpha: out, removed, area: big };
}
// strength 0..1 tightens the edge (eats the halo); softness 0..1 feathers it.
export function shapeEdge(a, W, H, strength = 0.5, softness = 0.3) {
  const t = 0.04 + clamp01(strength) * 0.16; const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 1) { const v = clamp01((a[i] - t) / (1 - 2 * t)); out[i] = v * v * (3 - 2 * v) * 0.35 + v * 0.65; }
  const r = Math.round(clamp01(softness) * Math.max(1, Math.min(W, H) / 500) * 2);
  if (r < 1) return out;
  const b = boxMean(out, W, H, r);
  for (let i = 0; i < out.length; i += 1) if (out[i] > 0.002 && out[i] < 0.998) out[i] = b[i]; else if (b[i] < 0.998 && b[i] > 0.002 && out[i] >= 0.998) out[i] = Math.max(b[i], 0.9 * out[i] + 0.1 * b[i]);
  return out;
}
// Colour decontamination: at the soft edge a pixel is a mix of the person and the old background. Estimate the local background colour and
// take it out, so a light wall does not leave a white fringe on a dark poster.
export function decontaminate(rgba, a, W, H) {
  const N = W * H; const r = Math.max(4, Math.round(Math.min(W, H) / 40)); const out = new Uint8ClampedArray(rgba);
  const wB = new Float32Array(N); const ch = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  const wF = new Float32Array(N); const fc = [new Float32Array(N), new Float32Array(N), new Float32Array(N)];
  for (let i = 0; i < N; i += 1) { const b = a[i] < 0.08 ? 1 : 0; const f = a[i] > 0.95 ? 1 : 0; wB[i] = b; wF[i] = f; for (let k = 0; k < 3; k += 1) { ch[k][i] = rgba[i * 4 + k] * b; fc[k][i] = rgba[i * 4 + k] * f; } }
  const mw = boxMean(wB, W, H, r); const m = ch.map((c) => boxMean(c, W, H, r));
  const fr = Math.max(2, Math.round(r / 3)); const mwf = boxMean(wF, W, H, fr); const mf = fc.map((c) => boxMean(c, W, H, fr));
  let fixed = 0;
  for (let i = 0; i < N; i += 1) {
    let al = a[i]; if (al <= 0.01 || al >= 0.985) continue; if (mw[i] < 1e-4) continue;
    fixed += 1;
    // an edge pixel whose colour matches the nearby background more than the nearby subject is mostly background: lower its alpha (removes light halos)
    if (mwf[i] > 1e-4) { let dB = 0; let dF = 0; for (let k = 0; k < 3; k += 1) { const I = rgba[i * 4 + k]; dB += (I - m[k][i] / mw[i]) ** 2; dF += (I - mf[k][i] / mwf[i]) ** 2; } dB = Math.sqrt(dB); dF = Math.sqrt(dF); if (dB + dF > 24) { const est = dB / (dB + dF); if (est < al) a[i] = al = Math.max(0, al * 0.35 + est * 0.65 - 0.04 * (1 - est)); } if (al <= 0.01) { a[i] = 0; continue; } } else if (al < 0.25) { a[i] = 0; continue; } // faint fuzz with no solid subject nearby
    for (let k = 0; k < 3; k += 1) {
      const B = m[k][i] / mw[i]; const I = rgba[i * 4 + k]; let F = (I - (1 - al) * B) / Math.max(al, 0.12);
      // lean on the nearby solid foreground colour where the estimate is unreliable (very thin edge)
      if (mwf[i] > 1e-4) { const Fn = mf[k][i] / mwf[i]; const wgt = al < 0.35 ? 0.6 : 0.25; F = F * (1 - wgt) + Fn * wgt; }
      out[i * 4 + k] = F < 0 ? 0 : F > 255 ? 255 : F;
    }
  }
  return { rgba: out, fixed };
}
// Full refinement from the model's small alpha to a finished RGBA picture.
// Clears faint leftover background (seen as a pale box behind the person) and pulls the edge in by about a pixel,
// so the old background colour cannot show as a light rim. Strength 0..1 makes both steps firmer.
export function matteLevels(a, W, H, strength = 0.5) {
  const lo = 0.1 + 0.12 * strength; const hi = 0.9 - 0.04 * strength; const out = new Float32Array(a.length);
  for (let i = 0; i < a.length; i += 1) { const v = (a[i] - lo) / (hi - lo); out[i] = v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v); }
  // choke: a soft edge pixel cannot be more opaque than its weakest direct neighbour by more than a step
  const r = Math.max(1, Math.round(Math.min(W, H) / 900)); const k = 0.55 + 0.25 * strength; const res = new Float32Array(out);
  for (let y = r; y < H - r; y += 1) for (let x = r; x < W - r; x += 1) { const i = y * W + x; const v = out[i]; if (v <= 0 || v >= 1) continue; const m = Math.min(out[i - r], out[i + r], out[i - r * W], out[i + r * W]); res[i] = Math.min(v, m + (v - m) * k); }
  return res;
}
export function refineCutout(rgba, W, H, low, lw, lh, opts = {}) {
  const strength = opts.strength == null ? 0.5 : opts.strength; const softness = opts.softness == null ? 0.3 : opts.softness;
  const N = W * H; const I = new Float32Array(N); for (let i = 0; i < N; i += 1) I[i] = (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255;
  let a = upscale(low, lw, lh, W, H);
  const r = Math.max(2, Math.round(Math.min(W, H) / 220)); a = guidedFilter(I, a, W, H, r, 1e-3);
  const kept = keepMainRegions(a, W, H); a = kept.alpha;
  a = shapeEdge(a, W, H, strength, softness);
  a = matteLevels(a, W, H, strength);
  const dc = decontaminate(rgba, a, W, H); const out = dc.rgba;
  let on = 0; for (let i = 0; i < N; i += 1) { out[i * 4 + 3] = Math.round(a[i] * 255); if (a[i] > 0.5) on += 1; }
  return { rgba: out, alpha: a, coverage: on / N, specksRemoved: kept.removed, edgePixelsCleaned: dc.fixed };
}
// Where is the person in a transparent picture? Used for head-and-shoulders and chest-up crops.
// Returns fractions of the picture: top of the head, bottom, left, right, the head height (to the neck) and the centre of the head.
export function analyseSubject(alphaAt, W, H) {
  const rows = new Float32Array(H); const left = new Int32Array(H).fill(-1); const right = new Int32Array(H).fill(-1);
  for (let y = 0; y < H; y += 1) { let n = 0; for (let x = 0; x < W; x += 1) if (alphaAt(x, y) > 0.5) { n += 1; if (left[y] < 0) left[y] = x; right[y] = x; } rows[y] = n; }
  let top = 0; const minW = W * 0.015; while (top < H && rows[top] < minW) top += 1; let bot = H - 1; while (bot > top && rows[bot] < minW) bot -= 1;
  if (top >= bot) return { top: 0, bottom: 1, left: 0, right: 1, headH: 0.3, headCx: 0.5, ok: false };
  const ph = bot - top; let L = W; let R = 0; for (let y = top; y <= bot; y += 1) if (left[y] >= 0) { L = Math.min(L, left[y]); R = Math.max(R, right[y]); }
  // head: widest row in the top 22% of the person; neck: narrowest row below it before the shoulders widen
  let headW = 0; let headRow = top; for (let y = top; y < top + ph * 0.22 && y <= bot; y += 1) if (rows[y] > headW) { headW = rows[y]; headRow = y; }
  let neck = -1; let neckW = Infinity; for (let y = headRow; y < Math.min(bot, top + ph * 0.5); y += 1) { if (rows[y] < neckW) { neckW = rows[y]; neck = y; } if (rows[y] > headW * 1.6) break; }
  let headH = neck > top ? neck - top : ph * 0.2; if (headH < ph * 0.08 || headH > ph * 0.6) headH = Math.min(ph, Math.max(ph * 0.12, Math.min(ph * 0.35, headW * 1.35)));
  const cy = Math.round(top + headH * 0.5); const headCx = left[cy] >= 0 ? (left[cy] + right[cy]) / 2 : (L + R) / 2;
  return { top: top / H, bottom: (bot + 1) / H, left: L / W, right: (R + 1) / W, headH: headH / H, headCx: headCx / W, ok: true };
}

// ---------- browser parts ----------
let ortP = null; let sessP = null;
async function fetchWithProgress(url, onPct) {
  const res = await fetch(url, { mode: 'cors' }); if (!res.ok) throw new Error('The background-removal model could not be downloaded (' + res.status + ').');
  const total = Number(res.headers.get('content-length')) || 26 * 1024 * 1024; if (!res.body || !res.body.getReader) return new Uint8Array(await res.arrayBuffer());
  const rd = res.body.getReader(); const parts = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onPct(Math.min(99, Math.round((got / total) * 100))); }
  const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; } return buf;
}
function session(stage) {
  if (!sessP) {
    sessP = (async () => {
      stage('Loading the background remover…', 5);
      if (!ortP) ortP = import(/* webpackIgnore: true */ ORT_DIR + 'ort.wasm.min.mjs');
      const ort = await ortP; ort.env.wasm.wasmPaths = ORT_DIR; ort.env.wasm.numThreads = (typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated) ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
      const buf = await fetchWithProgress(MODEL_URL, (p) => stage('Downloading the portrait model… ' + p + '% (first time only)', 5 + Math.round(p * 0.45)));
      stage('Starting the portrait model…', 52);
      const s = await ort.InferenceSession.create(buf, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
      return { ort, s };
    })();
    sessP.catch(() => { sessP = null; ortP = null; });
  }
  return sessP;
}
const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);
// MODNet input: shortest side 512, both sides a multiple of 32, values scaled to -1..1, channels first.
export function modelInputSize(w, h) { const k = 512 / Math.min(w, h); const r32 = (v) => Math.max(32, Math.round(v * k / 32) * 32); return [r32(w), r32(h)]; }
export function toTensorData(rgba, w, h) { const n = w * h; const d = new Float32Array(3 * n); for (let i = 0; i < n; i += 1) { d[i] = rgba[i * 4] / 127.5 - 1; d[n + i] = rgba[i * 4 + 1] / 127.5 - 1; d[2 * n + i] = rgba[i * 4 + 2] / 127.5 - 1; } return d; }

// Run the model on a picture. Returns the small alpha map.
export async function predictAlpha(img, stage = () => {}) {
  const { ort, s } = await withTimeout(session(stage), 120000, 'The background remover took too long to load. Check your internet connection and press Retry.');
  stage('Finding the person in the photograph…', 60);
  const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height; const [mw, mh] = modelInputSize(iw, ih);
  const c = canvasOf(mw, mh); const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, mw, mh);
  const t = new ort.Tensor('float32', toTensorData(g.getImageData(0, 0, mw, mh).data, mw, mh), [1, 3, mh, mw]);
  const out = await s.run({ [s.inputNames[0]]: t }); const o = out[s.outputNames[0]];
  return { alpha: Float32Array.from(o.data), w: mw, h: mh };
}

// Full job for the Photo step. img: the original photograph (EXIF orientation is already applied by the browser when it decodes the image).
// Returns { dataUrl, w, h, alpha, rgbaOriginal, quality } — alpha and rgbaOriginal stay in memory so the teacher can refine without running the model again.
export async function removeBackground(img, { onStage, maxSide = 1600, maxBytes = 650 * 1024, strength = 0.5, softness = 0.3, low = null } = {}) {
  const stage = typeof onStage === 'function' ? onStage : () => {};
  if (typeof document === 'undefined') throw new Error('Background removal needs a browser.');
  const pred = low || await predictAlpha(img, stage);
  stage('Refining the hair and shoulder edges…', 75);
  await new Promise((r) => setTimeout(r, 0));
  const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height; const k = Math.min(1, maxSide / Math.max(iw, ih)); const W = Math.round(iw * k); const H = Math.round(ih * k);
  const src = canvasOf(W, H); const sg = src.getContext('2d', { willReadFrequently: true }); sg.imageSmoothingQuality = 'high'; sg.drawImage(img, 0, 0, W, H);
  const orig = sg.getImageData(0, 0, W, H).data;
  const r = refineCutout(orig, W, H, pred.alpha, pred.w, pred.h, { strength, softness });
  if (r.coverage < 0.03) throw new Error('No person was found in this photograph. Try a clear photo where your face and shoulders are visible.');
  stage('Saving the result…', 92);
  const enc = encodeCutout(r.rgba, W, H, maxBytes);
  stage('Background removed. Check the result below.', 100);
  return { ...enc, low: pred, alpha: r.alpha, rgbaOriginal: orig, srcW: W, srcH: H, quality: { coverage: r.coverage, specksRemoved: r.specksRemoved, edgePixelsCleaned: r.edgePixelsCleaned } };
}
// Encode an RGBA buffer, trimmed to the person, as WebP (or PNG where WebP is not available), within the size limit.
export function encodeCutout(rgba, W, H, maxBytes = 650 * 1024) {
  let x0 = W; let y0 = H; let x1 = -1; let y1 = -1;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (rgba[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) throw new Error('No person was found in this photograph.');
  // kept at the photograph's full frame so it lines up pixel for pixel with the original (the photo editor's restore brush relies on this)
  x0 = 0; y0 = 0; x1 = W - 1; y1 = H - 1;
  const full = canvasOf(W, H); full.getContext('2d').putImageData(new ImageData(rgba, W, H), 0, 0);
  let fin = canvasOf(x1 - x0 + 1, y1 - y0 + 1); fin.getContext('2d').drawImage(full, x0, y0, fin.width, fin.height, 0, 0, fin.width, fin.height);
  const webp = fin.toDataURL('image/webp', 0.9).startsWith('data:image/webp');
  const encode = (c) => (webp ? c.toDataURL('image/webp', 0.92) : c.toDataURL('image/png'));
  let url = encode(fin);
  for (let i = 0; i < 5 && url.length * 0.75 > maxBytes; i += 1) { const c = canvasOf(Math.round(fin.width * 0.85), Math.round(fin.height * 0.85)); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(fin, 0, 0, c.width, c.height); fin = c; url = encode(fin); }
  if (url.length * 0.75 > maxBytes) throw new Error('The background-removed picture is too large. Try a smaller photograph.');
  return { dataUrl: url, w: fin.width, h: fin.height, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}
