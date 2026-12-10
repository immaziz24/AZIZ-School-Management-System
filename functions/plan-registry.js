'use strict';
// Four-plan registry (Rev 2, DRAFT). Pure helpers only: nothing here is wired into enforcement,
// billing or rules. Existing functions/plan-features.json stays the live source until the owner approves.
const reg = require('./plan-registry-v2.json');
const ORDER = ['light', 'starter', 'elite', 'growth'];

function featuresForPlan(plan) {
  const n = ORDER.indexOf(plan);
  if (n < 0) throw new Error('unknown plan ' + plan);
  return reg.features.filter((f) => ORDER.indexOf(f.tier) <= n).map((f) => f.id);
}
function coverage() { return ORDER.map((p) => featuresForPlan(p).length); }
function validate() {
  const errs = [];
  const ids = new Set();
  for (const f of reg.features) {
    if (ids.has(f.id)) errs.push('duplicate id ' + f.id);
    ids.add(f.id);
    if (!ORDER.includes(f.tier)) errs.push('bad tier ' + f.id);
    if (!f.name || !f.category) errs.push('missing name/category ' + f.id);
  }
  for (let i = 1; i <= 158; i++) if (!ids.has(i)) errs.push('missing id ' + i);
  const c = coverage();
  if (c.join() !== '45,70,136,158') errs.push('coverage ' + c.join('/'));
  return errs;
}
// Light: parent and student get only public (P) or background (B) features.
function lightFamilyAllowed(id) {
  const f = reg.features.find((x) => x.id === id);
  if (!f || f.tier !== 'light') return false;
  return ['P', 'B'].includes(f.roles.parent) || ['P', 'B'].includes(f.roles.student);
}
module.exports = { registry: reg, ORDER, featuresForPlan, coverage, validate, lightFamilyAllowed };
