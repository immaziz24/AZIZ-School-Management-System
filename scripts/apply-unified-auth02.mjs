// Authentication Phase 02 (WA005-WA009): Remember Me, enforced idle and absolute expiry, device list and revocation. Safe to run twice. Run after apply-unified-auth01c.mjs.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
var jobs = [];
const read = (f) => { const prev = [...jobs].reverse().find((j) => j.f === f); if (prev) return { f, crlf: prev.crlf, s: prev.out }; if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [mark, a, b, what] of steps) { if (s.includes(mark)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
for (const f of ['functions/authsessions.js', 'public/session-policy.mjs', 'public/session-policy-logic.mjs']) if (!fs.existsSync(f)) stop(f + ' is missing.');
{ const r = read('functions/index.js'); let s = r.s;
  for (const name of ['onCall', 'HttpsError']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js.');
  if (!s.includes('const authSessions02 =')) { s = s.replace(/\n*$/, '\n') + `
// ---- Authentication Phase 02: device list and session revocation (records are read and written by these functions only) ----
const authSessions02 = require('./authsessions').makeAuthSessions({ db, HttpsError, revokeTokens: (uid) => require('firebase-admin/auth').getAuth().revokeRefreshTokens(uid) });
const authSessionOpts02 = { memory: '256MiB', timeoutSeconds: 20 };
exports.authSessionPing = onCall(authSessionOpts02, async (request) => { const d = request.data || {}; return authSessions02.ping({ auth: request.auth, deviceId: d.deviceId, label: d.label }); });
exports.authSessionsList = onCall(authSessionOpts02, async (request) => authSessions02.list({ auth: request.auth }));
exports.authSessionRevoke = onCall(authSessionOpts02, async (request) => { const d = request.data || {}; return authSessions02.revoke({ auth: request.auth, deviceId: d.deviceId }); });
exports.authSignOutEverywhere = onCall(authSessionOpts02, async (request) => authSessions02.everywhere({ auth: request.auth }));
`; jobs.push({ ...r, out: s }); } }
patch('public/session-guard.mjs', [
  ['session-policy.mjs', "import { savedUserExists, loadAuth, readWorkspace, rememberWorkspace, forgetWorkspace } from './session-core.mjs';", "import { savedUserExists, loadAuth, readWorkspace, rememberWorkspace, forgetWorkspace } from './session-core.mjs';\nimport { startSessionPolicy, openDevices } from './session-policy.mjs?v=sp-1';", 'the imports'],
  ['startSessionPolicy({', 'if (IDLE_MINUTES > 0) {', "// Phase 02: Remember Me, browser-restart check, enforced idle and absolute expiry, device list.\n(async () => { try { const { app, auth } = await loadAuth(); startSessionPolicy({ app, auth, kindFn: () => (path === '/admin' ? 'superadmin' : ['owner', 'admin', 'principal'].includes(String((((window.__azizAccount || {}).inst) || {}).role || '')) ? 'privileged' : 'standard') }); } catch { /* the page still works */ } })();\nif (IDLE_MINUTES > 0) {", 'the idle block'],
  ["go('Devices and sessions'", "line('Last sign-in', when(meta.lastSignInTime))];", "line('Last sign-in', when(meta.lastSignInTime)), go('Devices and sessions', () => { openDevices(); })];", 'the account details list'],
]);
patch('public/sign-in.mjs', [
  ['session-policy.mjs', "import { googleButton } from './google-signin.mjs?v=gs-1';", "import { googleButton } from './google-signin.mjs?v=gs-1';\nimport { startSessionPolicy, rememberBox, reasonText } from './session-policy.mjs?v=sp-1';", 'the imports'],
  ['startSessionPolicy({', 'const auth = getAuth(app);', "const auth = getAuth(app);\nstartSessionPolicy({ app, auth, kindFn: () => 'standard' });", 'the auth line'],
  ['rememberBox()', "form.append(googleButton(auth, (t) => { status.textContent = t; }));", "form.append(rememberBox(), googleButton(auth, (t) => { status.textContent = t; })); { const why = reasonText(); if (why) status.textContent = why; }", 'the Google button'],
]);
patch('public/institution.mjs', [
  ['session-policy.mjs', "import { googleButton } from './google-signin.mjs?v=gs-1';", "import { googleButton } from './google-signin.mjs?v=gs-1';\nimport { rememberBox, reasonText } from './session-policy.mjs?v=sp-1';", 'the imports'],
  ['rememberBox(), h(', "h('p', { class: 'err', role: 'alert' }, note), h('button', { class: 'gold', type: 'submit' }, 'Sign in'), googleButton(auth,", "rememberBox(), h('p', { class: 'err', role: 'alert' }, note || reasonText()), h('button', { class: 'gold', type: 'submit' }, 'Sign in'), googleButton(auth,", 'the sign-in form'],
]);
let a = 0, b = 0, c = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); const o = h.s; let s = o;
  s = s.replace(/sign-in\.mjs\?v=batch-145/g, () => { a++; return 'sign-in.mjs?v=batch-146'; }); s = s.replace(/institution\.mjs\?v=tc-68/g, () => { b++; return 'institution.mjs?v=tc-69'; }); s = s.replace(/session-guard\.mjs\?v=sg-3/g, () => { c++; return 'session-guard.mjs?v=sg-4'; }); if (s !== o) jobs.push({ ...h, out: s }); }
const has = (x) => walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes(x));
if (!a && !has('sign-in.mjs?v=batch-146')) stop('could not find a page that loads sign-in.mjs?v=batch-145.'); if (!b && !has('institution.mjs?v=tc-69')) stop('could not find a page that loads institution.mjs?v=tc-68.'); if (!c && !has('session-guard.mjs?v=sg-4')) stop('could not find a page that loads session-guard.mjs?v=sg-3.');
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (!h.s.includes('session-policy\\.mjs')) { const k = h.s.includes('google-signin\\.mjs') ? 'google-signin\\.mjs' : 'login-throttle\\.mjs'; if (!h.s.includes(k)) stop('could not find the file whitelist in ' + f + '.'); jobs.push({ ...h, out: h.s.replace(k, k + '|session-policy\\.mjs|session-policy-logic\\.mjs') }); } }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
