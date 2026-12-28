// Access Control PDF 05, SA-02 (ACC122): the website's reader of the published Access Control policy. The same code as the server's
// functions/acc-catalogue.js parseContract() and offered() (a test compares them on every feature, role and plan). Anything this page does
// not understand closes: a newer schema, a missing field, an unknown plan. The server still checks every request; this only decides what to show.
const RANK = ['light', 'starter', 'elite', 'growth'];
const CONTRACT = 'aziz-acc-policy'; const CONTRACT_SCHEMA = 1;
// on / view / off = the default each school starts with (the owner can still change it); none = not offered on any school (SA-04, a
// restriction only: it can never add a role the code does not support). Anything else is read as none, so it never opens anything.
const ELIG = ['on', 'view', 'off', 'none'];
// What a website or app reads. Anything it does not understand closes: a newer schema, a feature with a missing field, an unknown plan.
export function parseContract(raw) {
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
export function offered(parsed, { feature, role, plan }) {
  if (!parsed || !parsed.ok) return false; const f = parsed.features[feature]; if (!f) return false;
  if (!(role in f.roles) || f.roles[role] === 'none') return false; // the code does not support this role here, or it is not offered
  if (f.protected && role !== 'owner') return false; // owner only, never delegable
  if (f.surface === 'school-portal' && plan === 'light') return false; // no family portal on Light
  if (!f.minPlan || plan === '') return true; // not plan-controlled, or no plan lock (free trial, older plans), as plan-gate.js decides
  return RANK.includes(plan) && RANK.indexOf(plan) >= RANK.indexOf(f.minPlan); // an unknown plan opens nothing
}

