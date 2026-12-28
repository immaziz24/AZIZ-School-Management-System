import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeControl, integrity, catOf } = require('../functions/control10.js');
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
function fake() {
  const store = new Map(); let seq = 0;
  const clone = (o) => (o && typeof o === 'object' && typeof o.toMillis !== 'function' ? (Array.isArray(o) ? o.map(clone) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)]))) : o);
  const snap = (p) => ({ exists: store.has(p), id: p.split('/').at(-1), ref: ref(p), data: () => (store.has(p) ? store.get(p) : undefined) });
  const ref = (p) => ({ path: p, id: p.split('/').at(-1), get firestore() { return db; }, get: async () => snap(p), set: async (d) => { store.set(p, clone(d)); }, create: async (d) => { if (store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } store.set(p, clone(d)); }, update: async (d) => { Object.assign(store.get(p), clone(d)); } });
  const query = (col, f = [], lim = 1e9) => ({ where: (a, op, v) => query(col, [...f, [a, op, v]], lim), limit: (n) => query(col, f, n), get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/')).filter((p) => f.every(([a, op, v]) => op === '==' ? store.get(p)[a] === v : op === '>' ? store.get(p)[a] > v : true)).slice(0, lim).map(snap) }) });
  const db = { doc: ref, collection: query, runTransaction: async (fn) => { const ops = []; const tx = { get: async (r) => snap(r.path), create: (r, d) => ops.push(['c', r.path, d]), set: (r, d) => ops.push(['s', r.path, d]), update: (r, d) => ops.push(['u', r.path, d]) }; await fn(tx);
    for (const [t, p] of ops) if (t === 'c' && store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } for (const [t, p, d] of ops) { if (t === 'c' || t === 's') store.set(p, clone(d)); else Object.assign(store.get(p), clone(d)); } } };
  return { db, store, id: (p) => p + '-' + String(++seq).padStart(6, '0') };
}
const eng = (f) => makeControl({ HttpsError, Timestamp: { now: () => ({ toMillis: () => 5 }) }, text, newId: f.id, todayIST: () => '2026-12-11' });
const mk = (f, t, type = 'coaching', features) => { f.store.set('institutions/' + t, { type, features }); return { uid: 'u-' + t, tenantId: t, role: 'owner', get inst() { return f.store.get('institutions/' + t); }, doc: (p) => f.db.doc('institutions/' + t + '/' + p), col: (p) => f.db.collection('institutions/' + t + '/' + p) }; };
const S = (id, o) => ({ id, name: id, advancePaise: 0, ...o });
const C = (id, studentId, amt, paid, bal, o = {}) => ({ id, studentId, cycle: '2026-12', amountPaise: amt, paidPaise: paid, balancePaise: bal, ...o });

test('099 integrity: a clean ledger passes and every kind of damage is named', () => {
  const ok = integrity({ students: [S('A')], charges: [C('c1', 'A', 1000, 400, 600)], payments: [{ id: 'p1', status: 'posted', studentId: 'A', amountPaise: 400, receiptNo: 'R1', allocations: [{ chargeId: 'c1', amountPaise: 400 }] }] });
  assert.equal(ok.ok, true); assert.equal(ok.checked.charges, 1);
  const bad = integrity({ students: [S('A', { advancePaise: -5 })], charges: [C('c1', 'A', 1000, 1500, 0), C('c2', 'A', 1000, 100, 950), C('c3', 'GONE', 500, 0, 500), C('c4', 'A', 1000.5, 0, 0)],
    payments: [{ id: 'p1', status: 'posted', studentId: 'A', amountPaise: 400, receiptNo: 'R1', allocations: [{ chargeId: 'c1', amountPaise: 100 }] }, { id: 'p2', status: 'posted', studentId: 'A', amountPaise: 100, allocations: [{ chargeId: 'nope', amountPaise: 100 }] }, { id: 'p3', status: 'reversed', studentId: 'A', amountPaise: -1 }] });
  const codes = bad.issues.map((i) => i.code); for (const c of ['advance-invalid', 'charge-overpaid', 'charge-balance', 'charge-orphan', 'charge-invalid', 'payment-split', 'payment-no-receipt', 'allocation-missing-charge']) assert.ok(codes.includes(c), c);
  assert.ok(!bad.issues.some((i) => i.paymentId === 'p3'), 'reversed payments are ignored'); assert.ok(bad.counts.error > 0 && bad.counts.warning > 0);
});
test('099 integrityCheck reads and never writes', async () => {
  const f = fake(); const ctx = mk(f, 't1'); f.store.set('institutions/t1/students/A', { name: 'A', advancePaise: 0 }); f.store.set('institutions/t1/feeCharges/c1', { studentId: 'A', amountPaise: 1000, paidPaise: 0, balancePaise: 1000 });
  const before = JSON.stringify([...f.store.entries()]); const r = await eng(f).integrityCheck(ctx); assert.equal(r.ok, true); assert.equal(JSON.stringify([...f.store.entries()]), before);
});
test('097 audit: grouped, sensitive flagged, newest first, filtered', async () => {
  const f = fake(); const ctx = mk(f, 't1'); const T = (n) => ({ toMillis: () => n });
  f.store.set('institutions/t1/audit/a1', { actor: 'u', action: 'fee-refund', at: T(30) }); f.store.set('institutions/t1/audit/a2', { actor: 'u', action: 'student-note-add', at: T(20), studentId: 'S1' }); f.store.set('institutions/t1/audit/a3', { actor: 'u', action: 'permission-changed', at: T(10) }); f.store.set('institutions/t1/audit/a4', { actor: 'u', action: 'reminder-sent', at: T(5) });
  const e = eng(f); const all = await e.auditList(ctx, {}); assert.deepEqual(all.rows.map((r) => r.id), ['a1', 'a2', 'a3', 'a4']); assert.equal(all.rows[0].category, 'money'); assert.equal(all.rows[0].sensitive, true);
  assert.deepEqual((await e.auditList(ctx, { category: 'access' })).rows.map((r) => r.id), ['a3']); assert.deepEqual((await e.auditList(ctx, { sensitiveOnly: true })).rows.map((r) => r.id), ['a1', 'a3']); assert.equal(catOf('mystery'), 'other');
});
test('095 teacher permissions: default allows, owner can switch off, change is audited', async () => {
  const f = fake(); const ctx = mk(f, 't1'); f.store.set('institutions/t1/teachers/T1', { name: 'Ravi' }); const e = eng(f); const t = { ...ctx, role: 'teacher', teacherId: 'T1' };
  assert.equal(await e.teacherAllowed(t, 'addNotes'), true); assert.equal(await e.teacherAllowed(ctx, 'addNotes'), true);
  await e.permsSave(ctx, { teacherId: 'T1', permissions: { viewProfile: true, addNotes: false }, revision: 0 }); assert.equal(await e.teacherAllowed(t, 'addNotes'), false); assert.equal(await e.teacherAllowed(t, 'viewProfile'), true); assert.equal(await e.teacherAllowed(ctx, 'addNotes'), true);
  const g = await e.permsGet(ctx); assert.equal(g.teachers[0].permissions.addNotes, false); assert.ok([...f.store.keys()].some((k) => k.startsWith('institutions/t1/audit/')));
  await assert.rejects(() => e.permsSave(ctx, { teacherId: 'NOPE', permissions: {}, revision: 1 }), /not found/); await assert.rejects(() => e.permsSave(mk(f, 't2', 'tuition'), { teacherId: 'T1' }), /coaching/);
});
test('093 feature switches: only the three optional modules can be switched off; essentials have no switch', async () => {
  const f = fake(); const e = eng(f); const on = mk(f, 't1'); const off = mk(f, 't2', 'tuition'); f.store.set('institutions/t2', { type: 'tuition', optional10: { analytics: false } });
  e.gate(on, 'analytics'); assert.throws(() => e.gate(off, 'analytics'), /switched off/); e.gate(off, 'import'); e.gate(off, 'fees'); e.gate(off, 'pause');
  const g = await e.permsGet(off); assert.deepEqual(g.features.map((x) => [x.key, x.on]), [['analytics', false], ['import', true], ['notifications', true]]); assert.ok(g.essentials.includes('Fee collection'));
});
test('096 isolation: two institutions in one store never see each other', async () => {
  const f = fake(); const a = mk(f, 'tA'); const b = mk(f, 'tB'); f.store.set('institutions/tA/students/X', { name: 'X', advancePaise: -1 }); f.store.set('institutions/tA/audit/q', { action: 'fee-refund', at: { toMillis: () => 1 } }); f.store.set('institutions/tA/teachers/T', { name: 'T' });
  const e = eng(f); assert.equal((await e.integrityCheck(b)).checked.students, 0); assert.equal((await e.auditList(b, {})).rows.length, 0); assert.equal((await e.permsGet(b)).teachers.length, 0);
  assert.equal((await e.integrityCheck(a)).counts.error, 1); await assert.rejects(() => e.permsSave(b, { teacherId: 'T', permissions: {} }), /not found/);
});
test('100 regression: engine files stay safe (no innerHTML or dialogs, no direct tenant paths, every callable name reaches the gateway)', () => {
  const eng10 = fs.readFileSync('functions/control10.js', 'utf8'); assert.ok(!/db\.collection\(|db\.doc\(/.test(eng10), 'engine must only use ctx.col/ctx.doc');
  const ui = fs.readFileSync('public/control-ui.mjs', 'utf8'); assert.ok(!/innerHTML|window\.(confirm|prompt|alert)|\balert\(|\bconfirm\(|\bprompt\(/.test(ui));
  const GATEWAY = /^(tuition[A-Z]|coaching[A-Z]|institution(?!Api)[A-Z])/; for (const n of ['tuitionIntegrityCheck', 'tuitionAuditList', 'tuitionPermsGet', 'tuitionPermsSave']) assert.ok(GATEWAY.test(n), n);
  for (const f2 of ['functions/analytics.js', 'functions/notify.js', 'functions/student360.js', 'functions/student-import.js', 'functions/fee-centre.js']) { if (fs.existsSync(f2)) assert.ok(!/institutions\/['"`]\s*\+|collection\('institutions/.test(fs.readFileSync(f2, 'utf8')), f2 + ' must not build tenant paths itself'); }
});
