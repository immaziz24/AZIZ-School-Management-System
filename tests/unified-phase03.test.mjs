import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { checkSession, suggestNext, whenOf, makeAcademicSessions } = require('../functions/academic-sessions.js');
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const TODAY = '2026-12-11';

function fake() {
  const store = new Map(); const norm = (p) => p.replace(/^\/+/, ''); let seq = 0;
  class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
  const clone = (o) => (o && typeof o === 'object' && typeof o.toMillis !== 'function' ? (Array.isArray(o) ? o.map(clone) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)]))) : o);
  const snap = (path) => ({ exists: store.has(path), id: path.split('/').at(-1), ref: ref(path), data: () => (store.has(path) ? store.get(path) : undefined) });
  const ref = (path) => { path = norm(path); return { path, id: path.split('/').at(-1), get: async () => snap(path),
    create: async (d) => { if (store.has(path)) throw new Error('exists ' + path); store.set(path, clone(d)); }, update: async (d) => { Object.assign(store.get(path), clone(d)); }, set: async (d) => { store.set(path, clone(d)); } }; };
  const query = (col, f = [], lim = 1e9) => ({ where: (a, op, v) => query(col, [...f, [a, op, v]], lim), limit: (n) => query(col, f, n), get: async () => {
    const docs = [...store.keys()].filter((p) => p.startsWith(norm(col) + '/') && !p.slice(norm(col).length + 1).includes('/')).filter((p) => f.every(([a, op, v]) => { const x = store.get(p)[a]; return op === '==' ? x === v : op === '>=' ? x >= v : op === '<=' ? x <= v : true; })).slice(0, lim).map(snap); return { docs }; } });
  const db = { doc: ref, collection: (c) => query(c), batch: () => { const w = []; return { create: (r, d) => w.push(() => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, clone(d)); }), commit: async () => w.forEach((x) => x()) }; } };
  return { db, store, HttpsError, id: (p) => p + '-' + String(++seq).padStart(6, '0') };
}
function setup(over = {}) {
  const f = fake(); const T = 't1'; f.store.set('institutions/' + T, { ...over });
  for (const [id, cls, st] of [['ST-AAA111', 'Class 5', 'active'], ['ST-BBB222', 'Class 6', 'active'], ['ST-CCC333', 'Class 7', 'inactive']]) f.store.set('institutions/' + T + '/students/' + id, { name: id, className: cls, status: st });
  const api = makeAcademicSessions({ db: f.db, HttpsError: f.HttpsError, Timestamp: { now: () => ({ toMillis: () => 1 }) }, text, validDate, todayIST: () => TODAY, newId: f.id, studentIdRe: /^ST-[A-Z0-9]{6,20}$/ });
  const ctx = { uid: 'u1', tenantId: T, inst: f.store.get('institutions/' + T), ref: f.db.doc('institutions/' + T), doc: (p) => f.db.doc('institutions/' + T + '/' + p), col: (p) => f.db.collection('institutions/' + T + '/' + p) };
  return { ...f, api, ctx, inst: () => f.store.get('institutions/' + T) };
}
const mk = async (t, name, startDate, endDate, extra = {}) => (await t.api.save(t.ctx, { name, startDate, endDate, ...extra })).sessionId;

test('023/024 checkSession: custom dates, any months, name needed, overlap refused', () => {
  const ok = checkSession({ name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' }, [], validDate, text); assert.equal(ok.ok, true);
  assert.ok(checkSession({ name: 'x', startDate: '2026-04-01', endDate: '2027-03-31' }, [], validDate, text).errors.name);
  assert.ok(checkSession({ name: 'A', startDate: '2026-04-01', endDate: '2026-04-01' }, [], validDate, text).errors.name);
  assert.ok(checkSession({ name: 'Year', startDate: '2026-05-01', endDate: '2026-04-01' }, [], validDate, text).errors.endDate);
  assert.ok(checkSession({ name: 'Year', startDate: '2026-01-01', endDate: '2029-01-01' }, [], validDate, text).errors.endDate);
  const other = [{ name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' }];
  assert.match(checkSession({ name: '2026-27', startDate: '2026-12-31', endDate: '2027-12-30' }, other, validDate, text).errors.startDate, /overlap/);
  assert.equal(checkSession({ name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }, other, validDate, text).ok, true);
  assert.ok(checkSession({ name: '2026', startDate: '2027-01-01', endDate: '2027-12-31' }, other, validDate, text).errors.name);
  assert.ok(checkSession({ name: 'Bad', startDate: '2026-02-30', endDate: '2027-12-31' }, [], validDate, text).errors.startDate);
});
test('helpers: next session dates and past/now/future', () => {
  assert.deepEqual(suggestNext({ startDate: '2026-04-01', endDate: '2027-03-31' }), { startDate: '2027-04-01', endDate: '2028-03-31' });
  assert.deepEqual(suggestNext({ startDate: '2026-01-01', endDate: '2026-12-31' }), { startDate: '2027-01-01', endDate: '2027-12-31' });
  assert.deepEqual(suggestNext({ startDate: '2026-06-15', endDate: '2027-06-14' }), { startDate: '2027-06-15', endDate: '2028-06-14' });
  assert.equal(whenOf({ startDate: '2026-01-01', endDate: '2026-12-31' }, TODAY), 'now'); assert.equal(whenOf({ startDate: '2025-01-01', endDate: '2025-12-31' }, TODAY), 'past'); assert.equal(whenOf({ startDate: '2027-01-01', endDate: '2027-12-31' }, TODAY), 'future');
});
test('025/026/027 create sessions: first becomes current, later ones wait; historical and upcoming both allowed', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31'); assert.equal(t.inst().currentSessionId, a);
  const b = await mk(t, '2027', '2027-01-01', '2027-12-31'); assert.equal(t.inst().currentSessionId, a);
  const h = await mk(t, '2025', '2025-01-01', '2025-12-31');
  const l = await t.api.list(t.ctx); assert.deepEqual(l.items.map((x) => x.name + ':' + x.when + ':' + x.isCurrent), ['2027:future:false', '2026:now:true', '2025:past:false']);
  await assert.rejects(() => mk(t, 'Clash', '2026-06-01', '2026-08-01'), /overlap/); assert.ok(h && b);
});
test('028 switching the current session is saved and idempotent; a closed session cannot be current', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31'); const b = await mk(t, '2027', '2027-01-01', '2027-12-31');
  await t.api.setCurrent({ ...t.ctx, inst: t.inst() }, { sessionId: b }); assert.equal(t.inst().currentSessionId, b);
  assert.equal((await t.api.setCurrent({ ...t.ctx, inst: t.inst() }, { sessionId: b })).unchanged, true);
  await t.api.close({ ...t.ctx, inst: t.inst() }, { sessionId: a });
  await assert.rejects(() => t.api.setCurrent({ ...t.ctx, inst: t.inst() }, { sessionId: a }), /closed/);
});
test('029 enrollment: active students only, repeat adds nothing, student record stays one', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31');
  assert.deepEqual(await t.api.enroll(t.ctx, { sessionId: a }), { ok: true, added: 2, already: 0 });
  assert.deepEqual(await t.api.enroll(t.ctx, { sessionId: a }), { ok: true, added: 0, already: 2 });
  const rows = [...t.store.keys()].filter((k) => k.includes('/sessionEnrollments/')); assert.equal(rows.length, 2);
  assert.equal(t.store.get('institutions/t1/sessionEnrollments/' + a + '_ST-AAA111').className, 'Class 5');
  assert.equal([...t.store.keys()].filter((k) => k.includes('/students/')).length, 3);
  const g = await t.api.get(t.ctx, { sessionId: a }); assert.equal(g.enrolled, 2); assert.equal(g.notEnrolled, 0);
  t.store.set('institutions/t1/students/ST-DDD444', { name: 'new', status: 'active' }); assert.equal((await t.api.get(t.ctx, { sessionId: a })).notEnrolled, 1);
  assert.deepEqual((await t.api.enroll(t.ctx, { sessionId: a, studentIds: ['ST-DDD444'] })).added, 1);
});
test('session-wise money: charged, collected and outstanding come from the fee months inside the session', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31'); const b = await mk(t, '2027', '2027-01-01', '2027-12-31');
  const put = (id, cycle, amt, paid) => t.store.set('institutions/t1/feeCharges/' + id, { cycle, amountPaise: amt, paidPaise: paid, balancePaise: amt - paid });
  put('c1', '2026-01', 60000, 60000); put('c2', '2026-12', 60000, 20000); put('c3', '2027-01', 70000, 0); put('c4', '2025-12', 50000, 0);
  const ga = await t.api.get(t.ctx, { sessionId: a }); assert.deepEqual([ga.charged, ga.collected, ga.outstanding, ga.charges], [120000, 80000, 40000, 2]);
  const gb = await t.api.get(t.ctx, { sessionId: b }); assert.deepEqual([gb.charged, gb.collected, gb.outstanding], [70000, 0, 70000]);
});
test('030 rollover: new session, same students, nothing else touched, safe to repeat', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31'); await t.api.enroll(t.ctx, { sessionId: a });
  t.store.set('institutions/t1/feeCharges/old', { cycle: '2026-12', amountPaise: 100, paidPaise: 0, balancePaise: 100 });
  const r = await t.api.rollover(t.ctx, { fromSessionId: a, name: '2027', startDate: '2027-01-01', endDate: '2027-12-31', makeCurrent: true });
  assert.equal(r.added, 2); assert.equal(t.inst().currentSessionId, r.sessionId);
  assert.equal(t.store.get('institutions/t1/feeCharges/old').balancePaise, 100);
  assert.equal(t.store.get('institutions/t1/sessions/' + a).status, 'open');
  const again = await t.api.rollover(t.ctx, { fromSessionId: a, name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' });
  assert.equal(again.sessionId, r.sessionId); assert.equal(again.added, 0); assert.equal(again.resumed, true);
  await assert.rejects(() => t.api.rollover(t.ctx, { fromSessionId: a, name: 'Dup', startDate: '2027-06-01', endDate: '2028-05-31' }), /overlap/);
});
test('031 closing locks the session; the current session cannot be closed; dues can still be paid', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31'); const b = await mk(t, '2027', '2027-01-01', '2027-12-31');
  await assert.rejects(() => t.api.close({ ...t.ctx, inst: t.inst() }, { sessionId: a }), /current session/);
  await t.api.setCurrent({ ...t.ctx, inst: t.inst() }, { sessionId: b });
  await t.api.close({ ...t.ctx, inst: t.inst() }, { sessionId: a, note: 'Year done' });
  await assert.rejects(() => t.api.assertOpen(t.ctx, '2026-06-15'), /closed session "2026"/); await t.api.assertOpen(t.ctx, '2027-01-02');
  await assert.rejects(() => t.api.assertOpenCycle(t.ctx, '2026-12'), /closed session/); await t.api.assertOpenCycle(t.ctx, '2027-01');
  await assert.rejects(() => t.api.enroll(t.ctx, { sessionId: a }), /closed/); await assert.rejects(() => t.api.save(t.ctx, { sessionId: a, name: 'Z2026', startDate: '2026-01-01', endDate: '2026-12-31' }), /closed/);
  assert.equal(t.api.assertOpen.length, 2);
});
test('032 reopening needs a reason, is recorded, and unlocks the dates', async () => {
  const t = setup(); const a = await mk(t, '2026', '2026-01-01', '2026-12-31'); const b = await mk(t, '2027', '2027-01-01', '2027-12-31');
  await t.api.setCurrent({ ...t.ctx, inst: t.inst() }, { sessionId: b }); await t.api.close({ ...t.ctx, inst: t.inst() }, { sessionId: a });
  await assert.rejects(() => t.api.reopen(t.ctx, { sessionId: a, reason: 'no' }), /at least 5/);
  await t.api.reopen(t.ctx, { sessionId: a, reason: 'Marks correction needed' });
  assert.equal(t.store.get('institutions/t1/sessions/' + a).status, 'open'); await t.api.assertOpen(t.ctx, '2026-06-15');
  const ev = [...t.store.entries()].filter(([k]) => k.includes('/events/')).map(([, v]) => v.type); assert.deepEqual(ev.sort(), ['close', 'reopen']);
  assert.ok([...t.store.values()].some((v) => v.action === 'session-reopen' && v.reason === 'Marks correction needed'));
});
test('files: UI and wiring exist and use no pop-up boxes', () => {
  const u = fs.readFileSync(new URL('../public/sessions-ui.mjs', import.meta.url), 'utf8');
  assert.ok(!/window\.(confirm|prompt|alert)/.test(u)); assert.ok(!/innerHTML/.test(u)); assert.match(u, /tuitionSessionRollover/); assert.match(u, /tuitionSessionReopen/);
});
