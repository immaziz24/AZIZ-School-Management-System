import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { planEvent, transition, makeStudentLifecycle } = require('../functions/student-lifecycle.js');
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const TODAY = '2026-12-11';

// A tiny in-memory Firestore: documents, simple where/limit queries, transactions with buffered writes.
function fake() {
  const clone = (o) => (o && typeof o === 'object' && typeof o.toMillis !== 'function' ? (Array.isArray(o) ? o.map(clone) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)]))) : o);
  const store = new Map(); const norm = (p) => p.replace(/^\/+/, '');
  class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
  const inc = (cur, v) => (v && v.__inc !== undefined ? (cur || 0) + v.__inc : v);
  const setPath = (obj, key, v) => { const parts = key.split('.'); let o = obj; parts.slice(0, -1).forEach((k) => { o[k] = o[k] || {}; o = o[k]; }); o[parts.at(-1)] = inc(o[parts.at(-1)], v); };
  const ref = (path) => { path = norm(path); const r = { path, id: path.split('/').at(-1),
    get: async () => snap(path), delete: async () => { store.delete(path); },
    create: async (d) => { if (store.has(path)) throw new Error('exists'); store.set(path, clone(d)); },
    update: async (d) => { const cur = store.get(path); for (const k of Object.keys(d)) setPath(cur, k, d[k]); }, set: async (d) => { store.set(path, clone(d)); } }; return r; };
  const snap = (path) => ({ exists: store.has(path), id: path.split('/').at(-1), ref: ref(path), data: () => (store.has(path) ? store.get(path) : undefined) });
  const query = (col, filters = [], lim = 1e9) => ({
    where: (f, op, v) => query(col, [...filters, [f, op, v]], lim), limit: (n) => query(col, filters, n), orderBy: () => query(col, filters, lim),
    get: async () => { const docs = [...store.keys()].filter((p) => p.startsWith(norm(col) + '/') && !p.slice(norm(col).length + 1).includes('/')).filter((p) => filters.every(([f, op, v]) => { const x = store.get(p)[f]; return op === '<=' ? x <= v : op === '==' ? x === v : true; })).slice(0, lim).map(snap); return { docs, empty: !docs.length }; } });
  const db = { doc: ref, collection: (c) => query(c),
    runTransaction: async (fn) => { const writes = []; const tx = { get: async (r) => snap(r.path),
      create: (r, d) => writes.push(() => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, clone(d)); }), update: (r, d) => writes.push(() => ref(r.path).update(d)), delete: (r) => writes.push(() => store.delete(r.path)) };
      const out = await fn(tx); writes.forEach((w) => w()); return out; } };
  return { db, store, HttpsError };
}
function setup(student = {}, inst = {}) {
  const f = fake(); const T = 'tuition1';
  f.store.set('institutions/' + T, { usage: { activeStudents: 1 }, limits: { activeStudents: 3 }, ...inst });
  f.store.set('institutions/' + T + '/students/ST-ABC123', { status: 'active', name: 'A', ...student });
  const api = makeStudentLifecycle({ db: f.db, HttpsError: f.HttpsError, Timestamp: { now: () => ({ toMillis: () => 1 }) }, FieldValue: { increment: (n) => ({ __inc: n }) }, text, validDate, todayIST: (ms) => (ms ? new Date(ms + 330 * 60000).toISOString().slice(0, 10) : TODAY), studentIdRe: /^ST-[A-Z0-9]{6,20}$/ });
  const ctx = { uid: 'u1', tenantId: T, ref: f.db.doc('institutions/' + T), doc: (p) => f.db.doc('institutions/' + T + '/' + p), col: (p) => f.db.collection('institutions/' + T + '/' + p) };
  return { ...f, api, ctx, st: () => f.store.get('institutions/' + T + '/students/ST-ABC123'), inst: () => f.store.get('institutions/' + T) };
}

test('012 plan: effective date defaults to today, is limited, and a reason is needed', () => {
  assert.equal(planEvent({ type: 'pause', reason: 'Exams' }, TODAY, validDate, text).events[0].effectiveDate, TODAY);
  assert.equal(planEvent({ type: 'pause' }, TODAY, validDate, text).ok, true); // reason is optional
  assert.ok(planEvent({ type: 'pause', reason: 'Exams', effectiveDate: '2026-01-01' }, TODAY, validDate, text).errors.effectiveDate);
  assert.ok(planEvent({ type: 'pause', reason: 'Exams', effectiveDate: '2029-01-01' }, TODAY, validDate, text).errors.effectiveDate);
  assert.equal(planEvent({ type: 'resume' }, TODAY, validDate, text).ok, true);
  assert.equal(planEvent({ type: 'fly' }, TODAY, validDate, text).ok, false);
});
test('017 plan: leave needs an end date after the start and adds a resume event', () => {
  assert.ok(planEvent({ type: 'leave', reason: 'Trip' }, TODAY, validDate, text).errors.endDate);
  assert.ok(planEvent({ type: 'leave', reason: 'Trip', endDate: TODAY }, TODAY, validDate, text).errors.endDate);
  const p = planEvent({ type: 'leave', reason: 'Trip', effectiveDate: '2026-12-15', endDate: '2026-12-20' }, TODAY, validDate, text);
  assert.deepEqual(p.events.map((e) => e.type + e.effectiveDate), ['leave2026-12-15', 'resume2026-12-20']);
  assert.ok(planEvent({ type: 'resume', endDate: '2026-12-20' }, TODAY, validDate, text).errors.endDate);
});
test('state machine', () => {
  assert.deepEqual(transition({ status: 'active' }, 'pause'), { patch: { status: 'inactive', lifecycleKind: 'paused' }, delta: -1 });
  assert.equal(transition({ status: 'inactive', lifecycleKind: 'paused' }, 'pause').noop, true);
  assert.equal(transition({ status: 'inactive', lifecycleKind: 'paused' }, 'leave').patch.lifecycleKind, 'leave');
  assert.equal(transition({ status: 'inactive' }, 'resume').delta, 1);
  assert.equal(transition({ status: 'active' }, 'resume').noop, true);
  assert.ok(transition({ status: 'archived' }, 'pause').error); assert.ok(transition({ status: 'archived' }, 'resume').error);
  assert.deepEqual(transition({ status: 'inactive' }, 'discontinue'), { patch: { status: 'archived', lifecycleKind: 'discontinued' }, delta: 0 });
  assert.equal(transition({ status: 'archived' }, 'discontinue').noop, true);
});
test('011/012 pause now: status, count, event and audit are saved', async () => {
  const t = setup(); const r = await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'pause', reason: 'Exams', note: 'private', clientKey: 'k1' });
  assert.equal(r.events[0].when, 'now'); assert.equal(t.st().status, 'inactive'); assert.equal(t.st().lifecycleKind, 'paused'); assert.equal(t.inst().usage.activeStudents, 0);
  const ev = [...t.store.entries()].find(([p]) => p.includes('/lifecycle/'))[1]; assert.equal(ev.note, 'private'); assert.equal(ev.actor, 'u1'); assert.equal(ev.status, 'applied');
  assert.ok([...t.store.keys()].some((p) => p.includes('/audit/')));
});
test('idempotent: the same click twice changes nothing more', async () => {
  const t = setup(); const a = { studentId: 'ST-ABC123', type: 'pause', reason: 'Exams', clientKey: 'k1' };
  await t.api.change(t.ctx, a); const r2 = await t.api.change(t.ctx, a);
  assert.equal(r2.events[0].duplicate, true); assert.equal(t.inst().usage.activeStudents, 0);
  const r3 = await t.api.change(t.ctx, { ...a, clientKey: 'k2' }); assert.equal(r3.events[0].status, 'applied'); assert.equal(t.inst().usage.activeStudents, 0);
});
test('014/015 scheduled pause and resume wait for their day, then the daily job applies them', async () => {
  const t = setup(); const r = await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'pause', reason: 'Trip', effectiveDate: '2026-12-15', endDate: '2026-12-20', clientKey: 'k' });
  assert.deepEqual(r.events.map((e) => e.when), ['later', 'later']); assert.equal(t.st().status, 'active');
  assert.equal([...t.store.keys()].filter((p) => p.startsWith('lifecycleDue/')).length, 2);
  const day = (d) => Date.parse(d + 'T06:00:00Z');
  assert.deepEqual(await t.api.runDue(day('2026-12-14')), { applied: 0, skipped: 0, failed: 0 }); assert.equal(t.st().status, 'active');
  assert.equal((await t.api.runDue(day('2026-12-15'))).applied, 1); assert.equal(t.st().status, 'inactive'); assert.equal(t.inst().usage.activeStudents, 0);
  assert.equal((await t.api.runDue(day('2026-12-20'))).applied, 1); assert.equal(t.st().status, 'active'); assert.equal(t.inst().usage.activeStudents, 1);
  assert.equal([...t.store.keys()].filter((p) => p.startsWith('lifecycleDue/')).length, 0);
  assert.deepEqual(await t.api.runDue(day('2026-12-21')), { applied: 0, skipped: 0, failed: 0 });
});
test('a late job still catches up, and a cancelled change is never applied', async () => {
  const t = setup(); await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'pause', reason: 'Trip', effectiveDate: '2026-12-15', clientKey: 'a' });
  await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'discontinue', reason: 'Moved city', effectiveDate: '2026-12-16', clientKey: 'b' });
  const hist = await t.api.history(t.ctx, { studentId: 'ST-ABC123' }); const disc = hist.items.find((x) => x.type === 'discontinue');
  await t.api.cancel(t.ctx, { studentId: 'ST-ABC123', eventId: disc.id });
  const r = await t.api.runDue(Date.parse('2026-12-30T06:00:00Z')); assert.equal(r.applied, 1); assert.equal(t.st().status, 'inactive');
  assert.equal((await t.api.history(t.ctx, { studentId: 'ST-ABC123' })).items.find((x) => x.type === 'discontinue').status, 'cancelled');
});
test('018 discontinue: archived with kind discontinued, count falls once, dues untouched', async () => {
  const t = setup(); t.store.set('institutions/tuition1/feeCharges/ST-ABC123_OPEN', { balancePaise: 5000 });
  await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'discontinue', reason: 'Left the centre', clientKey: 'd' });
  assert.equal(t.st().status, 'archived'); assert.equal(t.st().lifecycleKind, 'discontinued'); assert.equal(t.inst().usage.activeStudents, 0);
  assert.equal(t.store.get('institutions/tuition1/feeCharges/ST-ABC123_OPEN').balancePaise, 5000);
  await assert.rejects(() => t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'pause', reason: 'again', clientKey: 'e' }), /archived/);
});
test('016 resume: the plan limit is respected', async () => {
  const t = setup({ status: 'inactive', lifecycleKind: 'paused' }, { usage: { activeStudents: 3 } });
  await assert.rejects(() => t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'resume', clientKey: 'r' }), /limit/);
  assert.equal(t.st().status, 'inactive');
});
test('a scheduled resume that cannot run is recorded as skipped, not lost', async () => {
  const t = setup({ status: 'inactive', lifecycleKind: 'paused' }, { usage: { activeStudents: 3 } });
  await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'resume', effectiveDate: '2026-12-12', clientKey: 's' });
  const r = await t.api.runDue(Date.parse('2026-12-12T06:00:00Z')); assert.equal(r.skipped, 1);
  const h = await t.api.history(t.ctx, { studentId: 'ST-ABC123' }); assert.equal(h.items[0].status, 'skipped'); assert.match(h.items[0].result, /limit/);
});
test('bad input is refused with a message', async () => {
  const t = setup(); await assert.rejects(() => t.api.change(t.ctx, { studentId: 'nope', type: 'pause', reason: 'abc' }), /Check the student/);
  const ok = await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'pause', clientKey: 'noreason' }); assert.equal(ok.events[0].status, 'applied'); // no reason needed
});

// ---- part B: archive, restore, rejoin, attendance periods ----
const { nextPeriods, expectedOn, studentsExpectedOn } = require('../functions/student-lifecycle.js');
test('013 reason and note are optional for every change', () => {
  assert.equal(planEvent({ type: 'archive' }, TODAY, validDate, text).ok, true);
  assert.equal(planEvent({ type: 'archive', reason: 'Finished course' }, TODAY, validDate, text).ok, true);
  assert.equal(planEvent({ type: 'restore' }, TODAY, validDate, text).ok, true);
});
test('016/020 restore (rejoin) brings an archived student back on the chosen date and checks the limit', async () => {
  const t = setup({ status: 'archived', lifecycleKind: 'discontinued', inactivePeriods: [{ from: '2026-11-01', to: null, kind: 'discontinued' }] });
  await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'restore', effectiveDate: '2026-12-10', note: 'Came back', clientKey: 'x' });
  assert.equal(t.st().status, 'active'); assert.equal(t.st().rejoinedOn, '2026-12-10'); assert.equal(t.inst().usage.activeStudents, 2);
  assert.deepEqual(t.st().inactivePeriods, [{ from: '2026-11-01', to: '2026-12-10', kind: 'discontinued' }]);
  const full = setup({ status: 'archived' }, { usage: { activeStudents: 3 } });
  await assert.rejects(() => full.api.change(full.ctx, { studentId: 'ST-ABC123', type: 'restore', clientKey: 'y' }), /limit/);
  assert.ok(transition({ status: 'inactive' }, 'restore').error);
});
test('013 archive from the list records a reason, a date and the count', async () => {
  const t = setup(); await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'archive', reason: 'Course finished', note: 'Passed', clientKey: 'z' });
  assert.equal(t.st().status, 'archived'); assert.equal(t.st().lifecycleKind, 'archived'); assert.equal(t.inst().usage.activeStudents, 0);
  const h = await t.api.history(t.ctx, { studentId: 'ST-ABC123' }); assert.equal(h.items[0].reason, 'Course finished'); assert.equal(h.items[0].note, 'Passed');
});
test('022 periods: a pause is closed by the resume date, and expectedOn follows the dates', () => {
  let p = nextPeriods([], 'pause', '2026-12-10'); assert.deepEqual(p, [{ from: '2026-12-10', to: null, kind: 'paused' }]);
  p = nextPeriods(p, 'leave', '2026-12-11'); assert.equal(p.length, 1); assert.equal(p[0].kind, 'leave');
  p = nextPeriods(p, 'resume', '2026-12-15'); assert.equal(p[0].to, '2026-12-15');
  const s = { status: 'active', inactivePeriods: p };
  assert.equal(expectedOn(s, '2026-12-09'), true); assert.equal(expectedOn(s, '2026-12-10'), false); assert.equal(expectedOn(s, '2026-12-14'), false); assert.equal(expectedOn(s, '2026-12-15'), true);
  assert.equal(expectedOn({ status: 'inactive' }, '2026-12-09'), false);
  assert.equal(expectedOn({ status: 'inactive', inactivePeriods: [{ from: '2026-12-10', to: null, kind: 'paused' }] }, '2026-12-05'), true);
  assert.equal(expectedOn({ status: 'inactive', inactivePeriods: [{ from: '2026-12-10', to: null, kind: 'paused' }] }, '2026-12-12'), false);
});
test('022 attendance lists: paused students are skipped only for the paused days; a leave brings them back by itself', async () => {
  const t = setup(); await t.api.change(t.ctx, { studentId: 'ST-ABC123', type: 'leave', reason: 'Trip', effectiveDate: '2026-12-08', endDate: '2026-12-14', clientKey: 'l' });
  assert.equal(t.st().status, 'inactive');
  const ids = async (d) => (await studentsExpectedOn(t.ctx, d)).map((x) => x.id);
  assert.deepEqual(await ids('2026-12-07'), ['ST-ABC123']); assert.deepEqual(await ids('2026-12-09'), []);
  await t.api.runDue(Date.parse('2026-12-14T06:00:00Z')); assert.equal(t.st().status, 'active');
  assert.deepEqual(await ids('2026-12-09'), []); assert.deepEqual(await ids('2026-12-14'), ['ST-ABC123']); assert.deepEqual(await ids('2026-12-13'), []); assert.deepEqual(await ids('2026-12-07'), ['ST-ABC123']);
});

test('the dialog shows class, guardian, mobile and ID so students with the same name can be told apart', async () => {
  const fs = await import('node:fs'); const u = fs.readFileSync(new URL('../public/lifecycle-ui.mjs', import.meta.url), 'utf8');
  assert.match(u, /guardianName/); assert.match(u, /guardianMobile/); assert.match(u, /'ID '/);
});
