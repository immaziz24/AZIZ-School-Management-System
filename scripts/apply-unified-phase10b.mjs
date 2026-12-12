// Phase 10b: Sessions, Promotion, Fee Centre, Import, Analytics and Control move inside Settings (next to Centre Profile ... Data & Privacy).
// Safe to run twice. Writes nothing unless every spot is found.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
var jobs = [];
const read = (f) => { const prev = [...jobs].reverse().find((j) => j.f === f); if (prev) return { f, crlf: prev.crlf, s: prev.out }; if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [mark, a, b, what] of steps) { if (s.includes(mark)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (changed) jobs.push({ ...r, out: s });
}
const EMBED = `['sessions', 'Sessions', 'layers'], ['promotion', 'Promotion', 'user'], ['feecentre', 'Fee Centre', 'wallet'], ['import', 'Import', 'layers'], ['analytics', 'Analytics', 'arrow'], ['control', 'Control', 'shield']];
  // Phase 10b: these screens live inside Settings now. Each one is its own file, opened only when its tab is chosen.
  const embed = (load, fn, name) => () => { const host = h('div', { class: 'spane-embed' }); host.append(h('p', { class: 'hint', role: 'status' }, 'Loading.'));
    load().then((m) => { host.replaceChildren(); return m[fn]({ inst, call: api, h, body: host, go }); }).catch((e) => host.replaceChildren(h('p', { class: 'empty' }, name + ' could not open: ' + (e && e.message ? e.message : 'try again.')))); return host; };
  const EMBEDS = { sessions: embed(() => import('./sessions-ui.mjs?v=ss-2'), 'mountSessions', 'Sessions'), promotion: embed(() => import('./promotion-ui.mjs?v=pm-2'), 'mountPromotion', 'Promotion'), feecentre: embed(() => import('./fee-centre-ui.mjs?v=fc-1'), 'mountFeeCentre', 'Fee Centre'),
    import: embed(() => import('./import-ui.mjs?v=im-1'), 'mountImport', 'Import'), analytics: embed(() => import('./analytics-ui.mjs?v=an-1'), 'mountAnalytics', 'Analytics'), control: embed(() => import('./control-ui.mjs?v=ct-1'), 'mountControl', 'Control Centre') };`;
patch('public/academic-ui.mjs', [
  ["'sessions', 'promotion', 'feecentre'", "const SECS = ['profile', 'academic', 'fees', 'branding', 'account', 'privacy'];", "const SECS = ['profile', 'academic', 'fees', 'branding', 'account', 'privacy', 'sessions', 'promotion', 'feecentre', 'import', 'analytics', 'control'];", 'the settings section list'],
  ["['sessions', 'Sessions', 'layers']", "['privacy', 'Data & Privacy', 'shield']];", "['privacy', 'Data & Privacy', 'shield'], " + EMBED, 'the settings menu'],
  ['...EMBEDS }', 'privacy: privacySec };', 'privacy: privacySec, ...EMBEDS };', 'the settings screens'],
]);
const OLD_T = "'Attendance', 'Reports', 'Settings', 'Sessions', 'Promotion', 'Fee Centre', 'Student 360', 'Import', 'Notifications', 'Analytics', 'Control'],";
const OLD_C = "'Announcements', 'Reports', 'Settings', 'Sessions', 'Promotion', 'Fee Centre', 'Student 360', 'Import', 'Notifications', 'Analytics', 'Control'],";
patch('public/institution.mjs', [
  ["'Attendance', 'Reports', 'Settings', 'Student 360', 'Notifications'],", OLD_T, "'Attendance', 'Reports', 'Settings', 'Student 360', 'Notifications'],", 'the tuition menu'],
  ["'Announcements', 'Reports', 'Settings', 'Student 360', 'Notifications'],", OLD_C, "'Announcements', 'Reports', 'Settings', 'Student 360', 'Notifications'],", 'the coaching menu'],
  ['const MOVED10 =', "let current = (() => { try { return decodeURIComponent(location.hash.slice(1).split('/')[0]) || 'Dashboard'; } catch { return 'Dashboard'; } })();",
    "let current = (() => { try { return decodeURIComponent(location.hash.slice(1).split('/')[0]) || 'Dashboard'; } catch { return 'Dashboard'; } })();\n// Old links such as #Sessions now open the same screen inside Settings.\nconst MOVED10 = { Sessions: 'sessions', Promotion: 'promotion', 'Fee Centre': 'feecentre', Import: 'import', Analytics: 'analytics', Control: 'control' };\nif (MOVED10[current]) { try { history.replaceState(null, '', '#Settings/' + MOVED10[current]); } catch { /* the address stays */ } current = 'Settings'; }", 'the first screen choice'],
  ['tuition-ui.mjs?v=tc-36', 'tuition-ui.mjs?v=tc-35', 'tuition-ui.mjs?v=tc-36', 'the tuition screens version'],
  ['coaching-ui.mjs?v=tc-26', 'coaching-ui.mjs?v=tc-25', 'coaching-ui.mjs?v=tc-26', 'the coaching screens version'],
]);
{ const f = 'public/tuition-ui.mjs'; const r = read(f); if (r.s.includes('academic-ui.mjs?v=ac-16')) { if (r.s.split('academic-ui.mjs?v=ac-16').length !== 2) stop('academic-ui version appears more than once in ' + f + '.'); jobs.push({ ...r, out: r.s.replace('academic-ui.mjs?v=ac-16', 'academic-ui.mjs?v=ac-17') }); } else if (!r.s.includes('academic-ui.mjs?v=ac-17')) stop('could not find the academic-ui version in ' + f + '.'); }
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f) || f.endsWith('institution.mjs') && false) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-61')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-61/g, 'institution.mjs?v=tc-62') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-62'))) stop('could not find any page that loads institution.mjs?v=tc-61.'); }
const merged = new Map(); for (const j of jobs) merged.set(j.f, j);
for (const j of merged.values()) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + merged.size); console.log('Done.');
