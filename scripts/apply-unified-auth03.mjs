// Authentication Phase 03 (WA010-WA014): passkeys and the optional email sign-in code. Safe to run twice. Run after apply-unified-auth02b.mjs and after "npm install @simplewebauthn/server" in functions.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
var jobs = [];
const read = (f) => { const prev = [...jobs].reverse().find((j) => j.f === f); if (prev) return { f, crlf: prev.crlf, s: prev.out }; if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [, a, b, what] of steps) { if (s.includes(b)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
for (const f of ['functions/passkeys.js', 'functions/emailcode.js', 'public/passwordless-ui.mjs', 'public/webauthn-browser.mjs', 'public/reauth.mjs']) if (!fs.existsSync(f)) stop(f + ' is missing.');
{ const pk = JSON.parse(fs.readFileSync('functions/package.json', 'utf8')); if (!pk.dependencies || !pk.dependencies['@simplewebauthn/server']) stop('functions/package.json has no @simplewebauthn/server. Run "npm install @simplewebauthn/server" inside the functions folder first.'); }
{ const r = read('functions/index.js'); let s = r.s;
  for (const name of ['onCall', 'HttpsError', 'nodeCrypto', 'sendEmail', 'getAuth', 'logger', 'requireRecentSignIn', 'loginLock01']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js (apply the earlier authentication steps first).');
  if (!s.includes('const passkeys03 =')) { s = s.replace(/\n*$/, '\n') + `
// ---- Authentication Phase 03: passkeys (WebAuthn) and the optional email sign-in code. See passkeys.js and emailcode.js ----
// The passkey library is loaded only when a passkey is used, so a missing library can never stop the other functions from loading.
const webauthn03 = { generateRegistrationOptions: (...a) => require('@simplewebauthn/server').generateRegistrationOptions(...a), verifyRegistrationResponse: (...a) => require('@simplewebauthn/server').verifyRegistrationResponse(...a), generateAuthenticationOptions: (...a) => require('@simplewebauthn/server').generateAuthenticationOptions(...a), verifyAuthenticationResponse: (...a) => require('@simplewebauthn/server').verifyAuthenticationResponse(...a) };
const authFlags03 = async () => { const s = await db.doc('platformConfig/authOptions').get(); return s.exists ? s.data() : {}; };
const customToken03 = async (uid) => { try { return await getAuth().createCustomToken(uid); } catch (error) { logger.error('Could not create a sign-in token. The function account may need the Service Account Token Creator role.', error); throw new HttpsError('failed-precondition', 'This sign-in method is not ready yet. Use your password.'); } };
const isPlatformAdmin03 = async (uid) => (await db.doc('platformAdmins/' + uid).get()).exists;
const passkeys03 = require('./passkeys').makePasskeys({ db, HttpsError, nodeCrypto, webauthn: webauthn03, createToken: customToken03, blockedReason: async (uid) => ((await isPlatformAdmin03(uid)) ? 'Super Admin accounts must sign in with the password and the authenticator app.' : '') });
const emailCode03 = require('./emailcode').makeEmailCode({ db, HttpsError, nodeCrypto, sendEmail, createToken: customToken03, enabled: async () => (await authFlags03()).emailCode === true,
  lookup: async (email) => { try { const u = await getAuth().getUserByEmail(email); const enrolled = ((u.multiFactor && u.multiFactor.enrolledFactors) || []).length; return { uid: u.uid, eligible: u.emailVerified === true && !u.disabled && !enrolled && !(await isPlatformAdmin03(u.uid)) }; } catch (error) { if (error && error.code === 'auth/user-not-found') return null; throw error; } } });
const authOpts03 = { memory: '256MiB', timeoutSeconds: 30 };
const ipOf03 = (request) => String((request.rawRequest && request.rawRequest.ip) || '');
async function guarded03(request, scope, identifier, fn) { // the same wrong-try lock as the password sign-in
  const ip = ipOf03(request); const c = await loginLock01.attempt({ outcome: 'check', identifier, scope, ip }); if (c && c.locked) throw new HttpsError('resource-exhausted', 'Too many tries. Wait ' + (c.seconds || 60) + ' seconds and try again.');
  try { return await fn(); } catch (error) { if (error && error.code !== 'resource-exhausted') { try { await loginLock01.attempt({ outcome: 'fail', identifier, scope, ip }); } catch { /* the lock is fail-open */ } } throw error; }
}
exports.authOptions = onCall(authOpts03, async () => { const f = await authFlags03(); return { passkeys: f.passkeys !== false, emailCode: f.emailCode === true }; });
exports.authPasskeyRegisterOptions = onCall(authOpts03, async (request) => { requireRecentSignIn(request); return passkeys03.registerOptions({ auth: request.auth, email: request.auth && request.auth.token && request.auth.token.email }); });
exports.authPasskeyRegisterVerify = onCall(authOpts03, async (request) => { requireRecentSignIn(request); const d = request.data || {}; return passkeys03.registerVerify({ auth: request.auth, challengeId: d.challengeId, response: d.response, label: d.label }); });
exports.authPasskeyLoginOptions = onCall(authOpts03, async () => passkeys03.loginOptions({}));
exports.authPasskeyLoginVerify = onCall(authOpts03, async (request) => { const d = request.data || {}; return guarded03(request, 'passkey', 'passkey', () => passkeys03.loginVerify({ challengeId: d.challengeId, response: d.response })); });
exports.authPasskeyList = onCall(authOpts03, async (request) => passkeys03.list({ auth: request.auth }));
exports.authPasskeyRemove = onCall(authOpts03, async (request) => { requireRecentSignIn(request); return passkeys03.remove({ auth: request.auth, id: (request.data || {}).id }); });
exports.authEmailCodeSend = onCall(authOpts03, async (request) => { const d = request.data || {}; const email = String(d.email || '').trim().toLowerCase(); try { return await guarded03(request, 'emailsend', email, () => emailCode03.send({ email })); } catch (error) { if (error && error.code === 'resource-exhausted') return { status: 'sent', seconds: 60 }; throw error; } });
exports.authEmailCodeVerify = onCall(authOpts03, async (request) => { const d = request.data || {}; const email = String(d.email || '').trim().toLowerCase(); return guarded03(request, 'emailcode', email, () => emailCode03.verify({ email, code: d.code })); });
`; jobs.push({ ...r, out: s }); } }
patch('public/sign-in.mjs', [
  ['pw', "import { startSessionPolicy, rememberBox, reasonText } from './session-policy.mjs?v=sp-1';", "import { startSessionPolicy, rememberBox, reasonText } from './session-policy.mjs?v=sp-1';\nimport { passwordlessButtons } from './passwordless-ui.mjs?v=pk-1';", 'the imports'],
  ['pw', "form.append(rememberBox(), googleButton(auth, (t) => { status.textContent = t; }));", "form.append(rememberBox(), googleButton(auth, (t) => { status.textContent = t; }), passwordlessButtons(app, auth, (t) => { status.textContent = t; }));", 'the Google button'],
]);
patch('public/institution.mjs', [
  ['pw', "import { rememberBox, reasonText } from './session-policy.mjs?v=sp-1';", "import { rememberBox, reasonText } from './session-policy.mjs?v=sp-1';\nimport { passwordlessButtons } from './passwordless-ui.mjs?v=pk-1';", 'the imports'],
  ['pw', "googleButton(auth, (t) => { const m = root.querySelector('.panel form .err'); if (m) m.textContent = t; })),", "googleButton(auth, (t) => { const m = root.querySelector('.panel form .err'); if (m) m.textContent = t; }), passwordlessButtons(app, auth, (t) => { const m = root.querySelector('.panel form .err'); if (m) m.textContent = t; })),", 'the sign-in form'],
]);
patch('public/session-guard.mjs', [['pw', "go('Devices and sessions', () => { openDevices(); })];", "go('Devices and sessions', () => { openDevices(); }), go('Passkeys', () => { import('./passwordless-ui.mjs?v=pk-1').then(async (m) => { const { app, auth } = await loadAuth(); m.openPasskeys(app, auth); }); })];", 'the account details list']]);
let a = 0, b = 0, c = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); const o = h.s; let s = o;
  s = s.replace(/institution\.mjs\?v=tc-70/g, () => { a++; return 'institution.mjs?v=tc-71'; }); s = s.replace(/sign-in\.mjs\?v=batch-147/g, () => { b++; return 'sign-in.mjs?v=batch-148'; }); s = s.replace(/session-guard\.mjs\?v=sg-4/g, () => { c++; return 'session-guard.mjs?v=sg-5'; }); if (s !== o) jobs.push({ ...h, out: s }); }
const has = (x) => walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes(x));
if (!a && !has('institution.mjs?v=tc-71')) stop('could not find a page that loads institution.mjs?v=tc-70.'); if (!b && !has('sign-in.mjs?v=batch-148')) stop('could not find a page that loads sign-in.mjs?v=batch-147.'); if (!c && !has('session-guard.mjs?v=sg-5')) stop('could not find a page that loads session-guard.mjs?v=sg-4.');
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (!h.s.includes('passwordless-ui\\.mjs')) { const k = 'reauth\\.mjs'; if (!h.s.includes(k)) stop('could not find the file whitelist in ' + f + '.'); jobs.push({ ...h, out: h.s.replace(k, k + '|passwordless-ui\\.mjs|webauthn-browser\\.mjs') }); } }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
