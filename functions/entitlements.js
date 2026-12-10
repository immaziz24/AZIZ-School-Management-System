'use strict';
// Four-plan entitlement engine (Rev 2 DRAFT, Phase 03). Pure functions, no database or network.
// Not wired into index.js, rules or billing yet: it is the single decision function that Phase 04+ will call.
// Rule 1: the plan always comes from the server-side school record, never from a login token or the browser.
// Rule 2: Light has no parent or student portal. Only public (P) and background (B) features reach them.
const reg = require('./plan-registry');
const ORDER = reg.ORDER;
const ROLES = ['owner', 'principal', 'teacher', 'parent', 'student'];

function byId(id) { return reg.registry.features.find((f) => f.id === Number(id)) || null; }

// billing: the school's server record, e.g. { plan: 'light', status: 'active' }.
// token: whatever the browser sent. It is deliberately ignored, so an old token cannot keep a downgraded school's access.
function planOf(billing, token) { // eslint-disable-line no-unused-vars
  const p = billing && typeof billing.plan === 'string' ? billing.plan.toLowerCase() : '';
  return ORDER.includes(p) ? p : null;
}

function canUse({ billing, token, role, featureId, registry }) {
  const f = registry ? registry.features.find((x) => x.id === Number(featureId)) : byId(featureId);
  if (!f) return { allowed: false, reason: 'unknown-feature' };
  if (!ROLES.includes(role)) return { allowed: false, reason: 'unknown-role' };
  const plan = planOf(billing, token);
  if (!plan) return { allowed: false, reason: 'no-plan' };
  if (billing.status && ['suspended', 'cancelled', 'archived'].includes(billing.status)) return { allowed: false, reason: 'account-' + billing.status };
  if (ORDER.indexOf(f.tier) > ORDER.indexOf(plan)) return { allowed: false, reason: 'not-in-plan' };
  const family = role === 'parent' || role === 'student';
  if (family && plan === 'light') {
    // On Light the family may only use public or background features, as listed for this feature in the registry.
    const code = role === 'parent' ? f.roles.parent : f.roles.student;
    const ok = f.tier === 'light' && (code === 'P' || code === 'B');
    return ok ? { allowed: true, reason: 'light-public-or-background' } : { allowed: false, reason: 'light-no-family-portal' };
  }
  // Every plan: a "-" in the Rev 2 role matrix means that role never uses the feature (family roles included).
  if (f.roles[role] === '-') return { allowed: false, reason: 'role-not-allowed' };
  return { allowed: true, reason: 'plan-includes-feature' };
}

// Direct-URL / callable guard: throw so a handler can use it as one line.
function assertEntitled(args) {
  const r = canUse(args);
  if (!r.allowed) { const e = new Error('Your plan does not include this feature.'); e.code = 'permission-denied'; e.reason = r.reason; throw e; }
  return r;
}

module.exports = { planOf, canUse, assertEntitled, ROLES };
