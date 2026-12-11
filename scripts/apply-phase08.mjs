// Phase 08 wiring: one entitlement check on the three main entry points. node scripts\apply-phase08.mjs  (safe to run twice)
// Starts in SHADOW mode: it only counts what it would block, and blocks nothing. The owner switches to enforce in the panel.
import fs from 'node:fs';
const rd = (f) => { const s = fs.readFileSync(f, 'utf8'); return { crlf: s.includes('\r\n'), s: s.replace(/\r\n/g, '\n') }; };
const wr = (f, o, s) => fs.writeFileSync(f, o.crlf ? s.replace(/\n/g, '\r\n') : s);
const stop = (m) => { console.error('STOP: ' + m + ' Nothing more was changed.'); process.exit(1); };
const CORE = `// phase08-entitlement: one access decision for every protected path. Mode lives in platformConfig/entitlementMode (off | shadow | enforce); default shadow.
let entMode08 = { at: 0, mode: 'shadow' };
const entGuard08 = require('./entitlement').makeGuard({ db, logger, ttlMs: 30000,
  mode: async () => { if (Date.now() - entMode08.at > 60000) { try { const s = await db.doc('platformConfig/entitlementMode').get(); entMode08 = { at: Date.now(), mode: s.exists && ['off', 'shadow', 'enforce'].includes(s.data().mode) ? s.data().mode : 'shadow' }; } catch (e) { entMode08.at = Date.now(); } } return entMode08.mode; },
  count: async (e) => { const day = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10); await db.doc('platformEntitlementStats/' + day).set({ total: FieldValue.increment(1), ['code_' + String(e.code).replace(/[^a-z0-9_-]/gi, '')]: FieldValue.increment(1), ['mode_' + e.mode]: FieldValue.increment(1), at: Timestamp.now() }, { merge: true }); } });`;
const API = `
// ---- Phase 08: entitlement mode and report (phase08-entitlement) ----
exports.adminEntitlementMode = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {};
  const ref = db.doc('platformConfig/entitlementMode'); const cur = await ref.get(); const before = cur.exists ? cur.data().mode : 'shadow';
  if (d.mode === undefined) return { mode: before };
  if (!['off', 'shadow', 'enforce'].includes(d.mode)) throw new HttpsError('invalid-argument', 'Choose off, shadow or enforce.');
  await ref.set({ mode: d.mode, by: uid, at: Timestamp.now() });
  await db.collection('platformAudit').add({ actor: uid, actorEmail: email, action: 'entitlement-mode', schoolId: '', reason: '', detail: JSON.stringify({ before, after: d.mode, correlationId: newEventId() }), at: Timestamp.now() });
  entMode08 = { at: 0, mode: d.mode }; entGuard08.invalidate();
  return { mode: d.mode, before };
});
exports.adminEntitlementReport = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => {
  await requirePlatformAdmin(request);
  const snap = await db.collection('platformEntitlementStats').orderBy('at', 'desc').limit(14).get();
  const cur = await db.doc('platformConfig/entitlementMode').get();
  return { mode: cur.exists ? cur.data().mode : 'shadow', days: snap.docs.map((x) => ({ day: x.id, ...Object.fromEntries(Object.entries(x.data()).filter(([k]) => k !== 'at')) })) };
});
`;
function patch(file, marker, edits) {
  const o = rd(file); let s = o.s; if (s.includes(marker)) { console.log(file + ': already done'); return; }
  for (const [from, to, label] of edits) { if (!s.includes(from)) stop('could not find ' + label + ' in ' + file + '.'); s = s.replace(from, to); }
  wr(file, o, s); console.log(file + ': updated');
}
patch('functions/index.js', 'phase08-entitlement', [
  ["  await rateGate(schoolId, bucket);\n  return schoolId;\n}", "  await entGuard08.guard({ kind: 'school', tenantId: schoolId, uid: request.auth.uid, action: 'write' }, HttpsError); // phase08-entitlement\n  await rateGate(schoolId, bucket);\n  return schoolId;\n}", 'the end of requireOwner'],
  ["  return { schoolId, role, uid: request.auth.uid };\n}", "  await entGuard08.guard({ kind: 'school', tenantId: schoolId, uid: request.auth.uid, action: 'write' }, HttpsError); // phase08-entitlement\n  return { schoolId, role, uid: request.auth.uid };\n}", 'the end of requireDesk'],
  ["  return { uid, tenantId, role: m.data().role, teacherId: m.data().teacherId || ''", "  await entGuard08.guard({ kind: 'institution', tenantId, uid, action: 'write' }, HttpsError); // phase08-entitlement\n  return { uid, tenantId, role: m.data().role, teacherId: m.data().teacherId || ''", 'the end of requireMember'],
  ["// ---- Batch 8: bus location (feature 082) ----", CORE + '\n' + API + "\n// ---- Batch 8: bus location (feature 082) ----", 'the Batch 8 marker']]);
