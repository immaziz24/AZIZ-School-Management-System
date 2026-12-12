// Dashboards (/admin, /tuition, /coaching). 009 remember and restore the last page, 005 follow a sign-out from another tab,
// 008 optional idle sign-out, 010 workspace and account switch menu. No page content is changed except one small button.
import { restoreHash, signOutSeen, idlePlan } from './session-logic.mjs';
import { savedUserExists, loadAuth, readWorkspace, rememberWorkspace, forgetWorkspace } from './session-core.mjs';
const IDLE_MINUTES = 0; // 0 = never sign out automatically (the owner's current choice for the school app). Set minutes to switch it on.
const path = location.pathname.replace(/\/+$/, '');
const back = restoreHash({ path, hash: location.hash, saved: readWorkspace() });
if (back) location.replace(path + back);
rememberWorkspace(); addEventListener('hashchange', rememberWorkspace); addEventListener('pagehide', rememberWorkspace);
// Another tab signed out: leave this one too. Only a change from signed in to signed out counts.
let had; (async () => { had = await savedUserExists(); })();
async function watch() { const now = await savedUserExists(); if (signOutSeen(had, now)) { forgetWorkspace(); location.replace('/app'); return; } if (now) had = true; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') watch(); }); addEventListener('focus', watch); setInterval(() => { if (document.visibilityState === 'visible') watch(); }, 20000);
// Idle sign-out with a warning two minutes early.
if (IDLE_MINUTES > 0) {
  let last = Date.now(); let bar;
  const bump = () => { last = Date.now(); if (bar) { bar.remove(); bar = null; } };
  for (const ev of ['click', 'keydown', 'pointerdown', 'touchstart', 'scroll']) document.addEventListener(ev, bump, { passive: true });
  setInterval(async () => {
    const plan = idlePlan(IDLE_MINUTES, Date.now() - last);
    if (plan === 'warn' && !bar) { bar = document.createElement('div'); bar.setAttribute('role', 'alert'); bar.textContent = 'You will be signed out in 2 minutes because the page has not been used. Click anywhere to stay signed in.'; bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#b8892b;color:#0b1f3a;padding:10px;text-align:center;font:600 14px system-ui'; document.body.append(bar); }
    if (plan === 'sign-out') { try { const { auth, m } = await loadAuth(); await m.signOut(auth); } catch { /* ignore */ } forgetWorkspace(); location.replace('/app'); }
  }, 15000);
}
// Workspace and account menu: a small button at the bottom left.
function install() {
  const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Account'; btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
  btn.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9998;background:#0b1f3a;color:#f3d98b;border:1px solid #b8892b;border-radius:999px;padding:8px 14px;font:600 13px system-ui;cursor:pointer';
  const menu = document.createElement('div'); menu.hidden = true; menu.setAttribute('role', 'menu');
  menu.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:9998;min-width:230px;max-width:90vw;background:#0b1f3a;color:#fff;border:1px solid #b8892b;border-radius:10px;padding:8px;font:14px system-ui;box-shadow:0 8px 30px rgba(0,0,0,.4)';
  const row = (label, fn, href) => { const e = document.createElement(href ? 'a' : 'button'); if (href) e.href = href; else e.type = 'button'; e.textContent = label; e.setAttribute('role', 'menuitem'); e.style.cssText = 'display:block;width:100%;text-align:left;background:none;border:0;color:#fff;padding:9px 10px;border-radius:6px;font:inherit;cursor:pointer;text-decoration:none'; e.addEventListener('mouseenter', () => { e.style.background = '#16335c'; }); e.addEventListener('mouseleave', () => { e.style.background = 'none'; }); if (fn) e.addEventListener('click', fn); return e; };
  const note = (t) => { const e = document.createElement('div'); e.textContent = t; e.style.cssText = 'padding:6px 10px;color:#c9d3e3;font-size:12px'; return e; };
  let loaded = false;
  async function fill() {
    menu.replaceChildren(note('Loading your workspaces...'));
    try {
      const { app, auth } = await loadAuth(); const user = auth.currentUser; if (!user) throw new Error('not signed in');
      const items = [];
      try { const { getFirestore, doc, getDocFromServer } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js'); const s = await getDocFromServer(doc(getFirestore(app), 'platformAdmins', user.uid)); if (s.exists()) items.push(['Super Admin', '/admin']); } catch { /* not a platform administrator */ }
      try { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'resolveMyInstitutions')({})).data; for (const i of (r && r.institutions) || []) if (i.type === 'tuition' || i.type === 'coaching') items.push([(i.name || 'My') + ' (' + i.type + ')', '/' + i.type]); } catch { /* none */ }
      const kids = [note('Signed in as ' + (user.email || 'this account'))];
      if (items.length > 1) { kids.push(note('Switch workspace')); for (const [label, href] of items) kids.push(row(label + (href === path ? '  (here)' : ''), null, href)); }
      kids.push(row('Use another account (sign out)', async () => { try { await auth.signOut(); } catch { /* ignore */ } forgetWorkspace(); location.replace('/app'); }));
      menu.replaceChildren(...kids); loaded = true;
    } catch { menu.replaceChildren(note('Could not load. Check the internet.'), row('Close', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); })); loaded = false; }
  }
  btn.addEventListener('click', () => { const open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open && !loaded) fill(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); btn.focus(); } });
  document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target) && e.target !== btn) { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); } });
  document.body.append(btn, menu);
  // Phase 10c: on the tuition and coaching dashboards the button lives in the top bar, between Home and Sign out (the bar is redrawn on every page change, so it is put back each time).
  if (/^\/(tuition|coaching)\/?$/.test(location.pathname)) {
    const floating = btn.style.cssText; menu.style.left = 'auto'; menu.style.bottom = 'auto'; menu.style.right = '12px'; menu.style.top = '72px';
    const dock = () => { const bar = document.querySelector('.bar-actions'); if (bar && bar.lastElementChild && btn.parentNode !== bar) { btn.style.cssText = ''; bar.insertBefore(btn, bar.lastElementChild); } else if (!bar && btn.parentNode !== document.body && !btn.isConnected) { btn.style.cssText = floating; document.body.append(btn); } };
    new MutationObserver(dock).observe(document.body, { childList: true, subtree: true }); dock();
  }
}
const start = () => savedUserExists().then((has) => { if (has) install(); }); // the button shows only when someone is signed in
if (document.body) start(); else addEventListener('DOMContentLoaded', start);
