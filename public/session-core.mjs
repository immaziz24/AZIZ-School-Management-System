// Browser helpers shared by auth-bridge.mjs (public pages) and session-guard.mjs (dashboards).
import { memoryRecord } from './session-logic.mjs';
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
export const readWorkspace = () => { try { return JSON.parse(localStorage.getItem(WS_KEY) || 'null'); } catch { return null; } };
export const forgetWorkspace = () => { try { localStorage.removeItem(WS_KEY); } catch { /* ignore */ } };
export const rememberWorkspace = () => { try { const r = memoryRecord(location.pathname, location.hash); if (r) localStorage.setItem(WS_KEY, JSON.stringify(r)); } catch { /* ignore */ } };
