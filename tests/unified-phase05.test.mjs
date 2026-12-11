import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { normalizePolicy, monthFactor, scaled, allocateCurrentFirst, installmentStatus, makeFeeCentre } = require('../functions/fee-centre.js');
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const TODAY = '2026-12-11';
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
function fake() {
  const store = new Map(); let seq = 0;
  const clone = (o) => (o && typeof o === 'object' && typeof o.toMillis !== 'function' ? (Array.isArray(o) ? o.map(clone) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)]))) : o);
  const snap = (p) => ({ exists: store.has(p), id: p.split('/').at(-1), ref: ref(p), data: () => (store.has(p) ? store.get(p) : undefined) });
  const ref = (p) => ({ path: p, id: p.split('/').at(-1), get: async () => snap(p), set: async (d) => { store.set(p, clone(d)); }, create: async (d) => { if (store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } store.set(p, clone(d)); }, update: async (d) => { Object.assign(store.get(p), clone(d)); } });
  const query = (col, f = [], lim = 1e9) => ({ where: (a, op, v) => query(col, [...f, [a, op, v]], lim), limit: (n) => query(col, f, n), get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/')).filter((p) => f.every(([a, op, v]) => op === '==' ? store.get(p)[a] === v : op === '>' ? store.get(p)[a] > v : true)).slice(0, lim).map(snap) }) });
  const db = { doc: ref, collection: query, runTransaction: async (fn) => { const ops = []; const tx = { get: async (r) => snap(r.path), create: (r, d) => ops.push(['c', r.path, d]), update: (r, d) => ops.push(['u', r.path, d]) }; await fn(tx);
    for (const [t, p] of ops) if (t === 'c' && store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } for (const [t, p, d] of ops) { if (t === 'c') store.set(p, clone(d)); else Object.assign(store.get(p), clone(d)); } } };
  return { db, store, id: (p) => p + '-' + String(++seq).padStart(6, '0') };
}
function applyRelief(charge, type, amountPaise) { const balance = charge.amountPaise - charge.paidPaise; if (balance <= 0) return { error: 'Nothing is due on this charge.' }; const take = type === 'waiver' && !amountPaise ? balance : amountPaise; if (!take || take > balance) return { error: 'That is more than the balance due.' };
  return { taken: take, amountPaise: charge.amountPaise - take, balancePaise: balance - take, originalAmountPaise: charge.originalAmountPaise ?? charge.amountPaise, discountPaise: (charge.discountPaise || 0) + (type === 'discount' ? take : 0), waivedPaise: (charge.waivedPaise || 0) + (type === 'waiver' ? take : 0) }; }
function setup() {
  const f = fake(); f.store.set('institutions/t1', { currentSessionId: 'SS-NEW1' });
  f.store.set('institutions/t1/sessions/SS-OLD1', { name: '2026', startDate: '2026-01-01', endDate: '2026-12-31', status: 'open' }); f.store.set('institutions/t1/sessions/SS-NEW1', { name: '2027', startDate: '2027-01-01', endDate: '2027-12-31', status: 'open' });
  f.store.set('institutions/t1/students/ST-AAA111', { name: 'Asha', className: 'Class 5', status: 'active', monthlyFeePaise: 80000, monthlyDiscountPaise: 0, advancePaise: 0 }); f.store.set('institutions/t1/students/ST-BBB222', { name: 'Bela', className: 'Class 6', status: 'active', monthlyFeePaise: 90000, advancePaise: 0 });
  const ch = (id, student, cycle, amt, paid, extra = {}) => f.store.set('institutions/t1/feeCharges/' + id, { studentId: student, cycle, kind: 'monthly', dueDate: cycle + '-05', amountPaise: amt, originalAmountPaise: amt, discountPaise: 0, paidPaise: paid, balancePaise: amt - paid, ...extra });
  ch('ST-AAA111_2026-10', 'ST-AAA111', '2026-10', 80000, 80000); ch('ST-AAA111_2026-11', 'ST-AAA111', '2026-11', 80000, 20000); ch('ST-AAA111_2026-12', 'ST-AAA111', '2026-12', 80000, 0); ch('ST-AAA111_2027-01', 'ST-AAA111', '2027-01', 80000, 0); ch('ST-BBB222_2026-12', 'ST-BBB222', '2026-12', 90000, 0);
  let used = 0; const api = makeFeeCentre({ db: f.db, HttpsError, Timestamp: { now: () => ({ toMillis: () => 9 }) }, text, validDate: (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s, todayIST: () => TODAY, newId: f.id, studentIdRe: /^ST-[A-Z0-9]{6,20}$/, applyRelief, useAdvance: async () => { used++; } });
  const ctx = { uid: 'u1', tenantId: 't1', get inst() { return f.store.get('institutions/t1'); }, ref: f.db.doc('institutions/t1'), doc: (p) => f.db.doc('institutions/t1/' + p), col: (p) => f.db.collection('institutions/t1/' + p) };
  return { ...f, api, ctx, used: () => used, ch: (id) => f.store.get('institutions/t1/feeCharges/' + id) };
}
const F = (n) => `${n.num}/${n.den}${n.skip ? ' skip' : ''}`;

test('048 partial month: joining mid-month under full, prorate, half and skip', () => {
  const s = { joiningDate: '2026-12-21' }; // December has 31 days; joins on the 21st
  assert.equal(F(monthFactor({ partialMonth: 'full' }, s, '2026-12')), '31/31'); assert.equal(F(monthFactor({ partialMonth: 'prorate' }, s, '2026-12')), '11/31');
  assert.equal(F(monthFactor({ partialMonth: 'half', halfAfterDay: 15 }, s, '2026-12')), '31/62'); assert.equal(F(monthFactor({ partialMonth: 'half', halfAfterDay: 25 }, s, '2026-12')), '31/31');
  assert.equal(monthFactor({ partialMonth: 'skip', halfAfterDay: 15 }, s, '2026-12').skip, true); assert.equal(F(monthFactor({ partialMonth: 'prorate' }, s, '2027-01')), '31/31');
  assert.equal(scaled(80000, { num: 11, den: 31 }), 28387); assert.equal(scaled(80000, { num: 31, den: 62 }), 40000);
  assert.equal(F(monthFactor({ partialMonth: 'prorate' }, { joiningDate: '2026-12-21', feeStartCycle: '2027-01' }, '2026-12')), '31/31'); // fee starts later, so no partial month here
});
test('045/046 pause boundaries: paused days are not billed, the resume day is, keep bills in full, whole-month pause bills nothing', () => {
  const s = { joiningDate: '2026-01-01', inactivePeriods: [{ from: '2026-12-10', to: '2026-12-20', kind: 'paused' }] };
  assert.equal(F(monthFactor({ pauseFee: 'suspend' }, s, '2026-12')), '21/31'); assert.equal(F(monthFactor({ pauseFee: 'keep' }, s, '2026-12')), '31/31');
  assert.equal(F(monthFactor({}, { inactivePeriods: [{ from: '2026-12-01', to: '2026-12-02' }] }, '2026-12')), '30/31');
  const open = { inactivePeriods: [{ from: '2026-11-15', to: null, kind: 'paused' }] }; assert.equal(monthFactor({}, open, '2026-12').skip, true); assert.equal(F(monthFactor({}, open, '2026-11')), '14/30');
  const back = { inactivePeriods: [{ from: '2026-11-15', to: '2026-12-01', kind: 'paused' }] }; assert.equal(F(monthFactor({}, back, '2026-12')), '31/31');
});
test('policy defaults and cleaning; a policy change never touches existing charges (047)', async () => {
  assert.deepEqual(normalizePolicy(undefined), { partialMonth: 'full', halfAfterDay: 15, pauseFee: 'suspend', allocation: 'oldest' }); assert.equal(normalizePolicy({ partialMonth: 'bad', halfAfterDay: 99, allocation: 'current' }).allocation, 'current');
  const t = setup(); const before = JSON.stringify([...t.store.entries()].filter(([k]) => k.includes('/feeCharges/'))); const r = await t.api.policySave(t.ctx, { partialMonth: 'prorate', pauseFee: 'keep', allocation: 'current' }); assert.equal(r.policy.partialMonth, 'prorate');
  assert.equal(JSON.stringify([...t.store.entries()].filter(([k]) => k.includes('/feeCharges/'))), before); assert.equal((await t.api.policyGet(t.ctx)).policy.pauseFee, 'keep'); assert.ok([...t.store.values()].some((v) => v.action === 'fee-policy-changed'));
});
test('054 allocation: current-first pays this month, then old dues oldest-first; oldest-first is the other way; extra is advance', () => {
  const cs = [{ id: 'a', cycle: '2026-10', dueDate: '2026-10-05', amountPaise: 100, paidPaise: 0 }, { id: 'b', cycle: '2026-11', dueDate: '2026-11-05', amountPaise: 100, paidPaise: 0 }, { id: 'c', cycle: '2026-12', dueDate: '2026-12-05', amountPaise: 100, paidPaise: 0 }, { id: 'd', cycle: '2027-01', dueDate: '2027-01-05', amountPaise: 100, paidPaise: 0 }];
  assert.deepEqual(allocateCurrentFirst(cs, 150, '2026-12').allocations, [{ chargeId: 'c', amountPaise: 100 }, { chargeId: 'a', amountPaise: 50 }]);
  assert.deepEqual(allocateCurrentFirst(cs, 450, '2026-12').allocations.map((x) => x.chargeId), ['c', 'a', 'b', 'd']); assert.equal(allocateCurrentFirst(cs, 450, '2026-12').advancePaise, 50); assert.ok(allocateCurrentFirst(cs, 0, '2026-12').error);
});
test('043 opening balance: a receivable tied to a session, once per student and session, retry-safe, audited', async () => {
  const t = setup(); const r = await t.api.openingAdd(t.ctx, { studentId: 'ST-BBB222', sessionId: 'SS-OLD1', amount: '1500', note: 'Carried from old register' }); assert.equal(r.duplicate, false);
  const c = t.store.get('institutions/t1/feeCharges/' + r.chargeId); assert.deepEqual([c.kind, c.amountPaise, c.paidPaise, c.balancePaise, c.cycle, c.sessionId], ['opening', 150000, 0, 150000, '2026-12', 'SS-OLD1']);
  const again = await t.api.openingAdd(t.ctx, { studentId: 'ST-BBB222', sessionId: 'SS-OLD1', amount: '9999' }); assert.equal(again.duplicate, true); assert.equal(t.store.get('institutions/t1/feeCharges/' + r.chargeId).amountPaise, 150000);
  assert.ok([...t.store.values()].some((v) => v.action === 'opening-balance-added')); assert.ok([...t.store.values()].some((v) => v.kind === 'opening-balance'));
  await assert.rejects(() => t.api.openingAdd(t.ctx, { studentId: 'ST-BBB222', amount: '0' }), /amount owed/); await assert.rejects(() => t.api.openingAdd(t.ctx, { studentId: 'ST-BBB222', sessionId: 'SS-NOPE', amount: '5' }), /sessions/);
  const noSession = await t.api.openingAdd(t.ctx, { studentId: 'ST-AAA111', amount: '200', asOf: '2026-06-30' }); assert.equal(t.store.get('institutions/t1/feeCharges/' + noSession.chargeId).cycle, '2026-06');
});
test('044 previous dues: only what is owed from before the current session, by student and by session, nothing from the current session', async () => {
  const t = setup(); await t.api.openingAdd(t.ctx, { studentId: 'ST-BBB222', sessionId: 'SS-OLD1', amount: '100' }); const r = await t.api.previousDues(t.ctx);
  assert.equal(r.before, '2027-01'); assert.equal(r.items[0].studentId, 'ST-AAA111'); assert.equal(r.items[0].outstandingPaise, 60000 + 80000); assert.equal(r.items[0].sessions['2026'], 140000); assert.equal(r.items[0].name, 'Asha');
  assert.equal(r.items.find((x) => x.studentId === 'ST-BBB222').outstandingPaise, 90000 + 10000); assert.equal(r.totalPaise, 140000 + 100000); assert.ok(!r.items[0].charges.some((c) => c.cycle >= '2027-01'));
});
test('051 student discount: capped by the fee, future charges only, recorded; 052 relief needs a reason and cannot exceed the balance', async () => {
  const t = setup(); await t.api.discountSet(t.ctx, { studentId: 'ST-AAA111', amount: '200', reason: 'Sibling' }); assert.equal(t.store.get('institutions/t1/students/ST-AAA111').monthlyDiscountPaise, 20000); assert.equal(t.ch('ST-AAA111_2026-12').amountPaise, 80000);
  await assert.rejects(() => t.api.discountSet(t.ctx, { studentId: 'ST-AAA111', amount: '900' }), /more than the monthly fee/); await t.api.discountSet(t.ctx, { studentId: 'ST-AAA111', amount: '0' }); assert.equal(t.store.get('institutions/t1/students/ST-AAA111').monthlyDiscountPaise, 0);
  await assert.rejects(() => t.api.relief(t.ctx, { chargeId: 'ST-AAA111_2026-12', type: 'waiver', reason: 'no' }), /at least 5/); await assert.rejects(() => t.api.relief(t.ctx, { chargeId: 'ST-AAA111_2026-12', type: 'discount', amount: '9000', reason: 'too much' }), /more than the balance/);
  await t.api.relief(t.ctx, { chargeId: 'ST-AAA111_2026-12', type: 'discount', amount: '100', reason: 'Fee concession' }); assert.deepEqual([t.ch('ST-AAA111_2026-12').amountPaise, t.ch('ST-AAA111_2026-12').discountPaise, t.ch('ST-AAA111_2026-12').originalAmountPaise], [70000, 10000, 80000]);
  await t.api.relief(t.ctx, { chargeId: 'ST-AAA111_2026-11', type: 'waiver', reason: 'Hardship waiver' }); assert.equal(t.ch('ST-AAA111_2026-11').balancePaise, 0); assert.equal(t.ch('ST-AAA111_2026-11').waivedPaise, 60000); assert.equal(t.ch('ST-AAA111_2026-11').paidPaise, 20000);
});
test('050 installments: parts must add up and be in date order; payments fill them first to last; replace and cancel', async () => {
  const t = setup(); const parts = (a) => a.map(([d, amount]) => ({ dueDate: d, amount }));
  await assert.rejects(() => t.api.installmentSave(t.ctx, { chargeId: 'ST-AAA111_2026-11', parts: parts([['2026-12-01', '300'], ['2027-01-01', '400']]) }), /add up to 700 rupees but the charge is 800/);
  await assert.rejects(() => t.api.installmentSave(t.ctx, { chargeId: 'ST-AAA111_2026-11', parts: parts([['2027-01-01', '400'], ['2026-12-01', '400']]) }), /in order/); await assert.rejects(() => t.api.installmentSave(t.ctx, { chargeId: 'ST-AAA111_2026-11', parts: parts([['2027-01-01', '800']]) }), /2 to 12/);
  await t.api.installmentSave(t.ctx, { chargeId: 'ST-AAA111_2026-11', parts: parts([['2026-12-01', '300'], ['2026-12-31', '300'], ['2027-02-01', '200']]) });
  const l = (await t.api.installmentList(t.ctx, { studentId: 'ST-AAA111' })).items[0]; assert.deepEqual(l.parts.map((x) => [x.paidPaise, x.status]), [[20000, 'overdue'], [0, 'upcoming'], [0, 'upcoming']].map(([p, s], i) => (i === 0 ? [20000, 'overdue'] : [p, s])));
  assert.deepEqual(installmentStatus([{ dueDate: '2026-12-01', amountPaise: 100 }, { dueDate: '2027-01-01', amountPaise: 100 }], 150, TODAY).map((x) => x.status), ['paid', 'partial']);
  await t.api.installmentSave(t.ctx, { chargeId: 'ST-AAA111_2026-11', cancel: true }); assert.equal((await t.api.installmentList(t.ctx, { studentId: 'ST-AAA111' })).items.length, 0);
});
test('053/055 statement: totals, by session, payments and a full adjustment history', async () => {
  const t = setup(); await t.api.relief(t.ctx, { chargeId: 'ST-AAA111_2026-12', type: 'discount', amount: '100', reason: 'Fee concession' }); await t.api.discountSet(t.ctx, { studentId: 'ST-AAA111', amount: '100' }); await t.api.openingAdd(t.ctx, { studentId: 'ST-AAA111', sessionId: 'SS-OLD1', amount: '50' });
  t.store.set('institutions/t1/payments/P-1', { studentId: 'ST-AAA111', amountPaise: 80000, method: 'cash', paidOn: '2026-10-05', status: 'posted', receiptNo: 'R-1', allocations: [] });
  const s = await t.api.statement(t.ctx, { studentId: 'ST-AAA111' });
  assert.deepEqual([s.totals.originalPaise, s.totals.discountPaise, s.totals.billedPaise, s.totals.paidPaise, s.totals.outstandingPaise], [325000, 10000, 315000, 100000, 215000]); assert.equal(s.totals.otherAdjustmentPaise, 0);
  const g = Object.fromEntries(s.sessions.map((x) => [x.name, x])); assert.deepEqual([g['2026'].billedPaise, g['2026'].paidPaise, g['2026'].outstandingPaise, g['2027'].outstandingPaise], [235000, 100000, 135000, 80000]);
  assert.equal(s.payments.length, 1); assert.deepEqual(s.adjustments.map((x) => x.kind).sort(), ['discount', 'discount-set', 'opening-balance']); assert.equal(s.student.name, 'Asha');
});
test('files: Fee Centre screen exists and uses no pop-up boxes', () => {
  const u = fs.readFileSync(new URL('../public/fee-centre-ui.mjs', import.meta.url), 'utf8');
  assert.ok(!/window\.(confirm|prompt|alert)/.test(u)); assert.ok(!/innerHTML/.test(u)); for (const n of ['tuitionPreviousDues', 'tuitionStatement', 'tuitionOpeningBalanceAdd', 'tuitionInstallmentSave', 'tuitionFeeRelief', 'tuitionFeePolicySave', 'tuitionDiscountSet', 'tuitionPaymentRecord']) assert.match(u, new RegExp(n));
});
