// Phase 05: Fee Centre and the fee rules. Safe to run twice. Writes nothing unless every spot is found.
import fs from 'node:fs'; import path from 'node:path';
const stop = (m) => { console.error('STOP: ' + m + ' Nothing was written.'); process.exit(1); };
const read = (f) => { if (!fs.existsSync(f)) stop('could not find ' + f + '.'); const raw = fs.readFileSync(f, 'utf8'); return { f, crlf: raw.includes('\r\n'), s: raw.replace(/\r\n/g, '\n') }; };
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name.startsWith('.git') ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
const jobs = [];
function patch(file, steps) {
  const r = read(file); let s = r.s; let changed = false;
  for (const [mark, a, b, what] of steps) {
    if (s.includes(mark)) continue;
    const n = s.split(a).length - 1; if (n !== 1) stop('could not find ' + what + ' in ' + file + ' (found ' + n + ').');
    s = s.replace(a, () => b); changed = true;
  }
  if (changed) jobs.push({ ...r, out: s });
}
const EDITS = [
 [
  "feeCentre05.normalizePolicy((ctx.inst",
  "async function ensureCharges(ctx, cycle) {\n  const students = await ctx.col('students').where('status', '==', 'active').limit(600).get();\n  await Promise.all(students.docs.filter((d) => (d.data().feeStartCycle || d.data().joiningCycle) <= cycle && planFor(d.data().feePlan, cycle, d.data()).monthlyFeePaise > 0).map(async (d) => {\n    const s = d.data(); const pl = planFor(s.feePlan, cycle, s);\n    const amt = monthlyChargeAmounts(pl.monthlyFeePaise, s.monthlyDiscountPaise);",
  "async function ensureCharges(ctx, cycle) {\n  const policy05 = feeCentre05.normalizePolicy((ctx.inst || {}).feePolicy);\n  const students = policy05.pauseFee === 'keep' ? await ctx.col('students').where('status', 'in', ['active', 'inactive']).limit(600).get() : await ctx.col('students').where('status', '==', 'active').limit(600).get();\n  await Promise.all(students.docs.filter((d) => (d.data().status === 'active' || ['paused', 'leave'].includes(d.data().lifecycleKind)) && (d.data().feeStartCycle || d.data().joiningCycle) <= cycle && planFor(d.data().feePlan, cycle, d.data()).monthlyFeePaise > 0).map(async (d) => {\n    const s = d.data(); const pl = planFor(s.feePlan, cycle, s);\n    const f05 = feeCentre05.monthFactor(policy05, s, cycle); if (f05.skip) return;\n    const amt = monthlyChargeAmounts(feeCentre05.scaled(pl.monthlyFeePaise, f05), feeCentre05.scaled(s.monthlyDiscountPaise || 0, f05));"
 ],
 [
  "!feeCentre05.monthFactor(feeCentre05.normalizePolicy",
  "if (c.status === 'active' && c.monthlyFeePaise > 0 && (c.feeStartCycle || cycleOf(c.joiningDate)) <= cycle) { const amt = monthlyChargeAmounts(c.monthlyFeePaise, c.monthlyDiscountPaise);",
  "if (c.status === 'active' && c.monthlyFeePaise > 0 && (c.feeStartCycle || cycleOf(c.joiningDate)) <= cycle && !feeCentre05.monthFactor(feeCentre05.normalizePolicy((inst.data() || {}).feePolicy), { joiningDate: c.joiningDate, feeStartCycle: c.feeStartCycle }, cycle).skip) { const f05 = feeCentre05.monthFactor(feeCentre05.normalizePolicy((inst.data() || {}).feePolicy), { joiningDate: c.joiningDate, feeStartCycle: c.feeStartCycle }, cycle); const amt = monthlyChargeAmounts(feeCentre05.scaled(c.monthlyFeePaise, f05), feeCentre05.scaled(c.monthlyDiscountPaise || 0, f05));"
 ],
 [
  "how05",
  "let alloc = allocatePayment(charges, p.amountPaise, target, true);",
  "const how05 = p.allocation || feeCentre05.normalizePolicy((inst.data() || {}).feePolicy).allocation; let alloc = !target && how05 === 'current' ? feeCentre05.allocateCurrentFirst(charges, p.amountPaise, cycleOf(p.paidOn)) : allocatePayment(charges, p.amountPaise, target, true);"
 ],
 [
  "includes(data.allocation)",
  "p: { ...p, paymentId }, target, batchName, now, rs, studio",
  "p: { ...p, allocation: ['oldest', 'current'].includes(data.allocation) ? data.allocation : '', paymentId }, target, batchName, now, rs, studio"
 ],
 [
  "inst: d.data(), col:",
  "try { await ensureCharges({ col: (n) => db.collection('institutions/' + d.id + '/' + n),",
  "try { await ensureCharges({ inst: d.data(), col: (n) => db.collection('institutions/' + d.id + '/' + n),"
 ],
 [
  "kind: 'adjust', fromPaise",
  "action: 'charge-adjusted', chargeId, from: c.data().amountPaise, to: amountPaise, reason, at: Timestamp.now() });",
  "action: 'charge-adjusted', chargeId, from: c.data().amountPaise, to: amountPaise, reason, at: Timestamp.now() });\n    tx.create(ctx.doc('feeAdjustments/' + newEventId('FA')), { studentId: chargeId.split('_')[0], chargeId, kind: 'adjust', fromPaise: c.data().amountPaise, toPaise: amountPaise, reason, by: ctx.uid, at: Timestamp.now() });"
 ],
 [
  "kind: type, fromPaise",
  "amountPaise: r.taken, reason, at: Timestamp.now() });\n  });\n  return { ok: true };\n});\n// Exam fee or any other fee",
  "amountPaise: r.taken, reason, at: Timestamp.now() });\n    tx.create(ctx.doc('feeAdjustments/' + newEventId('FA')), { studentId: c.data().studentId, chargeId, kind: type, fromPaise: c.data().amountPaise, toPaise: r.amountPaise, reason, by: ctx.uid, at: Timestamp.now() });\n  });\n  return { ok: true };\n});\n// Exam fee or any other fee"
 ]
];

const BLOCK = `
// ---- Phase 05: Fee Centre (policies, opening balances, previous dues, installments, relief, statement) ----
const feeCentre05 = require('./fee-centre');
const feeEngine05 = feeCentre05.makeFeeCentre({ db, HttpsError, Timestamp, text, validDate, todayIST, newId: newRecordId, studentIdRe: STUDENT_ID, applyRelief, useAdvance, lockCheck: (c, cycle) => academicSessions03.assertOpenCycle(c, cycle) });
const feeCall05 = (name, fn, timeoutSeconds) => { exports[name] = onCall({ memory: '512MiB', timeoutSeconds: timeoutSeconds || 60 }, async (request) => { const data = request.data || {}; const ctx = await requireInstitution(request, data); return fn(ctx, data); }); };
feeCall05('tuitionFeePolicyGet', (c, d) => feeEngine05.policyGet(c, d));
feeCall05('tuitionFeePolicySave', (c, d) => feeEngine05.policySave(c, d));
feeCall05('tuitionOpeningBalanceAdd', (c, d) => feeEngine05.openingAdd(c, d));
feeCall05('tuitionPreviousDues', (c, d) => feeEngine05.previousDues(c, d), 120);
feeCall05('tuitionDiscountSet', (c, d) => feeEngine05.discountSet(c, d));
feeCall05('tuitionFeeRelief', (c, d) => feeEngine05.relief(c, d));
feeCall05('tuitionInstallmentSave', (c, d) => feeEngine05.installmentSave(c, d));
feeCall05('tuitionInstallmentList', (c, d) => feeEngine05.installmentList(c, d));
feeCall05('tuitionStatement', (c, d) => feeEngine05.statement(c, d), 90);
`;
{ const r = read('functions/index.js'); let s = r.s; let changed = false;
  for (const [mark, a, b] of EDITS) { if (s.includes(mark)) continue; const n = s.split(a).length - 1; if (n !== 1) stop('could not find the spot for "' + mark + '" in functions/index.js (found ' + n + ').'); s = s.replace(a, () => b); changed = true; }
  if (!s.includes('const feeCentre05 =')) { s = s.replace(/\n*$/, '\n') + BLOCK; changed = true; }
  if (changed) jobs.push({ ...r, out: s }); }
patch('public/institution.mjs', [
  ["'Sessions', 'Promotion', 'Fee Centre'],\n  coaching:", "'Sessions', 'Promotion'],\n  coaching:", "'Sessions', 'Promotion', 'Fee Centre'],\n  coaching:", 'the tuition menu'],
  ["'Sessions', 'Promotion', 'Fee Centre'],\n  teacher:", "'Sessions', 'Promotion'],\n  teacher:", "'Sessions', 'Promotion', 'Fee Centre'],\n  teacher:", 'the coaching menu'],
  ["args.section === 'Fee Centre' && !isTeacher", "  } else if (intel) {", "  } else if (args.section === 'Fee Centre' && !isTeacher) {\n    handled = true; import('./fee-centre-ui.mjs?v=fc-1').then((m) => m.mountFeeCentre(args)).catch((e) => body.append(h('p', { class: 'empty' }, 'Fee Centre could not open: ' + (e && e.message ? e.message : 'try again.'))));\n  } else if (intel) {", 'the page dispatch'],
  ["args.section !== 'Promotion' && args.section !== 'Fee Centre') coachingExtras", "args.section !== 'Promotion') coachingExtras(args);", "args.section !== 'Promotion' && args.section !== 'Fee Centre') coachingExtras(args);", 'the coaching extras guard'],
]);
{ let n = 0; for (const f of walk('public')) { if (!/\.(html|mjs)$/.test(f)) continue; const h = read(f); if (h.s.includes('institution.mjs?v=tc-55')) { jobs.push({ ...h, out: h.s.replace(/institution\.mjs\?v=tc-55/g, 'institution.mjs?v=tc-56') }); n++; } }
  if (!n && !walk('public').some((f) => /\.(html|mjs)$/.test(f) && fs.readFileSync(f, 'utf8').includes('institution.mjs?v=tc-56'))) stop('could not find any page that loads institution.mjs?v=tc-55.'); }
for (const f of ['.htaccess', 'public/.htaccess']) { if (!fs.existsSync(f)) continue; const h = read(f); if (h.s.includes('promotion-ui\\.mjs') && !h.s.includes('fee-centre-ui\\.mjs')) jobs.push({ ...h, out: h.s.replace('promotion-ui\\.mjs', 'promotion-ui\\.mjs|fee-centre-ui\\.mjs') }); }
for (const j of jobs) fs.writeFileSync(j.f, j.crlf ? j.out.replace(/\n/g, '\r\n') : j.out);
console.log('files updated: ' + jobs.length); console.log('Done.');
