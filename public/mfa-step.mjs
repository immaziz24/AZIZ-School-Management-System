// Second sign-in step (ACC036, ACC037) for pages that sign people in with email and password (tuition, coaching, teacher).
// When the account has an authenticator app, Firebase stops the sign-in and asks for its 6-digit code; this asks the person for it.
// The code goes straight to Firebase; AZIZ never sees or stores it.
import { getMultiFactorResolver, TotpMultiFactorGenerator } from 'https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js';

export const needsSecondStep = (error) => !!error && error.code === 'auth/multi-factor-auth-required';
function askCode() {
  return new Promise((resolve) => {
    const box = document.createElement('dialog'); box.style.cssText = 'max-width:420px;width:92vw;border-radius:14px;padding:18px;background:#0c1326;color:#f4f0e6;border:1px solid #d7b66c55';
    const p = document.createElement('p'); p.textContent = 'Enter the 6-digit code from your authenticator app.';
    const input = document.createElement('input'); input.inputMode = 'numeric'; input.autocomplete = 'one-time-code'; input.maxLength = 6; input.setAttribute('aria-label', 'Authenticator code'); input.style.cssText = 'display:block;width:100%;margin:10px 0;padding:10px;font-size:1.2rem;letter-spacing:.3em';
    const ok = document.createElement('button'); ok.type = 'button'; ok.textContent = 'Confirm'; const no = document.createElement('button'); no.type = 'button'; no.textContent = 'Cancel'; no.style.marginLeft = '8px';
    const back = document.activeElement; const done = (v) => { box.close(); box.remove(); if (back && back.focus) back.focus(); resolve(v); };
    ok.addEventListener('click', () => done(input.value.trim())); no.addEventListener('click', () => done('')); input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value.trim()); });
    box.addEventListener('cancel', () => done('')); box.append(p, input, ok, no); document.body.append(box); box.showModal(); input.focus();
  });
}
// Returns true when signed in, false when cancelled; throws a friendly error when the code was wrong.
export async function finishSecondStep(auth, error) {
  const resolver = getMultiFactorResolver(auth, error);
  const hint = resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID);
  if (!hint) throw new Error('This account uses a second step this page cannot ask for. Sign in at /app instead.');
  const code = await askCode(); if (!code) return false;
  try { await resolver.resolveSignIn(TotpMultiFactorGenerator.assertionForSignIn(hint.uid, code)); return true; }
  catch { throw new Error('That code did not work. Sign in again with a fresh code.'); }
}
