// Phase 09: Analytics. Safe to run twice. Writes nothing unless every spot is found.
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
if (!fs.existsSync('functions/analytics.js')) stop('functions/analytics.js is missing.'); if (!fs.existsSync('public/analytics-ui.mjs')) stop('public/analytics-ui.mjs is missing.');
const BLOCK = `
// ---- Phase 09: Analytics (status, growth, retention, session fees, older dues, promotion progress, expected vs received) ----
const analytics09 = require('./analytics');
const analyticsEngine09 = analytics09.makeAnalytics({ HttpsError, text, validDate, todayIST });
exports.tuitionAnalytics = onCall({ memory: '1GiB', timeoutSeconds: 120 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return analyticsEngine09.report(ctx, data); });
`;
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const notify08 =')) stop('Phase 08 is not in functions/index.js yet.');
  for (const name of ['onSchedule', 'logger', 'requireInstitution']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js.');
  if (!s.includes('const analytics09 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; jobs.push({ ...r, out: s }); } }
patch('public/institution.mjs', [
  ["'Notifications', 'Analytics'],\n  coaching:", "'Import', 'Notifications'],\n  coaching:", "'Import', 'Notifications', 'Analytics'],\n  coaching:", 'the tuition menu'],
  ["'Notifications', 'Analytics'],\n  teacher:", "'Import', 'Notifications'],\n  teacher:", "'Import', 'Notifications', 'Analytics'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Analytics' && !isTeacher", "  } else if (args.section === 'Notifications' && !isTeacher) {", "  } else if (args.section === 'Analytics' && !isTeacher) {\n    handled = true; import('./analytics-ui.mjs?v=an-1').then((m) => m.mountAnalytics(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Analytics could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (args.section === 'Notifications' && !isTeacher) {", 'the menu dispatch'],
  ["args.section !== 'Analytics') coachingExtras", "args.section !== 'Notifications') coachingExtras(args);", "args.section !== 'Notifications' && args.section !== 'Analytics') coachingExtras(args);", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-59')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-59/g, 'institution.mjs?v=tc-60') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-60'))) stop('could not find any page that loads institution.mjs?v=tc-59.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('notify-ui\\.mjs') && !h.s.includes('analytics-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('notify-ui\\.mjs', 'notify-ui\\.mjs|analytics-ui\\.mjs') }); }
// one job per file: later jobs build on earlier ones
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
