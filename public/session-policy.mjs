// Browser session rules (Authentication Phase 02). Sign-in stays in Firebase's own browser storage (no server cookies are mixed in).
// This file adds: Remember Me, a browser-restart check, idle and absolute expiry that really sign the person out, a device list, and a clean-up on sign-out.
import { WARN_MS, REASONS, sessionState, rememberUntil, kindFromClaims, stricter, AUTO_SIGN_OUT } from './session-policy-logic.mjs?v=sp-3';
const K = { want: 'aziz.rememberWant', rem: 'aziz.remember', start: 'aziz.sessionStart', active: 'aziz.lastActive', dev: 'aziz.deviceId', reason: 'aziz.signedOutReason' };
const WIPE = ['aziz.lastWorkspace', K.rem, K.start, K.active, K.dev];
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* storage blocked */ } } };
const liveOn = () => { try { document.cookie = 'aziz_live=1; path=/; SameSite=Lax' + (location.protocol === 'https:' ? '; Secure' : ''); } catch { /* cookies blocked */ } };
const liveYes = () => /(?:^|;\s*)aziz_live=1/.test(document.cookie || '');
const liveOff = () => { try { document.cookie = 'aziz_live=; path=/; max-age=0'; } catch { /* cookies blocked */ } };
// With automatic sign-out off, an old idle/time-limit note left in the browser is not shown (only a sign-out from another device is).
export const reasonText = () => { const r = ls.get(K.reason); ls.del(K.reason); if (!AUTO_SIGN_OUT && r !== 'revoked') return ''; return REASONS[r] || ''; };
// The "Keep me signed in" tick box. Off every time the page opens, so a shared computer is safe by default.
export function rememberBox() {
  if (!AUTO_SIGN_OUT) { ls.set(K.want, '1'); const none = document.createElement('span'); none.hidden = true; return none; } // everyone stays signed in until they sign out
  ls.set(K.want, '0');
  const box = document.createElement('input'); box.type = 'checkbox'; box.id = 'keep-signed-in';
  box.addEventListener('change', () => ls.set(K.want, box.checked ? '1' : '0'));
  const l = document.createElement('label'); l.style.cssText = 'display:flex;gap:8px;align-items:center;margin:8px 0;font-size:14px';
  const t = document.createElement('span'); t.textContent = 'Keep me signed in on this device (personal devices only)'; l.append(box, t); return l;
}
let started = false; let ctx = null;
async function callable(name, data) { const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js'); const r = await httpsCallable(getFunctions(ctx.app, 'asia-south1'), name)(data || {}); return r.data || {}; }
function deviceLabel() { const u = navigator.userAgent || ''; const b = /Edg\//.test(u) ? 'Edge' : /OPR\//.test(u) ? 'Opera' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Browser'; const o = /Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iPhone or iPad' : /Mac OS/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'device'; return b + ' on ' + o; }
function deviceId() { let id = ls.get(K.dev); if (!id || !/^[a-z0-9]{16,40}$/.test(id)) { const a = new Uint8Array(12); crypto.getRandomValues(a); id = [...a].map((x) => x.toString(36).padStart(2, '0')).join('').slice(0, 24); ls.set(K.dev, id); } return id; }
export async function startSessionPolicy({ app, auth, kindFn }) {
  if (started || window.__azizPolicy) return; started = true; window.__azizPolicy = true;
  const m = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js'); ctx = { app, auth, m }; let had = false; let claimKind = 'standard'; let bar = null; let timer = null; let pingTimer = null;
  const kind = () => stricter(typeof kindFn === 'function' ? kindFn() : 'standard', claimKind);
  const out = async (why) => { ls.set(K.reason, why); try { await m.signOut(auth); } catch { /* the sign-out event below still cleans up */ } try { location.reload(); } catch { /* ignore */ } };
  const bump = () => { const n = Date.now(); if (n - Number(ls.get(K.active) || 0) > 10000) ls.set(K.active, String(n)); if (bar) { bar.remove(); bar = null; } };
  for (const ev of ['click', 'keydown', 'pointerdown', 'touchstart', 'scroll']) document.addEventListener(ev, bump, { passive: true });
  // Batch 26: a failed check never signs anyone out. Just after a computer wakes, the browser can send this check before it has refreshed the sign-in,
  // so the server sees no sign-in and answers "unauthenticated" although the person is still signed in. Only two things sign out: the server saying
  // this device was signed out (Devices and sessions, or Sign out everywhere), or Firebase itself ending the sign-in (it does that on its own).
  async function ping() { if (!auth.currentUser || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    try { await auth.currentUser.getIdToken(); } catch { return; } // not refreshed yet (network still waking up): try again at the next check
    try { const r = await callable('authSessionPing', { deviceId: deviceId(), label: deviceLabel() }); if (r && r.revoked === true) out('revoked'); } catch { /* never a reason to sign out */ } }
  function check() {
    if (!AUTO_SIGN_OUT) { if (bar) { bar.remove(); bar = null; } return; } // no idle, time-limit or browser-closed sign-out
    const start = Number(ls.get(K.start) || 0); if (!start) return;
    let remember = null; try { remember = JSON.parse(ls.get(K.rem) || 'null'); } catch { remember = null; }
    const st = sessionState({ now: Date.now(), kind: kind(), remember, live: liveYes(), start, lastActive: Number(ls.get(K.active) || 0) });
    if (st === 'restart' || st === 'expired' || st === 'idle') { out(st); return; }
    if (st === 'warn' && !bar) { bar = document.createElement('div'); bar.setAttribute('role', 'alert'); bar.textContent = 'You will be signed out in 2 minutes because the page has not been used. Click anywhere to stay signed in.'; bar.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:99999;background:#b8892b;color:#0b1f3a;padding:10px;text-align:center;font:600 14px system-ui'; document.body.append(bar); }
  }
  m.onAuthStateChanged(auth, async (user) => {
    if (!user) { if (had) { had = false; liveOff(); for (const k of WIPE) ls.del(k); try { sessionStorage.clear(); } catch { /* ignore */ } clearInterval(timer); clearInterval(pingTimer); } return; }
    had = true; try { claimKind = kindFromClaims((await user.getIdTokenResult()).claims); } catch { /* keeps the standard rules */ }
    if (!Number(ls.get(K.start) || 0)) { // a new sign-in (or one that existed before these rules): start the clock
      const now = Date.now(); ls.set(K.start, String(now)); ls.set(K.active, String(now)); liveOn();
      const until = ls.get(K.want) === '1' ? rememberUntil(now, kind()) : 0; if (until) ls.set(K.rem, JSON.stringify({ until })); else ls.del(K.rem);
    }
    check(); clearTimeout(0); clearInterval(timer); timer = setInterval(check, 15000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    ping(); clearInterval(pingTimer); pingTimer = setInterval(ping, 600000);
  });
}
// "Devices and sessions" box: this device, other devices, sign one out, or sign out everywhere.
export async function openDevices() {
  if (!ctx) return; const box = document.createElement('dialog'); const el = (t, s, x) => { const n = document.createElement(t); if (s) n.style.cssText = s; if (x != null) n.textContent = x; return n; };
  box.style.cssText = 'max-width:520px;width:92vw;border-radius:10px'; const list = el('div'); const note = el('p', 'font-size:13px', 'Loading.'); const bs = el('div', 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap');
  const close = el('button', '', 'Close'); close.type = 'button'; close.addEventListener('click', () => { box.close(); box.remove(); });
  const all = el('button', '', 'Sign out everywhere'); all.type = 'button'; all.addEventListener('click', async () => { all.disabled = true; note.textContent = 'Signing out.'; try { await callable('authSignOutEverywhere'); ls.set(K.reason, 'revoked'); await ctx.m.signOut(ctx.auth); location.reload(); } catch { note.textContent = 'Could not do that. Try again.'; all.disabled = false; } });
  bs.append(all, close); box.append(el('h3', '', 'Devices and sessions'), note, list, bs); document.body.append(box); box.showModal();
  const when = (n) => (n ? new Date(n).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
  try {
    const r = await callable('authSessionsList'); const mine = ls.get(K.dev); note.textContent = r.devices && r.devices.length ? 'Signed-in devices for your account:' : 'No devices recorded yet.';
    for (const d of r.devices || []) { const row = el('div', 'display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #8883'); const who = el('div', 'font-size:13px', d.label + (d.deviceId === mine ? ' (this device)' : '') + (d.revoked ? ' - signed out' : '') + ' · last used ' + when(d.last)); row.append(who);
      if (!d.revoked && d.deviceId !== mine) { const b = el('button', '', 'Sign out'); b.type = 'button'; b.addEventListener('click', async () => { b.disabled = true; try { await callable('authSessionRevoke', { deviceId: d.deviceId }); who.textContent = d.label + ' - signed out'; b.remove(); } catch { b.disabled = false; } }); row.append(b); } list.append(row); }
  } catch { note.textContent = 'Could not load the device list. Try again.'; }
}
