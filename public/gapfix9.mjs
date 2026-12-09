// Gap fixes, batch 9: face check for the check-in selfie (feature 131). It runs in the owner's browser while the owner reviews a photo.
// It compares the selfie with a reference photo the owner chose for that teacher and shows a note. It never blocks a check-in and saves nothing.
// This is an aid for a person to look at, not proof of identity. A good printed or on-screen photo can still fool it.

export const FACE_LIB = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.15';
export const MATCH_MAX = 0.5;
export const UNSURE_MAX = 0.6;

// Straight-line distance between two face measurements (lists of 128 numbers). Smaller means more alike. Bad input gives null.
export function faceDistance(a, b) {
  if (!a || !b || a.length !== 128 || b.length !== 128) return null;
  let sum = 0;
  for (let i = 0; i < 128; i += 1) {
    const d = Number(a[i]) - Number(b[i]);
    if (!Number.isFinite(d)) return null;
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function faceVerdict(distance) {
  if (typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0) return 'unavailable';
  if (distance <= MATCH_MAX) return 'match';
  if (distance <= UNSURE_MAX) return 'unsure';
  return 'different';
}

export const faceVerdictText = (verdict) => ({
  match: 'Face check: looks like the same person as the reference photo.',
  unsure: 'Face check: not sure it is the same person. Look at both photos.',
  different: 'Face check: does not look like the reference photo. Look closely.',
  noface: 'Face check: no clear face found in one of the photos.',
  manyfaces: 'Face check: more than one face in a photo.',
  unavailable: 'Face check could not run (needs an internet connection to load the checker).',
  noreference: 'No reference photo chosen for this teacher yet.',
}[verdict] ?? 'Face check could not run.');

// Reference photos: { teacherUid: selfieDocId }. Only well-formed pairs are kept.
export function cleanRefs(refs) {
  const out = {};
  if (!refs || typeof refs !== 'object') return out;
  for (const [uid, id] of Object.entries(refs)) if (typeof uid === 'string' && uid && typeof id === 'string' && /^[0-9]{4}-[0-9]{2}-[0-9]{2}_.+_(in|out)$/.test(id)) out[uid] = id;
  return out;
}

// Compares two pictures using a function that finds the face in one picture ({ status: 'ok', descriptor } | { status: 'none' | 'many' }).
export async function compareWith(describe, pictureA, pictureB) {
  try {
    const a = await describe(pictureA); const b = await describe(pictureB);
    for (const r of [a, b]) { if (r.status === 'none') return { verdict: 'noface', distance: null }; if (r.status === 'many') return { verdict: 'manyfaces', distance: null }; }
    const distance = faceDistance(a.descriptor, b.descriptor);
    return { verdict: faceVerdict(distance), distance: distance === null ? null : Math.round(distance * 100) / 100 };
  } catch { return { verdict: 'unavailable', distance: null }; }
}

// Loads the open-source face checker once, only when an owner asks for a face check.
let toolsPromise = null;
export function loadFaceTools() {
  if (!toolsPromise) {
    toolsPromise = (async () => {
      const faceapi = await import(FACE_LIB + '/dist/face-api.esm.js');
      await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri(FACE_LIB + '/model'), faceapi.nets.faceLandmark68TinyNet.loadFromUri(FACE_LIB + '/model'), faceapi.nets.faceRecognitionNet.loadFromUri(FACE_LIB + '/model')]);
      return faceapi;
    })().catch((error) => { toolsPromise = null; throw error; });
  }
  return toolsPromise;
}

export async function describeFace(picture) {
  const faceapi = await loadFaceTools();
  const found = await faceapi.detectAllFaces(picture, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 })).withFaceLandmarks(true).withFaceDescriptors();
  if (found.length === 0) return { status: 'none' };
  if (found.length > 1) return { status: 'many' };
  return { status: 'ok', descriptor: Array.from(found[0].descriptor) };
}

export const compareFaces = (pictureA, pictureB) => compareWith(describeFace, pictureA, pictureB);
