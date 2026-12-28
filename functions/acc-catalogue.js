'use strict';
// Access Control PDF 05, Phase SA-02 (ACC121-ACC123): the Super Admin's view of the shared ACC registry.
//  ACC121 catalogue()       every canonical feature ID with its plan, roles, actions, institution types, prerequisites, sensitivity and
//                           protected (never delegable) flags. Read from acc-registry.json only: nothing is typed in, nothing is invented.
//  ACC122 contract()        a versioned published policy snapshot (separate from any draft), and parseContract() that a website or app uses:
//                           an unknown schema, a missing field or an unknown value never opens anything.
//  ACC123 validateDraft()   checks a proposed plan or role change against the fixed rules before it can ever be published.
// Pure functions: no database, no network. Nothing here changes what anyone can open today; SA-03 builds publishing on top of it.
const reg = require('./acc-registry');

const RANK = ['light', 'starter', 'elite', 'growth'];
const CONTRACT = 'aziz-acc-policy'; const CONTRACT_SCHEMA = 1;

// How sensitive a screen's records are (shown to the Super Admin; used by later phases for support access and exports).
const SENSITIVE = [
  ['financial', /^(fees|finance|payroll|payslip|concessions|defaulters|feereminders|ledger|expenses|canteenwallet|refunds?|accounts?|fee-settings|setup-receipt|portal-fees|portal-feereminders|fin-.*|area-fees|area-payroll)$/],
  ['health', /^(health|portal-health|sick.*)$/],
  ['biometric', /^(biometric-import|qr-screen|selfie.*|checkins)$/],
  ['personal', /^(student-roster|roster|profile360|people-.*|staff-profiles|staff directory|family-access|qrcards|cards|bulk-cards|pickup.*|portal-profile|portal-idcard|portal-pickup)$/],
  ['security', /^(backup|role-perms|principal-access|audit-log|people|plan|billing|account|setup-checklist|payment-keys)$/],
];
const sensitivityOf = (key) => (SENSITIVE.find(([, re]) => re.test(key)) || ['normal'])[0];

// ---- ACC121 ------------------------------------------------------------------------------------------------------------------------
function catalogue() {
  if (!reg.OK) return { ok: false, errors: reg.ERRORS, entries: [] };
  const D = reg.DATA; const byKey = new Map(D.features.map((f) => [f.surface + ':' + f.key, f]));
  const entries = D.features.map((f) => {
    const parent = f.partOf ? byKey.get(f.surface + ':' + f.partOf) : null; // "part of" is the only approved prerequisite today
    const model = f.institutions.includes('school') ? (f.plan ? 'plan' : 'always-open') : 'coaching-entitlement';
    return {
      id: f.id, label: f.label, key: f.key, surface: f.surface, group: f.group || '', institutions: f.institutions.slice(), minPlan: f.plan || null, model,
      roles: { ...f.roles }, actions: Object.keys(f.actions), ownerOnlyActions: Object.keys(f.actions).filter((a) => f.actions[a].ownerOnly),
      protected: f.ownerOnly === true, mandatory: f.mandatory === true, requires: parent ? [parent.id] : [], aliases: f.aliases || [], sensitivity: sensitivityOf(f.key),
      actionsVerified: f.actionsVerified === true,
    };
  });
  const school = entries.filter((e) => e.institutions.includes('school'));
  return {
    ok: true, schema: reg.SCHEMA, registryVersion: D.version, entries,
    systemRoutes: Array.isArray(D.systemRoutes) ? D.systemRoutes.slice() : Object.keys(D.systemRoutes || {}), // sign-in, invitations and setup: never a commercial switch
    totals: { // derived from the entries; plan-controlled modules, always-open entries and actions are never added together
      features: entries.length, planControlled: school.filter((e) => e.model === 'plan').length, alwaysOpen: school.filter((e) => e.model === 'always-open').length,
      coaching: entries.filter((e) => e.model === 'coaching-entitlement').length, protected: entries.filter((e) => e.protected).length,
      distinctActions: new Set(entries.flatMap((e) => e.actions)).size, roleActionPairs: entries.reduce((n, e) => n + Object.keys(e.roles).length * e.actions.length, 0),
    },
    counts: reg.summary().counts,
    unmapped: entries.filter((e) => !Object.keys(e.roles).length || !e.actions.length).map((e) => e.id), // must stay empty
  };
}
// Unknown names are refused (fail closed); an alias finds its feature but never carries rights of its own.
function lookup(name) { const f = reg.resolve(name); return f ? catalogue().entries.find((e) => e.id === f.id) || null : null; }

// ---- ACC122 ------------------------------------------------------------------------------------------------------------------------
// The published policy: what each plan opens and which roles may ever be given each feature. Institution owners still decide per role and
// per person (Role permissions); this is only the ceiling. revision 0 = the registry as audited, before anything is ever published.
function contract({ revision = 0, effectiveAt = null, from = null } = {}) {
  const c = catalogue(); const features = {};
  for (const e of (from ? draftEntries(from) : c.entries)) features[e.id] = { minPlan: e.minPlan, model: e.model, surface: e.surface, roles: e.roles, actions: e.actions, protected: e.protected, mandatory: e.mandatory, institutions: e.institutions };
  return { contract: CONTRACT, schema: CONTRACT_SCHEMA, registryVersion: c.registryVersion, revision, effectiveAt, plans: RANK.slice(), features };
}
// on / view / off = the default each school starts with (the owner can still change it); none = not offered on any school (SA-04, a
// restriction only: it can never add a role the code does not support). Anything else is read as none, so it never opens anything.
const ELIG = ['on', 'view', 'off', 'none'];
// What a website or app reads. Anything it does not understand closes: a newer schema, a feature with a missing field, an unknown plan.
function parseContract(raw) {
  const out = { ok: false, errors: [], revision: null, features: {} };
  if (!raw || typeof raw !== 'object') { out.errors.push('not a contract'); return out; }
  if (raw.contract !== CONTRACT) { out.errors.push('unknown contract'); return out; }
  if (raw.schema !== CONTRACT_SCHEMA) { out.errors.push('schema ' + raw.schema + ' is not supported here; update the app'); return out; }
  if (!Number.isInteger(raw.revision) || raw.revision < 0) { out.errors.push('bad revision'); return out; }
  out.ok = true; out.revision = raw.revision; out.registryVersion = String(raw.registryVersion || '');
  for (const [id, f] of Object.entries(raw.features || {})) {
    if (!f || typeof f !== 'object' || !('minPlan' in f) || !f.roles || typeof f.roles !== 'object') { out.errors.push(id + ': incomplete (closed)'); continue; }
    if (f.minPlan !== null && !RANK.includes(f.minPlan)) { out.errors.push(id + ': unknown plan (closed)'); continue; }
    const roles = {}; for (const [r, v] of Object.entries(f.roles)) roles[r] = ELIG.includes(v) ? v : 'none';
    out.features[id] = { minPlan: f.minPlan, surface: String(f.surface || ''), roles, protected: f.protected === true, actions: Array.isArray(f.actions) ? f.actions.filter((a) => typeof a === 'string') : [] };
  }
  return out;
}
// The client-side answer from a parsed contract: may this role be offered this feature on this plan? Unknown = no. The server still checks.
function offered(parsed, { feature, role, plan }) {
  if (!parsed || !parsed.ok) return false; const f = parsed.features[feature]; if (!f) return false;
  if (!(role in f.roles) || f.roles[role] === 'none') return false; // the code does not support this role here, or it is not offered
  if (f.protected && role !== 'owner') return false; // owner only, never delegable
  if (f.surface === 'school-portal' && plan === 'light') return false; // no family portal on Light
  if (!f.minPlan || plan === '') return true; // not plan-controlled, or no plan lock (free trial, older plans), as plan-gate.js decides
  return RANK.includes(plan) && RANK.indexOf(plan) >= RANK.indexOf(f.minPlan); // an unknown plan opens nothing
}

// ---- ACC123 ------------------------------------------------------------------------------------------------------------------------
// A draft is { features: { <id>: { minPlan, roles } } } holding only what it changes. Every problem is listed with the feature and reason.
function baselineDraft() { return { features: {} }; }
function draftEntries(draft) {
  const base = catalogue().entries; const ch = (draft && draft.features) || {};
  return base.map((e) => (ch[e.id] ? { ...e, ...('minPlan' in ch[e.id] ? { minPlan: ch[e.id].minPlan } : {}), roles: ch[e.id].roles ? { ...ch[e.id].roles } : e.roles } : e));
}
function validateDraft(draft) {
  const errors = []; const bad = (feature, reason, detail) => errors.push({ feature, reason, detail });
  if (!draft || typeof draft !== 'object' || Array.isArray(draft) || (draft.features && (typeof draft.features !== 'object' || Array.isArray(draft.features)))) return { ok: false, errors: [{ feature: '', reason: 'not-a-draft', detail: 'A draft is a list of feature changes.' }] };
  const c = catalogue(); if (!c.ok) return { ok: false, errors: [{ feature: '', reason: 'registry-invalid', detail: c.errors.join('; ') }] };
  const byId = new Map(c.entries.map((e) => [e.id, e])); const ch = draft.features || {};
  for (const [id, f] of Object.entries(ch)) {
    const e = byId.get(id);
    if (!e) { bad(id, reg.resolve(id) ? 'alias-not-id' : 'unknown-feature', reg.resolve(id) ? 'Use the feature ID ' + reg.resolve(id).id + ', not another name.' : 'There is no such feature in the code.'); continue; }
    if (!f || typeof f !== 'object') { bad(id, 'bad-change', 'A change must say the minimum plan or the roles.'); continue; }
    const extra = Object.keys(f).filter((k) => !['minPlan', 'roles'].includes(k)); if (extra.length) bad(id, 'unsupported-field', 'Only the minimum plan and the roles can change here (' + extra.join(', ') + ').');
    if ('minPlan' in f) {
      if (f.minPlan !== null && !RANK.includes(f.minPlan)) bad(id, 'unknown-plan', 'Plans are ' + RANK.join(', ') + '.');
      else if (e.model === 'coaching-entitlement' && f.minPlan !== null) bad(id, 'coaching-has-own-model', 'Coaching centres use their own entitlements, not school plans.');
      else if ((e.mandatory || e.model === 'always-open') && f.minPlan !== null) bad(id, 'always-open', 'This screen is needed to use the app at all, so no plan can lock it.');
      else if (e.model === 'plan' && f.minPlan === null) bad(id, 'needs-a-plan', 'A plan-controlled screen must keep a minimum plan.');
      else if (e.surface === 'school-portal' && f.minPlan === 'light') bad(id, 'light-family', 'AZIZ Light has no student or parent portal, so no portal screen can open on Light.');
    }
    if (f.roles !== undefined) {
      if (!f.roles || typeof f.roles !== 'object' || Array.isArray(f.roles)) { bad(id, 'bad-roles', 'Roles must be a list of role: on / view / off.'); continue; }
      for (const [r, v] of Object.entries(f.roles)) {
        if (!(r in e.roles)) bad(id, 'unsupported-role', 'The code does not support ' + r + ' on this screen.');
        else if (!ELIG.includes(v)) bad(id, 'bad-eligibility', r + ' must be on, view, off or none.');
        else if (e.protected && r !== 'owner' && v !== 'off') bad(id, 'owner-only', 'This screen is the owner\'s alone and can never be given to ' + r + '.');
        else if (r === 'owner' && v !== 'on') bad(id, 'owner-keeps', 'The owner always keeps every screen of the plan.');
        else if (e.mandatory && (v === 'off' || v === 'none')) bad(id, 'always-open', 'Needed to use the app; it cannot be switched off for ' + r + '.');
      }
      for (const r of Object.keys(e.roles)) if (!(r in f.roles)) bad(id, 'roles-incomplete', 'Give every role of this screen (' + r + ' is missing).');
    }
  }
  // Prerequisites: a screen cannot open on a lower plan than the screen it is part of; no loops.
  const after = new Map(draftEntries(draft).map((e) => [e.id, e]));
  for (const e of after.values()) for (const p of e.requires) {
    const pe = after.get(p); if (!pe) { bad(e.id, 'missing-prerequisite', p + ' does not exist.'); continue; }
    if (e.minPlan && pe.minPlan && RANK.indexOf(pe.minPlan) > RANK.indexOf(e.minPlan)) bad(e.id, 'prerequisite-higher', 'It needs ' + pe.label + ', which opens only on ' + pe.minPlan + '.');
  }
  const seen = new Set(); const stack = new Set(); const loop = (id) => { if (stack.has(id)) return true; if (seen.has(id)) return false; seen.add(id); stack.add(id); const r = (after.get(id) || { requires: [] }).requires.some(loop); stack.delete(id); return r; };
  for (const id of after.keys()) if (loop(id)) { bad(id, 'prerequisite-loop', 'Prerequisites go round in a circle.'); break; }
  return { ok: errors.length === 0, errors };
}
// What a draft would change, by plan and role (read only): the counts and the features moved.
function impact(draft) {
  const base = new Map(catalogue().entries.map((e) => [e.id, e])); const next = draftEntries(draft); const moved = [];
  for (const e of next) { const b = base.get(e.id); if (b.minPlan !== e.minPlan || JSON.stringify(b.roles) !== JSON.stringify(e.roles)) moved.push({ id: e.id, label: e.label, before: { minPlan: b.minPlan, roles: b.roles }, after: { minPlan: e.minPlan, roles: e.roles } }); }
  const cnt = (list, surface, role) => Object.fromEntries(RANK.map((p) => [p, list.filter((e) => e.surface === surface && e.minPlan && RANK.indexOf(e.minPlan) <= RANK.indexOf(p) && (!role || e.roles[role] != null) && !(surface === 'school-portal' && p === 'light')).length]));
  const counts = (list) => ({ owner: cnt(list, 'school-owner'), teacher: cnt(list, 'school-teacher'), student: cnt(list, 'school-portal', 'student'), parent: cnt(list, 'school-portal', 'parent'), principal: cnt(list, 'school-owner', 'principal') });
  return { moved, before: counts([...base.values()]), after: counts(next) };
}

module.exports = { RANK, CONTRACT, CONTRACT_SCHEMA, SENSITIVE, sensitivityOf, catalogue, lookup, contract, parseContract, offered, baselineDraft, draftEntries, validateDraft, impact };
