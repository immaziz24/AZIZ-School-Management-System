// Access Control PDF 02 Phase 17 (ACC088): migration dry-run. It READS every school and reports, without writing anything:
//  - schools on today's access (no policy record: nothing to migrate, nobody loses access),
//  - that the old Principal access switches (settings/principalAccess) and the new principal policy agree,
//  - that the rule markers (settings/pol_*) match what the saved policies need (missing or extra markers),
//  - family links (familyAccess) that point at a student record that does not exist.
// Mark 03 and Mark 04 need NO data migration: a school without a policy record keeps today's access, and the first save writes
// the records. This script proves that on the data it is given.
// Run on the emulator:   set FIRESTORE_EMULATOR_HOST=127.0.0.1:8085 && node scripts/acc-migrate-dryrun.mjs demo-project
// Run on production (read-only, owner approval first):   node scripts/acc-migrate-dryrun.mjs aziz-school-management-system --read-only
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
const P = require('./role-policy.js');

export async function dryRun(db, { limit = 2000 } = {}) {
  const out = { schools: 0, todaysAccess: 0, withPolicy: 0, principalMismatch: [], missingMarkers: [], extraMarkers: [], brokenFamilyLinks: [], writes: 0 };
  const schools = await db.collection('schools').limit(limit).get();
  for (const s of schools.docs) {
    out.schools++; const id = s.id; const settings = await db.collection('schools/' + id + '/settings').get();
    const get = (n) => { const d = settings.docs.find((x) => x.id === n); return d ? d.data() : null; };
    const pp = get('principalPolicy'); const pa = get('principalAccess'); const fp = get('familyPolicy'); const fee = get('feeOfficePolicy'); const adm = get('admissionOfficePolicy');
    if (!pp && !fp && !fee && !adm) out.todaysAccess++; else out.withPolicy++;
    // The old switches must say the same as the new policy for the three areas (fees, payroll, admissions).
    if (pp) { const lv = P.principalLevels(pp, pa); for (const a of P.AREAS) { const want = lv[a.key] !== false; if (pa && pa[a.field] !== undefined && pa[a.field] !== want) out.principalMismatch.push(id + ': ' + a.field); } }
    const expected = new Set();
    if (pp) for (const [d, on] of P.markerOps('principal', P.principalLists(P.principalLevels(pp, pa)))) if (on) expected.add(d);
    if (fp) for (const role of ['student', 'parent']) for (const [d, on] of P.markerOps(role, P.familyLists(P.familyLevels(fp, role), role))) if (on) expected.add(d);
    for (const [role, d] of [['accountant', fee], ['admission', adm]]) if (d) for (const [m, on] of P.officeMarkers(role, P.officeLevels(d, role))) if (on) expected.add(m);
    const have = new Set(settings.docs.map((x) => x.id).filter((x) => x.startsWith('pol_')));
    for (const m of expected) if (!have.has(m)) out.missingMarkers.push(id + ': ' + m);
    for (const m of have) if (!expected.has(m)) out.extraMarkers.push(id + ': ' + m);
    const fam = await db.collection('schools/' + id + '/familyAccess').where('active', '==', true).limit(500).get();
    for (const f of fam.docs) { const sid = f.data().studentId; if (typeof sid !== 'string' || !sid) { out.brokenFamilyLinks.push(id + ': ' + f.id + ' (no student)'); continue; }
      const st = await db.doc('schools/' + id + '/students/' + sid).get(); if (!st.exists) out.brokenFamilyLinks.push(id + ': ' + f.id + ' -> ' + sid); }
  }
  out.ok = !out.principalMismatch.length && !out.missingMarkers.length && !out.extraMarkers.length;
  return out;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const project = process.argv[2]; if (!project) { console.log('Usage: node scripts/acc-migrate-dryrun.mjs <project-id> [--read-only]'); process.exit(2); }
  if (!process.env.FIRESTORE_EMULATOR_HOST && !process.argv.includes('--read-only')) { console.log('Not on the emulator: add --read-only to confirm a read-only run on ' + project + ' (it never writes).'); process.exit(2); }
  const { initializeApp } = require('firebase-admin/app'); const { getFirestore } = require('firebase-admin/firestore');
  initializeApp({ projectId: project }); const r = await dryRun(getFirestore());
  console.log(JSON.stringify(r, null, 1)); console.log(r.ok ? 'DRY RUN OK: nothing to migrate, no access changes.' : 'DRY RUN FOUND ITEMS TO CHECK (nothing was changed).');
}
