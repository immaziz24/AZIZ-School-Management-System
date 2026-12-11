// Phase 04 fix: Sessions page showed the word "null"; Promotion suggests the next class. New page versions so browsers load them.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const jobs = [];
const inst = read('public/institution.mjs'); let s = inst.s;
for (const [a, b] of [['sessions-ui.mjs?v=ss-1', 'sessions-ui.mjs?v=ss-2'], ['promotion-ui.mjs?v=pm-1', 'promotion-ui.mjs?v=pm-2']]) { if (s.includes(b)) continue; if (s.split(a).length !== 2) stop('could not find ' + a + ' in public/institution.mjs.'); s = s.replace(a, b); }
let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f) || f.replace(/\\/g, '/').endsWith('public/institution.mjs')) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-54')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-54/g, 'institution.mjs?v=tc-55') }); n++; } }
s = s.replace(/institution\.mjs\?v=tc-54/g, 'institution.mjs?v=tc-55');
if (s !== inst.s) jobs.push({ ...inst, out: s });
if (!jobs.length && !n && !walk('public').some((f) => /\.html$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-55'))) stop('could not find any page that loads institution.mjs?v=tc-54.');
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + jobs.length); console.log('Done.');
