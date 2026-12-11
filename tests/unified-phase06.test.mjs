import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeStudent360, attendanceSummary, examSummary } = require('../functions/student360.js');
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
const ts = (ms) => ({ toMillis: () => ms });
const T0 = Date.parse('2026-04-10T05:00:00Z');
function setup() {
  const f = fake(); let n = 0; const S = f.store;
  S.set('institutions/t1', { name: 'Bright Tuition', currentSessionId: 'SS-NEW1', counters: {} });
  S.set('institutions/t1/sessions/SS-OLD1', { name: '2026' }); S.set('institutions/t1/sessions/SS-NEW1', { name: '2027' });
  S.set('institutions/t1/batches/BT-AAA111', { name: 'Maths A', className: 'Class 5' }); S.set('institutions/t1/batches/BT-BBB222', { name: 'Maths B', className: 'Class 6' });
  S.set('institutions/t1/students/ST-AAA111', { name: 'Asha', className: 'Class 6', batchId: 'BT-BBB222', status: 'active', joiningDate: '2026-04-10', guardianName: 'Ravi', guardianMobile: '9000000001', createdAt: ts(T0), subjects: ['Maths'] });
  S.set('institutions/t1/students/ST-SIB222', { name: 'Bela', className: 'Class 3', status: 'active', guardianMobile: '9000000001' }); S.set('institutions/t1/students/ST-AAB333', { name: 'asha', className: 'Class 6', status: 'active', guardianMobile: '9000000001' });
  S.set('institutions/t1/students/ST-AAA111/lifecycle/E1', { type: 'pause', effectiveDate: '2026-08-01', reason: 'Travel', createdAt: ts(T0 + 9e8), by: 'u1' });
  S.set('institutions/t1/promotions/PM-1', { studentId: 'ST-AAA111', kind: 'promote', status: 'applied', fromClass: 'Class 5', toClass: 'Class 6', fromBatchId: 'BT-AAA111', toBatchId: 'BT-BBB222', fromSubjects: ['Maths'], toSubjects: ['Maths'], on: '2026-11-30', createdAt: ts(T0 + 2e9), fromSessionId: 'SS-OLD1', toSessionId: 'SS-NEW1' });
  S.set('institutions/t1/sessionEnrollments/SS-OLD1_ST-AAA111', { studentId: 'ST-AAA111', sessionId: 'SS-OLD1', className: 'Class 5', batchId: 'BT-AAA111', status: 'promoted' });
  S.set('institutions/t1/exams/EX-1', { name: 'Unit 1', subject: 'Maths', maxMarks: 50, date: '2026-09-01' }); S.set('institutions/t1/marks/EX-1_ST-AAA111', { studentId: 'ST-AAA111', examId: 'EX-1', marks: 40 });
  for (const [d, st] of [['2026-12-01', 'present'], ['2026-12-02', 'absent'], ['2026-12-03', 'late'], ['2026-12-04', 'excused']]) S.set('institutions/t1/attendance/' + d + '_BT-BBB222_ST-AAA111', { studentId: 'ST-AAA111', batchId: 'BT-BBB222', date: d, status: st });
  const stmt = async (ctx) => ({ totals: { paidPaise: 100000, outstandingPaise: 50000, advancePaise: 0 }, sessions: [], charges: [], payments: [{ status: 'posted', paidOn: '2026-11-05', amountPaise: 100000, method: 'cash', receiptNo: 'R-1' }], adjustments: [{ kind: 'discount', reason: 'Sibling', ms: T0 }] });
  let outstanding = 50000;
  const api = makeStudent360({ db: f.db, HttpsError, Timestamp: { now: () => ts(T0 + 3e9) }, text, validDate: (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s, todayIST: () => TODAY, newId: (p) => p + '-' + String(++n).padStart(6, '0'), studentIdRe: /^ST-[A-Z0-9]{6,20}$/,
    statement: async (c, d) => { const r = await stmt(c, d); r.totals.outstandingPaise = outstanding; return r; }, canReach: async (c, st) => c.role === 'owner' || st.batchId === 'BT-BBB222' });
  const mk = (role) => ({ uid: role === 'owner' ? 'u1' : 'u2', role, tenantId: 't1', get inst() { return S.get('institutions/t1'); }, ref: f.db.doc('institutions/t1'), doc: (p) => f.db.doc('institutions/t1/' + p), col: (p) => f.db.collection('institutions/t1/' + p) });
  return { ...f, api, owner: mk('owner'), teacher: mk('teacher'), setOutstanding: (v) => { outstanding = v; } };
}
test('061 attendance: excused days do not count against the percentage; months are grouped', () => {
  const r = attendanceSummary([{ date: '2026-12-01', status: 'present' }, { date: '2026-12-02', status: 'absent' }, { date: '2026-12-03', status: 'late' }, { date: '2026-12-04', status: 'excused' }, { date: '2026-11-01', status: 'present' }]);
  assert.equal(r.percent, 75); assert.equal(r.days, 5); assert.equal(r.excused, 1); assert.deepEqual(r.months.map((m) => m.month), ['2026-12', '2026-11']); assert.equal(attendanceSummary([]).percent, null);
});
test('062 exams: percent per exam, absent kept out of the average', () => {
  const r = examSummary([{ percent: 80 }, { percent: 60 }, { percent: null }]); assert.equal(r.average, 70); assert.equal(r.taken, 2); assert.equal(r.absent, 1);
});
test('057/059/060/064 owner profile: one identity, enrolments, class history with names, lifecycle, joined-as', async () => {
  const t = setup(); const p = await t.api.profile(t.owner, { studentId: 'ST-AAA111' });
  assert.equal(p.student.id, 'ST-AAA111'); assert.equal(p.student.batch, 'Maths B'); assert.deepEqual(p.joinedAs, { className: 'Class 5', batch: 'Maths A', subjects: ['Maths'] });
  assert.equal(p.classHistory[0].fromClass, 'Class 5'); assert.equal(p.classHistory[0].toBatch, 'Maths B'); assert.equal(p.classHistory[0].session, '2027');
  assert.equal(p.enrollments[0].session, '2026'); assert.equal(p.enrollments[0].batch, 'Maths A'); assert.equal(p.lifecycle[0].what, 'Paused'); assert.equal(p.lifecycle[0].on, '2026-08-01'); assert.equal(p.lifecycle[0].actor, 'You');
  assert.deepEqual(p.duplicates.map((d) => d.id), ['ST-AAB333']); // same guardian and same name; the sibling Bela is not a duplicate
});
test('058 timeline: newest first, every row has effective date, recorded date, actor and detail', async () => {
  const t = setup(); const p = await t.api.profile(t.owner, { studentId: 'ST-AAA111' }); const on = p.timeline.map((x) => x.on);
  assert.deepEqual(on, [...on].sort().reverse()); for (const x of p.timeline) { assert.ok(x.on); assert.ok('recorded' in x && 'actor' in x && 'detail' in x && x.title); }
  const kinds = new Set(p.timeline.map((x) => x.kind)); for (const k of ['joined', 'lifecycle', 'class', 'payment', 'fee']) assert.ok(kinds.has(k), k);
});
test('061/062/063 numbers on the profile come from the real records', async () => {
  const t = setup(); const p = await t.api.profile(t.owner, { studentId: 'ST-AAA111' });
  assert.equal(p.key.attendancePercent, 66.7); assert.equal(p.attendance.recent[0].date, '2026-12-04'); assert.equal(p.key.examAverage, 80); assert.equal(p.exams.items[0].marks, 40);
  assert.equal(p.key.lifetimePaidPaise, 100000); assert.equal(p.key.outstandingPaise, 50000);
});
test('role limits: a teacher gets no money, no private notes, no documents, no guardian log, no guardian mobile', async () => {
  const t = setup(); await t.api.noteAdd(t.owner, { studentId: 'ST-AAA111', kind: 'private', text: 'Family issue, handle gently' }); await t.api.noteAdd(t.teacher, { studentId: 'ST-AAA111', text: 'Needs help with fractions' });
  await t.api.commAdd(t.owner, { studentId: 'ST-AAA111', channel: 'call', summary: 'Spoke about fees' }); await t.api.docSave(t.owner, { studentId: 'ST-AAA111', type: 'Birth certificate' });
  const o = await t.api.profile(t.owner, { studentId: 'ST-AAA111' }); assert.equal(o.notes.length, 2); assert.equal(o.comms.length, 1); assert.equal(o.docs.length, 1);
  const x = await t.api.profile(t.teacher, { studentId: 'ST-AAA111' }); assert.equal(x.fees, null); assert.equal(x.key.outstandingPaise, null); assert.deepEqual(x.notes.map((n) => n.kind), ['observation']); assert.equal(x.comms.length, 0); assert.equal(x.docs.length, 0); assert.equal(x.student.guardianMobile, '');
  assert.ok(!x.timeline.some((r) => ['payment', 'fee', 'guardian', 'document', 'certificate'].includes(r.kind) || /Private/.test(r.title))); assert.equal(JSON.stringify(x).includes('Family issue'), false); assert.equal(JSON.stringify(x).includes('9000000001'), false);
});
test('065 notes: teachers cannot write private notes or see students outside their batch; hide keeps the note', async () => {
  const t = setup(); await assert.rejects(() => t.api.noteAdd(t.teacher, { studentId: 'ST-AAA111', kind: 'private', text: 'secret' }), /owner/); await assert.rejects(() => t.api.noteAdd(t.teacher, { studentId: 'ST-SIB222', text: 'hello there' }), /batch/);
  await assert.rejects(() => t.api.profile(t.teacher, { studentId: 'ST-SIB222' }), /batch/); await assert.rejects(() => t.api.noteAdd(t.owner, { studentId: 'ST-AAA111', text: 'x' }), /3 characters/);
  const r = await t.api.noteAdd(t.teacher, { studentId: 'ST-AAA111', text: 'good effort today' }); await t.api.noteHide(t.teacher, { noteId: r.id, reason: 'typo' }); const n = t.store.get('institutions/t1/studentNotes/' + r.id); assert.equal(n.status, 'hidden'); assert.equal(n.text, 'good effort today');
  const o = await t.api.noteAdd(t.owner, { studentId: 'ST-AAA111', text: 'owner note' }); await assert.rejects(() => t.api.noteHide(t.teacher, { noteId: o.id }), /own notes/);
});
test('066 guardian log: channel and summary needed, no future dates', async () => {
  const t = setup(); await assert.rejects(() => t.api.commAdd(t.owner, { studentId: 'ST-AAA111', summary: 'hello' }), /how you contacted/); await assert.rejects(() => t.api.commAdd(t.owner, { studentId: 'ST-AAA111', channel: 'call', summary: 'hi there', on: '2027-01-01' }), /future/);
  const r = await t.api.commAdd(t.owner, { studentId: 'ST-AAA111', channel: 'whatsapp', summary: 'Fee reminder discussed', on: '2026-12-10' }); assert.ok(t.store.get('institutions/t1/studentComms/' + r.id).createdAt);
});
test('067 documents: a register only, ID numbers are refused; the same document can be updated', async () => {
  const t = setup(); await assert.rejects(() => t.api.docSave(t.owner, { studentId: 'ST-AAA111', type: 'Guardian ID seen', title: 'Aadhaar 123456789012' }), /ID or phone/); await assert.rejects(() => t.api.docSave(t.owner, { studentId: 'ST-AAA111', type: 'Nope' }), /document type/);
  const r = await t.api.docSave(t.owner, { studentId: 'ST-AAA111', type: 'Previous marksheet', status: 'pending' }); await t.api.docSave(t.owner, { studentId: 'ST-AAA111', docId: r.id, type: 'Previous marksheet', status: 'received' }); assert.equal(t.store.get('institutions/t1/studentDocs/' + r.id).status, 'received');
});
test('067 certificates: numbered in order, retry gives the same certificate, kept as issued, no-dues refused while money is owed', async () => {
  const t = setup(); const a = await t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'bonafide', idempotencyKey: 'key-00000001' }); const again = await t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'bonafide', idempotencyKey: 'key-00000001' });
  assert.equal(a.number, 'CERT-000001'); assert.equal(again.duplicate, true); assert.equal(again.id, a.id); const b = await t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'bonafide', idempotencyKey: 'key-00000002' }); assert.equal(b.number, 'CERT-000002');
  assert.equal(t.store.get('institutions/t1/certificates/' + a.id).snapshot.className, 'Class 6'); t.store.get('institutions/t1/students/ST-AAA111').className = 'Class 7'; assert.equal(t.store.get('institutions/t1/certificates/' + a.id).snapshot.className, 'Class 6');
  await assert.rejects(() => t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'feeclear', idempotencyKey: 'key-00000003' }), /owes 500 rupees/); t.setOutstanding(0); assert.equal((await t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'feeclear', idempotencyKey: 'key-00000003' })).number, 'CERT-000003');
  await assert.rejects(() => t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'leaving', idempotencyKey: 'key-00000004' }), /date to print/); await assert.rejects(() => t.api.certIssue(t.owner, { studentId: 'ST-AAA111', type: 'bonafide', idempotencyKey: 'x' }), /request key/);
});
