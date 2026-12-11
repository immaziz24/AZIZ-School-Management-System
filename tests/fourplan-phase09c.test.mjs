import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeTrialApi, clean } = require('../functions/trial-settings.js');
const { stampOf } = require('../functions/gst-invoice.js');
const { check, makeCustomPlanApi } = require('../functions/custom-plans.js');
const { makeApprovalApi, FEATURES } = require('../functions/feature-approvals.js');
class HttpsError extends Error { constructor(c, m) { super(m); this.code = c; } }
function fakeDb() {
  const m = new Map(); const ref = (p) => ({ path: p, get: async () => ({ exists: m.has(p), data: () => m.get(p), id: p.split('/').pop() }), set: async (d) => { m.set(p, d); } });
  const col = (n) => ({ where: () => ({ limit: () => ({ get: async () => ({ docs: [...m.entries()].filter(([k, v]) => k.startsWith(n + '/') && v.custom === true).map(([k, v]) => ({ id: k.split('/')[1], data: () => v })) }) }) }) });
  return { m, doc: ref, collection: col, runTransaction: async (fn) => { const w = []; const tx = { get: (r) => r.get(), set: (r, d) => w.push([r, d]) }; const out = await fn(tx); for (const [r, d] of w) await r.set(d); return out; } };
}
const base = (db) => ({ db, Timestamp: { now: () => 1 }, requirePlatformAdmin: async () => ({ uid: 'u', email: 'a@b.c' }), accessAudit: () => {}, newId: (p) => p + 'ID', today: () => '2026-12-11', HttpsError });
const req = (data) => ({ data });
test('trial lengths: cleaned, saved, applied in place', async () => {
  assert.deepEqual(clean('15, 30 x 30 400 7'), ['15', '30', '7']);
  const target = ['30', '60', '90']; const db = fakeDb(); const api = makeTrialApi({ ...base(db), target });
  assert.deepEqual((await api.get(req())).choices, ['30', '60', '90']);
  await assert.rejects(api.save(req({ choices: 'abc' })), /at least one/);
  await api.save(req({ choices: '14, 30' })); assert.deepEqual(target, ['14', '30']);
  assert.equal(db.m.get('platformConfig/trialSettings').version, 1);
});
test('trial refresh reads the setting and survives errors', async () => {
  const target = ['30']; const db = fakeDb(); db.m.set('platformConfig/trialSettings', { choices: [21, 45] }); let t = 0;
  const api = makeTrialApi({ ...base(db), target, now: () => (t += 70000) }); await api.refresh(); assert.deepEqual(target, ['21', '45']);
  db.doc = () => ({ get: async () => { throw new Error('x'); } }); await api.refresh(); assert.deepEqual(target, ['21', '45']);
});
test('GST stamp: off does nothing, on adds once, refunds and paid skipped', async () => {
  const inv = { amount: 1000, status: 'due', note: 'Add-on' };
  assert.equal(await stampOf({ invoice: inv, id: 'INV-ADD-1', forLine: async () => null }), null);
  const g = { total: 1180, gst: 180 }; const r = await stampOf({ invoice: inv, id: 'INV-ADD-1', forLine: async (a) => { assert.equal(a.service, 'extraStorage'); return g; } });
  assert.equal(r.amount, 1180); assert.equal(r.amountBeforeTax, 1000);
  for (const bad of [{ ...inv, gst: g }, { ...inv, gstChecked: true }, { ...inv, status: 'paid' }, { ...inv, kind: 'refund' }, { ...inv, amount: 0 }]) assert.equal(await stampOf({ invoice: bad, id: 'x', forLine: async () => g }), null);
});
test('custom plan checks', () => {
  const ok = { name: 'Big School', basedOn: 'elite', monthlyPrice: 5000, quarterlyPrice: 14000, halfYearlyPrice: 27000, yearlyPrice: 50000, setupFee: 0, studentLimit: 2000, staffLimit: 200, storageMb: 50000, active: true };
  assert.equal(check(ok).ok, true);
  assert.equal(check({ ...ok, basedOn: 'gold' }).ok, false); assert.equal(check({ ...ok, monthlyPrice: 0 }).ok, false); assert.equal(check({ ...ok, yearlyPrice: 99999 }).ok, false); assert.equal(check({ ...ok, name: '' }).ok, false); assert.equal(check({ ...ok, studentLimit: -1 }).ok, false);
});
test('custom plan save, edit, list; four tiers untouched', async () => {
  const db = fakeDb(); db.m.set('plans/light', { monthlyPrice: 300 }); const api = makeCustomPlanApi(base(db));
  const d = { name: 'Big School', basedOn: 'elite', monthlyPrice: 5000, quarterlyPrice: 14000, halfYearlyPrice: 27000, yearlyPrice: 50000, setupFee: 0, studentLimit: 2000, staffLimit: 200, storageMb: 50000, active: false };
  const r = await api.save(req(d)); assert.match(r.id, /^c-big-school-/);
  await api.save(req({ ...d, id: r.id, active: true })); assert.equal(db.m.get('plans/' + r.id).active, true);
  await assert.rejects(api.save(req({ ...d, id: 'c-nope' })), /Unknown/); await assert.rejects(api.save(req({ ...d, id: 'light' })), /Unknown/);
  assert.equal((await api.list(req())).items.length, 1); assert.deepEqual(db.m.get('plans/light'), { monthlyPrice: 300 });
});
test('approvals: lists 158 features, saves, keeps first approver', async () => {
  assert.equal(FEATURES.length, 158); const db = fakeDb(); const api = makeApprovalApi(base(db));
  assert.equal((await api.get(req())).summary.ready, 0);
  await assert.rejects(api.save(req({ ready: { 99999: true } })), /Unknown/);
  const ready = { [FEATURES[0].id]: true, [FEATURES[1].id]: true };
  const r = await api.save(req({ dependenciesApproved: true, ready })); assert.equal(r.summary.ready, 2);
  const g = await api.get(req()); assert.equal(g.dependenciesApproved, true); assert.equal(g.approvedBy, 'a@b.c');
  await api.save(req({ dependenciesApproved: true, ready })); assert.equal((await api.get(req())).approvedOn, '2026-12-11');
});
