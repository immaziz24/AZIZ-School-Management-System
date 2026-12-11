// Phase 09 fix: the new trial and approval callables show the standard administrator check in plain sight. node scripts\apply-phase09e.mjs (safe to run twice)
import fs from 'node:fs';
const f = 'functions/index.js'; const raw = fs.readFileSync(f, 'utf8'); const crlf = raw.includes('\r\n'); let s = raw.replace(/\r\n/g, '\n');
if (s.includes('phase09e')) { console.log('already done'); process.exit(0); }
const pairs = [['trialApi09.get(request)', 'adminTrialSettingsGet'], ['trialApi09.save(request)', 'adminTrialSettingsSave'], ['approvalApi09.get(request)', 'adminFeatureApprovalsGet'], ['approvalApi09.save(request)', 'adminFeatureApprovalsSave']];
for (const [call, name] of pairs) {
  const re = new RegExp("(exports\\." + name + " = onCall\\(\\{[^}]*\\}, )\\(request\\) => " + call.replace(/[.()]/g, '\\$&'));
  if (!re.test(s)) { console.error('STOP: could not find ' + name + '. Nothing was changed.'); process.exit(1); }
  s = s.replace(re, '$1async (request) => { await requirePlatformAdmin(request); return ' + call + '; } /* phase09e */');
}
fs.writeFileSync(f, crlf ? s.replace(/\n/g, '\r\n') : s); console.log('updated');
