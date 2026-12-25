// AZIZ Academic Scheduling, Mark 04 (ATS100-ATS124): substitutes, teacher and family timetables, operational automation. Phase gates from the roadmap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js'); const E3 = require('../functions/schedule-engine3.js'); const E4 = require('../functions/schedule-engine4.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const G = (id, name, className) => ({ id, name, className, subjectIds: [] });
const T = [{ id: 't1', name: 'Munna Aziz', ref: 'TCHQ63', uid: 'u1', auid: 'AZ-MUNNA' }, { id: 't2', name: 'Meera Banerjee', ref: 'TC-MB', uid: 'u2' }, { id: 't3', name: 'Rakesh Kumar', ref: 'TC-RK', uid: 'u3' }];
const SUB = [{ id: 'en', name: 'English' }, { id: 'ma', name: 'Mathematics' }];
const groups = [G('c6', 'Class 6 A', 'Class 6'), G('c7', 'Class 7 A', 'Class 7')];
const cfg = (x) => S.checkConfig({ ...S.DEFAULT_CONFIG('school'), blocks: [], periodCount: 3, ...(x || {}) }, new Set(['c6', 'c7'])).clean;
const L = (s, t, x) => ({ subjectId: s, teacherId: t, ...(x || {}) });

test('Phase 10 gate (ATS100-ATS107): one-day leave, an eligible substitute, an unfillable period stays visible, then the normal timetable returns', () => {
  const c = cfg(); const cells = { c6: { 1: { P1: L('en', 't1'), P2: L('ma', 't1') } }, c7: { 1: { P1: L('ma', 't2'), P2: L('ma', 't3') } } };
  const work = { t1: { leave: [{ from: '2027-01-04', to: '2027-01-04', reason: 'approved leave' }] } }; const plan = (ovs, date) => E3.dayPlan({ config: c, cells, groups, date: date || '2027-01-04', overrides: ovs || [], holidays: [], exams: [] });
  const rows = E4.affectedByLeave({ plans: [plan(), plan([], '2027-01-11')], work, groups, teachers: T }); assert.equal(rows.length, 2, 'only the leave day'); assert.deepEqual(rows.map((r) => [r.date, r.group, r.slotId, r.teacher]), [['2027-01-04', 'Class 6 A', 'P1', 'Munna Aziz'], ['2027-01-04', 'Class 6 A', 'P2', 'Munna Aziz']]);
  // P1: t2 teaches c7 P1, t3 is free; P2: t2 free, t3 busy. Eligibility: only t3 may teach English.
  const elig = { teachers: { t2: { subjects: ['ma'] }, t3: { subjects: ['en', 'ma'] } }, exceptions: [] }; const p = plan();
  const c1 = E4.candidates({ plan: p, lesson: p.groups.c6[0], group: groups[0], teachers: T, elig, work }); assert.deepEqual(c1.ok.map((x) => x.teacherId), ['t3']); assert.ok(c1.no.find((x) => x.teacherId === 't2').why.length);
  const c2 = E4.candidates({ plan: p, lesson: p.groups.c6[1], group: groups[0], teachers: T, elig, work: { ...work, t2: { maxDaily: 1 } } }); assert.equal(c2.ok.length, 0, 't3 is busy and t2 is at the daily limit'); assert.match(c2.no.find((x) => x.teacherId === 't2').why.join(), /daily period limit/);
  const sub = { id: 's1', kind: 'sub', date: '2027-01-04', groupIds: ['c6'], slotId: 'P1', originalTeacherId: 't1', substituteId: 't3' };
  const rows2 = E4.affectedByLeave({ plans: [plan([sub])], work, groups, teachers: T }); assert.equal(rows2.find((r) => r.slotId === 'P1').coveredName, 'Rakesh Kumar'); assert.equal(rows2.find((r) => r.slotId === 'P2').coveredBy, '', 'the unfillable period stays visible');
  assert.equal(plan([sub], '2027-01-11').groups.c6[0].teacherId, 't1', 'the next week is the normal timetable again'); assert.equal(cells.c6[1].P1.teacherId, 't1', 'the template never changes');
  assert.match(E3.cleanOverride({ kind: 'sub', date: '2027-01-04' }, { groups: new Set(['c6']), exams: new Map() }).error, /Substitutes tab/);
});

test('Phase 11 gate (ATS108-ATS114): teacher, parent and student views show the approved change; no draft, no other class, no links', () => {
  const c = cfg(); const live = { c6: { 1: { P1: L('en', 't1', { mode: 'online', link: 'https://meet.example.com/x' }), P2: L('ma', 't2') } }, c7: { 1: { P1: L('ma', 't2') } } };
  const sub = { id: 's1', kind: 'sub', date: '2027-01-04', groupIds: ['c6'], slotId: 'P1', originalTeacherId: 't1', substituteId: 't3' };
  const plans = [E3.dayPlan({ config: c, cells: live, groups, date: '2027-01-04', overrides: [sub], holidays: [], exams: [] })];
  const me = E4.projectTeacher({ config: c, cells: live, groups, subjects: SUB, plans, teacherId: 't1' }); assert.equal(me.week.length, 1); assert.equal(me.week[0].link, 'https://meet.example.com/x', 'their own link');
  assert.equal(me.days[0].lessons[0].status, 'covered'); const cover = E4.projectTeacher({ config: c, cells: live, groups, subjects: SUB, plans, teacherId: 't3' }); assert.equal(cover.days[0].lessons[0].covering, true); assert.equal(cover.week.length, 0);
  const fam = E4.projectGroup({ config: c, cells: live, groups, subjects: SUB, teachers: T, plans, groupId: 'c6' }); const txt = JSON.stringify(fam);
  assert.ok(!/meet\.example|t1|t3|u1|c7/.test(txt.replace(/"teacher":"[^"]*"/g, '')), 'no link, no ids, no other class'); assert.equal(fam.days[0].lessons[0].teacher, 'Rakesh Kumar'); assert.equal(fam.days[0].lessons[0].substitute, true);
  assert.deepEqual([...E4.changedTeachers(live, { ...live, c7: { 1: { P1: L('ma', 't3') } } })].sort(), ['t2', 't3'], 'only teachers whose periods changed are told');
});

test('Phase 12 gate (ATS115-ATS124): import with duplicate and invalid rows, a bulk update, acknowledgement and a scheduled publication without duplicate notices', () => {
  const c = cfg(); const rows = E4.parseCsv('class,day,period,subject,teacher ID,room\nClass 6 A,Monday,1,English,TCHQ63,"Room 1"\nClass 6 A,Mon,1,Mathematics,TC-MB,\nClass 9 Z,Monday,1,English,TCHQ63,\nClass 6 A,Funday,2,English,,\nClass 6 A,Tuesday,9,English,,\nClass 7 A,Tuesday,2,Physics,,\nClass 7 A,Tuesday,2,English,Munna Aziz,\nClass 7 A,Wednesday,3,maths,AZ-MUNNA,');
  const sub2 = [...SUB, { id: 'mt', name: 'maths' }]; const r = E4.importRows({ rows, config: c, groups, teachers: T, subjects: sub2 });
  assert.equal(r.ok, 2); assert.equal(r.cells.c6[1].P1.room, 'Room 1'); assert.equal(r.cells.c7[3].P3.teacherId, 't1', 'found by AZIZ ID');
  const why = r.rejected.map((x) => x.why).join(' | '); for (const w of [/already in row 2/, /unknown class/, /not a working day/, /does not exist/, /unknown subject "Physics"/, /names are not used/]) assert.match(why, w);
  const b = E4.bulkApply({ cells: { c6: { 1: { P1: L('en', 't1'), P2: L('ma', 't1', { locked: true }) } }, c7: { 1: { P1: L('en', 't1') } } }, config: c, groups, scope: { groupIds: ['c6'] }, set: null, swap: { from: 't1', to: 't2' } });
  assert.equal(b.changes.length, 1); assert.equal(b.skipped.length, 1); assert.equal(b.cells.c7[1].P1.teacherId, 't1', 'outside the scope');
  const s = rd('functions/schedule.js'); assert.match(s, /if \(\(cur\.lines \|\| \[\]\)\.includes\(line\)\) return;/, 'the same line is never sent twice'); assert.match(s, /ackAt: 0, log: log\.path/, 'a new line asks for a new acknowledgement');
  assert.match(s, /if \(q2\.data\(\)\.status !== 'queued'\) return 0;/, 'a queued publication activates once'); assert.match(s, /Reference ' \+ corr/);
});

test('wiring: actions, endpoints, screens', () => {
  const s = rd('functions/schedule.js'); for (const a of ['absences', 'subCandidates', 'subAssign', 'requests', 'requestDecide', 'importCsv', 'bulk', 'queuePublish', 'queueCancel', 'acks', 'mine', 'myRequest']) assert.match(s, new RegExp('ACTIONS = \\{[\\s\\S]*?' + a + '[\\s\\S]*?\\}'), a);
  assert.match(s, /sc\.viewOnly && !VIEW_ACTIONS\.has\(d\.action\)/);
  const i = rd('functions/index.js'); for (const k of ['exports.schoolScheduleView', 'exports.coachingMySchedule', 'exports.scheduleDaily']) assert.ok(i.includes(k), k); assert.match(i, /collection\('schedQueueIndex'\)\.where\('status', '==', 'queued'\)/);
  assert.match(rd('functions/account-security.js'), /noticeAck/); assert.match(rd('public/account.mjs'), /I have seen this/);
  const u = rd('public/schedule-ui.mjs'); for (const k of ["'Substitutes'", "'Import & bulk'", "'Find a substitute'", "'Publish later…'", "'Check the file'", "'Send request'", 'export function mountMyTimetable']) assert.ok(u.includes(k), k);
  assert.match(rd('public/sign-in.mjs'), /schoolScheduleView/); assert.match(rd('public/institution.mjs'), /coachingMySchedule/); assert.doesNotMatch(u, /innerHTML/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: cover a leave day, a teacher request approved, views limited to the person, a scheduled publication checked again, a digest per day, error references', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }
  const root = db.doc('institutions/ins-mark4'); for (const c of ['schedConfig', 'schedDraft', 'schedVersions', 'schedOverrides', 'schedEvents', 'schedRequests', 'schedQueue', 'schedNoticeLog', 'schedErrors', 'schedWorkload']) { const q = await root.collection(c).get(); for (const d of q.docs) await d.ref.delete(); }
  for (const u of ['u1', 'u2', 'u3', 'owner']) { const q = await db.collection('userNotices/' + u + '/items').get(); for (const d of q.docs) await d.ref.delete(); }
  const src = { year: { id: 'y', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }, groups, teachers: T, subjects: SUB, holidays: [], busy: {}, leave: { t1: [{ from: '2027-01-05', to: '2027-01-05', reason: 'approved leave' }] }, exams: [], calEvents: [], placeName: 'ABCD', ownerUids: ['owner'] };
  let now = Date.parse('2027-01-04T03:00:00Z'); let n = 0; const mk = (scope) => S.makeScheduleApi({ db, HttpsError, scopeOf: async () => scope, sourceOf: async () => src, clock: () => now, newId: (p) => p + '-' + (++n) });
  const own = mk({ kind: 'coaching', root, uid: 'owner', canEdit: true }); const call = (a, d) => own.handle({ data: { action: a, ...(d || {}) } });
  const asT = (tid, uid) => mk({ kind: 'coaching', root, uid, canEdit: false, viewOnly: true, teacherId: tid }); const tcall = (tid, uid, a, d) => asT(tid, uid).handle({ data: { action: a, ...(d || {}) } });
  let g = await call('get'); await call('configSave', { config: { ...g.config, blocks: [], periodCount: 3, duration: 45, shifts: [{ id: 'm', name: 'Main', start: '09:00', end: '12:00' }], defaultShift: 'm' }, baseRev: 0 });
  await call('draftSave', { groupId: 'c6', cells: { 2: { P1: L('en', 't1') }, 1: { P1: L('en', 't1') } }, baseRev: 0 }); g = await call('get'); await call('draftSave', { groupId: 'c7', cells: { 2: { P1: L('ma', 't2') } }, baseRev: g.draftRev });
  let v = await call('validate'); await call('publish', { draftRev: v.draftRev, allowUnfilled: true });
  assert.equal((await db.collection('userNotices/u1/items').get()).size, 1, 'first version: each teacher told once');
  // ATS100-ATS106
  const ab = await call('absences', { days: 7 }); assert.equal(ab.rows.length, 1); assert.equal(ab.rows[0].date, '2027-01-05'); assert.equal(ab.rows[0].candidates, 1, 't3 is free; t2 teaches c7 then');
  await assert.rejects(call('subAssign', { date: '2027-01-05', groupId: 'c6', slotId: 'P1', substituteId: 't2' }), /cannot cover it: busy at that time/);
  await call('subAssign', { date: '2027-01-05', groupId: 'c6', slotId: 'P1', substituteId: 't3' }); await assert.rejects(call('subAssign', { date: '2027-01-05', groupId: 'c6', slotId: 'P1', substituteId: 't3' }), /already has a substitute/);
  const n3 = (await db.collection('userNotices/u3/items').get()).docs.map((d) => d.data()); assert.ok(n3.some((x) => x.date === '2027-01-05' && x.lines.some((l) => /covered by Rakesh/.test(l))), 'the substitute is told');
  assert.equal((await call('plan', { date: '2027-01-12' })).groups.c6[0].teacherId, 't1', 'the cover ends by itself');
  // views (ATS112): own lessons only; a viewer cannot open the planner or the draft
  const mineT3 = await tcall('t3', 'u3', 'mine', { days: 7 }); assert.equal(mineT3.week.length, 0); assert.ok(mineT3.days.find((x) => x.date === '2027-01-05').lessons[0].covering);
  await assert.rejects(tcall('t3', 'u3', 'get'), /only see your own timetable/);
  g = await call('get'); await call('draftSave', { groupId: 'c7', cells: { 2: { P1: L('ma', 't2'), P2: L('en', 't3') } }, baseRev: g.draftRev });
  assert.equal((await tcall('t3', 'u3', 'mine')).week.length, 0, 'the draft never shows');
  // ATS118, ATS119: request and approval
  await assert.rejects(tcall('t2', 'u2', 'myRequest', { type: 'cancel', date: '2027-01-05', groupId: 'c6', slotId: 'P1', reason: 'not mine' }), /own lessons/);
  const rq = await tcall('t2', 'u2', 'myRequest', { type: 'reschedule', date: '2027-01-05', groupId: 'c7', slotId: 'P1', reason: 'Training day', toDate: '2027-01-06', toFrom: '13:00', toTo: '13:45' });
  assert.ok((await db.collection('userNotices/owner/items').get()).docs.some((d) => d.data().lines.some((l) => /asks to move/.test(l))), 'the owner is told');
  await call('requestDecide', { id: rq.id, approve: true }); const p5 = await call('plan', { date: '2027-01-05' }); assert.equal(p5.groups.c7[0].status, 'cancelled'); assert.equal((await call('plan', { date: '2027-01-06' })).groups.c7.find((x) => x.status === 'makeup').start, '13:00');
  await assert.rejects(call('requestDecide', { id: rq.id, approve: true }), /already answered/);
  // ATS115: acknowledgement; ATS123: one notice per day
  const u2 = (await db.collection('userNotices/u2/items').get()).docs; const day5 = u2.find((d) => d.data().date === '2027-01-05'); assert.ok(day5.data().lines.length >= 2, 'changes on one day are combined'); assert.equal(day5.data().ackAt, 0);
  // ATS120, ATS121
  const dr = await call('importCsv', { text: 'class,day,period,subject,teacher ID\nClass 7 A,Wednesday,1,English,TC-RK\nClass 7 A,Wednesday,1,English,TC-RK\nNope,Monday,1,English,', dryRun: true }); assert.equal(dr.ok, 1); assert.equal(dr.rejectedCount, 2);
  g = await call('get'); await call('importCsv', { text: 'class,day,period,subject,teacher ID\nClass 7 A,Wednesday,1,English,TC-RK', dryRun: false, draftRev: g.draftRev });
  const bp = await call('bulk', { scope: { groupIds: ['c7'] }, swap: { from: 't3', to: 't1' }, preview: true }); assert.equal(bp.changes, 2); assert.equal((await call('get')).draft.c7[3].P1.teacherId, 't3', 'preview writes nothing');
  // ATS122: scheduled publication, checked again on the day, notices only for changed teachers, never twice
  g = await call('get'); v = await call('validate'); await assert.rejects(call('queuePublish', { effectiveFrom: '2027-01-04', draftRev: v.draftRev }), /after today/);
  const q = await call('queuePublish', { effectiveFrom: '2027-01-11', draftRev: v.draftRev }); assert.equal(q.queued, true);
  assert.equal((await own.activateDue({ kind: 'coaching', root, uid: 'system', canEdit: true })).done.length, 0, 'not due yet');
  now = Date.parse('2027-01-11T01:00:00Z'); const before1 = (await db.collection('userNotices/u1/items').get()).size;
  const act = await own.activateDue({ kind: 'coaching', root, uid: 'system', canEdit: true }); assert.equal(act.done[0].version, 2); assert.equal((await own.activateDue({ kind: 'coaching', root, uid: 'system', canEdit: true })).done.length, 0, 'once');
  assert.equal((await db.collection('userNotices/u1/items').get()).size, before1, 'teacher 1 has no changed periods, so no notice');
  assert.ok((await db.collection('userNotices/u3/items').get()).docs.some((d) => d.data().date === '2027-01-11'));
  assert.equal((await call('plan', { date: '2027-01-12' })).version, 2); assert.equal((await call('plan', { date: '2027-01-05' })).version, 1);
  // ATS124: a refused action carries a reference, and it is recorded without the data sent
  const err = await call('subAssign', { date: 'bad' }).catch((e) => e); assert.match(err.message, /Reference [0-9A-F]{8}/); const ref = err.message.match(/Reference ([0-9A-F]{8})/)[1];
  const rec = (await root.collection('schedErrors').doc(ref).get()).data(); assert.equal(rec.action, 'subAssign'); assert.equal(rec.date, undefined);
  const a = await call('acks'); assert.ok(a.items.length > 0); assert.equal(a.queue[0].status, 'activated');
});
