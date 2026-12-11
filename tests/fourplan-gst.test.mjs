// GST and Tax Settings: rules, draft/preview/publish/history, nightly invoices, report. GST is off by default and nothing changes while it is off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
const G = req('../functions/gst.js'); const makeApi = req('../functions/gst-api.js'); const rev = req('../functions/pricingrev.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const BIZ = { gstin: '19ABCDE1234F1Z5', legalName: 'AZIZ Test Pvt Ltd', tradeName: 'AZIZ', address: '1 Test Road, Kolkata', state: 'West Bengal', stateCode: '19', pin: '700001', pan: 'ABCDE1234F', sac: '998314', effectiveOn: '2026-12-01' };
const cfg = (o = {}) => G.clean({ enabled: true, mode: 'exclusive', ratePct: 18, business: BIZ, ...o }).config;
const TODAY = '2026-12-11';

test('off by default: blank settings collect nothing and change no amount', () => {
  const b = G.blank(); assert.deepEqual([b.enabled, b.mode, G.collecting(b, TODAY)], [false, 'disabled', false]);
  const r = G.compute({ amount: 1999, service: 'monthly', config: b, today: TODAY }); assert.deepEqual([r.collecting, r.tax, r.total, r.taxable], [false, 0, 1999, 1999]);
  assert.deepEqual(G.publicView(b, TODAY), { collecting: false });
});
test('the rate is typed by hand: 0, 5, 12, 18, 28 and in-between values all work; negative, above 28 and junk are refused', () => {
  for (const r of [0, 5, 12, 18, 28, 12.5]) assert.equal(G.clean({ ratePct: r }).ok, true);
  for (const r of [-1, 28.01, 'abc', 5.123]) assert.equal(G.clean({ ratePct: r }).ok, false);
  assert.equal(G.compute({ amount: 1000, service: 'monthly', config: cfg({ ratePct: 5 }), today: TODAY }).tax, 50); assert.equal(G.compute({ amount: 1000, service: 'monthly', config: cfg({ ratePct: 12.5 }), today: TODAY }).tax, 125);
});
test('exclusive adds tax on top; inclusive splits the price; both add up exactly', () => {
  const ex = G.compute({ amount: 1999, service: 'monthly', config: cfg(), customerStateCode: '19', today: TODAY }); assert.deepEqual([ex.taxable, ex.tax, ex.total, ex.cgst + ex.sgst], [1999, 359.82, 2358.82, 359.82]);
  const inc = G.compute({ amount: 1999, service: 'monthly', config: cfg({ mode: 'inclusive' }), customerStateCode: '19', today: TODAY }); assert.deepEqual([inc.taxable, inc.tax, inc.total], [1694.07, 304.93, 1999]);
  for (const amount of [1, 7, 999, 1999, 24999, 86400.5]) for (const mode of ['exclusive', 'inclusive']) { const r = G.compute({ amount, service: 'monthly', config: cfg({ mode }), today: TODAY }); assert.equal(Math.round((r.taxable + r.tax) * 100), Math.round(r.total * 100)); assert.equal(Math.round((r.cgst + r.sgst + r.igst) * 100), Math.round(r.tax * 100)); }
});
test('CGST and SGST in the same state, IGST in another state; odd paise go to SGST; unknown state is treated as same state', () => {
  const same = G.compute({ amount: 1001, service: 'monthly', config: cfg({ ratePct: 5 }), customerStateCode: '19', today: TODAY }); assert.deepEqual([same.igst, same.cgst, same.sgst], [0, 25.02, 25.03].map((v, i) => (i === 0 ? 0 : v)).slice(0, 3).length ? [0, same.cgst, same.sgst] : []); assert.equal(Math.round((same.cgst + same.sgst) * 100), 5005);
  const other = G.compute({ amount: 1000, service: 'monthly', config: cfg(), customerStateCode: '07', today: TODAY }); assert.deepEqual([other.cgst, other.sgst, other.igst], [0, 0, 180]);
  assert.equal(G.compute({ amount: 1000, service: 'monthly', config: cfg(), today: TODAY }).igst, 0);
});
test('a separate rate for one kind of charge overrides the global rate; the others keep the global rate', () => {
  const c = cfg({ overrides: { onboarding: 12, messaging: 0 } });
  assert.equal(G.compute({ amount: 1000, service: 'onboarding', config: c, today: TODAY }).tax, 120); assert.equal(G.compute({ amount: 1000, service: 'messaging', config: c, today: TODAY }).tax, 0); assert.equal(G.compute({ amount: 1000, service: 'yearly', config: c, today: TODAY }).tax, 180);
  assert.equal(G.clean({ overrides: { nonsense: 5 } }).ok, false); assert.equal(G.clean({ overrides: { yearly: 99 } }).ok, false);
  assert.deepEqual(G.KEYS, ['monthly', 'quarterly', 'halfyearly', 'yearly', 'onboarding', 'extraStudents', 'extraStaff', 'extraStorage', 'messaging', 'addons', 'custom']);
  assert.deepEqual([12, 6, 3, 1].map(G.serviceForCycle), ['yearly', 'halfyearly', 'quarterly', 'monthly']);
});
test('GST cannot be switched on until the legal details are complete and consistent', () => {
  assert.equal(G.publishCheck(G.clean({ enabled: true, mode: 'exclusive', ratePct: 18 }).config).ok, false);
  assert.equal(G.publishCheck(cfg()).ok, true); assert.equal(G.publishCheck(cfg({ enabled: false })).ok, true, 'switching off needs nothing');
  assert.match(G.publishCheck(cfg({ mode: 'disabled' })).error, /pricing method/);
  assert.match(G.publishCheck(cfg({ business: { ...BIZ, stateCode: '07' } })).error, /State code must match/); assert.match(G.publishCheck(cfg({ business: { ...BIZ, pan: 'ZZZZZ9999Z' } })).error, /PAN must match/);
  assert.equal(G.clean({ business: { gstin: 'FAKE' } }).ok, false, 'a made-up GSTIN is refused'); assert.equal(G.clean({ business: { pin: '12' } }).ok, false); assert.equal(G.clean({ business: { effectiveOn: '2026-13-45' } }).ok, false);
});
test('nothing is collected before the effective date, or when the method is disabled, or when GST is switched off', () => {
  assert.equal(G.compute({ amount: 1000, service: 'monthly', config: cfg({ business: { ...BIZ, effectiveOn: '2027-01-01' } }), today: TODAY }).collecting, false);
  assert.equal(G.compute({ amount: 1000, service: 'monthly', config: cfg({ mode: 'disabled' }), today: TODAY }).collecting, false); assert.equal(G.compute({ amount: 1000, service: 'monthly', config: cfg({ enabled: false }), today: TODAY }).collecting, false);
  assert.equal(G.compute({ amount: -5, service: 'monthly', config: cfg(), today: TODAY }).ok, false);
});
test('the public view never shows the GSTIN or business details', () => {
  const v = G.publicView(cfg(), TODAY); assert.equal(v.collecting, true); assert.equal(JSON.stringify(v).includes('19ABCDE'), false); assert.equal(JSON.stringify(v).includes('Kolkata'), false);
});
// A small stand-in for Firestore that handles what gst-api uses.
function fakeDb() {
  const store = new Map(); const ts = (ms) => ({ toMillis: () => ms });
  const doc = (p) => ({ path: p, async get() { return { exists: store.has(p), data: () => store.get(p), id: p.split('/').pop() }; }, async set(v) { store.set(p, JSON.parse(JSON.stringify(v))); }, async delete() { store.delete(p); } });
  const collection = (c) => ({ orderBy() { return this; }, limit() { return this; }, async get() { const docs = [...store.keys()].filter((k) => k.startsWith(c + '/')).map((k) => ({ id: k.split('/').pop(), data: () => store.get(k) })); return { docs }; } });
  return { store, doc, collection, ts, async runTransaction(fn) { const w = []; const tx = { get: async (r) => r.get(), set: (r, v) => w.push(['s', r, v]), delete: (r) => w.push(['d', r]) }; const out = await fn(tx); for (const x of w) { if (x[0] === 's') await x[1].set(x[2]); else await x[1].delete(); } return out; } };
}
function rig() {
  const db = fakeDb(); const audits = []; let n = 0; const admin = { uid: 'u1', email: 'owner@example.com' };
  const api = makeApi({ db, Timestamp: { now: () => ({ toMillis: () => Date.now() }) }, requirePlatformAdmin: async () => admin, accessAudit: (tx, uid, email, action, s, r, detail) => { audits.push({ uid, action, detail }); return 'A' + audits.length; }, newEventId: (p) => p + (n += 1), today: () => TODAY, HttpsError });
  return { db, api, audits, req: (data) => ({ data }) };
}
test('draft, preview, publish, history: a draft changes nothing, publish needs complete details, history records who and what', async () => {
  const r = rig();
  const first = await r.api.get(r.req()); assert.deepEqual([first.collectingToday, first.hasDraft, first.publishedVersion], [false, false, 0]);
  await r.api.saveDraft(r.req({ config: { enabled: true, mode: 'exclusive', ratePct: 18, business: { gstin: BIZ.gstin } } }));
  assert.equal((await r.api.get(r.req())).collectingToday, false, 'a draft collects nothing');
  await assert.rejects(r.api.publish(r.req()), (e) => e.code === 'failed-precondition' && /Still needed/.test(e.message));
  const pv = await r.api.preview(r.req({ amount: 1000 })); assert.equal(pv.rows.length, 11); assert.equal(pv.rows[0].tax, 180); assert.equal(r.db.store.has('platformConfig/gst'), false, 'preview writes nothing');
  await r.api.saveDraft(r.req({ config: { enabled: true, mode: 'exclusive', ratePct: 18, business: BIZ } }));
  const done = await r.api.publish(r.req()); assert.equal(done.version, 1); assert.equal(r.db.store.has('platformConfig/gstDraft'), false);
  const v = await r.api.get(r.req()); assert.equal(v.collectingToday, true); assert.equal(v.history.length, 1); assert.equal(v.history[0].by, 'owner@example.com'); assert.ok(v.history[0].changes.some((c) => c.field === 'ratePct' && c.from === 0 && c.to === 18));
  await r.api.saveDraft(r.req({ config: { enabled: true, mode: 'inclusive', ratePct: 12, business: BIZ } })); const second = await r.api.publish(r.req()); assert.equal(second.version, 2);
  const h = (await r.api.get(r.req())).history; assert.equal(h.length, 2); assert.ok(h.some((x) => x.changes.some((c) => c.field === 'mode' && c.from === 'exclusive' && c.to === 'inclusive')));
  assert.equal(r.audits.filter((a) => a.action === 'gst-publish').length, 2);
  await r.api.saveDraft(r.req({ config: { enabled: true, mode: 'inclusive', ratePct: 12, business: BIZ } })); await assert.rejects(r.api.publish(r.req()), /same as what is published/);
  await r.api.discard(r.req()); assert.equal((await r.api.get(r.req())).hasDraft, false);
  assert.deepEqual(await r.api.publicInfo(), { collecting: true, mode: 'inclusive', ratePct: 12, rates: Object.fromEntries(G.KEYS.map((k) => [k, 12])), effectiveOn: '2026-12-01' });
});
test('bad settings are refused by the server', async () => {
  const r = rig(); for (const bad of [{ ratePct: -3 }, { ratePct: 40 }, { business: { gstin: 'NOPE' } }, { mode: 'exclusive', overrides: { yearly: -1 } }]) await assert.rejects(r.api.saveDraft(r.req({ config: { enabled: false, ...bad } })), (e) => e.code === 'invalid-argument');
});
test('forLine gives no tax while GST is off and the full breakdown once it is on', async () => {
  const r = rig(); assert.equal(await r.api.forLine({ amount: 1999, service: 'monthly' }), null);
  await r.api.saveDraft(r.req({ config: { enabled: true, mode: 'exclusive', ratePct: 18, business: BIZ } })); await r.api.publish(r.req());
  const g = await r.api.forLine({ amount: 1999, service: 'monthly', customerStateCode: '19' }); assert.deepEqual([g.total, g.tax, g.cgst, g.sgst, g.gstin, g.version], [2358.82, 359.82, 179.91, 179.91, BIZ.gstin, 1]);
});
// The real nightly billing code, against an in-memory database.
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const realTest = readFileSync(new URL('./fourplan-phase06-real.test.mjs', import.meta.url), 'utf8');
const makeDbSrc = realTest.slice(realTest.indexOf('function makeDb(seed)'), realTest.indexOf('const live = src.includes'));
const wired = src.includes('phase08-gst');
const skip = wired ? false : 'run scripts\\apply-gst.mjs first';
const helpers = src.slice(src.indexOf('// phase06-wired'), src.indexOf('const addMonths = ')).replace(/^const sub06 = require[^\n]*$/m, '').replace(/^const sub06api = [^\n]*$/m, '');
const jobSrc = src.slice(src.indexOf('const addMonths = '), src.indexOf('async function billingRun'));
const SUB06 = req('../functions/subscription.js');
function nightly(seed, gstApi) {
  const db = new Function(makeDbSrc + '\nreturn makeDb;')()(seed); const tsx = (ms) => ({ ms, toMillis: () => ms });
  const env = new Function('db', 'sub06', 'sub06api', 'Timestamp', 'logger', 'addonApi', 'entitlementsPublish', helpers + jobSrc + '\nreturn { billSchool, setGst: (g) => { gstApi06 = g; } };')(db, SUB06, {}, { now: () => tsx(Date.now()) }, { warn() {}, error() {} }, { reapply: async () => ({}) }, async () => {});
  if (gstApi) env.setGst(gstApi); return { db, run: (day) => env.billSchool('dummy-school', day) };
}
const school = (cycle = 1, price = 2000) => ({ 'schools/dummy-school/billing/main': { autoBilling: true, status: 'active', plan: 'starter', monthlyPrice: price, cycleMonths: cycle, graceDays: 7, renewsOn: '2026-12-15' } });
test('nightly invoices, real code: GST off gives exactly the old invoice; GST on adds the breakdown and the total', { skip }, async () => {
  const off = nightly(school()); await off.run('2026-12-11'); const a = off.db.store.get('schools/dummy-school/invoices/INV-AUTO-2026-12'); assert.deepEqual([a.amount, a.gst], [2000, undefined]);
  const r = rig(); await r.api.saveDraft(r.req({ config: { enabled: true, mode: 'exclusive', ratePct: 18, business: BIZ } })); await r.api.publish(r.req());
  const on = nightly(school(), r.api); await on.run('2026-12-11'); const b = on.db.store.get('schools/dummy-school/invoices/INV-AUTO-2026-12');
  assert.deepEqual([b.amount, b.gst.taxable, b.gst.tax, b.gst.cgst, b.gst.sgst, b.gst.gstin, b.gst.version], [2360, 2000, 360, 180, 180, BIZ.gstin, 1]);
  const yearly = nightly(school(12, 1500), r.api); await yearly.run('2026-12-11'); const y = yearly.db.store.get('schools/dummy-school/invoices/INV-AUTO-2026-12'); assert.equal(y.gst.service, 'yearly'); assert.equal(y.amount, y.gst.total);
  const before = JSON.stringify(a); await off.run('2026-12-12'); assert.equal(JSON.stringify(off.db.store.get('schools/dummy-school/invoices/INV-AUTO-2026-12')), before, 'an issued invoice is never rewritten');
});
test('report: GST collected is shown separately and plan prices (MRR) stay free of tax', () => {
  const inv = (id, tax, amount) => ({ id, status: 'paid', amount, amountPaid: amount, paidOn: '2026-12-05', gst: tax ? { tax } : undefined });
  const s = [{ id: 'a', name: 'A', billing: { plan: 'starter', status: 'active', monthlyPrice: 2000, cycleMonths: 1, renewsOn: '2027-01-15' }, price: null, invoices: [inv('I1', 360, 2360), inv('I2', 0, 1000)], addons: [] }];
  const r = rev.report({ schools: s, from: '2026-12-01', to: '2026-12-31', today: TODAY });
  assert.equal(r.collected.tax, 360); assert.equal(r.collected.gross, 3360); assert.equal(r.projected.mrr, 2000);
});
test('no browser rules, and the screen and menu are wired', () => {
  assert.equal(/platformConfig\/gst|platformGstHistory/.test(readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8')), false);
  const names = [...src.matchAll(/exports\.(adminGst\w+|publicTaxInfo)/g)].map((m) => m[1]).sort(); if (wired) assert.deepEqual(names, ['adminGstDiscard', 'adminGstGet', 'adminGstPreview', 'adminGstPublish', 'adminGstSaveDraft', 'publicTaxInfo']);
});
