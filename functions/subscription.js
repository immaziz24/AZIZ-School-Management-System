'use strict';
// Four-plan subscriptions and customer protection (Phase 06). Pure functions: no database, no network, no payment.
// Nothing here deletes a student, a file or any tenant record. Phase 08 wires these decisions into enforcement.
const reg = require('./plan-registry');
const DAY = 86400000;

// ---- 1. Lifecycle ---------------------------------------------------------------------------------
const STATES = ['trial', 'active', 'past_due', 'grace', 'read_only', 'cancelled', 'expired'];
// The live billing record still says "suspended" for what the PDF calls read_only: same state, two names.
const ALIAS = { suspended: 'read_only' };
const stateOf = (s) => ALIAS[s] || s;
const ALLOWED = {
  trial: ['active', 'expired', 'cancelled'],
  active: ['past_due', 'cancelled', 'expired'],
  past_due: ['active', 'grace', 'cancelled'],
  grace: ['active', 'read_only', 'cancelled'],
  read_only: ['active', 'cancelled', 'expired'],
  cancelled: ['active'],          // a cancelled customer may come back; records are still there
  expired: ['active'],            // paying again re-opens the same tenant
};
const KEEPS_DATA = true;          // expiry and cancellation never erase tenant records

// sub: { state, ... }. Returns the new subscription and an audit entry. Reason is optional (owner rule: no reason box for the Super Admin).
function transition(sub, to, { actor, reason, now } = {}) {
  const from = stateOf(sub && sub.state);
  const target = stateOf(to);
  if (!STATES.includes(from)) return { ok: false, error: 'unknown-state' };
  if (!STATES.includes(target)) return { ok: false, error: 'unknown-target' };
  if (!(ALLOWED[from] || []).includes(target)) return { ok: false, error: 'not-allowed', from, to: target };
  if (!actor) return { ok: false, error: 'actor-required' };
  const at = Number.isFinite(now) ? now : Date.now();
  const next = { ...sub, state: target, stateSince: at, previousState: from, dataErased: false };
  const audit = { kind: 'subscription-transition', tenantId: sub.tenantId || null, from, to: target, actor, reason: reason ? String(reason).slice(0, 300) : '', at, keepsData: KEEPS_DATA };
  return { ok: true, sub: next, audit };
}

// What the nightly job should do today. Failed payment: past_due on the day after due, grace after, read_only after grace days.
function nextStep(sub, { today, nowMs, graceDays = 7 } = {}) {
  const st = stateOf(sub.state); const now = Number.isFinite(nowMs) ? nowMs : Date.parse(today);
  if (st === 'trial') return sub.trialEndsMs && now > sub.trialEndsMs ? 'expired' : null;
  if (st === 'active') return sub.unpaidSinceMs && now > sub.unpaidSinceMs ? 'past_due' : (sub.endsOnMs && now > sub.endsOnMs ? 'expired' : null);
  if (st === 'past_due') return sub.unpaidSinceMs && now > sub.unpaidSinceMs + DAY ? 'grace' : null;
  if (st === 'grace') return sub.unpaidSinceMs && now > sub.unpaidSinceMs + (1 + graceDays) * DAY ? 'read_only' : null;
  return null;
}
// What a state lets the school do. Read-only and below can still view and export; nothing is hidden or erased.
function accessOf(state) {
  const st = stateOf(state);
  if (['trial', 'active', 'past_due', 'grace'].includes(st)) return { read: true, write: true, export: true };
  return { read: st === 'read_only', write: false, export: st === 'read_only' || st === 'cancelled' || st === 'expired' };
}

// ---- 2. Publishing policy + agreed snapshot --------------------------------------------------------
const POLICIES = ['new_only', 'renewal', 'immediate'];
// The contract a tenant agreed to: features, limits, price. Stored once, so later catalogue edits cannot change it by accident.
function makeSnapshot({ plan, planVersion, price, limits, now }) {
  return { plan, planVersion, price, limits: { ...limits }, features: reg.featuresForPlan(plan), agreedAt: Number.isFinite(now) ? now : Date.now() };
}
// change: { kind: 'commercial' | 'security', policy, newVersion, noticeDays }.
// Returns whether this tenant gets the new version now, at renewal, or not.
function appliesTo(sub, change, { now }) {
  if (!POLICIES.includes(change.policy || 'new_only')) return { apply: 'never', why: 'unknown-policy' };
  if (change.kind === 'security') return { apply: 'now', why: 'emergency-security-fix' };   // security fixes never remove paid features
  const policy = change.policy || 'new_only';
  if (policy === 'new_only') return sub.createdMs >= change.publishedMs ? { apply: 'now', why: 'new-customer' } : { apply: 'never', why: 'existing-keeps-agreed-version' };
  if (policy === 'renewal') {
    const need = (change.noticeDays === undefined ? 30 : change.noticeDays) * DAY;
    if (!sub.renewsOnMs) return { apply: 'never', why: 'no-renewal-date' };
    if (sub.createdMs >= change.publishedMs) return { apply: 'now', why: 'new-customer' };
    if (sub.renewsOnMs - change.noticeSentMs < need) return { apply: 'never', why: 'notice-too-short' };
    return { apply: 'renewal', at: sub.renewsOnMs, why: 'renewal-with-notice' };
  }
  if (sub.agreement && sub.agreement.allowsImmediate === true) return { apply: 'now', why: 'agreement-allows' };
  return { apply: 'never', why: 'agreement-does-not-allow-immediate' };
}
// Bulk migration is two steps: preview (changes nothing), then apply with an explicit approval.
function migrationPreview(subs, change, ctx) {
  const rows = subs.map((s) => ({ tenantId: s.tenantId, ...appliesTo(s, change, ctx) }));
  return { total: rows.length, now: rows.filter((r) => r.apply === 'now'), atRenewal: rows.filter((r) => r.apply === 'renewal'), untouched: rows.filter((r) => r.apply === 'never') };
}
function migrationApply(subs, change, ctx, { approved } = {}) {
  if (approved !== true) return { ok: false, error: 'approval-required' };
  const updates = [];
  for (const s of subs) {
    const r = appliesTo(s, change, ctx);
    if (r.apply === 'now') updates.push({ tenantId: s.tenantId, set: { planVersion: change.newVersion, snapshotFrom: 'new' } });
    if (r.apply === 'renewal') updates.push({ tenantId: s.tenantId, set: { pendingVersion: change.newVersion, pendingAt: r.at } });
  }
  return { ok: true, updates };
}

// ---- 3. Upgrade and downgrade -----------------------------------------------------------------------
// Upgrade: price the difference for the days left. Nothing is activated until the payment is settled.
function quoteUpgrade({ oldMonthly, newMonthly, daysLeft, cycleDays = 30 }) {
  if (!(newMonthly > oldMonthly)) return { ok: false, error: 'not-an-upgrade' };
  const d = Math.max(0, Math.min(daysLeft, cycleDays));
  return { ok: true, amount: Math.round((newMonthly - oldMonthly) * d / cycleDays) };
}
function activateUpgrade({ sub, quote, payment, target, now }) {
  if (!payment || payment.status !== 'settled' || !(payment.amount >= quote.amount)) return { ok: true, activated: false, sub, why: 'waiting-for-settled-payment' };
  return { ok: true, activated: true, sub: { ...sub, plan: target, upgradedAt: now } };
}
// Downgrade: normally at the next renewal. Over-quota is reported, never fixed by deleting anything.
function planDowngrade({ sub, target, usage, limits, grandfather = false, now }) {
  if (reg.ORDER.indexOf(target) >= reg.ORDER.indexOf(sub.plan)) return { ok: false, error: 'not-a-downgrade' };
  const over = [];
  for (const k of ['students', 'staff', 'storageMb']) if (limits[k] > 0 && (usage[k] || 0) > limits[k]) over.push({ what: k, used: usage[k], limit: limits[k] });
  const lost = reg.featuresForPlan(sub.plan).filter((id) => !reg.featuresForPlan(target).includes(id));
  const out = { ok: true, effectiveAt: sub.renewsOnMs || now, deletes: [], historicalRecords: 'kept', exportOffered: true, featuresLost: lost.length, over };
  out.status = over.length && !grandfather ? 'needs-remediation' : 'scheduled';
  out.remediation = over.length ? 'Export or archive records, or stay on the current plan. Nothing is deleted for you.' : '';
  out.grandfathered = !!(over.length && grandfather);
  return out;
}

// ---- 4. Overrides and access precedence -------------------------------------------------------------
// override: { tenantId, planVersion, featureId, mode: 'grant'|'deny', effectiveFrom, expiresOn, by, reason? }
function checkOverride(o) {
  const f = reg.registry.features.find((x) => x.id === Number(o.featureId));
  if (!o.tenantId || !o.planVersion) return { ok: false, error: 'scope-required' };
  if (!f) return { ok: false, error: 'unknown-feature' };
  if (!['grant', 'deny'].includes(o.mode)) return { ok: false, error: 'mode-required' };
  if (!o.effectiveFrom || !o.expiresOn || o.expiresOn <= o.effectiveFrom) return { ok: false, error: 'dates-required' };
  if (!o.by) return { ok: false, error: 'actor-required' };
  if (o.mode === 'deny' && f.kind === 'mandatory') return { ok: false, error: 'protected-baseline' };
  return { ok: true };
}
// Order of checks (PDF): 1 mandatory baseline + role/tenant, 2 contract/add-ons/overrides, 3 safety restrictions.
function resolveAccess({ tenantId, role, featureId, sub, overrides = [], addons = [], now }) {
  const f = reg.registry.features.find((x) => x.id === Number(featureId));
  if (!f) return { allowed: false, reason: 'unknown-feature' };
  if (!sub || sub.tenantId !== tenantId) return { allowed: false, reason: 'wrong-tenant' };
  if (f.roles && f.roles[role] === '-') return { allowed: false, reason: 'role-not-allowed' };
  const acc = accessOf(sub.state);
  if (f.kind === 'mandatory') return acc.read ? { allowed: true, reason: 'mandatory-baseline' } : { allowed: false, reason: 'state-' + stateOf(sub.state) };
  const mine = overrides.filter((o) => o.tenantId === tenantId && o.planVersion === sub.planVersion && Number(o.featureId) === Number(featureId) && checkOverride(o).ok && now >= o.effectiveFrom && now < o.expiresOn);
  const deny = mine.find((o) => o.mode === 'deny');
  const grant = mine.find((o) => o.mode === 'grant');
  let allowed; let reason;
  if (deny) { allowed = false; reason = 'override-deny'; }
  else if (reg.featuresForPlan(sub.plan).includes(f.id) && (sub.snapshot ? sub.snapshot.features.includes(f.id) : true)) { allowed = true; reason = 'contract'; }
  else if (addons.includes(f.id)) { allowed = true; reason = 'add-on'; }
  else if (grant) { allowed = true; reason = 'override-grant'; }
  else { allowed = false; reason = 'not-in-contract'; }
  if (allowed && !acc.write && !f.readOnlySafe && !acc.read) return { allowed: false, reason: 'state-' + stateOf(sub.state) };
  return { allowed, reason };
}

module.exports = { STATES, ALLOWED, stateOf, transition, nextStep, accessOf, POLICIES, makeSnapshot, appliesTo, migrationPreview, migrationApply, quoteUpgrade, activateUpgrade, planDowngrade, checkOverride, resolveAccess };
