// Passkeys and the optional email sign-in code (Authentication Phase 03). Sign-in ends with a Firebase custom token the server only hands out after it has checked everything.
import { getFunctions, httpsCallable } from './reauth.mjs?v=ra-1';
import { signInWithCustomToken, getAuth } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
import { hostAllowed, passkeysSupported, creationFromJSON, requestFromJSON, createdToJSON, assertedToJSON } from './webauthn-browser.mjs?v=pk-1';
const el = (tag, style, text) => { const n = document.createElement(tag); if (style) n.style.cssText = style; if (text != null) n.textContent = text; return n; };
const btn = (label, fn, style) => { const b = el('button', style || '', label); b.type = 'button'; b.addEventListener('click', fn); return b; };
const callOf = (app) => { const fns = getFunctions(app, 'asia-south1'); return async (name, data) => (await httpsCallable(fns, name)(data || {})).data; };
const canPasskey = () => passkeysSupported(window) && hostAllowed(location.hostname);
const failText = (e) => (e && (e.name === 'NotAllowedError' || e.name === 'AbortError') ? 'Passkey step was cancelled.' : e && e.code === 'functions/resource-exhausted' ? 'Too many tries. Wait a little and try again.' : e && e.message && !/^internal$/i.test(e.message) ? String(e.message) : 'That did not work. Try again, or use your password.');
async function passkeyToken(call) { const lo = await call('authPasskeyLoginOptions'); const cred = await navigator.credentials.get({ publicKey: requestFromJSON(lo.options) }); if (!cred) throw new Error('Passkey step was cancelled.'); return (await call('authPasskeyLoginVerify', { challengeId: lo.challengeId, response: assertedToJSON(cred) })).token; }
function codeDialog(call, app, say, forEmail) {
  const box = el('dialog', 'max-width:420px;width:92vw;border-radius:10px;padding:18px'); const note = el('p', 'font-size:13px;min-height:1.2em', ''); const email = el('input', 'display:block;width:100%;margin:8px 0;padding:8px'); email.type = 'email'; email.placeholder = 'Your email'; email.autocomplete = 'email'; if (forEmail) email.value = forEmail; const code = el('input', 'display:none;width:100%;margin:8px 0;padding:8px'); code.inputMode = 'numeric'; code.maxLength = 6; code.placeholder = '6-digit code'; code.autocomplete = 'one-time-code';
  const send = btn('Send code', async () => { send.disabled = true; note.textContent = 'Sending.'; try { await call('authEmailCodeSend', { email: email.value }); note.textContent = 'If this email has an AZIZ account, a code is on its way. It works for 10 minutes.'; code.style.display = 'block'; go.style.display = ''; } catch (e) { note.textContent = failText(e); } send.disabled = false; });
  const go = btn('Sign in', async () => { go.disabled = true; note.textContent = 'Checking.'; try { const r = await call('authEmailCodeVerify', { email: email.value, code: code.value }); await signInWithCustomToken(getAuth(app), r.token); box.close(); box.remove(); say(''); } catch (e) { note.textContent = failText(e); go.disabled = false; } }, 'margin-left:8px'); go.style.display = 'none';
  const close = btn('Close', () => { box.close(); box.remove(); }, 'margin-left:8px'); box.append(el('h3', '', 'Sign in with an email code'), email, send, go, close, code, note); document.body.append(box); box.showModal(); return box;
}
// Buttons shown on the sign-in pages. They appear only when the feature can work here (passkeys: the AZIZ domain and a capable browser; email code: switched on by the owner).
export function passwordlessButtons(app, auth, say) {
  const wrap = el('div', 'margin-top:8px'); const call = callOf(app);
  (async () => {
    let o = {}; try { o = await call('authOptions'); } catch { return; }
    if (o.passkeys && canPasskey()) wrap.append(btn('Sign in with a passkey', async () => { say('Waiting for your device.'); try { await signInWithCustomToken(auth, await passkeyToken(call)); say(''); } catch (e) { say(failText(e)); } }, 'display:block;width:100%;margin-top:8px'));
    if (o.emailCode) wrap.append(btn('Email me a sign-in code', () => codeDialog(call, app, say), 'display:block;width:100%;margin-top:8px'));
  })();
  return wrap;
}
// When a sensitive action needs a fresh sign-in and the account has no password or Google: confirm with a passkey, or with an email code when that is switched on.
export async function reauthPasswordless(app) {
  const auth = getAuth(app); const user = auth.currentUser; if (!user) return false; const call = callOf(app); let o = {}; try { o = await call('authOptions'); } catch { return false; }
  if (o.passkeys && canPasskey()) { try { const t = await passkeyToken(call); await signInWithCustomToken(auth, t); if (getAuth(app).currentUser && getAuth(app).currentUser.uid === user.uid) return true; } catch { /* try the email code */ } }
  if (o.emailCode && user.email) return new Promise((resolve) => { const box = codeDialog(call, app, () => resolve(true), user.email); box.addEventListener('close', () => resolve(false)); });
  return false;
}
// "Passkeys" box in the Account menu: add one on this device, see them, remove one (for example a lost phone).
export async function openPasskeys(app, auth) {
  const call = callOf(app); const box = el('dialog', 'max-width:520px;width:92vw;border-radius:10px'); const list = el('div'); const note = el('p', 'font-size:13px', 'Loading.'); const bar = el('div', 'margin-top:12px;display:flex;gap:8px;flex-wrap:wrap');
  const close = btn('Close', () => { box.close(); box.remove(); }); const when = (n) => (n ? new Date(n).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'never');
  async function draw() {
    list.replaceChildren(); try { const r = await call('authPasskeyList'); note.textContent = r.passkeys.length ? 'Passkeys on your account:' : 'You have no passkeys yet.';
      for (const p of r.passkeys) { const row = el('div', 'display:flex;justify-content:space-between;gap:8px;align-items:center;padding:6px 0;border-bottom:1px solid #8883'); row.append(el('div', 'font-size:13px', p.label + ' · added ' + when(p.created) + ' · last used ' + when(p.lastUsed)), btn('Remove', async (ev) => { ev.target.disabled = true; try { await call('authPasskeyRemove', { id: p.id }); await draw(); } catch (e) { note.textContent = failText(e); ev.target.disabled = false; } })); list.append(row); }
    } catch (e) { note.textContent = failText(e); }
  }
  if (canPasskey()) bar.append(btn('Add a passkey on this device', async (ev) => { ev.target.disabled = true; note.textContent = 'Waiting for your device.'; try { const r = await call('authPasskeyRegisterOptions'); const cred = await navigator.credentials.create({ publicKey: creationFromJSON(r.options) }); if (!cred) throw new Error('Passkey step was cancelled.'); const label = (/Windows/.test(navigator.userAgent) ? 'Windows' : /Android/.test(navigator.userAgent) ? 'Android' : /iPhone|iPad/.test(navigator.userAgent) ? 'iPhone or iPad' : /Mac OS/.test(navigator.userAgent) ? 'Mac' : 'Device') + ' passkey'; await call('authPasskeyRegisterVerify', { challengeId: r.challengeId, response: createdToJSON(cred), label }); await draw(); } catch (e) { note.textContent = failText(e); } ev.target.disabled = false; }));
  else note.textContent = 'Passkeys can be added on azizschoolmanagementsystem.com in a browser that supports them.';
  bar.append(close); box.append(el('h3', '', 'Passkeys'), note, list, bar); document.body.append(box); box.showModal(); await draw();
}
