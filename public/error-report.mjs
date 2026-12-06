// Error reporting for school, tuition and coaching apps (SA-275). When the app hits a script error or an unhandled promise
// failure, a short record is written to errorReports so Super Admin > Quality and releases can group and count it. Only the
// signed-in person's own id, a short message, the page and the browser name are sent: no form values, no records, no tokens.
import { app } from './firebase-client.mjs';
import { getAuth } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { getFirestore, doc, setDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js';

const MAX_PER_PAGE = 5;
const IGNORE = /ResizeObserver loop|^Script error\.?$|Failed to fetch dynamically imported module/i;
let sent = 0;
const seen = new Set();

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

export async function reportError(raw) {
  try {
    const message = clip(raw && raw.message ? raw.message : raw, 300);
    if (!message || IGNORE.test(message) || sent >= MAX_PER_PAGE || seen.has(message)) return false;
    const user = getAuth(app).currentUser;
    if (!user) return false;
    seen.add(message); sent += 1;
    const id = 'E-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
    await setDoc(doc(getFirestore(app), 'errorReports', id), {
      uid: user.uid,
      message,
      page: clip(location.pathname + location.hash, 120),
      agent: clip(navigator.userAgent, 160),
      at: serverTimestamp(),
    });
    return true;
  } catch {
    return false; // reporting a problem must never cause another one
  }
}

window.addEventListener('error', (e) => { reportError(e && e.error && e.error.message ? e.error.message : e && e.message); });
window.addEventListener('unhandledrejection', (e) => { const r = e && e.reason; reportError(r && r.message ? r.message : r); });
