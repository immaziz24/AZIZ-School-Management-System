// Pure decisions for sign-in follow-through (unified roadmap Phase 01). No browser objects here, so tests can run it directly.
export const PORTALS = ['/admin', '/tuition', '/coaching', '/app', '/exam-hub'];
export const HASH_PORTALS = ['/admin', '/tuition', '/coaching', '/exam-hub'];
export const MEMORY_DAYS = 30;
export const cleanPath = (p) => { const s = String(p || '/').split('?')[0].split('#')[0].replace(/\/+$/, ''); return s || '/'; };
const SAFE_HASH = /^#\/[\w\-/]{0,80}$/;
// Where "Open dashboard" and the redirect from the home page lead. The page it lands on checks permission again.
export function workspaceTarget(saved, now = Date.now()) {
  if (!saved || typeof saved !== 'object') return '/app';
  const p = cleanPath(saved.p); if (!PORTALS.includes(p)) return '/app';
  if (!(now - Number(saved.at) <= MEMORY_DAYS * 86400000)) return '/app';
  const h = HASH_PORTALS.includes(p) && SAFE_HASH.test(String(saved.h || '')) ? String(saved.h) : '';
  if (p === '/app' && typeof saved.school === 'string' && /^[a-z][a-z0-9-]{2,29}$/.test(saved.school)) return '/app?school=' + saved.school;
  return p + h;
}
// A signed-in visitor who opens the home page or the sign-in address goes to their workspace.
// Public pages such as /pricing stay open. A link from a dashboard, or ?public, also stays.
export function decideRedirect({ path, search = '', hash = '', referrer = '', origin = '', signedIn, saved, now }) {
  if (!signedIn) return { go: false, reason: 'signed out' };
  const p = cleanPath(path);
  if (p !== '/' && p !== '/signin') return { go: false, reason: 'public page stays open' };
  if (/(^|[?&])public(=|&|$)/.test(search) || hash === '#public') return { go: false, reason: 'asked to stay' };
  if (referrer) { try { const u = new URL(referrer); if (u.origin === origin && PORTALS.includes(cleanPath(u.pathname))) return { go: false, reason: 'came from a dashboard link' }; } catch { /* no usable referrer */ } }
  return { go: true, to: workspaceTarget(saved, now) };
}
// What to remember about where the person was. Only known dashboards, and only safe route text.
export function memoryRecord(path, hash, now = Date.now()) {
  const p = cleanPath(path); if (!PORTALS.includes(p)) return null;
  return { p, h: HASH_PORTALS.includes(p) && SAFE_HASH.test(String(hash || '')) ? String(hash) : '', at: now };
}
// A dashboard opened with no page chosen goes back to the last page used there.
export function restoreHash({ path, hash = '', saved, now }) {
  if (hash && hash !== '#') return '';
  const p = cleanPath(path); if (!HASH_PORTALS.includes(p)) return '';
  const t = workspaceTarget(saved, now); const i = t.indexOf('#');
  return i > 0 && cleanPath(t.slice(0, i)) === p ? t.slice(i) : '';
}
// Only a change from signed in to signed out counts. A failed read on a page that never saw a user does nothing.
export const signOutSeen = (before, now) => before === true && now === false;
// Idle sign-out. 0 means never (the owner's choice for the school app). The warning comes 2 minutes early.
export function idlePlan(minutes, elapsedMs) {
  if (!(minutes > 0)) return 'off';
  const limit = minutes * 60000; if (elapsedMs >= limit) return 'sign-out'; return elapsedMs >= limit - 120000 ? 'warn' : 'ok';
}
