// Gap-fix batch 13: hostel visitors and incidents (144), phone notification delivery (150), storage ledger (157), pay run audit (134)
// and school-wide rate limits (108). Plain rules, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { visitorLine, stillInside, incidentLine, incidentSummary, incidentOrder, deliveryLine, deliverySummary, ledgerLine } from '../public/gapfix13.mjs';
const require = createRequire(import.meta.url);
const gate = require('../functions/gate.js');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('144: visitor lines show who is still inside', () => {
  const inside = { date: '2026-12-08', visitor: 'R. Das', relation: 'Father', studentName: 'Amit', timeIn: '10:30' };
  assert.equal(visitorLine(inside), '2026-12-08 - R. Das (Father) visited Amit - in 10:30, still inside');
  const left = { ...inside, timeOut: '11:15', note: 'Brought books' };
  assert.equal(visitorLine(left), '2026-12-08 - R. Das (Father) visited Amit - in 10:30, out 11:15 (Brought books)');
  assert.deepEqual(stillInside([inside, left]), [inside]);
});

test('144: incidents list open ones first and count them', () => {
  const a = { date: '2026-12-01', kind: 'health', studentName: 'Amit', detail: 'Fever at night', status: 'resolved', resolvedOn: '2026-12-02', action: 'Doctor called' };
  const b = { date: '2026-11-20', kind: 'safety', studentName: 'Ravi', detail: 'Broken window latch', status: 'open' };
  const c = { date: '2026-12-05', kind: 'weird', studentName: 'Sita', detail: 'Lost key', status: 'open' };
  assert.deepEqual([a, b, c].sort(incidentOrder).map((i) => i.studentName), ['Sita', 'Ravi', 'Amit']);
  assert.equal(incidentSummary([a, b, c]), '2 open, 1 resolved.'); assert.equal(incidentSummary([]), 'No incidents recorded.');
  assert.match(incidentLine(a), /Health - Amit - Fever at night - RESOLVED 2026-12-02 \(Doctor called\)/);
  assert.match(incidentLine(b), /Safety - Ravi .* - OPEN$/); assert.match(incidentLine(c), /Other - Sita/);
});

test('150: every delivery state is explained in plain words', () => {
  assert.match(deliveryLine({ state: 'sent', sent: 12, title: 'Holiday', day: '2026-12-08' }), /2026-12-08 - "Holiday": sent to 12 phones\./);
  assert.match(deliveryLine({ state: 'sent', sent: 1, title: 'X' }), /1 phone\./);
  assert.match(deliveryLine({ state: 'held', title: 'X', releaseOn: '2026-12-09 07:00' }), /held for quiet hours.*2026-12-09 07:00/);
  assert.match(deliveryLine({ state: 'no-phones', title: 'X' }), /no family phone/);
  assert.match(deliveryLine({ state: 'limited', title: 'X' }), /too many/); assert.match(deliveryLine({ state: 'failed', title: 'X' }), /could not be sent/);
  assert.equal(deliverySummary([]), 'No phone notifications yet.');
  assert.equal(deliverySummary([{ state: 'sent' }, { state: 'held' }, { state: 'failed' }, { state: 'no-phones' }]), '4 recent: 1 sent, 1 held, 2 not delivered.');
});

test('157: ledger lines show the allowance before and after', () => {
  const mb = (n) => (n >= 1024 && n % 1024 === 0 ? n / 1024 + ' GB' : n + ' MB');
  assert.equal(ledgerLine({ day: '2026-12-08', kind: 'grant', mb: 1024, before: 2048, after: 3072, invoiced: 150 }, mb), '2026-12-08 - Added 1 GB - allowance 2 GB to 3 GB, invoiced Rs 150');
  assert.equal(ledgerLine({ day: '2026-12-20', kind: 'end', mb: 1024, before: 3072, after: 2048, creditInr: 40 }, mb), '2026-12-20 - Ended 1 GB - allowance 3 GB to 2 GB, credit Rs 40');
});

// A fake database that keeps documents in memory, to run the real gate code.
function fakeDb() {
  const docs = new Map(); const calls = [];
  const ref = (path) => ({ path, get: async () => ({ exists: docs.has(path), data: () => docs.get(path) }), set: async (v) => { docs.set(path, v); calls.push(path); }, delete: async () => { docs.delete(path); }, update: async (v) => { docs.set(path, { ...docs.get(path), ...v }); } });
  const db = { doc: ref, collection: (path) => ({ add: async (v) => { const id = 'q' + docs.size; docs.set(path + '/' + id, v); return { id }; }, get: async () => ({ empty: ![...docs.keys()].some((k) => k.startsWith(path + '/')), docs: [...docs.entries()].filter(([k]) => k.startsWith(path + '/')).map(([k, v]) => ({ id: k.split('/').pop(), data: () => v, ref: ref(k) })) }) }), runTransaction: async (fn) => fn({ get: async (r) => r.get(), set: (r, v) => { docs.set(r.path, v); } }) };
  return { db, docs, calls };
}
const logger = { warn() {}, info() {}, error() {} };

test('108: an institution account is counted under its own record and limited', async () => {
  const { db, docs } = fakeDb(); let t = 1000;
  const g = gate.makeGate({ db, logger, now: () => t });
  class Err extends Error { constructor(code, m) { super(m); this.code = code; } }
  await g.enforceRate('inst:abc', 'institution-actions', Err);
  assert.ok(docs.has('institutions/abc/rateLimits/institution-actions'), 'kept under the institution');
  assert.equal([...docs.keys()].some((k) => k.startsWith('schools/')), false, 'nothing is written under schools');
  assert.equal(gate.DEFAULT_LIMITS['institution-actions'].max, 1500);
  docs.set('institutions/abc/rateLimits/institution-actions', { windowStartMs: 1000, count: 1500, blocked: 0 });
  await assert.rejects(() => g.enforceRate('inst:abc', 'institution-actions', Err), (e) => e.code === 'resource-exhausted' && /too many/.test(e.message));
  await g.enforceRate('inst:other', 'institution-actions', Err);
});

test('150: a notice is logged as sent, held, limited or no phones, and a held one is updated when released', async () => {
  const { db, docs } = fakeDb(); let t = Date.parse('2026-12-08T10:00:00Z');
  const g = gate.makeGate({ db, logger, now: () => t });
  const data = { title: 'Holiday', body: 'x', url: './' };
  let r = await g.pushOrQueue('s1', { kind: 'all' }, data, async () => 7, 'N-1');
  assert.equal(r.sent, 7); assert.equal(docs.get('schools/s1/pushLog/N-1').state, 'sent'); assert.equal(docs.get('schools/s1/pushLog/N-1').sent, 7);
  r = await g.pushOrQueue('s1', { kind: 'all' }, data, async () => 0, 'N-2');
  assert.equal(docs.get('schools/s1/pushLog/N-2').state, 'no-phones');
  await assert.rejects(() => g.pushOrQueue('s1', { kind: 'all' }, data, async () => { throw new Error('x'); }, 'N-3'));
  assert.equal(docs.get('schools/s1/pushLog/N-3').state, 'failed');
  // Quiet hours 21:00 to 07:00 India time = 15:30 to 01:30 UTC. 20:00 UTC is 01:30 IST next day, inside quiet hours.
  docs.set('schools/s1/settings/pushQuiet', { on: true, start: '21:00', end: '07:00' });
  t = Date.parse('2026-12-08T20:00:00Z');
  r = await g.pushOrQueue('s1', { kind: 'all' }, data, async () => 9, 'N-4');
  assert.equal(r.queued, true); assert.equal(docs.get('schools/s1/pushLog/N-4').state, 'held'); assert.match(docs.get('schools/s1/pushLog/N-4').releaseOn, /^2026-12-0\d \d\d:\d\d$/);
  // Quiet hours end; the held one goes out and its record says so.
  t = Date.parse('2026-12-09T03:00:00Z');
  const out = await g.releaseQueue('s1', async () => 5);
  assert.equal(out.released, 1); assert.equal(docs.get('schools/s1/pushLog/N-4').state, 'sent'); assert.equal(docs.get('schools/s1/pushLog/N-4').sent, 5);
  // Without a log id nothing is written (old callers keep working).
  const before = docs.size; await g.pushOrQueue('s1', { kind: 'all' }, data, async () => 1); assert.equal(docs.size, before + 0);
});

test('wiring: rules, screens, server and audit are in place', () => {
  const fn = read('../functions/index.js'); const rules = read('../firestore.rules'); const js = read('../public/sign-in.mjs'); const html = read('../public/index.html'); const admin = read('../public/storage-admin.mjs'); const ui = read('../public/ui.mjs');
  // 144
  for (const id of ['hostelvisitors', 'hostelincidents']) { assert.ok(html.includes('id="' + id + '"') && html.includes('id="' + id + '-form"') && html.includes('id="' + id + '-list"'), id); assert.ok(ui.includes("'" + id + "'"), id + ' in the menu'); }
  assert.ok(rules.includes('function validHostelVisitor') && rules.includes('function validHostelIncident'));
  assert.match(rules, /mt\(\) in \['create', 'update'\] && coll in \['budgets', 'purchaseOrders', 'hostelAttendance', 'hostelVisitors', 'hostelIncidents'\]/);
  const deleteLine = rules.split('\n').find((line) => line.includes("mt() == 'delete' && coll in [")); assert.ok(deleteLine); assert.equal(/hostelVisitors|hostelIncidents/.test(deleteLine), false, 'visitor and incident records cannot be removed');
  assert.ok(js.includes('lists.hostelvisitors = ownerList') && js.includes('lists.hostelincidents = ownerList') && /'hostelvisitors', 'hostelincidents'\];/.test(js));
  assert.ok(fn.includes('"hostelVisitors", "hostelIncidents"') && js.includes("'hostelVisitors', 'hostelIncidents', 'canteenWallet'"), 'both are in the backup');
  // 150
  assert.match(fn, /sendAudience, 'N-' \+ event\.params\.noticeId\)/); assert.match(fn, /sendAudience, 'F-' \+ event\.params\.reminderId\)/);
  assert.ok(rules.includes('match /pushLog/{logId}') && rules.includes('match /storageLedger/{entryId}'));
  const logRule = rules.slice(rules.indexOf('match /pushLog/{logId}'), rules.indexOf('match /storageLedger/{entryId}') + 120); assert.equal(/allow (create|update|write|delete)/.test(logRule), false, 'the server alone writes these');
  assert.ok(html.includes('id="pushlog"') && html.includes('id="pushlog-list"') && js.includes('function showPushLog') && js.includes('showPushLog(request);'));
  // 157
  assert.match(fn, /storageLedger\/' \+ id \+ '-grant'/); assert.match(fn, /storageLedger\/' \+ id \+ '-end'/); assert.ok(fn.includes('ledger, summary: sb.addonSummary(items)'));
  assert.ok(admin.includes('Storage ledger') && admin.includes('r.ledger'));
  // 134
  assert.match(js, /writeAudit\(tools\.schoolRef, schoolUid, lock \? 'payroll-lock' : 'payroll-unlock'/);
  // 108
  assert.match(fn, /await rateGate\('inst:' \+ tenantId, 'institution-actions'\)/);
  // 050
  assert.ok(js.includes('Direct PDF download (feature 050)'));
  // tags
  assert.equal((html.match(/sign-in\.mjs\?v=batch-117/g) || []).length, 2); assert.ok(js.includes("from './gapfix13.mjs?v=gf13-1'"));
});
