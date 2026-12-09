// AZIZ One Mark 01 Phase 03 (ECO031 to ECO045): free teacher registration, the 30-field profile and the coaching onboarding fields.
import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const T = require('../functions/teacherreg.js');
const A = require('../functions/auid.js');
class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }

// A small in-memory Firestore: documents, sub-collections, merge writes and transactions.
function fakeDb() {
  const data = new Map();
  const mk = (p) => ({ path: p,
    async get() { return { exists: data.has(p), data: () => data.get(p), id: p.split('/').pop() }; },
    async set(v, o) { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); },
    async delete() { data.delete(p); },
    collection: (n) => col(p + '/' + n) });
  const col = (p) => ({ doc: (id) => mk(p + '/' + id),
    async get() { const docs = [...data.keys()].filter((k) => k.startsWith(p + '/') && !k.slice(p.length + 1).includes('/')).map((k) => ({ id: k.split('/').pop(), data: () => data.get(k) })); return { docs }; } });
  return { data, doc: mk, collection: col,
    async runTransaction(fn) {
      const writes = [];
      const tx = { get: (r) => r.get(), create(r, v) { if (data.has(r.path)) throw new Error('exists'); writes.push([r.path, v]); }, update(r, v) { writes.push([r.path, { ...data.get(r.path), ...v }]); } };
      const out = await fn(tx); for (const [p, v] of writes) data.set(p, v); return out;
    } };
}
function fakeBucket() { const files = new Map(); return { files, file: (p) => ({ async save(buf) { files.set(p, buf); }, async download() { return [files.get(p)]; }, async delete() { files.delete(p); } }) }; }
let sent = []; let smsOn = true; let clockMs = Date.now();
function setup() {
  sent = []; smsOn = true; clockMs = Date.now();
  const db = fakeDb(); const b = fakeBucket(); let n = 0; let rateOk = true;
  const api = T.makeTeacherRegApi({ db, gate: { takeRate: async () => ({ ok: rateOk }) }, bucket: () => b, reserveAuid: (o) => A.reserveAuid(o), HttpsError, logger: { warn() {} }, newEventId: () => 'A' + (n += 1), now: () => new Date(),
    sendSms: async (m) => { sent.push(m); return smsOn ? { ok: true } : { ok: false, hint: 'off' }; }, clock: () => clockMs,
    requireAdmin: async (r) => { if (!r.auth || r.auth.token.admin !== true) throw new HttpsError('permission-denied', 'No.'); return { uid: r.auth.uid }; } });
  return { db, b, api, setRate: (v) => { rateOk = v; } };
}
const who = (uid, email, extra = {}) => ({ auth: { uid, token: { email, email_verified: true, ...extra } } });
const form = { fullName: 'Rina Das', mobile: '98300 12345' };
const pdf = 'data:application/pdf;base64,' + Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(300, 65)]).toString('base64');

test('the profile has exactly the 30 blueprint sections', () => {
  assert.equal(T.FIELDS.length, 30); assert.equal(new Set(T.FIELDS).size, 30);
  assert.equal(T.FIELDS[0], 'fullName'); assert.equal(T.FIELDS[29], 'auid');
});

test('ECO032 name and mobile are checked, mobile is stored in one international form', () => {
  assert.equal(T.checkProfile({ fullName: 'A', mobile: '12' }, { partial: true }).ok, false);
  const r = T.checkProfile({ fullName: '  Rina   Das ', mobile: '098300 12345' }, { partial: true });
  assert.equal(r.ok, true); assert.equal(r.clean.fullName, 'Rina Das'); assert.equal(r.clean.mobile, '+919830012345');
  assert.equal(T.checkProfile({ dateOfBirth: '2024-01-01' }, { partial: true, nowYear: 2026 }).ok, false, 'too young');
  assert.equal(T.checkProfile({ availability: [{ day: 'Mon', from: '10:00', to: '09:00' }] }, { partial: true }).ok, false);
  assert.equal(T.checkProfile({ experienceYears: 61 }, { partial: true }).ok, false);
});

test('ECO031 registration needs a verified email and is safe to repeat', async () => {
  const { api } = setup();
  await assert.rejects(api.register({ auth: { uid: 'u1', token: { email: 'r@x.in', email_verified: false } }, data: { values: form } }), /Verify your email/);
  const a = await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  const b = await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  assert.equal(a.created, true); assert.equal(b.created, false); assert.equal(a.auid, b.auid);
  assert.ok(A.isAuid(a.auid)); assert.equal(A.typeOf(a.auid), 'teacher');
  const p = await api.get(who('u1', 'r@x.in'));
  assert.equal(p.profile.verificationStatus, 'unverified'); assert.equal(p.profile.mobile, '+919830012345');
});

test('ECO032 registration without name or mobile is refused', async () => {
  const { api } = setup();
  await assert.rejects(api.register({ ...who('u1', 'r@x.in'), data: { values: { fullName: 'Rina Das' } } }), /required/);
  await assert.rejects(api.register({ ...who('u1', 'r@x.in'), data: { values: { mobile: '9830012345' } } }), /required|full name/i);
});

test('ECO044 a contact held by another account is never duplicated or merged by name', async () => {
  const { api } = setup();
  await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  // same mobile, different account and a different name
  await assert.rejects(api.register({ ...who('u2', 'other@x.in'), data: { values: { fullName: 'Someone Else', mobile: '+919830012345' } } }), (e) => e.code === 'already-exists' && /Sign in to that account/.test(e.message));
  // same name and different contacts is allowed: names alone never merge accounts
  const c = await api.register({ ...who('u3', 'third@x.in'), data: { values: { fullName: 'Rina Das', mobile: '+919000000001' } } });
  assert.equal(c.created, true);
  const chk = await api.linkCheck({ ...who('u2', 'other@x.in'), data: { mobile: '9830012345' } });
  assert.equal(chk.existing, true); assert.equal(chk.matches[0].kind, 'mobile');
  const none = await api.linkCheck({ ...who('u4', 'new@x.in'), data: { mobile: '9111111111' } });
  assert.equal(none.existing, false);
});

test('ECO031 registration and checks are rate limited', async () => {
  const { api, setRate } = setup(); setRate(false);
  await assert.rejects(api.register({ ...who('u1', 'r@x.in'), data: { values: form } }), (e) => e.code === 'resource-exhausted');
  await assert.rejects(api.linkCheck({ ...who('u1', 'r@x.in'), data: {} }), (e) => e.code === 'resource-exhausted');
});

test('ECO037 to ECO040 the teacher edits the profile; completion rises; the ID and verification cannot be set', async () => {
  const { api } = setup();
  const reg = await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  const start = (await api.get(who('u1', 'r@x.in'))).completion;
  assert.equal(start.ready, false); assert.deepEqual(start.missingRequired.sort(), ['classes', 'highestQualification', 'subjects']);
  const r = await api.save({ ...who('u1', 'r@x.in'), data: { values: { highestQualification: 'M.Sc Physics', subjects: 'Physics, Maths', classes: ['Class 11', 'Class 12'], experienceYears: 6, languages: 'Bengali, English',
    availability: [{ day: 'Mon', from: '16:00', to: '19:00' }], modePreference: 'both', privateTuition: true, auid: 'HACK', verificationStatus: 'verified', email: 'evil@x.in' } } });
  assert.equal(r.completion.ready, true); assert.ok(r.completion.percent > start.percent);
  assert.equal(r.profile.auid, reg.auid); assert.equal(r.profile.verificationStatus, 'unverified'); assert.equal(r.profile.email, 'r@x.in');
  assert.deepEqual(r.profile.subjects, ['Physics', 'Maths']);
  await assert.rejects(api.save({ ...who('u1', 'r@x.in'), data: { values: { experienceYears: -1 } } }), /years/);
  await assert.rejects(api.save({ ...who('u9', 'n@x.in'), data: { values: { gender: 'male' } } }), /Register as a teacher first/);
});

test('ECO042 only an administrator verifies; typed values are self-declared; an edit drops the proof', async () => {
  const { api } = setup();
  await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  await api.save({ ...who('u1', 'r@x.in'), data: { values: { highestQualification: 'B.Ed' } } });
  await assert.rejects(api.verify({ ...who('u1', 'r@x.in'), data: { uid: 'u1', status: 'verified' } }), (e) => e.code === 'permission-denied');
  await api.verify({ ...who('admin', 'a@x.in', { admin: true }), data: { uid: 'u1', status: 'verified', fields: ['highestQualification'], mobileVerified: true } });
  let v = await api.get(who('u1', 'r@x.in'));
  assert.equal(v.profile.verificationStatus, 'verified'); assert.equal(v.status.highestQualification, 'verified'); assert.equal(v.status.mobile, 'verified'); assert.equal(v.status.subjects, 'self-declared');
  v = await api.save({ ...who('u1', 'r@x.in'), data: { values: { highestQualification: 'M.Ed' } } });
  assert.equal(v.status.highestQualification, 'self-declared', 'changing a verified field removes its proof');
  v = await api.save({ ...who('u1', 'r@x.in'), data: { values: { mobile: '9000000002' } } });
  assert.equal(v.status.mobile, 'self-declared', 'a new mobile number must be verified again');
});

test('ECO043 nothing is shown by default; only ticked fields appear in the preview; private fields never do', async () => {
  const { api } = setup();
  const reg = await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  await api.save({ ...who('u1', 'r@x.in'), data: { values: { highestQualification: 'M.Sc', subjects: ['Physics'], classes: ['Class 10'], address: 'Secret lane', dateOfBirth: '1990-05-05', emergencyContact: { name: 'Mum', mobile: '9000000003' }, biography: 'Hello' } } });
  const viewer = who('c1', 'centre@x.in');
  let p = (await api.preview({ ...viewer, data: { auid: reg.auid } })).preview;
  assert.deepEqual(Object.keys(p).sort(), ['auid', 'fullName', 'verificationStatus']);
  await api.save({ ...who('u1', 'r@x.in'), data: { values: { visibility: { subjects: true, biography: true, classes: false } } } });
  p = (await api.preview({ ...viewer, data: { auid: reg.auid } })).preview;
  assert.deepEqual(p.subjects, ['Physics']); assert.equal(p.biography, 'Hello'); assert.equal(p.classes, undefined);
  for (const k of ['address', 'dateOfBirth', 'emergencyContact', 'mobile', 'email']) assert.equal(p[k], undefined, k + ' must stay private');
  await assert.rejects(api.save({ ...who('u1', 'r@x.in'), data: { values: { visibility: { emergencyContact: true } } } }), /never be shown/);
  assert.equal((await api.preview({ ...viewer, data: { auid: 'COA000000000' } })).found, false, 'a non-teacher ID gives nothing');
  assert.equal((await api.preview({ ...viewer, data: { auid: 'garbage' } })).found, false);
});

test('ECO041 certificates: real files only, kept private, reachable only by their owner', async () => {
  const { api, b } = setup();
  await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  await api.register({ ...who('u2', 'q@x.in'), data: { values: { fullName: 'Q Teacher', mobile: '9000000009' } } });
  await assert.rejects(api.certAdd({ ...who('u1', 'r@x.in'), data: { kind: 'qualification', title: 'B.Ed', file: 'data:application/pdf;base64,' + Buffer.alloc(300, 66).toString('base64') } }), /not a real/);
  await assert.rejects(api.certAdd({ ...who('u1', 'r@x.in'), data: { kind: 'other', title: 'x', file: pdf } }), /Choose/);
  await assert.rejects(api.certAdd({ ...who('u1', 'r@x.in'), data: { kind: 'qualification', title: 'B.Ed', file: 'data:text/html;base64,PGI+' } }), /PDF, JPG or PNG/);
  const { id } = await api.certAdd({ ...who('u1', 'r@x.in'), data: { kind: 'qualification', title: 'B.Ed certificate', file: pdf } });
  assert.ok(b.files.has('teacherCerts/u1/' + id));
  const mine = await api.certGet({ ...who('u1', 'r@x.in'), data: { id } });
  assert.equal(mine.contentType, 'application/pdf');
  await assert.rejects(api.certGet({ ...who('u2', 'q@x.in'), data: { id } }), (e) => e.code === 'not-found', 'another teacher cannot reach it');
  await assert.rejects(api.certGet({ ...who('u2', 'q@x.in'), data: { id: '../u1' } }), /Unknown/);
  const v = await api.get(who('u1', 'r@x.in'));
  assert.equal(v.status.qualificationCertificates, 'self-declared');
  await api.verify({ ...who('admin', 'a@x.in', { admin: true }), data: { uid: 'u1', certificateId: id } });
  assert.equal((await api.get(who('u1', 'r@x.in'))).status.qualificationCertificates, 'verified');
  await api.certRemove({ ...who('u1', 'r@x.in'), data: { id } });
  assert.equal(b.files.has('teacherCerts/u1/' + id), false);
});

test('ECO037 profile photo accepts only a real small picture', async () => {
  const { api, b } = setup();
  await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  await assert.rejects(api.photoSet({ ...who('u1', 'r@x.in'), data: { file: 'data:image/png;base64,' + Buffer.alloc(300, 1).toString('base64') } }), /not a real/);
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(300, 1)]).toString('base64');
  await api.photoSet({ ...who('u1', 'r@x.in'), data: { file: 'data:image/png;base64,' + png } });
  assert.ok(b.files.has('teacherPhotos/u1')); assert.equal((await api.get(who('u1', 'r@x.in'))).profile.hasPhoto, true);
});

test('ECO045 owner who is also a teacher: one person, one teacher ID, separate from the centre ID', async () => {
  const { api, db } = setup();
  // The owner already holds a centre ID and the teacher ID the centre screen issued (same uid, type teacher).
  const centre = await A.reserveAuid({ db, uid: 'own1', type: 'coaching', subject: 'ins-0123456789abcdef0123', tenantId: 'ins-0123456789abcdef0123' });
  const teacherFirst = await A.reserveAuid({ db, uid: 'own1', type: 'teacher', subject: 'own1' });
  const reg = await api.register({ ...who('own1', 'owner@x.in'), data: { values: { fullName: 'Owner Sir', mobile: '9830011111' } } });
  assert.equal(reg.auid, teacherFirst.auid, 'the existing teacher ID is reused, never a second one');
  assert.notEqual(reg.auid, centre.auid); assert.equal(A.typeOf(centre.auid), 'coaching');
});

test('ECO045 both free routes: a teacher registers alone, a coaching centre registers with the new onboarding fields', () => {
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  const block = src.match(/\/\/ --- institution rules begin[\s\S]*?\/\/ --- institution rules end ---/)[0];
  const lib = new Function('nodeCrypto', 'class HttpsError extends Error {}\n' + block + '\n; return { checkInstitution };')(nodeCrypto);
  const base = { centreName: 'Bright Path', ownerName: 'A Owner', email: 'o@bp.in', mobile: '+919830012345', address: '12 Main Road, Howrah', pin: '711101', classes: ['Class 8'], subjects: ['English'], teachingMode: 'offline', termsAccepted: true };
  const old = lib.checkInstitution('coaching', base, 2026); assert.equal(old.ok, true, 'a centre saved before Phase 03 still saves');
  const r = lib.checkInstitution('coaching', { ...base, state: 'West Bengal', district: 'Howrah', contactPerson: 'Manager', branches: [{ name: 'Main', address: '12 Main Road' }, { name: '' }],
    courses: [{ name: 'JEE', durationMonths: 24 }, { name: 'NEET', durationMonths: 999 }], workingHours: { from: '09:00', to: '20:00', days: ['Mon', 'Tue', 'Xyz'] } }, 2026);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.equal(r.clean.branches.length, 1); assert.equal(r.clean.courses[1].durationMonths, null); assert.deepEqual(r.clean.workingHours.days, ['Mon', 'Tue']); assert.equal(r.clean.district, 'Howrah');
  assert.equal(lib.checkInstitution('coaching', { ...base, workingHours: { from: '20:00', to: '09:00' } }, 2026).ok, false);
});

test('new collections are Functions-only and every callable is wired, rate limited and kept out of the gateway', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  for (const c of ['teacherProfiles', 'teacherContacts']) assert.ok(!rules.includes('match /' + c), c + ' must have no browser rule');
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  for (const n of ['teacherRegister', 'teacherProfileGet', 'teacherProfileSave', 'teacherLinkCheck', 'teacherPhotoSet', 'teacherCertificateAdd', 'teacherCertificateGet', 'teacherCertificateRemove', 'teacherPreview', 'adminTeacherVerify'])
    assert.ok(src.includes('exports.' + n + ' = onCall'), n);
  const gate = require('../functions/gate.js'); assert.ok(readFileSync(new URL('../functions/gate.js', import.meta.url), 'utf8').includes("'teacher-reg'"));
  const m = src.match(/const GATEWAY_NAME = (\/.*\/);/)[1]; assert.equal(new RegExp(m.slice(1, -1)).test('teacherRegister'), false);
});

test('the teacher page is routed, allowlisted, noindex and calls only the teacher functions', () => {
  const ht = readFileSync(new URL('../.htaccess', import.meta.url), 'utf8');
  assert.match(ht, /\^teacher\/\?\$ public\/teacher\.html/); assert.match(ht, /teacher-ui\\\.mjs/);
  const html = readFileSync(new URL('../public/teacher.html', import.meta.url), 'utf8');
  assert.match(html, /noindex/); assert.match(html, /\/teacher-ui\.mjs\?v=treg-1/);
  const ui = readFileSync(new URL('../public/teacher-ui.mjs', import.meta.url), 'utf8');
  for (const n of ['teacherRegister', 'teacherProfileGet', 'teacherProfileSave', 'teacherLinkCheck', 'teacherCertificateAdd', 'teacherCertificateRemove', 'teacherPhotoSet']) assert.ok(ui.includes("'" + n + "'"), n);
  assert.ok(!/innerHTML/.test(ui), 'no innerHTML: names and text are shown as plain text');
});

test('ECO033 mobile ownership: a code goes to the saved mobile, wrong or old codes fail, the right code verifies', async () => {
  const { api } = setup();
  await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  const r = await api.mobileSend(who('u1', 'r@x.in'));
  assert.equal(r.status, 'sent'); assert.equal(sent.length, 1); assert.equal(sent[0].to, '+919830012345');
  const code = /^([0-9]{6}) /.exec(sent[0].text)[1];
  assert.equal((await api.mobileSend(who('u1', 'r@x.in'))).status, 'wait', 'one code a minute');
  await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code: code === '000000' ? '111111' : '000000' } }), /not right/);
  assert.equal((await api.get(who('u1', 'r@x.in'))).status.mobile, 'self-declared');
  await api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code } });
  assert.equal((await api.get(who('u1', 'r@x.in'))).status.mobile, 'verified');
  assert.equal((await api.mobileSend(who('u1', 'r@x.in'))).status, 'verified');
});

test('ECO033 mobile codes: expire, lock after 5 wrong tries, stop working if the number changes, and say so when no SMS provider is set up', async () => {
  const { api } = setup();
  await api.register({ ...who('u1', 'r@x.in'), data: { values: form } });
  await api.mobileSend(who('u1', 'r@x.in')); let code = /^([0-9]{6}) /.exec(sent[0].text)[1];
  clockMs += 11 * 60000;
  await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code } }), /expired/);
  await api.mobileSend(who('u1', 'r@x.in')); code = /^([0-9]{6}) /.exec(sent[1].text)[1]; const bad = code === '123456' ? '654321' : '123456';
  for (let i = 0; i < 4; i += 1) await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code: bad } }), /not right/);
  await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code: bad } }), (e) => e.code === 'resource-exhausted');
  await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code } }), (e) => e.code === 'resource-exhausted', 'locked even for the right code');
  clockMs += 61000; await api.mobileSend(who('u1', 'r@x.in')); const c3 = /^([0-9]{6}) /.exec(sent[2].text)[1];
  await api.save({ ...who('u1', 'r@x.in'), data: { values: { mobile: '9000000077' } } });
  await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code: c3 } }), /expired/, 'a code for the old number is useless');
  smsOn = false; clockMs += 61000;
  assert.equal((await api.mobileSend(who('u1', 'r@x.in'))).status, 'not-configured');
  assert.equal((await api.get(who('u1', 'r@x.in'))).status.mobile, 'self-declared');
  await assert.rejects(api.mobileVerify({ ...who('u1', 'r@x.in'), data: { code: '123456' } }), /expired/);
});

test('ECO033 the mobile functions are wired', () => {
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
  assert.ok(src.includes('exports.teacherMobileSend = onCall') && src.includes('exports.teacherMobileVerify = onCall') && src.includes('sendSms: sendPlatformSms'));
  assert.ok(readFileSync(new URL('../public/teacher-ui.mjs', import.meta.url), 'utf8').includes("'teacherMobileVerify'"));
});
