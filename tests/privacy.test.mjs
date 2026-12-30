// Mark 1, batch B7 (SA-261 to SA-265): privacy workflow rules, then the real request functions against a stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = src.match(/\/\/ --- privacy rules begin[\s\S]*?\/\/ --- privacy rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const P = new Function(pure + '\nreturn { PRIVACY_UNBACKED, PRIVACY_FIELDS, PRIVACY_KINDS, PRIVACY_FLOW, PRIVACY_DAYS, PRIVACY_ID, privacyTransition, privacyDueMs, privacyRow, consentStatus, PRIVACY_INVENTORY };')();

test('the request flow only moves forward, one step at a time', () => {
  const ok = (k, a, b, o) => P.privacyTransition(k, a, b, o).ok;
  assert.equal(ok('access', 'received', 'verified'), true); assert.equal(ok('access', 'verified', 'in-progress'), true); assert.equal(ok('access', 'in-progress', 'completed', { note: 'Sent the copy of the records to the guardian' }), true);
  for (const [a, b] of [['received', 'in-progress'], ['received', 'completed'], ['verified', 'completed'], ['completed', 'received'], ['rejected', 'verified'], ['completed', 'rejected'], ['verified', 'received'], ['received', 'received']]) assert.equal(ok('access', a, b, { note: 'x'.repeat(30) }), false, a + '->' + b);
  assert.equal(P.privacyTransition('nonsense', 'received', 'verified').ok, false); assert.equal(P.privacyTransition('access', 'weird', 'verified').ok, false); assert.equal(P.privacyTransition('access', '__proto__', 'verified').ok, false);
});
test('rejecting and completing need a written note; a deletion also needs the retention check', () => {
  assert.equal(P.privacyTransition('correction', 'received', 'rejected', { note: 'short' }).ok, false); assert.equal(P.privacyTransition('correction', 'received', 'rejected', { note: 'Requester could not be verified' }).ok, true);
  assert.equal(P.privacyTransition('correction', 'in-progress', 'completed', { note: 'fixed' }).ok, false);
  const note = 'Deleted the student record and the family link';
  assert.equal(P.privacyTransition('deletion', 'in-progress', 'completed', { note }).ok, false); assert.equal(P.privacyTransition('deletion', 'in-progress', 'completed', { note, retentionChecked: 'yes' }).ok, false);
  assert.equal(P.privacyTransition('deletion', 'in-progress', 'completed', { note, retentionChecked: true }).ok, true); assert.equal(P.privacyTransition('access', 'in-progress', 'completed', { note }).ok, true);
});
test('due date is 30 days; open requests go overdue, closed ones never do', () => {
  const day = 86400000; const created = 1000000; assert.equal(P.privacyDueMs(created), created + 30 * day);
  const mk = (status) => ({ kind: 'access', family: 'school', tenantId: 'x', status, createdAt: { toMillis: () => created }, events: [] });
  assert.equal(P.privacyRow('P-1', mk('received'), created + 29 * day).overdue, false); assert.equal(P.privacyRow('P-1', mk('received'), created + 31 * day).overdue, true);
  assert.equal(P.privacyRow('P-1', mk('completed'), created + 99 * day).overdue, false); assert.equal(P.privacyRow('P-1', mk('rejected'), created + 99 * day).daysLeft, null); assert.equal(P.privacyRow('P-1', mk('verified'), created + 20 * day).daysLeft, 10);
});
test('request ids and consent states', () => {
  for (const bad of ['', 'x', 'P-', 'a/b', 'P-abc', '../P-123456']) assert.equal(P.PRIVACY_ID.test(bad), false, bad); assert.equal(P.PRIVACY_ID.test('P-MIP3K1A2B3C4'), true);
  const cur = { terms: 'v2', privacy: 'v2' }; const st = (o) => P.consentStatus(o, cur);
  assert.equal(st({ required: false }), 'not-required'); assert.equal(st({ required: true }), 'pending'); assert.equal(st({ required: true, terms: 'v2', privacy: 'v2' }), 'current'); assert.equal(st({ required: true, terms: 'v1', privacy: 'v2' }), 'outdated');
});
test('the inventory names only real parts, and sensitive records are not exposed to the platform', () => {
  const keys = P.PRIVACY_INVENTORY.map((x) => x.key); assert.equal(new Set(keys).size, keys.length);
  for (const x of P.PRIVACY_INVENTORY) { assert.ok(x.label && x.holds && x.platformView && ['personal', 'sensitive', 'financial', 'operational'].includes(x.sensitivity), x.key); assert.ok(x.platformOnly === true || x.school.length + x.institution.length > 0, x.key); }
  const backup = src.match(/const BACKUP_COLLECTIONS = \[([^\]]*)\]/)[1];
  for (const x of P.PRIVACY_INVENTORY) for (const c of x.school) if (c !== 'consents' && !P.PRIVACY_UNBACKED.includes(c)) assert.ok(backup.includes('"' + c + '"'), 'school collection ' + c + ' is not one the app really has');
  // LC-010: every kind of data records why, where from, who receives it, how long, who sees it and how it is deleted.
  for (const x of P.PRIVACY_INVENTORY) for (const f of P.PRIVACY_FIELDS) assert.ok(x[f] !== undefined && x[f] !== '', x.key + ' has no ' + f);
  for (const k of ['student-identity', 'attendance', 'staff-selfies', 'location', 'device-auth']) assert.ok(P.PRIVACY_INVENTORY.some((x) => x.key === k), k);
  assert.equal(P.PRIVACY_INVENTORY.find((x) => x.key === 'student-identity').minors, true); assert.match(P.PRIVACY_INVENTORY.find((x) => x.key === 'device-auth').holds, /Nothing biometric reaches AZIZ/);
  assert.match(P.PRIVACY_INVENTORY.find((x) => x.key === 'health').platformView, /Never shown/);
});

// ---- the real functions against a stand-in database ----
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const callText = src.slice(src.indexOf('const privacyNewId'), src.indexOf('// Mark 1 batch B6 (SA-161'));
const accessText = src.slice(src.indexOf('const accessReason = '), src.indexOf('exports.adminStaffSetStatus'));
function world(seed) {
  const store = new Map(Object.entries(seed)); const audits = []; let n = 0;
  const Timestamp = { now: () => ({ toMillis: () => 1796000000000 + n * 1000 }) };
  const db = { doc: (path) => ({ path, get: async () => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path) }) }),
    batch: () => { const ops = []; return { set: (r, v) => ops.push([r.path, v]), commit: async () => ops.forEach(([p, v]) => { store.set(p, v); if (p.startsWith('platformAudit/')) audits.push(v); }) }; },
    runTransaction: async (f) => { const ops = []; const tx = { get: async (r) => r.get(), set: (r, v) => ops.push(['set', r.path, v]), update: (r, v) => ops.push(['upd', r.path, v]) }; const out = await f(tx);
      ops.forEach(([k, p, v]) => { if (k === 'set') { store.set(p, v); if (p.startsWith('platformAudit/')) audits.push(v); } else store.set(p, { ...store.get(p), ...v }); }); return out; } };
  const calls = []; const exportsObj = {};
  new Function('exports', 'onCall', 'requirePlatformAdmin', 'HttpsError', 'db', 'text', 'newEventId', 'Timestamp', 'FieldPath', 'logger', 'tenantKey', 'tenantExists', 'EXPLORER_CURSOR', 'exMaskEmail', 'LEGAL_VERSIONS', 'FieldValue', 'getAuth', 'NEW_SCHOOL_ID', 'nodeCrypto', pure + '\n' + accessText + '\n' + callText)(
    exportsObj, (o, f) => ({ run: f }), async (request, options) => { calls.push(options || {}); if (!request.auth) throw new HttpsError('unauthenticated', 'x'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'x'); return { uid: 'admin1', email: 'admin1@x.test' }; },
    HttpsError, db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), (p) => p + '-ABCDEF' + String(++n).padStart(2, '0'), Timestamp, { documentId: () => 'id' }, { warn() {}, error() {} },
    (f, i) => (['school', 'tuition', 'coaching'].includes(f) && /^[A-Za-z0-9_-]{3,60}$/.test(String(i)) ? f + '_' + i : ''), async (f, i) => store.has((f === 'school' ? 'schools/' : 'institutions/') + i),
    /^[A-Za-z0-9_.:-]{1,160}$/, (v) => v, { terms: 'v1', privacy: 'v1' }, {}, () => ({}), /^[a-z0-9-]{3,40}$/, nodeCrypto);
  return { fn: exportsObj, store, audits, calls };
}
const as = (uid, data) => ({ auth: uid ? { uid } : undefined, data });
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const base = { kind: 'access', family: 'school', id: 'sch-alpha', requesterType: 'guardian', subjectRef: 'ADM-2025-017', summary: 'Parent wants a copy of the records held' };

test('create: validated, due in 30 days, audited, and only for existing accounts and real kinds', async () => {
  const w = world({ 'schools/sch-alpha': { name: 'A' } }); const run = (data, uid = 'admin1') => w.fn.adminPrivacyRequestCreate.run(as(uid, data));
  assert.equal(await code(run(base, null)), 'unauthenticated'); assert.equal(await code(run(base, 'x')), 'permission-denied');
  for (const bad of [{ kind: 'erase' }, { requesterType: 'stranger' }, { id: '../x' }, { subjectRef: 'ab' }, { summary: 'short' }, { id: 'sch-zzz' }, { family: 'tuition' }]) assert.notEqual(await code(run({ ...base, ...bad })), 'ok', JSON.stringify(bad));
  assert.equal(w.store.size, 1, 'nothing written for a bad request'); const r = await run(base);
  const saved = w.store.get('platformPrivacyRequests/' + r.id); assert.equal(saved.status, 'received'); assert.equal(saved.dueAtMs - saved.events[0].atMs, 30 * 86400000);
  assert.equal(w.audits.length, 1); assert.equal(w.audits[0].action, 'privacy-request-access'); assert.deepEqual(w.calls.at(-1), {});
});
test('update: needs the recent second factor, follows the flow, records history and an audit entry per step', async () => {
  const w = world({ 'schools/sch-alpha': { name: 'A' } }); const r = await w.fn.adminPrivacyRequestCreate.run(as('admin1', { ...base, kind: 'deletion' })); const up = (data) => w.fn.adminPrivacyRequestUpdate.run(as('admin1', { requestId: r.id, ...data }));
  assert.deepEqual(w.calls.at(-1), {}); await up({ to: 'verified' }); assert.deepEqual(w.calls.at(-1), { sensitive: true });
  assert.equal(await code(up({ to: 'completed', note: 'x'.repeat(30), retentionChecked: true })), 'failed-precondition'); assert.equal(w.store.get('platformPrivacyRequests/' + r.id).status, 'verified');
  await up({ to: 'in-progress' }); const note = 'Removed the student record; fee receipts kept as required';
  assert.equal(await code(up({ to: 'completed', note })), 'failed-precondition'); await up({ to: 'completed', note, retentionChecked: true });
  const done = w.store.get('platformPrivacyRequests/' + r.id); assert.equal(done.status, 'completed'); assert.deepEqual(done.events.map((e) => e.status), ['received', 'verified', 'in-progress', 'completed']);
  assert.deepEqual(w.audits.map((a) => a.action), ['privacy-request-deletion', 'privacy-deletion-verified', 'privacy-deletion-in-progress', 'privacy-deletion-completed']);
  assert.equal(await code(up({ to: 'in-progress' })), 'failed-precondition'); assert.equal(await code(w.fn.adminPrivacyRequestUpdate.run(as('admin1', { requestId: 'P-NOPE0000', to: 'verified' }))), 'not-found'); assert.equal(await code(w.fn.adminPrivacyRequestUpdate.run(as('admin1', { requestId: 'a/b', to: 'verified' }))), 'invalid-argument');
});
test('the screen is wired, never builds HTML from server text, and the request store has no browser rules', () => {
  const mod = readFileSync(new URL('../public/privacy-admin.mjs', import.meta.url), 'utf8'); for (const f of ['adminPrivacyInventory', 'adminConsentList', 'adminPrivacyRequestCreate', 'adminPrivacyRequestList', 'adminPrivacyRequestUpdate']) assert.match(mod, new RegExp(f));
  assert.doesNotMatch(mod, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'), /name === 'privacy'[\s\S]{0,160}privacy-admin\.mjs/); assert.match(readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8'), /data-r="privacy"/);
  assert.match(readFileSync(new URL('../.htaccess', import.meta.url), 'utf8'), /privacy-admin\\?\.mjs/);
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); assert.ok(!rules.includes('platformPrivacyRequests'), 'no browser access rule may exist for the request store');
});
