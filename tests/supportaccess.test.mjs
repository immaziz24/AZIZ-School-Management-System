// Mark 5, batch D (SA-135, SA-143): the email setup check and scoped support access. Pure rules first, then the real function text on a stand-in database. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeDb, HttpsError, FieldValue } from './fakedb.mjs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const P = new Function(pure('email check rules') + pure('support access rules') + '\nreturn { emChecks, sacCheck, sacState, sacProject, SAC_AREAS, SAC_ID };')();
const NOW = Date.parse('2026-12-06T10:00:00Z');
const OK = { status: 'ok', list: [{ name: 'aziz.example', status: 'verified' }] }; const CFG = { provider: 'resend', fromAddress: 'noreply@aziz.example', replyTo: 'help@aziz.example' };
const states = (r) => Object.fromEntries(r.checks.map((c) => [c.key, c.state]));

test('SA-135: a complete setup is ready, and each missing piece is named with what to do', () => {
  const r = P.emChecks(CFG, true, OK); assert.equal(r.verdict, 'ready'); assert.deepEqual(states(r), { provider: 'ok', from: 'ok', reply: 'ok', secret: 'ok', accepted: 'ok', domain: 'ok' });
  const none = P.emChecks({}, false, { status: 'skipped', list: [] }); assert.equal(none.verdict, 'not-ready'); assert.deepEqual(states(none), { provider: 'bad', from: 'bad', secret: 'bad', accepted: 'bad', domain: 'bad' }); assert.match(none.checks.find((c) => c.key === 'secret').detail, /RESEND_API_KEY/);
  assert.equal(states(P.emChecks({ ...CFG, provider: 'sendgrid' }, true, OK)).provider, 'bad', 'only Resend is connected');
});
test('SA-135: a key that can send but not list domains is "probably ready", a refused key is not ready, an unverified or missing domain is not ready', () => {
  const restricted = P.emChecks(CFG, true, { status: 'restricted', list: [] }); assert.equal(restricted.verdict, 'probably-ready'); assert.deepEqual([states(restricted).accepted, states(restricted).domain], ['warn', 'warn']);
  const refused = P.emChecks(CFG, true, { status: 'rejected', list: [] }); assert.equal(refused.verdict, 'not-ready'); assert.equal(states(refused).accepted, 'bad');
  assert.equal(states(P.emChecks(CFG, true, { status: 'ok', list: [{ name: 'aziz.example', status: 'pending' }] })).domain, 'bad'); assert.equal(states(P.emChecks(CFG, true, { status: 'ok', list: [{ name: 'other.example', status: 'verified' }] })).domain, 'bad');
  assert.equal(states(P.emChecks(CFG, true, { status: 'ok', list: [{ name: 'AZIZ.Example', status: 'verified' }] })).domain, 'ok', 'domain names are compared without regard to capitals'); assert.equal(states(P.emChecks({ ...CFG, replyTo: 'nope' }, true, OK)).reply, 'warn');
});
test('SA-143: access needs a real staff id, school id, at least one known area, and 1 to 72 hours; the end time is worked out from now', () => {
  const good = { staffUid: 'staff_001', schoolId: 'abcd-school', areas: ['tickets', 'profile', 'tickets'], hours: 5, note: ' help with ticket ' };
  assert.deepEqual(P.sacCheck(good, NOW), { ok: true, clean: { staffUid: 'staff_001', schoolId: 'abcd-school', areas: ['profile', 'tickets'], hours: 5, note: 'help with ticket', expiresMs: NOW + 5 * 3600000 } });
  assert.equal(P.sacCheck({ ...good, hours: undefined }, NOW).clean.hours, 24);
  for (const bad of [{ staffUid: 'a/b' }, { staffUid: 'x' }, { schoolId: '' }, { schoolId: 'a/b' }, { areas: [] }, { areas: ['students'] }, { areas: 'profile' }, { hours: 0 }, { hours: 73 }, { hours: 'many' }]) assert.equal(P.sacCheck({ ...good, ...bad }, NOW).ok, false, JSON.stringify(bad));
  assert.deepEqual(P.SAC_AREAS, ['profile', 'billing', 'usage', 'tickets'], 'student, family and money records are not areas');
});
test('SA-143: a grant is active until it ends or is revoked, and only the areas it names are ever returned', () => {
  assert.equal(P.sacState({ expiresMs: NOW + 1, revokedMs: 0 }, NOW), 'active'); assert.equal(P.sacState({ expiresMs: NOW, revokedMs: 0 }, NOW), 'expired'); assert.equal(P.sacState({ expiresMs: NOW + 1, revokedMs: NOW - 5 }, NOW), 'revoked'); assert.equal(P.sacState(null, NOW), 'none');
  assert.deepEqual(P.sacProject(['usage'], { profile: { a: 1 }, usage: { b: 2 }, students: [1] }), { usage: { b: 2 } }); assert.deepEqual(P.sacProject(['students', 'profile'], { students: [1], profile: { a: 1 } }), { profile: { a: 1 } }, 'an area the rules do not know is never returned');
});

// ---- the real function text on a stand-in database ----
const instRow = src.slice(src.indexOf('const instRow ='), src.indexOf('// --- directory rules begin'));
const rpWho = src.slice(src.indexOf('// Who is calling: the super admin, or an active staff member'), src.indexOf('async function rpPool'));
const code = src.slice(src.indexOf('exports.adminEmailCheck ='), src.indexOf('// ---- Automatic notices with a review step')).replace(/\/\/ --- support access rules begin[\s\S]*?\/\/ --- support access rules end ---/, '');
function world({ secret = 'SECRET-KEY-VALUE', fetchImpl } = {}) {
  const seed = { 'platformAdmins/boss': { active: true }, 'platformStaff/staff-sup1': { email: 'sup@x.test', status: 'active', perms: { support: true } }, 'platformStaff/staff-sup2': { email: 'sup2@x.test', status: 'active', perms: { support: true } }, 'platformStaff/staff-fin1': { email: 'fin@x.test', status: 'active', perms: { finance: true } }, 'platformStaff/staff-gone': { email: 'g@x.test', status: 'revoked', perms: { support: true } },
    'institutions/tutor1': { name: 'Bright Tuition', type: 'tuition', status: 'active', planId: 'free', ownerEmail: 'o@x.test', usage: { activeStudents: 12 }, limits: { activeStudents: 50 }, profile: { locality: 'Kolkata' }, students: 'private' }, 'institutions/tutor1/students/S1': { name: 'Secret Child' },
    'schools/abcd': { name: 'ABCD School', city: 'Delhi' }, 'schools/abcd/billing/main': { plan: 'standard', status: 'active', renewsOn: '2026-12-20' }, 'schools/abcd/usage/main': { students: 80, staff: 5, storageMb: 90 }, 'schools/abcd/invoices/I1': { status: 'overdue', amount: 1000, amountPaid: 200 }, 'schools/abcd/invoices/I2': { status: 'paid', amount: 500, amountPaid: 500 },
    'schools/abcd/students/S1': { name: 'Secret Child Two' }, 'supportTickets/t1': { schoolId: 'abcd', subject: 'Printer fault', status: 'open', priority: 'high', createdOn: '2026-12-01' }, 'supportTickets/t2': { schoolId: 'other', subject: 'Not yours', status: 'open' },
    'platformConfig/email': CFG };
  const w = makeDb(seed); const audits = []; const ex = {}; const fetched = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); const a = await w.db.doc('platformAdmins/' + request.auth.uid).get(); if (!a.exists) throw new HttpsError('permission-denied', 'Only a platform administrator.'); return { uid: request.auth.uid, email: String(request.auth.token.email), options }; };
  new Function('exports', 'onCall', 'HttpsError', 'db', 'text', 'adminAudit', 'newEventId', 'FieldValue', 'getSecret', 'fetch', 'logger', 'requirePlatformAdmin', 'billIstDay', pure('report rules') + '\n' + pure('email check rules') + pure('support access rules') + '\n' + instRow + '\n' + rpWho + '\n' + code)(
    ex, (o, f) => f, HttpsError, w.db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), async (uid, email, action, tenant, reason, detail) => { audits.push({ uid, action, tenant, reason, detail }); }, (p) => p + '-ID' + String(++counter).padStart(6, '0'), FieldValue, async () => secret, async (url, init) => { fetched.push([url, init]); return fetchImpl(url, init); }, { warn() {}, error() {} },
    (request, options) => { const seen = options; audits.sensitive = (audits.sensitive || 0) + (seen && seen.sensitive ? 1 : 0); return requirePlatformAdmin(request, options); }, () => '2026-12-06');
  return { ...w, audits, ex, fetched };
}
const as = (uid, data) => ({ auth: uid ? { uid, token: { email: uid + '@example.com' } } : undefined, data });
const code2 = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const res = (status, body) => ({ ok: status < 300, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

test('SA-135: the check proves the key works without ever returning it, is for the super admin only, and is audited', async () => {
  const w = world({ fetchImpl: async () => res(200, { data: [{ name: 'aziz.example', status: 'verified' }] }) }); const r = await w.ex.adminEmailCheck(as('boss', {}));
  assert.equal(r.verdict, 'ready'); assert.doesNotMatch(JSON.stringify(r), /SECRET-KEY-VALUE/); assert.equal(w.fetched[0][0], 'https://api.resend.com/domains'); assert.equal(w.fetched[0][1].headers.Authorization, 'Bearer SECRET-KEY-VALUE'); assert.equal(w.audits.at(-1).action, 'email-check'); assert.doesNotMatch(JSON.stringify(w.audits), /SECRET-KEY-VALUE/);
  assert.equal(await code2(w.ex.adminEmailCheck(as('staff-sup1', {}))), 'permission-denied'); assert.equal(await code2(w.ex.adminEmailCheck(as(null, {}))), 'unauthenticated');
});
test('SA-135: a refused key, a send-only key, a network failure and a missing key each give the right verdict, and a missing key is never sent anywhere', async () => {
  assert.equal((await world({ fetchImpl: async () => res(401, 'invalid api key') }).ex.adminEmailCheck(as('boss', {}))).verdict, 'not-ready');
  assert.equal((await world({ fetchImpl: async () => res(401, '{"name":"restricted_api_key"}') }).ex.adminEmailCheck(as('boss', {}))).verdict, 'probably-ready');
  assert.equal((await world({ fetchImpl: async () => { throw new Error('offline'); } }).ex.adminEmailCheck(as('boss', {}))).verdict, 'probably-ready');
  const w = world({ secret: null, fetchImpl: async () => res(200, {}) }); const r = await w.ex.adminEmailCheck(as('boss', {})); assert.equal(r.verdict, 'not-ready'); assert.equal(w.fetched.length, 0, 'with no key, nothing is sent to Resend');
});
test('SA-135: the last test email result is shown, and the test email function records it', async () => {
  const w = world({ fetchImpl: async () => res(200, { data: [] }) }); w.store.set('platformJobs/emailTest', { ok: false, to: 'me@x.test', atMs: NOW, error: 'Resend answered 403' }); const r = await w.ex.adminEmailCheck(as('boss', {})); assert.deepEqual(r.lastTest, { ok: false, atMs: NOW, to: 'me@x.test', error: 'Resend answered 403' });
  const t = src.slice(src.indexOf('exports.sendTestEmail ='), src.indexOf('// Ticket classification.')); assert.match(t, /platformJobs\/emailTest/);
});

test('SA-143: only the super admin gives access, with a recent second factor, to an active staff member who has the support permission, for a school that exists', async () => {
  const w = world(); const g = { kind: 'grant', staffUid: 'staff-sup1', schoolId: 'abcd', areas: ['profile', 'tickets'], hours: 2 };
  const r = await w.ex.adminSupportAccessSet(as('boss', g)); assert.equal(r.ok, true); assert.ok(Math.abs(r.expiresMs - Date.now() - 2 * 3600000) < 5000); const rec = w.store.get('platformSupportGrants/' + r.id); assert.deepEqual([rec.staffUid, rec.schoolId, rec.areas, rec.revokedMs], ['staff-sup1', 'abcd', ['profile', 'tickets'], 0]);
  assert.equal(w.audits.at(-1).action, 'support-access-granted'); assert.equal(w.audits.sensitive, 1, 'the second-factor check is asked for');
  for (const [who, data, want] of [['staff-sup1', g, 'permission-denied'], ['staff-fin1', g, 'permission-denied'], [null, g, 'unauthenticated'], ['boss', { ...g, staffUid: 'staff-fin1' }, 'failed-precondition'], ['boss', { ...g, staffUid: 'staff-gone' }, 'failed-precondition'], ['boss', { ...g, staffUid: 'staff-nobody' }, 'failed-precondition'], ['boss', { ...g, schoolId: 'nowhere' }, 'not-found'], ['boss', { ...g, areas: ['students'] }, 'invalid-argument'], ['boss', { ...g, kind: 'other' }, 'invalid-argument']]) assert.equal(await code2(w.ex.adminSupportAccessSet(as(who, data))), want, who + ' ' + JSON.stringify(data));
  assert.equal((await w.ex.adminSupportAccessSet(as('boss', { ...g, schoolId: 'tutor1' }))).ok, true, 'a tuition account can be given too');
});
test('SA-143: the staff member opens a school only through their own active grant, sees only the areas granted, never student records, and every view is audited and counted', async () => {
  const w = world(); const id = (await w.ex.adminSupportAccessSet(as('boss', { kind: 'grant', staffUid: 'staff-sup1', schoolId: 'abcd', areas: ['billing', 'usage', 'tickets', 'profile'], hours: 1 }))).id;
  const v = await w.ex.adminSupportView(as('staff-sup1', { id })); assert.deepEqual(Object.keys(v.data).sort(), ['billing', 'profile', 'tickets', 'usage']); assert.deepEqual(v.data.billing, { plan: 'standard', status: 'active', renewsOn: '2026-12-20', unpaidInvoices: 1, owing: 800 }); assert.deepEqual(v.data.usage, { students: 80, staff: 5, storageMb: 90 });
  assert.deepEqual(v.data.tickets.map((t) => t.subject), ['Printer fault'], 'only this school\'s tickets'); assert.doesNotMatch(JSON.stringify(v), /Secret Child/); assert.equal(w.audits.at(-1).action, 'support-view'); assert.equal(w.store.get('platformSupportGrants/' + id).views, 1); assert.equal((await w.ex.adminSupportView(as('staff-sup1', { id }))).ok, true); assert.equal(w.store.get('platformSupportGrants/' + id).views, 2);
  assert.equal(await code2(w.ex.adminSupportView(as('staff-sup2', { id }))), 'permission-denied', 'another staff member cannot use it'); assert.equal(await code2(w.ex.adminSupportView(as('boss', { id }))), 'permission-denied'); assert.equal(await code2(w.ex.adminSupportView(as('staff-sup1', { id: 'SG-NOPE1234' }))), 'permission-denied'); assert.equal(await code2(w.ex.adminSupportView(as('staff-sup1', { id: '../x' }))), 'invalid-argument');
  const t = await w.ex.adminSupportAccessSet(as('boss', { kind: 'grant', staffUid: 'staff-sup1', schoolId: 'tutor1', areas: ['profile', 'usage'], hours: 1 })); const tv = await w.ex.adminSupportView(as('staff-sup1', { id: t.id })); assert.deepEqual(Object.keys(tv.data).sort(), ['profile', 'usage']); assert.equal(tv.data.profile.city, 'Kolkata'); assert.doesNotMatch(JSON.stringify(tv), /Secret Child|private/);
  w.store.get('platformStaff/staff-sup1').perms = { support: false }; assert.equal(await code2(w.ex.adminSupportView(as('staff-sup1', { id }))), 'permission-denied', 'losing the permission ends the access at once');
});
test('SA-143: an expired grant, an early end, and a repeated end are all handled; ending is audited and needs the second factor', async () => {
  const w = world(); const id = (await w.ex.adminSupportAccessSet(as('boss', { kind: 'grant', staffUid: 'staff-sup1', schoolId: 'abcd', areas: ['profile'], hours: 1 }))).id; w.store.get('platformSupportGrants/' + id).expiresMs = Date.now() - 1;
  assert.equal(await code2(w.ex.adminSupportView(as('staff-sup1', { id }))), 'failed-precondition'); const id2 = (await w.ex.adminSupportAccessSet(as('boss', { kind: 'grant', staffUid: 'staff-sup1', schoolId: 'abcd', areas: ['profile'], hours: 5 }))).id; assert.equal((await w.ex.adminSupportView(as('staff-sup1', { id: id2 }))).ok, true);
  assert.deepEqual(await w.ex.adminSupportAccessSet(as('boss', { kind: 'revoke', id: id2 })), { ok: true, unchanged: false }); assert.equal(w.audits.at(-1).action, 'support-access-revoked'); assert.equal(await code2(w.ex.adminSupportView(as('staff-sup1', { id: id2 }))), 'failed-precondition'); assert.equal((await w.ex.adminSupportAccessSet(as('boss', { kind: 'revoke', id: id2 }))).unchanged, true);
  assert.equal(await code2(w.ex.adminSupportAccessSet(as('staff-sup1', { kind: 'revoke', id: id2 }))), 'permission-denied'); assert.equal(await code2(w.ex.adminSupportAccessSet(as('boss', { kind: 'revoke', id: 'SG-MISSING1' }))), 'not-found'); assert.equal(await code2(w.ex.adminSupportAccessSet(as('boss', { kind: 'revoke', id: 'bad' }))), 'invalid-argument');
});
test('SA-143: the list shows the super admin every grant with the staff and schools to choose from, and shows staff only their own, and finance staff nothing', async () => {
  const w = world(); await w.ex.adminSupportAccessSet(as('boss', { kind: 'grant', staffUid: 'staff-sup1', schoolId: 'abcd', areas: ['profile'], hours: 1 })); await w.ex.adminSupportAccessSet(as('boss', { kind: 'grant', staffUid: 'staff-sup2', schoolId: 'tutor1', areas: ['usage'], hours: 1 }));
  const all = await w.ex.adminSupportAccessList(as('boss', {})); assert.equal(all.items.length, 2); assert.deepEqual(all.team.map((t) => t.uid).sort(), ['staff-sup1', 'staff-sup2']); assert.deepEqual(all.schools.map((s) => s.id).sort(), ['abcd', 'tutor1']);
  const mine = await w.ex.adminSupportAccessList(as('staff-sup1', {})); assert.deepEqual(mine.items.map((x) => x.schoolId), ['abcd']); assert.deepEqual([mine.team, mine.schools], [[], []]); assert.equal(await code2(w.ex.adminSupportAccessList(as('staff-fin1', {}))), 'permission-denied');
});
test('support access never reads student, family or money records, never takes a reason box, and every function checks who is calling', () => {
  const v = code.slice(code.indexOf('exports.adminSupportView')); assert.doesNotMatch(v, /\/students|\/members|\/payments|healthRecords|\/fees/); assert.doesNotMatch(code, /d\.reason|data\.reason/); assert.equal((code.match(/requirePlatformAdmin\(request, \{ sensitive: true \}\)/g) || []).length, 1);
  for (const f of ['adminSupportAccessList', 'adminSupportView']) assert.match(code.slice(code.indexOf('exports.' + f)), /^[^\n]*\n\s*const who = await rpWho\(request\)/); for (const a of ['support-access-granted', 'support-access-revoked', 'support-view']) assert.match(code, new RegExp("'" + a + "'"));
});
