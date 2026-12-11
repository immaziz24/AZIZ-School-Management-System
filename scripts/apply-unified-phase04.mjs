// Phase 04: Promotion Centre, transfers, graduation and corrections. Safe to run twice. Writes nothing unless every spot is found.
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
// ---- Phase 04: promotion, transfer, graduation (tuition and coaching) ----
const promotion04 = require('./promotion').makePromotion({ db, HttpsError, Timestamp, FieldValue, text, todayIST, newId: newRecordId, studentIdRe: STUDENT_ID });
const promotionCall04 = (name, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '512MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return fn(ctx, data); }); };
promotionCall04('tuitionPromotionCentre', (c, d) => promotion04.centre(c, d));
promotionCall04('tuitionPromotionPreview', (c, d) => promotion04.preview(c, d), 120);
promotionCall04('tuitionPromotionApply', (c, d) => promotion04.apply(c, d), 300);
promotionCall04('tuitionTransferPreview', (c, d) => promotion04.transferPreview(c, d), 120);
promotionCall04('tuitionTransferApply', (c, d) => promotion04.transfer(c, d), 300);
promotionCall04('tuitionPromotionReverse', (c, d) => promotion04.reverse(c, d));
promotionCall04('tuitionPromotionHistory', (c, d) => promotion04.history(c, d));
`;
{ const r = read('functions/index.js'); let s = r.s;
  if (!s.includes('const promotion04 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; jobs.push({ ...r, out: s }); } }
patch('public/institution.mjs', [
  ["'Settings', 'Sessions', 'Promotion'],\n  coaching:", "'Settings', 'Sessions'],\n  coaching:", "'Settings', 'Sessions', 'Promotion'],\n  coaching:", 'the tuition menu'],
  ["'Settings', 'Sessions', 'Promotion'],\n  teacher:", "'Settings', 'Sessions'],\n  teacher:", "'Settings', 'Sessions', 'Promotion'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Promotion' && !isTeacher", "  } else if (intel) {", "  } else if (args.section === 'Promotion' && !isTeacher) {\n    handled = true; import('./promotion-ui.mjs?v=pm-1').then((m) => m.mountPromotion(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Promotion could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (intel) {", 'the page dispatch'],
  ["args.section !== 'Promotion') coachingExtras", "args.section !== 'Sessions') coachingExtras(args);", "args.section !== 'Sessions' && args.section !== 'Promotion') coachingExtras(args);", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-53')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-53/g, 'institution.mjs?v=tc-54') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-54'))) stop('could not find any page that loads institution.mjs?v=tc-53.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('sessions-ui\\.mjs') && !h.s.includes('promotion-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('sessions-ui\\.mjs', 'sessions-ui\\.mjs|promotion-ui\\.mjs') }); }
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + jobs.length); console.log('Done.');
