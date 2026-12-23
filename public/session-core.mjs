// Browser helpers shared by auth-bridge.mjs (public pages) and session-guard.mjs (dashboards).
import { memoryRecord } from './session-logic.mjs?v=ws3';
export const WS_KEY = 'aziz.lastWorkspace';
// Is a signed-in person saved in this browser? Reads the same place Firebase saves it, without loading Firebase.
export function savedUserExists() {
  return new Promise((resolve) => {
    try {
      if (!('indexedDB' in window)) { resolve(false); return; }
      const rq = indexedDB.open('firebaseLocalStorageDb');
      rq.onerror = () => resolve(false);
      rq.onupgradeneeded = () => { try { rq.transaction.abort(); } catch { /* ignore */ } }; // the database did not exist: do not create it
      rq.onsuccess = () => {
        const db = rq.result;
        try {
          if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); resolve(false); return; }
          const keys = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAllKeys();
          keys.onsuccess = () => { db.close(); resolve((keys.result || []).some((k) => String(k).startsWith('firebase:authUser:'))); };
          keys.onerror = () => { db.close(); resolve(false); };
        } catch { try { db.close(); } catch { /* ignore */ } resolve(false); }
      };
    } catch { resolve(false); }
  });
}
export async function loadAuth() {
  const { app } = await import('./firebase-client.mjs');
  const m = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js');
  const auth = m.getAuth(app); if (auth.authStateReady) await auth.authStateReady();
  return { app, auth, m };
}

const VERIFIED = 'aziz.verifiedWorkspace.v3';
export function readWorkspace(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(VERIFIED));
    if (!uid || saved?.uid !== uid || !Number.isFinite(saved.at) || saved.at > Date.now()) return null;
    return saved;
  } catch { return null; }
}
export function forgetWorkspace() {
  try { localStorage.removeItem(VERIFIED); localStorage.removeItem(WS_KEY); } catch {}
}
// Call only after the portal has checked membership. This is a navigation hint only.
export function confirmWorkspace(uid, path, school = '') {
  try {
    const record = memoryRecord(path, location.hash);
    if (!uid || !record) return;
    if (record.p === '/app' && /^[a-z][a-z0-9-]{2,29}$/.test(school)) record.school = school;
    localStorage.setItem(VERIFIED, JSON.stringify({ ...record, uid }));
  } catch {}
}
