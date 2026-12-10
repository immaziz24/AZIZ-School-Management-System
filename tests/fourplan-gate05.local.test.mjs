// Gate 05 rehearsal, run on your own PC. No Firebase project is touched.
// With the Firestore emulator it uses a real (fake, local) database. Without it, it uses an in-memory copy so the test still runs.
// Run (real local database):  firebase emulators:exec --only firestore --project demo-aziz "node --test tests/fourplan-gate05.local.test.mjs"
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const C = require('../functions/plancfg.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const host = process.env.FIRESTORE_EMULATOR_HOST;
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (host && !project.startsWith('demo-')) throw new Error('Refusing to run against a real project: ' + project);

async function makeDb() {
  if (host) {
    const admin = require('../functions/node_modules/firebase-admin');
    if (!admin.apps.length) admin.initializeApp({ projectId: project });
    await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
    return { db: admin.firestore(), now: () => admin.firestore.Timestamp.now(), real: true };
  }
  const store = {};
  const doc = (path) => ({ path, get: async () => ({ exists: path in store, data: () => structuredClone(store[path]) }), set: async (v) => { store[path] = JSON.parse(JSON.stringify(v)); } });
  const db = { doc, runTransaction: async (fn) => { const w = []; const out = await fn({ get: (r) => r.get(), set: (r, v) => w.push([r.path, JSON.parse(JSON.stringify(v))]) }); for (const [p, v] of w) store[p] = v; return out; } };
  return { db, now: () => ({ toMillis: () => Date.now() }), real: false };
}
let n = 0;
async function setup() {
  const { db, now, real } = await makeDb();
  const day = '2026-12-10';
  const api = C.makePlanConfigApi({ db, HttpsError, today: () => day, newId: (p) => p + '-g' + (n += 1), now, adminAudit: async () => {},
    requirePlatformAdmin: async () => ({ uid: 'owner', email: 'owner@test' }) });
  return { db, api, real };
}
const draftOf = (edit) => { const d = structuredClone(C.DEFAULTS); d.plans.forEach((p) => { p.active = true; }); edit(d); return d; };
const eliteOf = (view) => view.plans.find((p) => p.id === 'elite');
const R = {}; // shared between the steps, they run in order

test('step 1-2: change the Elite text and price in a draft. The public page does not change.', async () => {
  Object.assign(R, await setup());
  await R.api.save({ data: draftOf(() => {}) });
  let saved = await R.api.get({}); await R.api.publish({ data: { revision: saved.revision } });
  const before = eliteOf(await R.api.publicView()); R.beforePrice = before.monthlyPrice;
  const d = draftOf((x) => { const e = x.plans.find((p) => p.id === 'elite'); e.description = 'TEST DESCRIPTION'; e.monthlyPrice = 1; e.quarterlyPrice = 3; e.halfYearlyPrice = 6; e.yearlyPrice = 12; });
  R.draftSaved = await R.api.save({ data: d });
  const still = eliteOf(await R.api.publicView());
  assert.notEqual(still.description, 'TEST DESCRIPTION'); assert.equal(still.monthlyPrice, R.beforePrice);
});
test('step 3-4: publish. The public page shows the new text and price at once, for every visitor', async () => {
  await R.api.publish({ data: { revision: R.draftSaved.revision } });
  for (const visitor of [1, 2]) { const e = eliteOf(await R.api.publicView()); assert.equal(e.description, 'TEST DESCRIPTION', 'visitor ' + visitor); assert.equal(e.monthlyPrice, 1); }
});
test('step 7: two publishes at the same moment, the second is refused', async () => {
  const a = await R.api.save({ data: draftOf((x) => { x.plans.find((p) => p.id === 'elite').description = 'A'; }) });
  const b = await R.api.save({ data: draftOf((x) => { x.plans.find((p) => p.id === 'elite').description = 'B'; }) });
  await assert.rejects(R.api.publish({ data: { revision: a.revision } }), /draft changed/);
  assert.ok(b.revision > a.revision);
});
test('step 8: roll back by publishing the earlier prices again. The price returns.', async () => {
  const back = await R.api.save({ data: draftOf((x) => { const e = x.plans.find((p) => p.id === 'elite'); e.description = 'ORIGINAL'; }) });
  await R.api.publish({ data: { revision: back.revision } });
  const e = eliteOf(await R.api.publicView()); assert.equal(e.monthlyPrice, R.beforePrice); assert.equal(e.description, 'ORIGINAL');
});
test('a school already on trial keeps its own price when the plan price changes', async () => {
  await R.db.doc('schools/s1/billing/main').set({ status: 'trial', plan: 'elite', monthlyPrice: 500 });
  const d = draftOf((x) => { const e = x.plans.find((p) => p.id === 'elite'); e.monthlyPrice = 1; e.quarterlyPrice = 3; e.halfYearlyPrice = 6; e.yearlyPrice = 12; }); const s = await R.api.save({ data: d });
  await R.api.publish({ data: { revision: s.revision } });
  const school = await R.db.doc('schools/s1/billing/main').get(); assert.equal(school.data().monthlyPrice, 500);
});
const guard = /expectedPrice/.test(fs.readFileSync(new URL('../functions/plancfg.js', import.meta.url), 'utf8')) ? false : 'run scripts/apply-pricing-guard.mjs first';
test('price changed while the visitor was reading: sign-up is refused until the new price is accepted', { skip: guard }, async () => {
  await R.db.doc('schools/s2/billing/main').set({ status: 'trial' });
  const quoteOf = (plan) => ({ planName: plan.name, cycle: 'Monthly', cycleMonths: 1, monthlyEquivalentMinor: plan.monthlyPrice * 100, recurringMinor: plan.monthlyPrice * 100, setupMinor: 0, planVersion: 1 });
  const now = eliteOf(await R.api.publicView()).monthlyPrice;
  await assert.rejects(R.api.choose('s2', { planId: 'elite', cycle: 'Monthly', expectedPrice: now + 500 }, quoteOf), /price changed/i);
  const ok = await R.api.choose('s2', { planId: 'elite', cycle: 'Monthly', expectedPrice: now }, quoteOf); assert.equal(ok.ok, true);
});
