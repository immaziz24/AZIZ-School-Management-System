// AZIZ Tuition: background removal for the teacher photograph, done in the browser (MediaPipe Image Segmenter, Apache 2.0, free).
// The picture never leaves the device for this step. The original photograph is always kept; this makes a separate copy with a
// transparent background. The library and model load only the first time a teacher uses it, then stay cached by the browser.

const VER = '0.10.14';
const CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@' + VER;
const MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite';

let segP = null;
function segmenter(stage) {
  if (!segP) {
    segP = (async () => {
      stage('Loading the background remover…', 10);
      const vision = await import(/* webpackIgnore: true */ CDN + '/vision_bundle.mjs');
      const files = await vision.FilesetResolver.forVisionTasks(CDN + '/wasm');
      stage('Loading the person-detection model…', 35);
      return vision.ImageSegmenter.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: 'CPU' }, runningMode: 'IMAGE', outputCategoryMask: false, outputConfidenceMasks: true });
    })();
    segP.catch(() => { segP = null; }); // a failed load can be retried
  }
  return segP;
}

const canvasOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const withTimeout = (p, ms, msg) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

// img: a loaded <img> (the original photograph). Returns { dataUrl, w, h } of the cut-out person, trimmed to the person.
export async function removeBackground(img, { onStage, maxSide = 900, maxBytes = 650 * 1024 } = {}) {
  const stage = typeof onStage === 'function' ? onStage : () => {};
  if (typeof document === 'undefined') throw new Error('Background removal needs a browser.');
  const seg = await withTimeout(segmenter(stage), 60000, 'The background remover took too long to load. Check your internet connection and press Retry.');
  stage('Finding the person in the photograph…', 60);
  const iw = img.naturalWidth || img.width; const ih = img.naturalHeight || img.height;
  const k = Math.min(1, maxSide / Math.max(iw, ih)); const w = Math.max(1, Math.round(iw * k)); const h = Math.max(1, Math.round(ih * k));
  const src = canvasOf(w, h); src.getContext('2d').drawImage(img, 0, 0, w, h);
  const res = seg.segment(src);
  const masks = (res && res.confidenceMasks) || [];
  if (!masks.length) throw new Error('No person was found in this photograph. Try a clear, front-facing photo.');
  const bg = masks[0]; const mw = bg.width; const mh = bg.height; const conf = bg.getAsFloat32Array();
  stage('Cleaning the edges…', 80);
  const mc = canvasOf(mw, mh); const mg = mc.getContext('2d'); const id = mg.createImageData(mw, mh);
  let on = 0; let x0 = mw; let y0 = mh; let x1 = -1; let y1 = -1;
  for (let y = 0; y < mh; y += 1) for (let x = 0; x < mw; x += 1) {
    const i = y * mw + x; const a = smooth(0.3, 0.7, 1 - conf[i]);
    id.data[i * 4] = 255; id.data[i * 4 + 1] = 255; id.data[i * 4 + 2] = 255; id.data[i * 4 + 3] = Math.round(a * 255);
    if (a > 0.5) { on += 1; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  for (const m of masks) { try { m.close(); } catch { /* already released */ } }
  if (on < mw * mh * 0.02) throw new Error('No person was found in this photograph. Try a clear photo where your face and shoulders are visible.');
  mg.putImageData(id, 0, 0);
  // the mask is small; scale it up smoothly, then keep only the person
  const out = canvasOf(w, h); const og = out.getContext('2d'); og.drawImage(src, 0, 0);
  og.globalCompositeOperation = 'destination-in'; og.imageSmoothingEnabled = true; og.imageSmoothingQuality = 'high'; og.drawImage(mc, 0, 0, w, h); og.globalCompositeOperation = 'source-over';
  // trim to the person (a little air around the head and sides)
  const sx = w / mw; const sy = h / mh; const pad = Math.round(Math.max(w, h) * 0.02);
  const tx = Math.max(0, Math.floor(x0 * sx) - pad); const ty = Math.max(0, Math.floor(y0 * sy) - pad);
  const tw = Math.min(w, Math.ceil((x1 + 1) * sx) + pad) - tx; const th = Math.min(h, Math.ceil((y1 + 1) * sy) + pad) - ty;
  let fin = canvasOf(tw, th); fin.getContext('2d').drawImage(out, tx, ty, tw, th, 0, 0, tw, th);
  stage('Saving the result…', 95);
  const webp = fin.toDataURL('image/webp', 0.9).startsWith('data:image/webp');
  const encode = (c) => (webp ? c.toDataURL('image/webp', 0.88) : c.toDataURL('image/png'));
  let url = encode(fin);
  for (let i = 0; i < 4 && url.length * 0.75 > maxBytes; i += 1) { const s = 0.8; const c = canvasOf(Math.round(fin.width * s), Math.round(fin.height * s)); c.getContext('2d').drawImage(fin, 0, 0, c.width, c.height); fin = c; url = encode(fin); }
  if (url.length * 0.75 > maxBytes) throw new Error('The background-removed picture is too large. Try a smaller photograph.');
  stage('Background removed.', 100);
  return { dataUrl: url, w: fin.width, h: fin.height };
}
