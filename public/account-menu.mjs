// AZIZ Account Centre: the one account menu for every signed-in shell (school app, tuition, coaching, teacher, Super Admin).
// The trigger shows the avatar, display name, active role and a chevron (ACC design rule); on narrow screens only the avatar shows,
// with the name kept for screen readers. Sign out lives inside the menu. Escape and clicking outside close it and focus returns to
// the trigger; the menu flips to stay on screen. Links go to the Account Centre (/account) sections.
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const STYLE = 'body.has-acct #sign-out{display:none!important}'
  + '#acct-btn{display:flex;align-items:center;gap:10px;padding:5px 14px 5px 5px;border-radius:99px;border:1px solid var(--line,#2a3556);background:rgba(8,13,28,.92);color:var(--ink,#f4f0e6);font:500 .92rem Inter,system-ui,sans-serif;cursor:pointer;width:auto;margin:0;max-width:220px;min-height:44px}'
  + '#acct-btn.fixed{position:fixed;top:22px;right:46px;z-index:45}'
  + '#acct-btn:hover{border-color:var(--gold,#c9a24a)}#acct-btn:focus-visible{outline:3px solid #d7b66c;outline-offset:2px}'
  + '#acct-btn .acct-who{display:flex;flex-direction:column;align-items:flex-start;line-height:1.15;min-width:0}#acct-btn .acct-nm{font-weight:600;white-space:nowrap}'
  + '#acct-btn .acct-rl{font-size:.74rem;color:#a7aebd;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:170px}#acct-btn .acct-chev{opacity:.8}'
  + '.acct-av{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:conic-gradient(from 200deg,#c9a24a,#f3dfa2,#d7b66c,#c9a24a);color:#0a0f1d;font-weight:700;flex:none;overflow:hidden}.acct-av img{width:100%;height:100%;object-fit:cover}'
  + '#acct-menu{position:fixed;z-index:1000;width:min(340px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;padding:10px;border:1px solid var(--line,#2a3556);border-radius:16px;background:#0c1326;box-shadow:0 30px 80px -20px #000;color:#f4f0e6;text-align:left}'
  + '#acct-menu .acct-head{display:flex;gap:12px;align-items:center;padding:8px 8px 12px;border-bottom:1px solid #2a3556}#acct-menu .acct-head .acct-av{width:44px;height:44px;font-size:1.1rem}'
  + '#acct-menu .acct-name{font-weight:600}#acct-menu .acct-mail,#acct-menu .acct-sub{font-size:.82rem;color:#a7aebd;word-break:break-all}'
  + '#acct-menu .acct-plan{margin:10px 4px;padding:10px 12px;border:1px solid #c9a24a55;border-radius:12px;background:#c9a24a12}#acct-menu .acct-plan b{color:#d7b66c}#acct-menu .acct-plan button{margin:8px 0 0;width:100%}'
  + '#acct-menu .acct-item{display:block;width:100%;margin:2px 0;padding:10px 12px;border:0;border-radius:10px;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer;text-decoration:none;min-height:40px;box-sizing:border-box}'
  + '#acct-menu .acct-item:hover,#acct-menu .acct-item:focus-visible{background:#16264f;outline:none}#acct-menu .acct-item:focus-visible{box-shadow:inset 0 0 0 2px #d7b66c}'
  + '#acct-menu .acct-out{color:#f1a3a3;border-top:1px solid #2a3556;border-radius:0 0 10px 10px}'
  + '@media (max-width:760px){#acct-btn.fixed{top:12px;right:12px}#acct-btn{padding:4px}#acct-btn .acct-who,#acct-btn .acct-chev{display:none}}';
const NAMES = { light: 'AZIZ Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const ROLE = { owner: 'School owner', admin: 'Administrator', principal: 'Principal', teacher: 'Teacher', staff: 'Staff', accountant: 'Fee office', office: 'Admission office', student: 'Student', parent: 'Parent' };
const goodPic = (u) => typeof u === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(u) && u.length < 200000;
const cachedAvatar = () => { try { const v = localStorage.getItem('aziz.avatar'); return goodPic(v) ? v : ''; } catch { return ''; } };

// What the plan box says, from the plan facts the activation code shares (window.__azizPlan).
export function planText(p) {
  if (!p || !p.stage) return null;
  const name = NAMES[p.plan] || (p.plan && p.plan !== 'none' && p.plan !== 'trial' ? p.plan.charAt(0).toUpperCase() + p.plan.slice(1) + ' (older plan)' : '');
  if (p.stage === 'active') return { line: 'Plan: ' + (name || '-'), sub: p.renewsOn ? 'Renews on ' + p.renewsOn : '', button: p.owner ? (p.plan === 'growth' ? 'See plan and extras' : 'Upgrade plan') : '' };
  if (p.stage === 'trial') return { line: 'Free trial', sub: p.daysLeft == null ? '' : p.daysLeft + ' day' + (p.daysLeft === 1 ? '' : 's') + ' left', button: p.owner ? 'Choose a plan' : '' };
  if (p.stage === 'pending') return { line: 'No plan yet', sub: '', button: p.owner ? 'Choose a plan' : '' };
  return { line: 'Read-only', sub: p.stage === 'trial-ended' ? 'The free trial has ended' : 'The school is read-only', button: p.owner ? 'Choose a plan' : '' };
}
// Where the menu goes: under the trigger, flipped left or up so it never runs off the screen (collision-aware positioning).
// Account Centre ACC094: before signing out, the phone-notification address of THIS device is removed (if it has one), so a
// signed-out phone gets nothing. It waits at most 1.5 seconds; signing out never depends on it.
async function forgetThisPhone() {
  let token = ''; try { token = localStorage.getItem('aziz.pushToken') || ''; } catch { token = ''; }
  if (!token) return;
  try {
    const run = (async () => { const { app } = await import('./firebase-client.mjs'); const f = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
      await f.httpsCallable(f.getFunctions(app, 'asia-south1'), 'accountBilling')({ action: 'pushForget', token }); try { localStorage.removeItem('aziz.pushToken'); } catch { /* storage off */ } })();
    await Promise.race([run, new Promise((r) => setTimeout(r, 1500))]);
  } catch { /* signing out goes on */ }
}
export function placeMenu(btn, menuW, menuH, vw, vh) {
  const left = Math.max(12, Math.min(btn.right - menuW, vw - menuW - 12));
  const below = btn.bottom + 8; const top = below + menuH > vh - 12 && btn.top - 8 - menuH > 12 ? btn.top - 8 - menuH : Math.min(below, Math.max(12, vh - menuH - 12));
  return { left: Math.round(left), top: Math.round(top) };
}

// opts: user (Firebase user), role (label), anchor (element to put the trigger after; none = fixed top right), signOut (function),
// openDevices (function), plan (true = show the school plan box from window.__azizPlan), upgrade (function for a tuition/coaching plan page)
export function mountAccountMenu(opts) {
  const { user } = opts || {};
  if (!user) { document.getElementById('acct-btn')?.remove(); document.getElementById('acct-menu')?.remove(); document.body.classList.remove('has-acct'); return; }
  if (!document.getElementById('acct-style')) document.head.append(el('style', { id: 'acct-style' }, STYLE));
  const name = user.displayName || (user.email || 'Account').split('@')[0];
  const initial = (name.trim()[0] || 'A').toUpperCase();
  const role = () => opts.role || (window.__azizPlan && window.__azizPlan.role ? ROLE[window.__azizPlan.role] || window.__azizPlan.role : '');
  const avatar = (big) => { const pic = cachedAvatar(); return el('span', { class: 'acct-av', 'aria-hidden': 'true' }, pic ? el('img', { src: pic, alt: '' }) : initial); };
  document.getElementById('acct-btn')?.remove();
  // The button says Account (with the role under it); the person's name is inside the menu and in the label for screen readers.
  const btn = el('button', { id: 'acct-btn', type: 'button', class: opts.anchor ? '' : 'fixed', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': 'Account menu for ' + name + (role() ? ', ' + role() : '') },
    avatar(), el('span', { class: 'acct-who' }, el('span', { class: 'acct-nm' }, 'Account'), el('span', { class: 'acct-rl' }, role() || 'Settings')), el('span', { class: 'acct-chev', 'aria-hidden': 'true' }, '▾'));
  if (opts.anchor) opts.anchor.after(btn); else document.body.append(btn);
  document.body.classList.add('has-acct');
  const close = (refocus) => { const m = document.getElementById('acct-menu'); if (!m) return; m.remove(); btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); };
  const go = (hash) => () => { close(); location.href = '/account' + (hash ? '#' + hash : ''); };
  function open() {
    const p = opts.plan ? window.__azizPlan || null : null; const pt = planText(p);
    const school = opts.plan ? (document.getElementById('school-name')?.textContent || '').trim() : (opts.place || '');
    const item = (label, fn, cls) => el('button', { type: 'button', role: 'menuitem', class: 'acct-item' + (cls ? ' ' + cls : ''), onclick: () => fn() }, label);
    const menu = el('div', { id: 'acct-menu', role: 'menu', 'aria-label': 'Account' },
      el('div', { class: 'acct-head' }, avatar(true), el('div', {}, el('div', { class: 'acct-name' }, name), el('div', { class: 'acct-mail' }, user.email || ''), school || role() ? el('div', { class: 'acct-sub' }, [school, role()].filter(Boolean).join(' · ')) : null)),
      pt ? el('div', { class: 'acct-plan' }, el('b', {}, pt.line), pt.sub ? el('div', { class: 'acct-sub' }, pt.sub) : null,
        pt.button ? el('button', { type: 'button', onclick: () => { close(); document.dispatchEvent(new CustomEvent('aziz-open-plan')); } }, pt.button) : null) : null,
      item('My account and settings', go('profile')),
      item('Switch workspace', go('workspaces')),
      item('My teaching places (join or resign)', go('workspaces')), // Batch 21l: Workspaces lists your places with Resign and the invitations waiting for you
      !pt && typeof opts.upgrade === 'function' ? item('My subscription', () => { close(); opts.upgrade(); }) : null,
      p && p.owner && document.getElementById('act-profile-open') ? item('School profile', () => { close(); document.getElementById('act-profile-open').click(); }) : null,
      item('Security', go('security')),
      typeof opts.openDevices === 'function' ? item('Devices and sessions', () => { close(); opts.openDevices(); }) : null,
      item('Notifications', go('notifications')),
      item('AZIZ One app', go('aziz-one')),
      item('Help and support', go('help')),
      item('Sign out', async () => { close(); await forgetThisPhone(); if (typeof opts.signOut === 'function') opts.signOut(); else document.getElementById('sign-out')?.click(); }, 'acct-out'));
    document.body.append(menu); btn.setAttribute('aria-expanded', 'true');
    const r = btn.getBoundingClientRect(); const pos = placeMenu(r, menu.offsetWidth || 340, menu.offsetHeight || 420, innerWidth, innerHeight);
    menu.style.left = pos.left + 'px'; menu.style.top = pos.top + 'px';
    const items = () => [...menu.querySelectorAll('button')];
    items()[0]?.focus();
    menu.addEventListener('keydown', (e) => {
      const list = items(); const at = list.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); list[(at + 1) % list.length].focus(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); list[(at - 1 + list.length) % list.length].focus(); }
      if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
      if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
      if (e.key === 'Tab' && !e.shiftKey && at === list.length - 1) close();
    });
  }
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (document.getElementById('acct-menu')) close(true); else open(); });
  if (!window.__azizAcctWired) {
    window.__azizAcctWired = true;
    document.addEventListener('click', (e) => { const m = document.getElementById('acct-menu'); const b = document.getElementById('acct-btn'); if (m && !m.contains(e.target) && !(b && b.contains(e.target))) { m.remove(); b?.setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.getElementById('acct-menu')) { document.getElementById('acct-menu').remove(); const b = document.getElementById('acct-btn'); b?.setAttribute('aria-expanded', 'false'); b?.focus(); } });
    addEventListener('resize', () => { document.getElementById('acct-menu')?.remove(); document.getElementById('acct-btn')?.setAttribute('aria-expanded', 'false'); });
  }
  document.addEventListener('aziz-plan-info', () => { const rl = btn.querySelector('.acct-rl'); if (rl) rl.textContent = role() || 'Settings'; });
  return btn;
}
