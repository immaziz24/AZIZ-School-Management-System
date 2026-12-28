// Access Control PDF 02 Phase 17 (ACC088): the migration dry-run on synthetic fixtures. It must read only (no write), report
// schools on today's access, agree with the old Principal access switches after a real save, and find a missing or stale marker.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-acc17'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let dryRun;
before(async () => { if (!host) return; const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); ({ dryRun } = await import('../scripts/acc-migrate-dryrun.mjs')); });
const req = (uid, data) => ({ auth: { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) } }, data });
const count = async () => { let n = 0; for (const s of (await db.collection('schools').get()).docs) for (const c of ['settings', 'familyAccess', 'members']) n += (await db.collection('schools/' + s.id + '/' + c).get()).size; return n; };

test('ACC088 dry run: read-only, today\'s access by default, the old switches agree after a save, and broken markers are found', { skip }, async () => {
  await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  // A: legacy school, only the old Principal access switches. B: saved through the new tabs. C: a stale marker left behind.
  await db.doc('schools/mig-a').set({ name: 'A' }); await db.doc('schools/mig-a/settings/principalAccess').set({ fees: true, payroll: false, admissions: true });
  await db.doc('schools/mig-b').set({ name: 'B' }); await db.doc('schools/mig-b/members/own-b').set({ role: 'owner', active: true }); await db.doc('schools/mig-b/billing/main').set({ plan: 'growth', status: 'active' });
  await db.doc('schools/mig-b/students/s1').set({ name: 'Synthetic' }); await db.doc('schools/mig-b/familyAccess/p1').set({ studentId: 's1', relation: 'parent', active: true });
  await db.doc('schools/mig-b/familyAccess/p2').set({ studentId: 'gone', relation: 'parent', active: true });
  await fn.schoolRolePerms.run(req('own-b', { schoolId: 'mig-b', role: 'principal', action: 'save', scope: 'role', perms: { 'area-fees': false, notices: 'view', calendar: false }, revision: 0 }));
  await fn.schoolRolePerms.run(req('own-b', { schoolId: 'mig-b', role: 'parent', action: 'save', scope: 'role', perms: { 'portal-fees': false }, revision: 0 }));
  await db.doc('schools/mig-c').set({ name: 'C' }); await db.doc('schools/mig-c/settings/familyPolicy').set({ parent: {}, revision: 1 }); await db.doc('schools/mig-c/settings/pol_parentgetpayments').set({ role: 'parent', revision: 1 });
  const before = await count(); const r = await dryRun(db); assert.equal(await count(), before, 'nothing was written');
  assert.equal(r.schools, 3); assert.equal(r.todaysAccess, 1, 'A has no policy record: today\'s access, nothing to migrate');
  assert.deepEqual(r.principalMismatch, [], 'B: the old switches say the same as the new policy');
  assert.ok(!r.missingMarkers.some((x) => x.startsWith('mig-b')) && !r.extraMarkers.some((x) => x.startsWith('mig-b')), 'B: every marker the saved policy needs, and no other');
  assert.deepEqual(r.extraMarkers, ['mig-c: pol_parentgetpayments'], 'C: the stale marker is reported (and left alone)');
  assert.deepEqual(r.brokenFamilyLinks, ['mig-b: p2 -> gone']); assert.equal(r.ok, false);
  const mk = (await db.collection('schools/mig-b/settings').get()).docs.map((d) => d.id).filter((x) => x.startsWith('pol_principal')); assert.ok(mk.length > 0);
  await db.doc('schools/mig-b/settings/' + mk[0]).delete(); const r2 = await dryRun(db); assert.deepEqual(r2.missingMarkers, ['mig-b: ' + mk[0]], 'a marker that went missing is reported');
});
