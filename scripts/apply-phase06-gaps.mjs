// Phase 06 gap fixes: (1) an upgrade waits for a paid invoice, (2) the agreed snapshot is saved when a school is registered.
// Run after apply-phase06-wire.mjs. Safe to run twice:  node scripts\apply-phase06-gaps.mjs
import fs from 'node:fs';
const file = 'functions/index.js';
let s = fs.readFileSync(file, 'utf8');
if (!s.includes('phase06-wired')) { console.error('STOP: run node scripts\\apply-phase06-wire.mjs first.'); process.exit(1); }
if (s.includes('phase06-gaps')) { console.log('Already applied.'); process.exit(0); }
const nl = s.includes('\r\n') ? '\r\n' : '\n';
function swap(re, fn, label) { if (!re.test(s)) { console.error('STOP: could not find ' + label + '. Nothing was changed.'); process.exit(1); } s = s.replace(re, fn); }

// helper that applies a waiting upgrade once its invoice is paid
swap(/^(const snapshot06 = [^\r\n]*)$/m, (m) => m + nl + [
  '// phase06-gaps: an upgrade is applied only after its invoice is paid.',
  'async function applyPendingUpgrade06(schoolId) {',
  "  const pendRef = db.doc('schools/' + schoolId + '/billing/pendingUpgrade'); const pend = await pendRef.get();",
  "  if (!pend.exists || pend.data().status !== 'waiting') return false;",
  '  const { plan, fields } = pend.data();',
  "  await db.doc('schools/' + schoolId + '/billing/main').update(fields);",
  "  const snap = snapshot06(plan, 'v1', fields.monthlyPrice, { students: fields.studentLimit, staff: fields.staffLimit, storageMb: fields.storageMb });",
  "  if (snap) await db.doc('schools/' + schoolId + '/billing/snapshot').set(snap);",
  "  await pendRef.update({ status: 'applied', appliedAt: Timestamp.now() });",
  '  try { await addonApi.reapply(schoolId, fields); } catch (error) { logger.warn(\'Add-on limits not re-applied\', error); }',
  '  try { await entitlementsPublish([schoolId]); } catch (error) { logger.warn(\'Entitlements not refreshed\', error); }',
  '  return true;',
  '}'].join(nl), 'snapshot06 helper');

// nightly: look for a paid upgrade invoice
swap(/(  const plan = billing\.data\(\);\r?\n)(  if \(plan\.autoBilling)/, (m, a, b) => a + [
  '  try {',
  "    const pu = await db.doc('schools/' + schoolId + '/billing/pendingUpgrade').get();",
  "    if (pu.exists && pu.data().status === 'waiting' && pu.data().invoiceId) { const iv = await db.doc('schools/' + schoolId + '/invoices/' + pu.data().invoiceId).get(); if (iv.exists && iv.data().status === 'paid') await applyPendingUpgrade06(schoolId); }",
  "  } catch (error) { logger.error('Waiting upgrade check failed for ' + schoolId, error); }"].join(nl) + nl + b, 'billSchool plan line');

// plan change: hold the new plan back until paid
swap(/    if \(bill\.exists\) tx\.update\(bill\.ref, p\.fields\); else tx\.set\(bill\.ref, \{ \.\.\.p\.fields, status: 'active' \}\);/, () => [
  '    const defer06 = !!upgrade && p.newMonthly > p.oldMonthly;',
  "    if (defer06) tx.set(db.doc('schools/' + schoolId + '/billing/pendingUpgrade'), { plan: plan.id, fields: p.fields, requestedAt: Timestamp.now(), requestedBy: uid, status: 'waiting', invoiceId: '' });",
  "    else if (bill.exists) tx.update(bill.ref, p.fields); else tx.set(bill.ref, { ...p.fields, status: 'active' });"].join(nl), 'plan change update line');
swap(/    \{ const snap = snapshot06\(plan\.id,/, () => '    if (!defer06) { const snap = snapshot06(plan.id,', 'snapshot line');
swap(/    return \{ ok: true, plan: plan\.id, fields: p\.fields,/, () => '    return { ok: true, deferred: defer06, plan: plan.id, fields: p.fields,', 'return line');
swap(/(  if \(upgrade\) \{ try \{ result\.upgradeInvoice = [^\r\n]*\r?\n)/, (m) => m + [
  '  if (result.deferred) {',
  "    const pendRef = db.doc('schools/' + schoolId + '/billing/pendingUpgrade');",
  '    if (result.upgradeError) { await pendRef.delete(); throw new HttpsError(\'internal\', \'The upgrade bill could not be made, so the plan was not changed. Try again.\'); }',
  "    if (result.upgradeInvoice && result.upgradeInvoice.id) { await pendRef.update({ invoiceId: result.upgradeInvoice.id }); return { ...result, waitingForPayment: true, entitlementsUpdated: false }; }",
  '    await applyPendingUpgrade06(schoolId); return { ...result, entitlementsUpdated: true };',
  '  }'].join(nl) + nl, 'upgrade billing line');

// registration: save the snapshot for a paying school
swap(/(    tx\.set\(db\.doc\('schools\/' \+ schoolId \+ '\/billing\/main'\), billing\);)/, (m) => m + nl + "    if (!quote.trial) { const snap06 = snapshot06(planId, String(quote.planVersion || 'v1'), billing.monthlyPrice, { students: billing.studentLimit, staff: billing.staffLimit, storageMb: billing.storageMb }); if (snap06) tx.set(db.doc('schools/' + schoolId + '/billing/snapshot'), snap06); }", 'registration billing line');

fs.writeFileSync(file, s); console.log('Phase 06 gap fixes applied.');
