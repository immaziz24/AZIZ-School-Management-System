// Dashboards (/admin, /tuition, /coaching). 009 remember and restore the last page, 005 follow a sign-out from another tab,
// 008 optional idle sign-out, 010 workspace and account switch menu. No page content is changed except one small button.
import { restoreHash, signOutSeen, idlePlan } from './session-logic.mjs?v=ws3';
import { savedUserExists, loadAuth, readWorkspace, confirmWorkspace, forgetWorkspace } from './session-core.mjs?v=ws3';
import { startSessionPolicy, openDevices } from './session-policy.mjs?v=sp-3';
const IDLE_MINUTES = 0; // 0 = never sign out automatically (the owner's current choice for the school app). Set minutes to switch it on.
const path = location.pathname.replace(/\/+$/, '');
// Restore only a confirmed workspace belonging to this account.
loadAuth().then(({ auth }) => {
  const uid = auth.currentUser?.uid;
  const back = restoreHash({ path, hash: location.hash, saved: readWorkspace(uid) });
  if (back) location.replace(path + back);
  addEventListener('hashchange', () => {
    if (uid && auth.currentUser?.uid === uid && readWorkspace(uid)?.p === path) confirmWorkspace(uid, path);
  });
}).catch(() => {});
// Another tab signed out: leave this one too. Only a change from signed in to signed out counts.
let had; (async () => { had = await savedUserExists(); })();
async function watch() { const now = await savedUserExists(); if (signOutSeen(had, now)) { forgetWorkspace(); location.replace('/app'); return; } if (now) had = true; }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') watch(); }); addEventListener('focus', watch); setInterval(() => { if (document.visibilityState === 'visible') watch(); }, 20000);
// Idle sign-out with a warning two minutes early.
// Phase 02: Remember Me, browser-restart check, enforced idle and absolute expiry, device list.
(async () => { try { const { app, auth } = await loadAuth(); startSessionPolicy({ app, auth, kindFn: () => (path === '/admin' ? 'superadmin' : ['owner', 'admin', 'principal'].includes(String((((window.__azizAccount || {}).inst) || {}).role || '')) ? 'privileged' : 'standard') }); } catch { /* the page still works */ } })();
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
// ---- Phase 10e: account details that fit each kind of user ----
const sigNow = () => String((((typeof window !== 'undefined' && window.__azizAccount) || {}).inst || {}).tenantId || '');
const plainNote = (t) => { const e = document.createElement('div'); e.textContent = t; e.style.cssText = 'padding:6px 10px;opacity:.75;font-size:12px'; return e; };
const plainRow = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.style.cssText = 'display:block;width:100%;text-align:left;margin:4px 0'; b.textContent = label; b.addEventListener('click', fn); return b; };
function accountDetails(user, row, note, close) {
  const A = (typeof window !== 'undefined' && window.__azizAccount) || {}; const inst = A.inst || null; const goTo = A.go; const out = [];
  const line = (k, v) => { if (v === '' || v == null || v === false) return null; const e = document.createElement('div'); e.style.cssText = 'display:flex;justify-content:space-between;gap:12px;padding:4px 10px;font-size:13px'; const a = document.createElement('span'); a.style.opacity = '.7'; a.textContent = k; const b = document.createElement('span'); b.style.cssText = 'text-align:right;word-break:break-word'; b.textContent = String(v); e.append(a, b); return e; };
  const head = (t, sub) => { const e = document.createElement('div'); e.style.cssText = 'padding:8px 10px 4px'; const b = document.createElement('div'); b.style.cssText = 'font-weight:700;font-size:15px'; b.textContent = t; e.append(b); if (sub) { const s = document.createElement('div'); s.style.cssText = 'font-size:12px;opacity:.75'; s.textContent = sub; e.append(s); } return e; };
  const when = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const meta = user.metadata || {}; const pid = ((user.providerData || [])[0] || {}).providerId || ''; const how = pid === 'password' ? 'Email and password' : pid === 'google.com' ? 'Google' : pid;
  const personal = () => [line('Email', user.email || ''), line('Email verified', user.emailVerified ? 'Yes' : 'No'), line('Signs in with', how), line('Account created', when(meta.creationTime)), line('Last sign-in', when(meta.lastSignInTime)), go('Devices and sessions', () => { openDevices(); }), go('Passkeys', () => { import('./passwordless-ui.mjs?v=pk-1').then(async (m) => { const { app, auth } = await loadAuth(); m.openPasskeys(app, auth); }); }), go('Sign-in activity', () => { import('./auth-activity.mjs?v=aa-1').then(async (m) => { const { app } = await loadAuth(); m.openActivity(app, { isAdmin: path === '/admin', tenantId: sigNow(), isOwner: true }); }); })];
  const sep = () => { const e = document.createElement('div'); e.style.cssText = 'height:1px;background:#8884;margin:6px 0'; return e; };
  const go = (label, fn) => row(label, () => { try { close(); } catch { /* menu closes itself */ } fn(); });
  const nameOf = user.displayName || String(user.email || '').split('@')[0];
  if (location.pathname.replace(/\/+$/, '') === '/admin') {
    out.push(head(nameOf, 'Super Admin · platform owner'), line('Access', 'All schools, tuition and coaching accounts'), ...personal(), sep(), go('Dashboard', () => { location.hash = '#/dashboard'; }), go('Security alerts', () => { location.hash = '#/alerts'; }), go('Platform settings', () => { location.hash = '#/settings'; }));
  } else if (inst && inst.role === 'teacher') {
    out.push(head(nameOf, 'Teacher · ' + (inst.name || 'your centre')), line('Centre', inst.name), line('Role', 'Teacher (sees only your own batches and students)'), ...personal());
    if (goTo) out.push(sep(), go('My batches', () => goTo('Batches')), go('Attendance', () => goTo('Attendance')));
  } else if (inst) {
    const p = inst.profile || {}; const lim = inst.limits || {}; const use = inst.usage || {}; const kind = inst.type === 'coaching' ? 'Coaching centre' : 'Tuition';
    const used = use.activeStudents ?? use.students; const stu = typeof lim.activeStudents === 'number' ? (typeof used === 'number' ? used + ' of ' + lim.activeStudents : 'up to ' + lim.activeStudents) : '';
    out.push(head(inst.name || kind, kind + ' · Owner'), line('Owner', p.ownerName || p.fullName || nameOf), line('Mobile', p.mobile), line('Place', p.address || p.locality), line('Plan', /free/i.test(inst.planId || '') || !inst.planId ? 'Free plan' : inst.planId), line('Students', stu), inst.type === 'coaching' && typeof lim.extraTeachers === 'number' ? line('Teachers allowed', lim.extraTeachers) : null, line('Batches allowed', typeof lim.batches === 'number' ? lim.batches : ''), sep(), ...personal());
    if (goTo) { const to = (label, sub) => go(label, () => { try { history.replaceState(null, '', '#Settings/' + sub); } catch { /* the address stays */ } goTo('Settings'); }); out.push(sep(), to('Centre profile', 'profile'), to('Fee settings', 'fees'), to('Account and security', 'account'), to('Data and privacy', 'privacy')); }
  } else out.push(head(nameOf), ...personal());
  return out.filter(Boolean);
}
async function enrichAdmin() {
  const pop = document.querySelector('#menu .pop'); if (!pop || document.getElementById('acct-details')) return;
  try { const { auth } = await loadAuth(); if (auth.authStateReady) await auth.authStateReady(); const user = auth.currentUser; if (!user) return;
    const box = document.createElement('div'); box.id = 'acct-details'; box.style.cssText = 'margin:6px 0'; box.append(...accountDetails(user, plainRow, plainNote, () => {}));
    const who = document.getElementById('who'); if (who && who.parentNode === pop) pop.insertBefore(box, who.nextSibling); else pop.prepend(box); } catch { /* the menu keeps its simple form */ }
}
// Workspace and account menu: a small button at the bottom left.
function install() {
  if (path === '/admin') { enrichAdmin(); return; }
  const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = 'Account'; btn.setAttribute('aria-haspopup', 'true'); btn.setAttribute('aria-expanded', 'false');
  btn.style.cssText = 'position:fixed;left:12px;bottom:12px;z-index:9998;background:#0b1f3a;color:#f3d98b;border:1px solid #b8892b;border-radius:999px;padding:8px 14px;font:600 13px system-ui;cursor:pointer';
  const menu = document.createElement('div'); menu.hidden = true; menu.setAttribute('role', 'menu');
  menu.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:9998;min-width:230px;max-width:90vw;background:#0b1f3a;color:#fff;border:1px solid #b8892b;border-radius:10px;padding:8px;font:14px system-ui;box-shadow:0 8px 30px rgba(0,0,0,.4)';
  const row = (label, fn, href) => { const e = document.createElement(href ? 'a' : 'button'); if (href) e.href = href; else e.type = 'button'; e.textContent = label; e.setAttribute('role', 'menuitem'); e.style.cssText = 'display:block;width:100%;text-align:left;background:none;border:0;color:#fff;padding:9px 10px;border-radius:6px;font:inherit;cursor:pointer;text-decoration:none'; e.addEventListener('mouseenter', () => { e.style.background = '#16335c'; }); e.addEventListener('mouseleave', () => { e.style.background = 'none'; }); if (fn) e.addEventListener('click', fn); return e; };
  const note = (t) => { const e = document.createElement('div'); e.textContent = t; e.style.cssText = 'padding:6px 10px;color:#c9d3e3;font-size:12px'; return e; };
  let loaded = false;
  // Batch 21l: on the tuition and coaching dashboards this button is "Switch": every school, coaching centre and tuition this login belongs to, to move between them.
  // Account details stay in the Account menu (My account and settings), so they are not shown twice.
  const SWITCH = /^\/(tuition|coaching)\/?$/.test(location.pathname);
  if (SWITCH) { btn.textContent = '⇄ Switch'; btn.setAttribute('aria-label', 'Switch workspace'); btn.title = 'Switch to your school, coaching centre or tuition'; }
  const KIND = { school: 'School', family: 'School', tuition: 'Tuition', coaching: 'Coaching centre', admin: 'AZIZ' };
  async function fillSwitch() {
    menu.replaceChildren(note('Loading your workspaces...'));
    try {
      const { app, auth } = await loadAuth(); if (auth.authStateReady) await auth.authStateReady(); if (!auth.currentUser) throw new Error('not signed in');
      const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
      const w = (await httpsCallable(getFunctions(app, 'asia-south1'), 'accountSecurity')({ action: 'workspaces' })).data || {};
      const here = (x) => x.key === location.pathname.replace(/\W/g, '') + ':' + sigNow();
      menu.style.minWidth = '300px'; menu.style.maxHeight = '75vh'; menu.style.overflowY = 'auto'; menu.dataset.sig = sigNow();
      // Batch 21o: cards with an icon, the place, your role there, a "You are here" mark, and invitations on top.
      const mk = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; };
      const ICON = { school: ['🏫', '#1d4ed8'], family: ['🏫', '#1d4ed8'], coaching: ['📚', '#7c3aed'], tuition: ['✏️', '#b8892b'], admin: ['🛡️', '#0f766e'] };
      menu.style.minWidth = '340px'; menu.style.padding = '12px';
      const kids = [];
      const head = mk('div', 'display:flex;justify-content:space-between;align-items:center;padding:2px 4px 10px;border-bottom:1px solid rgba(243,217,139,.25);margin-bottom:10px');
      head.append(mk('div', 'font:700 15px system-ui;color:#f3d98b', 'Switch workspace'), mk('div', 'font:12px system-ui;color:#9fb0c9', (w.workspaces || []).length + ' places'));
      kids.push(head);
      const inv = (w.pending || []).filter((i) => !i.expired).length;
      if (inv) { const b = mk('a', 'display:flex;align-items:center;gap:10px;margin-bottom:10px;padding:10px 12px;border-radius:10px;background:linear-gradient(90deg,#f3d98b,#c99a3b);color:#1a1405;text-decoration:none;font:600 13px system-ui');
        b.href = '/account#notifications'; b.append(mk('span', 'font-size:18px', '✉️'), mk('span', 'flex:1', inv + (inv === 1 ? ' invitation is' : ' invitations are') + ' waiting for you'), mk('span', 'font-weight:800', '›')); kids.push(b); }
      for (const x of w.workspaces || []) {
        const cur = here(x); const [ic, col] = ICON[x.kind] || ['•', '#334155'];
        const card = mk(cur ? 'div' : 'a', 'display:flex;align-items:center;gap:12px;padding:10px 12px;margin:6px 0;border-radius:12px;text-decoration:none;color:#fff;border:1px solid ' + (cur ? '#f3d98b' : 'rgba(255,255,255,.08)') + ';background:' + (cur ? 'rgba(243,217,139,.10)' : 'rgba(255,255,255,.03)') + ';transition:background .15s,transform .15s;cursor:' + (cur ? 'default' : 'pointer'));
        if (!cur) { card.href = x.url; card.setAttribute('role', 'menuitem'); card.addEventListener('mouseenter', () => { card.style.background = 'rgba(255,255,255,.09)'; card.style.transform = 'translateX(2px)'; }); card.addEventListener('mouseleave', () => { card.style.background = 'rgba(255,255,255,.03)'; card.style.transform = ''; }); }
        const badge = mk('div', 'flex:none;width:40px;height:40px;border-radius:12px;display:grid;place-items:center;font-size:20px;background:' + col + '33;border:1px solid ' + col + '88', ic);
        const txt = mk('div', 'flex:1;min-width:0'); txt.append(mk('div', 'font:600 14px system-ui;white-space:nowrap;overflow:hidden;text-overflow:ellipsis', x.name), mk('div', 'font:12px system-ui;color:#9fb0c9;margin-top:2px', (KIND[x.kind] || x.kind) + ' · ' + String(x.roleName || '').replace(/^./, (c) => c.toUpperCase())));
        card.append(badge, txt, cur ? mk('span', 'flex:none;font:700 11px system-ui;color:#1a1405;background:#f3d98b;border-radius:999px;padding:3px 8px', 'You are here') : mk('span', 'flex:none;color:#f3d98b;font:700 18px system-ui', '›'));
        kids.push(card);
      }
      if (!(w.workspaces || []).length) kids.push(note('No other workspaces yet.'));
      const foot = mk('a', 'display:block;text-align:center;margin-top:10px;padding:9px;border-radius:10px;border:1px dashed rgba(243,217,139,.5);color:#f3d98b;text-decoration:none;font:600 13px system-ui', '＋ Join or resign a school or coaching centre'); foot.href = '/account#workspaces'; kids.push(foot);
      menu.replaceChildren(...kids); loaded = true;
    } catch { menu.replaceChildren(note('Could not load. Check the internet.'), row('Close', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); })); loaded = false; }
  }
  async function fill() {
    if (SWITCH) return fillSwitch();
    menu.replaceChildren(note('Loading your workspaces...'));
    try {
      const { app, auth } = await loadAuth(); const user = auth.currentUser; if (!user) throw new Error('not signed in');
      const items = [];
      try { const { getFirestore, doc, getDocFromServer } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js'); const s = await getDocFromServer(doc(getFirestore(app), 'platformAdmins', user.uid)); if (s.exists()) items.push(['Super Admin', '/admin']); } catch { /* not a platform administrator */ }
      try { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'resolveMyInstitutions')({})).data; for (const i of (r && r.institutions) || []) if (i.type === 'tuition' || i.type === 'coaching') items.push([(i.name || 'My') + ' (' + i.type + ')', '/' + i.type]); } catch { /* none */ }
      menu.style.minWidth = '300px'; menu.style.maxHeight = '75vh'; menu.style.overflowY = 'auto'; menu.dataset.sig = sigNow();
      const kids = [...accountDetails(user, row, note, () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); })];
      if (items.length > 1) { kids.push(note('Switch workspace')); for (const [label, href] of items) kids.push(row(label + (href === path ? '  (here)' : ''), null, href)); }
      kids.push(row('Use another account (sign out)', async () => { try { await auth.signOut(); } catch { /* ignore */ } forgetWorkspace(); location.replace('/app'); }));
      menu.replaceChildren(...kids); loaded = true;
    } catch { menu.replaceChildren(note('Could not load. Check the internet.'), row('Close', () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); })); loaded = false; }
  }
  btn.addEventListener('click', () => { const open = menu.hidden; menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); if (open && (!loaded || menu.dataset.sig !== sigNow())) fill(); });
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
