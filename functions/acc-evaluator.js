'use strict';
// Access Control PDF 05, Phase SA-02 (ACC124): ONE decision for every institution product, in PDF 05's order. Each step must allow, or the
// request is refused at that step:
//   1 global      the feature's platform state (active, disabled, beta, trial, maintenance, retired); unknown states refuse
//   2 plan        the school's plan includes it, or an approved exception for this institution covers it right now (server time)
//   3 eligibility the institution type, role and action exist for this feature in the code (acc-registry eligible())
//   4 policy      the owner's Role permissions for this role or person: Off refuses, View refuses anything but view
//   5 scope       the record is in the caller's class, subject, batch, own record or linked child (acc-registry inScope())
// Fixed rules no exception can open: a family portal on AZIZ Light, an owner-only screen for anyone else, a hard global block.
// Pure: the caller passes what the server read (plan from plan-gate.js, policy from role-perms.js / role-policy.js). It reuses those
// modules' own rules instead of copying them, so there is still only one way each question is answered.
// Today the live checks (database rules, plan-gate.js, role-perms.js, role-policy.js) stay as they are; this joins them for the Super Admin's
// screens and the shared decision fixtures. SA-03 onwards moves callers onto it one at a time, never by changing them all at once.
const reg = require('./acc-registry');
const pg = require('./plan-gate');

const STATES = { active: 'all', beta: 'cohort', trial: 'cohort', maintenance: 'read', disabled: 'none', retired: 'none' };
const READS = new Set(['view', 'print', 'export']);
// An action inside a screen that opens on a higher plan than the screen (fee-gateway.js schoolPlanOk: online payment from Elite).
const ACTION_TIERS = { 'school.portal.fees': { pay: 'elite' } };
const deny = (step, reason, extra) => ({ allowed: false, step, reason, ...(extra || {}) });

function decide(input) {
  const q = input || {}; const now = Number.isFinite(q.nowMs) ? q.nowMs : NaN;
  const f = reg.resolve(q.feature); if (!f) return deny('eligibility', 'unknown-feature');
  // 1 global
  const g = q.global && q.global[f.id] ? q.global[f.id] : { state: 'active' };
  const mode = STATES[g.state]; if (!mode) return deny('global', 'unknown-state');
  if (mode === 'none') return deny('global', 'feature-' + g.state);
  if (mode === 'read' && !READS.has(q.action)) return deny('global', 'maintenance');
  if (mode === 'cohort' && !(Array.isArray(g.tenants) && g.tenants.includes(q.institutionId))) return deny('global', g.state + '-not-in-cohort');
  // 2 plan (school only: coaching and tuition use their own entitlements, read by their own checks). A published policy (SA-03), when given,
  // replaces the registry's minimum plan; a feature it does not list keeps the registry's. It never changes the fixed rules below.
  if (f.institutions.includes('school') && q.institutionType === 'school') {
    const gate = String(q.plan == null ? '' : q.plan); const pf = q.policy && q.policy.ok && q.policy.features ? q.policy.features[f.id] : null;
    const open = pf && 'minPlan' in pf ? (!pf.minPlan ? { open: true, reason: 'not-plan-controlled' } : pg.opens(gate, pf.minPlan) && (gate === '' || pg.RANK.includes(gate)) ? { open: true, reason: 'in-plan' } : { open: false, reason: 'not-in-plan', minPlan: pf.minPlan }) : pg.featureOpen(gate, f.id);
    if (f.surface === 'school-portal' && q.plan === 'light') return deny('plan', 'light-has-no-family-portal'); // fixed: no exception opens this
    if (!open.open) {
      // SA-05: one exception (q.exception) or the institution's list (q.exceptions); a revoked, rejected or waiting one never counts (ACC139).
      const list = Array.isArray(q.exceptions) ? q.exceptions : q.exception ? [q.exception] : [];
      const ok = list.some((ex) => ex && ex.feature === f.id && ex.institutionId === q.institutionId && ex.status === 'approved' && (!ex.roles || !ex.roles.length || ex.roles.includes(q.role))
        && Number.isFinite(now) && Number(ex.startMs) <= now && now < Number(ex.endMs));
      if (!ok) return deny('plan', open.reason, open.minPlan ? { minPlan: open.minPlan } : {});
    }
    const tier = (ACTION_TIERS[f.id] || {})[q.action]; if (tier && !pg.opens(String(q.plan == null ? '' : q.plan), tier)) return deny('plan', 'action-not-in-plan', { minPlan: tier });
  }
  // 3 eligibility (owner-only, unknown role, unknown action, wrong institution type)
  const el = reg.eligible({ feature: f.id, role: q.role, action: q.action, institutionType: q.institutionType });
  if (!el.allowed) return deny('eligibility', el.reason);
  const pr = q.policy && q.policy.ok && q.policy.features && q.policy.features[f.id] ? q.policy.features[f.id].roles || {} : null;
  if (pr && q.role !== 'owner' && pr[q.role] === 'none') return deny('eligibility', 'not-offered'); // SA-04: withheld on every school
  // 4 the owner's Role permissions (undefined = today's default, which the role-perms modules already resolved into level)
  if (q.role !== 'owner') {
    const def = pr && pr[q.role] ? pr[q.role] !== 'off' : el.defaultOn; // the published default for this role, else the registry's
    const lv = q.level === undefined ? (def ? true : false) : q.level;
    if (lv === false) return deny('policy', 'switched-off');
    if (lv === 'view' && !READS.has(q.action)) return deny('policy', 'view-only');
    if (lv !== true && lv !== 'view') return deny('policy', 'unknown-level');
  }
  // 5 resource scope (only when a record is given: lists are already filtered by the module that reads them)
  if (q.record !== undefined && !reg.inScope(el.scope, q.ctx, q.record)) return deny('scope', 'out-of-scope');
  return { allowed: true, step: 'done', reason: 'allowed', feature: f.id, scope: el.scope };
}

module.exports = { STATES, ACTION_TIERS, decide };
