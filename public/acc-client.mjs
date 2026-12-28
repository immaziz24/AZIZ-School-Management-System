// Access Control PDF 05, SA-M05 (ACC124, ACC143, ACC157, ACC159): the school and coaching apps' copy of their resolved answer.
// - Emergency blocks (Super Admin, Feature states, "Block now") apply at once in every mode: a paused screen shows its notice and its forms
//   are switched off; a switched-off screen is hidden.
// - Once the owner switches enforcement on at release, every screen follows the server's answer: screens the person may not use are hidden,
//   look-only screens get their forms switched off, and a screen an approved exception opens is shown even above the plan.
// - While enforcement is off and nothing is blocked, this only asks the server (two reads) and changes nothing.
// The server and the database rules still check every request, so this copy can never widen access: it only decides what is shown.
import { app } from './firebase-client.mjs';
import { getFunctions, httpsCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
const CLIENT = { app: 'web', version: 1 };
const READS = ['view', 'print', 'export'];
let last = null; let blocks = [];
const styleOnce = () => { if (document.getElementById('acc-style')) return; const s = document.createElement('style'); s.id = 'acc-style';
  s.textContent = '[data-acc-off]{display:none!important}.acc-note{background:#5a3d00;color:#fff;border-radius:8px;padding:.6rem .9rem;margin:.4rem 0 .8rem;font-weight:600}'; document.head.append(s); };

export async function accPing(institutionId) {
  if (typeof institutionId !== 'string' || !institutionId) return null;
  let known = ''; try { const s = JSON.parse(sessionStorage.getItem('aziz-acc') || 'null'); if (s && s.id === institutionId) { known = s.version || ''; last = s.answer || null; blocks = (last && last.blocks) || []; } } catch { /* storage blocked */ }
  try {
    const r = (await httpsCallable(getFunctions(app, 'asia-south1'), 'accEffective')({ institutionId, client: CLIENT, knownVersion: known, ping: !known })).data;
    if (r.updateRequired) return { updateRequired: true };
    if (r.mode === 'off' && !r.features) { last = null; blocks = []; try { sessionStorage.removeItem('aziz-acc'); } catch { /* ok */ } return { mode: 'off' }; }
    if (!r.unchanged) { last = r; blocks = r.blocks || []; try { sessionStorage.setItem('aziz-acc', JSON.stringify({ id: institutionId, version: r.version, answer: r })); } catch { /* ok */ } }
    return last;
  } catch { return null; } // never blocks the app
}
export const accActive = () => blocks.length > 0 || !!(last && last.mode === 'on');
export const accFeatures = () => (last && last.mode === 'on' ? last.features : null); // null = use today's screens

// What a screen key may do: 'off' (hide), 'look' (forms off, with a notice) or 'ok'.
export function accLevel(key) {
  const b = blocks.find((x) => x.key === key); if (b) return { level: b.state === 'maintenance' ? 'look' : 'off', notice: b.notice };
  if (last && last.mode === 'on' && last.keys) {
    const id = Object.keys(last.keys).find((i) => last.keys[i] === key); if (!id) return { level: 'ok' };
    const acts = last.features[id]; if (!acts) return { level: 'off', notice: '' };
    return acts.some((a) => !READS.includes(a)) ? { level: 'ok', opened: true } : { level: 'look', notice: 'You can look at this, but not change it.' };
  }
  return { level: 'ok' };
}
export const accAllows = (key) => accLevel(key).level !== 'off';

// Switch a container's forms off (look only) or back on. Only controls this module switched off are switched back on.
const offAll = (el) => { for (const c of el.querySelectorAll('form input, form select, form textarea, form button')) if (!c.disabled) { c.disabled = true; c.setAttribute('data-acc-disabled', ''); } };
function lookOnly(el, on, notice) {
  let note = el.querySelector(':scope > .acc-note');
  if (!on) { if (note) note.remove(); if (el.__accObs) { el.__accObs.disconnect(); el.__accObs = null; } for (const c of el.querySelectorAll('[data-acc-disabled]')) { c.disabled = false; c.removeAttribute('data-acc-disabled'); } return; }
  if (!note) { note = document.createElement('div'); note.className = 'acc-note'; note.setAttribute('role', 'status'); el.prepend(note); } note.textContent = notice || 'Paused for now: you can look, but not change.';
  offAll(el);
  // Screens fill in their forms after they open: anything added later is switched off too, for as long as the screen stays paused.
  if (!el.__accObs && typeof MutationObserver === 'function') { el.__accObs = new MutationObserver(() => offAll(el)); el.__accObs.observe(el, { childList: true, subtree: true }); }
}
// School app: each screen is a <section id="<key>">. Runs after the plan lock (plan-modules.mjs), so it can only hide more, or show a screen
// that the server's answer opens (an approved exception) once enforcement is on.
export function accApply(root = document) {
  styleOnce();
  for (const s of root.querySelectorAll('[data-acc-off]')) s.removeAttribute('data-acc-off');
  for (const s of root.querySelectorAll('[data-acc-unlocked]')) { s.setAttribute('data-plan-lock', s.getAttribute('data-acc-unlocked')); s.removeAttribute('data-acc-unlocked'); } // the plan lock this lifted comes back
  for (const s of root.querySelectorAll('[data-acc-look]')) { s.removeAttribute('data-acc-look'); lookOnly(s, false); }
  if (!accActive()) return 0;
  const keys = new Set([...blocks.map((b) => b.key), ...(last && last.mode === 'on' && last.keys ? Object.values(last.keys) : [])]); let n = 0;
  for (const key of keys) {
    const sec = root.getElementById ? root.getElementById(key) : null; if (!sec) continue; const lv = accLevel(key);
    if (lv.level === 'off') { sec.setAttribute('data-acc-off', ''); n += 1; }
    else { if (lv.opened && sec.hasAttribute('data-plan-lock')) { sec.setAttribute('data-acc-unlocked', sec.getAttribute('data-plan-lock')); sec.removeAttribute('data-plan-lock'); } if (lv.level === 'look') { sec.setAttribute('data-acc-look', ''); lookOnly(sec, true, lv.notice); n += 1; } }
  }
  return n;
}
// Coaching app: the page body for one section (Dashboard, Batches, ...): look-only sections get the notice and their forms switched off.
export function accApplySection(body, key) { styleOnce(); const lv = accLevel(key); lookOnly(body, lv.level === 'look', lv.notice); return lv.level; }
