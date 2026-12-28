// Access Control PDF 05, SA-M05 (ACC157, ACC159): the school app's copy of its resolved answer. While enforcement is off this only asks the
// server (one read) and changes nothing on screen; in shadow mode the server counts differences; once the owner switches enforcement on at
// release, screens can use accFeatures(). The server and database rules still check every request, so this copy can never widen access.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const CLIENT = { app: 'web', version: 1 };
let last = null;
export async function accPing(institutionId) {
  if (typeof institutionId !== 'string' || !institutionId) return null;
  let known = ''; try { const s = JSON.parse(sessionStorage.getItem('aziz-acc') || 'null'); if (s && s.id === institutionId) { known = s.version || ''; last = s.answer || null; } } catch { /* storage blocked */ }
  try {
    const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'accEffective')({ institutionId, client: CLIENT, knownVersion: known, ping: !known })).data;
    if (r.updateRequired) return { updateRequired: true };
    if (r.mode === 'off' && !r.features) { last = null; return { mode: 'off' }; }
    if (!r.unchanged) { last = r; try { sessionStorage.setItem('aziz-acc', JSON.stringify({ id: institutionId, version: r.version, answer: r })); } catch { /* ok */ } }
    return last;
  } catch { return null; } // never blocks the app
}
export const accFeatures = () => (last && last.mode === 'on' ? last.features : null); // null = use today's screens
