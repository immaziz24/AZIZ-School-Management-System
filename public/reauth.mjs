// Drop-in for Firebase's httpsCallable. When the server says a sensitive action needs a fresh sign-in, it asks the person to confirm
// (password, Google, or the authenticator code), then repeats the action once. No password is kept anywhere.
import { getFunctions, httpsCallable as plainCallable } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js';
import { getAuth, reauthenticateWithCredential, reauthenticateWithPopup, EmailAuthProvider, GoogleAuthProvider, getMultiFactorResolver, TotpMultiFactorGenerator } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';
export { getFunctions };
const NEED = /^RECENT_LOGIN_REQUIRED/;
const el = (tag, style, text) => { const n = document.createElement(tag); if (style) n.style.cssText = style; if (text != null) n.textContent = text; return n; };
let open = null;
async function finish(user, step) {
  try { await step(); } catch (error) {
    if (error && error.code === 'auth/multi-factor-auth-required') {
      const resolver = getMultiFactorResolver(getAuth(), error); const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID); if (!hint) throw error;
      const code = await ask('Enter the code from your authenticator app.', 'text'); if (!code) throw error;
      await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code));
    } else throw error;
  }
  await getAuth().currentUser.getIdToken(true);
}
function ask(message, type) {
  return new Promise((resolve) => {
    // Its own colours (AZIZ dark and gold), so the page it opens on cannot make the text or buttons fade into the background.
    const box = el('dialog', 'max-width:420px;width:92vw;border-radius:14px;padding:20px;background:#131b29;color:#f3ead6;border:1px solid #d7b66c;box-shadow:0 18px 50px rgba(0,0,0,.55);font:16px/1.5 system-ui,sans-serif');
    const input = el('input', 'display:block;box-sizing:border-box;width:100%;margin:12px 0 14px;padding:10px 12px;min-height:44px;border-radius:10px;border:1px solid #d7b66c;background:#0b111c;color:#f3ead6;font:inherit'); input.type = type === 'password' ? 'password' : 'text'; if (type !== 'password') { input.inputMode = 'numeric'; input.maxLength = 8; } input.autocomplete = type === 'password' ? 'current-password' : 'one-time-code';
    const ok = el('button', 'min-height:44px;padding:0 22px;border-radius:999px;border:0;background:linear-gradient(135deg,#f0d48a,#c9a24a);color:#14110a;font:600 16px system-ui,sans-serif;cursor:pointer;opacity:1', 'Confirm');
    const no = el('button', 'min-height:44px;padding:0 22px;margin-left:10px;border-radius:999px;border:1px solid #8a93a6;background:transparent;color:#f3ead6;font:500 16px system-ui,sans-serif;cursor:pointer;opacity:1', 'Cancel'); ok.type = no.type = 'button';
    const back = document.activeElement; const done = (v) => { box.close(); box.remove(); if (back && back.focus) back.focus(); resolve(v); };
    box.setAttribute('aria-label', 'Confirm it is you'); box.addEventListener('cancel', (e) => { e.preventDefault(); done(''); });
    ok.addEventListener('click', () => done(input.value)); no.addEventListener('click', () => done('')); input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
    box.append(el('p', '', message), input, ok, no); document.body.append(box); box.showModal(); input.focus();
  });
}
function confirmIdentity() {
  if (open) return open;
  open = (async () => {
    const auth = getAuth(); const user = auth.currentUser; if (!user) return false;
    const ids = (user.providerData || []).map((p) => p.providerId); const note = 'For your safety, confirm it is you before this action.';
    try {
      if (ids.includes('password') && user.email) {
        const pw = await ask(note + ' Type your password.', 'password'); if (!pw) return false;
        await finish(user, () => reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw)));
      } else if (ids.includes('google.com')) {
        await finish(user, () => reauthenticateWithPopup(user, new GoogleAuthProvider()));
      } else { const m = await import('./passwordless-ui.mjs?v=pk-1'); return await m.reauthPasswordless(auth.app); }
      return true;
    } catch { return false; }
  })().finally(() => { open = null; });
  return open;
}
export function httpsCallable(fns, name, options) {
  const fn = plainCallable(fns, name, options);
  return async (data) => {
    try { return await fn(data); } catch (error) {
      if (!(error && error.code === 'functions/failed-precondition' && NEED.test(String(error.message || '')))) throw error;
      if (!(await confirmIdentity())) { const e = new Error('Not confirmed. Nothing was changed.'); e.code = 'functions/cancelled'; throw e; }
      return fn(data);
    }
  };
}
