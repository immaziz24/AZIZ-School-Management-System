// One-time, safe to re-run: Light schools' parents and students can no longer open e-library PDFs by direct link (storage.rules).
// The family check goes first so a family account uses two database reads: its link and the school's billing record.
import fs from 'node:fs';
const f = 'storage.rules'; const raw = fs.readFileSync(f, 'utf8');
if (raw.includes('familyPlanOk')) { console.log('already done'); process.exit(0); }
const nl = raw.includes('\r\n') ? '\r\n' : '\n';
const re = /    function canReadLibrary\(schoolId\) \{[\s\S]*?\n    \}\r?\n/;
if (!re.test(raw)) throw new Error('canReadLibrary not found');
const block = [
  '    // Pricing PRC044 / four-plan Phase 03: the Light plan has no parent or student access. No billing record means no restriction.',
  '    function familyPlanOk(schoolId) {',
  '      let billing = /databases/(default)/documents/schools/$(schoolId)/billing/main;',
  "      return !firestore.exists(billing) || firestore.get(billing).data.get('plan', '') != 'light';",
  '    }',
  '    function canReadLibrary(schoolId) {',
  '      let link = /databases/(default)/documents/schools/$(schoolId)/familyAccess/$(request.auth.uid);',
  '      return request.auth != null && ((firestore.exists(link) && firestore.get(link).data.active == true && familyPlanOk(schoolId))',
  '        || isViewer(schoolId)',
  "        || (hasMember(schoolId) && member(schoolId).active == true && member(schoolId).role == 'teacher'));",
  '    }',
  ''].join(nl);
fs.writeFileSync(f, raw.replace(re, () => block)); console.log('edited ' + f);
