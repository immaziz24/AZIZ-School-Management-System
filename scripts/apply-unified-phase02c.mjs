// Phase 02 part C: the lifecycle functions get names the speed gateway accepts (it only passes tuition..., coaching..., institution... names),
// and the new page versions are published. Safe to run twice.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name))) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []);
const jobs = []; const note = [];
const ix = read('functions/index.js'); let s = ix.s;
if (s.includes('exports.tuitionStudentLifecycleChange')) note.push('functions/index.js: already done');
else {
  for (const n of ['Change', 'Cancel', 'History']) { if (s.split('exports.studentLifecycle' + n + ' = ').length !== 2) stop('could not find studentLifecycle' + n + ' in functions/index.js.'); s = s.replace('exports.studentLifecycle' + n + ' = ', 'exports.tuitionStudentLifecycle' + n + ' = '); }
  jobs.push({ ...ix, out: s }); note.push('functions/index.js: 3 functions renamed');
}
const tu = read('public/tuition-ui.mjs');
if (tu.s.includes('lifecycle-ui.mjs?v=lc-2')) { jobs.push({ ...tu, out: tu.s.replace('lifecycle-ui.mjs?v=lc-2', 'lifecycle-ui.mjs?v=lc-3') }); note.push('public/tuition-ui.mjs: dialog tag lc-3'); }
else if (!tu.s.includes('lifecycle-ui.mjs?v=lc-3')) stop('could not find the dialog tag in tuition-ui.mjs.');
const inst = read('public/institution.mjs');
if (inst.s.includes('./tuition-ui.mjs?v=tc-33')) { jobs.push({ ...inst, out: inst.s.replace('./tuition-ui.mjs?v=tc-33', './tuition-ui.mjs?v=tc-34') }); note.push('public/institution.mjs: tag tc-34'); }
else if (!inst.s.includes('./tuition-ui.mjs?v=tc-34')) stop('could not find the tuition-ui tag in institution.mjs.');
let n = 0; for (const f of walk('public')) { const h = read(f); if (h.s.includes('institution.mjs?v=tc-50')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-50/g, 'institution.mjs?v=tc-51') }); n++; } }
note.push('HTML pages updated: ' + n);
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log(note.join('\n')); console.log('Done.');
