// Phase 06 wiring: past_due and grace states in nightly billing, and the agreed snapshot saved on plan change.
// Safe to run twice. Run from the project folder:  node scripts\apply-phase06-wire.mjs
import fs from 'node:fs';
const file = 'functions/index.js';
let s = fs.readFileSync(file, 'utf8');
if (s.includes('phase06-wired')) { console.log('Already applied.'); process.exit(0); }
const nl = s.includes('\r\n') ? '\r\n' : '\n';
function swap(re, fn, label) { if (!re.test(s)) { console.error('STOP: could not find ' + label + '. Nothing was changed.'); process.exit(1); } s = s.replace(re, fn); }

// 1. helper + require, placed before billSchool
swap(/^async function billSchool\(schoolId, day\) \{/m, () => [
  '// phase06-wired: four-plan lifecycle helpers',
  "const sub06 = require('./subscription');",
  'const snapshot06 = (planId, planVersion, price, limits) => { try { return sub06.makeSnapshot({ plan: planId, planVersion, price, limits, now: Date.now() }); } catch (e) { return null; } };',
  'async function billSchool(schoolId, day) {'].join(nl), 'billSchool');

// 2. nightly job also looks at schools that are past_due or in grace
swap(/plan\.status !== 'active' \|\| !plan\.renewsOn\) return out;/, () => "!['active', 'past_due', 'grace'].includes(plan.status) || !plan.renewsOn) return out;", 'billSchool status check');

// 3. replace the one-step suspension with past_due -> grace -> read-only (suspended), and recover when paid
swap(/  const grace = Math\.max\(0, Math\.round\(plan\.graceDays[^\r\n]*\r?\n  if \(worst && day > addDaysText\(worst, grace\)\) \{\r?\n[^\r\n]*status: 'suspended'[^\r\n]*\r?\n    out\.suspended \+= 1;\r?\n  \}/, () => [
  '  const grace = Math.max(0, Math.round(plan.graceDays === undefined ? 7 : Number(plan.graceDays) || 0));',
  '  if (!worst) {',
  "    if (plan.status !== 'active') await billingRef.update({ status: 'active', note: 'Back to active: no unpaid invoice.' });",
  '  } else {',
  '    const unpaidSinceMs = Date.parse(worst);',
  '    const want = sub06.nextStep({ state: plan.status, unpaidSinceMs, trialEndsMs: 0 }, { nowMs: Date.parse(day) + 86400000, graceDays: grace });',
  "    if (plan.status === 'active') await billingRef.update({ status: 'past_due', pastDueSince: worst, note: ('Payment late: invoice due ' + worst).slice(0, 200) });",
  "    else if (plan.status === 'past_due' && want === 'grace') await billingRef.update({ status: 'grace', note: ('Grace period: invoice unpaid since ' + worst).slice(0, 200) });",
  "    else if (plan.status === 'grace' && want === 'read_only') { await billingRef.update({ status: 'suspended', note: ('Suspended automatically: invoice unpaid since ' + worst).slice(0, 200) }); out.suspended += 1; }",
  '  }'].join(nl), 'suspension block');

// 4. save the agreed snapshot whenever a plan is changed by the Super Admin
swap(/(    if \(bill\.exists\) tx\.update\(bill\.ref, p\.fields\); else tx\.set\(bill\.ref, \{ \.\.\.p\.fields, status: 'active' \}\);)/, (m) => m + nl + "    { const snap = snapshot06(plan.id, String(plan.data().version || plan.data().updatedAt || 'v1'), p.fields.monthlyPrice, { students: p.fields.studentLimit, staff: p.fields.staffLimit, storageMb: p.fields.storageMb }); if (snap) tx.set(db.doc('schools/' + schoolId + '/billing/snapshot'), snap); }", 'plan change');

fs.writeFileSync(file, s);
console.log('Phase 06 wiring applied to functions/index.js');
