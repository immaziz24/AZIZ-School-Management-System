// Public pages (home, pricing, features and others). Anonymous visitors download nothing extra:
// Firebase loads only when a saved sign-in exists in this browser.
// 001 shared session check, 002 home to dashboard, 004 back button, 005 other-tab sign-in and sign-out, 007 signed-in navigation.
import { decideRedirect, workspaceTarget } from './session-logic.mjs?v=ws4';
import { savedUserExists, loadAuth, readWorkspace, forgetWorkspace } from './session-core.mjs?v=ws4';
let state = 'unknown'; let running = false;
// Batch 33: Back from a dashboard never shows the website. The dashboard notes itself in this tab (back-guard.mjs);
// a website page reached with Back or Forward while signed in goes straight back there. Opening the website on purpose clears the note.
const DASH = 'azDash'; const store = () => { try { return sessionStorage; } catch { return null; } };
const navType = () => { try { return (performance.getEntriesByType('navigation')[0] || {}).type || ''; } catch { return ''; } };
let viaBack = navType() === 'back_forward';
const dashNote = () => { const v = store() && store().getItem(DASH); return v && /^\/[a-z-]*(\?[^#]*)?(#[A-Za-z0-9/_=.-]*)?$/.test(v) ? v : ''; };
if (!viaBack) { try { store() && store().removeItem(DASH); } catch { /* nothing to clear */ } }
const hideWhileChecking = () => { if (viaBack && dashNote()) document.documentElement.style.visibility = 'hidden'; };
const show = () => { document.documentElement.style.visibility = ''; };
hideWhileChecking(); setTimeout(show, 2500); // never leave the page hidden
let account = null;
const target = () => workspaceTarget(readWorkspace(account?.uid));
function relabel(signedIn) {
  for (const a of document.querySelectorAll('a[href="/app"], a[href="/login"], a[data-aziz-dash]')) { // Mark 02: the header Sign in now goes to /login
    const text = (a.textContent || '').trim();
    if (signedIn && /^sign in$/i.test(text)) { a.dataset.azizDash = '1'; a.dataset.azizHref = a.getAttribute('href'); a.textContent = 'Open dashboard'; }
    if (a.dataset.azizDash) { if (signedIn) a.setAttribute('href', target()); else { a.textContent = 'Sign in'; a.setAttribute('href', a.dataset.azizHref || '/login'); delete a.dataset.azizDash; delete a.dataset.azizHref; } }
  }
  // A signed-in person does not need the sign-up buttons in the top bar.
  for (const a of document.querySelectorAll('.links a[href="/register"], .quick a[href="/register"], .links a[href="/app#signup"]')) {
    if (signedIn) { a.dataset.azizHid = '1'; a.style.display = 'none'; } else if (a.dataset.azizHid) { a.style.display = ''; delete a.dataset.azizHid; }
  }
  const out = document.querySelector('a[data-aziz-out]');
  if (signedIn && !out) { const first = document.querySelector('a[data-aziz-dash]'); if (first && first.parentNode) { const b = document.createElement('a'); b.className = first.className; b.href = '#'; b.dataset.azizOut = '1'; b.textContent = 'Sign out'; b.addEventListener('click', async (e) => { e.preventDefault(); try { const { auth, m } = await loadAuth(); await m.signOut(auth); } catch { /* the page re-checks below */ } forgetWorkspace(); await check(); }); first.parentNode.insertBefore(b, first.nextSibling); } }
  if (!signedIn && out) out.remove();
}
async function check() {
  if (running) return; running = true;
  try {
    const saved = await savedUserExists(); let user = false;
    if (saved) { try { const { auth } = await loadAuth(); account = auth.currentUser; user = !!account; } catch { user = false; } }
    state = user ? 'in' : 'out';
    if (!user) account = null;
    relabel(user);
    if (user && viaBack && dashNote()) { location.replace(dashNote()); return; }
    show();
    const d = decideRedirect({ path: location.pathname, search: location.search, hash: location.hash, referrer: document.referrer, origin: location.origin, signedIn: user, saved: readWorkspace(account?.uid) });
    if (d.go) location.replace(d.to); // replace, so the back button does not return to this page and loop
  } finally { running = false; }
}
check();
addEventListener('pageshow', (e) => { if (e.persisted) { state = 'unknown'; viaBack = true; hideWhileChecking(); check(); } }); // back button restored an old copy of the page
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
addEventListener('focus', () => check());
setInterval(async () => { if (document.visibilityState !== 'visible') return; const has = await savedUserExists(); if (has !== (state === 'in')) check(); }, 20000); // another tab signed in or out
