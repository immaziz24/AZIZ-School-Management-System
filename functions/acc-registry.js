'use strict';
// Access Control Centre, Mark 01 Phase 02 (ACC007-ACC012): the central feature registry.
// acc-registry.json is built by scripts/acc-registry-build.mjs from the existing screens; tests fail if it falls out of date.
// Pure functions: no database, no network. Nothing calls this yet, so app behaviour is unchanged; Phase 03 (plans) and Phase 04
// (role and personal permissions) build on it. Every unknown thing is refused.
const SCHEMA = 1;
const DATA = require('./acc-registry.json');

// ---- ACC012: schema and structure check -------------------------------------------------------------------------------------
function validate(reg) {
  const errors = [];
  if (!reg || reg.schema !== SCHEMA) return ['schema must be ' + SCHEMA];
  if (!/^\d+\.\d+\.\d+$/.test(String(reg.version || ''))) errors.push('version must look like 1.0.0');
  const actions = new Set(reg.actions || []); const scopes = new Set(reg.scopes || []); const plans = new Set(reg.plans || []);
  const allRoles = new Set(Object.values(reg.roles || {}).flat());
  const ids = new Set(); const keys = new Set(); const names = new Map();
  for (const f of reg.features || []) {
    const at = 'feature ' + (f && f.id);
    if (!f || typeof f.id !== 'string' || !/^(school|coaching)\.[a-z-]+\.[a-z0-9-]+$/.test(f.id)) { errors.push('bad id ' + (f && f.id)); continue; }
    if (ids.has(f.id)) errors.push('duplicate id ' + f.id); ids.add(f.id);
    const sk = f.surface + '|' + f.key; if (keys.has(sk)) errors.push('duplicate screen ' + sk); keys.add(sk);
    if (f.plan !== null && !plans.has(f.plan)) errors.push(at + ': unknown plan ' + f.plan);
    if (!Array.isArray(f.institutions) || !f.institutions.length || f.institutions.some((t) => !reg.roles[t])) errors.push(at + ': unknown institution type');
    const typeRoles = new Set((f.institutions || []).flatMap((t) => reg.roles[t] || []));
    const acts = Object.keys(f.actions || {});
    if (!acts.length) errors.push(at + ': no actions');
    for (const a of acts) {
      if (!actions.has(a)) errors.push(at + ': unknown action ' + a);
      if (!scopes.has(f.actions[a].scope)) errors.push(at + ': unknown scope for ' + a);
    }
    for (const [r, v] of Object.entries(f.roles || {})) {
      if (!allRoles.has(r) || !typeRoles.has(r)) errors.push(at + ': role ' + r + ' does not exist for this institution');
      if (!['on', 'view', 'off'].includes(v)) errors.push(at + ': bad default ' + v + ' for ' + r);
      if (f.ownerOnly && r !== 'owner') errors.push(at + ': owner-only screen given to ' + r);
    }
    const ownerOnlyActs = acts.filter((a) => f.actions[a].ownerOnly);
    for (const [label, list] of [['principalActions', f.principalActions || []], ...Object.entries(f.deskActions || {}).map(([r, l]) => ['deskActions.' + r, l])]) {
      for (const a of list) {
        if (!acts.includes(a)) errors.push(at + ': ' + label + ' has action ' + a + ' the screen does not have');
        if (ownerOnlyActs.includes(a)) errors.push(at + ': ' + label + ' gives the owner-only action ' + a);
      }
    }
    for (const n of f.aliases || []) {
      if (names.has(n) || n === f.id) errors.push(at + ': alias ' + n + ' is used twice');
      names.set(n, f.id);
    }
  }
  for (const [n, id] of names) if (ids.has(n)) errors.push('alias ' + n + ' of ' + id + ' is also a feature id');
  return errors;
}

const ERRORS = validate(DATA);
const OK = ERRORS.length === 0; // a broken registry refuses everything (fail closed)
const BY_ID = new Map(); const BY_NAME = new Map();
if (OK) for (const f of DATA.features) { BY_ID.set(f.id, f); BY_NAME.set(f.id, f); BY_NAME.set(f.surface + ':' + f.key, f); for (const n of f.aliases || []) BY_NAME.set(n, f); }

// ---- ACC007: one canonical feature for an id, an old name (alias) or a screen key ------------------------------------------------
// An alias is only another name for the same entry: it can never carry rights of its own.
function resolve(name) { return OK ? BY_NAME.get(String(name || '')) || null : null; }

// ---- ACC008, ACC009, ACC011: may this role ever do this action here? (plan and owner choices come later) -------------------------
function eligible({ feature, role, action, institutionType }) {
  if (!OK) return { allowed: false, reason: 'registry-invalid' };
  const f = resolve(feature);
  if (!f) return { allowed: false, reason: 'unknown-feature' };
  const type = String(institutionType || '');
  if (!f.institutions.includes(type)) return { allowed: false, reason: 'wrong-institution-type' };
  if (!(DATA.roles[type] || []).includes(role)) return { allowed: false, reason: 'unknown-role' };
  const act = f.actions[action];
  if (!act) return { allowed: false, reason: 'unknown-action' };
  if ((f.ownerOnly || act.ownerOnly) && role !== 'owner') return { allowed: false, reason: 'owner-only' };
  if (!(role in f.roles)) return { allowed: false, reason: 'role-not-eligible' };
  let list = null;
  if (role === 'principal' && f.roles.principal === 'view') list = f.principalActions || ['view'];
  if (role === 'principal' && f.roles.principal === 'off') list = f.principalActions || ['view'];
  if (f.deskActions && f.deskActions[role]) list = f.deskActions[role];
  if (list && !list.includes(action)) return { allowed: false, reason: 'action-not-for-role' };
  return { allowed: true, reason: 'eligible', scope: act.scope, defaultOn: f.roles[role] !== 'off', feature: f.id };
}

// ---- ACC010: whose record? The context comes from the server's own membership read, never from what the browser sent ----------
// ctx: { institutionId, uid, classIds, subjectKeys, batchIds, studentIds (linked children), staffIds }
// record: { institutionId, classId, subjectKey, batchId, studentId, uid, staffId }
function inScope(scope, ctx, record) {
  if (!ctx || !record || !ctx.institutionId || record.institutionId !== ctx.institutionId) return false;
  const has = (list, v) => Array.isArray(list) && v != null && v !== '' && list.includes(v);
  switch (scope) {
    case 'institution': return true;
    case 'class': return has(ctx.classIds, record.classId);
    case 'subject': return has(ctx.subjectKeys, record.subjectKey);
    case 'batch': return has(ctx.batchIds, record.batchId);
    case 'assigned-staff': return has(ctx.staffIds, record.staffId);
    case 'self': return !!ctx.uid && record.uid === ctx.uid;
    case 'linked-child': return has(ctx.studentIds, record.studentId);
    default: return false;
  }
}

// ---- ACC012: read-only summary for screens and apps. Counts are worked out from the entries, never typed in -----------------------
function summary() {
  if (!OK) return { schema: SCHEMA, version: null, ok: false, features: [] };
  const plans = DATA.plans; const rank = (p) => plans.indexOf(p);
  const count = (surface, role) => Object.fromEntries(plans.map((p) => [p, DATA.features.filter((f) => f.surface === surface && f.plan && rank(f.plan) <= rank(p)
    && (!role || f.roles[role] != null) && !(surface === 'school-portal' && p === 'light')).length]));
  return {
    schema: SCHEMA, version: DATA.version, ok: true,
    counts: { owner: count('school-owner'), teacher: count('school-teacher'), student: count('school-portal', 'student'), parent: count('school-portal', 'parent'),
      principal: count('school-owner', 'principal') }, // ACC051: screens a principal may be given, by plan (owner-only ones never count)
    features: DATA.features.map((f) => ({ id: f.id, label: f.label, surface: f.surface, plan: f.plan, kind: f.kind })),
  };
}

// A screen or app built for another registry schema gets no answer it could misread.
function compatible(clientSchema) { return Number(clientSchema) === SCHEMA; }

module.exports = { SCHEMA, DATA, OK, ERRORS, validate, resolve, eligible, inScope, summary, compatible };
