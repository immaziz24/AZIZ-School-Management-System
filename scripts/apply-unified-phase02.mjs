// Unified roadmap Phase 02: student pause with dates, scheduled pause and resume, temporary leave, permanent discontinuation.
// Run:  node scripts\apply-unified-phase02.mjs     (safe to run twice; it stops with a message if a place is not found)
import fs from 'node:fs';
import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]) : [];
const jobs = []; const note = [];
const put = (o, s) => jobs.push({ ...o, out: s });
const once = (s, re, what) => { const m = s.match(new RegExp(re.source, re.flags.replace('g', '') + 'g')); if (!m || m.length !== 1) stop('could not find ' + what + (m ? ' exactly once (found ' + m.length + ')' : '') + '.'); };

// 1. Backend: the new callables and the daily job, added at the end of functions/index.js.
const ix = read('functions/index.js');
if (!ix.s.includes('unified-phase02')) {
  if (!fs.existsSync('functions/student-lifecycle.js')) stop('functions/student-lifecycle.js is missing.');
  const block = `
// unified-phase02: dated student lifecycle (pause, leave, resume, discontinue). Owner only. Never touches fee charges.
const studentLifecycle02 = require('./student-lifecycle').makeStudentLifecycle({ db, HttpsError, Timestamp, FieldValue, text, validDate, todayIST, studentIdRe: STUDENT_ID });
exports.studentLifecycleChange = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return studentLifecycle02.change(ctx, data); });
exports.studentLifecycleCancel = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return studentLifecycle02.cancel(ctx, data); });
exports.studentLifecycleHistory = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return studentLifecycle02.history(ctx, data); });
exports.studentLifecycleDaily = onSchedule({ schedule: '20 0 * * *', timeZone: 'Asia/Kolkata', memory: '256MiB', timeoutSeconds: 300 }, async () => { await studentLifecycle02.runDue(Date.now()); });
`;
  let s = ix.s; if (!s.endsWith('\n')) s += '\n';
  put(ix, s + block); note.push('functions/index.js: added 4 functions');
} else note.push('functions/index.js: already done');
const ix2 = jobs.find((j) => j.f === ix.f) || { s: ix.s, out: ix.s, f: ix.f, crlf: ix.crlf };
if (!ix2.out.includes('lifecycleKind: s.lifecycleKind')) {
  once(ix2.out, /status: s\.status, notes: s\.notes \}\)\);/, 'the student list row in tuitionStudentList');
  const s2 = ix2.out.replace('status: s.status, notes: s.notes }));', "status: s.status, lifecycleKind: s.lifecycleKind || '', notes: s.notes }));");
  if (jobs.includes(ix2)) ix2.out = s2; else put(ix, s2);
}

// 2. Students screen: Pause and a new "Leave / schedule" button open the dialog.
const tu = read('public/tuition-ui.mjs');
if (!tu.s.includes('lifecycle-ui.mjs')) {
  once(tu.s, /const change = \(s, to\) => \{/, 'the change function in tuition-ui.mjs');
  const pauseRe = /s\.status === 'active' \? h\('button', \{ type: 'button', onclick: \(\) => change\(s, 'inactive'\) \}, 'Pause'\) : null,/;
  once(tu.s, pauseRe, 'the Pause button in tuition-ui.mjs');
  let s = tu.s.replace('const change = (s, to) => {', "const openLifecycle = (s) => import('./lifecycle-ui.mjs?v=lc-1').then((m) => m.openLifecycle({ student: s, api, reload: draw })).catch((e) => window.alert(failText(e))); const change = (s, to) => {");
  s = s.replace(pauseRe, "s.status === 'active' ? h('button', { type: 'button', onclick: () => openLifecycle(s) }, 'Pause') : null, s.status !== 'archived' ? h('button', { type: 'button', onclick: () => openLifecycle(s) }, 'Leave / schedule') : null,");
  put(tu, s); note.push('public/tuition-ui.mjs: Pause and Leave / schedule buttons');
} else note.push('public/tuition-ui.mjs: already done');

// 3. New version tags so browsers fetch the changed files.
const inst = read('public/institution.mjs');
if (inst.s.includes('./tuition-ui.mjs?v=tc-31')) { put(inst, inst.s.replace('./tuition-ui.mjs?v=tc-31', './tuition-ui.mjs?v=tc-32')); note.push('public/institution.mjs: tuition-ui tag tc-32'); }
else if (!inst.s.includes('./tuition-ui.mjs?v=tc-32')) stop('could not find the tuition-ui tag in institution.mjs.');
let html = 0;
for (const f of walk('public').filter((x) => x.endsWith('.html'))) { const h = read(f); if (h.s.includes('institution.mjs?v=tc-48')) { put(h, h.s.replace(/institution\.mjs\?v=tc-48/g, 'institution.mjs?v=tc-49')); html++; } }
note.push('HTML pages with the new institution tag: ' + html);

// 4. Allow the new file on the server.
const ht = read('.htaccess');
if (!/lifecycle-ui\\\.mjs/.test(ht.s)) { once(ht.s, /gst-admin\\\.mjs/, 'gst-admin\\.mjs in .htaccess'); put(ht, ht.s.replace('gst-admin\\.mjs', 'gst-admin\\.mjs|lifecycle-ui\\.mjs')); note.push('.htaccess: allowed lifecycle-ui.mjs'); }

// Nothing is written until every place was found.
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log(note.join('\n')); console.log('Done.');
