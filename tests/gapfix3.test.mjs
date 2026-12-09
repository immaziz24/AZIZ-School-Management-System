// Gap-fix batch 3 unit tests: push quiet hours (150), per-school rate limits (108), approval rules (156).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { needsApproval, approvalLimit, PO_NEXT, poSummary } from '../public/gapfix2.mjs';

const require = createRequire(import.meta.url);
const { validQuiet, inQuiet, quietEndsAtMs, DEFAULT_LIMITS, limitFor, decide, makeGate } = require('../functions/gate.js');

// India time is UTC+5:30. at('22:00') is 22:00 India time on 2026-12-08.
const at = (hhmm) => Date.parse('2026-12-08T' + hhmm + ':00+05:30');
const night = { on: true, start: '21:00', end: '07:00' };

test('150: quiet hours that cross midnight cover the evening and the early morning, not the day', () => {
  assert.equal(inQuiet(at('22:00'), night), true);
  assert.equal(inQuiet(at('21:00'), night), true, 'the start is inside');
  assert.equal(inQuiet(at('03:30'), night), true);
  assert.equal(inQuiet(at('06:59'), night), true);
  assert.equal(inQuiet(at('07:00'), night), false, 'the end is outside');
  assert.equal(inQuiet(at('12:00'), night), false);
  assert.equal(inQuiet(at('20:59'), night), false);
});

test('150: quiet hours inside one day, switched off, and bad settings', () => {
  const lunch = { on: true, start: '13:00', end: '14:00' };
  assert.equal(inQuiet(at('13:30'), lunch), true);
  assert.equal(inQuiet(at('14:00'), lunch), false);
  assert.equal(inQuiet(at('22:00'), { ...night, on: false }), false);
  assert.equal(inQuiet(at('22:00'), null), false);
  assert.equal(inQuiet(at('22:00'), { on: true, start: '21:00', end: '21:00' }), false);
  assert.equal(validQuiet({ on: true, start: '9:00', end: '07:00' }), false);
  assert.equal(validQuiet(night), true);
});

test('150: a held message is released exactly when the quiet hours end', () => {
  assert.equal(quietEndsAtMs(at('22:00'), night), at('07:00') + 86400000);
  assert.equal(quietEndsAtMs(at('03:00'), night), at('07:00'));
  assert.equal(quietEndsAtMs(at('06:59'), night), at('07:00'));
});

test('108: every protected action has a default allowance, and an override must be a sensible whole number', () => {
  for (const bucket of ['owner-actions', 'restore', 'restore-preview', 'fee-reminders', 'desk-actions', 'password-reset', 'promote', 'push']) assert.ok(DEFAULT_LIMITS[bucket].max >= 1, bucket);
  assert.equal(limitFor(null, 's1', 'restore').max, 5);
  assert.equal(limitFor(null, 's1', 'unknown'), null);
  assert.equal(limitFor({ defaults: { restore: 9 } }, 's1', 'restore').max, 9);
  assert.equal(limitFor({ defaults: { restore: 9 }, schools: { s1: { restore: 2 } } }, 's1', 'restore').max, 2, 'the school figure wins');
  assert.equal(limitFor({ defaults: { restore: 9 }, schools: { s1: { restore: 2 } } }, 's2', 'restore').max, 9, 'another school gets the default');
  assert.equal(limitFor({ defaults: { restore: 0 } }, 's1', 'restore').max, 5, 'zero is ignored');
  assert.equal(limitFor({ defaults: { restore: 2.5 } }, 's1', 'restore').max, 5, 'a fraction is ignored');
  assert.equal(limitFor({ defaults: { restore: '9' } }, 's1', 'restore').max, 5, 'text is ignored');
});

test('108: the window counts, blocks at the limit, counts blocks, and resets after the window', () => {
  const limit = { max: 3, windowMs: 3600000 };
  let state = null;
  for (let i = 0; i < 3; i += 1) { const r = decide(state, 1000 + i, limit); assert.equal(r.ok, true); state = r.state; }
  const blocked = decide(state, 5000, limit);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.state.blocked, 1);
  assert.equal(blocked.retryAfterMs, 1000 + 3600000 - 5000);
  assert.equal(decide(blocked.state, 6000, limit).state.blocked, 2);
  const later = decide(blocked.state, 1000 + 3600000, limit);
  assert.equal(later.ok, true);
  assert.equal(later.state.count, 1);
});

// A small in-memory database with just what the gate uses.
function fakeDb(seed = {}) {
  const store = new Map(Object.entries(seed)); let next = 1;
  const ref = (path) => ({ path, async get() { return { exists: store.has(path), data: () => store.get(path), ref: this }; }, async update(d) { store.set(path, { ...store.get(path), ...d }); }, async delete() { store.delete(path); } });
  return {
    store,
    doc: ref,
    collection: (path) => ({
      async add(d) { store.set(path + '/Q' + next++, d); },
      async get() { const docs = [...store.keys()].filter((k) => k.startsWith(path + '/')).map((k) => ({ id: k, data: () => store.get(k), ref: ref(k) })); return { docs, empty: docs.length === 0 }; },
    }),
    async runTransaction(fn) { return fn({ get: (r) => r.get(), set: (r, d) => { store.set(r.path, d); } }); },
  };
}
const quiet = { logger: { warn() {}, error() {}, info() {} } };
class Err extends Error { constructor(code, message) { super(message); this.code = code; } }

test('108: the gate stops a school at its limit, tells it to wait, and does not touch another school', async () => {
  const db = fakeDb({ 'platformConfig/rateLimits': { schools: { s1: { restore: 2 } } } });
  const gate = makeGate({ db, ...quiet, now: () => 1000 });
  await gate.enforceRate('s1', 'restore', Err);
  await gate.enforceRate('s1', 'restore', Err);
  await assert.rejects(() => gate.enforceRate('s1', 'restore', Err), (e) => e.code === 'resource-exhausted' && /minute/.test(e.message));
  await gate.enforceRate('s2', 'restore', Err);
  assert.equal(db.store.get('schools/s1/rateLimits/restore').blocked, 1);
});

test('108: a broken counter never blocks real work', async () => {
  const db = { doc() { throw new Error('down'); }, runTransaction() { throw new Error('down'); }, collection() { throw new Error('down'); } };
  const gate = makeGate({ db, ...quiet });
  await gate.enforceRate('s1', 'restore', Err);
  const r = await gate.pushOrQueue('s1', { kind: 'all' }, { title: 't' }, async () => 4);
  assert.equal(r.sent, 4, 'push still goes out');
});

test('150: a notice sent at night is held, and goes out once, after the quiet hours end', async () => {
  let t = at('22:00'); const sent = [];
  const db = fakeDb({ 'schools/s1/settings/pushQuiet': night });
  const gate = makeGate({ db, ...quiet, now: () => t });
  const send = async (school, audience, data) => { sent.push(data.title); return 1; };
  const first = await gate.pushOrQueue('s1', { kind: 'all' }, { title: 'Holiday' }, send);
  assert.deepEqual([first.queued, first.sent, sent.length], [true, 0, 0]);
  t = at('23:00'); await gate.releaseQueue('s1', send);
  assert.equal(sent.length, 0, 'still night');
  t = at('07:05') + 86400000; const out = await gate.releaseQueue('s1', send);
  assert.equal(out.released, 1);
  assert.deepEqual(sent, ['Holiday']);
  assert.equal((await gate.releaseQueue('s1', send)).released, 0, 'not sent twice');
});

test('150: in the daytime, or with quiet hours off, a notice is sent at once; if the owner moves the window, a held one waits for it', async () => {
  const send = async () => 2;
  let db = fakeDb({ 'schools/s1/settings/pushQuiet': night });
  assert.equal((await makeGate({ db, ...quiet, now: () => at('12:00') }).pushOrQueue('s1', { kind: 'all' }, {}, send)).sent, 2);
  db = fakeDb();
  assert.equal((await makeGate({ db, ...quiet, now: () => at('23:00') }).pushOrQueue('s1', { kind: 'all' }, {}, send)).sent, 2);
  db = fakeDb({ 'schools/s1/settings/pushQuiet': night });
  let t = at('22:00'); const gate = makeGate({ db, ...quiet, now: () => t });
  await gate.pushOrQueue('s1', { kind: 'all' }, { title: 'x' }, send);
  db.store.set('schools/s1/settings/pushQuiet', { on: true, start: '21:00', end: '09:00' });
  t = at('08:00') + 86400000; const r = await gate.releaseQueue('s1', send);
  assert.equal(r.released, 0, 'the new window runs until 09:00');
});

test('108: a school over its push allowance has further notices dropped', async () => {
  const db = fakeDb({ 'platformConfig/rateLimits': { schools: { s1: { push: 1 } } } });
  const gate = makeGate({ db, ...quiet, now: () => at('12:00') });
  const send = async () => 1;
  assert.equal((await gate.pushOrQueue('s1', { kind: 'all' }, {}, send)).sent, 1);
  assert.equal((await gate.pushOrQueue('s1', { kind: 'all' }, {}, send)).limited, true);
});

test('156: an approval rule applies by kind, only while on, and at or above the amount', () => {
  const rules = [{ kind: 'purchaseOrder', over: 50000, active: true }, { kind: 'expense', over: 10000 }, { kind: 'purchaseOrder', over: 1000, active: false }];
  assert.equal(needsApproval(rules, 'purchaseOrder', 50000), true);
  assert.equal(needsApproval(rules, 'purchaseOrder', 49999), false, 'the switched-off rule does not count');
  assert.equal(needsApproval(rules, 'expense', 10000), true, 'a rule with no active field counts as on');
  assert.equal(needsApproval([], 'expense', 999999), false);
  assert.equal(approvalLimit(rules, 'purchaseOrder'), 50000);
  assert.equal(approvalLimit([], 'expense'), Infinity);
  assert.deepEqual(PO_NEXT.awaiting, ['ordered', 'cancelled']);
  assert.equal(poSummary([{ status: 'awaiting', quantity: 2, rate: 100 }]).open, 1, 'a waiting order is still open');
});

test('wiring: the server uses the gate, and the page has the controls', () => {
  const idx = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  assert.match(idx, /makeGate\(\{ db, logger \}\)/);
  assert.match(idx, /requireOwner\(request, 'restore'\)/);
  assert.match(idx, /requireOwner\(request, 'restore-preview'\)/);
  assert.match(idx, /requireOwner\(request, 'fee-reminders'\)/);
  for (const bucket of ['desk-actions', 'password-reset', 'promote']) assert.match(idx, new RegExp("rateGate\\(schoolId, '" + bucket + "'\\)"), bucket);
  assert.match(idx, /gate\.pushOrQueue\(event\.params\.schoolId, audience/);
  assert.match(idx, /exports\.releaseHeldPush = onSchedule/);
  const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of ['quiet-on', 'quiet-start', 'quiet-end', 'quiet-save']) assert.ok(page.includes('id="' + id + '"'), id);
  assert.ok(/<select name="kind">[\s\S]*purchaseOrder/.test(page), 'rule kind select');
  const js = readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
  assert.ok(js.includes("'settings', 'pushQuiet'"));
  assert.ok(js.includes('purchase order(s) waiting for approval'));
  assert.ok(js.includes("'awaiting'"));
});
