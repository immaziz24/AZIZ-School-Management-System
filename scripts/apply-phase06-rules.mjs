// Phase 06 rules wiring: scheduled downgrade at renewal, bulk plan-version migration with preview and approval, and the nightly step that applies them.
// Run after apply-phase06-wire.mjs, apply-phase06-gaps.mjs and fix-phase06-slice.mjs.  node scripts\apply-phase06-rules.mjs  (safe to run twice)
import fs from 'node:fs';
const file = 'functions/index.js'; let s = fs.readFileSync(file, 'utf8');
if (!s.includes('phase06-gaps') || s.indexOf('// phase06-wired') > s.indexOf('const addMonths = ')) { console.error('STOP: run the earlier Phase 06 scripts first (wire, gaps, fix-phase06-slice).'); process.exit(1); }
if (s.includes('phase06-rules')) { console.log('Already applied.'); process.exit(0); }
const nl = s.includes('\r\n') ? '\r\n' : '\n';
function swap(re, fn, label) { if (!re.test(s)) { console.error('STOP: could not find ' + label + '. Nothing was changed.'); process.exit(1); } s = s.replace(re, fn); }
swap(/^(const sub06 = require\('\.\/subscription'\);)$/m, (m) => m + nl + "// phase06-rules\nconst sub06api = require('./subscription-api')({ db, Timestamp, logger, HttpsError, reapply: (id, f) => addonApi.reapply(id, f), publish: (ids) => entitlementsPublish(ids), audit: (uid, email, action, schoolId, detail) => db.runTransaction(async (tx) => { accessAudit(tx, uid, email, action, schoolId, '', detail); }) });".replace(/\n/g, nl), 'sub06 require');
swap(/(  \} catch \(error\) \{ logger\.error\('Waiting upgrade check failed for ' \+ schoolId, error\); \}\r?\n)/, (m) => m + "  try { if ((plan.pendingDowngradeOn && plan.pendingDowngradeOn <= day) || (plan.pendingVersionOn && plan.pendingVersionOn <= day)) await sub06api.applyDue(schoolId, day); } catch (error) { logger.error('Scheduled plan change failed for ' + schoolId, error); }" + nl, 'waiting upgrade check');
swap(/^exports\.adminTrialExtend = onCall\(/m, (m) => [
  "exports.adminMigrationPreview = onCall({ memory: '256MiB', timeoutSeconds: 120 }, async (request) => { await requirePlatformAdmin(request, { sensitive: true }); return sub06api.previewMigration(request.data || {}); });",
  "exports.adminMigrationApply = onCall({ memory: '256MiB', timeoutSeconds: 300 }, async (request) => { const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); return sub06api.applyMigration(request.data || {}, { uid, email }); });",
  "exports.adminSchoolDowngradeSchedule = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => { const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); const d = request.data || {}; return sub06api.scheduleDowngrade({ schoolId: plnSchoolId(d.schoolId), plan: text(d.plan, 30), grandfather: d.grandfather === true }, { uid, email }, billIstDay(Date.now())); });",
  "exports.adminSchoolDowngradeCancel = onCall({ memory: '256MiB', timeoutSeconds: 60 }, async (request) => { const { uid, email } = await requirePlatformAdmin(request, { sensitive: true }); return sub06api.cancelDowngrade(plnSchoolId((request.data || {}).schoolId), { uid, email }); });",
  '', m].join(nl), 'adminTrialExtend');
fs.writeFileSync(file, s); console.log('Phase 06 rules wired into functions/index.js');
