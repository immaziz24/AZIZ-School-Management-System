// Access Control PDF 05, Phase SA-01 (ACC116-ACC120): the Super Admin audit, worked out from the code itself (never typed in).
//  - ACC116 every Super Admin page (#/route) and every server function, with the check that protects it
//  - ACC118 the plan counts by role, from the registry, against PDF 05's baseline
//  - ACC120 any admin* function with no platform check (a risk to fix before Phase SA-02 goes live)
// Run: node scripts/sa01-audit.mjs            (summary)
//      node scripts/sa01-audit.mjs --write    (also writes docs/access-control/sa01-inventory.md)
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));

// The checks a function can start with. Platform = the founder (platformAdmins) or AZIZ staff (platformStaff).
export const GUARDS = [
  ['platform', /\b(requireAdmin|requirePlatformAdmin|rpWho|requireSuperAdmin|adminWho|platformWho|requirePlatformStaff|staffWho|supportWho|requireStaffPerm|govWho|crmWho|isPlatformAdmin|platformAdmins\/' \+ (?:request\.auth\.)?uid)\b/],
  ['owner', /\b(requireOwner|requireSchoolOwner|ownerOf|requireInstitutionOwner)\b/],
  ['member', /\b(requireMember|requireDesk|requireTeacher\w*|requireSchoolMember|memberOf|requireFamily|familyOf|requireStaff|requireInstitution\w*|requireCoaching|requireTuition\w*|requireWorkspace\w*|busAuth|requireDriver)\b/],
  ['member', /\brequire[A-Z][A-Za-z]*Inst\b|\bscopeOf\(request/],
  ['signed-in', /request\.auth\b|requireRecentSignIn|requireSignedIn|request\.auth\?\.uid|needUser\(request/],
  ['link-token', /String\(\(request\.data \|\| \{\}\)\.token \|\| ''\)/],
  ['public', /^exports\.(publicPlans|institutionPlanSummary|authOptions|authEmailCodeSend|authPasskeyLogin\w+) /],
];

export function functionsInventory() {
  const files = readdirSync(new URL('functions/', root)).filter((f) => f.endsWith('.js'));
  const out = [];
  for (const file of files) {
    const src = read('functions/' + file);
    const re = /exports\.([A-Za-z0-9_]+)\s*=\s*(onCall|onRequest|onSchedule|onDocument\w+|on\w+)\s*\(/g; let m; const hits = [];
    while ((m = re.exec(src))) hits.push({ name: m[1], kind: m[2], at: m.index });
    hits.forEach((h, i) => {
      const body = src.slice(h.at, i + 1 < hits.length ? hits[i + 1].at : Math.min(src.length, h.at + 6000)).slice(0, 6000);
      const guard = (GUARDS.find(([, g]) => g.test(body)) || ['none'])[0];
      const sensitive = /sensitive: true|requireRecentMfa/.test(body);
      out.push({ file, name: h.name, kind: h.kind, guard, sensitive, line: src.slice(0, h.at).split('\n').length });
    });
  }
  // Callables that hand their work to a module (exports.x = onCall(..., (request) => someApi.method(request))): the check is the one the
  // module is given (requireAdmin: ...) or the one it reads itself (platformAdmins). Followed here so they are not counted as "none".
  const idx = read('functions/index.js'); const mods = new Map();
  for (const m of idx.matchAll(/const ([A-Za-z0-9_]+) = require\('\.\/([a-z0-9-]+)(?:\.js)?'\)(\.[A-Za-z0-9_]+\(([^;]*?)\))?;/g)) mods.set(m[1], { file: m[2] + '.js', deps: m[4] || '' });
  for (const f of out) {
    if (f.file !== 'index.js') continue;
    const body = idx.split('\n')[f.line - 1] || ''; if (!/^exports\./.test(body) || !/\);\s*$/.test(body)) continue; // one-line exports only
    const all = [...body.matchAll(/\b([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z0-9_]+)\(request\b/g)].filter((x) => !['planGate', 'db', 'request'].includes(x[1]) && (mods.has(x[1]) || idx.includes('const ' + x[1] + ' = '))); const d = all[all.length - 1]; if (!d) continue;
    if (f.guard === 'platform') continue; // a platform check on the line itself already counts
    if (!mods.has(d[1])) { // const xApi = y.makeX({ ... requirePlatformAdmin ... }) or const xApi = require('./f')({ ... })
      const at = idx.indexOf('const ' + d[1] + ' = '); if (at < 0) continue; const decl = idx.slice(at, at + 1200).split(/\);\s*\n/)[0];
      let file = (/require\('\.\/([a-z0-9-]+)/.exec(decl) || [])[1];
      if (!file) { const y = (/= ([A-Za-z0-9_]+)\./.exec(decl) || [])[1]; const yr = y && new RegExp('const ' + y + ' = require\\(\'\\./([a-z0-9-]+)').exec(idx); file = yr && yr[1]; }
      if (!file) continue; mods.set(d[1], { file: file + '.js', deps: decl });
    }
    const mod = mods.get(d[1]); let src = ''; try { src = read('functions/' + mod.file); } catch { continue; }
    const injected = /require(Platform)?Admin|rpWho|platformWho|staffWho/.test(mod.deps); const own = (GUARDS.find(([, g]) => g.test(src)) || ['none'])[0];
    f.guard = injected ? 'platform' : own; f.via = mod.file + (injected ? ' (check passed in)' : own !== 'none' ? ' (own check)' : ' (NO CHECK FOUND)');
  }
  const names = new Map(); for (const f of out) names.set(f.file + ':' + f.name, (names.get(f.file + ':' + f.name) || 0) + 1);
  for (const f of out) f.duplicate = names.get(f.file + ':' + f.name) > 1;
  return out.sort((a, b) => a.name.localeCompare(b.name) || a.line - b.line);
}

export function adminRoutes() {
  const nav = read('public/admin-nav.mjs'); const hub = read('public/plan-hub-admin.mjs');
  const links = new Set([...nav.matchAll(/'#\/([a-z0-9/-]+)'/g), ...hub.matchAll(/'#\/([a-z0-9/-]+)'/g)].map((m) => m[1]));
  return [...links].sort();
}

export function counts() {
  const reg = require('./acc-registry.js'); const c = reg.summary().counts;
  const PDF = { owner: [29, 36, 82, 113], teacher: [5, 10, 19, 20], student: [0, 9, 15, 16], parent: [0, 10, 20, 22] };
  const plans = ['light', 'starter', 'elite', 'growth'];
  const rows = Object.entries(PDF).map(([role, want]) => ({ role, want, got: plans.map((p) => c[role][p]), same: plans.every((p, i) => c[role][p] === want[i]) }));
  const principal = plans.map((p) => c.principal[p]); const ownerOnly = plans.map((p, i) => c.owner[p] - principal[i]);
  return { rows, principal, ownerOnly, ceiling: PDF.owner, principalWithinCeiling: principal.every((n, i) => n <= PDF.owner[i]) };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const fns = functionsInventory(); const routes = adminRoutes(); const c = counts();
  const by = {}; for (const f of fns) by[f.guard] = (by[f.guard] || 0) + 1;
  const adminNoPlatform = fns.filter((f) => /^admin/.test(f.name) && f.guard !== 'platform');
  console.log('ACC116 server functions:', fns.length, JSON.stringify(by), '| Super Admin pages:', routes.length);
  console.log('ACC118 counts match PDF 05:', c.rows.every((r) => r.same), '| principal', c.principal.join('/'), 'within', c.ceiling.join('/'), c.principalWithinCeiling);
  console.log('ACC120 admin* functions without a platform check:', adminNoPlatform.length, adminNoPlatform.map((f) => f.name + '(' + f.guard + (f.via ? ' via ' + f.via : '') + ')').join(', '));
  const dup = [...new Set(fns.filter((f) => f.duplicate).map((f) => f.name))]; console.log('ACC120 defined twice (the later one wins):', dup.join(', ') || 'none');
  if (process.argv.includes('--write')) {
    const md = ['# Super Admin inventory (ACC116, ACC118, ACC120)', '', 'Generated by `node scripts/sa01-audit.mjs --write` from the code. Do not edit by hand.', '',
      '## Counts by plan (ACC118)', '', '| Role | PDF 05 baseline | Registry today | Same |', '|---|---|---|---|',
      ...c.rows.map((r) => '| ' + r.role + ' | ' + r.want.join(' / ') + ' | ' + r.got.join(' / ') + ' | ' + (r.same ? 'yes' : '**no**') + ' |'),
      '| principal | at most ' + c.ceiling.join(' / ') + ' | ' + c.principal.join(' / ') + ' | ' + (c.principalWithinCeiling ? 'yes (' + c.ownerOnly.join(' / ') + ' owner-only screens left out)' : '**no**') + ' |', '',
      '## Super Admin pages (' + routes.length + ')', '', routes.map((r) => '`#/' + r + '`').join(', '), '',
      '## Server functions (' + fns.length + '): the check each one starts with', '', 'Checks: ' + Object.entries(by).map(([k, n]) => k + ' ' + n).join(', ') + '. "none" is a public page, a scheduled job, a trigger, or a gateway whose module checks (see sa01-audit.md).', '',
      '| Function | File | Line | Kind | Check | Via module | Second factor | Defined twice |', '|---|---|---|---|---|---|---|---|',
      ...fns.map((f) => '| ' + [f.name, f.file, f.line, f.kind, f.guard, f.via || '', f.sensitive ? 'yes' : '', f.duplicate ? '**yes**' : ''].join(' | ') + ' |'), ''].join('\n');
    writeFileSync(new URL('docs/access-control/sa01-inventory.md', root), md); console.log('written docs/access-control/sa01-inventory.md');
  }
}

// ---- ACC117: ACC116-ACC165 against the 300-feature Super Admin roadmap (the SA IDs are the ones PDF 05 names for each item) ----------
export const XWALK = {
  ACC116: 'SA-073,SA-079', ACC117: 'SA-031-040,SA-073-080,SA-139-142', ACC118: 'SA-038,SA-073-074', ACC119: 'SA-031-040,SA-178,SA-189', ACC120: 'SA-079,SA-099-101,SA-170',
  ACC121: 'SA-073', ACC122: 'SA-073-074,SA-038', ACC123: 'SA-073-074,SA-079', ACC124: 'SA-038,SA-074-079', ACC125: 'SA-073,SA-080',
  ACC126: 'SA-031-032,SA-038,SA-074', ACC127: 'SA-033-037,SA-039-040', ACC128: 'SA-032,SA-038-040,SA-074', ACC129: 'SA-039-040,SA-074,SA-080', ACC130: 'SA-038-040,SA-075',
  ACC131: 'SA-073-074,SA-079', ACC132: 'SA-079', ACC133: 'SA-075,SA-079', ACC134: 'SA-073,SA-079', ACC135: 'SA-079-080',
  ACC136: 'SA-075,SA-170,SA-189', ACC137: 'SA-075,SA-077,SA-189', ACC138: 'SA-075,SA-189,SA-080', ACC139: 'SA-075,SA-080', ACC140: 'SA-075,SA-080,SA-189',
  ACC141: 'SA-076-078', ACC142: 'SA-077-078', ACC143: 'SA-076,SA-080', ACC144: 'SA-078,SA-080', ACC145: 'SA-076-080',
  ACC146: 'SA-139-140', ACC147: 'SA-140-142', ACC148: 'SA-141-142', ACC149: 'SA-140-142,SA-268,SA-270', ACC150: 'SA-170,SA-267-270',
  ACC151: 'SA-099-100,SA-080', ACC152: 'SA-079,SA-101,SA-170', ACC153: 'SA-099-101,SA-080', ACC154: 'SA-266-270', ACC155: 'SA-079-080,SA-099-101,SA-270',
  ACC156: 'SA-031-040,SA-074', ACC157: 'SA-074-075,SA-079', ACC158: 'SA-074-079', ACC159: 'SA-076-080', ACC160: 'SA-038,SA-074-080',
  ACC161: 'SA-038-040,SA-075,SA-079', ACC162: 'SA-073-080,SA-099-101', ACC163: 'SA-078,SA-080,SA-101', ACC164: 'SA-039,SA-078,SA-080', ACC165: 'SA-080,SA-100',
};
export const expand = (list) => list.split(',').flatMap((r) => { const m = /^SA-(\d{3})(?:-(\d{3}))?$/.exec(r); if (!m) return []; const a = +m[1]; const b = m[2] ? +m[2] : a; return Array.from({ length: b - a + 1 }, (_, i) => 'SA-' + String(a + i).padStart(3, '0')); });
export function crosswalk() {
  const rows = read('docs/super-admin-tracker.csv').split('\n').slice(1).filter(Boolean);
  const st = new Map(rows.map((l) => { const c = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '')); return [c[0], { name: c[4], status: c[5] }]; }));
  return Object.entries(XWALK).map(([acc, list]) => { const sa = expand(list); const s = sa.map((id) => (st.get(id) || {}).status || 'missing');
    const k = {}; for (const x of s) k[x] = (k[x] || 0) + 1; return { acc, sa, statuses: k, missing: sa.filter((id) => !st.has(id)) }; });
}
if (isMain && process.argv.includes('--write')) {
  const x = crosswalk(); const T = ['Not started','In progress','Partial','Implemented','Verified','Blocked','Completed'];
  const md = ['# ACC116-ACC165 crosswalk to the 300-feature Super Admin roadmap (ACC117)', '', 'Generated by `node scripts/sa01-audit.mjs --write` from `docs/super-admin-tracker.csv`. The SA statuses are the tracker\'s own (earlier work, not re-verified here); PDF 05 asks to treat them as unverified until live evidence is supplied. No SA ID is added or renumbered.', '',
    '| ACC | Super Admin items | Their tracker statuses |', '|---|---|---|', ...x.map((r) => '| ' + r.acc + ' | ' + r.sa.join(', ') + ' | ' + Object.entries(r.statuses).map(([k, n]) => n + ' ' + k).join(', ') + ' |'), ''].join('\n');
  writeFileSync(new URL('docs/access-control/sa01-crosswalk.md', root), md); console.log('written docs/access-control/sa01-crosswalk.md'); void T;
}
