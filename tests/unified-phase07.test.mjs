import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeMigration, parseDate } = require('../functions/student-import.js');
const text = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const TODAY = '2026-12-11';
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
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
const ts = (ms) => ({ toMillis: () => ms });
const rupeesToPaise = (v) => { const n = Number(String(v).trim()); return v !== '' && v != null && Number.isFinite(n) && n >= 0 && n <= 1e7 ? Math.round(n * 100) : null; };
const cycleOf = (d) => String(d).slice(0, 7);
function checkStudent(v) { const errors = {}; const c = { ...v };
  if (!v.name || v.name.length < 2) errors.name = 'Enter the student name.'; if (!v.className) errors.className = 'Enter the class.'; if (!v.guardianName || v.guardianName.length < 2) errors.guardianName = 'Enter the guardian name.';
  if (!/^\+?[0-9][0-9 -]{6,17}$/.test(v.guardianMobile || '')) errors.guardianMobile = 'Guardian mobile must be a valid number.'; if (!validDate(v.joiningDate)) errors.joiningDate = 'Enter the joining date.';
  const p = rupeesToPaise(v.monthlyFee === '' ? '0' : v.monthlyFee); if (p === null) errors.monthlyFee = 'Monthly fee must be an amount in rupees.'; c.monthlyFeePaise = p || 0; const dd = Number(v.dueDay); if (!Number.isInteger(dd) || dd < 1 || dd > 31) errors.dueDay = 'Due day must be from 1 to 31.'; c.dueDay = dd;
  c.subject = (v.subjects || []).join(', '); c.admissionFeePaise = 0; c.openingBalancePaise = 0; c.monthlyDiscountPaise = 0; c.studentMobile = v.studentMobile || ''; c.joiningTime = ''; c.feeStartCycle = cycleOf(v.joiningDate); return { ok: !Object.keys(errors).length, errors, clean: c }; }
const studentFields = (c, now) => ({ name: c.name, nameLower: c.name.toLowerCase(), className: c.className, guardianName: c.guardianName, guardianMobile: c.guardianMobile, batchId: c.batchId || '', joiningDate: c.joiningDate, feeStartCycle: c.feeStartCycle, monthlyFeePaise: c.monthlyFeePaise, dueDay: c.dueDay, updatedAt: now });
function setup(limit = 100) {
  const f = fake(); const S = f.store; let n = 0;
  S.set('institutions/t1', { limits: { activeStudents: limit }, usage: { activeStudents: 1 } });
  S.set('institutions/t1/sessions/SS-OLD1', { name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' }); S.set('institutions/t1/batches/BT-AAA111', { name: 'Maths A', status: 'active' });
  S.set('institutions/t1/students/ST-EXIST1', { name: 'Asha Rao', nameLower: 'asha rao', className: 'Class 5', guardianMobile: '90000 00001', status: 'active' });
  const openingAdd = async (ctx, d) => { const paise = Math.round(Number(d.amount) * 100); const chargeId = d.studentId + '_OB-' + d.sessionId.slice(3, 15); const ref = ctx.doc('feeCharges/' + chargeId);
    try { await ref.create({ studentId: d.studentId, kind: 'opening', amountPaise: paise, originalAmountPaise: paise, paidPaise: 0, balancePaise: paise, sessionId: d.sessionId }); } catch (e) { return { ok: true, duplicate: true, chargeId }; } return { ok: true, duplicate: false, chargeId }; };
  const api = makeMigration({ db: f.db, HttpsError, Timestamp: { now: () => ts(9) }, FieldValue: { increment: (x) => x }, text, validDate, todayIST: () => TODAY, newId: (p) => p + '-' + String(++n).padStart(6, '0'), checkStudent, studentFields, cycleOf, rupeesToPaise, openingAdd, studentIdRe: /^ST-[A-Z0-9]{6,20}$/ });
  const ctx = { uid: 'u1', tenantId: 't1', ref: f.db.doc('institutions/t1'), doc: (p) => f.db.doc('institutions/t1/' + p), col: (p) => f.db.collection('institutions/t1/' + p) };
  return { ...f, api, ctx };
}
const good = (o = {}) => ({ name: 'Bela Das', className: 'Class 6', guardianName: 'Ravi Das', guardianMobile: '9000000002', joiningDate: '15-06-2024', monthlyFee: '800', dueDay: '5', previousDues: '1500', duesSession: '2026', duesAsOf: '31-03-2026', ...o });
test('parseDate: day-month-year, slashes and ISO work; impossible dates are refused, never guessed', () => {
  assert.equal(parseDate('15-06-2024', validDate), '2024-06-15'); assert.equal(parseDate('5/6/2024', validDate), '2024-06-05'); assert.equal(parseDate('2024-06-15', validDate), '2024-06-15'); assert.equal(parseDate('31-02-2024', validDate), ''); assert.equal(parseDate('soon', validDate), '');
});
test('074 preview: row-level errors in plain words, nothing is saved', async () => {
  const t = setup(); const before = t.store.size; const r = await t.api.preview(t.ctx, { kind: 'students', mode: 'existing', rows: [good(), good({ name: 'X', guardianMobile: 'abc' }), good({ joiningDate: '' }), good({ batchName: 'Nope' }), good({ duesSession: '2030' }), good({ previousDues: '-5' }), good({ name: 'Chitra', guardianMobile: '9000000003', duesAsOf: '01-01-2030' })] });
  assert.deepEqual(r.rows.map((x) => x.status), ['ok', 'error', 'error', 'error', 'error', 'error', 'error']); assert.match(r.rows[1].errors.join(' '), /valid number/); assert.match(r.rows[2].errors.join(' '), /original joining date/); assert.match(r.rows[3].errors.join(' '), /Batch "Nope"/); assert.match(r.rows[4].errors.join(' '), /Create it in Sessions/); assert.match(r.rows[6].errors.join(' '), /future/);
  assert.equal(t.store.size, before); assert.equal(r.summary.ok, 1); assert.equal(r.summary.error, 6);
});
test('073 duplicates: same name AND guardian phone is a duplicate; same name alone, or siblings on one phone, are not; repeats inside the file are caught', async () => {
  const t = setup(); const r = await t.api.preview(t.ctx, { kind: 'students', mode: 'existing', rows: [good({ name: 'Asha  Rao', guardianMobile: '9000000001', previousDues: '' }), good({ name: 'Asha Rao', guardianMobile: '9111111111', previousDues: '' }), good({ name: 'Bela Das', guardianMobile: '9000000002', previousDues: '' }), good({ name: 'Bela Das', guardianMobile: '9000000002', previousDues: '' }), good({ name: 'Chitra Das', guardianMobile: '9000000002', previousDues: '' }), good({ studentId: 'ST-EXIST1', name: 'Totally Different', previousDues: '' })] });
  assert.deepEqual(r.rows.map((x) => x.status), ['duplicate', 'ok', 'ok', 'duplicate', 'ok', 'duplicate']); assert.equal(r.rows[0].dup.id, 'ST-EXIST1'); assert.equal(r.rows[3].dup.inFile, true);
});
test('070/072 commit: good rows become students with dues tied to the session and date; bad and duplicate rows are left out with reasons', async () => {
  const t = setup(); const rows = [good(), good({ name: 'X', guardianMobile: 'abc' }), good({ name: 'Asha Rao', guardianMobile: '9000000001' }), good({ name: 'Chitra', guardianMobile: '9000000003', previousDues: '', batchName: 'maths a' })];
  const r = await t.api.commit(t.ctx, { kind: 'students', mode: 'existing', importId: 'import-0000001', rows }); assert.equal(r.summary.imported, 2); assert.equal(r.summary.createdStudents, 2);
  const imported = r.rows.filter((x) => x.status === 'imported'); const s = t.store.get('institutions/t1/students/' + imported[0].studentId); assert.equal(s.joiningDate, '2024-06-15'); assert.equal(s.feeStartCycle, '2026-12'); assert.equal(s.source, 'import'); assert.equal(t.store.get('institutions/t1/students/' + imported[1].studentId).batchId, 'BT-AAA111');
  const ch = t.store.get('institutions/t1/feeCharges/' + imported[0].chargeId); assert.equal(ch.amountPaise, 150000); assert.equal(ch.sessionId, 'SS-OLD1'); assert.equal(ch.importId, r.importId);
  assert.match(r.rows.find((x) => x.n === 2).reason, /valid number/); assert.match(r.rows.find((x) => x.n === 3).reason, /Already exists/);
});
test('importId: uploading the same file twice never doubles students or dues', async () => {
  const t = setup(); const req = { kind: 'students', mode: 'existing', importId: 'import-0000002', rows: [good()] }; const a = await t.api.commit(t.ctx, req); const b = await t.api.commit(t.ctx, req);
  assert.equal(b.duplicate, true); assert.equal([...t.store.keys()].filter((k) => k.includes('/students/ST-') && !k.includes('EXIST')).length, 1); assert.equal([...t.store.keys()].filter((k) => k.includes('/feeCharges/')).length, 1);
  const c = await t.api.commit(t.ctx, { ...req, importId: 'import-0000003' }); assert.equal(c.summary.imported, 0); assert.equal(c.rows[0].status, 'duplicate'); // a new import ID of the same people: caught by duplicate detection
});
test('plan limit: an import that would pass the active-student limit is refused whole, and 300 rows is the cap', async () => {
  const t = setup(2); await assert.rejects(() => t.api.commit(t.ctx, { kind: 'students', mode: 'existing', importId: 'import-0000004', rows: [good(), good({ name: 'Chitra', guardianMobile: '9000000003' })] }), /plan allows 2/); assert.equal([...t.store.keys()].some((k) => k.includes('/imports/')), false);
  await assert.rejects(() => t.api.preview(t.ctx, { kind: 'students', rows: new Array(301).fill(good()) }), /300 rows/); await assert.rejects(() => t.api.preview(t.ctx, { kind: 'students', rows: [] }), /no rows/);
});
test('072 dues for students already in the system: match by ID or by name plus guardian phone; unknown or ambiguous rows are errors', async () => {
  const t = setup(); t.store.set('institutions/t1/students/ST-TWIN01', { name: 'Twin', className: 'C1', guardianMobile: '9222222222', status: 'active' }); t.store.set('institutions/t1/students/ST-TWIN02', { name: 'Twin', className: 'C2', guardianMobile: '9222222222', status: 'active' });
  const rows = [{ studentId: 'ST-EXIST1', duesSession: '2026', amount: '2000', asOf: '31-03-2026' }, { name: 'Asha Rao', guardianMobile: '90000 00001', duesSession: '2026', amount: '100' }, { name: 'Twin', guardianMobile: '9222222222', duesSession: '2026', amount: '5' }, { studentId: 'ST-NOPE99', duesSession: '2026', amount: '5' }, { studentId: 'ST-EXIST1', duesSession: '2026', amount: '' }];
  const p = await t.api.preview(t.ctx, { kind: 'dues', rows }); assert.deepEqual(p.rows.map((x) => x.status), ['ok', 'duplicate', 'error', 'error', 'error']); assert.match(p.rows[2].errors[0], /More than one/);
  const r = await t.api.commit(t.ctx, { kind: 'dues', importId: 'import-0000005', rows }); assert.equal(r.summary.imported, 1); assert.equal(r.summary.importedDuesPaise, 200000);
  const again = await t.api.commit(t.ctx, { kind: 'dues', importId: 'import-0000006', rows: [rows[0]] }); assert.equal(again.summary.imported, 1); assert.equal(again.rows[0].bookedPaise, 200000); assert.equal([...t.store.keys()].filter((k) => k.includes('/feeCharges/')).length, 1); // same student and session: the first balance stays
});
test('076 reconciliation: file total, accepted, rejected and booked agree; a changed charge shows as a mismatch', async () => {
  const t = setup(); const r = await t.api.commit(t.ctx, { kind: 'students', mode: 'existing', importId: 'import-0000007', rows: [good(), good({ name: 'Chitra', guardianMobile: '9000000003', previousDues: '700' }), good({ name: 'Bad', guardianMobile: 'x', previousDues: '300' })] });
  assert.deepEqual([r.summary.fileDuesPaise, r.summary.acceptedDuesPaise, r.summary.notImportedDuesPaise, r.summary.importedDuesPaise], [250000, 220000, 30000, 220000]);
  const rec = await t.api.reconcile(t.ctx, { importId: r.importId }); assert.equal(rec.balanced, true); assert.equal(rec.bookedPaise, 220000); assert.equal(rec.rejectedDuesPaise, 30000); assert.equal(rec.mismatches, 0);
  const cid = r.rows.find((x) => x.chargeId).chargeId; t.store.get('institutions/t1/feeCharges/' + cid).originalAmountPaise = 1; const rec2 = await t.api.reconcile(t.ctx, { importId: r.importId }); assert.equal(rec2.balanced, false); assert.equal(rec2.mismatches, 1);
  assert.equal((await t.api.list(t.ctx)).items.length, 1);
});
test('069 registration modes: existing keeps the original joining date and bills from this month; new uses today', async () => {
  const t = setup(); const e = await t.api.commit(t.ctx, { kind: 'students', mode: 'existing', importId: 'import-0000008', rows: [good({ previousDues: '' })] }); const sE = t.store.get('institutions/t1/students/' + e.rows[0].studentId);
  const n = await t.api.commit(t.ctx, { kind: 'students', mode: 'new', importId: 'import-0000009', rows: [good({ name: 'Newbie', guardianMobile: '9333333333', joiningDate: '', previousDues: '' })] }); const sN = t.store.get('institutions/t1/students/' + n.rows[0].studentId);
  assert.deepEqual([sE.joiningDate, sE.feeStartCycle], ['2024-06-15', '2026-12']); assert.deepEqual([sN.joiningDate, sN.feeStartCycle], [TODAY, '2026-12']);
});
