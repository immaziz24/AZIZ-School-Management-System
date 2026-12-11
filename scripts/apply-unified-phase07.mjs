// Phase 07: Import (students, old dues), duplicate checks, reconciliation. Safe to run twice. Writes nothing unless every spot is found.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const jobs = [];
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [mark, a, b, what] of steps) { if (s.includes(mark)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
if (!fs.existsSync('functions/student-import.js')) stop('functions/student-import.js is missing.'); if (!fs.existsSync('public/import-ui.mjs')) stop('public/import-ui.mjs is missing.');
const BLOCK = `
// ---- Phase 07: Import students and old dues (preview, commit, reconcile) ----
const migration07 = require('./student-import');
const migrationEngine07 = migration07.makeMigration({ db, HttpsError, Timestamp, FieldValue, text, validDate, todayIST, newId: newRecordId, checkStudent, studentFields, cycleOf, rupeesToPaise, openingAdd: (c, d) => feeEngine05.openingAdd(c, d), studentIdRe: STUDENT_ID });
const importCall07 = (name, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '512MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return fn(ctx, data); }); };
importCall07('tuitionImportPreview', (c, d) => migrationEngine07.preview(c, d), 120);
importCall07('tuitionImportCommit', (c, d) => migrationEngine07.commit(c, d), 300);
importCall07('tuitionImportReconcile', (c, d) => migrationEngine07.reconcile(c, d), 120);
importCall07('tuitionImportList', (c, d) => migrationEngine07.list(c, d));
`;
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const student360 =')) stop('Phase 06 is not in functions/index.js yet.');
  for (const name of ['checkStudent', 'studentFields', 'cycleOf', 'rupeesToPaise', 'FieldValue']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js.');
  if (!s.includes('const migration07 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; jobs.push({ ...r, out: s }); } }
patch('public/institution.mjs', [
  ["'Student 360', 'Import'],\n  coaching:", "'Fee Centre', 'Student 360'],\n  coaching:", "'Fee Centre', 'Student 360', 'Import'],\n  coaching:", 'the tuition menu'],
  ["'Student 360', 'Import'],\n  teacher:", "'Fee Centre', 'Student 360'],\n  teacher:", "'Fee Centre', 'Student 360', 'Import'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Import' && !isTeacher", "  } else if (args.section === 'Student 360') {", "  } else if (args.section === 'Import' && !isTeacher) {\n    handled = true; import('./import-ui.mjs?v=im-1').then((m) => m.mountImport(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Import could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (args.section === 'Student 360') {", 'the menu dispatch'],
  ["args.section !== 'Import') coachingExtras", "args.section !== 'Student 360') coachingExtras(args);", "args.section !== 'Student 360' && args.section !== 'Import') coachingExtras(args);", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-57')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-57/g, 'institution.mjs?v=tc-58') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-58'))) stop('could not find any page that loads institution.mjs?v=tc-57.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('student360-ui\\.mjs') && !h.s.includes('import-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('student360-ui\\.mjs', 'student360-ui\\.mjs|import-ui\\.mjs') }); }
// one job per file: later jobs build on earlier ones
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
