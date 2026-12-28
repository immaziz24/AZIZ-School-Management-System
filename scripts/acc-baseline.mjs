// Access Control Centre, Mark 01 Phase 01 (ACC002, ACC003, ACC004, ACC006): the evidence baseline.
// Read only. It reads the plan registry, the role lists and the screens, and prints the counts the audit
// report quotes. It changes nothing and is not loaded by the app.
// Run: node scripts/acc-baseline.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

export const PLANS = ['light', 'starter', 'elite', 'growth'];

// Owner registry entries that are print layouts, not tiles: they have no heading and never show in the launcher.
export const PRINT_ONLY = ['bulk-cards', 'payslip'];
// Owner tiles that no plan controls (open on every plan). Found on the live ABCD owner screen on 28 Dec 2026.
export const ALWAYS_OPEN_OWNER = ['people-teachers', 'people-staff', 'people-parents', 'setup-receipt', 'role-perms', 'account'];
// Family screens shown on every plan the portal opens on, with no plan gate of their own.
export const UNMETERED_PORTAL = ['portal-live', 'portal-bus'];
// Portal screens each family role hides (from public/sign-in.mjs).
export const STUDENT_HIDES = ['portal-fees', 'portal-reminders', 'portal-push', 'portal-consents', 'portal-pickup', 'portal-ptm', 'portal-messages'];
export const PARENT_HIDES = ['portal-submit'];

export async function baseline() {
  const pm = await import(pathToFileURL(path.join(ROOT, 'public/plan-modules.mjs')).href);
  const rp = require(path.join(ROOT, 'functions/role-perms.js'));
  const ent = require(path.join(ROOT, 'functions/entitlements.js'));
  const html = read('public/index.html');
  const inst = read('public/institution.mjs');
  const per = (map, skip = []) => Object.fromEntries(PLANS.map((p) => [p, Object.entries(map).filter(([k, t]) => !skip.includes(k) && pm.inPlan(t, p)).length]));
  const portalFor = (hides, plan) => (plan === 'light' ? 0 : Object.entries(pm.PORTAL_MODULES).filter(([k, t]) => !hides.includes(k) && pm.inPlan(t, plan)).length);
  const navTeacher = (inst.match(/teacher:\s*\[([^\]]*)\]/) || [, ''])[1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter(Boolean);
  const sectionIds = new Set([...html.matchAll(/<section[^>]*\bid="([^"]+)"/g)].map((m) => m[1]));
  const resolve = (b) => ({ client: pm.gateOf(b) || 'no gate (all open)', server: ent.canUse({ billing: b, role: 'parent', featureId: 57 }).reason });
  return {
    owner: {
      registryTotal: Object.keys(pm.OWNER_MODULES).length,
      registryPerPlan: per(pm.OWNER_MODULES),
      tilesPerPlan: Object.fromEntries(PLANS.map((p) => [p, per(pm.OWNER_MODULES, PRINT_ONLY)[p] + ALWAYS_OPEN_OWNER.length])),
      printOnly: PRINT_ONLY, alwaysOpen: ALWAYS_OPEN_OWNER,
    },
    teacher: { registryPerPlan: per(pm.TEACHER_MODULES), switchable: rp.SCHOOL_KEYS.length, notSwitchable: Object.keys(pm.TEACHER_MODULES).filter((k) => !rp.SCHOOL_KEYS.includes(k)) },
    student: { perPlan: Object.fromEntries(PLANS.map((p) => [p, portalFor(STUDENT_HIDES, p)])), withUnmetered: portalFor(STUDENT_HIDES, 'growth') + UNMETERED_PORTAL.length },
    parent: { perPlan: Object.fromEntries(PLANS.map((p) => [p, portalFor(PARENT_HIDES, p)])), withUnmetered: portalFor(PARENT_HIDES, 'growth') + UNMETERED_PORTAL.length },
    coaching: { teacherMenu: navTeacher, teacherSwitches: rp.COACH_KEYS },
    sections: { printOnlyPresent: PRINT_ONLY.filter((k) => sectionIds.has(k)), unmeteredPresent: UNMETERED_PORTAL.filter((k) => sectionIds.has(k)) },
    planResolvers: Object.fromEntries([
      ['growth active', { plan: 'growth', status: 'active' }], ['starter active', { plan: 'starter', status: 'active' }], ['light active', { plan: 'light', status: 'active' }],
      ['standard active (ABCD)', { plan: 'standard', status: 'active' }], ['free trial', { plan: 'trial', status: 'trial' }], ['registered, not paid', { status: 'pending' }],
    ].map(([k, b]) => [k, resolve(b)])),
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === path.resolve(process.argv[1]).toLowerCase()) console.log(JSON.stringify(await baseline(), null, 2));
