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

const G = [["#EA4335", "M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"], ["#4285F4", "M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"], ["#FBBC05", "M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"], ["#34A853", "M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"]]; // the four-colour Google G
function gLogo() {
  const NS = 'http://www.w3.org/2000/svg'; const svg = document.createElementNS(NS, 'svg');
  for (const [k, v] of [['width', '20'], ['height', '20'], ['viewBox', '0 0 48 48'], ['aria-hidden', 'true']]) svg.setAttribute(k, v);
  for (const [fill, d] of G) { const p = document.createElementNS(NS, 'path'); p.setAttribute('fill', fill); p.setAttribute('d', d); svg.append(p); }
  return svg;
}

// The button styles itself, so it looks the same on /login, the tuition and coaching sign-in and the school app.
export function googleButton(auth, say) {
  const wrap = el('div', { class: 'google-signin-box', style: 'margin-top:14px;width:100%' });
  const or = el('div', { style: 'display:flex;align-items:center;gap:.75rem;margin:.2rem 0 .8rem;opacity:.7;font-size:.9rem' });
  const line = () => el('span', { style: 'flex:1;height:1px;background:currentColor;opacity:.35' });
  or.append(line(), el('span', {}, 'or'), line());
  const b = el('button', { type: 'button', class: 'google-signin', 'aria-label': 'Continue with Google',
    style: 'display:flex;align-items:center;justify-content:center;gap:.75rem;width:100%;min-height:48px;padding:0 1.25rem;border-radius:99px;border:1px solid #747775;background:#ffffff;color:#1f1f1f;font-family:inherit;font-size:1rem;font-weight:600;line-height:1.2;cursor:pointer;margin:0' });
  const icon = el('span', { style: 'display:inline-flex' }, gLogo());
  b.append(icon, el('span', {}, 'Continue with Google'));
  const notes = el('ul', { class: 'google-signin-notes', style: 'margin:.7rem 0 0;padding-left:1.1rem;font-size:.86rem;line-height:1.5;opacity:.8' });
  for (const t of ['Works only if your AZIZ login uses the same Google email (Gmail).',
    'Google never makes a new AZIZ account. New here? Register first with that email.',
    'Already have a password? Sign in once with it, then choose "Link Google sign-in to this login".',
    'AZIZ receives only your name, email and photo from Google, never your Google password.']) notes.append(el('li', {}, t));
  b.addEventListener('click', async () => { b.disabled = true; b.style.opacity = '.6'; try { await googleSignIn(auth, say); } finally { b.disabled = false; b.style.opacity = ''; } });
  wrap.append(or, b, notes);
  return wrap;
}
