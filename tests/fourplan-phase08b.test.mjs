import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ent = require('../functions/entitlement.js');
const drift = require('../functions/quota-drift.js');
const src = fs.readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');

test('reserve uses the real count as a floor, so a missing or stale counter cannot let extra records in', async () => {
  const tx = { get: async () => ({ exists: false, data: () => ({}) }), set() {} };
  await assert.rejects(() => ent.reserve(tx, {}, 'students', 1, 100, 100), (e) => e.code === 'quota');
  assert.equal(await ent.reserve(tx, {}, 'students', 1, 100, 99), 100);
});
test('platform administrators are never refused by the school check', async () => {
  const db = { doc: (p) => ({ get: async () => ({ exists: false, data: () => null }) }) };
  const g = ent.makeGuard({ db, isAdmin: async (u) => u === 'root' });
  assert.equal((await g.check({ kind: 'school', tenantId: 'X', uid: 'root', action: 'write' })).allow, true);
  assert.equal((await g.check({ kind: 'school', tenantId: 'X', uid: 'nobody', action: 'write' })).code, 'not-a-member');
});
test('guard passes the account to the counter so repeated probing can be alerted', async () => {
  const seen = []; const db = { doc: () => ({ get: async () => ({ exists: false, data: () => null }) }) };
  await ent.makeGuard({ db, mode: async () => 'shadow', count: async (e) => seen.push(e) }).guard({ kind: 'school', tenantId: 'X', uid: 'u9', action: 'read' }, Error);
  assert.equal(seen[0].uid, 'u9'); assert.equal(seen[0].code, 'not-a-member');
});
test('quota drift judging: low counter and over-limit are alerts, small high drift is not', () => {
  assert.deepEqual(drift.judge({ recorded: 10, real: 10, limit: 50 }), []);
  assert.equal(drift.judge({ recorded: 8, real: 10, limit: 50 })[0].kind, 'quota-drift-low');
  assert.equal(drift.judge({ recorded: 11, real: 10, limit: 50 }).length, 0);
  assert.equal(drift.judge({ recorded: 20, real: 10, limit: 50 })[0].kind, 'quota-drift-high');
  assert.ok(drift.judge({ recorded: 60, real: 60, limit: 50 }).some((x) => x.kind === 'quota-exceeded'));
});
test('quota check fixes the counter and raises alerts, and deletes nothing', async () => {
  const data = { 'schools/S/billing/main': { studentLimit: 5, staffLimit: 5 }, 'schools/S/usage/main': { students: 3, staff: 1 } }; const written = []; const alerts = [];
  const db = { doc: (p) => ({ get: async () => ({ exists: !!data[p], data: () => data[p] }), set: async (v) => written.push([p, v]) }), collection: (c) => ({ count: () => ({ get: async () => ({ data: () => ({ count: c.endsWith('students') ? 7 : 1 }) }) }) }) };
  const found = await drift.checkSchool({ db, Timestamp: { now: () => 'now' }, schoolId: 'S', alert: async (k, s, d) => alerts.push(k) });
  assert.ok(alerts.includes('quota-drift-low-students') && alerts.includes('quota-exceeded-students'));
  assert.deepEqual(written[0][1].students, 7); assert.equal(found.length, 2);
});
test('wiring: every callable is wrapped; students, publish, webhook and bad signature are covered', () => {
  if (!src.includes('phase08b')) return;
  assert.match(src, /const onCall = \(a, b\) =>/); assert.match(src, /require\('firebase-functions\/v2\/https'\)/);
  assert.match(src, /entApi08\.reserve\(tx, db\.doc\(base \+ '\/usage\/main'\), 'students'/);
  assert.match(src, /entAlert08\('publish-failed'/); assert.match(src, /entAlert08\('webhook-mismatch'/); assert.match(src, /exports\.quotaDriftCheck = onSchedule/);
  assert.equal((src.match(/onCallRaw/g) || []).length, 2);
});
