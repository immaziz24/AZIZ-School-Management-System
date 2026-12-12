// Phase 10e: the Account menu shows real details for each kind of user (Super Admin, coaching owner, tuition owner, teacher) and the Super Admin panel uses its own top-bar Account button (the floating one is gone there).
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
const HELPERS = `// ---- Phase 10e: account details that fit each kind of user ----
const sigNow = () => String((((typeof window !== 'undefined' && window.__azizAccount) || {}).inst || {}).tenantId || '');
const plainNote = (t) => { const e = document.createElement('div'); e.textContent = t; e.style.cssText = 'padding:6px 10px;opacity:.75;font-size:12px'; return e; };
const plainRow = (label, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.style.cssText = 'display:block;width:100%;text-align:left;margin:4px 0'; b.textContent = label; b.addEventListener('click', fn); return b; };
function accountDetails(user, row, note, close) {
  const A = (typeof window !== 'undefined' && window.__azizAccount) || {}; const inst = A.inst || null; const goTo = A.go; const out = [];
  const line = (k, v) => { if (v === '' || v == null || v === false) return null; const e = document.createElement('div'); e.style.cssText = 'display:flex;justify-content:space-between;gap:12px;padding:4px 10px;font-size:13px'; const a = document.createElement('span'); a.style.opacity = '.7'; a.textContent = k; const b = document.createElement('span'); b.style.cssText = 'text-align:right;word-break:break-word'; b.textContent = String(v); e.append(a, b); return e; };
  const head = (t, sub) => { const e = document.createElement('div'); e.style.cssText = 'padding:8px 10px 4px'; const b = document.createElement('div'); b.style.cssText = 'font-weight:700;font-size:15px'; b.textContent = t; e.append(b); if (sub) { const s = document.createElement('div'); s.style.cssText = 'font-size:12px;opacity:.75'; s.textContent = sub; e.append(s); } return e; };
  const when = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); };
  const meta = user.metadata || {}; const pid = ((user.providerData || [])[0] || {}).providerId || ''; const how = pid === 'password' ? 'Email and password' : pid === 'google.com' ? 'Google' : pid;
  const personal = () => [line('Email', user.email || ''), line('Email verified', user.emailVerified ? 'Yes' : 'No'), line('Signs in with', how), line('Account created', when(meta.creationTime)), line('Last sign-in', when(meta.lastSignInTime))];
  const sep = () => { const e = document.createElement('div'); e.style.cssText = 'height:1px;background:#8884;margin:6px 0'; return e; };
  const go = (label, fn) => row(label, () => { try { close(); } catch { /* menu closes itself */ } fn(); });
  const nameOf = user.displayName || String(user.email || '').split('@')[0];
  if (location.pathname.replace(/\\/+$/, '') === '/admin') {
    out.push(head(nameOf, 'Super Admin · platform owner'), line('Access', 'All schools, tuition and coaching accounts'), ...personal(), sep(), go('Dashboard', () => { location.hash = '#/dashboard'; }), go('Security alerts', () => { location.hash = '#/alerts'; }), go('Platform settings', () => { location.hash = '#/settings'; }));
  } else if (inst && inst.role === 'teacher') {
    out.push(head(nameOf, 'Teacher · ' + (inst.name || 'your centre')), line('Centre', inst.name), line('Role', 'Teacher (sees only your own batches and students)'), ...personal());
    if (goTo) out.push(sep(), go('My batches', () => goTo('Batches')), go('Attendance', () => goTo('Attendance')));
  } else if (inst) {
    const p = inst.profile || {}; const lim = inst.limits || {}; const use = inst.usage || {}; const kind = inst.type === 'coaching' ? 'Coaching centre' : 'Tuition';
    const used = use.activeStudents ?? use.students; const stu = typeof lim.activeStudents === 'number' ? (typeof used === 'number' ? used + ' of ' + lim.activeStudents : 'up to ' + lim.activeStudents) : '';
    out.push(head(inst.name || kind, kind + ' · Owner'), line('Owner', p.ownerName || p.fullName || nameOf), line('Mobile', p.mobile), line('Place', p.address || p.locality), line('Plan', /free/i.test(inst.planId || '') || !inst.planId ? 'Free plan' : inst.planId), line('Students', stu), inst.type === 'coaching' && typeof lim.extraTeachers === 'number' ? line('Teachers allowed', lim.extraTeachers) : null, line('Batches allowed', typeof lim.batches === 'number' ? lim.batches : ''), sep(), ...personal());
    if (goTo) { const to = (label, sub) => go(label, () => { try { history.replaceState(null, '', '#Settings/' + sub); } catch { /* the address stays */ } goTo('Settings'); }); out.push(sep(), to('Centre profile', 'profile'), to('Fee settings', 'fees'), to('Account and security', 'account'), to('Data and privacy', 'privacy')); }
  } else out.push(head(nameOf), ...personal());
  return out.filter(Boolean);
}
async function enrichAdmin() {
  const pop = document.querySelector('#menu .pop'); if (!pop || document.getElementById('acct-details')) return;
  try { const { auth } = await loadAuth(); if (auth.authStateReady) await auth.authStateReady(); const user = auth.currentUser; if (!user) return;
    const box = document.createElement('div'); box.id = 'acct-details'; box.style.cssText = 'margin:6px 0'; box.append(...accountDetails(user, plainRow, plainNote, () => {}));
    const who = document.getElementById('who'); if (who && who.parentNode === pop) pop.insertBefore(box, who.nextSibling); else pop.prepend(box); } catch { /* the menu keeps its simple form */ }
}
`;
patch('public/session-guard.mjs', [
  ['async function enrichAdmin()', '// Workspace and account menu: a small button at the bottom left.\nfunction install() {\n', HELPERS + '// Workspace and account menu: a small button at the bottom left.\nfunction install() {\n  if (path === \'/admin\') { enrichAdmin(); return; }\n', 'the account menu start'],
  ['menu.dataset.sig = sigNow();', "const kids = [note('Signed in as ' + (user.email || 'this account'))];", "menu.style.minWidth = '300px'; menu.style.maxHeight = '75vh'; menu.style.overflowY = 'auto'; menu.dataset.sig = sigNow();\n      const kids = [...accountDetails(user, row, note, () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); })];", 'the account menu contents'],
  ['menu.dataset.sig !== sigNow()', 'if (open && !loaded) fill();', 'if (open && (!loaded || menu.dataset.sig !== sigNow())) fill();', 'the menu open handler'],
]);
patch('public/institution.mjs', [['window.__azizAccount', "const go = (to, mode) => { current = to; render(mode === 'add' ? 'Students+add' : undefined); };", "const go = (to, mode) => { current = to; render(mode === 'add' ? 'Students+add' : undefined); };\n  window.__azizAccount = { inst, go }; // read by the Account menu (session-guard.mjs)", 'the section switcher']]);
let g = 0, n = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); let s = h.s; const b = s;
  s = s.replace(/session-guard\.mjs\?v=sg-2/g, () => { g++; return 'session-guard.mjs?v=sg-3'; }); s = s.replace(/institution\.mjs\?v=tc-64/g, () => { n++; return 'institution.mjs?v=tc-65'; }); if (s !== b) jobs.push({ ...h, out: s }); }
const has = (t) => walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes(t));
if (!g && !has('session-guard.mjs?v=sg-3')) stop('could not find a page that loads session-guard.mjs?v=sg-2.'); if (!n && !has('institution.mjs?v=tc-65')) stop('could not find a page that loads institution.mjs?v=tc-64.');
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
