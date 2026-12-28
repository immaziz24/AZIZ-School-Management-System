// Access Control PDF 02 Mark 03 (ACC051-ACC070) with the REAL function code on the Firestore emulator: the Principal, Student, Parent
// and Office staff tabs of Role permissions (schoolRolePerms), the marker records the rules read, conflicts, reset, preview, the old
// principal switches, and fee payment following the parent's Fees switch. Synthetic records only; no real payment is made.
import { test, beforeEach, before } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const skip = host ? false : 'no Firestore emulator running';
const project = 'demo-aziz-acc11'; process.env.GCLOUD_PROJECT = project;
const require = createRequire(fileURLToPath(new URL('../functions/index.js', import.meta.url)));
let fn; let db;
before(async () => { if (!host) return; const fs = require('firebase-admin/firestore'); fn = require('./index.js'); db = fs.getFirestore(); });
const S = 'school-acc11';
const req = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com', email_verified: true, auth_time: Math.floor(Date.now() / 1000) } } : undefined, data });
const run = (uid, data) => fn.schoolRolePerms.run(req(uid, { schoolId: S, ...data }));
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return 'ok'; } catch (e) { return String(e.message); } };
const doc = async (p) => { const d = await db.doc('schools/' + S + '/' + p).get(); return d.exists ? d.data() : null; };
const markers = async () => (await db.collection('schools/' + S + '/settings').get()).docs.map((d) => d.id).filter((id) => id.startsWith('pol_')).sort();
async function wipe() { await fetch(`http://${host}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' }); }
beforeEach(async () => {
  if (!host) return; await wipe();
  await db.doc('schools/' + S).set({ name: 'ACC11 School' });
  for (const [uid, role] of [['own-s', 'owner'], ['pr1', 'principal'], ['t1', 'teacher'], ['acc1', 'accountant'], ['off1', 'office']]) await db.doc('schools/' + S + '/members/' + uid).set({ role, active: true });
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'starter', status: 'active' });
  await db.doc('schools/' + S + '/familyAccess/par1').set({ studentId: 's1', relation: 'parent', active: true });
});

test('ACC051/ACC056/ACC061 only the owner opens these tabs; each shows the registry counts and the plan locks of this school', { skip }, async () => {
  for (const who of ['pr1', 't1', 'acc1', 'off1', 'par1']) assert.equal(await code(run(who, { role: 'principal', action: 'get' })), 'permission-denied', who);
  const p = await run('own-s', { role: 'principal', action: 'get' });
  assert.deepEqual(p.planCounts, { light: 25, starter: 32, elite: 78, growth: 109 }); assert.equal(p.teacherFeatures.find((f) => f.key === 'calendar').lock, 'Elite', 'Elite screen on Starter');
  assert.ok(p.ownerOnly.includes('Role permissions') && !p.teacherFeatures.some((f) => f.key === 'backup'));
  const st = await run('own-s', { role: 'student', action: 'get' }); assert.deepEqual(st.planCounts, { light: 0, starter: 9, elite: 15, growth: 16 });
  assert.equal(st.teacherFeatures.find((f) => f.key === 'portal-tests').lock, 'Elite'); assert.equal(st.teacherFeatures.find((f) => f.key === 'portal-homework').lock, undefined);
  const pa = await run('own-s', { role: 'parent', action: 'get' }); assert.deepEqual(pa.planCounts, { light: 0, starter: 10, elite: 20, growth: 22 }); assert.equal(pa.familyOff, false);
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'light', status: 'active' });
  const light = await run('own-s', { role: 'parent', action: 'get' }); assert.equal(light.familyOff, true, 'ACC059: Light says families cannot sign in');
  assert.equal(await code(run('own-s', { role: 'cleaner', action: 'get' })), 'invalid-argument');
});
test('ACC052/ACC053 principal save: the old switches stay in principalAccess, markers block exactly the switched screens, the receipt lists the change', { skip }, async () => {
  const r = await run('own-s', { role: 'principal', action: 'save', scope: 'role', perms: { 'area-payroll': 'view', calendar: false, notices: 'view' }, revision: 0 });
  assert.deepEqual(await doc('settings/principalAccess'), { payroll: true, fees: true, admissions: true });
  assert.deepEqual(r.receipt.changed.sort(), ['area-payroll', 'calendar', 'notices']); assert.equal(r.receipt.revision, 1);
  assert.deepEqual(await markers(), ['pol_principalcreatecalendar', 'pol_principalcreatenotices', 'pol_principaldeletecalendar', 'pol_principaldeletenotices', 'pol_principalgetcalendar', 'pol_principallistcalendar', 'pol_principalupdatecalendar', 'pol_principalupdatenotices']);
  const pol = await doc('settings/principalPolicy'); assert.deepEqual(pol.offScreens, ['calendar']); assert.deepEqual(pol.viewScreens, ['notices']);
  // ACC055: back to the defaults removes every marker, and payroll is off again
  const back = await run('own-s', { role: 'principal', action: 'save', scope: 'role', reset: true, perms: {}, revision: 1 });
  assert.deepEqual(await markers(), []); assert.deepEqual(await doc('settings/principalAccess'), { payroll: false, fees: true, admissions: true }); assert.equal(back.teacher.notices, true);
  assert.equal(await code(run('own-s', { role: 'principal', action: 'save', scope: 'role', perms: { backup: false }, revision: 2 })), 'invalid-argument', 'owner-only screens cannot be given');
  assert.equal(await code(run('own-s', { role: 'principal', action: 'save', scope: 'role', perms: { calendar: true }, revision: 2 })), 'invalid-argument', 'no Manage where nothing is saved');
});
test('ACC044-style: two tabs saving the principal settings: the second is refused and changes nothing; preview writes nothing', { skip }, async () => {
  const pv = await run('own-s', { role: 'principal', action: 'preview', scope: 'role', perms: { timetable: false } });
  assert.equal(pv.preview.perms.timetable.level, false); assert.deepEqual(pv.preview.lists.off, ['timetable']); assert.deepEqual(await markers(), []); assert.equal(await doc('settings/principalPolicy'), null);
  await run('own-s', { role: 'principal', action: 'save', scope: 'role', perms: { timetable: false }, revision: 0 });
  assert.equal(await code(run('own-s', { role: 'principal', action: 'save', scope: 'role', perms: { timetable: 'view' }, revision: 0 })), 'aborted');
  assert.deepEqual((await doc('settings/principalPolicy')).offScreens, ['payroll', 'payslip', 'timetable'], 'payroll stays off by default');
});
test('ACC057/ACC062 student and parent saves keep each other: a parent switch never changes the student\'s, and audit entries are written', { skip }, async () => {
  await run('own-s', { role: 'student', action: 'save', scope: 'role', perms: { 'portal-submit': false }, revision: 0 });
  await run('own-s', { role: 'parent', action: 'save', scope: 'role', perms: { 'portal-messages': 'view', 'portal-fees': false }, revision: 1 });
  const fp = await doc('settings/familyPolicy'); assert.deepEqual(fp.student, { 'portal-submit': false }); assert.deepEqual(fp.parent, { 'portal-messages': 'view', 'portal-fees': false });
  const m = await markers(); assert.ok(m.includes('pol_studentcreatesubmissions') && !m.includes('pol_studentgethomework'), 'submitting off, homework still readable');
  assert.ok(m.includes('pol_parentcreatemessages') && !m.includes('pol_parentgetmessages'), 'messages at View: read, not send'); assert.ok(m.includes('pol_parentgetpayments'));
  assert.equal(await code(run('own-s', { role: 'parent', action: 'save', scope: 'role', perms: { 'portal-submit': true }, revision: 2 })), 'invalid-argument', 'never student-only submission for a parent');
  assert.equal(await code(run('own-s', { role: 'student', action: 'save', scope: 'role', perms: { 'portal-profile': false }, revision: 2 })), 'invalid-argument', 'identity stays on');
  assert.ok((await db.collection('schools/' + S + '/auditLog').where('kind', '==', 'permission-changed').get()).size >= 2);
});
test('ACC064 a parent whose Fees screen is off cannot open fee payment; with Fees on the payment flow is reached as before (no real payment)', { skip }, async () => {
  const info = (uid) => fn.schoolFeePayInfo.run(req(uid, { schoolId: S, studentId: 's1' }));
  const before = await msg(info('par1')); assert.doesNotMatch(before, /switched fees off/);
  await run('own-s', { role: 'parent', action: 'save', scope: 'role', perms: { 'portal-fees': false }, revision: 0 });
  assert.match(await msg(info('par1')), /switched fees off/);
  assert.match(await msg(fn.schoolFinMine.run(req('par1', { schoolId: S, studentId: 's1' }))), /switched fees off/, 'own bills follow the switch too');
});
test('ACC066-ACC070 the Office staff tab still lists the three office roles as they are (the switches have their own roles)', { skip }, async () => {
  const o = await run('own-s', { role: 'office', action: 'get' }); assert.deepEqual(o.office.map((x) => x.name), ['Fee office', 'Admission office', 'Other staff']);
  assert.equal(await code(run('own-s', { role: 'office', action: 'save', perms: {}, revision: 0 })), 'failed-precondition');
  for (const who of ['acc1', 'off1']) assert.equal(await code(run(who, { role: 'office', action: 'get' })), 'permission-denied', who + ' cannot read or change permissions');
});
// The whole chain: the owner saves on the real server function, then the principal and a parent hit the real rules.
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
const tokenFor = (uid) => { const now = Math.floor(Date.now() / 1000); return b64({ alg: 'none', typ: 'JWT' }) + '.' + b64({ iss: 'https://securetoken.google.com/' + project, aud: project, sub: uid, user_id: uid, iat: now, auth_time: now, exp: now + 3600, email: uid + '@example.com', email_verified: true, firebase: { sign_in_provider: 'password', identities: {} } }) + '.'; };
const restGet = async (uid, path) => { const r = await fetch(`http://${host}/v1/projects/${project}/databases/(default)/documents/schools/${S}/${path}`, { headers: { Authorization: 'Bearer ' + tokenFor(uid) } }); await r.arrayBuffer(); return r.status; };
test('ACC055/ACC060/ACC065 end to end: a save on the server is what the database then allows and refuses', { skip }, async () => {
  const { readFileSync } = await import('node:fs');
  const lr = await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') }] } }) });
  assert.equal(lr.status, 200);
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'growth', status: 'active' });
  await db.doc('schools/' + S + '/calendar/cal1aaaaaaaa').set({ title: 'Sports day', date: '2021-02-01', kind: 'event' });
  await db.doc('schools/' + S + '/notices/n1aaaaaaaaaa').set({ title: 'Hi', body: 'Hello', audience: 'all', createdAt: '2021-01-01', createdBy: 'own-s' });
  assert.equal(await restGet('pr1', 'calendar/cal1aaaaaaaa'), 200); assert.equal(await restGet('par1', 'calendar/cal1aaaaaaaa'), 200);
  await run('own-s', { role: 'principal', action: 'save', scope: 'role', perms: { calendar: false }, revision: 0 });
  await run('own-s', { role: 'parent', action: 'save', scope: 'role', perms: { 'portal-calendar': false }, revision: 0 });
  assert.equal(await restGet('pr1', 'calendar/cal1aaaaaaaa'), 403, 'principal: Off'); assert.equal(await restGet('par1', 'calendar/cal1aaaaaaaa'), 403, 'parent: Off');
  assert.equal(await restGet('pr1', 'notices/n1aaaaaaaaaa'), 200); assert.equal(await restGet('par1', 'notices/n1aaaaaaaaaa'), 200, 'other screens untouched');
  assert.equal(await restGet('own-s', 'calendar/cal1aaaaaaaa'), 200, 'the owner is never limited');
  await run('own-s', { role: 'parent', action: 'save', scope: 'role', reset: true, perms: {}, revision: 1 });
  assert.equal(await restGet('par1', 'calendar/cal1aaaaaaaa'), 200, 'reset gives it back');
});
// Batch 79 (ACC066-ACC070): the fee office and admission office switches, on the real server calls and the real rules.
test('ACC067 fee office: recording or asking for refunds can be switched off separately; the whole centre too; the owner is never limited', { skip }, async () => {
  const fin = (uid, action) => msg(fn.schoolFinance.run(req(uid, { schoolId: S, action, studentId: 'st1', yearId: 'y1', amount: 100 })));
  assert.doesNotMatch(await fin('acc1', 'recordPayment'), /switched this off/, 'default: recording is allowed (stops later, the centre is not set up)');
  await run('own-s', { role: 'accountant', action: 'save', scope: 'role', perms: { 'fin-record': false }, revision: 0 });
  assert.match(await fin('acc1', 'recordPayment'), /switched this off for the fee office/); assert.match(await fin('acc1', 'remind'), /switched this off/);
  assert.doesNotMatch(await fin('acc1', 'refundRequest'), /switched this off/, 'asking for a refund is a separate switch');
  assert.doesNotMatch(await fin('own-s', 'recordPayment'), /switched this off/, 'the owner');
  await run('own-s', { role: 'accountant', action: 'save', scope: 'role', perms: { 'fin-view': false }, revision: 1 });
  assert.match(await fin('acc1', 'status'), /switched the Financial Centre off for the fee office/); assert.match(await fin('acc1', 'refundRequest'), /switched/);
  assert.ok((await markers()).includes('pol_accountantgetpayments'));
  await run('own-s', { role: 'accountant', action: 'save', scope: 'role', reset: true, perms: {}, revision: 2 });
  assert.doesNotMatch(await fin('acc1', 'status'), /switched/); assert.deepEqual((await markers()).filter((m) => m.startsWith('pol_accountant')), [], 'reset clears the markers');
  assert.equal(await code(run('acc1', { role: 'accountant', action: 'get' })), 'permission-denied', 'the fee office cannot change its own switches');
});
test('ACC068 admission office: admitting can be switched off; enquiries at View are read but not updated (real rules)', { skip }, async () => {
  const { readFileSync } = await import('node:fs');
  await fetch(`http://${host}/emulator/v1/projects/${project}:securityRules`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') }] } }) });
  const opts = (uid) => msg(fn.admissionOptions.run(req(uid, { schoolId: S })));
  assert.doesNotMatch(await opts('off1'), /switched this off/);
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'growth', status: 'active' });
  await db.doc('schools/' + S + '/enquiries/EQ-1').set({ studentName: 'Ravi Das', classApplying: 'Class 6', guardianName: 'Mita Das', phone: '9830012345', createdAt: '2026-12-01', status: 'new' });
  const update = (st) => fetch(`http://${host}/v1/projects/${project}/databases/(default)/documents/schools/${S}/enquiries/EQ-1?updateMask.fieldPaths=status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokenFor('off1') }, body: JSON.stringify({ fields: { status: { stringValue: st } } }) }).then((r) => r.status);
  assert.equal(await update('contacted'), 200, 'control: by default the admission office updates an enquiry');
  await run('own-s', { role: 'admission', action: 'save', scope: 'role', perms: { 'adm-admit': false, 'adm-enquiries': 'view' }, revision: 0 });
  assert.match(await opts('off1'), /switched this off for the admission office/); assert.doesNotMatch(await opts('own-s'), /switched this off/);
  await db.doc('schools/' + S + '/billing/main').set({ plan: 'growth', status: 'active' });
  await db.doc('schools/' + S + '/enquiries/EQ-1').set({ studentName: 'Ravi Das', classApplying: 'Class 6', guardianName: 'Mita Das', phone: '9830012345', createdAt: '2026-12-01', status: 'new' });
  assert.equal(await restGet('off1', 'enquiries/EQ-1'), 200, 'View reads');
  const upd = await fetch(`http://${host}/v1/projects/${project}/databases/(default)/documents/schools/${S}/enquiries/EQ-1?updateMask.fieldPaths=status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tokenFor('off1') }, body: JSON.stringify({ fields: { status: { stringValue: 'contacted' } } }) });
  assert.equal(upd.status, 403, 'View: no updating');
  await run('own-s', { role: 'admission', action: 'save', scope: 'role', perms: { 'adm-enquiries': false }, revision: 1 });
  assert.equal(await restGet('off1', 'enquiries/EQ-1'), 403, 'Off'); assert.equal(await restGet('own-s', 'enquiries/EQ-1'), 200, 'the owner');
});
