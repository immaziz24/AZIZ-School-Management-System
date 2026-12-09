// Gap fixes, batch 5: a basic movement check for the check-in selfie (feature 131). Pure functions, so they can be tested on their own.
// It looks for ordinary small movement between a few camera frames. A photo held up to the camera barely changes; a person always does.
// This is a basic check, not face recognition. It never blocks a check-in. It only adds a note for the owner who reviews the photo.

export const MOTION_FRAMES = 6;
export const MOTION_THRESHOLD = 12;

// The average change between two pictures of the same size, as a share of the full brightness range (0 to 1).
export function frameDifference(a, b) {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let total = 0;
  for (let i = 0; i < a.length; i += 1) total += Math.abs(a[i] - b[i]);
  return total / a.length / 255;
}

// A whole number from 0 to 100: how much the picture changed from frame to frame, on average.
export function motionScore(frames) {
  if (!Array.isArray(frames) || frames.length < 2) return 0;
  let sum = 0;
  for (let i = 1; i < frames.length; i += 1) sum += frameDifference(frames[i - 1], frames[i]);
  return Math.max(0, Math.min(100, Math.round((sum / (frames.length - 1)) * 1000)));
}

export const livenessVerdict = (score) => (Number.isInteger(score) && score >= MOTION_THRESHOLD ? 'moved' : 'still');

// Grey values from camera pixels (red, green, blue, alpha in a row), so frames can be compared cheaply.
export function greyFrame(rgba) {
  const out = new Array(Math.floor(rgba.length / 4));
  for (let i = 0; i < out.length; i += 1) out[i] = Math.round(0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]);
  return out;
}

export const livenessNote = (liveness) => (liveness === 'moved' ? 'Movement seen while the photo was taken.' : liveness === 'still' ? 'No movement seen. Look closely: this could be a photo of a photo.' : 'No movement check was recorded.');
