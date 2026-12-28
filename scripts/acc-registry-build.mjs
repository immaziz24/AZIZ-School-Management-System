// Access Control Centre, Mark 01 Phase 02 (ACC007-ACC012): builds functions/acc-registry.json, the one versioned list of every
// existing screen with its plan, the roles that may use it, the actions inside it and whose records each action may reach.
// Sources (never edited here): public/plan-modules.mjs (plans), public/index.html (names), functions/role-perms.js (teacher switches),
// public/institution.mjs (coaching menus) and the audited facts in docs/access-control/phase01-audit.md.
// It adds no feature: every entry is a screen that exists today. Run: node scripts/acc-registry-build.mjs  (tests check the file is current)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
export const OUT = path.join(ROOT, 'functions', 'acc-registry.json');

// ---- Audited facts (Phase 01) -----------------------------------------------------------------------------------------------
const PRINT_ONLY = { 'bulk-cards': 'Report cards (print sheet)', payslip: 'Payslip (print sheet)' };
const ALWAYS_OPEN = { 'people-teachers': 'Teacher profiles', 'people-staff': 'Principal and staff profiles', 'people-parents': 'Parent profiles', 'setup-receipt': 'Fee settings and receipts', 'role-perms': 'Role permissions', account: 'Account and security' };
const UNMETERED = { 'portal-live': 'Live Classes', 'portal-bus': 'Where is the bus?' };
const STUDENT_HIDES = ['portal-fees', 'portal-reminders', 'portal-push', 'portal-consents', 'portal-pickup', 'portal-ptm', 'portal-messages'];
const PARENT_HIDES = ['portal-submit'];
// Owner-only, never delegable (ACC011). Whole screens, plus single actions inside shared screens.
const OWNER_ONLY = ['backup', 'plan-section', 'principal-access', 'role-perms', 'people'];
// Batch 76: a screen that is now a tab inside another screen (Set up your school → Role permissions → Principal).
const PART_OF = { 'principal-access': { of: 'role-perms', label: 'Principal access' } };
const OWNER_ONLY_ACTIONS = { fees: ['manage-keys'], 'setup-receipt': ['configure'] };
// The three Principal access switches and the screens each one covers (rules: feeStructures/payments, payroll, enquiries).
const PRINCIPAL_SWITCH = { fees: 'fees', defaulters: 'fees', concessions: 'fees', finance: 'fees', feereminders: 'fees', payroll: 'payroll', payslip: 'payroll', enquiries: 'admissions' };
const PRINCIPAL_DEFAULTS = { fees: true, payroll: false, admissions: true };
// What a switched-on principal may change, not only see (firestore.rules isActivePrincipal: leave, notices, activity log).
const PRINCIPAL_ACTS = { 'leave-review': ['view', 'approve'], notices: ['view', 'create'], 'audit-log': ['view', 'create'] };
// Fee office (accountant) and admission office (office): their own home screens (sign-in.mjs), not the owner dashboard.
const DESK_ROLES = { fees: { accountant: ['view', 'pay', 'print', 'export'] }, finance: { accountant: ['view'] }, enquiries: { office: ['view', 'create', 'edit'] } };

// Actions checked in the code, per screen. Screens not listed get the plain set for their kind and are marked actionsVerified:false
// until Phase 04 checks them one by one.
const VERIFIED = {
  // school teacher
  'my assignment': { view: 'self' },
  'attendance-mark': { view: 'class', mark: 'class' }, // class teacher only; no correction or export
  'exam-marks': { view: 'subject', edit: 'subject' }, // marks entry; publishing results stays with the owner
  'teacher-homework': { view: 'subject', create: 'subject', edit: 'subject', delete: 'subject' },
  'teacher-submissions': { view: 'subject', edit: 'subject' },
  'teacher-assessments': { view: 'subject', create: 'subject', edit: 'subject' },
  'teacher-lessons': { view: 'subject', create: 'subject', edit: 'subject' },
  'teacher-materials': { view: 'subject', create: 'subject', delete: 'subject' },
  'teacher-live': { view: 'subject', create: 'subject' },
  'teacher-studentleave': { view: 'class', approve: 'class' },
  'teacher-timetable': { view: 'self' }, 'teacher-cover': { view: 'self' }, 'teacher-calendar': { view: 'institution' }, 'teacher-notices': { view: 'institution' },
  'teacher-requests': { view: 'self', submit: 'self' }, checkin: { submit: 'self' }, dispute: { submit: 'self' }, 'my-attendance': { view: 'self' },
  'leave-request': { view: 'self', submit: 'self' }, 'my-pay': { view: 'self' },
  // owner, actions split where the code splits them
  fees: { view: 'institution', create: 'institution', edit: 'institution', pay: 'institution', print: 'institution', export: 'institution', 'manage-keys': 'institution' },
  'attendance-review': { view: 'institution', correct: 'institution', export: 'institution' },
  'marks-review': { view: 'institution', edit: 'institution', publish: 'institution' },
  'report-card': { view: 'institution', print: 'institution', publish: 'institution' },
  payroll: { view: 'institution', create: 'institution', edit: 'institution', pay: 'institution', print: 'institution' },
  payslip: { print: 'institution' }, 'bulk-cards': { print: 'institution' },
  backup: { view: 'institution', export: 'institution', restore: 'institution' },
  'plan-section': { view: 'institution', configure: 'institution', pay: 'institution' },
  'principal-access': { view: 'institution', configure: 'institution' }, 'role-perms': { view: 'institution', configure: 'institution' },
  people: { view: 'institution', create: 'institution', edit: 'institution', delete: 'institution' },
  'audit-log': { view: 'institution', create: 'institution' }, 'leave-review': { view: 'institution', approve: 'institution' },
  approvals: { view: 'institution', approve: 'institution' }, notices: { view: 'institution', create: 'institution', edit: 'institution', delete: 'institution' },
  account: { view: 'self', edit: 'self' }, 'setup-receipt': { view: 'institution', configure: 'institution' },
  // family
  'portal-fees': { view: 'linked-child', pay: 'linked-child' }, 'portal-submit': { view: 'self', submit: 'self' },
  'portal-leave': { view: 'linked-child', submit: 'linked-child' }, 'portal-consents': { view: 'linked-child', submit: 'linked-child' },
  'portal-messages': { view: 'linked-child', submit: 'linked-child' }, 'portal-ptm': { view: 'linked-child', submit: 'linked-child' },
  'portal-events': { view: 'linked-child', submit: 'linked-child' }, 'portal-tests': { view: 'linked-child', submit: 'self' },
  // coaching teacher (index.js requireCoaching/requireMember role lists)
  'coach-t:Attendance': { view: 'batch', mark: 'batch' }, 'coach-t:Timetable': { view: 'batch' }, 'coach-t:Examinations': { view: 'batch', create: 'batch', edit: 'batch' },
  'coach-t:Announcements': { view: 'batch' }, 'coach-t:Student 360': { view: 'batch', note: 'batch' }, 'coach-t:Dashboard': { view: 'batch' }, 'coach-t:Batches': { view: 'batch' },
};
// Phase 05 (ACC009, ACC025): owner screens whose records the owner writes through the generic owner rule in firestore.rules.
// Their actions are read from that rule (create -> create, update -> edit, or approve for review screens, delete -> delete), so the
// list follows the rules exactly. Screens already in VERIFIED keep their hand-checked actions.
const RULE_COLLS = {
  calendar: ['calendar'], timetable: ['timetable'], substitutions: ['substitutions'], visitors: ['visitors'], behaviour: ['behaviour'], achievements: ['achievements'],
  health: ['healthRecords'], alumni: ['alumni'], hostelrooms: ['hostelRooms'], hostelstays: ['hostelStays'], hostelattendance: ['hostelAttendance'],
  hostelvisitors: ['hostelVisitors'], hostelincidents: ['hostelIncidents'], canteenmenu: ['canteenMenu'], canteenplans: ['canteenPlans'], certificates: ['certificates'],
  syllabus: ['syllabus'], onlinetests: ['onlineTests', 'onlineTestKeys'], questionbank: ['questionBank'], library: ['books', 'loans'], bookreservations: ['bookReservations'],
  ebooks: ['eBooks'], riskboard: ['riskReviews'], concessions: ['concessions'], scholarships: ['scholarships'], scholarshipapps: ['scholarshipApps'], expenses: ['expenses'],
  budgets: ['budgets'], purchaseorders: ['purchaseOrders'], sales: ['sales'], workflowrules: ['workflowRules'], feereminders: ['feeReminders'], departments: ['departments'],
  staffdocs: ['staffDocuments'], checkins: ['staffCheckins'], disputes: ['attendanceDisputes'], appraisals: ['appraisals'], trainings: ['trainings'], storage: ['storageRecords'],
  routes: ['routes'], riders: ['transportRiders'], vehicles: ['vehicles'], activities: ['activities'], members: ['activityMembers'], tickets: ['tickets'], inventory: ['inventory'],
  assets: ['assets'], vendors: ['vendors'], lostfound: ['lostFound'], ptm: ['ptmSlots'], consents: ['consentForms'], complaints: ['complaints'], minutes: ['minutes'],
  diary: ['diary'], staffdir: ['staffDirectory'],
};
// Access Control Mark 03: the records each principal-switchable or family screen reads and writes. The server switches a
// collection off only when every screen that uses it is off; core records are never switched off.
const PRINCIPAL_COLLS = { ...RULE_COLLS, notices: ['notices'], 'leave-review': ['leaveRequests'] };
const FAMILY_COLLS = {
  'portal-results': ['marks'], 'portal-attendance': ['attendance'], 'portal-homework': ['homework'], 'portal-materials': ['materials'],
  'portal-fees': ['payments', 'feeStructures', 'concessions'], 'portal-reminders': ['feeReminders'], 'portal-notices': ['notices', 'noticeAcks'],
  'portal-life': ['activities', 'activityMembers', 'routes', 'transportRiders'], 'portal-submit': ['submissions'], 'portal-assessments': ['assessmentScores'],
  'portal-tests': ['onlineTests', 'onlineAttempts', 'onlineProgress'], 'portal-timetable': ['timetable'], 'portal-push': ['pushTokens'], 'portal-calendar': ['calendar'],
  'portal-ptm': ['ptmSlots'], 'portal-events': ['activities', 'eventRegistrations'], 'portal-consents': ['consentForms', 'consentResponses'], 'portal-messages': ['messages'],
  'portal-leave': ['studentLeaves'], 'portal-ebooks': ['eBooks'], 'portal-pickup': ['pickupPeople'], 'portal-live': ['liveClasses'], 'portal-bus': ['routes', 'busLocations', 'transportRiders'],
};
const FAMILY_MANDATORY = ['portal-profile', 'portal-idcard']; // the student's own record and ID: always on
const REVIEW_SCREENS = new Set(['checkins', 'disputes']); // an update there is a decision (approve or reject)
export function ownerRuleOps(rules) {
  const a = rules.indexOf("allow create, update, delete: if canChange(schoolId) && (ownerAuth(schoolId) && (");
  const g = rules.slice(a, rules.indexOf('&& collPlanOk(coll));', a)); const ops = {};
  const add = (c, o) => { ops[c] = new Set([...(ops[c] || []), ...o]); };
  const names = (t) => [...t.matchAll(/'(\w+)'/g)].map((m) => m[1]);
  for (const m of g.matchAll(/\(mt\(\) == 'delete' && coll in \[([^\]]*)\]/g)) for (const c of names(m[1])) add(c, ['delete']);
  for (const m of g.matchAll(/\(mt\(\) in \[([^\]]*)\] && coll in \[([^\]]*)\]/g)) for (const c of names(m[2])) add(c, names(m[1]));
  for (const m of g.matchAll(/\(coll == '(\w+)' && mt\(\) (?:==|in) (\[[^\]]*\]|'\w+')/g)) add(m[1], names(m[2]));
  return ops;
}
const COACH_SWITCH = { Attendance: { all: 'attendance' }, Timetable: { all: 'timetable' }, Examinations: { all: 'exams' }, Announcements: { all: 'announcements' }, 'Student 360': { view: 'viewProfile', note: 'addNotes' } };
// Old names that must keep working (ACC012). An alias points at one feature and never adds rights of its own.
const ALIASES = { 'school.owner.fees': ['fin-centre', 'fees-finance'], 'school.teacher.teacher-live': ['live-classes'], 'coaching.teacher.student-360': ['viewProfile'] };

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const kindActions = (surface) => (surface === 'school-owner' ? { view: 'institution', create: 'institution', edit: 'institution', delete: 'institution' } : { view: surface === 'school-portal' ? 'linked-child' : 'self' });

export async function build() {
  const pm = await import(pathToFileURL(path.join(ROOT, 'public/plan-modules.mjs')).href);
  const rp = require(path.join(ROOT, 'functions/role-perms.js'));
  const html = read('public/index.html');
  const inst = read('public/institution.mjs');
  const labels = {};
  for (const m of html.matchAll(/<section([^>]*)\bid="([^"]+)"([^>]*)>([\s\S]*?)(?=<section|<\/section>)/g)) {
    const h = m[4].match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/); const aria = (m[1] + m[3]).match(/aria-label="([^"]+)"/);
    labels[m[2]] = (h ? h[1] : aria ? aria[1] : '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  }
  const ruleOps = ownerRuleOps(read('firestore.rules'));
  const fromRules = (key) => {
    if (!RULE_COLLS[key]) return null;
    const ops = new Set(RULE_COLLS[key].flatMap((c) => [...(ruleOps[c] || [])])); if (!ops.size) return null;
    const out = { view: 'institution' };
    if (ops.has('create')) out.create = 'institution';
    if (ops.has('update')) out[REVIEW_SCREENS.has(key) ? 'approve' : 'edit'] = 'institution';
    if (ops.has('delete')) out.delete = 'institution';
    return out;
  };
  // Mark 03: each screen's group on its dashboard (ui.mjs OWNER_CATS / PORTAL_CATS), for the Role permissions tiles.
  const uiSrc = read('public/ui.mjs'); const groupOf = {};
  for (const name of ['OWNER_CATS', 'PORTAL_CATS']) { const blk = uiSrc.slice(uiSrc.indexOf('const ' + name + ' = ['), uiSrc.indexOf('];', uiSrc.indexOf('const ' + name + ' = [')));
    for (const m of blk.matchAll(/\['([^']+)', \[([^\]]*)\]\]/g)) for (const k of [...m[2].matchAll(/'([^']+)'/g)].map((x) => x[1])) groupOf[(name === 'PORTAL_CATS' ? 'p:' : 'o:') + k] = m[1]; }
  const features = [];
  const add = (f) => {
    const ruled = f.surface === 'school-owner' && !VERIFIED[f.key] ? fromRules(f.key) : null;
    const acts = VERIFIED[f._v || f.key] || ruled;
    const actions = acts || kindActions(f.surface);
    f.actions = Object.fromEntries(Object.entries(actions).map(([a, scope]) => [a, { scope, ...(OWNER_ONLY_ACTIONS[f.key]?.includes(a) || f.ownerOnly ? { ownerOnly: true } : {}) }]));
    f.actionsVerified = !!acts; if (ruled) f.actionsFrom = 'firestore.rules'; delete f._v;
    if (ALIASES[f.id]) f.aliases = ALIASES[f.id];
    features.push(f);
  };
  // School owner (and principal, fee office, admission office on the same screens).
  const ownerKeys = [...Object.keys(pm.OWNER_MODULES), ...Object.keys(ALWAYS_OPEN)];
  for (const key of ownerKeys) {
    const plan = pm.OWNER_MODULES[key] || null;
    const ownerOnly = OWNER_ONLY.includes(key);
    const roles = { owner: 'on' };
    if (!ownerOnly && key !== 'account') roles.principal = PRINCIPAL_SWITCH[key] ? (PRINCIPAL_DEFAULTS[PRINCIPAL_SWITCH[key]] ? 'view' : 'off') : 'view';
    if (key === 'account') Object.assign(roles, { principal: 'on', teacher: 'on', accountant: 'on', office: 'on', staff: 'on', parent: 'on', student: 'on' });
    for (const [r] of Object.entries(DESK_ROLES[key] || {})) roles[r] = 'on';
    add({ id: 'school.owner.' + slug(key), surface: 'school-owner', key, label: PRINT_ONLY[key] || ALWAYS_OPEN[key] || (PART_OF[key] && PART_OF[key].label) || labels[key] || key.replace(/^./, (c) => c.toUpperCase()), ...(PART_OF[key] ? { partOf: PART_OF[key].of } : {}), ...(PRINCIPAL_COLLS[key] && !ownerOnly ? { collections: PRINCIPAL_COLLS[key] } : {}), ...(groupOf['o:' + key] ? { group: groupOf['o:' + key] } : {}),
      plan, kind: PRINT_ONLY[key] ? 'print' : plan ? 'module' : 'always-open', institutions: ['school'], roles, ownerOnly,
      ...(PRINCIPAL_SWITCH[key] ? { principalSwitch: PRINCIPAL_SWITCH[key] } : {}), ...(PRINCIPAL_ACTS[key] ? { principalActions: PRINCIPAL_ACTS[key] } : {}),
      ...(DESK_ROLES[key] ? { deskActions: DESK_ROLES[key] } : {}) });
  }
  // School teacher.
  for (const [key, plan] of Object.entries(pm.TEACHER_MODULES)) {
    add({ id: 'school.teacher.' + slug(key), surface: 'school-teacher', key, label: labels[key] || (key === 'my assignment' ? 'My assignment' : key), plan, kind: 'module', institutions: ['school'],
      roles: { teacher: 'on' }, ownerOnly: false, ...(rp.SCHOOL_KEYS.includes(key) ? { switchKey: key } : { mandatory: true }) });
  }
  // Student and parent portal.
  for (const key of [...Object.keys(pm.PORTAL_MODULES), ...Object.keys(UNMETERED)]) {
    const plan = pm.PORTAL_MODULES[key] || null;
    const roles = {}; if (!STUDENT_HIDES.includes(key)) roles.student = 'on'; if (!PARENT_HIDES.includes(key)) roles.parent = 'on';
    add({ id: 'school.portal.' + slug(key.replace(/^portal-/, '')), surface: 'school-portal', key, label: UNMETERED[key] || labels[key] || key, plan, kind: plan ? 'module' : 'unmetered', ...(FAMILY_COLLS[key] ? { collections: FAMILY_COLLS[key] } : {}), ...(FAMILY_MANDATORY.includes(key) ? { mandatory: true } : {}), ...(groupOf['p:' + key] ? { group: groupOf['p:' + key] } : {}),
      institutions: ['school'], roles, ownerOnly: false, familyPortal: true });
  }
  // Coaching teacher menus (coaching has its own entitlements, so no school plan applies).
  const menu = (inst.match(/teacher:\s*\[([^\]]*)\]/) || [, ''])[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
  for (const name of menu) {
    add({ id: 'coaching.teacher.' + slug(name), surface: 'coaching-teacher', key: name, _v: 'coach-t:' + name, label: name, plan: null, kind: 'menu', institutions: ['coaching'],
      roles: { teacher: 'on' }, ownerOnly: false, ...(COACH_SWITCH[name] ? { switchKeys: COACH_SWITCH[name] } : { mandatory: true }) });
  }
  const reg = {
    schema: 1, version: '1.0.0', source: 'scripts/acc-registry-build.mjs',
    actions: ['view', 'create', 'edit', 'delete', 'approve', 'export', 'publish', 'submit', 'pay', 'mark', 'correct', 'print', 'note', 'configure', 'restore', 'manage-keys'],
    scopes: ['institution', 'class', 'subject', 'batch', 'assigned-staff', 'self', 'linked-child'],
    roles: { school: ['owner', 'principal', 'teacher', 'accountant', 'office', 'staff', 'parent', 'student'], coaching: ['owner', 'teacher'] },
    plans: ['light', 'starter', 'elite', 'growth'],
    principalDefaults: PRINCIPAL_DEFAULTS,
    systemRoutes: ['school-setup', 'invite-accept', 'sign-in', 'platform-section'],
    features,
  };
  return reg;
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase()) {
  const reg = await build();
  fs.writeFileSync(OUT, JSON.stringify(reg, null, 1) + '\n');
  console.log('wrote', path.relative(ROOT, OUT), reg.features.length, 'features');
}
