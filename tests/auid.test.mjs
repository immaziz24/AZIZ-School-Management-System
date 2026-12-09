import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const A = require('../functions/auid.js');

// A small in-memory Firestore with optimistic transactions: a transaction aborts and reruns if a document it read changed.
function fakeDb() {
  const data = new Map(); const ver = new Map();
  const ref = (p) => ({ path: p, async get() { return snap(p); } });
  const snap = (p) => ({ exists: data.has(p), data: () => data.get(p) });
  return {
    data, doc: ref,
    async runTransaction(fn) {
      for (let i = 0; i < 50; i += 1) {
        const reads = new Map(); const writes = [];
        const tx = {
          async get(r) { await new Promise((ok) => setImmediate(ok)); reads.set(r.path, ver.get(r.path) || 0); return snap(r.path); },
          create(r, v) { writes.push(['create', r.path, v]); }, update(r, v) { writes.push(['update', r.path, v]); },
        };
        const out = await fn(tx);
        let clash = false; for (const [p, v] of reads) if ((ver.get(p) || 0) !== v) clash = true;
        for (const [k, p] of writes) if (k === 'create' && data.has(p)) clash = true;
        if (clash) continue;
        for (const [k, p, v] of writes) { data.set(p, k === 'update' ? { ...data.get(p), ...v } : v); ver.set(p, (ver.get(p) || 0) + 1); }
        return out;
      }
      throw new Error('aborted');
    },
  };
}

test('format: 12 characters, uppercase, no ambiguous characters, prefix by type (ECO016)', () => {
  for (const t of Object.keys(A.TYPES)) for (let i = 0; i < 200; i += 1) {
    const id = A.generate(t); assert.equal(id.length, 12); assert.ok(A.isAuid(id)); assert.equal(A.typeOf(id), t);
    assert.ok(!/[ILO01]/.test(id.slice(3)));
  }
  for (const ok of ['TCH7K9M2X4P8', 'COA8R3N6W2K9', 'SCH4M8P2X7R6']) assert.ok(A.isAuid(ok));
  for (const bad of ['CCH7K9M2X4P8', 'tch7k9m2x4p8', 'TCH7K9M2X4P', 'TCH7K9M2X4P80', 'TCH0K9M2X4P8', 'TCHIK9M2X4P8', '']) assert.ok(!A.isAuid(bad), bad);
  assert.ok(!A.isAuid(null) && !A.isAuid(12));
});

test('legacy ids are not AUIDs and stay recognised (ECO017, ECO030)', () => {
  for (const l of ['TC-ABC123', 'BT-ABC1234', 'ins-0123456789abcdef0123']) { assert.ok(A.isLegacyId(l)); assert.ok(!A.isAuid(l)); }
  assert.ok(!A.isLegacyId('TCH7K9M2X4P8'));
});

test('reserve is idempotent for the same account and type (ECO024)', async () => {
  const db = fakeDb();
  const a = await A.reserveAuid({ db, uid: 'u1', type: 'teacher' });
  const b = await A.reserveAuid({ db, uid: 'u1', type: 'teacher' });
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(a.auid, b.auid);
  const c = await A.reserveAuid({ db, uid: 'u1', type: 'coaching' });
  assert.notEqual(c.auid, a.auid); assert.ok(c.auid.startsWith('COA'));
});

test('simultaneous generation never duplicates (ECO028)', async () => {
  const db = fakeDb();
  const same = await Promise.all(Array.from({ length: 40 }, () => A.reserveAuid({ db, uid: 'same', type: 'teacher' })));
  assert.equal(new Set(same.map((r) => r.auid)).size, 1); assert.equal(same.filter((r) => r.created).length, 1);
  const many = await Promise.all(Array.from({ length: 200 }, (_, i) => A.reserveAuid({ db, uid: 'u' + i, type: 'teacher' })));
  assert.equal(new Set(many.map((r) => r.auid)).size, 200);
  assert.equal([...db.data.keys()].filter((k) => k.startsWith('auidRegistry/')).length, 201);
});

test('a collision retries with a new candidate, and gives up safely (ECO023, ECO029)', async () => {
  const db = fakeDb(); db.data.set('auidRegistry/TCHAAAAAAAAA', { status: 'active' });
  let n = 0; const seq = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const r = await A.reserveAuid({ db, uid: 'u', type: 'teacher', randomInt: () => seq[n++] });
  assert.equal(r.auid, 'TCHAAAAAAAAA'.slice(0, 3) + 'BCDEFGHJK'); assert.ok(n > 9);
  const full = fakeDb();
  await assert.rejects(A.reserveAuid({ db: full, uid: 'x', type: 'teacher', randomInt: () => 0, maxAttempts: 3 }).then(() => A.reserveAuid({ db: full, uid: 'y', type: 'teacher', randomInt: () => 0, maxAttempts: 3 })), /Try again/);
  assert.ok(!full.data.has('auidOwners/y_teacher'), 'no half-written owner after failure');
});

test('retired ids are never reused (ECO021)', async () => {
  const db = fakeDb(); const a = await A.reserveAuid({ db, uid: 'u', type: 'school' });
  await A.retireAuid({ db, auid: a.auid });
  assert.equal(db.data.get('auidRegistry/' + a.auid).status, 'retired');
  assert.deepEqual(await A.verifyAuid({ db, auid: a.auid }), { valid: false, type: 'school', status: 'retired' });
  const again = await A.reserveAuid({ db, uid: 'u2', type: 'school', randomInt: (() => { const id = a.auid.slice(3); let i = 0; return () => A.ALPHABET.indexOf(id[i++ % 9]); })(), maxAttempts: 1 }).catch((e) => e);
  assert.ok(again instanceof Error, 'the retired id must not be issued again');
});

test('verify returns the minimum only and rejects bad input (ECO018, ECO026)', async () => {
  const db = fakeDb(); const a = await A.reserveAuid({ db, uid: 'secret-uid', type: 'teacher', tenantId: 'ins-0123456789abcdef0123' });
  const v = await A.verifyAuid({ db, auid: a.auid });
  assert.deepEqual(v, { valid: true, type: 'teacher', status: 'active' }); assert.ok(!JSON.stringify(v).includes('secret-uid'));
  assert.deepEqual(await A.verifyAuid({ db, auid: 'nope' }), { valid: false });
  await assert.rejects(A.reserveAuid({ db, uid: 'a/b', type: 'teacher' })); await assert.rejects(A.reserveAuid({ db, uid: 'u', type: 'x' }));
});

test('the new collections have no browser rule (ECO026)', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(!/match\s+\/(auidRegistry|auidOwners|userRates)\b/.test(rules));
});
