// "Continue with Google" for people who ALREADY have an AZIZ account (same email). It never creates a new account: if Google makes a brand new one, it is deleted at once.
import { GoogleAuthProvider, signInWithPopup, getAdditionalUserInfo, getMultiFactorResolver, TotpMultiFactorGenerator, signOut } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';

function el(tag, props, ...kids) { const n = document.createElement(tag); for (const k in props || {}) n.setAttribute(k, props[k]); for (const k of kids) n.append(k); return n; }

function askCode() {
  return new Promise((resolve) => {
    const box = el('dialog'); const input = el('input', { inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '8', 'aria-label': 'Authenticator code' });
    const ok = el('button', { type: 'button' }, 'Continue'); const no = el('button', { type: 'button' }, 'Cancel');
    box.append(el('p', {}, 'Enter the code from your authenticator app.'), input, el('br'), ok, no);
    const done = (v) => { box.close(); box.remove(); resolve(v); };
    ok.addEventListener('click', () => done(input.value.trim())); no.addEventListener('click', () => done(''));
    document.body.append(box); box.showModal(); input.focus();
  });
}

export async function googleSignIn(auth, say) {
  say('Opening Google.');
  let result;
  try { result = await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (error) {
    const code = error && error.code;
    if (code === 'auth/multi-factor-auth-required') {
      try {
        const resolver = getMultiFactorResolver(auth, error);
        const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
        if (!hint) { say('This account has a second factor that this page cannot ask for. Contact your administrator.'); return false; }
        const typed = await askCode(); if (!typed) { say('Sign-in cancelled.'); return false; }
        await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, typed));
        say(''); return true;
      } catch { say('That code was not right. Try again.'); return false; }
    }
    say(code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' ? 'Google sign-in was cancelled.'
      : code === 'auth/popup-blocked' ? 'Your browser blocked the Google window. Allow pop-ups for this site and try again.'
      : code === 'auth/unauthorized-domain' ? 'Google sign-in is not switched on for this web address yet.'
      : 'Could not sign in with Google. Try again, or use your password.');
    return false;
  }
  const user = result.user; const info = getAdditionalUserInfo(result);
  if ((info && info.isNewUser) || !user.emailVerified) {
    try { if (info && info.isNewUser) await user.delete(); } catch { /* signed out below either way */ }
    try { await signOut(auth); } catch { /* nothing more to do */ }
    say('No AZIZ account uses that Google email. Register with the same email first, or ask your centre owner to add it.');
    return false;
  }
  say(''); return true;
}

export function googleButton(auth, say) {
  const b = el('button', { type: 'button', class: 'google-signin', style: 'margin-top:10px;width:100%' }, 'Continue with Google');
  b.addEventListener('click', async () => { b.disabled = true; try { await googleSignIn(auth, say); } finally { b.disabled = false; } });
  return b;
}
