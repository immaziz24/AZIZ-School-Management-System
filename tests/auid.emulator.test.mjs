// The AZIZ ID engine against the real Firestore emulator (ECO028, ECO029). Skipped when no emulator is running; never touches live data.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const A = createRequire(import.meta.url)('../functions/auid.js');
const skip = process.env.FIRESTORE_EMULATOR_HOST ? false : 'no Firestore emulator running';

test('real transactions: parallel requests never duplicate an ID, and a collision never overwrites', { skip }, async () => {
  const fromFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
  const { initializeApp, deleteApp } = fromFunctions('firebase-admin/app');
  const { getFirestore } = fromFunctions('firebase-admin/firestore');
  const app = initializeApp({ projectId: 'demo-aziz' }, 'auid-emulator');
  const db = getFirestore(app); const run = 'e' + Date.now().toString(36);
  try {
    const same = await Promise.all(Array.from({ length: 10 }, () => A.reserveAuid({ db, uid: run, type: 'teacher' })));
    assert.equal(new Set(same.map((r) => r.auid)).size, 1); assert.equal(same.filter((r) => r.created).length, 1);
    const many = await Promise.all(Array.from({ length: 40 }, (_, i) => A.reserveAuid({ db, uid: run + '-' + i, type: 'teacher' })));
    assert.equal(new Set(many.map((r) => r.auid)).size, 40);
    // Force the same candidate for a second account: it must fail, and the first holder must keep the record.
    const body = same[0].auid.slice(3); let i = 0;
    await assert.rejects(A.reserveAuid({ db, uid: run + '-x', type: 'teacher', maxAttempts: 1, randomInt: () => A.ALPHABET.indexOf(body[i++ % 9]) }), /Try again/);
    assert.equal((await db.doc('auidRegistry/' + same[0].auid).get()).data().uid, run);
    assert.equal((await db.doc('auidOwners/' + run + '-x_teacher').get()).exists, false);
  } finally { await deleteApp(app); }
});
