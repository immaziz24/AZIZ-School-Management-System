// Batch 63: parents pay 1, 2, 3 ... months online; online fee payment for schools only on the Growth and Elite plans.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const fg = require('../functions/fee-gateway.js'); const fin = require('../functions/school-finance.js');
const MASTER = crypto.randomBytes(32).toString('hex');
const SECRET = 'SchoolSecret1234567890';
// ---- Simulated Firestore ----
function fakeDb(seed) {
  const store = new Map(Object.entries(seed)); let n = 0;
  const snap = (path) => ({ exists: store.has(path), id: path.split('/').pop(), data: () => store.get(path), ref: ref(path) });
  function ref(path) {
    return { path, id: path.split('/').pop(), get: async () => snap(path), set: async (v) => { store.set(path, { ...v }); }, delete: async () => { store.delete(path); },
      update: async (v) => { if (!store.has(path)) throw new Error('missing ' + path); store.set(path, { ...store.get(path), ...v }); } };
  }
  function coll(path) {
    const q = (filters) => ({ where: (f, op, v) => q([...filters, [f, op, v]]), limit: () => q(filters),
      get: async () => { const docs = [...store.keys()].filter((k) => k.startsWith(path + '/') && !k.slice(path.length + 1).includes('/')).map(snap)
        .filter((d) => filters.every(([f, op, v]) => (op === '==' ? d.data()[f] === v : op === '>' ? d.data()[f] > v : true))); return { docs, size: docs.length, empty: !docs.length }; } });
    return { doc: (id) => ref(path + '/' + id), add: async (v) => { n += 1; store.set(path + '/A' + n, { ...v }); }, ...q([]) };
  }
  return { store, doc: (p) => ref(p), collection: (p) => coll(p),
    runTransaction: async (fn) => fn({ get: (r) => r.get(), update: (r, v) => { store.set(r.path, { ...store.get(r.path), ...v }); }, create: (r, v) => { if (store.has(r.path)) throw new Error('exists'); store.set(r.path, { ...v }); } }) };
}
class HttpsError extends Error { constructor(code, msg) { super(msg); this.code = code; } }

// ---- Simulated Razorpay: keyed by account; checks Basic auth like the real one ----
function fakeRazorpay(accounts) {
  const payments = {}; let n = 0; const calls = [];
  const fetchFn = async (url, opt) => {
    const [kid, sec] = Buffer.from(String(opt.headers.Authorization).slice(6), 'base64').toString().split(':');
    const path = url.replace('https://api.razorpay.com/v1', ''); calls.push(opt.method + ' ' + path);
    const res = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
    if (accounts[kid] !== sec) return res(401, { error: { description: 'Authentication failed' } });
    if (opt.method === 'POST' && path === '/orders') { n += 1; return res(200, { id: 'order_FAKE0000' + n, ...JSON.parse(opt.body) }); }
    if (path.startsWith('/payments?')) return res(200, { items: Object.values(payments).filter((p) => p.account === kid) });
    let m = path.match(/^\/payments\/(pay_\w+)$/); if (m) return payments[m[1]] ? res(200, payments[m[1]]) : res(400, { error: { description: 'not found' } });
    m = path.match(/^\/orders\/(order_\w+)\/payments$/); if (m) return res(200, { items: Object.values(payments).filter((p) => p.order_id === m[1]) });
    m = path.match(/^\/payments\/(pay_\w+)\/capture$/); if (m) { payments[m[1]].status = 'captured'; return res(200, payments[m[1]]); }
    return res(404, {});
  };
  return { fetchFn, payments, calls };
}
const owner = (data, uid = 'o1') => ({ auth: { uid, token: { email: 'owner@abcd.test' } }, data });
function setup(seed, accounts) {
  const db = fakeDb(seed); const rp = fakeRazorpay(accounts); const posted = [];
  const api = fg.makeFeeGateway({ db, Timestamp: { now: () => ({ toMillis: () => Date.now() }) }, HttpsError, logger: { warn() {}, error() {}, info() {} }, masterKey: () => MASTER, fetchFn: rp.fetchFn,
    today: () => '2026-12-23', newId: () => 'X',
    requireSchoolOwner: async (r) => { if (r.auth.uid !== 'o1') throw new HttpsError('permission-denied', 'Only the school owner can do this.'); return r.data.schoolId; },
    requireInstOwner: async (r, d) => ({ tenantId: d.tenantId, doc: (p) => db.doc('institutions/' + d.tenantId + '/' + p) }),
    monthsOwed: (sid, stu, y) => (global.__months || {})[y] || null,
    postInstitutionPayment: async (x) => { if (posted.some((p) => p.razorpayPaymentId === x.razorpayPaymentId)) return { receiptNo: 'R-000001', verifyToken: 'VT' }; posted.push(x); return { receiptNo: 'R-00000' + posted.length, verifyToken: 'VT' }; } });
  return { db, api, rp, posted };
}

const base = {
  'schools/abcd': { name: 'ABCD School' },
  'schools/abcd/familyAccess/p1': { active: true, studentId: 'stu-1', relation: 'parent' },
  'schools/abcd/enrollments/E1': { studentId: 'stu-1', yearId: '2026-27', classId: 'c6' },
  'schools/abcd/feeStructures/F1': { yearId: '2026-27', classId: 'c6', amount: 12000 },
};
const parent = (data) => ({ auth: { uid: 'p1', token: { email: 'parent@x.test' } }, data: { schoolId: 'abcd', studentId: 'stu-1', ...data } });

test('months are the open bills by due month, oldest first, with running totals', () => {
  const m = fin.monthsOfBills([{ dueOn: '2026-04-10', balancePaise: 150000 }, { dueOn: '2026-04-01', balancePaise: 350000 }, { dueOn: '2026-05-10', balancePaise: 150000 },
    { dueOn: '2026-06-10', balancePaise: 0 }, { dueOn: '2026-07-10', balancePaise: 150000, status: 'cancelled' }, { dueOn: '2026-08-10', balancePaise: 150000 }], '2026-05-02');
  assert.deepEqual(m.map((x) => [x.month, x.dueInr, x.cumulativeInr, x.overdue]), [['2026-04', 5000, 5000, true], ['2026-05', 1500, 6500, false], ['2026-08', 1500, 8000, false]]);
  assert.deepEqual(fg.throughMonthAmount(m, '2026-05'), { amount: 6500, count: 2, label: 'May 2026' });
  assert.match(fg.throughMonthAmount(m, '2026-06').error, /Choose the months/);
});

test('parent chooses 2 months: the order is for exactly those months; a made-up month is refused', async () => {
  global.__months = { '2026-27': [{ month: '2026-04', label: 'Apr 2026', dueInr: 3000, cumulativeInr: 3000 }, { month: '2026-05', label: 'May 2026', dueInr: 1000, cumulativeInr: 4000 }, { month: '2026-06', label: 'Jun 2026', dueInr: 1000, cumulativeInr: 5000 }] };
  const { api } = setup(base, { rzp_test_SCHOOL0001: SECRET });
  await api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET }));
  const info = await api.schoolInfo(parent({})); assert.equal(info.years[0].months.length, 3);
  const b = await api.schoolBegin(parent({ yearId: '2026-27', throughMonth: '2026-05', amount: 1 }));
  assert.equal(b.amountInr, 4000); assert.match(b.description, /2 months, up to May 2026/);
  await assert.rejects(api.schoolBegin(parent({ yearId: '2026-27', throughMonth: '2027-09' })), /Choose the months/);
  delete global.__months;
});

test('Light and Starter: no online payment (owner cannot switch it on, parents see none); Growth, Elite, a trial and older plans can', async () => {
  for (const [plan, status, ok] of [['light', 'active', false], ['starter', 'active', false], ['elite', 'active', true], ['growth', 'active', true], ['starter', 'trial', true], ['standard', 'active', true]]) {
    const { api, db } = setup({ ...base, 'schools/abcd/billing/main': { plan, status } }, { rzp_test_SCHOOL0001: SECRET });
    const g = await api.get(owner({ schoolId: 'abcd' })); assert.equal(g.planOk, ok, plan + ' ' + status);
    if (ok) { await api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET })); assert.equal((await api.schoolInfo(parent({}))).online, true); continue; }
    await assert.rejects(api.save(owner({ schoolId: 'abcd', keyId: 'rzp_test_SCHOOL0001', keySecret: SECRET })), /Growth and Elite/);
    db.store.set('payGateways/S_abcd', { keyId: 'rzp_test_SCHOOL0001', secret: fg.encrypt(MASTER, SECRET), enabled: true }); // saved before a downgrade
    let info = null; try { info = await api.schoolInfo(parent({})); } catch (e) { assert.match(e.message, /not part of this school's plan/); } // Light has no parent portal at all
    if (info) { assert.equal(info.online, false); assert.equal(info.planLocked, true); }
    await assert.rejects(api.schoolBegin(parent({ yearId: '2026-27' })), /Growth and Elite|not part of this school's plan/);
    await api.save(owner({ schoolId: 'abcd', enabled: false })); // switching it off is always allowed
  }
});

test('the parent screen offers 1, 2, 3 ... months and the owner box explains the plan lock', () => {
  const s = readFileSync(new URL('../public/fee-online.mjs', import.meta.url), 'utf8').replace(/\r/g, '');
  assert.match(s, /'How many months to pay'/); assert.match(s, /throughMonth: pick\.value/); assert.match(s, /v\.planOk === false/);
  assert.match(readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8'), /fee-online\.mjs\?v=fo-3/);
});
