// Asks the server login lock (functions/loginlock.js) before a sign-in and reports wrong tries. If the service is slow or down it returns null and the page carries on (sign-in is never blocked by an outage).
export async function serverLock(app, outcome, identifier, scope) {
  try {
    const { getFunctions, httpsCallable } = await import('https://www.gstatic.com/firebasejs/12.19.0/firebase-functions.js');
    const call = httpsCallable(getFunctions(app, 'asia-south1'), 'authLoginAttempt')({ outcome, identifier, scope });
    const r = await Promise.race([call, new Promise((resolve) => setTimeout(() => resolve(null), 4000))]);
    return (r && r.data) || null;
  } catch { return null; }
}
