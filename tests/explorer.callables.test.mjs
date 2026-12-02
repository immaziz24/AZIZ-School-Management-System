// Mark 1, batch B6 (SA-161 to SA-168): the data explorer against the Firestore emulator with the REAL function code. Synthetic records only.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!host) throw new Error('FIRESTORE_EMULATOR_HOST is not set. Run through firebase emulators:exec.');
const project = process.env.GCLOUD_PROJECT || 'demo-aziz'; if (!project.startsWith('demo-')) throw new Error('Refusing to run against non-demo project ' + project);
process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db; let Timestamp;
before(async () => { const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); Timestamp = fs.Timestamp; });
async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
const req = (uid, data, token = {}) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, ...token } } : undefined, data });
const run = (name, uid, data, token) => fn[name].run(req(uid, data, token));
const code = async (promise) => { try { await promise; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const REASON = 'Support ticket 4411 about fee receipts';
const list = (data, uid = 'admin1', token) => run('adminExplorerList', uid, { reason: REASON, ...data }, token);
const grant = (id, ms = 600000) => db.doc('platformGrants/admin1_' + id + '_standard').set({ uid: 'admin1', schoolId: id, tier: 'standard', expiresAt: Timestamp.fromMillis(Date.now() + ms) });

beforeEach(async () => {
  await wipe();
  await db.doc('platformAdmins/admin1').set({ createdAt: Timestamp.now() });
  for (const s of ['sch-alpha', 'sch-beta']) await db.doc('schools/' + s).set({ name: s });
  for (let i = 1; i <= 7; i++) await db.doc('schools/sch-alpha/students/adm-00' + i).set({ name: 'Alphastudent Number' + i, guardianName: 'Alphaguardian G' + i, guardianPhone: '98300000' + (10 + i), status: 'active', className: 'Class 5' });
  await db.doc('schools/sch-beta/students/adm-900').set({ name: 'Betastudent Person', guardianPhone: '9830099999', status: 'active' });
  await db.doc('schools/sch-alpha/members/t1').set({ role: 'teacher', active: true }); await db.doc('schools/sch-alpha/members/o1').set({ role: 'owner', active: true });
  await db.doc('institutions/ins-t1').set({ type: 'tuition', name: 'Tuition One', status: 'active' });
  await db.doc('institutions/ins-t1/students/st-1').set({ name: 'Tuitionkid Person', guardianMobile: '9830011111', status: 'active', className: 'Class 3' });
  await db.doc('institutions/ins-t1/payments/p1').set({ receiptNo: 'R-1', amountPaise: 150000, method: 'cash', paidOn: '2026-12-01' });
});

test('only platform administrators can open the explorer', async () => {
  const d = { family: 'tuition', id: 'ins-t1', kind: 'students' };
  assert.equal(await code(run('adminExplorerList', undefined, { reason: REASON, ...d })), 'unauthenticated'); assert.equal(await code(list(d, 'stranger')), 'permission-denied'); assert.equal(await code(list(d)), 'ok');
});
test('a school with no access pass is refused, the refusal is audited, and no record is shown', async () => {
  assert.equal(await code(list({ family: 'school', id: 'sch-alpha', kind: 'students' })), 'failed-precondition');
  const a = await db.collection('platformAudit').get(); assert.ok(a.docs.some((x) => x.data().action === 'denied-explorer-no-grant')); assert.ok(!a.docs.some((x) => x.data().action === 'explorer-students'));
});
test('an expired pass is refused; a pass for a different school does not help', async () => {
  await grant('sch-alpha', -1000); assert.equal(await code(list({ family: 'school', id: 'sch-alpha', kind: 'students' })), 'failed-precondition');
  await grant('sch-beta'); assert.equal(await code(list({ family: 'school', id: 'sch-alpha', kind: 'students' })), 'failed-precondition');
});
test('with a pass: masked rows only, paged 3 at a time over 7 students, each once, audited, and no personal detail in any response or audit entry', async () => {
  await grant('sch-alpha'); const seen = []; let cursor = ''; let pages = 0; let raw = '';
  do { const r = await list({ family: 'school', id: 'sch-alpha', kind: 'students', limit: 3, cursor }); raw += JSON.stringify(r); seen.push(...r.items); cursor = r.nextCursor; pages++; } while (cursor);
  assert.equal(pages, 3); assert.equal(seen.length, 7); assert.equal(new Set(seen.map((x) => x.ref)).size, 7);
  for (const leak of ['Alphastudent', 'Alphaguardian', '9830000', 'adm-001']) assert.ok(!raw.includes(leak), 'leaked ' + leak);
  const audits = (await db.collection('platformAudit').get()).docs.map((x) => x.data()).filter((x) => x.action === 'explorer-students');
  assert.equal(audits.length, 3); assert.ok(audits.every((a) => a.reason === REASON && a.tenantId === 'sch-alpha' || a.schoolId === 'sch-alpha')); assert.ok(!JSON.stringify(audits).includes('Alphastudent'));
});
test('two schools stay separate: a pass for alpha never shows beta, and teachers come from the teacher role only', async () => {
  await grant('sch-alpha'); const r = await list({ family: 'school', id: 'sch-alpha', kind: 'students', limit: 50 }); assert.equal(r.items.length, 7); assert.ok(!JSON.stringify(r).includes('Beta'));
  const t = await list({ family: 'school', id: 'sch-alpha', kind: 'teachers' }); assert.equal(t.items.length, 1); assert.equal(t.items[0].role, 'teacher');
});
test('an institution needs no pass but a reason; rupees from paise; wrong family, kind, cursor and short reason are refused', async () => {
  const r = await list({ family: 'tuition', id: 'ins-t1', kind: 'students' }); assert.equal(r.items.length, 1); assert.ok(!JSON.stringify(r).includes('Tuitionkid'));
  assert.equal((await list({ family: 'tuition', id: 'ins-t1', kind: 'finance' })).items[0].amountRupees, 1500);
  assert.equal(await code(list({ family: 'coaching', id: 'ins-t1', kind: 'students' })), 'not-found'); assert.equal(await code(list({ family: 'tuition', id: 'ins-t1', kind: 'documents' })), 'invalid-argument');
  assert.equal(await code(list({ family: 'tuition', id: 'ins-t1', kind: 'students', cursor: 'a/b' })), 'invalid-argument'); assert.equal(await code(list({ family: 'tuition', id: 'ins-t1', kind: 'students', reason: 'short' })), 'invalid-argument');
});
test('when two-step sign-in is required, an administrator without a recent second step is refused and audited', async () => {
  await db.doc('platformConfig/security').set({ requireMfa: true }); const d = { family: 'tuition', id: 'ins-t1', kind: 'students' };
  assert.equal(await code(list(d, 'admin1', { auth_time: Math.floor(Date.now() / 1000), firebase: {} })), 'failed-precondition');
  assert.ok((await db.collection('platformAudit').get()).docs.some((x) => String(x.data().action).startsWith('denied-mfa')));
  assert.equal(await code(list(d, 'admin1', { auth_time: Math.floor(Date.now() / 1000), firebase: { sign_in_second_factor: 'totp' } })), 'ok');
});
