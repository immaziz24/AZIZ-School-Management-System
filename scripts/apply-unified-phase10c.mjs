// Phase 10c: (1) the Account button sits in the top bar between Home and Sign out; (2) Student 360 is a button on every student row (after History), no longer a menu item for owners.
// Safe to run twice. Writes nothing unless every spot is found.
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
const DOCK = `document.body.append(btn, menu);
  // Phase 10c: on the tuition and coaching dashboards the button lives in the top bar, between Home and Sign out (the bar is redrawn on every page change, so it is put back each time).
  if (/^\\/(tuition|coaching)\\/?$/.test(location.pathname)) {
    const floating = btn.style.cssText; menu.style.left = 'auto'; menu.style.bottom = 'auto'; menu.style.right = '12px'; menu.style.top = '72px';
    const dock = () => { const bar = document.querySelector('.bar-actions'); if (bar && bar.lastElementChild && btn.parentNode !== bar) { btn.style.cssText = ''; bar.insertBefore(btn, bar.lastElementChild); } else if (!bar && btn.parentNode !== document.body && !btn.isConnected) { btn.style.cssText = floating; document.body.append(btn); } };
    new MutationObserver(dock).observe(document.body, { childList: true, subtree: true }); dock();
  }
}`;
patch('public/session-guard.mjs', [['Phase 10c: on the tuition', 'document.body.append(btn, menu);\n}', DOCK, 'the account button placement']]);
patch('public/student360-ui.mjs', [
  ['studentId, back }) {', 'export function mountStudent360({ body, inst, call }) {', 'export function mountStudent360({ body, inst, call, studentId, back }) {', 'the Student 360 start'],
  ["back ? el('button'", "const kids = [el('h2', {}, 'Student 360'), S.busy", "const kids = [back ? el('button', { type: 'button', onclick: back }, '← Back to students') : null, el('h2', {}, 'Student 360'), S.busy", 'the Student 360 heading'],
  ['if (studentId) guard(', "root.replaceChildren(...kids.filter(Boolean));\n  }\n  draw();\n}", "root.replaceChildren(...kids.filter(Boolean));\n  }\n  draw();\n  if (studentId) guard(() => open(studentId));\n}", 'the Student 360 end'],
]);
patch('public/tuition-ui.mjs', [
  ['student360-ui.mjs?v=s3-2', "h('button', { type: 'button', onclick: () => ledger(s) }, 'History'), s.status !== 'archived' ? h('button', { type: 'button', onclick: () => form(s) }, 'Edit')",
    "h('button', { type: 'button', onclick: () => ledger(s) }, 'History'), h('button', { type: 'button', onclick: () => { body.replaceChildren(); import('./student360-ui.mjs?v=s3-2').then((m) => m.mountStudent360({ inst, call, body, studentId: s.id, back: () => students(false) })).catch((e) => body.append(h('p', { class: 'empty' }, 'Student 360 could not open: ' + (e && e.message ? e.message : 'try again.')))); } }, 'Student 360'), s.status !== 'archived' ? h('button', { type: 'button', onclick: () => form(s) }, 'Edit')", 'the student row buttons'],
]);
patch('public/institution.mjs', [
  ["'Attendance', 'Reports', 'Settings', 'Notifications'],", "'Attendance', 'Reports', 'Settings', 'Student 360', 'Notifications'],", "'Attendance', 'Reports', 'Settings', 'Notifications'],", 'the tuition menu'],
  ["'Announcements', 'Reports', 'Settings', 'Notifications'],", "'Announcements', 'Reports', 'Settings', 'Student 360', 'Notifications'],", "'Announcements', 'Reports', 'Settings', 'Notifications'],", 'the coaching menu'],
  ['student360-ui.mjs?v=s3-2', 'student360-ui.mjs?v=s3-1', 'student360-ui.mjs?v=s3-2', 'the Student 360 version'],
  ['tuition-ui.mjs?v=tc-37', 'tuition-ui.mjs?v=tc-36', 'tuition-ui.mjs?v=tc-37', 'the tuition screens version'],
]);
let n = 0, g = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); let s = h.s; const before = s;
  s = s.replace(/institution\.mjs\?v=tc-62/g, () => { n++; return 'institution.mjs?v=tc-63'; }); s = s.replace(/session-guard\.mjs\?v=sg-1/g, () => { g++; return 'session-guard.mjs?v=sg-2'; });
  if (s !== before) jobs.push({ ...h, out: s }); }
if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-63'))) stop('could not find any page that loads institution.mjs?v=tc-62.');
if (!g && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('session-guard.mjs?v=sg-2'))) stop('could not find any page that loads session-guard.mjs?v=sg-1.');
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
