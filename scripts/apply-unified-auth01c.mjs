// Authentication Phase 01 (WA004): "Continue with Google" on the school and tuition/coaching sign-in pages. Safe to run twice. Run after apply-unified-auth01b.mjs.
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
if (!fs.existsSync('public/google-signin.mjs')) stop('public/google-signin.mjs is missing.');
patch('public/sign-in.mjs', [
  ['google-signin.mjs', "import { app, PUSH_VAPID_KEY } from './firebase-client.mjs';", "import { app, PUSH_VAPID_KEY } from './firebase-client.mjs';\nimport { googleButton } from './google-signin.mjs?v=gs-1';", 'the imports'],
  ['googleButton(auth', "form.addEventListener('submit', async (event) => {", "form.append(googleButton(auth, (t) => { status.textContent = t; }));\nform.addEventListener('submit', async (event) => {", 'the sign-in form handler'],
]);
patch('public/institution.mjs', [
  ['google-signin.mjs', "import { mountTuition } from './tuition-ui.mjs?v=tc-38';", "import { googleButton } from './google-signin.mjs?v=gs-1';\nimport { mountTuition } from './tuition-ui.mjs?v=tc-38';", 'the imports'],
  ['googleButton(auth', "h('button', { class: 'gold', type: 'submit' }, 'Sign in')),", "h('button', { class: 'gold', type: 'submit' }, 'Sign in'), googleButton(auth, (t) => { const m = root.querySelector('.panel form .err'); if (m) m.textContent = t; })),", 'the sign-in button'],
]);
let n = 0, t = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); const b = h.s; let s = b;
  s = s.replace(/sign-in\.mjs\?v=batch-14[34]/g, () => { n++; return 'sign-in.mjs?v=batch-145'; }); s = s.replace(/institution\.mjs\?v=tc-6[67]/g, () => { t++; return 'institution.mjs?v=tc-68'; }); if (s !== b) jobs.push({ ...h, out: s }); }
const has = (x) => walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes(x));
if (!n && !has('sign-in.mjs?v=batch-145')) stop('could not find a page that loads sign-in.mjs.'); if (!t && !has('institution.mjs?v=tc-68')) stop('could not find a page that loads institution.mjs.');
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('login-throttle\\.mjs') && !h.s.includes('google-signin\\.mjs')) jobs.push({ ...h, out: h.s.replace('login-throttle\\.mjs', 'login-throttle\\.mjs|google-signin\\.mjs') }); }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
