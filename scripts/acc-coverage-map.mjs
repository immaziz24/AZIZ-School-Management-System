// Access Control PDF 02 Phase 17 (ACC086): the coverage map. For every audited feature in the registry it names the switch that
// controls it, the guard that enforces it (database rules, a server check, or the dashboard only) and the test that checks it.
// It is built from the code itself (registry, role-policy.js, role-perms.js), so it cannot drift from what actually runs.
// Run: node scripts/acc-coverage-map.mjs            (prints the summary)
//      node scripts/acc-coverage-map.mjs --write    (also writes docs/access-control/coverage-map.md)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
const reg = require('./acc-registry.json');
const P = require('./role-policy.js');
const R = require('./role-perms.js');

const T = {
  rules: 'tests/acc10-13.emulator.test.mjs, tests/acc10-13-callables.emulator.test.mjs',
  teacher: 'tests/acc07-09-callables.emulator.test.mjs, tests/acc06-teacher.test.mjs',
  coach: 'tests/acc07-09-callables.emulator.test.mjs, tests/coaching.test.mjs',
  ui: 'tests/acc10-13.test.mjs',
  office: 'tests/acc10-13-callables.emulator.test.mjs',
  history: 'tests/acc14-17-callables.emulator.test.mjs',
};

export function coverage() {
  const rows = [];
  const area = new Map(P.AREAS.flatMap((a) => a.modules.map((m) => [m.key, a])));
  const sw = new Map(P.P_SWITCH.map((f) => [f.key, f]));
  const hide = new Set(P.P_HIDE.map((f) => f.key)); const always = new Set(P.P_ALWAYS.map((f) => f.key));
  const teacher = new Map(R.SCHOOL_TEACHER.map((x) => [x[0], x])); const tMand = new Set(R.MANDATORY.map((x) => x[0]));
  const coach = new Map(R.COACH_TEACHER.map((x) => [x[0], x])); const cMand = new Set(R.COACH_MANDATORY.map((x) => x[0]));
  const famKeys = new Set([...P.famOf('student'), ...P.famOf('parent')].map((f) => f.key));
  for (const f of reg.features) {
    let role = ''; let control = ''; let guard = ''; let test = ''; let kind = '';
    if (f.surface === 'school-owner') {
      role = 'principal';
      if (f.ownerOnly) { kind = 'owner-only'; control = 'never offered'; guard = 'owner-only callables and rules (requireOwner, isSchoolOwner)'; test = T.rules; }
      else if (area.has(f.key)) { const a = area.get(f.key); kind = 'switch'; control = 'Principal tab: ' + a.name; guard = 'settings/principalAccess.' + a.field + ' read by the rules (isStaffViewer) and the finance server checks'; test = T.rules; }
      else if (sw.has(f.key)) { const s = sw.get(f.key); kind = 'switch'; control = 'Principal tab: ' + s.label; guard = 'rules marker pol_principal<method>' + '{' + (s.collections || []).join(', ') + '} (collMarkOk)' + (s.principalActions && s.principalActions.length > 1 ? '; Manage writes only where the screen allows' : ''); test = T.rules; }
      else if (hide.has(f.key)) { kind = 'hide-only'; control = 'Principal tab: ' + f.label + ' (hides the screen)'; guard = 'dashboard only: its records are shared with other screens, so the rules follow those screens'; test = T.ui; }
      else if (always.has(f.key)) { kind = 'always'; control = 'always on (their own account)'; guard = 'signed-in user only'; test = T.ui; }
      else { kind = 'UNMAPPED'; }
    } else if (f.surface === 'school-teacher') {
      role = 'teacher';
      if (teacher.has(f.key)) { const t = teacher.get(f.key); kind = 'switch'; control = 'Teacher tab: ' + t[1] + (t[4] ? ' (Off / View / Manage)' : ' (Off / On)'); guard = (t[3] ? 'settings/rolePermissions read by the rules' : 'dashboard and server') + '; teacherMayWrite on saves'; test = T.teacher; }
      else if (tMand.has(f.key)) { kind = 'always'; control = 'always on (the teacher\'s home)'; guard = 'assignment scope (classes and subjects)'; test = T.teacher; }
      else kind = 'UNMAPPED';
    } else if (f.surface === 'school-portal') {
      role = 'student / parent';
      if (f.mandatory || ['portal-profile', 'portal-idcard'].includes(f.key)) { kind = 'always'; control = 'always on (their own record)'; guard = 'familyOwns (own child only)'; test = T.rules; }
      else if (famKeys.has(f.key)) { kind = 'switch'; control = 'Student / Parent tab: ' + f.label; guard = 'rules marker pol_student / pol_parent' + (f.collections ? '{' + f.collections.join(', ') + '}' : '') + (f.key === 'portal-fees' ? '; fee-gateway familyScreenOn' : f.key === 'portal-ebooks' ? '; school-files familyScreenOn' : ''); test = T.rules; }
      else kind = 'UNMAPPED';
    } else if (f.surface === 'coaching-teacher') {
      role = 'coaching teacher';
      const CK = { Attendance: 'attendance', Timetable: 'timetable', Examinations: 'exams', Announcements: 'announcements', 'Student 360': 'viewProfile' }; // the registry keeps the coaching menu names
      if (coach.has(f.key) || coach.has(CK[f.key])) { const c = coach.get(f.key) || coach.get(CK[f.key]); kind = 'switch'; control = 'Coaching teacher permissions: ' + c[1]; guard = 'institutionApi: requireMember permLevel, teacherMayWrite, canReachBatch' + (CK[f.key] === 'viewProfile' ? ' (View profile and Add notes)' : ''); test = T.coach; }
      else if (cMand.has(f.key)) { kind = 'always'; control = 'always on'; guard = 'batch scope (canReachBatch)'; test = T.coach; }
      else kind = 'UNMAPPED';
    }
    rows.push({ id: f.id, label: f.label, plan: f.plan || '', role, kind, control, guard, test });
  }
  // Office staff switches are not registry screens: they are actions inside the Financial Centre and Admissions.
  for (const r of ['accountant', 'admission']) for (const s of P.OFFICE_SWITCHES[r]) rows.push({ id: 'office.' + r + '.' + s.key, label: s.name, plan: '', role: r === 'accountant' ? 'fee office' : 'admission office', kind: 'switch',
    control: (r === 'accountant' ? 'Fee office' : 'Admission office') + ': ' + s.name, guard: r === 'accountant' ? 'school-finance officeCan / member() and rules isFeeStaff marker' : 'index.js requireDesk need and rules isOfficeStaff marker', test: T.office });
  return rows;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const rows = coverage(); const by = {}; for (const r of rows) by[r.kind] = (by[r.kind] || 0) + 1;
  console.log('ACC086 coverage map:', rows.length, 'entries', JSON.stringify(by));
  const un = rows.filter((r) => r.kind === 'UNMAPPED'); if (un.length) { console.log('UNMAPPED:', un.map((r) => r.id).join(', ')); process.exitCode = 1; }
  if (process.argv.includes('--write')) {
    const esc = (t) => String(t).replace(/\|/g, '\\|');
    const md = ['# Access Control coverage map (ACC086)', '', 'Generated by `node scripts/acc-coverage-map.mjs --write` from the registry and the permission code. Do not edit by hand.', '',
      'Summary: ' + rows.length + ' entries. ' + Object.entries(by).map(([k, n]) => n + ' ' + k).join(', ') + '.', '',
      '**hide-only** screens are hidden from the principal\'s dashboard (and a direct link shows "switched off"), but their records are read by other screens the principal keeps, so the database rules follow those other screens. This is a known limit, listed in the release notes.', '',
      '| Registry ID | Screen | Plan | Role | Kind | Switch | Guard | Test |', '|---|---|---|---|---|---|---|---|',
      ...rows.map((r) => '| ' + [r.id, r.label, r.plan, r.role, r.kind, r.control, r.guard, r.test].map(esc).join(' | ') + ' |'), ''].join('\n');
    writeFileSync(fileURLToPath(new URL('../docs/access-control/coverage-map.md', import.meta.url)), md); console.log('written docs/access-control/coverage-map.md');
  }
}
