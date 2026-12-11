// Phase 02 part D: new page versions so the browser loads the dialog that shows guardian, mobile and ID. Safe to run twice.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name))) : e.name.endsWith('.html') ? [path.join(d, e.name)] : []);
const jobs = []; const swap = (file, a, b, what) => { const r = read(file); if (r.s.includes(a)) jobs.push({ ...r, out: r.s.replace(a, b) }); else if (!r.s.includes(b)) stop('could not find ' + what + '.'); };
swap('public/tuition-ui.mjs', 'lifecycle-ui.mjs?v=lc-3', 'lifecycle-ui.mjs?v=lc-4', 'the dialog tag in tuition-ui.mjs');
swap('public/institution.mjs', './tuition-ui.mjs?v=tc-34', './tuition-ui.mjs?v=tc-35', 'the tuition-ui tag in institution.mjs');
let n = 0; for (const f of walk('public')) { const h = read(f); if (h.s.includes('institution.mjs?v=tc-51')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-51/g, 'institution.mjs?v=tc-52') }); n++; } }
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + jobs.length + ' (pages: ' + n + ')'); console.log('Done.');
