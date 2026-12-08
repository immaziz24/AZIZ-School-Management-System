// Firestore rules tests for gap-fix batch 2: locked pay runs, budgets, purchase orders, hostel roll call, canteen stock and diet, prepaid canteen ledger. Synthetic records only.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz';
if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
const base = `http://${host}/v1/projects/${project}/databases/(default)/documents`;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenFor = (uid) => {
  const now = Math.floor(Date.now() / 1000);
  return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({
    iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid,
    iat: now, auth_time: now, exp: now + 3600,
    email: uid + '@example.com', email_verified: true,
    firebase: { sign_in_provider: 'password', identities: {} },
  }) + '.';
};
const ADMIN = 'owner'; // Emulator-only token that bypasses rules, used for seeding.

const encode = (value) => {
  if (typeof value === 'string') return { stringValue: value };
  if (typeof value === 'boolean') return { booleanValue: value };
  if (value && typeof value === 'object' && value.ts) return { timestampValue: value.ts };
  if (value && typeof value === 'object' && !Array.isArray(value)) return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, x]) => [k, encode(x)])) } };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (Number.isInteger(value)) return { integerValue: String(value) };
  if (typeof value === 'number') return { doubleValue: value };
  throw new Error('Unsupported value');
};
const fields = (data) => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, encode(value)]));
const headers = (who) => ({
  'Content-Type': 'application/json',
  ...(who ? { Authorization: 'Bearer ' + (who === ADMIN ? ADMIN : tokenFor(who)) } : {}),
});
const call = async (method, who, path, data) => {
  const response = await fetch(base + '/' + path, {
    method, headers: headers(who), ...(data ? { body: JSON.stringify({ fields: fields(data) }) } : {}),
  });
  await response.arrayBuffer();
  return response.status;
};
const set = (who, path, data) => call('PATCH', who, path, data);
const get = (who, path) => call('GET', who, path);
const remove = (who, path) => call('DELETE', who, path);
const allowed = async (promise, label) => assert.equal(await promise, 200, label);
const denied = async (promise, label) => assert.equal(await promise, 403, label);

// Structured query over REST, so list rules can be tested with the filters the app uses.
const query = async (who, parent, collectionId, filters) => {
  const fieldFilter = ([field, value]) => ({ fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: encode(value) } });
  const where = filters.length === 0 ? undefined : filters.length === 1 ? fieldFilter(filters[0])
    : { compositeFilter: { op: 'AND', filters: filters.map(fieldFilter) } };
  const response = await fetch(`${base}${parent ? '/' + parent : ''}:runQuery`, {
    method: 'POST', headers: headers(who),
    body: JSON.stringify({ structuredQuery: { from: [{ collectionId }], ...(where ? { where } : {}) } }),
  });
  await response.arrayBuffer();
  return response.status;
};


const A = 'schools/abcd-school';
const P = (collection, id) => `${A}/${collection}/${id}`;
const profile = { name: 'ABCD School', contactEmail: 'n@s.in', phone: '98300 00000', address: 'Town' };

beforeEach(async () => {
  const cleared = await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  assert.equal(cleared.status, 200);
  const seed = [
    [A, profile],
    [`${A}/members/owner-a`, { role: 'owner', active: true }],
    [`${A}/members/t1`, { role: 'teacher', active: true }],
    [`${A}/members/par`, { role: 'parent', active: true }],
    [P('billing', 'main'), { plan: 'standard', status: 'active', monthlyPrice: 500 }],
    [P('students', 'asha'), { name: 'Asha Rao', admissionNo: '101', status: 'active' }],
  ];
  for (const [seedPath, data] of seed) assert.equal(await set(ADMIN, seedPath, data), 200, seedPath);
});

const pay = { staffUid: 't1', month: '2026-11', basic: 30000, allowances: 2000, deductions: 1000, paidOn: '2026-12-01' };

test('134: a locked pay run cannot be changed or removed, and unlocking changes nothing but the lock', async () => {
  await allowed(set('owner-a', P('payroll', 't1_2026-11'), pay), 'owner saves a salary record');
  await allowed(set('owner-a', P('payroll', 't1_2026-11'), { ...pay, locked: true, lockedOn: '2026-12-02' }), 'owner locks it');
  await denied(set('owner-a', P('payroll', 't1_2026-11'), { ...pay, basic: 99999, locked: true, lockedOn: '2026-12-02' }), 'edit while locked');
  await denied(set('owner-a', P('payroll', 't1_2026-11'), { ...pay, basic: 99999 }), 'edit and unlock in one go');
  await denied(remove('owner-a', P('payroll', 't1_2026-11')), 'delete while locked');
  await allowed(set('owner-a', P('payroll', 't1_2026-11'), pay), 'unlock only');
  await allowed(set('owner-a', P('payroll', 't1_2026-11'), { ...pay, basic: 31000 }), 'edit after unlock');
  await allowed(remove('owner-a', P('payroll', 't1_2026-11')), 'delete after unlock');
});

test('134: only the owner can lock, and the lock field must be true with a real date', async () => {
  await allowed(set('owner-a', P('payroll', 't1_2026-10'), { ...pay, month: '2026-10' }), 'seed');
  await denied(set('t1', P('payroll', 't1_2026-10'), { ...pay, month: '2026-10', locked: true, lockedOn: '2026-12-02' }), 'teacher locks');
  await denied(set('owner-a', P('payroll', 't1_2026-10'), { ...pay, month: '2026-10', locked: false }), 'locked false is not stored');
  await denied(set('owner-a', P('payroll', 't1_2026-10'), { ...pay, month: '2026-10', locked: true, lockedOn: 'yesterday' }), 'bad lock date');
});

test('149: budgets are owner-only records with a real month and a positive amount', async () => {
  const b = { category: 'Electricity', month: '2026-12', amount: 20000 };
  await allowed(set('owner-a', P('budgets', 'BG-1'), b), 'owner creates');
  await allowed(get('owner-a', P('budgets', 'BG-1')), 'owner reads');
  await denied(get('par', P('budgets', 'BG-1')), 'parent reads');
  await denied(set('t1', P('budgets', 'BG-2'), b), 'teacher creates');
  await denied(set('owner-a', P('budgets', 'BG-3'), { ...b, amount: 0 }), 'zero amount');
  await denied(set('owner-a', P('budgets', 'BG-4'), { ...b, month: '2026-13' }), 'bad month');
  await denied(set('owner-a', P('budgets', 'BG-5'), { ...b, extra: 'x' }), 'unknown field');
  await allowed(remove('owner-a', P('budgets', 'BG-1')), 'owner removes');
});

test('120: purchase orders follow the draft, ordered, received, cancelled list and keep whole numbers', async () => {
  const o = { vendor: 'Sharma Stationers', item: 'Chalk boxes', quantity: 20, rate: 45, date: '2026-12-08', status: 'draft' };
  await allowed(set('owner-a', P('purchaseOrders', 'PO-1'), o), 'owner creates');
  await allowed(set('owner-a', P('purchaseOrders', 'PO-1'), { ...o, status: 'received', receivedOn: '2026-12-10' }), 'owner receives');
  await denied(set('owner-a', P('purchaseOrders', 'PO-2'), { ...o, status: 'shipped' }), 'unknown status');
  await denied(set('owner-a', P('purchaseOrders', 'PO-3'), { ...o, quantity: 0 }), 'zero quantity');
  await denied(set('owner-a', P('purchaseOrders', 'PO-4'), { ...o, rate: -1 }), 'negative price');
  await denied(set('t1', P('purchaseOrders', 'PO-5'), o), 'teacher creates');
  await denied(get('par', P('purchaseOrders', 'PO-1')), 'parent reads');
});

test('144: hostel roll call is for a real student and a real roll or meal', async () => {
  const m = { studentId: 'asha', studentName: 'Asha Rao', roomId: 'HR-1', date: '2026-12-08', kind: 'Night', status: 'present' };
  await allowed(set('owner-a', P('hostelAttendance', 'HA-1'), m), 'owner marks');
  await allowed(set('owner-a', P('hostelAttendance', 'HA-1'), { ...m, status: 'leave' }), 'owner changes the mark');
  await denied(set('owner-a', P('hostelAttendance', 'HA-2'), { ...m, studentId: 'nobody' }), 'unknown student');
  await denied(set('owner-a', P('hostelAttendance', 'HA-3'), { ...m, kind: 'Tea' }), 'unknown meal');
  await denied(set('owner-a', P('hostelAttendance', 'HA-4'), { ...m, status: 'late' }), 'unknown status');
  await denied(set('t1', P('hostelAttendance', 'HA-5'), m), 'teacher marks');
});

test('145: canteen menu stock and diet, and meal plan diet and allergy, are checked', async () => {
  const menu = { day: 'Monday', meal: 'Lunch', items: 'Dal, rice', price: 40, diet: 'veg', allergens: 'milk', stock: 60 };
  await allowed(set('owner-a', P('canteenMenu', 'CM-1'), menu), 'menu with stock and diet');
  await denied(set('owner-a', P('canteenMenu', 'CM-2'), { ...menu, diet: 'fish' }), 'unknown diet');
  await denied(set('owner-a', P('canteenMenu', 'CM-3'), { ...menu, stock: -1 }), 'negative stock');
  const plan = { studentId: 'asha', studentName: 'Asha Rao', plan: 'Lunch', monthlyFee: 900, from: '2026-12-01', active: true };
  await allowed(set('owner-a', P('canteenPlans', 'CP-1'), { ...plan, diet: 'veg', allergy: 'peanut' }), 'plan with diet and allergy');
  await allowed(set('owner-a', P('canteenPlans', 'CP-2'), plan), 'plan without them still works');
  await denied(set('owner-a', P('canteenPlans', 'CP-3'), { ...plan, diet: 'fish' }), 'unknown diet on a plan');
  await denied(set('owner-a', P('canteenPlans', 'CP-4'), { ...plan, colour: 'red' }), 'unknown field on a plan');
});

test('145: the prepaid canteen ledger takes new entries only, never edits or removals', async () => {
  const e = { studentId: 'asha', studentName: 'Asha Rao', kind: 'topup', amount: 500, date: '2026-12-08' };
  await allowed(set('owner-a', P('canteenWallet', 'CW-1'), e), 'owner adds an entry');
  await denied(set('owner-a', P('canteenWallet', 'CW-1'), { ...e, amount: 5000 }), 'owner edits an entry');
  await denied(remove('owner-a', P('canteenWallet', 'CW-1')), 'owner removes an entry');
  await denied(set('owner-a', P('canteenWallet', 'CW-2'), { ...e, amount: 0 }), 'zero amount');
  await denied(set('owner-a', P('canteenWallet', 'CW-3'), { ...e, kind: 'refund' }), 'unknown kind');
  await denied(set('owner-a', P('canteenWallet', 'CW-4'), { ...e, studentId: 'nobody' }), 'unknown student');
  await denied(set('t1', P('canteenWallet', 'CW-5'), e), 'teacher adds an entry');
  await denied(get('par', P('canteenWallet', 'CW-1')), 'parent reads');
});
