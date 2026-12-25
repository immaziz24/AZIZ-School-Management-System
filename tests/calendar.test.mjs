// AZIZ One Mark 04 Phase 13 (ECO181 to ECO195): the unified calendar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const C = require('../functions/calendar.js');
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const T0 = Date.parse('2026-12-09T05:00:00Z');
const GOOD = 'TCHABCDEFGHJ'; const OTHER = 'TCHKKKKKKKKM'; const CEN = 'ins-0123456789abcdef0123'; const CEN2 = 'ins-fedcba9876543210fedc'; const TUI = 'ins-aaaaaaaaaaaaaaaaaaaa'; const SCH = 'sch1';

function setup({ rateOk = true } = {}) {
  const data = new Map(); let t = T0; let queue = Promise.resolve();
  const snapOf = (p) => ({ exists: data.has(p), id: p.split('/').pop(), data: () => data.get(p), ref: mk(p) });
  const children = (col) => [...data.keys()].filter((k) => k.startsWith(col + '/') && !k.slice(col.length + 1).includes('/'));
  function mk(p) { return { path: p, get: async () => snapOf(p), set: async (v, o) => { data.set(p, o && o.merge ? { ...(data.get(p) || {}), ...v } : v); }, update: async (v) => { data.set(p, { ...data.get(p), ...v }); }, delete: async () => { data.delete(p); } }; }
  function query(col, filters = [], lim = 1000) { return { where: (f, op, v) => query(col, filters.concat([[f, v]]), lim), limit: (k) => query(col, filters, k), get: async () => ({ docs: children(col).filter((k) => filters.every(([f, v]) => data.get(k)[f] === v)).slice(0, lim).map((k) => snapOf(k)) }) }; }
  const db = { doc: mk, collection: (c) => query(c), runTransaction(fn) { const run = queue.then(async () => { const w = []; const tx = { get: async (r) => snapOf(r.path), set: (r, v) => { w.push(() => data.set(r.path, v)); return tx; } }; const out = await fn(tx); w.forEach((f) => f()); return out; }); queue = run.catch(() => {}); return run; } };
  // a school: Rina teaches Maths Monday 09:00-10:00 and 10:00-11:00 (one right after the other)
  data.set('schools/' + SCH, { name: 'Green Valley School' });
  data.set('schools/' + SCH + '/timetable/c1_1_1', { classId: 'c1', className: 'Class 9', day: 1, period: 1, subject: 'Maths', start: '09:00', end: '10:00', teacherUid: 'teach1' });
  data.set('schools/' + SCH + '/timetable/c1_1_2', { classId: 'c1', className: 'Class 9', day: 1, period: 2, subject: 'Maths', start: '10:00', end: '11:00', teacherUid: 'teach1' });
  data.set('schools/' + SCH + '/timetable/c2_1_1', { classId: 'c2', className: 'Class 7', day: 1, period: 1, subject: 'Science', start: '09:00', end: '10:00', teacherUid: 'someoneElse' });
  // a coaching centre: the hand-added record TC-ABC123 is linked to teach1; Monday 11:15-12:15 (a 15 minute gap after the school)
  data.set('institutions/' + CEN, { name: 'Star Coaching', type: 'coaching', status: 'active' });
  data.set('institutions/' + CEN + '/teachers/TC-ABC123', { name: 'Rina', status: 'active', auid: GOOD, linkedUid: 'teach1' });
  data.set('institutions/' + CEN + '/teachers/TC-ZZZ999', { name: 'Other', status: 'active' });
  data.set('institutions/' + CEN + '/sessions/SS-AAA111', { batchId: 'BT-AAA111', teacherId: 'TC-ABC123', weekday: 'Mon', startTime: '11:15', endTime: '12:15', subject: 'Physics', room: 'R2' });
  data.set('institutions/' + CEN + '/sessions/SS-BBB222', { batchId: 'BT-AAA111', teacherId: 'TC-ZZZ999', weekday: 'Mon', startTime: '09:00', endTime: '10:00', subject: 'Chemistry' });
  // the teacher's own tuition: batches on Tuesday and Thursday
  data.set('institutions/' + TUI, { name: 'Rina Tuition', type: 'tuition', status: 'active' });
  data.set('institutions/' + TUI + '/batches/BT-TUI111', { name: 'Evening', status: 'active', days: ['Tue', 'Thu'], startTime: '17:00', endTime: '19:00' });
  data.set('institutions/' + TUI + '/batches/BT-TUI222', { name: 'Old', status: 'closed', days: ['Wed'], startTime: '17:00', endTime: '19:00' });
  data.set('identityMemberships/teach1_' + SCH, { uid: 'teach1', scope: 'school', scopeId: SCH, type: 'school', role: 'teacher', status: 'active', active: true });
  data.set('identityMemberships/teach1_' + CEN, { uid: 'teach1', scope: 'institution', scopeId: CEN, type: 'coaching', role: 'teacher', status: 'active', active: true });
  data.set('memberships/teach1_' + TUI, { uid: 'teach1', tenantId: TUI, role: 'owner', status: 'active' }); // the old kind of record: a tuition owner
  data.set('auidRegistry/' + GOOD, { type: 'teacher', status: 'active', uid: 'teach1' }); data.set('auidRegistry/' + OTHER, { type: 'teacher', status: 'active', uid: 'teach2' });
  data.set('schools/' + SCH + '/members/own', { role: 'owner', active: true }); data.set('schools/' + SCH + '/members/tch', { role: 'teacher', active: true });
  const members = { owner1: { tenantId: CEN, role: 'owner' }, owner2: { tenantId: CEN2, role: 'owner' }, tchr: { tenantId: CEN, role: 'teacher' } };
  const requireMember = async (request, d, roles) => { const m = members[request.auth.uid]; if (!m || m.tenantId !== d.tenantId || !roles.includes(m.role)) throw new HttpsError('permission-denied', 'You do not have access to this account.'); return { tenantId: d.tenantId }; };
  const api = C.makeCalendarApi({ db, gate: { takeRate: async () => (rateOk ? { ok: true } : { ok: false, retryAfterMs: 120000 }) }, requireMember, HttpsError, logger: { warn() {} }, clock: () => t });
  return { api, data, tick: (ms) => { t += ms; } };
}
const as = (uid, d) => ({ auth: { uid, token: { email_verified: true } }, data: d || {} });
const rejects = (p, code, re) => assert.rejects(p, (e) => e.code === code && (!re || re.test(e.message)), code + ' ' + (re || ''));
const mine = (r, src) => r.events.filter((e) => e.src.startsWith(src));

test('ECO181 to ECO183 schedules come from the school timetable, the coaching timetable and tuition batches, in one shape with the time zone', async () => {
  const w = setup(); const r = await w.api.teacherCalendar(as('teach1'));
  assert.equal(r.tz, 'Asia/Kolkata'); assert.equal(r.events.length, 2 + 1 + 2, 'two lessons, one coaching class, two tuition days');
  const lesson = r.events.find((e) => e.src === 'school/sch1/c1_1_1'); assert.deepEqual([lesson.day, lesson.dayName, lesson.start, lesson.end, lesson.startMin, lesson.minutes, lesson.tz], [1, 'Mon', '09:00', '10:00', 540, 60, 'Asia/Kolkata']);
  assert.ok(!r.events.some((e) => e.src.includes('c2_1_1')), "another teacher's lesson never appears"); assert.ok(!r.events.some((e) => e.src.includes('SS-BBB222')), "another teacher's coaching class never appears");
  assert.deepEqual(r.events.filter((e) => e.kind === 'batch').map((e) => e.dayName).sort(), ['Thu', 'Tue']); assert.ok(!r.events.some((e) => e.src.includes('BT-TUI222')), 'a closed batch is not scheduled');
  assert.ok(r.events.every((e, i, a) => !i || a[i - 1].day < e.day || (a[i - 1].day === e.day && a[i - 1].startMin <= e.startMin)), 'sorted by day then start');
  assert.equal(C.event('x', 'school', 's', 'S', 'lesson', 't', 9, '09:00', '10:00'), null); assert.equal(C.event('x', 'school', 's', 'S', 'lesson', 't', 1, '25:00', '26:00'), null); assert.equal(C.event('x', 'school', 's', 'S', 'lesson', 't', 1, '10:00', '09:00'), null, 'bad records are skipped, never guessed');
  await rejects(w.api.teacherCalendar({ data: {} }), 'unauthenticated');
});

test('ECO187 and ECO188 overlaps are exact and travel buffers apply between different institutions only', () => {
  const ev = (src, scopeId, day, s, e) => C.event(src, 'institution', scopeId, scopeId, 'class', src, day, s, e);
  assert.deepEqual(C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'X', 1, '10:00', '11:00')], 30), [], 'one lesson ends exactly when the next starts: no clash, no buffer inside one place');
  const one = C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'X', 1, '09:59', '11:00')], 30); assert.equal(one.length, 1); assert.equal(one[0].type, 'overlap'); assert.equal(one[0].minutes, 1);
  assert.equal(C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'Y', 1, '10:29', '11:00')], 30)[0].type, 'travel', 'a 29 minute gap between two places is too tight for a 30 minute buffer');
  assert.deepEqual(C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'Y', 1, '10:30', '11:00')], 30), [], 'exactly the buffer is enough');
  assert.deepEqual(C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'Y', 1, '10:00', '11:00')], 0), [], 'a zero buffer allows back to back');
  assert.equal(C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'Y', 1, '09:30', '11:00')], 0)[0].type, 'overlap');
  assert.deepEqual(C.findConflicts([ev('a', 'X', 1, '09:00', '10:00'), ev('b', 'Y', 2, '09:00', '10:00')], 30), [], 'different days never clash');
  const three = C.findConflicts([ev('a', 'X', 1, '09:00', '12:00'), ev('b', 'Y', 1, '10:00', '11:00'), ev('c', 'Z', 1, '11:30', '12:30')], 30); assert.equal(three.filter((c) => c.type === 'overlap').length, 2, 'a long class overlaps both of the others'); assert.equal(three.length, 2, 'and a gap of exactly the buffer between the other two is enough');
});

test('ECO188 and ECO189 the clash and the tight change appear and disappear as schedules change, with a new version each time', async () => {
  const w = setup(); const r1 = await w.api.teacherCalendar(as('teach1'));
  assert.equal(r1.conflicts.length, 1, 'the 15 minute gap between the school and the coaching class'); assert.equal(r1.conflicts[0].type, 'travel'); assert.equal(r1.conflicts[0].gapMinutes, 15); assert.equal(r1.conflicts[0].neededMinutes, 30);
  w.data.set('institutions/' + CEN + '/sessions/SS-CCC333', { batchId: 'BT-AAA111', teacherId: 'TC-ABC123', weekday: 'Mon', startTime: '09:30', endTime: '10:30', subject: 'Maths' });
  const r2 = await w.api.teacherCalendar(as('teach1')); assert.ok(r2.conflicts.some((c) => c.type === 'overlap'), 'a new class at the same time as a lesson is reported on the next read'); assert.notEqual(r1.version, r2.version);
  w.data.delete('institutions/' + CEN + '/sessions/SS-CCC333'); w.data.delete('institutions/' + CEN + '/sessions/SS-AAA111');
  const r3 = await w.api.teacherCalendar(as('teach1')); assert.equal(r3.conflicts.length, 0, 'removing the classes clears the clashes'); assert.notEqual(r3.version, r2.version);
  await w.api.teacherCalendarSettingsSet(as('teach1', { travelBufferMinutes: 0 })); w.data.set('institutions/' + CEN + '/sessions/SS-AAA111', { batchId: 'BT-AAA111', teacherId: 'TC-ABC123', weekday: 'Mon', startTime: '11:15', endTime: '12:15', subject: 'Physics' });
  assert.equal((await w.api.teacherCalendar(as('teach1'))).conflicts.length, 0, 'the teacher sets the travel time; with 0 the same schedule has no tight change');
});

test('ECO190 to ECO192 busy and free only, nothing unless the teacher switched sharing on, and only the teacher can change it', async () => {
  const w = setup(); const view = (c) => w.api.institutionTeacherAvailability(as('owner1', { tenantId: CEN, auid: GOOD, ...c }));
  assert.deepEqual(await view(), { shared: false }, 'off by default: no schedule, no hint of one');
  await rejects(w.api.teacherCalendarSettingsSet(as('teach1', { shareAvailability: 'yes' })), 'invalid-argument'); await rejects(w.api.teacherCalendarSettingsSet(as('teach1', { travelBufferMinutes: 500 })), 'invalid-argument'); await rejects(w.api.teacherCalendarSettingsSet(as('teach1', { travelBufferMinutes: 2.5 })), 'invalid-argument'); await rejects(w.api.teacherCalendarSettingsSet(as('teach1', {})), 'invalid-argument');
  assert.equal((await w.api.teacherCalendarSettingsSet(as('teach1', { shareAvailability: true }))).shareAvailability, true);
  const r = await view(); assert.equal(r.shared, true); assert.equal(r.tz, 'Asia/Kolkata');
  const mon = r.days.find((d) => d.day === 1); assert.deepEqual(mon.busy, [{ start: '09:00', end: '11:00' }, { start: '11:15', end: '12:15' }], 'back to back lessons merge; a gap stays free');
  const text = JSON.stringify(r); for (const word of ['Maths', 'Physics', 'Class 9', 'Green Valley', 'Star Coaching', 'Rina', 'src', 'scope', 'room', 'R2', 'teach1']) assert.ok(!text.includes(word), word + ' must not appear in a busy-free view');
  assert.ok(r.days.every((d) => Object.keys(d).sort().join() === 'busy,day,dayName')); assert.equal(r.days.length, 7);
  await w.api.teacherCalendarSettingsSet(as('teach1', { shareAvailability: false })); assert.deepEqual(await view(), { shared: false }, 'switching it off takes effect at once');
  assert.deepEqual(await w.api.teacherCalendarSettingsGet(as('teach1')), { shareAvailability: false, travelBufferMinutes: 30 }); assert.equal(w.data.get('teacherCalendarSettings/teach2'), undefined, "no call writes another teacher's settings");
});

test('ECO190 to ECO195 who may look, and nobody sees another employer', async () => {
  const w = setup(); await w.api.teacherCalendarSettingsSet(as('teach1', { shareAvailability: true }));
  const inst = (uid, d) => w.api.institutionTeacherAvailability(as(uid, { tenantId: CEN, auid: GOOD, ...d })); const same = (p) => rejects(p, 'not-found', /not part of this institution/);
  await rejects(inst('tchr'), 'permission-denied'); await rejects(inst('stranger'), 'permission-denied'); await rejects(inst('owner2', { tenantId: CEN }), 'permission-denied', /access/);
  await same(inst('owner1', { auid: OTHER })); await same(inst('owner1', { auid: 'TCHJJJJJJJJK' })); await same(inst('owner1', { auid: 'nonsense' })); await same(inst('owner1', { auid: 'COAABCDEFGHJ' }));
  const wl = await w.api.institutionTeacherWorkload(as('owner1', { tenantId: CEN, auid: GOOD }));
  assert.equal(wl.totalMinutes, 60, 'the centre sees only the hour taught at the centre'); assert.equal(wl.perScope.length, 1); assert.equal(wl.perScope[0].scopeId, CEN); assert.equal(wl.perScope[0].sessions, 1); assert.equal(wl.perScope[0].byDay[0], 60);
  assert.ok(!JSON.stringify(wl).includes('Green Valley') && !JSON.stringify(wl).includes('Rina Tuition'), 'other employers do not appear, not even as a total');
  const sw = await w.api.schoolTeacherWorkload(as('own', { schoolId: SCH, auid: GOOD })); assert.equal(sw.totalMinutes, 120); assert.equal(sw.perScope[0].scopeId, SCH);
  await rejects(w.api.schoolTeacherWorkload(as('tch', { schoolId: SCH, auid: GOOD })), 'permission-denied'); await rejects(w.api.schoolTeacherAvailability(as('own', { schoolId: 'bad/id', auid: GOOD })), 'invalid-argument');
  assert.equal((await w.api.schoolTeacherAvailability(as('own', { schoolId: SCH, auid: GOOD }))).shared, true);
  const mine2 = await w.api.teacherCalendar(as('teach1')); assert.equal(mine2.workload.totalMinutes, 120 + 60 + 240, 'the teacher alone sees the total across all places'); assert.equal(mine2.workload.perScope.length, 3);
});

test('ECO194 a membership that ended, was archived or is suspended removes that schedule at once; a notice period keeps it', async () => {
  const w = setup(); const count = async () => (await w.api.teacherCalendar(as('teach1'))).events.length; assert.equal(await count(), 5);
  const mem = 'identityMemberships/teach1_' + CEN; const set = (v) => w.data.set(mem, { ...w.data.get(mem), ...v });
  set({ status: 'notice', noticeEndsMs: T0 + 5 * 86400000 }); assert.equal(await count(), 5, 'on notice the teacher still works there');
  set({ status: 'suspended' }); assert.equal(await count(), 4, 'a suspended teacher does not appear in the centre schedule'); set({ status: 'active' }); assert.equal(await count(), 5);
  set({ status: 'ended', active: false }); assert.equal(await count(), 4, 'ended: gone'); set({ status: 'archived', active: false }); assert.equal(await count(), 4);
  set({ status: 'revoked', active: false }); assert.equal(await count(), 4, 'the older name for ended behaves the same');
  w.data.set(mem, { ...w.data.get(mem), status: 'notice', noticeEndsMs: T0 + 1000, active: true }); w.tick(5000); assert.equal(await count(), 4, 'a notice past its last day counts as ended with no timer');
  await assert.rejects(w.api.institutionTeacherWorkload(as('owner1', { tenantId: CEN, auid: GOOD })), (e) => e.code === 'not-found', 'and the centre can no longer look at that teacher');
  w.data.set('identityMemberships/teach1_' + SCH, { ...w.data.get('identityMemberships/teach1_' + SCH), status: 'ended', active: false }); assert.equal(await count(), 2, 'the school lessons go too');
  w.data.set('memberships/teach1_' + TUI, { uid: 'teach1', tenantId: TUI, role: 'owner', status: 'revoked' }); assert.equal(await count(), 0, 'and the old kind of membership counts the same way');
  w.data.set('identityMemberships/teach1_' + SCH, { ...w.data.get('identityMemberships/teach1_' + SCH), status: 'active', active: true }); w.data.set('schools/' + SCH, { name: 'Green Valley School' }); assert.equal(await count(), 2, 'a returning membership brings the schedule back');
});

test('ECO188 rate limit: a flood of calendar requests is refused', async () => {
  const w = setup({ rateOk: false }); await rejects(w.api.teacherCalendar(as('teach1')), 'resource-exhausted', /Too many/); await rejects(w.api.teacherCalendarSettingsSet(as('teach1', { shareAvailability: true })), 'resource-exhausted');
  await rejects(w.api.institutionTeacherWorkload(as('owner1', { tenantId: CEN, auid: GOOD })), 'resource-exhausted');
});

test('wiring: callables, the rate bucket, no browser rule, nothing stored but the two settings', () => {
  const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'); const src = read('functions/index.js');
  for (const n of ['teacherCalendar', 'teacherCalendarSettingsGet', 'teacherCalendarSettingsSet', 'institutionTeacherAvailability', 'institutionTeacherWorkload', 'schoolTeacherAvailability', 'schoolTeacherWorkload']) assert.match(src, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.match(read('functions/gate.js'), /'teacher-calendar': \{ max: 120/); assert.ok(!read('firestore.rules').includes('teacherCalendarSettings'), 'Functions only: no browser rule');
  const cal = read('functions/calendar.js'); assert.equal((cal.match(/\btx\.(set|update|create|delete)\(|\.(create|delete)\(/g) || []).length, 1, 'the only write in the whole module is the teacher\'s settings'); assert.match(cal, /teacherCalendarSettings\//);
  const gateway = /^(tuition[A-Z]|coaching[A-Z]|institution(?!Api)[A-Z]|resolveMyInstitutions$|acceptTeacherInvite$|registerInstitution$|sendInstitutionVerification$|verifyInstitutionOtp$)/; assert.ok(gateway.test('institutionTeacherAvailability') && gateway.test('institutionTeacherWorkload'));
  assert.match(read('public/institution.mjs'), /coaching-ui\.mjs\?v=tc-\d+/); assert.match(read('public/teacher.html'), /teacher-ui\.mjs\?v=treg-5-ws/);
});
