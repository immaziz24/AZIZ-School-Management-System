// Batch 6 (24 Dec 2026): which plan first opens each module of the app (owner, teacher and family screens).
// Built from the plan feature list (plan-registry-v2.json, 158 features: Light 45, Starter +25, Elite +66, Growth +22).
// A plan opens its own modules and every module of the smaller plans. A free trial and a school that has not paid yet see everything
// (a school that has not paid cannot add people; that lock is on the server). A module that is not in the plan is hidden.
export const RANK = ['light', 'starter', 'elite', 'growth'];
export const NAMES = { light: 'AZIZ Light', starter: 'Starter', elite: 'Elite', growth: 'Growth' };
const L = 'light'; const S = 'starter'; const E = 'elite'; const G = 'growth';

// Owner and principal modules (the keys ui.mjs uses: the section id, or its heading in lower case).
export const OWNER_MODULES = {
  // Daily work
  attention: L, summary: L, notices: L, inbox: L, checklist: S, 'attendance-review': S, approvals: E, pushlog: E, 'student-leave': E, calendar: E, timetable: E,
  substitutions: E, 'attendance-report': E, visitors: G, pickupgate: G,
  // Students and admissions
  'student-roster': L, roster: L, profile360: L, 'family-access': S, promotion: S, qrcards: E, enquiries: E, 'bulk-import': E, cards: E, certificates: E, behaviour: E,
  achievements: E, health: G, alumni: G, hostelrooms: G, hostelstays: G, hostelattendance: G, hostelvisitors: G, hostelincidents: G, canteenmenu: G, canteenplans: G,
  canteenwallet: G, pickuppeople: G,
  // Classes and exams
  'academic-setup': L, 'class-teachers': L, 'exam-setup': L, 'marks-review': L, 'report-card': L, 'homework-owner': S, diary: S, grading: E, 'lessons-owner': E,
  syllabus: E, onlinetests: E, questionbank: E, library: E, bookreservations: E, ebooks: G, riskboard: G,
  // Fees and accounts
  fees: L, defaulters: L, concessions: L, finance: L, feereminders: E, reports: E, scholarships: G, scholarshipapps: G, expenses: G, budgets: G, purchaseorders: G,
  ledger: G, sales: G, workflowrules: G,
  // Staff
  staffdir: L, departments: E, 'staff-profiles': L, 'teacher assignment': L, 'staff directory': L, 'staff-attendance': L, staffdocs: E, checkins: E, 'qr-screen': E,
  disputes: E, hours: E, 'leave-review': E, payroll: E, 'bulk-cards': E, payslip: E, workload: E, appraisals: G, trainings: G, 'biometric-import': G,
  // Transport and campus
  storage: L, 'bus-tracking': G, routes: E, riders: E, vehicles: E, activities: E, members: E, tickets: E, inventory: G, assets: G, vendors: G, lostfound: G,
  // Parents and website
  website: L, siteextras: E, ptm: E, eventregs: E, consents: E, complaints: E, minutes: E,
  // Settings and data
  'school profile': L, prefs: L, 'principal-access': L, backup: L, 'audit-log': S, 'plan-section': L, people: L,
};
// The invitation screen (not an owner module) stays open on every plan.
export const ALWAYS = { 'invite-accept': L };
// Teacher screens.
export const TEACHER_MODULES = {
  'my assignment': L, 'attendance-mark': L, 'exam-marks': L, 'my-attendance': L, 'teacher-notices': L, 'teacher-live': G, 'teacher-homework': S, 'teacher-materials': S,
  // Batch 8: three teacher tools that work on their own come down to Starter (the owner's modules do not change).
  'teacher-assessments': S, 'teacher-submissions': S, 'teacher-lessons': S, 'teacher-studentleave': E, checkin: E, dispute: E, 'leave-request': E, 'teacher-requests': E, 'my-pay': E,
  'teacher-timetable': E, 'teacher-cover': E, 'teacher-calendar': E,
};
// Student and parent screens (the portals start on Starter).
export const PORTAL_MODULES = {
  'portal-results': S, 'portal-attendance': S, 'portal-homework': S, 'portal-materials': S, 'portal-fees': S, 'portal-reminders': S, 'portal-notices': S,
  'portal-profile': S, 'portal-idcard': S, 'portal-life': S, 'portal-submit': S, 'portal-assessments': E, 'portal-tests': E, 'portal-timetable': E, 'portal-push': E,
  'portal-calendar': E, 'portal-ptm': E, 'portal-events': E, 'portal-consents': E, 'portal-messages': E, 'portal-leave': E, 'portal-ebooks': G, 'portal-pickup': G,
};
export const ALL_MODULES = { ...OWNER_MODULES, ...TEACHER_MODULES, ...PORTAL_MODULES, ...ALWAYS };

export const inPlan = (tier, plan) => RANK.indexOf(tier) <= RANK.indexOf(plan);
// How many owner modules a plan opens (shown on the plan cards).
export const ownerCount = (plan) => Object.values(OWNER_MODULES).filter((t) => inPlan(t, plan)).length;
export const ownerTotal = () => Object.keys(OWNER_MODULES).length;
// The plan to gate by: one of the four plans, or '' for no gating (trial, not paid yet, older plan without a base plan).
export function gateOf(billing, basedOn = '') {
  const b = billing || {};
  if (b.status === 'trial' || b.status === 'pending' || !b.plan) return '';
  if (RANK.includes(b.plan)) return b.plan;
  return RANK.includes(basedOn) ? basedOn : '';
}
// Batch 7: every module stays on the screen; the ones outside the plan get data-plan-lock="<plan that opens it>" and ui.mjs shows them
// locked (dimmed, with a lock and the plan name; opening one shows the upgrade note). Sections are found by id, or by heading for keys with a space.
export function applyPlanModules(plan, root = document) {
  const sections = [...root.querySelectorAll('section')];
  const byTitle = (key) => sections.filter((s) => (s.querySelector('h1,h2,h3')?.textContent || '').trim().toLowerCase() === key);
  let locked = 0;
  for (const [key, tier] of Object.entries(ALL_MODULES)) {
    const found = key.includes(' ') ? byTitle(key) : [root.getElementById ? root.getElementById(key) : root.querySelector('#' + key)].filter(Boolean);
    for (const s of found) {
      if (plan && !inPlan(tier, plan)) { if (s.getAttribute('data-plan-lock') !== tier) s.setAttribute('data-plan-lock', tier); locked++; }
      else if (s.hasAttribute('data-plan-lock')) s.removeAttribute('data-plan-lock');
    }
  }
  return locked;
}
