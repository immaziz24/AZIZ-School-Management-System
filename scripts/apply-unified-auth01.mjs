// Authentication Mark 01 / Phase 01: login throttle on the school and tuition/coaching sign-in pages, a safer teacher-join message, and tag bumps. Safe to run twice.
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
if (!fs.existsSync('public/login-throttle.mjs')) stop('public/login-throttle.mjs is missing.');
patch('public/sign-in.mjs', [
  ['login-throttle.mjs', "import { app, PUSH_VAPID_KEY } from './firebase-client.mjs';", "import { app, PUSH_VAPID_KEY } from './firebase-client.mjs';\nimport { loginLock, waitText } from './login-throttle.mjs?v=lt-1';", 'the imports'],
  ["status.setAttribute('aria-live'", "const status = document.querySelector('#firebase-status');", "const status = document.querySelector('#firebase-status');\nstatus.setAttribute('aria-live', 'polite');", 'the status line'],
  ['loginLock.check()', "form.addEventListener('submit', async (event) => {\n  event.preventDefault();\n  signInButton.disabled = true;\n  status.textContent = 'Signing in.';", "form.addEventListener('submit', async (event) => {\n  event.preventDefault();\n  const lock = loginLock.check(); if (lock.locked) { status.textContent = waitText(lock.seconds); return; }\n  signInButton.disabled = true;\n  status.textContent = 'Signing in.';", 'the sign-in submit'],
  ['loginLock.success()', "await signInWithEmailAndPassword(auth, loginName, fields.get('password'));\n    form.reset();", "await signInWithEmailAndPassword(auth, loginName, fields.get('password'));\n    loginLock.success();\n    form.reset();", 'the good sign-in'],
  ['loginLock.fail()', "    status.textContent = error.code === 'auth/operation-not-allowed'\n      ? 'Email/password sign-in is unavailable. Contact your administrator.'\n      : 'Could not sign in. Check your email and password and try again.';",
    "    const after = error.code === 'auth/operation-not-allowed' ? null : loginLock.fail();\n    status.textContent = error.code === 'auth/operation-not-allowed'\n      ? 'Email/password sign-in is unavailable. Contact your administrator.'\n      : error.code === 'auth/too-many-requests' ? 'Too many tries. Wait a few minutes and try again, or use Forgot password.'\n      : after && after.locked ? waitText(after.seconds)\n      : 'Could not sign in. Check your email and password and try again.';", 'the failed sign-in'],
]);
patch('public/institution.mjs', [
  ['login-throttle.mjs', "import { mountAuidCard } from './auid-card.mjs?v=auid-1';", "import { mountAuidCard } from './auid-card.mjs?v=auid-1';\nimport { loginLock, waitText } from './login-throttle.mjs?v=lt-1';", 'the imports'],
  ['loginLock.check()', "const msg = e.target.querySelector('.err'); msg.textContent = 'Signing in.';\n      try { await signInWithEmailAndPassword(auth, String(f.get('email')).trim(), String(f.get('password'))); }\n      catch { msg.textContent = 'That email or password is not right.'; } } },",
    "const msg = e.target.querySelector('.err'); const lock = loginLock.check(); if (lock.locked) { msg.textContent = waitText(lock.seconds); return; } msg.textContent = 'Signing in.';\n      try { await signInWithEmailAndPassword(auth, String(f.get('email')).trim(), String(f.get('password'))); loginLock.success(); }\n      catch (er) { const after = loginLock.fail(); msg.textContent = er && er.code === 'auth/too-many-requests' ? 'Too many tries. Wait a few minutes and try again, or use Forgot password.' : after.locked ? waitText(after.seconds) : 'That email or password is not right.'; } } },", 'the sign-in form'],
  ['Could not sign you in with those details', "'That email already has a login, and the password is not the same.'", "'Could not sign you in with those details. If you already have a login, use the same password, or go back and use Forgot password.'", 'the teacher login message'],
]);
let n = 0, t = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); let s = h.s; const b = s;
  s = s.replace(/sign-in\.mjs\?v=batch-142/g, () => { n++; return 'sign-in.mjs?v=batch-143'; }); s = s.replace(/institution\.mjs\?v=tc-65/g, () => { t++; return 'institution.mjs?v=tc-66'; }); if (s !== b) jobs.push({ ...h, out: s }); }
const has = (x) => walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes(x));
if (!n && !has('sign-in.mjs?v=batch-143')) stop('could not find a page that loads sign-in.mjs?v=batch-142.'); if (!t && !has('institution.mjs?v=tc-66')) stop('could not find a page that loads institution.mjs?v=tc-65.');
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('control-ui\\.mjs') && !h.s.includes('login-throttle\\.mjs')) jobs.push({ ...h, out: h.s.replace('control-ui\\.mjs', 'control-ui\\.mjs|login-throttle\\.mjs') }); }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
