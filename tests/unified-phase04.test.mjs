import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { makePromotion, feePlanWith } = require('../functions/promotion.js');
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const TODAY = '2026-12-11';
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const INC = (n) => ({ __inc: n });
function fake() {
  const store = new Map(); let seq = 0;
  const clone = (o) => (o && typeof o === 'object' && typeof o.toMillis !== 'function' && !o.__inc ? (Array.isArray(o) ? o.map(clone) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)]))) : o);
  const setPath = (obj, path, v) => { const ks = path.split('.'); let o = obj; for (const k of ks.slice(0, -1)) o = (o[k] ||= {}); const last = ks.at(-1); o[last] = v && v.__inc !== undefined ? (o[last] || 0) + v.__inc : clone(v); };
  const snap = (p) => ({ exists: store.has(p), id: p.split('/').at(-1), ref: ref(p), data: () => (store.has(p) ? store.get(p) : undefined) });
  const ref = (p) => ({ path: p, id: p.split('/').at(-1), get: async () => snap(p), create: async (d) => { if (store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } store.set(p, clone(d)); }, update: async (d) => { for (const [k, v] of Object.entries(d)) setPath(store.get(p), k, v); } });
  const query = (col, f = [], lim = 1e9) => ({ where: (a, op, v) => query(col, [...f, [a, op, v]], lim), limit: (n) => query(col, f, n), get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/')).filter((p) => f.every(([a, , v]) => store.get(p)[a] === v)).slice(0, lim).map(snap) }) });
  const db = { doc: ref, collection: query, runTransaction: async (fn) => { const ops = []; const tx = { get: async (r) => snap(r.path), create: (r, d) => ops.push(['c', r.path, d]), update: (r, d) => ops.push(['u', r.path, d]) };
    await fn(tx); for (const [t, p] of ops) if (t === 'c' && store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } for (const [t, p, d] of ops) { if (t === 'c') store.set(p, clone(d)); else for (const [k, v] of Object.entries(d)) setPath(store.get(p), k, v); } } };
  return { db, store, id: (p) => p + '-' + String(++seq).padStart(6, '0') };
}
function setup() {
  const f = fake(); const T = 't1';
  f.store.set('institutions/t1', { currentSessionId: 'SS-OLD1', limits: { activeStudents: 10 }, usage: { activeStudents: 5 }, profile: { classFees: { 'Class 6': 90000, 'Class 7': 100000 } } });
  f.store.set('institutions/t1/sessions/SS-OLD1', { name: '2026', startDate: '2026-01-01', endDate: '2026-12-31', status: 'open' });
  f.store.set('institutions/t1/sessions/SS-NEW1', { name: '2027', startDate: '2027-01-01', endDate: '2027-12-31', status: 'open' });
  f.store.set('institutions/t1/sessions/SS-SHUT', { name: '2028', startDate: '2028-01-01', endDate: '2028-12-31', status: 'closed' });
  f.store.set('institutions/t1/batches/BT-AAAAAA', { name: 'Six A', status: 'active', feePaise: 95000 }); f.store.set('institutions/t1/batches/BT-BBBBBB', { name: 'Six B', status: 'active', feePaise: 0 });
  const add = (id, name, cls, fee = 80000, extra = {}) => f.store.set('institutions/t1/students/' + id, { name, className: cls, batchId: 'BT-AAAAAA', subjects: ['Maths'], subject: 'Maths', monthlyFeePaise: fee, dueDay: 5, status: 'active', feePlan: [{ from: '2026-01', monthlyFeePaise: fee, dueDay: 5 }], ...extra });
  add('ST-AAA111', 'Asha', 'Class 5'); add('ST-BBB222', 'Bela', 'Class 5'); add('ST-CCC333', 'Chet', 'Class 7'); add('ST-DDD444', 'Dev', 'Class 5', 80000, { status: 'archived' });
  f.store.set('institutions/t1/feeCharges/ST-AAA111_2026-12', { studentId: 'ST-AAA111', cycle: '2026-12', kind: 'monthly', amountPaise: 80000, paidPaise: 20000, balancePaise: 60000 });
  const api = makePromotion({ db: f.db, HttpsError, Timestamp: { now: () => ({ toMillis: () => 5 }) }, FieldValue: { increment: INC }, text, todayIST: () => TODAY, newId: f.id, studentIdRe: /^ST-[A-Z0-9]{6,20}$/ });
  const ctx = { uid: 'u1', tenantId: T, get inst() { return f.store.get('institutions/t1'); }, ref: f.db.doc('institutions/t1'), doc: (p) => f.db.doc('institutions/t1/' + p), col: (p) => f.db.collection('institutions/t1/' + p) };
  return { ...f, api, ctx, st: (id) => f.store.get('institutions/t1/students/' + id) };
}
const P = { fromSessionId: 'SS-OLD1', toSessionId: 'SS-NEW1', kind: 'promote', toClass: 'Class 6' };

test('033 individual promotion: class, new-session enrollment, class fee from new session, dues untouched, previous enrollment kept', async () => {
  const t = setup(); const pre = await t.api.preview(t.ctx, { ...P, studentIds: ['ST-AAA111'] });
  assert.equal(pre.willChange, 1); assert.equal(pre.rows[0].toFeePaise, 90000); assert.equal(pre.rows[0].feeFrom, '2027-01'); assert.equal(pre.outstandingPaise, 60000);
  assert.equal(t.st('ST-AAA111').className, 'Class 5'); // preview writes nothing
  const r = await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] }); assert.equal(r.done, 1);
  const s = t.st('ST-AAA111'); assert.equal(s.className, 'Class 6'); assert.equal(s.monthlyFeePaise, 80000); assert.deepEqual(s.feePlan.map((p) => p.from + ':' + p.monthlyFeePaise), ['2026-01:80000', '2027-01:90000']);
  assert.equal(t.store.get('institutions/t1/feeCharges/ST-AAA111_2026-12').balancePaise, 60000);
  assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-NEW1_ST-AAA111').className, 'Class 6'); assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-OLD1_ST-AAA111').outcome, 'promoted');
  assert.ok([...t.store.values()].some((v) => v.action === 'promotion-promote'));
});
test('duplicate promotion on retry is refused, not repeated', async () => {
  const t = setup(); await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] });
  const again = await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] }); assert.equal(again.done, 0); assert.match(again.skipped[0].reason, /Already decided/);
  assert.equal([...t.store.keys()].filter((k) => k.includes('/promotions/')).length, 1);
});
test('034/035 bulk and entire class; archived students are left out', async () => {
  const t = setup(); const a = await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111', 'ST-BBB222', 'ST-DDD444'] }); assert.equal(a.done, 2);
  const t2 = setup(); const b = await t2.api.apply(t2.ctx, { ...P, className: 'Class 5' }); assert.equal(b.done, 2); assert.equal(t2.st('ST-DDD444').className, 'Class 5'); assert.equal(t2.st('ST-CCC333').className, 'Class 7');
});
test('036 repeat: same class and fee, enrolled in the new session', async () => {
  const t = setup(); const r = await t.api.apply(t.ctx, { ...P, kind: 'repeat', toClass: '', studentIds: ['ST-AAA111'] }); assert.equal(r.done, 1);
  assert.equal(t.st('ST-AAA111').className, 'Class 5'); assert.equal(t.st('ST-AAA111').feePlan.length, 1);
  assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-NEW1_ST-AAA111').className, 'Class 5'); assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-OLD1_ST-AAA111').outcome, 'repeated');
});
test('037/038 transfer: class and batch, a whole batch at once, nothing-to-change skipped, fees untouched', async () => {
  const t = setup(); const one = await t.api.transfer(t.ctx, { studentIds: ['ST-AAA111'], toBatchId: 'BT-BBBBBB', toClass: 'Class 5' }); assert.equal(one.done, 1); assert.equal(t.st('ST-AAA111').batchId, 'BT-BBBBBB'); assert.equal(t.st('ST-AAA111').monthlyFeePaise, 80000);
  const none = await t.api.transfer(t.ctx, { studentIds: ['ST-AAA111'], toBatchId: 'BT-BBBBBB' }); assert.equal(none.done, 0); assert.match(none.skipped[0].reason, /Nothing/);
  const wholeBatch = await t.api.transfer(t.ctx, { fromBatchId: 'BT-AAAAAA', toBatchId: 'BT-BBBBBB' }); assert.equal(wholeBatch.done, 2); assert.equal(t.st('ST-CCC333').batchId, 'BT-BBBBBB');
  await assert.rejects(() => t.api.transfer(t.ctx, { studentIds: ['ST-AAA111'] }), /new class, batch or subjects/);
  await assert.rejects(() => t.api.transfer(t.ctx, { studentIds: ['ST-AAA111'], toBatchId: 'BT-NOPE00' }), /active batches/);
});
test('039 subjects can change during promotion and transfer', async () => {
  const t = setup(); await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'], subjects: ['Maths', 'Science'] }); assert.deepEqual(t.st('ST-AAA111').subjects, ['Maths', 'Science']);
  await t.api.transfer(t.ctx, { studentIds: ['ST-BBB222'], subjects: ['English'] }); assert.deepEqual(t.st('ST-BBB222').subjects, ['English']);
  await assert.rejects(() => t.api.preview(t.ctx, { ...P, studentIds: ['ST-AAA111'], subjects: 'Maths' }), /subjects/);
});
test('040 fee setup: auto uses class fee, keep leaves it, custom sets it; closed session refused', async () => {
  const t = setup(); const keep = await t.api.preview(t.ctx, { ...P, studentIds: ['ST-AAA111'], feeMode: 'keep' }); assert.equal(keep.rows[0].toFeePaise, 80000); assert.equal(keep.rows[0].feeFrom, '');
  const cus = await t.api.preview(t.ctx, { ...P, studentIds: ['ST-AAA111'], feeMode: 'custom', fee: '1250.50' }); assert.equal(cus.rows[0].toFeePaise, 125050);
  await assert.rejects(() => t.api.preview(t.ctx, { ...P, studentIds: ['ST-AAA111'], feeMode: 'custom', fee: 'abc' }), /fee in rupees/);
  const bt = await t.api.preview(t.ctx, { ...P, toClass: 'Class 9', toBatchId: 'BT-AAAAAA', studentIds: ['ST-AAA111'] }); assert.equal(bt.rows[0].toFeePaise, 95000);
  await assert.rejects(() => t.api.preview(t.ctx, { ...P, toSessionId: 'SS-SHUT', studentIds: ['ST-AAA111'] }), /closed/);
  assert.deepEqual(feePlanWith({ monthlyFeePaise: 5, dueDay: 3 }, '2027-01', 9, 3).map((p) => p.from), ['0000-00', '2027-01']);
});
test('041 graduation archives the student, frees the seat, and counts show in the centre', async () => {
  const t = setup(); const r = await t.api.apply(t.ctx, { fromSessionId: 'SS-OLD1', kind: 'graduate', studentIds: ['ST-CCC333'] }); assert.equal(r.done, 1);
  assert.equal(t.st('ST-CCC333').status, 'archived'); assert.equal(t.st('ST-CCC333').lifecycleKind, 'graduated'); assert.equal(t.store.get('institutions/t1').usage.activeStudents, 4);
  await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] }); await t.api.apply(t.ctx, { fromSessionId: 'SS-OLD1', kind: 'not-continuing', studentIds: ['ST-BBB222'] });
  const c = await t.api.centre(t.ctx, { fromSessionId: 'SS-OLD1' }); assert.deepEqual([c.eligible, c.promoted, c.graduated, c.notContinuing, c.pending], [3, 1, 1, 1, 0]);
  assert.equal(t.st('ST-BBB222').status, 'active'); assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-NEW1_ST-BBB222'), undefined);
});
test('042 reversal restores the student, keeps the history, needs a reason, allows a redo', async () => {
  const t = setup(); await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] }); const h = (await t.api.history(t.ctx, { studentId: 'ST-AAA111' })).items; assert.equal(h.length, 1);
  await assert.rejects(() => t.api.reverse(t.ctx, { promotionId: h[0].id, reason: 'no' }), /at least 5/);
  const r = await t.api.reverse(t.ctx, { promotionId: h[0].id, reason: 'Promoted by mistake' }); assert.equal(r.ok, true);
  const s = t.st('ST-AAA111'); assert.equal(s.className, 'Class 5'); assert.equal(s.feePlan.length, 1); assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-NEW1_ST-AAA111').status, 'reversed'); assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-OLD1_ST-AAA111').outcome, '');
  const rec = t.store.get('institutions/t1/promotions/' + h[0].id); assert.equal(rec.status, 'reversed'); assert.equal(rec.reversalReason, 'Promoted by mistake');
  await assert.rejects(() => t.api.reverse(t.ctx, { promotionId: h[0].id, reason: 'again please' }), /already reversed/);
  const redo = await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] }); assert.equal(redo.done, 1); assert.equal((await t.api.history(t.ctx, { studentId: 'ST-AAA111' })).items.length, 2);
  assert.equal(t.store.get('institutions/t1/sessionEnrollments/SS-NEW1_ST-AAA111').status, 'enrolled');
});
test('reversal is refused after later changes or payments in the new session; graduation reversal restores the seat', async () => {
  const t = setup(); await t.api.apply(t.ctx, { ...P, studentIds: ['ST-AAA111'] }); const id = (await t.api.history(t.ctx, {})).items[0].id;
  await t.api.transfer(t.ctx, { studentIds: ['ST-AAA111'], toBatchId: 'BT-BBBBBB' }); await assert.rejects(() => t.api.reverse(t.ctx, { promotionId: id, reason: 'undo please' }), /changed after/);
  const t2 = setup(); await t2.api.apply(t2.ctx, { ...P, studentIds: ['ST-AAA111'] }); const id2 = (await t2.api.history(t2.ctx, {})).items[0].id;
  t2.store.set('institutions/t1/feeCharges/ST-AAA111_2027-01', { studentId: 'ST-AAA111', cycle: '2027-01', kind: 'monthly', amountPaise: 90000, paidPaise: 1000, balancePaise: 89000 });
  await assert.rejects(() => t2.api.reverse(t2.ctx, { promotionId: id2, reason: 'undo please' }), /Payments are already recorded/);
  const t3 = setup(); await t3.api.apply(t3.ctx, { fromSessionId: 'SS-OLD1', kind: 'graduate', studentIds: ['ST-CCC333'] }); const id3 = (await t3.api.history(t3.ctx, {})).items[0].id;
  await t3.api.reverse(t3.ctx, { promotionId: id3, reason: 'Wrong student' }); assert.equal(t3.st('ST-CCC333').status, 'active'); assert.equal(t3.store.get('institutions/t1').usage.activeStudents, 5);
});
test('input checks: students or class needed, unknown ids refused', async () => {
  const t = setup(); await assert.rejects(() => t.api.preview(t.ctx, { ...P }), /Choose the students/); await assert.rejects(() => t.api.preview(t.ctx, { ...P, studentIds: ['bad'] }), /Unknown student/);
  await assert.rejects(() => t.api.preview(t.ctx, { ...P, toClass: '', studentIds: ['ST-AAA111'] }), /class to promote into/); await assert.rejects(() => t.api.preview(t.ctx, { ...P, toSessionId: 'SS-OLD1', studentIds: ['ST-AAA111'] }), /different/);
});
test('files: Promotion Centre screen exists and uses no pop-up boxes', () => {
  const u = fs.readFileSync(new URL('../public/promotion-ui.mjs', import.meta.url), 'utf8');
  assert.ok(!/window\.(confirm|prompt|alert)/.test(u)); assert.ok(!/innerHTML/.test(u)); for (const n of ['tuitionPromotionPreview', 'tuitionPromotionApply', 'tuitionPromotionReverse', 'tuitionTransferApply']) assert.match(u, new RegExp(n));
});
