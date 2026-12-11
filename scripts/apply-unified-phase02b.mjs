// Unified roadmap Phase 02, part B: Activate and Archive go through the dated lifecycle too, and attendance understands paused periods.
// Run AFTER apply-unified-phase02.mjs:  node scripts\apply-unified-phase02b.mjs   (safe to run twice)
import fs from 'node:fs';
import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]) : [];
const count = (s, needle) => s.split(needle).length - 1;
const jobs = []; const note = [];
const put = (o, s) => { const j = jobs.find((x) => x.f === o.f); if (j) j.out = s; else jobs.push({ ...o, out: s }); };

// 1. Students screen: Activate becomes Resume or Restore, Archive records a reason and a date.
const tu = read('public/tuition-ui.mjs');
if (!tu.s.includes('lifecycle-ui.mjs')) stop('run apply-unified-phase02.mjs first.');
if (!tu.s.includes("openLifecycle(s, 'archive')")) {
  const helperOld = "const openLifecycle = (s) => import('./lifecycle-ui.mjs?v=lc-1').then((m) => m.openLifecycle({ student: s, api, reload: draw })).catch((e) => window.alert(failText(e)));";
  const actRe = /s\.status !== 'active' \? h\('button', \{ type: 'button', onclick: \(\) => change\(s, 'active'\) \}, 'Activate'\) : null,/g;
  const arcOld = "onclick: () => change(s, 'archived') }, 'Archive')";
  if (count(tu.s, helperOld) !== 1) stop('could not find the lifecycle helper in tuition-ui.mjs.');
  if ((tu.s.match(actRe) || []).length !== 1) stop('could not find the Activate button in tuition-ui.mjs.');
  if (count(tu.s, arcOld) !== 1) stop('could not find the Archive button in tuition-ui.mjs.');
  let s = tu.s.replace(helperOld, "const openLifecycle = (s, preset) => import('./lifecycle-ui.mjs?v=lc-2').then((m) => m.openLifecycle({ student: s, api, reload: draw, preset })).catch((e) => { const b = document.createElement('div'); b.setAttribute('role', 'alert'); b.textContent = 'Could not open the student dialog. ' + ((e && e.message) || ''); b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#b00020;color:#fff;padding:10px;text-align:center'; document.body.append(b); setTimeout(() => b.remove(), 9000); });");
  s = s.replace(actRe, "s.status !== 'active' ? h('button', { type: 'button', onclick: () => openLifecycle(s, s.status === 'archived' ? 'restore' : 'resume') }, s.status === 'archived' ? 'Restore' : 'Resume') : null,");
  s = s.replace(arcOld, "onclick: () => openLifecycle(s, 'archive') }, 'Archive')");
  put(tu, s); note.push('public/tuition-ui.mjs: Resume, Restore and Archive use the dialog');
} else note.push('public/tuition-ui.mjs: already done');
const inst = read('public/institution.mjs');
if (inst.s.includes('./tuition-ui.mjs?v=tc-32')) { put(inst, inst.s.replace('./tuition-ui.mjs?v=tc-32', './tuition-ui.mjs?v=tc-33')); note.push('public/institution.mjs: tag tc-33'); }
else if (!inst.s.includes('./tuition-ui.mjs?v=tc-33')) stop('could not find the tuition-ui tag in institution.mjs.');
let html = 0;
for (const f of walk('public').filter((x) => x.endsWith('.html'))) { const h = read(f); if (h.s.includes('institution.mjs?v=tc-49')) { put(h, h.s.replace(/institution\.mjs\?v=tc-49/g, 'institution.mjs?v=tc-50')); html++; } }
note.push('HTML pages with the new tag: ' + html);

// 2. Attendance: who is expected on a date comes from the dated periods.
const ix = read('functions/index.js');
if (!ix.s.includes('studentsExpectedOn')) {
  const getOld = "const students = await ctx.col('students').where('status', '==', 'active').limit(600).get();\n  const mine = students.docs.filter((d) => d.data().batchId === batchId).sort(";
  const markOld = "if (!s.exists || s.data().status !== 'active' || s.data().batchId !== batchId) throw new HttpsError('failed-precondition', 'Every student must be active and assigned to this batch.');";
  if (count(ix.s, getOld) !== 1) stop('could not find the attendance list in functions/index.js (found ' + count(ix.s, getOld) + ').');
  if (count(ix.s, markOld) !== 1) stop('could not find the attendance save check in functions/index.js (found ' + count(ix.s, markOld) + ').');
  let s = ix.s.replace(getOld, "const students = { docs: await require('./student-lifecycle').studentsExpectedOn(ctx, date) }; // unified-phase02: paused periods are not absences\n  const mine = students.docs.filter((d) => d.data().batchId === batchId).sort(");
  s = s.replace(markOld, "if (!s.exists || !require('./student-lifecycle').expectedOn(s.data(), data.date) || s.data().batchId !== batchId) throw new HttpsError('failed-precondition', 'Every student must be active on that date and assigned to this batch.');");
  put(ix, s); note.push('functions/index.js: attendance uses paused periods');
} else note.push('functions/index.js: already done');

for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log(note.join('\n')); console.log('Done.');
