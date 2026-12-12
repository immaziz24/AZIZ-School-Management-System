// Phase 10d: "Back to students" works (clears the page first), the extra "Find another student" button is gone when you came from the Students list, and the History button is removed from the student row.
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
patch('public/student360-ui.mjs', [["back ? null : el('button'", "el('button', { type: 'button', onclick: () => { S.p = null; draw(); } }, '← Find another student'), ", "back ? null : el('button', { type: 'button', onclick: () => { S.p = null; draw(); } }, '← Find another student'), ", 'the find-another button']]);
patch('public/tuition-ui.mjs', [
  ["back: () => { body.replaceChildren(); students(false); } }", 'back: () => students(false) }', 'back: () => { body.replaceChildren(); students(false); } }', 'the back button'],
  ["h('td', { class: 'row-actions' }, h('button', { type: 'button', onclick: () => { body.replaceChildren(); import(", "h('button', { type: 'button', onclick: () => ledger(s) }, 'History'), h('button', { type: 'button', onclick: () => { body.replaceChildren(); import('./student360-ui.mjs?v=s3-2')", "h('button', { type: 'button', onclick: () => { body.replaceChildren(); import('./student360-ui.mjs?v=s3-2')", 'the History button'],
]);
{ const r = read('public/tuition-ui.mjs'); jobs.push({ ...r, out: r.s.replace(/student360-ui\.mjs\?v=s3-2/g, 'student360-ui.mjs?v=s3-3') }); }
patch('public/institution.mjs', [
  ['student360-ui.mjs?v=s3-3', 'student360-ui.mjs?v=s3-2', 'student360-ui.mjs?v=s3-3', 'the Student 360 version'],
  ['tuition-ui.mjs?v=tc-38', 'tuition-ui.mjs?v=tc-37', 'tuition-ui.mjs?v=tc-38', 'the tuition screens version'],
]);
let n = 0;
for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); const s = h.s.replace(/institution\.mjs\?v=tc-63/g, () => { n++; return 'institution.mjs?v=tc-64'; }); if (s !== h.s) jobs.push({ ...h, out: s }); }
if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-64'))) stop('could not find any page that loads institution.mjs?v=tc-63.');
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
