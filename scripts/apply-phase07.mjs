// Phase 07: (1) a payment in a currency other than INR is ignored, (2) the revenue report also shows movement (conversions, upgrades, downgrades, churn).
// node scripts\apply-phase07.mjs   (safe to run twice; stops with a message if a file looks different)
import fs from 'node:fs';
function patch(file, edits, marker) {
  let s = fs.readFileSync(file, 'utf8'); if (s.includes(marker)) { console.log(file + ': already done'); return; }
  const crlf = s.includes('\r\n'); if (crlf) s = s.replace(/\r\n/g, '\n');
  for (const [from, to, label] of edits) { if (!s.includes(from)) { console.error('STOP: could not find ' + label + ' in ' + file + '. Nothing was changed there.'); process.exit(1); } s = s.replace(from, to); }
  fs.writeFileSync(file, crlf ? s.replace(/\n/g, '\r\n') : s); console.log(file + ': updated');
}
patch('functions/autopay.js', [[
  "|| pay.status === 'failed') return { type: 'ignore' };",
  "|| pay.status === 'failed' || (pay.currency && String(pay.currency).toUpperCase() !== 'INR')) return { type: 'ignore' }; // phase07-currency", 'the charge check']], 'phase07-currency');
patch('functions/pricingrev.js', [
  ["const PLAN_IDS = ", "const { movement } = require('./revenue-movement'); // phase07-movement\nconst PLAN_IDS = ", 'PLAN_IDS line'],
  ["    const notes = await db.collection('platformBillingNotes').limit(5000).get();\n    return { schools, notes: notes.docs.map((d) => d.data()), truncated: list.docs.length > 500 };",
   "    const notes = await db.collection('platformBillingNotes').limit(5000).get();\n    const audit = await db.collection('platformAudit').where('action', '==', 'change-plan').limit(5000).get();\n    return { schools, notes: notes.docs.map((d) => d.data()), audits: audit.docs.map((d) => { const v = d.data(); return { action: v.action, schoolId: v.schoolId, detail: v.detail, atMs: v.at && v.at.toMillis ? v.at.toMillis() : 0 }; }), truncated: list.docs.length > 500 };", 'the notes load'],
  ["return { ...report({ ...loaded, ...p }), truncated: loaded.truncated }; };",
   "return { ...report({ ...loaded, ...p }), movement: movement({ schools: loaded.schools, audits: loaded.audits || [], from: p.from, to: p.to }), truncated: loaded.truncated }; };", 'the build line']], 'phase07-movement');
