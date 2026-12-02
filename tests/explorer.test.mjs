// Mark 1, batch B6 (SA-161 to SA-168): the data explorer. Masking rules, then the real function code against a stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = src.match(/\/\/ --- explorer rules begin[\s\S]*?\/\/ --- explorer rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const P = new Function(pure + '\nreturn { maskName, maskPhone, exMaskEmail, maskId, maskFile, EXPLORER_KINDS, explorerSource, explorerRow, grantValid, EXPLORER_CURSOR };')();

test('masks keep only what is needed to tell records apart', () => {
  assert.equal(P.maskName('Rahul Kumar Sharma'), 'R*** K*** S***'); assert.equal(P.maskName('  '), ''); assert.equal(P.maskName(null), ''); assert.equal(P.maskName('A B C D E F'), 'A*** B*** C*** D***');
  assert.equal(P.maskPhone('+91 98300 12345'), '********45'); assert.equal(P.maskPhone('123'), '***'); assert.equal(P.maskPhone(''), '');
  assert.equal(P.exMaskEmail('rahul@school.test'), 'r***@school.test'); assert.equal(P.exMaskEmail('nope'), ''); assert.equal(P.exMaskEmail('@x'), '');
  assert.equal(P.maskId('adm-20250001'), 'ad...01'); assert.equal(P.maskId('abc'), 'a***'); assert.equal(P.maskId(''), '');
  assert.equal(P.maskFile('Rahul Sharma birth certificate.pdf'), 'Ra***.pdf'); assert.equal(P.maskFile('x'), 'x***');
});
test('every row of every kind hides the personal details planted in the record', () => {
  const secret = { name: 'Secretname Person', guardianName: 'Secretguardian Parent', guardianPhone: '9876543210', guardianMobile: '9876543211', guardianEmail: 'secretmail@home.test', motherName: 'Secretmother Name', email: 'secretstaff@x.test',
    address: '12 Secret Lane', dob: '2012-02-02', studentId: 'secretstudentid', roll: 'secretroll', status: 'active', className: 'Class 5', position: 'Clerk', classId: 'c5', batchId: 'b1', date: '2026-12-01', examId: 'term1',
    subjectId: 'math', score: 40, maxMarks: 50, marks: 40, receiptNo: 'R-1', amount: 500, amountPaise: 50000, method: 'cash', paidOn: '2026-12-01', kind: 'document', sizeKb: 12, role: 'teacher', active: true };
  const doc = { ...secret, name: 'Secretname Person' };
  for (const family of ['school', 'tuition', 'coaching']) for (const kind of P.EXPLORER_KINDS) {
    if (!P.explorerSource(family, kind)) continue;
    const row = P.explorerRow(family, kind, 'secretdocumentid1', kind === 'documents' ? { ...doc, name: 'Secretname Person.pdf' } : doc);
    const text = JSON.stringify(row).toLowerCase();
    for (const leak of ['secretname', 'secretguardian', '9876543210', '9876543211', 'secretmail', 'secretmother', 'secretstaff', 'secret lane', '2012-02-02', 'secretstudentid', 'secretroll', 'secretdocumentid1']) assert.ok(!text.includes(leak), family + '/' + kind + ' leaked ' + leak);
  }
});
test('which kinds exist for which account type', () => {
  for (const k of P.EXPLORER_KINDS) assert.ok(P.explorerSource('school', k), 'school ' + k);
  for (const k of ['students', 'guardians', 'teachers', 'attendance', 'academic', 'finance']) { assert.ok(P.explorerSource('tuition', k)); assert.ok(P.explorerSource('coaching', k)); }
  assert.equal(P.explorerSource('tuition', 'staff'), null); assert.equal(P.explorerSource('coaching', 'documents'), null); assert.equal(P.explorerSource('school', 'health'), null);
  assert.deepEqual(P.explorerSource('school', 'teachers'), { col: 'members', where: ['role', 'teacher'] });
  for (const k of ['health', 'medical', 'payroll', 'identity', 'selfies']) assert.ok(!P.EXPLORER_KINDS.includes(k), 'sensitive tier records are not part of the explorer');
});
test('rows give money in rupees for both account types', () => {
  assert.equal(P.explorerRow('school', 'finance', 'p1', { amount: 1500, receiptNo: 'R1' }).amountRupees, 1500); assert.equal(P.explorerRow('tuition', 'finance', 'p1', { amountPaise: 150050, receiptNo: 'R1' }).amountRupees, 1500.5);
  assert.equal(P.explorerRow('tuition', 'finance', 'p1', { amountPaise: 'x' }).amountRupees, 0); assert.equal(P.explorerRow('school', 'nonsense', 'x', {}), null);
});
test('grants: standard or sensitive, still in date; missing or expired is not enough', () => {
  const now = 1000;
  assert.equal(P.grantValid([{ exists: true, expiresAtMs: 2000 }, { exists: false }], now), true); assert.equal(P.grantValid([{ exists: false }, { exists: true, expiresAtMs: 2000 }], now), true);
  assert.equal(P.grantValid([{ exists: true, expiresAtMs: 1000 }, { exists: true, expiresAtMs: 5 }], now), false); assert.equal(P.grantValid([{ exists: false }, { exists: false }], now), false); assert.equal(P.grantValid([], now), false);
});
test('cursors are plain ids only', () => { for (const bad of ['a/b', '', ' x', 'x'.repeat(161), '../x', 'a b']) assert.equal(P.EXPLORER_CURSOR.test(bad), false, bad); assert.equal(P.EXPLORER_CURSOR.test('2026-12-01_class-5_adm-1'), true); });

// ---- the real callable against a stand-in database ----
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const callText = src.slice(src.indexOf('exports.adminExplorerList'), src.indexOf('// Mark 1 batch B2 (SA-151'));
const accessText = src.slice(src.indexOf('const accessReason = '), src.indexOf('const accessAudit'));
function world(seed, { admins = ['admin1'] } = {}) {
  const store = new Map(Object.entries(seed)); const log = []; const audits = [];
  const snap = (path) => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path) });
  const q = (path, filt = null, after = '', lim = 1e9) => ({ where: (k, o, v) => q(path, [k, v], after, lim), orderBy: () => q(path, filt, after, lim), startAfter: (c) => q(path, filt, c, lim), limit: (n) => q(path, filt, after, n),
    get: async () => { log.push('read ' + path); const ids = [...store.keys()].filter((p) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/')).filter((p) => !filt || store.get(p)[filt[0]] === filt[1]).sort().filter((p) => !after || p.split('/').pop() > after).slice(0, lim); const docs = ids.map(snap); return { docs, size: docs.length }; } });
  const db = { doc: (path) => ({ path, get: async () => snap(path), set: async (v) => { log.push('audit ' + v.action); audits.push(v); store.set(path, v); } }), collection: (path) => q(path), getAll: async (...r) => r.map((x) => snap(x.path)) };
  const Timestamp = { now: () => 'now' }; const FieldPath = { documentId: () => 'id' }; let n = 0;
  const requirePlatformAdmin = async (request, options) => { assert.deepEqual(options, { sensitive: true }); if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (!admins.includes(request.auth.uid)) throw new HttpsError('permission-denied', 'no'); return { uid: request.auth.uid, email: request.auth.uid + '@x.test' }; };
  const adminAudit = async (uid, email, action) => { log.push('audit ' + action); audits.push({ action }); };
  const exportsObj = {};
  new Function('exports', 'onCall', 'requirePlatformAdmin', 'HttpsError', 'db', 'text', 'newEventId', 'Timestamp', 'FieldPath', 'logger', 'adminAudit', 'tenantKey', pure + '\n' + accessText + '\n' + callText)(
    exportsObj, (o, f) => ({ run: f }), requirePlatformAdmin, HttpsError, db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), (p) => p + '-' + (++n), Timestamp, FieldPath, { error() {}, warn() {} }, adminAudit,
    (f, i) => (['school', 'tuition', 'coaching'].includes(f) && /^[A-Za-z0-9_-]{3,60}$/.test(String(i)) ? f + '_' + i : ''));
  return { fn: exportsObj, store, log, audits };
}
const as = (uid, data) => ({ auth: uid ? { uid } : undefined, data });
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const REASON = 'Support ticket 4411 about fee receipts';
const seed = () => { const s = { 'schools/sch-a': { name: 'A' }, 'institutions/ins-t1': { type: 'tuition', name: 'T' }, 'platformGrants/admin1_sch-a_standard': { expiresAt: { toMillis: () => Date.now() + 600000 } } };
  for (let i = 1; i <= 7; i++) s['schools/sch-a/students/adm-00' + i] = { name: 'Student Number' + i, guardianName: 'Guardian G' + i, guardianPhone: '98300000' + (10 + i), status: 'active', className: 'Class 5' };
  s['schools/sch-a/members/t1'] = { role: 'teacher', active: true }; s['schools/sch-a/members/o1'] = { role: 'owner', active: true };
  s['institutions/ins-t1/students/st-1'] = { name: 'Little Kid', guardianName: 'Big Kid', guardianMobile: '9830011111', status: 'active', className: 'Class 3' }; return s; };

test('a school needs a valid grant: without one nothing is read, the refusal is audited; with one the audit comes before the read', async () => {
  const w = world({ ...seed(), 'platformGrants/admin1_sch-a_standard': { expiresAt: { toMillis: () => Date.now() - 1000 } } });
  assert.equal(await code(w.fn.adminExplorerList.run(as('admin1', { family: 'school', id: 'sch-a', kind: 'students', reason: REASON }))), 'failed-precondition');
  assert.deepEqual(w.log, ['audit denied-explorer-no-grant']);
  const ok = world(seed()); const r = await ok.fn.adminExplorerList.run(as('admin1', { family: 'school', id: 'sch-a', kind: 'students', reason: REASON, limit: 3 }));
  assert.ok(ok.log.indexOf('audit explorer-students') >= 0 && ok.log.indexOf('audit explorer-students') < ok.log.findIndex((x) => x.startsWith('read ')), 'audit first'); assert.equal(r.masked, true);
});
test('paging: pages of 3 over 7 students cover each once; rows are masked; the audit holds the kind and reason, never the records', async () => {
  const w = world(seed()); const seen = []; let cursor = ''; let pages = 0;
  do { const r = await w.fn.adminExplorerList.run(as('admin1', { family: 'school', id: 'sch-a', kind: 'students', reason: REASON, limit: 3, cursor })); seen.push(...r.items); cursor = r.nextCursor; pages++; } while (cursor);
  assert.equal(pages, 3); assert.equal(seen.length, 7); assert.equal(new Set(seen.map((x) => x.ref)).size, 7);
  assert.ok(seen.every((x) => /^\w\*\*\* \w+/.test(x.name) === false || x.name.includes('***')) && !JSON.stringify(seen).includes('Student Number') && !JSON.stringify(seen).includes('9830000'));
  assert.equal(w.audits.length, 3); assert.ok(w.audits.every((a) => a.action === 'explorer-students' && a.reason === REASON && !a.detail.includes('Student')) );
});
test('teachers come from members with the teacher role only, and other schools\' kinds are separated', async () => {
  const w = world(seed()); const r = await w.fn.adminExplorerList.run(as('admin1', { family: 'school', id: 'sch-a', kind: 'teachers', reason: REASON })); assert.equal(r.items.length, 1); assert.equal(r.items[0].role, 'teacher');
});
test('an institution needs no pass but still needs a reason and leaves an audit entry; wrong type or kind is refused', async () => {
  const w = world(seed());
  const r = await w.fn.adminExplorerList.run(as('admin1', { family: 'tuition', id: 'ins-t1', kind: 'guardians', reason: REASON })); assert.equal(r.items.length, 1); assert.ok(!JSON.stringify(r).includes('Big'));
  assert.equal(w.audits[0].tenantId, 'ins-t1'); assert.equal(w.audits[0].schoolId, '');
  assert.equal(await code(w.fn.adminExplorerList.run(as('admin1', { family: 'coaching', id: 'ins-t1', kind: 'students', reason: REASON }))), 'not-found');
  assert.equal(await code(w.fn.adminExplorerList.run(as('admin1', { family: 'tuition', id: 'ins-t1', kind: 'documents', reason: REASON }))), 'invalid-argument');
  assert.equal(await code(w.fn.adminExplorerList.run(as('admin1', { family: 'tuition', id: 'ins-t1', kind: 'health', reason: REASON }))), 'invalid-argument');
});
test('only administrators, with a real reason, a clean id and a clean cursor', async () => {
  const w = world(seed()); const go = (uid, data) => code(w.fn.adminExplorerList.run(as(uid, { family: 'school', id: 'sch-a', kind: 'students', reason: REASON, ...data })));
  assert.equal(await go(undefined, {}), 'unauthenticated'); assert.equal(await go('stranger', {}), 'permission-denied'); assert.equal(await go('admin1', { reason: 'short' }), 'invalid-argument');
  assert.equal(await go('admin1', { id: '../x' }), 'invalid-argument'); assert.equal(await go('admin1', { cursor: 'a/b' }), 'invalid-argument'); assert.equal(await go('admin1', { id: 'sch-zzz' }), 'not-found');
  assert.deepEqual(w.log.filter((x) => x.startsWith('read ')), [], 'nothing was read for any refused call');
});
test('the screen and the route are wired, and the screen never builds HTML from server text', () => {
  const mod = readFileSync(new URL('../public/explorer-admin.mjs', import.meta.url), 'utf8'); assert.match(mod, /adminExplorerList/); assert.doesNotMatch(mod, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'), /name === 'explorer'[\s\S]{0,160}explorer-admin\.mjs/); assert.match(readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8'), /data-r="explorer"/);
  assert.match(readFileSync(new URL('../.htaccess', import.meta.url), 'utf8'), /explorer-admin\\?\.mjs/);
});
