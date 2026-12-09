// Pricing roadmap, Phase 05: plan grants, limits, portals and the server-kept counts.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Q = require('../functions/quota.js');
const C = require('../functions/plancfg.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('quota: plan grants are 45, 70, 136 and 158 canonical features, each ID used once', () => {
  const map = require('../functions/plan-features.json');
  const all = [...map.light, ...map.starter, ...map.growth];
  assert.equal(new Set(all).size, all.length); assert.ok(all.every((n) => Number.isInteger(n) && n >= 1 && n <= 158));
  const list = C.featureList();
  const upTo = (ids) => list.filter((f) => ids.includes(f.from)).length;
  assert.deepEqual([upTo(['light']), upTo(['light', 'starter']), upTo(['light', 'starter', 'elite']), list.length], [45, 70, 136, 158]);
});

test('quota: default limits are as proposed, only Light has no portals, and every plan replies within 1 business day', () => {
  const p = C.cleanDraft(C.DEFAULTS).plans;
  assert.deepEqual(p.map((x) => x.studentLimit), [150, 300, 750, 1500]);
  assert.deepEqual(p.map((x) => x.staffLimit), [15, 30, 75, 150]);
  assert.deepEqual(p.map((x) => x.storageMb), [1024, 3072, 10240, 25600]);
  assert.deepEqual(p.map((x) => x.portals), [false, true, true, true]);
  assert.ok(p.every((x) => x.responseTime === 'Within 1 business day'));
  const forced = structuredClone(C.DEFAULTS); forced.plans[0].portals = true;
  assert.equal(C.cleanDraft(forced).plans[0].portals, false);
  assert.deepEqual(['light', 'starter', 'trial'].map((plan) => Q.portalsAllowed({ plan })), [false, true, true]);
  assert.equal(Q.portalsAllowed(null), true);
});

test('quota: the server writes the true student and staff counts, and nothing for a deleted school', async () => {
  const writes = [];
  const db = (exists) => ({
    doc: (path) => ({ get: async () => ({ exists }), set: async (data, o) => writes.push([path, data, o]) }),
    collection: (path) => ({ count: () => ({ get: async () => ({ data: () => ({ count: path.endsWith('students') ? 151 : 15 }) }) }) }),
  });
  assert.equal(await Q.recount(db(true), 's', 'now'), true);
  assert.deepEqual(writes, [['schools/s/usage/main', { students: 151, staff: 15, updatedAt: 'now' }, { merge: true }]]);
  assert.equal(await Q.recount(db(false), 's', 'now'), false); assert.equal(writes.length, 1);
  const ev = (a, b) => ({ data: { before: { exists: a }, after: { exists: b } } });
  assert.deepEqual([Q.countChanged(ev(false, true)), Q.countChanged(ev(true, false)), Q.countChanged(ev(true, true))], [true, true, false]);
});

test('quota: wired up, and the family rules check the plan', () => {
  const rules = read('firestore.rules');
  assert.equal(rules.split('familyPlan()').length - 1, 3);
  const src = read('functions/index.js');
  for (const name of ['countStudents', 'countStaff', 'schoolPortalCheck']) assert.ok(src.includes('exports.' + name + ' ='), name);
  assert.match(src, /const wantStudent = portals &&/);
  const app = read('public/sign-in.mjs');
  assert.match(app, /schoolPortalCheck/);
  assert.match(app, /getCountFromServer\(collection\(tools\.schoolRef, 'students'\)\)/);
  assert.match(app, /start \? await overLimit\(/);
});
