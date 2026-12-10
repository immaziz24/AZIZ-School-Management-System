// Four-plan Phase 05: the public pages told Google the main address is azizschoolmanagement.plateria.in.
// This changes the page address tags (canonical, og:url, structured data) in public/site/*.html to https://azizschoolmanagementsystem.com.
// It does not touch school.html (each school's own page) or the school web-name settings. Safe to re-run.
import fs from 'node:fs';
const OLD = /https:\/\/azizschoolmanagement\.plateria\.in/g; const NEW = 'https://azizschoolmanagementsystem.com';
let n = 0;
for (const f of fs.readdirSync('public/site').filter((x) => x.endsWith('.html'))) {
  const p = 'public/site/' + f; const raw = fs.readFileSync(p, 'utf8');
  if (!OLD.test(raw)) { OLD.lastIndex = 0; continue; } OLD.lastIndex = 0;
  fs.writeFileSync(p, raw.replace(OLD, NEW)); n++; console.log('edited ' + p);
}
console.log(n ? n + ' pages changed' : 'already done');
