// The Back button inside a dashboard never leaves for the public website (or the page before it).
// At the first page of the dashboard, Back opens the dashboard home and stays in the dashboard.
// Sign-out still goes to the sign-in page, because it uses location.replace, not Back.
export function guardBack(home) {
  if (typeof window === 'undefined' || window.__azBackGuard) return false; window.__azBackGuard = true;
  try { sessionStorage.setItem('azDash', location.pathname + location.search + (home || '')); } catch { /* private mode: the page still works */ } // the website sends Back here
  const here = () => location.pathname + location.search + location.hash;
  const st = history.state && typeof history.state === 'object' ? history.state : {};
  if (!st.azTop) { history.replaceState({ ...st, azBase: true }, '', here()); history.pushState({ azTop: true }, '', here()); }
  addEventListener('popstate', (e) => {
    if (!e.state || !e.state.azBase) return; // ordinary steps back inside the dashboard
    history.pushState({ azTop: true }, '', location.pathname + location.search + (home || ''));
    dispatchEvent(new HashChangeEvent('hashchange')); dispatchEvent(new PopStateEvent('popstate', { state: { azTop: true } })); // the page shows its home
  });
  return true;
}
// For /app, which is both the sign-in page and the school dashboard: only once someone is signed in.
export async function guardWhenSignedIn(home) {
  try { const { auth, m } = await import('./session-core.mjs?v=ws3').then((c) => c.loadAuth());
    if (auth.currentUser) return guardBack(home); m.onAuthStateChanged(auth, (u) => { if (u) guardBack(home); }); } catch { /* the page works without it */ }
  return false;
}
