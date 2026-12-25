// School app: one Account button at the top right (like a chat app's account menu). It holds the person's name and email,
// the school and role, the plan with its Upgrade button (owner), Devices and sessions, and Sign out. The plan no longer sits as a bar on the page.
const el = (tag, attrs = {}, ...kids) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (v == null || v === false) continue; if (k === 'class') n.className = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v === true ? '' : v); }
  for (const c of kids.flat()) if (c != null && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c)));
  return n;
};
const STYLE = 'body.has-acct #sign-out{display:none!important}'
  + '#acct-btn{position:fixed;top:22px;right:46px;z-index:45;display:flex;align-items:center;gap:10px;padding:6px 16px 6px 6px;border-radius:99px;border:1px solid var(--line,#2a3556);background:rgba(8,13,28,.92);color:var(--ink,#f6f1e4);font:500 .92rem Inter,system-ui,sans-serif;cursor:pointer;width:auto;margin:0}'
  + '#acct-btn:hover{border-color:var(--gold,#c9a24a)}'
  + '.acct-av{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:conic-gradient(from 200deg,#8a6a22,#f3dfa2,#c9a24a,#8a6a22);color:#0a0f1d;font-weight:700;flex:none}'
  + '#acct-menu{position:fixed;top:72px;right:46px;z-index:46;width:min(340px,calc(100vw - 24px));padding:10px;border:1px solid var(--line,#2a3556);border-radius:16px;background:#0c1326;box-shadow:0 30px 80px -20px #000;color:var(--ink,#f6f1e4)}'
  + '#acct-menu .acct-head{display:flex;gap:12px;align-items:center;padding:8px 8px 12px;border-bottom:1px solid var(--line,#2a3556)}'
  + '#acct-menu .acct-head .acct-av{width:42px;height:42px;font-size:1.1rem}'
  + '#acct-menu .acct-name{font-weight:600}#acct-menu .acct-mail,#acct-menu .acct-sub{font-size:.82rem;color:#9ca7c0;word-break:break-all}'
  + '#acct-menu .acct-plan{margin:10px 4px;padding:10px 12px;border:1px solid #c9a24a55;border-radius:12px;background:#c9a24a12}'
  + '#acct-menu .acct-plan b{color:var(--gold2,#d4af37)}#acct-menu .acct-plan button{margin:8px 0 0;width:100%}'
  + '#acct-menu .acct-item{display:block;width:100%;margin:2px 0;padding:10px 12px;border:0;border-radius:10px;background:none;color:inherit;text-align:left;font:inherit;cursor:pointer}'
  + '#acct-menu .acct-item:hover,#acct-menu .acct-item:focus-visible{background:#16264f}#acct-menu .acct-out{color:#f1a3a3;border-top:1px solid var(--line,#2a3556);border-radius:0 0 10px 10px}'
  + '@media (max-width:760px){#acct-btn{top:12px;right:12px;padding:4px}#acct-btn .acct-label{display:none}#acct-menu{top:60px;right:12px}}';
const NAMES = { light: 'AZIZ Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const ROLE = { owner: 'School owner', admin: 'Administrator', principal: 'Principal', teacher: 'Teacher', staff: 'Staff', accountant: 'Accountant', student: 'Student', parent: 'Parent' };

// What the plan box says, from the plan facts the activation code shares (window.__azizPlan).
export function planText(p) {
  if (!p || !p.stage) return null;
  const name = NAMES[p.plan] || (p.plan && p.plan !== 'none' && p.plan !== 'trial' ? p.plan.charAt(0).toUpperCase() + p.plan.slice(1) + ' (older plan)' : '');
  if (p.stage === 'active') return { line: 'Plan: ' + (name || '-'), sub: p.renewsOn ? 'Renews on ' + p.renewsOn : '', button: p.owner ? (p.plan === 'growth' ? 'See plan and extras' : 'Upgrade plan') : '' };
  if (p.stage === 'trial') return { line: 'Free trial', sub: p.daysLeft == null ? '' : p.daysLeft + ' day' + (p.daysLeft === 1 ? '' : 's') + ' left', button: p.owner ? 'Choose a plan' : '' };
  if (p.stage === 'pending') return { line: 'No plan yet', sub: '', button: p.owner ? 'Choose a plan' : '' };
  return { line: 'Read-only', sub: p.stage === 'trial-ended' ? 'The free trial has ended' : 'The school is read-only', button: p.owner ? 'Choose a plan' : '' };
}

export function mountAccountMenu({ user, openDevices }) {
  if (!user) { document.getElementById('acct-btn')?.remove(); document.getElementById('acct-menu')?.remove(); document.body.classList.remove('has-acct'); return; }
  if (!document.getElementById('acct-style')) document.head.append(el('style', { id: 'acct-style' }, STYLE));
  const name = user.displayName || (user.email || 'Account').split('@')[0];
  const initial = (name.trim()[0] || 'A').toUpperCase();
  let btn = document.getElementById('acct-btn');
  if (!btn) {
    btn = el('button', { id: 'acct-btn', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, el('span', { class: 'acct-av' }, initial), el('span', { class: 'acct-label' }, 'Account'));
    document.body.append(btn);
    btn.addEventListener('click', (e) => { e.stopPropagation(); toggle(); });
    document.addEventListener('click', (e) => { const m = document.getElementById('acct-menu'); if (m && !m.contains(e.target)) close(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    document.addEventListener('aziz-plan-info', () => { if (document.getElementById('acct-menu')) { close(); toggle(); } });
  }
  btn.querySelector('.acct-av').textContent = initial;
  document.body.classList.add('has-acct');
  function close() { document.getElementById('acct-menu')?.remove(); btn.setAttribute('aria-expanded', 'false'); }
  function toggle() {
    if (document.getElementById('acct-menu')) { close(); return; }
    const p = window.__azizPlan || null; const pt = planText(p);
    const school = (document.getElementById('school-name')?.textContent || '').trim();
    const role = p && p.role ? (ROLE[p.role] || p.role) : '';
    const item = (label, fn, cls) => el('button', { type: 'button', role: 'menuitem', class: 'acct-item' + (cls ? ' ' + cls : ''), onclick: () => { close(); fn(); } }, label);
    const menu = el('div', { id: 'acct-menu', role: 'menu', 'aria-label': 'Account' },
      el('div', { class: 'acct-head' }, el('span', { class: 'acct-av' }, initial),
        el('div', {}, el('div', { class: 'acct-name' }, name), el('div', { class: 'acct-mail' }, user.email || ''), school || role ? el('div', { class: 'acct-sub' }, [school, role].filter(Boolean).join(' · ')) : null)),
      pt ? el('div', { class: 'acct-plan' }, el('b', {}, pt.line), pt.sub ? el('div', { class: 'acct-sub' }, pt.sub) : null,
        pt.button ? el('button', { type: 'button', onclick: () => { close(); document.dispatchEvent(new CustomEvent('aziz-open-plan')); } }, pt.button) : null) : null,
      p && p.owner && document.getElementById('act-profile-open') ? item('School profile', () => document.getElementById('act-profile-open').click()) : null,
      typeof openDevices === 'function' ? item('Devices and sessions', () => openDevices()) : null,
      item('Sign out', () => document.getElementById('sign-out')?.click(), 'acct-out'));
    document.body.append(menu); btn.setAttribute('aria-expanded', 'true');
    menu.querySelector('button')?.focus();
  }
}
