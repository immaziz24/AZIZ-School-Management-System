// Phase 03: academic sessions for tuition and coaching. Safe to run twice. Writes nothing unless every spot is found.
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
const BLOCK = `
// ---- Phase 03: academic sessions (tuition and coaching) ----
const academicSessions03 = require('./academic-sessions').makeAcademicSessions({ db, HttpsError, Timestamp, text, validDate, todayIST, newId: newRecordId, studentIdRe: STUDENT_ID });
const sessionCall03 = (name, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '256MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return fn(ctx, data); }); };
sessionCall03('tuitionSessionList', (c, d) => academicSessions03.list(c, d));
sessionCall03('tuitionSessionGet', (c, d) => academicSessions03.get(c, d));
sessionCall03('tuitionSessionSave', (c, d) => academicSessions03.save(c, d));
sessionCall03('tuitionSessionSetCurrent', (c, d) => academicSessions03.setCurrent(c, d));
sessionCall03('tuitionSessionEnroll', (c, d) => academicSessions03.enroll(c, d), 120);
sessionCall03('tuitionSessionRollover', (c, d) => academicSessions03.rollover(c, d), 120);
sessionCall03('tuitionSessionClose', (c, d) => academicSessions03.close(c, d));
sessionCall03('tuitionSessionReopen', (c, d) => academicSessions03.reopen(c, d));
`;
{ const r = read('functions/index.js'); let s = r.s; let changed = false;
  const step = (mark, a, b, what) => { if (s.includes(mark)) return; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in functions/index.js (found ' + n + ').'); s = s.replace(a, () => b); changed = true; };
  step("assertOpen(ctx, data.date)", "  const checked = checkAttendanceEntries(data.entries, data.date);\n  if (checked.error) throw new HttpsError('invalid-argument', checked.error);", "  const checked = checkAttendanceEntries(data.entries, data.date);\n  if (checked.error) throw new HttpsError('invalid-argument', checked.error);\n  await academicSessions03.assertOpen(ctx, data.date);", 'attendance marking');
  step("assertOpenCycle(ctx, c.data().cycle)", "    const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');\n    if (amountPaise < c.data().paidPaise)", "    const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');\n    await academicSessions03.assertOpenCycle(ctx, c.data().cycle);\n    if (amountPaise < c.data().paidPaise)", 'fee charge change');
  step("assertOpenCycle(ctx, c.data().cycle);\n    const r = applyRelief", "    const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');\n    const r = applyRelief(", "    const c = await tx.get(ref); if (!c.exists) throw new HttpsError('not-found', 'Unknown charge.');\n    await academicSessions03.assertOpenCycle(ctx, c.data().cycle);\n    const r = applyRelief(", 'discount or waiver');
  if (!s.includes('const academicSessions03 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; changed = true; }
  if (changed) jobs.push({ ...r, out: s }); }
patch('public/institution.mjs', [
  ["'Reports', 'Settings', 'Sessions']", "'Attendance', 'Reports', 'Settings'],\n  coaching:", "'Attendance', 'Reports', 'Settings', 'Sessions'],\n  coaching:", 'the tuition menu'],
  ["'Announcements', 'Reports', 'Settings', 'Sessions']", "'Announcements', 'Reports', 'Settings'],\n  teacher:", "'Announcements', 'Reports', 'Settings', 'Sessions'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Sessions' && !isTeacher", "  let handled;\n  if (intel) {", "  let handled;\n  if (args.section === 'Sessions' && !isTeacher) {\n    handled = true; import('./sessions-ui.mjs?v=ss-1').then((m) => m.mountSessions(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Sessions could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (intel) {", 'the page dispatch'],
  ["args.section !== 'Settings' && args.section !== 'Sessions'", "args.section !== 'Settings') coachingExtras(args);", "args.section !== 'Settings' && args.section !== 'Sessions') coachingExtras(args);", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-52')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-52/g, 'institution.mjs?v=tc-53') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-53'))) stop('could not find any page that loads institution.mjs?v=tc-52.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('lifecycle-ui\\.mjs') && !h.s.includes('sessions-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('lifecycle-ui\\.mjs', 'lifecycle-ui\\.mjs|sessions-ui\\.mjs') }); }
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + jobs.length); console.log('Done.');
