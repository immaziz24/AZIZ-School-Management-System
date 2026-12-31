// Batch 8 (24 Dec 2026): the universal teacher's account switch. One login, many places: the teacher's own panel, their tuition
// account, coaching centres, and every school that took them by AZIZ ID. The bar shows where the person is now (the school's name in a school)
// and lists the other places. A school chosen from the list is opened through teacherWorkspaceOpen, which switches the school login on.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';

const call = async (name, data) => (await httpsCallable(getFunctions(app, 'asia-south1'), name, { timeout: 30000 })(data || {})).data;
const ICON = { teacher: '🧑‍🏫', tuition: '📘', coaching: '🏫', school: '🎓', exam: '📝', add: '➕' };
const KIND = { teacher: 'Teacher panel', tuition: 'Tuition', coaching: 'Coaching', school: 'School', exam: 'Exam Hub', add: 'Coaching Centre or Exam Hub' }; // Mark 02 (W013)
const STYLE = '#ws-bar{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin:10px 0;padding:10px 14px;border:1px solid #c9a227;border-radius:14px;background:rgba(201,162,39,.1);color:#f3e2a8;position:relative}'
  + '#ws-bar b{color:#e8c766}#ws-bar .ws-btn{width:auto;margin-left:auto}#ws-menu{position:absolute;right:10px;top:calc(100% + 6px);z-index:60;min-width:280px;max-width:92vw;background:#0d1426;border:1px solid #c9a227;border-radius:14px;padding:8px;box-shadow:0 14px 40px rgba(0,0,0,.5)}'
  + '#ws-menu button{display:flex;gap:10px;align-items:center;width:100%;text-align:left;background:transparent;border:0;border-radius:10px;padding:10px;color:#e9e4d6;cursor:pointer}#ws-menu button:hover,#ws-menu button:focus{background:rgba(201,162,39,.15)}'
  + '#ws-menu .ws-cur{outline:1px solid #3ecf8e}#ws-menu small{opacity:.7;display:block}#ws-msg{width:100%;font-size:.85rem}'
  + '#ws-bar.ws-dock{display:inline-block;margin:0;padding:0;border:0;background:none}#ws-bar.ws-dock #ws-menu{right:0;top:calc(100% + 8px);text-align:left}#ws-bar.ws-dock #ws-msg{position:absolute;right:0;top:calc(100% + 4px);margin:0;white-space:nowrap;color:#f3e2a8}#ws-bar.ws-dock #ws-msg:empty{display:none}'
  + '#ws-bar.ws-fixed{position:fixed;z-index:46}#ws-bar.ws-fixed .ws-btn{min-height:44px;padding:0 16px;border-radius:99px;border:1px solid var(--line,#2a3556);background:rgba(8,13,28,.92);color:var(--ink,#f4f0e6);font:600 .92rem Inter,system-ui,sans-serif;cursor:pointer;margin:0}#ws-bar.ws-fixed .ws-btn:hover{border-color:var(--gold,#c9a24a)}'
  + '@media (min-width:761px){body.signed-in.ws-docked main>h1{padding-right:640px}}@media (max-width:760px){#ws-bar.ws-fixed .ws-btn{min-height:40px;min-width:40px;padding:0;font-size:1.1rem}}';
const el = (tag, attrs = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) n.addEventListener(k.slice(2), v); else if (v !== null && v !== undefined && v !== false) n.setAttribute(k, v); } n.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false && x !== '')); return n; };

// current: { kind: 'school' | 'teacher' | 'tuition' | 'coaching', id, name?, role? }. anchor: the element the bar goes before. always: show even with one place.
// Batch 21p: dock (a CSS selector) puts only the 'Switch account' button and its list into that header, with no bar above the page.
export async function mountWorkspaceSwitch({ current, anchor, always = false, dock = '' }) {
  let items = [];
  try { items = (await call('myWorkspaces')).items || []; } catch { items = []; }
  const isCur = (w) => w.kind === current.kind && (current.kind === 'teacher' || w.id === current.id || (current.kind !== 'school' && w.kind === current.kind && !current.id));
  const here = items.find(isCur);
  if (!always && !dock && items.length < 2) return null;
  if (!document.getElementById('ws-style')) document.head.append(el('style', { id: 'ws-style' }, STYLE));
  document.getElementById('ws-bar')?.remove();
  const name = (here && here.name) || current.name || KIND[current.kind];
  const msg = el('p', { id: 'ws-msg', role: 'status' });
  const go = async (w) => {
    msg.textContent = 'Opening ' + w.name + '.';
    try { const url = w.open ? (await call('teacherWorkspaceOpen', { scopeId: w.id })).url : w.url; if (url) location.assign(url); }
    catch (e) { msg.textContent = (e && e.message ? e.message.replace(/^.*?: /, '') : 'Could not open it. Try again.'); }
  };
  const menu = el('div', { id: 'ws-menu', role: 'menu', hidden: true }, ...items.map((w) => el('button', { type: 'button', role: 'menuitem', class: isCur(w) ? 'ws-cur' : null, onclick: () => { menu.hidden = true; if (!isCur(w)) go(w); } },
    el('span', { 'aria-hidden': 'true' }, ICON[w.kind] || '•'), el('span', {}, w.name, el('small', {}, KIND[w.kind] + (w.role ? ' · ' + w.role : '') + (isCur(w) ? ' · you are here' : ''))))));
  const btn = el('button', { type: 'button', class: 'ws-btn', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => { menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button')?.focus(); } }, 'Switch account ▾');
  // Batch 21q: in the school app the Account button is fixed at the top right, so "Switch account" sits fixed just left of it, and the clock moves left to make room.
  if (dock === 'beside-account') {
    const bar = el('span', { id: 'ws-bar', class: 'ws-dock ws-fixed' }, btn, menu, msg); document.body.append(bar); document.body.classList.add('ws-docked');
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; btn.focus(); } });
    document.addEventListener('click', (e) => { if (!bar.contains(e.target)) menu.hidden = true; });
    btn.setAttribute('aria-label', 'Switch account');
    const place = () => { btn.textContent = innerWidth <= 760 ? '⇄' : 'Switch account ▾'; const a = document.getElementById('acct-btn'); if (!a) { bar.style.visibility = 'hidden'; return; } const r = a.getBoundingClientRect(); bar.style.visibility = '';
      bar.style.top = Math.round(r.top + (r.height - btn.offsetHeight) / 2) + 'px'; bar.style.right = Math.round(innerWidth - r.left + 10) + 'px';
      const c = document.getElementById('clock'); if (c && getComputedStyle(c).display !== 'none') c.style.right = Math.round(innerWidth - bar.getBoundingClientRect().left + 14) + 'px'; };
    addEventListener('resize', place); new MutationObserver(place).observe(document.body, { childList: true }); place(); setTimeout(place, 400); setTimeout(place, 1500);
    return bar;
  }
  if (dock) {
    const bar = el('span', { id: 'ws-bar', class: 'ws-dock' }, btn, menu, msg);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; btn.focus(); } });
    document.addEventListener('click', (e) => { if (!bar.contains(e.target)) menu.hidden = true; });
    // the header is drawn again on every page change, so the button is put back each time, just before the Account menu
    const put = () => { const h = document.querySelector(dock); if (h && bar.parentNode !== h) h.insertBefore(bar, h.lastElementChild); };
    new MutationObserver(put).observe(document.body, { childList: true, subtree: true }); put();
    return bar;
  }
  const bar = el('div', { id: 'ws-bar' }, el('span', { 'aria-hidden': 'true' }, ICON[current.kind] || '•'),
    el('span', {}, current.kind === 'school' && current.role === 'teacher' ? 'Teaching at: ' : 'You are in: ', el('b', {}, name), current.role && current.kind === 'school' ? ' (' + current.role + ')' : ''),
    items.length > 1 ? btn : null, menu, msg);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { menu.hidden = true; btn.focus(); } });
  document.addEventListener('click', (e) => { if (!bar.contains(e.target)) menu.hidden = true; });
  if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(bar, anchor); else document.body.prepend(bar);
  return bar;
}
