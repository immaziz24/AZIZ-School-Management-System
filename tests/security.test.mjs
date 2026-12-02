// Mark 1, batch B8 (SA-097, SA-101): detection rules for failed sign-ins and for suspicious admin activity, then the real functions against a stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = src.match(/\/\/ --- security detection rules begin[\s\S]*?\/\/ --- security detection rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const P = new Function(pure + '\nreturn { secMaxWindow, loginDetect, auditDetect, SEC_ALERT_ID, SEC_ALERT_FLOW };')();
const MIN = 60000; const T0 = Date.parse('2026-12-02T06:00:00Z');

const NAMES = ['aa', 'bb', 'cc', 'dd', 'ee', 'ff', 'gg', 'hh'];
const entry = (email, atMs, fail = true) => ({ timestamp: new Date(atMs).toISOString(), protoPayload: { methodName: 'google.cloud.identitytoolkit.v1.AuthenticationService.SignInWithPassword', status: fail ? { code: 3, message: 'INVALID_PASSWORD' } : {}, request: { email } } });
const kinds = (r) => r.findings.map((f) => f.kind).sort();

test('sliding window counts the busiest stretch', () => {
  assert.deepEqual(P.secMaxWindow([], 1000), { count: 0, startMs: 0, endMs: 0 }); assert.equal(P.secMaxWindow([1, 2, 3, 100, 101], 10).count, 3); assert.equal(P.secMaxWindow([5, 1, 3], 10).count, 3); assert.equal(P.secMaxWindow([0, 11], 10).count, 1);
});
test('failed sign-ins: a burst, a slow repeat, a spray, and nothing for normal use; only masked emails are kept', () => {
  const burst = P.loginDetect(Array.from({ length: 5 }, (_, i) => entry('Victim@school.test', T0 + i * MIN))); assert.deepEqual(kinds(burst), ['failed-login-burst']); assert.equal(burst.findings[0].severity, 'high'); assert.equal(burst.findings[0].subject, 'vi***@school.test');
  const slow = P.loginDetect(Array.from({ length: 5 }, (_, i) => entry('slow@school.test', T0 + i * 3 * 3600000))); assert.deepEqual(kinds(slow), ['failed-login-repeat']); assert.equal(slow.findings[0].severity, 'medium');
  assert.deepEqual(kinds(P.loginDetect(Array.from({ length: 4 }, (_, i) => entry('few@school.test', T0 + i * MIN)))), []);
  const spray = P.loginDetect(Array.from({ length: 16 }, (_, i) => entry(NAMES[i % 8] + '@school.test', T0 + i * MIN))); assert.deepEqual(kinds(spray), ['failed-login-spray']); assert.equal(spray.findings[0].count, 16);
  assert.deepEqual(kinds(P.loginDetect(Array.from({ length: 8 }, (_, i) => entry(NAMES[i] + '@school.test', T0 + i * MIN)))), [], 'eight accounts with one failure each is ordinary');
  assert.ok(!JSON.stringify([burst, slow, spray]).includes('Victim@school') && !JSON.stringify(slow).includes('slow@school'));
  const ok = P.loginDetect([entry('a@x.test', T0, false), entry('a@x.test', T0 + MIN, false)]); assert.equal(ok.attempts, 2); assert.equal(ok.failed, 0);
  const other = P.loginDetect([{ timestamp: new Date(T0).toISOString(), protoPayload: { methodName: 'SomethingElse' } }]); assert.equal(other.attempts, 0);
});
test('the old summary fields are still there for the Security screen', () => {
  const r = P.loginDetect(Array.from({ length: 6 }, (_, i) => entry('a@x.test', T0 + i * MIN)).concat([entry('b@x.test', T0)])); assert.equal(r.failed, 7); assert.deepEqual(r.byEmail[0], { email: 'a***@x.test'.replace('a***', 'a***'), count: 6 }); assert.equal(r.suspicious.length, 1); assert.ok(r.hours.length >= 1);
});
const row = (actor, action, atMs) => ({ actor, actorEmail: actor + '@x.test', action, atMs });
test('admin activity: repeated refusals, bulk reading and off-hours sensitive changes are caught; ordinary work is not', () => {
  const den = P.auditDetect([row('u1', 'denied-explorer-no-grant', T0), row('u1', 'denied-mfa-x', T0 + 5 * MIN), row('u1', 'denied-explorer-no-grant', T0 + 20 * MIN)]); assert.deepEqual(den.map((f) => f.kind), ['repeated-denials']); assert.equal(den[0].severity, 'high');
  assert.deepEqual(P.auditDetect([row('u1', 'denied-mfa-x', T0), row('u1', 'denied-mfa-x', T0 + 2 * 3600000), row('u1', 'denied-mfa-x', T0 + 4 * 3600000)]), [], 'three refusals spread over hours are not a burst');
  const bulk = P.auditDetect(Array.from({ length: 20 }, (_, i) => row('u2', 'explorer-students', T0 + i * 20000))); assert.deepEqual(bulk.map((f) => f.kind), ['bulk-record-reading']); assert.deepEqual(P.auditDetect(Array.from({ length: 19 }, (_, i) => row('u2', 'explorer-students', T0 + i * 20000))), []);
  const night = Date.parse('2026-12-02T21:00:00Z'); const odd = P.auditDetect([row('u3', 'suspend-school', night), row('u3', 'staff-revoke', night + MIN)]); assert.deepEqual(odd.map((f) => [f.kind, f.severity, f.count]), [['off-hours-sensitive', 'low', 2]]);
  assert.deepEqual(P.auditDetect([row('u3', 'suspend-school', Date.parse('2026-12-02T06:00:00Z')), row('u3', 'explorer-students', night), row('u3', 'privacy-request-access', night)]), []);
  assert.deepEqual(P.auditDetect([{ actor: '', action: 'denied-x', atMs: 1 }, { actor: 'u', action: 'denied-x', atMs: 0 }]), []);
  const two = P.auditDetect([...den.length ? [] : [], row('a', 'denied-1', T0), row('a', 'denied-2', T0 + MIN), row('a', 'denied-3', T0 + 2 * MIN), row('b', 'suspend-school', night)]); assert.deepEqual(two.map((f) => f.severity), ['high', 'low']);
});
test('findings carry a key per kind, subject and day, so a repeat scan matches the same alert', () => {
  const a = P.auditDetect([row('u1', 'denied-a', T0), row('u1', 'denied-b', T0 + MIN), row('u1', 'denied-c', T0 + 2 * MIN)])[0]; const b = P.auditDetect([row('u1', 'denied-a', T0), row('u1', 'denied-b', T0 + MIN), row('u1', 'denied-c', T0 + 2 * MIN), row('u1', 'denied-d', T0 + 3 * MIN)])[0];
  assert.equal(a.key, b.key); assert.equal(a.key, 'repeated-denials|u1|2026-12-02'); assert.equal(b.count, 4);
  for (const bad of ['', 'S-', 'a/b', 'P-123456', 'S-abc']) assert.equal(P.SEC_ALERT_ID.test(bad), false, bad); assert.equal(P.SEC_ALERT_ID.test('S-0AB12CD34EF56'), true);
  assert.deepEqual(P.SEC_ALERT_FLOW.open, ['acknowledged', 'resolved']); assert.deepEqual(P.SEC_ALERT_FLOW.resolved, []);
});

// ---- the real functions against a stand-in database ----
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const callText = src.slice(src.indexOf('const securityNewId'), src.indexOf('// --- privacy rules begin'));
const accessText = src.slice(src.indexOf('const accessReason = '), src.indexOf('exports.adminStaffSetStatus'));
function world(seed) {
  const store = new Map(Object.entries(seed)); const audits = []; let n = 0; const calls = [];
  const ts = (ms) => ({ toMillis: () => ms }); const Timestamp = { now: () => ts(Date.now()), fromMillis: ts };
  const docRef = (path) => ({ path, get: async () => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path) }), set: async (v) => { store.set(path, v); if (path.startsWith('platformAudit/')) audits.push(v); }, update: async (v) => store.set(path, { ...store.get(path), ...v }) });
  const query = (col, f = [], lim = 1e9) => ({ where: (k, o, v) => query(col, [...f, [k, o, v]], lim), orderBy: () => query(col, f, lim), limit: (x) => query(col, f, x),
    get: async () => { const docs = [...store.keys()].filter((p) => p.startsWith(col + '/')).filter((p) => f.every(([k, o, v]) => (o === '==' ? store.get(p)[k] === v : store.get(p)[k].toMillis() >= v.toMillis()))).slice(0, lim).map((p) => ({ ...(({ id, data }) => ({ id, data }))({ id: p.split('/').pop(), data: () => store.get(p) }), ref: docRef(p) })); return { docs, size: docs.length, empty: !docs.length }; } });
  const db = { doc: docRef, collection: (c) => query(c), runTransaction: async (f) => { const ops = []; const tx = { get: async (r) => r.get(), set: (r, v) => ops.push(['set', r.path, v]), update: (r, v) => ops.push(['upd', r.path, v]) }; const out = await f(tx); ops.forEach(([k, p, v]) => { if (k === 'set') { store.set(p, v); if (p.startsWith('platformAudit/')) audits.push(v); } else store.set(p, { ...store.get(p), ...v }); }); return out; } };
  const exportsObj = {};
  new Function('exports', 'onCall', 'onSchedule', 'requirePlatformAdmin', 'HttpsError', 'db', 'text', 'newEventId', 'Timestamp', 'FieldPath', 'logger', 'nodeCrypto', 'scanFailedLogins', 'adminAudit', pure + '\n' + accessText + '\n' + callText)(
    exportsObj, (o, f) => ({ run: f }), (o, f) => ({ run: f }), async (request, options) => { calls.push(options || {}); if (!request.auth) throw new HttpsError('unauthenticated', 'x'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'x'); return { uid: 'admin1', email: 'admin1@x.test' }; },
    HttpsError, db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), (p) => p + '-AB' + (++n), Timestamp, {}, { warn() {}, error() {} }, nodeCrypto, async () => ({ ok: true, failed: 0 }), async (uid, email, action) => { audits.push({ action }); });
  return { fn: exportsObj, store, audits, calls };
}
const as = (uid, data) => ({ auth: uid ? { uid } : undefined, data });
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const auditDoc = (i, actor, action, ms) => [`platformAudit/A-${i}`, { actor, actorEmail: actor + '@x.test', action, at: { toMillis: () => ms } }];

test('scan: detections become alerts once; a second scan updates the same alert instead of adding another', async () => {
  const now = Date.now(); const w = world(Object.fromEntries([auditDoc(1, 'u1', 'denied-a', now - 5 * MIN), auditDoc(2, 'u1', 'denied-b', now - 4 * MIN), auditDoc(3, 'u1', 'denied-c', now - 3 * MIN), auditDoc(4, 'u9', 'explorer-students', now - 3 * MIN)]));
  assert.equal(await code(w.fn.adminSecurityScan.run(as(null, {}))), 'unauthenticated'); assert.equal(await code(w.fn.adminSecurityScan.run(as('x', {}))), 'permission-denied');
  const r1 = await w.fn.adminSecurityScan.run(as('admin1', {})); assert.equal(r1.audit.found, 1); assert.equal(r1.audit.created, 1); const alerts = () => [...w.store.keys()].filter((k) => k.startsWith('platformSecurityAlerts/'));
  assert.equal(alerts().length, 1); const a = w.store.get(alerts()[0]); assert.equal(a.status, 'open'); assert.equal(a.kind, 'repeated-denials');
  w.store.set('platformAudit/A-5', auditDoc(5, 'u1', 'denied-d', now - 2 * MIN)[1]); const r2 = await w.fn.adminSecurityScan.run(as('admin1', {})); assert.equal(r2.audit.created, 0); assert.equal(r2.audit.updated, 1); assert.equal(alerts().length, 1); assert.equal(w.store.get(alerts()[0]).count, 4);
  assert.deepEqual(w.audits.map((x) => x.action), ['security-scan', 'security-scan']);
});
test('alerts move open, acknowledged, resolved; resolving needs a note; every change is audited', async () => {
  const w = world({ 'platformSecurityAlerts/S-ABCDEF123': { key: 'k', kind: 'repeated-denials', status: 'open', severity: 'high', label: 'x', count: 3, text: 't', firstAtMs: 1, lastAtMs: 2 } }); const set = (data) => w.fn.adminSecurityAlertSet.run(as('admin1', { alertId: 'S-ABCDEF123', ...data }));
  assert.equal(await code(set({ to: 'resolved', note: 'short' })), 'invalid-argument'); assert.equal(await code(set({ to: 'open' })), 'failed-precondition'); assert.equal(await code(set({ to: 'nonsense' })), 'failed-precondition');
  await set({ to: 'acknowledged' }); await set({ to: 'resolved', note: 'It was me testing the access passes' }); assert.equal(w.store.get('platformSecurityAlerts/S-ABCDEF123').status, 'resolved'); assert.equal(await code(set({ to: 'acknowledged' })), 'failed-precondition');
  assert.equal(await code(w.fn.adminSecurityAlertSet.run(as('admin1', { alertId: 'a/b', to: 'resolved', note: 'x'.repeat(20) }))), 'invalid-argument'); assert.equal(await code(w.fn.adminSecurityAlertSet.run(as('admin1', { alertId: 'S-NOPE00000', to: 'acknowledged' }))), 'not-found');
  assert.deepEqual(w.audits.map((x) => x.action), ['security-alert-acknowledged', 'security-alert-resolved']);
});
test('the screen is wired, never builds HTML from server text, and the alert store has no browser rules', () => {
  const mod = readFileSync(new URL('../public/security-admin.mjs', import.meta.url), 'utf8'); for (const f of ['adminSecurityScan', 'adminSecurityAlertList', 'adminSecurityAlertSet']) assert.match(mod, new RegExp(f)); assert.doesNotMatch(mod, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'), /name === 'alerts'[\s\S]{0,160}security-admin\.mjs/); assert.match(readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8'), /data-r="alerts"/);
  assert.match(readFileSync(new URL('../.htaccess', import.meta.url), 'utf8'), /security-admin\\?\.mjs/); assert.ok(!readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8').includes('platformSecurityAlerts'));
  assert.match(src, /exports\.securityScanScheduled = onSchedule/); const scan = src.slice(src.indexOf('async function scanFailedLogins'), src.indexOf('exports.failedLoginScan')); assert.match(scan, /loginDetect\(entries\)/); assert.match(scan, /upsertSecurityFindings/);
});
