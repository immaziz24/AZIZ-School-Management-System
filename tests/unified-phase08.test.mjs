import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeNotify, plan, normalizePrefs } = require('../functions/notify.js');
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
const P = normalizePrefs({});
const stu = (id, o = {}) => ({ id, name: 'Asha', guardianName: 'Ravi', guardianMobile: '9000000001', status: 'active', ...o });
const chg = (id, studentId, dueDate, bal, o = {}) => ({ id, studentId, dueDate, balancePaise: bal, cycle: dueDate.slice(0, 7), title: 'Monthly fee', ...o });
const run = (o) => plan({ students: [stu('ST-A')], charges: [], promotions: [], sessions: [], inst: { name: 'Bright' }, prefs: P, today: TODAY, ...o });
const kinds = (r) => r.map((x) => x.kind).sort();
test('077 due soon: only charges due within the window, only money still owed', () => {
  const r = run({ charges: [chg('C1', 'ST-A', '2026-12-13', 80000), chg('C2', 'ST-A', '2026-12-30', 80000), chg('C3', 'ST-A', '2026-12-12', 0)] });
  assert.deepEqual(kinds(r), ['dueSoon']); assert.match(r[0].message, /Rs 800.*13-12-2026/); assert.match(r[0].message, /ignore this message if you have already paid/); assert.equal(r[0].audience, 'guardian');
});
test('078 overdue: one message per student with the total, repeat only after the chosen gap', () => {
  const cs = [chg('C1', 'ST-A', '2026-10-05', 80000), chg('C2', 'ST-A', '2026-11-05', 50000)]; const a = run({ charges: cs }); assert.equal(a.length, 1); assert.match(a[0].message, /Rs 1,300.*05-10-2026/);
  const sameWeek = run({ charges: cs, today: '2026-12-12' }); const later = run({ charges: cs, today: '2026-12-25' }); const wk = (d) => Math.floor(Date.parse(d) / 86400000 / 7); assert.equal(a[0].dedupeKey === sameWeek[0].dedupeKey, wk('2026-12-11') === wk('2026-12-12')); assert.notEqual(a[0].dedupeKey, later[0].dedupeKey);
});
test('no misleading fee reminders: waived/paid, stopped, opted-out, currently paused, and suspended-period charges are all left out', () => {
  const cs = [chg('C1', 'ST-A', '2026-12-13', 80000), chg('C2', 'ST-A', '2026-11-05', 80000)];
  assert.deepEqual(kinds(run({ charges: [chg('C1', 'ST-A', '2026-12-13', 0)] })), []); assert.deepEqual(kinds(run({ students: [stu('ST-A', { status: 'inactive' })], charges: cs })), []); assert.deepEqual(kinds(run({ students: [stu('ST-A', { status: 'archived' })], charges: cs })), []);
  assert.deepEqual(kinds(run({ students: [stu('ST-A', { noReminders: true })], charges: cs })), []);
  assert.deepEqual(kinds(run({ students: [stu('ST-A', { inactivePeriods: [{ from: '2026-12-01', to: null, kind: 'paused' }] })], charges: cs })).filter((k) => k.startsWith('due') || k === 'overdue'), []);
  const suspended = stu('ST-A', { inactivePeriods: [{ from: '2026-11-01', to: '2026-11-20', kind: 'paused' }] }); assert.deepEqual(kinds(run({ students: [suspended], charges: [cs[1]] })), []);
  assert.deepEqual(kinds(run({ students: [suspended], charges: [cs[1]], inst: { feePolicy: { pauseFee: 'keep' } } })), ['overdue']);
  assert.deepEqual(kinds(run({ charges: cs, prefs: normalizePrefs({ kinds: { overdue: false } }) })), ['dueSoon']);
});
test('079/080 pause and resume confirmations only for recent changes, with the dates', () => {
  const s = stu('ST-A', { inactivePeriods: [{ from: '2026-12-10', to: '2026-12-11', kind: 'paused' }, { from: '2026-06-01', to: '2026-06-20', kind: 'paused' }] }); const r = run({ students: [s] });
  assert.deepEqual(kinds(r), ['pause', 'resume']); assert.match(r.find((x) => x.kind === 'pause').message, /paused from 10-12-2026/); assert.match(r.find((x) => x.kind === 'resume').message, /resume on 11-12-2026/);
  assert.deepEqual(kinds(run({ students: [stu('ST-A', { inactivePeriods: [{ from: '2027-01-01', to: null }] })] })), []);
});
test('081 promotion message by kind; not-continuing sends nothing', () => {
  const pm = (id, kind, on = '2026-12-10') => ({ id, studentId: 'ST-A', kind, status: 'applied', on, fromClass: 'Class 5', toClass: 'Class 6' });
  const r = run({ promotions: [pm('PM-1', 'promote'), pm('PM-2', 'not-continuing'), pm('PM-3', 'promote', '2026-01-01'), { ...pm('PM-4', 'promote'), status: 'reversed' }] }); assert.equal(r.length, 1); assert.match(r[0].message, /promoted to Class 6/);
});
test('082/083 owner-only: session renewal when no next session exists; long pause follow-up', () => {
  const ss = [{ id: 'SS-1', name: '2026', startDate: '2026-01-01', endDate: '2026-12-31' }]; assert.deepEqual(kinds(run({ sessions: ss })), ['renewal']); assert.equal(run({ sessions: ss })[0].audience, 'owner');
  assert.deepEqual(kinds(run({ sessions: [...ss, { id: 'SS-2', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }] })), []);
  const l = run({ students: [stu('ST-A', { status: 'inactive', inactivePeriods: [{ from: '2026-10-01', to: null, kind: 'paused' }] })] }); assert.deepEqual(kinds(l), ['longPause']); assert.equal(l[0].audience, 'owner'); assert.match(l[0].title, /71 days/);
});
function setup() {
  const f = fake(); const S = f.store; S.set('institutions/t1', { name: 'Bright' }); S.set('institutions/t1/students/ST-AAA111', { name: 'Asha', guardianName: 'Ravi', guardianMobile: '9000000001', status: 'active' });
  S.set('institutions/t1/feeCharges/C1', { studentId: 'ST-AAA111', dueDate: '2026-12-13', cycle: '2026-12', balancePaise: 80000, title: 'Fee' });
  const api = makeNotify({ db: f.db, HttpsError, Timestamp: { now: () => ({ toMillis: () => 9 }) }, text, validDate: () => true, todayIST: () => TODAY, studentIdRe: /^ST-[A-Z0-9]{6,20}$/ });
  const ctx = { uid: 'u1', tenantId: 't1', get inst() { return S.get('institutions/t1'); }, ref: f.db.doc('institutions/t1'), doc: (p) => f.db.doc('institutions/t1/' + p), col: (p) => f.db.collection('institutions/t1/' + p) }; return { ...f, api, ctx };
}
test('dedupe: refreshing again makes nothing new; a sent item is not made pending again', async () => {
  const t = setup(); const a = await t.api.refresh(t.ctx); const b = await t.api.refresh(t.ctx); assert.equal(a.made, 1); assert.equal(b.made, 0);
  const l = await t.api.list(t.ctx, {}); await t.api.mark(t.ctx, { id: l.items[0].id, action: 'sent', channel: 'whatsapp' }); await t.api.refresh(t.ctx); assert.equal((await t.api.list(t.ctx, {})).items.length, 0); const sent = await t.api.list(t.ctx, { status: 'sent' }); assert.equal(sent.items[0].deliveries[0].channel, 'whatsapp');
});
test('stale reminders are cleared: once the fee is paid the pending reminder disappears instead of being shown', async () => {
  const t = setup(); await t.api.refresh(t.ctx); t.store.get('institutions/t1/feeCharges/C1').balancePaise = 0; const l = await t.api.list(t.ctx, {}); assert.equal(l.items.length, 0); assert.equal((await t.api.list(t.ctx, { status: 'cleared' })).items.length, 1);
});
test('084 consent: stopping reminders dismisses pending guardian messages and blocks new ones; allowing again works; prefs are cleaned', async () => {
  const t = setup(); await t.api.refresh(t.ctx); await t.api.consent(t.ctx, { studentId: 'ST-AAA111', allow: false }); assert.equal((await t.api.list(t.ctx, {})).items.length, 0); assert.equal((await t.api.refresh(t.ctx)).checked, 0); assert.equal((await t.api.optedOut(t.ctx)).items.length, 1);
  await assert.rejects(() => t.api.mark(t.ctx, { id: 'NF-0000000000000000', action: 'sent', channel: 'sms' }), /Unknown/); await t.api.consent(t.ctx, { studentId: 'ST-AAA111', allow: true }); assert.equal((await t.api.refresh(t.ctx)).checked, 1);
  const p = await t.api.prefsSave(t.ctx, { prefs: { dueSoonDays: 99, channels: { email: true, sms: 'yes' }, kinds: { overdue: false } } }); assert.equal(p.prefs.dueSoonDays, 3); assert.equal(p.prefs.channels.email, true); assert.equal(p.prefs.kinds.overdue, false); assert.equal(p.prefs.kinds.dueSoon, true); assert.equal((await t.api.prefsGet(t.ctx)).prefs.kinds.overdue, false);
});
test('a send cannot be logged for an opted-out guardian even if the item was already open', async () => {
  const t = setup(); await t.api.refresh(t.ctx); const id = (await t.api.list(t.ctx, {})).items[0].id; t.store.get('institutions/t1/students/ST-AAA111').noReminders = true; await assert.rejects(() => t.api.mark(t.ctx, { id, action: 'sent', channel: 'whatsapp' }), /asked not to receive/);
  await t.api.mark(t.ctx, { id, action: 'dismiss' }); assert.equal((await t.api.list(t.ctx, { status: 'dismissed' })).items.length, 1);
});
