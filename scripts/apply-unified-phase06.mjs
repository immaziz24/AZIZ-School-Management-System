// Phase 06: Student 360 profile. Safe to run twice. Writes nothing unless every spot is found.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const jobs = [];
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [mark, a, b, what] of steps) {
    if (s.includes(mark)) continue;
    const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').');
    s = s.replace(a, () => b); changed = true;
  }
  if (changed) jobs.push({ ...r, out: s });
}
if (!fs.existsSync('functions/student360.js')) stop('functions/student360.js is missing.');
if (!fs.existsSync('public/student360-ui.mjs')) stop('public/student360-ui.mjs is missing.');
const BLOCK = `
// ---- Phase 06: Student 360 profile (timeline, notes, guardian log, documents register, certificates) ----
const student360 = require('./student360');
const s360canReach = async (c, st) => { if (c.role === 'owner') return true; if (!st || !st.batchId) return false; const b = await c.doc('batches/' + st.batchId).get(); return b.exists && canReachBatch(c, b.data()); };
const s360Engine = student360.makeStudent360({ db, HttpsError, Timestamp, text, validDate, todayIST, newId: newRecordId, studentIdRe: STUDENT_ID, statement: (c, d) => feeEngine05.statement(c, d), canReach: s360canReach });
const s360Call = (name, roles, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '512MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireMember(request, data, roles); return fn(ctx, data); }); };
s360Call('tuitionStudent360Get', ['owner', 'teacher'], (c, d) => s360Engine.profile(c, d), 120);
s360Call('tuitionStudentFind', ['owner', 'teacher'], (c, d) => s360Engine.find(c, d));
s360Call('tuitionStudentNoteAdd', ['owner', 'teacher'], (c, d) => s360Engine.noteAdd(c, d));
s360Call('tuitionStudentNoteHide', ['owner', 'teacher'], (c, d) => s360Engine.noteHide(c, d));
s360Call('tuitionStudentCommAdd', ['owner'], (c, d) => s360Engine.commAdd(c, d));
s360Call('tuitionStudentDocSave', ['owner'], (c, d) => s360Engine.docSave(c, d));
s360Call('tuitionCertificateIssue', ['owner'], (c, d) => s360Engine.certIssue(c, d));
`;
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const feeCentre05 =')) stop('Phase 05 is not in functions/index.js yet (feeCentre05 missing).');
  if (!/\bcanReachBatch\b/.test(s)) stop('could not find canReachBatch in functions/index.js.');
  if (!s.includes('const student360 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; jobs.push({ ...r, out: s }); } }
patch('public/institution.mjs', [
  ["'Fee Centre', 'Student 360'],\n  coaching:", "'Sessions', 'Promotion', 'Fee Centre'],\n  coaching:", "'Sessions', 'Promotion', 'Fee Centre', 'Student 360'],\n  coaching:", 'the tuition menu'],
  ["'Fee Centre', 'Student 360'],\n  teacher:", "'Sessions', 'Promotion', 'Fee Centre'],\n  teacher:", "'Sessions', 'Promotion', 'Fee Centre', 'Student 360'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Student 360'", "  } else if (intel) {", "  } else if (args.section === 'Student 360') {\n    handled = true; import('./student360-ui.mjs?v=s3-1').then((m) => m.mountStudent360(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Student 360 could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (intel) {", 'the menu dispatch'],
  ["args.section !== 'Student 360') coachingExtras", "args.section !== 'Fee Centre') coachingExtras(args);", "args.section !== 'Fee Centre' && args.section !== 'Student 360') coachingExtras(args);", 'the coaching extras guard'],
]);
{ const prior = jobs.find((j) => j.f === 'public/institution.mjs'); const r = prior ? { ...prior, s: prior.out } : read('public/institution.mjs'); const m = r.s.match(/\n  teacher: \[([^\]]*)\]/); if (m && !m[1].includes('Student 360')) { const out = r.s.replace(m[0], () => '\n  teacher: [' + m[1] + ", 'Student 360']"); if (prior) prior.out = out; else jobs.push({ ...r, out }); } else if (!m) console.log('Note: teacher menu not found, so teachers do not get Student 360 yet (owners do).'); }
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-56')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-56/g, 'institution.mjs?v=tc-57') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-57'))) stop('could not find any page that loads institution.mjs?v=tc-56.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('fee-centre-ui\\.mjs') && !h.s.includes('student360-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('fee-centre-ui\\.mjs', 'fee-centre-ui\\.mjs|student360-ui\\.mjs') }); }
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + jobs.length); console.log('Done.');
