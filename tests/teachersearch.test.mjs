// AZIZ One Mark 02 Phase 05 (ECO061 to ECO075): exact teacher AZIZ ID lookup by institution and school administrators.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const S = require('../functions/teachersearch.js'); const T = require('../functions/teacherreg.js'); const A = require('../functions/auid.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }

const GOOD = 'TCH' + 'ABCDEFGHJ'; // 12 characters from the ID alphabet
function setup({ rateOk = true, counterDown = false, previews = { [GOOD]: { auid: GOOD, fullName: 'Rina Das', verificationStatus: 'verified' } } } = {}) {
  const data = new Map(); let n = 0; let t = 1_700_000_000_000; const calls = []; const warns = [];
  const mk = (p) => ({ path: p, async get() { return { exists: data.has(p), data: () => data.get(p) }; }, async set(v, o) { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); } });
  const db = { doc: mk };
  data.set('schools/sch1/members/own', { role: 'owner', active: true }); data.set('schools/sch1/members/pri', { role: 'principal', active: true }); data.set('schools/sch1/members/tea', { role: 'teacher', active: true }); data.set('schools/sch1/members/off', { role: 'owner', active: false });
  const members = { 'inst-owner': { tenantId: 'ins-0123456789abcdef0123', role: 'owner' }, 'inst-teacher': { tenantId: 'ins-0123456789abcdef0123', role: 'teacher' } };
  const requireMember = async (request, d, roles) => { const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { uid: request.auth.uid, tenantId: m.tenantId, role: m.role }; };
  const api = S.makeTeacherSearchApi({ db, gate: { takeRate: async (k) => { if (counterDown) throw new Error('down'); calls.push(k); return rateOk ? { ok: true } : { ok: false, retryAfterMs: 120000 }; } }, requireMember, HttpsError, logger: { warn: (...a) => warns.push(a) },
    newEventId: (p) => p + (n += 1), now: () => new Date(), lookupPreview: async (id) => previews[id] || null, clock: () => t });
  return { api, data, calls, warns, tick: (ms) => { t += ms; } };
}
const inst = (uid, auid, extra = {}) => ({ auth: { uid, token: { email_verified: true } }, data: { tenantId: 'ins-0123456789abcdef0123', auid, ...extra } });
const school = (uid, auid, schoolId = 'sch1') => ({ auth: { uid, token: { email_verified: true } }, data: { schoolId, auid } });

test('ECO062 and ECO071 only one well-formed teacher ID is accepted; lists, wildcards, partial and other ID types are refused', () => {
  assert.equal(S.readAuid(GOOD).auid, GOOD); assert.equal(S.readAuid('  ' + GOOD.toLowerCase() + ' ').auid, GOOD, 'case and spaces are tidied');
  for (const bad of [undefined, null, 5, ['TCHABCDEFGHJ'], { a: 1 }, '', 'TCH', GOOD + 'X', 'TCH*', 'TCHABCDE%', 'TCHABCDEFG*', GOOD + ',' + GOOD, 'TCH ABCDEFGH', 'tch_abcdefgh', 'TCH0ABCDEFG', 'XYZABCDEFGHJ', "TCHABCDEF'--", 'COAABCDEFGHJ', 'SCHABCDEFGHJ'])
    assert.ok(S.readAuid(bad).error, 'must refuse ' + JSON.stringify(bad));
});

test('ECO063, ECO065, ECO074 only an owner of the caller\'s own institution or a school owner or principal may look up', async () => {
  const w = setup();
  assert.equal((await w.api.institutionLookup(inst('inst-owner', GOOD))).found, true);
  await assert.rejects(w.api.institutionLookup(inst('inst-teacher', GOOD)), (e) => e.code === 'permission-denied', 'a centre teacher cannot');
  await assert.rejects(w.api.institutionLookup(inst('stranger', GOOD)), (e) => e.code === 'permission-denied');
  await assert.rejects(w.api.institutionLookup({ auth: { uid: 'inst-owner', token: { email_verified: true } }, data: { tenantId: 'ins-ffffffffffffffffffff', auid: GOOD } }), (e) => e.code === 'permission-denied', 'another centre\'s id is not trusted');
  await assert.rejects(w.api.institutionLookup({ data: { auid: GOOD } }), (e) => e.code === 'unauthenticated');
  await assert.rejects(w.api.institutionLookup({ auth: { uid: 'inst-owner', token: { email_verified: false } }, data: { tenantId: 'ins-0123456789abcdef0123', auid: GOOD } }), /Verify your email/);
  assert.equal((await w.api.schoolLookup(school('own', GOOD))).found, true); assert.equal((await w.api.schoolLookup(school('pri', GOOD))).found, true);
  for (const uid of ['tea', 'off', 'nobody']) await assert.rejects(w.api.schoolLookup(school(uid, GOOD)), (e) => e.code === 'permission-denied', uid);
  await assert.rejects(w.api.schoolLookup(school('own', GOOD, 'other-school')), (e) => e.code === 'permission-denied', 'a school owner cannot use another school');
  await assert.rejects(w.api.schoolLookup(school('own', GOOD, '../x')), /Unknown school/);
  assert.equal(w.calls.length > 0, true);
});

test('ECO064 and ECO073 valid, invalid and unknown IDs: unknown looks the same however it is unknown', async () => {
  const w = setup();
  const ok = await w.api.institutionLookup(inst('inst-owner', GOOD)); assert.equal(ok.preview.fullName, 'Rina Das');
  assert.deepEqual(await w.api.institutionLookup(inst('inst-owner', 'TCHJJJJJJJJJ')), { found: false });
  await assert.rejects(w.api.institutionLookup(inst('inst-owner', 'TCH')), /12 characters/);
  await assert.rejects(w.api.institutionLookup(inst('inst-owner', 'COAABCDEFGHJ')), /teacher ID/);
  const lines = [...w.data.entries()].filter(([k]) => k.startsWith('teacherLookups/')).map(([, v]) => v);
  assert.equal(lines.length, 2, 'valid-shape lookups are logged'); assert.deepEqual(lines.map((l) => l.found), [true, false]); assert.equal(lines[0].actor, 'inst-owner');
});

test('ECO070 every lookup uses the allowance first; at the limit nothing is looked up; if the counter fails nothing is looked up', async () => {
  const limited = setup({ rateOk: false });
  await assert.rejects(limited.api.institutionLookup(inst('inst-owner', GOOD)), (e) => e.code === 'resource-exhausted' && /2 minutes/.test(e.message));
  assert.equal([...limited.data.keys()].some((k) => k.startsWith('teacherLookups/')), false);
  const down = setup({ counterDown: true });
  await assert.rejects(down.api.schoolLookup(school('own', GOOD)), (e) => e.code === 'unavailable');
  const w = setup(); await w.api.institutionLookup(inst('inst-owner', 'TCH')).catch(() => {}); assert.equal(w.calls.length, 1, 'a wrong guess still uses the allowance');
});

test('ECO072 quick repeated misses are recorded and raise one alert an hour; normal use does not', async () => {
  const w = setup();
  for (let i = 0; i < 6; i += 1) { await w.api.institutionLookup(inst('inst-owner', 'TCHJJJJJJJJ' + 'KMNPQ'[i])).catch(() => {}); w.tick(1000); }
  const alerts = () => [...w.data.entries()].filter(([k]) => k.startsWith('lookupAlerts/'));
  assert.equal(alerts().length, 1, 'one alert, not one per miss'); assert.equal(alerts()[0][1].actor, 'inst-owner'); assert.equal(alerts()[0][1].misses, 5); assert.equal(w.warns.length, 1);
  w.tick(3700000); for (let i = 0; i < 5; i += 1) { await w.api.institutionLookup(inst('inst-owner', 'TCHJJJJJJJK' + 'KMNPQ'[i])).catch(() => {}); w.tick(1000); }
  assert.equal(alerts().length, 2, 'a new burst an hour later alerts again');
  const calm = setup(); for (let i = 0; i < 8; i += 1) { await calm.api.schoolLookup(school('own', GOOD)); calm.tick(1000); }
  assert.equal([...calm.data.keys()].some((k) => k.startsWith('lookupAlerts/')), false, 'finding real teachers is not suspicious');
  const slow = setup(); for (let i = 0; i < 6; i += 1) { await slow.api.schoolLookup(school('own', 'TCHJJJJJJJJ' + 'KMNPQ'[i])).catch(() => {}); slow.tick(11 * 60000); }
  assert.equal([...slow.data.keys()].some((k) => k.startsWith('lookupAlerts/')), false, 'misses spread over time are not a burst');
});

// ---- the preview itself, built from the real teacher profile code ----
const profile = { auid: GOOD, fullName: 'Rina Das', verificationStatus: 'verified', email: 'r@x.in', mobile: '+919830012345', address: '12 Secret Lane', dateOfBirth: '1990-05-05', emergencyContact: { name: 'Mum', mobile: '+919000000003' },
  highestQualification: 'M.Sc', subjects: ['Physics'], classes: ['Class 10'], biography: 'Hello', experienceYears: 6, earnings: 99999, salary: 50000, certificates: ['CT-AAAAAAAAAA'], location: { state: 'WB', district: 'Howrah', locality: 'Bally' }, visibility: {} };

test('ECO066 to ECO069 and ECO075 the preview shows only the minimum plus what the teacher ticked, and never private details', () => {
  const none = T.previewOf(profile); assert.deepEqual(Object.keys(none).sort(), ['auid', 'fullName', 'verificationStatus']);
  const some = T.previewOf({ ...profile, visibility: { subjects: true, biography: true, classes: false, location: true } });
  assert.deepEqual(Object.keys(some).sort(), ['auid', 'biography', 'fullName', 'location', 'subjects', 'verificationStatus']);
  const everything = T.previewOf({ ...profile, visibility: Object.fromEntries([...T.SHAREABLE, ...T.NEVER_SHARED, 'earnings', 'salary', 'certificates'].map((k) => [k, true])) });
  for (const k of ['address', 'emergencyContact', 'dateOfBirth', 'mobile', 'email', 'earnings', 'salary', 'certificates']) assert.equal(everything[k], undefined, k + ' is never in a preview');
  assert.ok(Object.keys(everything).every((k) => ['auid', 'fullName', 'verificationStatus', ...T.SHAREABLE].includes(k)), 'only approved field names can appear: ' + Object.keys(everything));
});

test('ECO064 the real profile lookup returns nothing for unknown, retired and non-teacher IDs alike', async () => {
  const data = new Map(); const mk = (p) => ({ async get() { return { exists: data.has(p), data: () => data.get(p) }; }, async set(v, o) { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, collection: () => ({ doc: () => mk('x') }) });
  const db = { doc: mk, collection: () => ({ async get() { return { docs: [] }; }, doc: () => mk('x') }) };
  const api = T.makeTeacherRegApi({ db, gate: {}, bucket: () => ({}), reserveAuid: A.reserveAuid, HttpsError, logger: {}, newEventId: () => 'A', now: () => new Date(), requireAdmin: async () => ({}) });
  data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'active', uid: 'u1' }); data.set('teacherProfiles/u1', profile);
  assert.equal((await api.lookupPreview(GOOD)).fullName, 'Rina Das');
  data.set('auidRegistry/TCHKKKKKKKK', { type: 'teacher', status: 'retired', uid: 'u1' }); assert.equal(await api.lookupPreview('TCHKKKKKKKK'), null);
  data.set('auidRegistry/COAKKKKKKKKK', { type: 'coaching', status: 'active', uid: 'u1' }); assert.equal(await api.lookupPreview('COAKKKKKKKKK'), null);
  data.set('auidRegistry/TCHMMMMMMMM', { type: 'teacher', status: 'active', uid: 'ghost' }); assert.equal(await api.lookupPreview('TCHMMMMMMMM'), null);
  assert.equal(await api.lookupPreview('TCHNNNNNNNN'), null);
});

test('ECO061 the screens, the wiring and the removal of the old open preview', () => {
  const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8'); const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
  assert.ok(src.includes('exports.institutionTeacherLookup = onCall') && src.includes('exports.schoolTeacherLookup = onCall'));
  assert.ok(!src.includes('exports.teacherPreview'), 'the open preview call is gone: only the guarded lookups remain');
  assert.ok(new RegExp(src.match(/const GATEWAY_NAME = \/(.*)\/;/)[1]).test('institutionTeacherLookup'), 'reachable through the institution gateway');
  assert.ok(!new RegExp(src.match(/const GATEWAY_NAME = \/(.*)\/;/)[1]).test('schoolTeacherLookup'), 'the school call is not reachable through the institution gateway');
  assert.ok(read('functions/gate.js').includes("'teacher-lookup'"));
  const coaching = read('public/coaching-ui.mjs'); assert.match(coaching, /Find by AZIZ ID/); assert.match(coaching, /institutionTeacherLookup/); assert.ok(!/innerHTML/.test(coaching.slice(coaching.indexOf('const findTeacher'), coaching.indexOf('const batchesFull'))));
  const card = read('public/auid-card.mjs'); assert.match(card, /schoolTeacherLookup/); assert.match(card, /school-auid-owner/);
  assert.match(read('public/institution.mjs'), /coaching-ui\.mjs\?v=tc-\d+/); assert.match(read('public/sign-in.mjs'), /auid-card\.mjs\?v=auid-1[1-9]/);
  for (const c of ['teacherLookups', 'lookupStats', 'lookupAlerts']) assert.ok(!read('firestore.rules').includes('match /' + c), c + ' has no browser rule');
  for (const name of ['by name', 'search by name']) assert.ok(!/searchByName|nameLower/.test(read('functions/teachersearch.js')), name);
});

test('Add teacher starts with the AZIZ ID and keeps the by-hand form as a fallback', () => {
  const c = readFileSync(new URL('../public/coaching-ui.mjs', import.meta.url), 'utf8');
  assert.match(c, /addById\(\); \} \}, 'Add teacher'/);
  const body = c.slice(c.indexOf('const addById'), c.indexOf('// Prepares a chosen picture'));
  assert.match(body, /findTeacher\(rec\)/); assert.match(body, /form\(null\)/); assert.match(body, /no AZIZ ID yet/);
});
