// Shared fake world for the Mark 4 and Mark 5 verification tests (a Map standing in for Firestore).
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const E = require('../functions/earnings.js'); const P = require('../functions/passport.js'); const A = require('../functions/attendance.js'); const R = require('../functions/reliability.js');
export class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
export const Timestamp = { fromMillis: (ms) => ({ toMillis: () => ms }) };
export const T0 = Date.parse('2026-12-09T05:00:00Z'); // 10:30 in India
export const SCH = 'sch1'; export const CEN = 'ins-0123456789abcdef0123'; export const CEN2 = 'ins-fedcba9876543210fedc'; export const TUI = 'ins-aaaaaaaaaaaaaaaaaaaa'; export const TUI2 = 'ins-bbbbbbbbbbbbbbbbbbbb';
export const GOOD = 'TCHABCDEFGHJ'; const TOKEN = 'a'.repeat(30);

export function setup({ rateOk = true, plan = 'elite' } = {}) {
  const data = new Map(); let t = T0; let queue = Promise.resolve();
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { if (!data.has(p)) throw new Error('missing'); data.set(p, { ...data.get(p), ...v }); }, delete: async () => { data.delete(p); }, create: async (v) => { if (data.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } data.set(p, v); } }; }
  const ops = { '==': (a, b) => a === b, '>=': (a, b) => a >= b, '<=': (a, b) => a <= b };
  function query(col, filters = [], lim = 1000) { return { where: (f, op, v) => query(col, filters.concat([[f, op, v]]), lim), limit: (k) => query(col, filters, k), get: async () => ({ docs: children(col).filter((k) => filters.every(([f, op, v]) => ops[op](data.get(k)[f], v))).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c), runTransaction(fn) { const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => data.set(r.path, v)); return tx; }, update: (r, v) => { w.push(() => data.set(r.path, { ...data.get(r.path), ...v })); return tx; } }; const out = await fn(tx); w.forEach((f) => f()); return out; }); queue = run.catch(() => {}); return run; } };
  const mem = (uid, scope, scopeId, type, role, extra) => data.set('identityMemberships/' + uid + '_' + scopeId, { uid, scope, scopeId, type, role, status: 'active', active: true, startedMs: 1000, ...extra });
  data.set('schools/' + SCH, { name: 'Green Valley School' }); data.set('schools/' + SCH + '/billing/main', { plan, status: 'active' });
  data.set('schools/' + SCH + '/settings/location', { lat: 22.5, lng: 88.3, radiusM: 100, maxAccuracyM: 50, tzMinutes: 330, qrRequired: false, selfieRequired: false });
  data.set('schools/' + SCH + '/settings/shift', { start: '08:00', end: '16:00', graceMin: 10, breakMin: 30 });
  data.set('schools/' + SCH + '/members/teach1', { role: 'teacher', active: true }); data.set('schools/' + SCH + '/members/own', { role: 'owner', active: true });
  data.set('institutions/' + CEN, { name: 'Star Coaching', type: 'coaching', status: 'active' }); data.set('institutions/' + CEN2, { name: 'Other Coaching', type: 'coaching', status: 'active' });
  data.set('institutions/' + TUI, { name: 'Rina Tuition', type: 'tuition', status: 'active' }); data.set('institutions/' + TUI2, { name: 'Other Tuition', type: 'tuition', status: 'active' });
  mem('teach1', 'school', SCH, 'school', 'teacher'); mem('teach1', 'institution', CEN, 'coaching', 'teacher'); data.set('memberships/teach1_' + TUI, { uid: 'teach1', tenantId: TUI, role: 'owner', status: 'active' });
  data.set('memberships/teach2_' + TUI2, { uid: 'teach2', tenantId: TUI2, role: 'owner', status: 'active' });
  data.set('institutions/' + CEN + '/teachers/TC-ABC123', { name: 'Rina', auid: GOOD, linkedUid: 'teach1' });
  data.set('institutions/' + CEN + '/salaryPayments/SP1', { teacherId: 'TC-ABC123', amountPaise: 2000000, paidOn: '2026-12-03', method: 'bank', status: 'posted', allocations: [{ cycle: '2026-11', amountPaise: 2000000 }] });
  data.set('institutions/' + CEN + '/salaryPayments/SP2', { teacherId: 'TC-ABC123', amountPaise: 999900, paidOn: '2026-12-04', method: 'cash', status: 'reversed', allocations: [] });
  data.set('institutions/' + CEN + '/salaryPayments/SP3', { teacherId: 'TC-ABC123', amountPaise: 1500000, paidOn: '2026-11-03', method: 'bank', status: 'posted', allocations: [] });
  data.set('institutions/' + CEN + '/salaryPayments/SPX', { teacherId: 'TC-ZZZ999', amountPaise: 7777700, paidOn: '2026-12-03', method: 'bank', status: 'posted', allocations: [] });
  data.set('institutions/' + CEN + '/salaryDues/TC-ABC123_2026-12', { teacherId: 'TC-ABC123', cycle: '2026-12', balancePaise: 500000, amountPaise: 2000000 });
  data.set('institutions/' + TUI + '/payments/P1', { amountPaise: 100000, paidOn: '2026-12-02', method: 'gateway', status: 'posted' });
  data.set('institutions/' + TUI + '/payments/P2', { amountPaise: 50000, paidOn: '2026-12-02', method: 'cash', status: 'posted' });
  data.set('institutions/' + TUI + '/payments/P3', { amountPaise: 40000, paidOn: '2026-12-02', method: 'upi', status: 'pending' });
  data.set('institutions/' + TUI + '/payments/P4', { amountPaise: 30000, paidOn: '2026-12-02', method: 'cash', status: 'reversed' });
  data.set('institutions/' + TUI + '/expenses/E1', { kind: 'expense', amountPaise: 30000, date: '2026-12-05', method: 'cash', category: 'Rent' });
  data.set('institutions/' + TUI2 + '/payments/Q1', { amountPaise: 5555500, paidOn: '2026-12-02', method: 'gateway', status: 'posted' });
  data.set('teacherProfiles/teach1', { fullName: 'Rina Das', auid: GOOD, verificationStatus: 'verified', hasPhoto: true, subjects: ['Maths'], biography: 'Hello', mobile: '9876543210', dateOfBirth: '1990-01-01', visibility: { subjects: true } });
  data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'active', uid: 'teach1' });
  const members = { owner1: { tenantId: CEN, role: 'owner' }, owner2: { tenantId: CEN2, role: 'owner' } };
  const requireMember = async (request, d, roles) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { uid: request.auth.uid, tenantId: d.tenantId, role: m.role }; };
  const gate = { takeRate: async () => (rateOk ? { ok: true } : { ok: false, retryAfterMs: 120000 }) }; const clock = () => t; const logger = { warn() {} };
  const mkPassport = (owner) => P.makePassportApi({ db, gate, HttpsError, logger, clock, requireMember, requireScopeOwner: async (request) => owner(request) });
  const instOwner = async (request) => { const c = await requireMember(request, request.data, ['owner']); return { scope: 'institution', scopeId: c.tenantId, uid: c.uid }; };
  return { db, data, mem, tick: (ms) => { t += ms; }, gate, clock, earn: E.makeEarningsApi({ db, gate, HttpsError, logger, clock }), pass: mkPassport(instOwner), requireMember,
    att: A.makeAttendanceApi({ db, gate, HttpsError, logger, Timestamp, clock }), rel: R.makeReliabilityApi({ db, gate, HttpsError, clock, calendarSettings: async (uid, w) => { const ref = db.doc('teacherCalendarSettings/' + uid); const s = await ref.get(); const chk = R.staleCheck(w.baseVersion, s.exists ? s.data().updatedAtMs : 0); if (!chk.ok) return chk; const at = clock(); await ref.set({ ...(s.exists ? s.data() : {}), ...w.value, updatedAtMs: at }); return { ok: true, version: at }; } }) };
}
export const as = (uid, d) => ({ auth: { uid, token: { email_verified: true } }, data: d || {} });
export const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
export const RANGE = { from: '2026-12-01', to: '2026-12-31' };

