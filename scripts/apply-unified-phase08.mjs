// Phase 08: Notifications (reminders, confirmations, follow-ups worklist). Safe to run twice. Writes nothing unless every spot is found.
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
if (!fs.existsSync('functions/notify.js')) stop('functions/notify.js is missing.'); if (!fs.existsSync('public/notify-ui.mjs')) stop('public/notify-ui.mjs is missing.');
const BLOCK = `
// ---- Phase 08: Notifications worklist (reminders, confirmations, follow-ups) ----
const notify08 = require('./notify');
const notifyEngine08 = notify08.makeNotify({ db, HttpsError, Timestamp, text, validDate, todayIST, studentIdRe: STUDENT_ID });
const notifyCall08 = (name, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '512MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return fn(ctx, data); }); };
notifyCall08('tuitionNotifyList', (c, d) => notifyEngine08.list(c, d), 90);
notifyCall08('tuitionNotifyRefresh', (c) => notifyEngine08.refresh(c), 120);
notifyCall08('tuitionNotifyMark', (c, d) => notifyEngine08.mark(c, d));
notifyCall08('tuitionNotifyPrefsGet', (c) => notifyEngine08.prefsGet(c));
notifyCall08('tuitionNotifyPrefsSave', (c, d) => notifyEngine08.prefsSave(c, d));
notifyCall08('tuitionNotifyConsent', (c, d) => notifyEngine08.consent(c, d));
notifyCall08('tuitionNotifyOptedOut', (c) => notifyEngine08.optedOut(c));
exports.notifyDaily08 = onSchedule({ schedule: '0 8 * * *', timeZone: 'Asia/Kolkata', memory: '512MiB', timeoutSeconds: 540 }, async () => {
  let last = null; let count = 0;
  for (;;) {
    let q = db.collection('institutions').where('status', '==', 'active').orderBy('__name__').limit(100); if (last) q = q.startAfter(last);
    const page = await q.get(); if (page.empty) break;
    for (const d of page.docs) {
      if (d.data().type !== 'tuition' && d.data().type !== 'coaching') continue;
      try { await notifyEngine08.refresh({ tenantId: d.id, inst: d.data(), ref: d.ref, col: (n) => db.collection('institutions/' + d.id + '/' + n), doc: (p) => db.doc('institutions/' + d.id + '/' + p) }); count += 1; }
      catch (error) { logger.error('Could not build notifications for ' + d.id, error); }
    }
    last = page.docs[page.docs.length - 1];
  }
  logger.info('Notification worklists refreshed for ' + count + ' institutions');
});
`;
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const migration07 =')) stop('Phase 07 is not in functions/index.js yet.');
  for (const name of ['onSchedule', 'logger', 'requireInstitution']) if (!new RegExp('\\b' + name + '\\b').test(s)) stop('could not find ' + name + ' in functions/index.js.');
  if (!s.includes('const notify08 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; jobs.push({ ...r, out: s }); } }
patch('public/institution.mjs', [
  ["'Import', 'Notifications'],\n  coaching:", "'Student 360', 'Import'],\n  coaching:", "'Student 360', 'Import', 'Notifications'],\n  coaching:", 'the tuition menu'],
  ["'Import', 'Notifications'],\n  teacher:", "'Student 360', 'Import'],\n  teacher:", "'Student 360', 'Import', 'Notifications'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Notifications' && !isTeacher", "  } else if (args.section === 'Import' && !isTeacher) {", "  } else if (args.section === 'Notifications' && !isTeacher) {\n    handled = true; import('./notify-ui.mjs?v=nf-1').then((m) => m.mountNotify(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Notifications could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (args.section === 'Import' && !isTeacher) {", 'the menu dispatch'],
  ["args.section !== 'Notifications') coachingExtras", "args.section !== 'Import') coachingExtras(args);", "args.section !== 'Import' && args.section !== 'Notifications') coachingExtras(args);", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-58')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-58/g, 'institution.mjs?v=tc-59') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-59'))) stop('could not find any page that loads institution.mjs?v=tc-58.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('import-ui\\.mjs') && !h.s.includes('notify-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('import-ui\\.mjs', 'import-ui\\.mjs|notify-ui\\.mjs') }); }
// one job per file: later jobs build on earlier ones
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
