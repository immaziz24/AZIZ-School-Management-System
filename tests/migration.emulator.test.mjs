// ECO049, ECO056, ECO058: a small-school migration pilot on the real Firestore emulator (sign-in accounts are stood in by a small list, so only the Firestore emulator is needed). Skipped when no emulator is running; never touches live data.
// Run: firebase emulators:exec --only firestore --project demo-aziz "node --test tests/migration.emulator.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const skip = process.env.FIRESTORE_EMULATOR_HOST ? false : 'no Firestore emulator running';

test('pilot: one small school and one coaching centre are mapped, migrated, compared and rolled back; the old history is identical throughout', { skip }, async () => {
  const fromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
  const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app'); const { getFirestore, Timestamp } = fromFunctions('firebase-admin/firestore');   const M = req('../functions/migration.js'); const { makeMigrationAdapters } = req('../functions/migrationadapters.js'); const A = req('../functions/auid.js');
  const app = initializeApp({ projectId: 'demo-aziz' }, 'mig-pilot'); const db = getFirestore(app); const accounts = new Map(); const auth = { async getUsers(ids) { return { users: ids.map((i) => accounts.get(i.uid)).filter(Boolean) }; } };
  const run = 'p' + Date.now().toString(36); const sch = 'pilot-' + run; const ins = 'ins-' + '0123456789abcdef0123';
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  try {
    // accounts: owner, three verified teachers (t1 also teaches at the centre), one teacher with no verified email, a parent. Duplicate pairs are covered in tests/migration.test.mjs.
    const mk = async (uid, email, verified) => { accounts.set(run + uid, { uid: run + uid, email: run + email, emailVerified: verified }); };
    await Promise.all([mk('own', 'own@x.in', true), mk('t1', 't1@x.in', true), mk('t2', 't2@x.in', true), mk('t3', 't3@x.in', false), mk('par', 'par@x.in', true), mk('t4', 't4@x.in', true)]);
    const roles = { own: 'owner', t1: 'teacher', t2: 'teacher', t3: 'teacher', par: 'parent', t4: 'teacher' };
    for (const [u, r] of Object.entries(roles)) await db.doc('schools/' + sch + '/members/' + run + u).set({ role: r, active: true });
    const history = { students: 12, attendance: 60, marks: 30, homework: 8, payroll: 6, staff: 5 };
    for (const [c, n] of Object.entries(history)) for (let i = 0; i < n; i += 1) await db.doc('schools/' + sch + '/' + c + '/' + c + i).set({ n: i, at: Timestamp.now() });
    await db.doc('memberships/' + run + 't1_' + ins).set({ uid: run + 't1', tenantId: ins, role: 'teacher', teacherId: 'TC-PILOT1', status: 'active' });

    const adapters = makeMigrationAdapters({ db, auth }); const audits = []; let n = 0;
    const api = M.makeMigrationApi({ db, adapters, reserveAuid: (o) => A.reserveAuid(o), HttpsError, requireAdmin: async () => ({ uid: 'pilot-admin', email: 'p@x.in' }), adminAudit: async (...a) => { audits.push(a[2]); },
      now: () => Timestamp.now(), projectId: 'demo-aziz', newId: (p) => p + run + (n += 1), logger: { warn() {} } });
    await db.doc('platformConfig/migration').set({ enabled: true, allowApply: true });

    const dry = await api.dryRun({ data: { schoolIds: [sch] } });
    assert.equal(dry.summary.memberships, 5, 'owner and four teachers, and no parent'); assert.equal(dry.summary.parentsAndStudentsLeftAlone, 1);
    assert.ok(dry.summary.teachersEligible === 3 && dry.skipped.some((s) => s.reason === 'email-not-verified'));
    const before = await adapters.counts([sch]); for (const [c, k] of Object.entries(history)) assert.equal(before[sch + '/' + c], k, c);
    const done = await api.apply({ data: { runId: dry.runId } });
    assert.equal(done.status, 'applied'); assert.deepEqual(done.legacyDiffs, []); assert.equal(done.createdMemberships, 5);
    assert.deepEqual(M.compareCounts(before, await adapters.counts([sch])), [], 'attendance, marks, payroll, homework and every other old record count is identical');
    assert.equal((await db.doc('identityMemberships/' + run + 't1_' + sch).get()).exists, true);
    assert.equal((await db.doc('auidOwners/' + run + 't1_teacher').get()).exists, true, 'a verified legacy teacher now has an AZIZ ID');
    assert.equal((await db.doc('auidOwners/' + run + 't3_teacher').get()).exists, false, 'an unverified one does not');
    assert.equal((await db.doc('schools/' + sch + '/members/' + run + 't1').get()).data().role, 'teacher', 'the old role record is unchanged');
    const again = await api.apply({ data: { runId: dry.runId } }); assert.equal(again.createdMemberships, 0, 'repeating changes nothing');
    const back = await api.rollback({ data: { runId: done.runId } }); assert.equal(back.removed, 5);
    assert.equal((await db.doc('identityMemberships/' + run + 't1_' + sch).get()).exists, false);
    assert.deepEqual(M.compareCounts(before, await adapters.counts([sch])), [], 'after rollback the old history is still identical');
  } finally { await deleteApp(app); }
});
