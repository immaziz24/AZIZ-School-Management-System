'use strict';
// Phase 08: ONE entitlement decision for every protected path. Order (PDF): tenant, user, role, subscription state, feature, readiness, quota.
// decide() is pure. makeGuard() adds the data loading, a short cache, and a safe rollout mode (off / shadow / enforce).
const sub = require('./subscription');
const reg = require('./plan-registry');
const ACTIONS = ['read', 'write', 'export', 'security'];
const feature = (id) => reg.registry.features.find((f) => f.id === Number(id));

// in:  { tenantId, member: { tenantId, uid, active, role } | null, uid, role?, billing: { status, plan } | null, featureId?, action, entitlements: { off: [] } | null, usage?: { key, used, limit, delta } }
// out: { allow, code, message, upgrade }
function decide(i) {
  const deny = (code, message, upgrade) => ({ allow: false, code, message, upgrade: !!upgrade });
  if (!i.uid) return deny('unauthenticated', 'Sign in first.');
  if (!ACTIONS.includes(i.action)) return deny('bad-action', 'Unknown action.');
  // 1. tenant and user. The membership must belong to this user AND this tenant; an id from the browser is never trusted on its own.
  const m = i.member; if (!m || m.uid !== i.uid || m.tenantId !== i.tenantId || m.active !== true) return deny('not-a-member', 'You do not have access to this account.');
  const role = m.role;
  // 2. role
  const f = i.featureId ? feature(i.featureId) : null;
  if (i.featureId && !f) return deny('unknown-feature', 'Unknown feature.');
  if (f && f.roles && f.roles[role] === '-') return deny('role-not-allowed', 'Your role cannot use this tool.');
  if (f && i.action === 'write' && f.roles && f.roles[role] === 'V') return deny('role-view-only', 'Your role can view this tool but not change it.');
  // 3. subscription state. Security tools and data export stay available when a school is suspended, cancelled or expired.
  const b = i.billing || {}; const state = sub.STATES.includes(sub.stateOf(b.status)) ? sub.stateOf(b.status) : 'active';
  const acc = sub.accessOf(state);
  if (i.action === 'security') { /* always allowed for a member */ }
  else if (i.action === 'export') { if (!acc.export) return deny('state-' + state, 'Export is not available in this state.'); }
  else if (i.action === 'write' && !acc.write) return deny('state-' + state, 'This school is read-only. Your records are safe and you can still export them.');
  else if (i.action === 'read' && !acc.read) return deny('state-' + state, 'This school is not available right now. You can export your data.');
  // 4. feature entitlement: the plan contract plus the school's own on/off list, and a switched-off catalogue state (readiness)
  if (f && f.kind !== 'mandatory' && i.action !== 'security') {
    const off = new Set((i.entitlements && i.entitlements.off) || []);
    if (b.plan && reg.ORDER.includes(b.plan) && !reg.featuresForPlan(b.plan).includes(f.id) && !((i.entitlements && i.entitlements.grants) || []).includes(f.id)) return deny('not-in-plan', 'This tool is not part of your plan.', true);
    if (off.has(String(f.id)) || off.has('feature-' + f.id)) return deny('feature-off', 'This tool is switched off for your school.', true);
  }
  // 5. quota: checked here for the message, and reserved atomically by reserve() at the moment of writing
  const u = i.usage;
  if (u && i.action === 'write' && u.limit > 0 && u.used + (u.delta || 1) > u.limit) return deny('quota', 'You have reached the limit of your plan.', true);
  return { allow: true, code: 'ok', message: '', upgrade: false };
}

// Atomic reservation. Call inside the transaction that also writes the record, so two requests at the last free slot cannot both win.
// floor: the real count taken just before, so a missing or stale counter can never let extra records through.
async function reserve(tx, usageRef, key, delta, limit, floor = 0) {
  const snap = await tx.get(usageRef); const used = Math.max(snap.exists ? Number(snap.data()[key]) || 0 : 0, Number(floor) || 0); const d = Math.max(1, Math.round(delta || 1));
  if (limit > 0 && used + d > limit) { const e = new Error('You have reached the limit of your plan.'); e.code = 'quota'; throw e; }
  tx.set(usageRef, { [key]: used + d }, { merge: true }); return used + d;
}

// ttlMs: how long a loaded answer may be reused. Short on purpose: a plan change or a removed member shows up within this time,
// and invalidate() clears it at once when the server itself makes the change.
// Batch 3: a free trial whose end date (plus any grace days) has passed is read-only, the same as the database rules.
function trialOver(d, nowMs) { const t = d && d.status === 'trial' && d.trialEnds && typeof d.trialEnds.toMillis === 'function' ? d.trialEnds.toMillis() : 0; return t > 0 && nowMs > t + (Number(d.graceDays) || 0) * 86400000; }

function makeGuard({ db, logger, now = () => Date.now(), ttlMs = 30000, mode = async () => 'shadow', count = async () => {}, isAdmin = async () => false }) {
  const cache = new Map();
  const memo = async (key, load) => { const hit = cache.get(key); if (hit && now() - hit.at < ttlMs) return hit.v; const v = await load(); cache.set(key, { at: now(), v }); if (cache.size > 2000) cache.clear(); return v; };
  const invalidate = (tenantId) => { for (const k of [...cache.keys()]) if (!tenantId || k.includes('|' + tenantId + '|')) cache.delete(k); };
  async function check({ kind, tenantId, uid, featureId, action = 'write', usage, fresh }) {
    if (await memo('a|' + tenantId + '|' + uid, () => isAdmin(uid))) return { allow: true, code: 'platform-admin', message: '', upgrade: false };
    const base = kind === 'institution' ? 'institutions/' + tenantId : 'schools/' + tenantId;
    if (fresh) invalidate(tenantId);
    const member = await memo('m|' + tenantId + '|' + uid, async () => { const s = await db.doc(kind === 'institution' ? 'memberships/' + uid + '_' + tenantId : base + '/members/' + uid).get(); const d = s.exists ? s.data() : null; return d ? { tenantId, uid: d.uid || uid, active: kind === 'institution' ? d.status === 'active' : d.active === true, role: d.role } : null; });
    const billing = await memo('b|' + tenantId + '|', async () => { const s = await db.doc(kind === 'institution' ? base : base + '/billing/main').get(); const d = s.exists ? s.data() : null; if (!d) return null; let plan = d.plan; if (kind !== 'institution' && plan && !reg.ORDER.includes(plan)) { const p = await db.doc('plans/' + plan).get(); if (p.exists && reg.ORDER.includes(p.data().basedOn)) plan = p.data().basedOn; } return { status: kind === 'institution' ? (d.status === 'active' ? 'active' : 'suspended') : trialOver(d, now()) ? 'suspended' : d.status, plan }; });
    const entitlements = kind === 'institution' ? null : await memo('e|' + tenantId + '|', async () => { const s = await db.doc(base + '/entitlements/main').get(); return s.exists ? s.data() : null; });
    return decide({ tenantId, uid, member, billing, featureId, action, entitlements, usage });
  }
  // The enforcement point. off: never blocks and never records. shadow: records what would be blocked, never blocks. enforce: blocks.
  async function guard(args, HttpsError) {
    const m = await mode(); if (m === 'off') return { allow: true, mode: m };
    let r; try { r = await check(args); } catch (error) { if (logger) logger.warn('entitlement check failed', error); return { allow: true, mode: m, error: true }; }
    if (r.allow) return { ...r, mode: m };
    try { await count({ code: r.code, featureId: args.featureId || 0, action: args.action || 'write', tenantId: args.tenantId, uid: args.uid, mode: m }); } catch (e) { /* counting must never break a request */ }
    if (m === 'enforce') throw new HttpsError(r.code === 'quota' || r.code === 'not-in-plan' || r.code === 'feature-off' ? 'failed-precondition' : r.code.startsWith('state-') ? 'failed-precondition' : 'permission-denied', r.message);
    return { ...r, allow: true, wouldDeny: true, mode: m };
  }
  return { check, guard, invalidate, cacheSize: () => cache.size };
}
module.exports = { trialOver, ACTIONS, decide, reserve, makeGuard };
