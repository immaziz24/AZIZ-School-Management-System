// Authentication Phase 01 (part 2): server-side login lock wired into the school and tuition/coaching sign-in pages. Safe to run twice.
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
for (const f of ['functions/loginlock.js', 'public/login-lock-server.mjs']) if (!fs.existsSync(f)) stop(f + ' is missing.');
{ const r = read('functions/index.js'); let s = r.s;
  for (const name of ['onCall', 'nodeCrypto', 'Timestamp', 'HttpsError']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js.');
  if (!s.includes('const loginLock01 =')) { s = s.replace(/\n*$/, '\n') + `
// ---- Authentication Phase 01: server-side login lock (counts wrong tries by account and address; the sign-in pages ask it first) ----
const loginLock01 = require('./loginlock').makeLoginLock({ db, HttpsError, nodeCrypto, Timestamp });
exports.authLoginAttempt = onCall({ memory: '256MiB', timeoutSeconds: 15 }, async (request) => {
  const d = request.data || {}; const ip = String((request.rawRequest && request.rawRequest.ip) || '');
  return loginLock01.attempt({ outcome: d.outcome, identifier: d.identifier, scope: d.scope, ip, authEmail: request.auth && request.auth.token && request.auth.token.email });
});
`; jobs.push({ ...r, out: s }); } }
patch('public/sign-in.mjs', [
  ['login-lock-server.mjs', "import { loginLock, waitText } from './login-throttle.mjs?v=lt-1';", "import { loginLock, waitText } from './login-throttle.mjs?v=lt-1';\nimport { serverLock } from './login-lock-server.mjs?v=ls-1';", 'the imports'],
  ["serverLock(app, 'check'", "const lock = loginLock.check(); if (lock.locked) { status.textContent = waitText(lock.seconds); return; }", "const lock = loginLock.check(); if (lock.locked) { status.textContent = waitText(lock.seconds); return; }\n  const typedName = String(new FormData(form).get('email') || '').trim().toLowerCase(); const ident = typedName.includes('@') ? typedName : typedName + '@' + SCHOOL_ID.toLowerCase() + '.login.aziz.school'; const where = 'school:' + SCHOOL_ID.toLowerCase();\n  const remote = await serverLock(app, 'check', ident, where); if (remote && remote.locked) { status.textContent = waitText(remote.seconds); return; }", 'the lock check'],
  ["serverLock(app, 'ok'", "    loginLock.success();\n    form.reset();", "    loginLock.success(); serverLock(app, 'ok', ident, where);\n    form.reset();", 'the good sign-in'],
  ["serverLock(app, 'fail'", "const after = error.code === 'auth/operation-not-allowed' ? null : loginLock.fail();", "const after = error.code === 'auth/operation-not-allowed' ? null : loginLock.fail();\n    const rem = error.code === 'auth/operation-not-allowed' ? null : await serverLock(app, 'fail', ident, where); const lockedFor = Math.max(after && after.locked ? after.seconds : 0, rem && rem.locked ? rem.seconds : 0);", 'the failed sign-in'],
  ['lockedFor ? waitText(lockedFor)', '      : after && after.locked ? waitText(after.seconds)', '      : lockedFor ? waitText(lockedFor)', 'the lock message'],
]);
patch('public/institution.mjs', [
  ['login-lock-server.mjs', "import { loginLock, waitText } from './login-throttle.mjs?v=lt-1';", "import { loginLock, waitText } from './login-throttle.mjs?v=lt-1';\nimport { serverLock } from './login-lock-server.mjs?v=ls-1';", 'the imports'],
  ["serverLock(app, 'check'", "if (lock.locked) { msg.textContent = waitText(lock.seconds); return; } msg.textContent = 'Signing in.';", "if (lock.locked) { msg.textContent = waitText(lock.seconds); return; }\n      const ident = String(f.get('email')).trim().toLowerCase(); const where = 'path:' + pathType; const remote = await serverLock(app, 'check', ident, where); if (remote && remote.locked) { msg.textContent = waitText(remote.seconds); return; } msg.textContent = 'Signing in.';", 'the lock check'],
  ["serverLock(app, 'ok'", 'loginLock.success(); }', "loginLock.success(); serverLock(app, 'ok', ident, where); }", 'the good sign-in'],
  ["serverLock(app, 'fail'", 'const after = loginLock.fail(); msg.textContent =', "const after = loginLock.fail(); const rem = await serverLock(app, 'fail', ident, where); const lockedFor = Math.max(after.locked ? after.seconds : 0, rem && rem.locked ? rem.seconds : 0); msg.textContent =", 'the failed sign-in'],
  ['lockedFor ? waitText(lockedFor)', ': after.locked ? waitText(after.seconds)', ': lockedFor ? waitText(lockedFor)', 'the lock message'],
]);
let n = 0, t = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); let s = h.s; const b = s;
  s = s.replace(/sign-in\.mjs\?v=batch-143/g, () => { n++; return 'sign-in.mjs?v=batch-144'; }); s = s.replace(/institution\.mjs\?v=tc-66/g, () => { t++; return 'institution.mjs?v=tc-67'; }); if (s !== b) jobs.push({ ...h, out: s }); }
const has = (x) => walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes(x));
if (!n && !has('sign-in.mjs?v=batch-144')) stop('could not find a page that loads sign-in.mjs?v=batch-143.'); if (!t && !has('institution.mjs?v=tc-67')) stop('could not find a page that loads institution.mjs?v=tc-66.');
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('login-throttle\\.mjs') && !h.s.includes('login-lock-server\\.mjs')) jobs.push({ ...h, out: h.s.replace('login-throttle\\.mjs', 'login-throttle\\.mjs|login-lock-server\\.mjs') }); }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
