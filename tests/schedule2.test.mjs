// AZIZ Academic Scheduling, Mark 02 (ATS033-ATS069): smart teacher-first assignment, teacher workload and availability, conflict checks. Phase gates from the roadmap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js'); const E = require('../functions/schedule-engine2.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const G = (id, name, className) => ({ id, name, className, subjectIds: [] });
const T = [{ id: 't1', name: 'Munna Aziz', ref: 'TCHQ63' }, { id: 't2', name: 'Meera Banerjee', ref: 'TC-MB' }, { id: 't3', name: 'Rakesh Kumar', ref: 'TC-RK' }];
const SUB = [{ id: 'en', name: 'English' }, { id: 'ma', name: 'Mathematics' }];
const cfg = (x) => S.checkConfig({ ...S.DEFAULT_CONFIG('school'), blocks: [], ...(x || {}) }, new Set(['c6', 'c7', 'c8'])).clean;
const groups = [G('c6', 'Class 6 A', 'Class 6'), G('c7', 'Class 7 A', 'Class 7'), G('c8', 'Class 8 A', 'Class 8')];
const put = (cells, p) => { cells[p.groupId] = cells[p.groupId] || {}; cells[p.groupId][p.day] = cells[p.groupId][p.day] || {}; cells[p.groupId][p.day][p.slotId] = { subjectId: p.subjectId, teacherId: p.teacherId }; return cells; };

test('Phase 04 gate (ATS033-ATS047): feasible suggestions across several classes; an over-constrained request reports what is missing and why, never a fake timetable', () => {
  const c = cfg(); const demand = [{ id: 'a', teacherId: 't1', subjectId: 'en', groupId: 'c6', perWeek: 5, priority: 2 }, { id: 'b', teacherId: 't1', subjectId: 'en', groupId: 'c7', perWeek: 5, priority: 1 }, { id: 'c', teacherId: 't2', subjectId: 'ma', groupId: 'c6', perWeek: 6, priority: 1 }];
  const r = E.generate({ config: c, cells: {}, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, demand });
  assert.equal(r.placed, 16); assert.equal(r.unmet.length, 0); assert.equal(r.algorithm, 'greedy-v1');
  const cells = r.proposals.reduce(put, {}); assert.equal(S.validateDraft({ config: c, cells, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, today: '2026-12-25' }).errors.length, 0, 'what it suggests passes every check');
  assert.equal(new Set(r.proposals.filter((p) => p.groupId === 'c6' && p.subjectId === 'en').map((p) => p.day)).size, 5, 'a subject is spread over the week (ATS041)');
  assert.deepEqual(E.generate({ config: c, cells: {}, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, demand }).proposals, r.proposals, 'deterministic: same input, same result');
  // over-constrained: only 3 periods a week allowed
  const o = E.generate({ config: c, cells: {}, groups, teachers: T, subjects: SUB, elig: null, work: { t1: { maxWeekly: 3 } }, busy: {}, demand: [demand[0]] });
  assert.equal(o.placed, 3); assert.equal(o.unmet[0].missing, 2); assert.match(o.unmet[0].text, /2 of 5 periods could not be placed/); assert.ok(o.unmet[0].reasons['weekly period limit'] > 0, 'the reason is given (ATS043)');
  assert.ok(o.unmet[0].alternatives.length > 0, 'other free eligible teachers are offered (ATS044)');
  // filled and locked periods are never moved; already placed lessons count towards the demand (ATS037, ATS042)
  const pinned = { c6: { 1: { P1: { subjectId: 'ma', teacherId: 't3', locked: true } }, 2: { P1: { subjectId: 'en', teacherId: 't1' } } } };
  const p = E.generate({ config: c, cells: pinned, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, demand: [demand[0]] });
  assert.equal(p.placed, 4, 'one of the five is already in the draft'); assert.ok(!p.proposals.some((x) => x.groupId === 'c6' && ((x.day === 1 && x.slotId === 'P1') || (x.day === 2 && x.slotId === 'P1'))));
  // not eligible: nothing placed, the reason says so; scope limits a regeneration to one teacher (ATS047)
  const ne = E.generate({ config: c, cells: {}, groups, teachers: T, subjects: SUB, elig: { teachers: { t1: { subjects: ['ma'] } }, exceptions: [] }, work: {}, busy: {}, demand: [demand[0]] });
  assert.equal(ne.placed, 0); assert.match(ne.unmet[0].text, /Not set to teach this subject/);
  assert.equal(E.generate({ config: c, cells: {}, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, demand, scope: { teacherIds: ['t2'] } }).placed, 6);
  // demand rows are checked
  const known = { t: new Set(['t1']), s: new Set(['en']), g: new Set(['c6']) };
  assert.match(E.cleanDemand([{ teacherId: 't1', subjectId: 'en', groupId: 'zz', perWeek: 2 }], known).error, /teacher, a subject and a class/); assert.match(E.cleanDemand([{ teacherId: 't1', subjectId: 'en', groupId: 'c6', perWeek: 99 }], known).error, /1 to 40/);
});

test('Phase 05 gate (ATS048-ATS059): a part-time teacher, mixed period lengths and approved leave; workload counts real minutes, not period names', () => {
  const c = cfg({ durations: [60, 30, 45, 45, 45, 45] }); const w = E.cleanWorkload({ maxDaily: 2, maxDailyMin: 90, maxConsecutive: 2, minGap: 10, workDays: [1, 3, 5], windows: [{ start: '09:00', end: '11:00' }], preferred: [{ day: 1, start: '09:00', end: '10:00' }], duties: [{ day: 3, start: '09:00', end: '10:00', label: 'Staff meeting' }], leave: [{ from: '2026-12-28', to: '2026-12-29', reason: 'Family' }], partTime: true });
  assert.ok(w.clean, w.error); assert.match(E.cleanWorkload({ maxDaily: 99 }).error, /daily periods/); assert.match(E.cleanWorkload({ windows: [{ start: '10:00', end: '09:00' }] }).error, /after its start/);
  const rec = w.clean; assert.equal(E.availability(rec, 2, 540, 600), 'does not work on this day'); assert.equal(E.availability(rec, 1, 720, 765), 'is not available at this time'); assert.match(E.availability(rec, 3, 540, 600), /Staff meeting/); assert.equal(E.availability(rec, 1, 540, 600), '');
  // P1 is 60 minutes and P2 30: minutes come from the real lengths
  const cells = { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' }, P2: { subjectId: 'en', teacherId: 't1' } } } };
  const v = S.validateDraft({ config: c, cells, groups, teachers: T, subjects: SUB, elig: null, work: { t1: rec }, busy: {}, today: '2026-12-25' });
  const u = v.utilisation.find((x) => x.teacherId === 't1'); assert.equal(u.periods, 2); assert.equal(u.minutes, 90, '60 + 30 minutes');
  assert.equal(v.errors.length, 0, JSON.stringify(v.errors)); assert.ok(v.warnings.some((x) => x.type === 'leave' && /2026-12-28/.test(x.text)), 'approved leave on a lesson day asks for cover');
  // over the daily minutes, outside the window, a duty clash
  const more = { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' }, P2: { subjectId: 'en', teacherId: 't1' }, P3: { subjectId: 'en', teacherId: 't1' } } } };
  const v2 = S.validateDraft({ config: c, cells: more, groups, teachers: T, subjects: SUB, elig: null, work: { t1: rec }, busy: {}, today: '2026-12-25' });
  assert.ok(v2.errors.some((e) => e.type === 'workload' && /3 periods on Monday; the limit is 2/.test(e.text))); assert.ok(v2.errors.some((e) => e.type === 'workload' && /minutes on Monday/.test(e.text))); assert.ok(v2.errors.some((e) => e.type === 'workload' && /in a row/.test(e.text)));
  const duty = S.validateDraft({ config: c, cells: { c6: { 3: { P1: { subjectId: 'en', teacherId: 't1' } } } }, groups, teachers: T, subjects: SUB, elig: null, work: { t1: rec }, busy: {}, today: '2026-12-25' });
  assert.ok(duty.errors.some((e) => e.type === 'availability' && /Staff meeting/.test(e.text)));
  // minimum time between classes in different groups
  const gap = S.validateDraft({ config: cfg(), cells: { c6: { 1: { P1: { subjectId: 'en', teacherId: 't2' } } }, c7: { 1: { P2: { subjectId: 'en', teacherId: 't2' } } } }, groups, teachers: T, subjects: SUB, elig: null, work: { t2: { minGap: 10 } }, busy: {}, today: '2026-12-25' });
  assert.ok(gap.errors.some((e) => /needs 10 minutes between classes/.test(e.text)));
  // an unset limit is shown as no limit, not 0 %
  assert.equal(v.utilisation.find((x) => x.teacherId === 't2').percent, null);
});

test('Phase 06 gate (ATS060-ATS069): 09:00-09:45 against 09:15-10:00 is refused, adjacent is fine; rooms, busy elsewhere, removed periods; concurrent publishing is safe', () => {
  const base = cfg(); const c2 = S.checkConfig({ ...base, groupOverrides: { c7: { start: '09:15' } } }, new Set(['c6', 'c7', 'c8'])).clean;
  const two = { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } }, c7: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } } };
  assert.ok(S.validateDraft({ config: c2, cells: two, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, today: '2026-12-25' }).errors.some((e) => e.type === 'teacher'));
  const c3 = S.checkConfig({ ...base, groupOverrides: { c7: { start: '09:45' } } }, new Set(['c6', 'c7', 'c8'])).clean;
  assert.equal(S.validateDraft({ config: c3, cells: two, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, today: '2026-12-25' }).errors.length, 0, 'adjacent is valid');
  // room double booking (ATS062)
  const room = { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1', room: 'Lab 1' } } }, c7: { 1: { P1: { subjectId: 'ma', teacherId: 't2', room: 'lab 1' } } } };
  assert.ok(S.validateDraft({ config: base, cells: room, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, today: '2026-12-25' }).errors.some((e) => e.type === 'room'));
  assert.deepEqual(S.cleanGroupCells({ 1: { P1: { subjectId: 'en', teacherId: 't1', room: '  Room 12  ' } } }), { 1: { P1: { subjectId: 'en', teacherId: 't1', locked: false, room: 'Room 12' } } });
  // busy at another place: times only (ATS067)
  const b = S.validateDraft({ config: base, cells: { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } } }, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: { t1: [{ day: 1, start: '09:30', end: '10:30' }] }, today: '2026-12-25' });
  const e = b.errors.find((x) => x.type === 'elsewhere'); assert.ok(e); assert.match(e.text, /another school or centre at 09:00 on Monday/); assert.doesNotMatch(e.text, /Class|English/, 'no details of the other place');
  // a period removed from the setup is flagged (ATS063)
  assert.ok(S.validateDraft({ config: cfg({ periodCount: 4 }), cells: { c6: { 1: { P6: { subjectId: 'en', teacherId: 't1' } } } }, groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, today: '2026-12-25' }).warnings.some((x) => x.type === 'gone'));
});

test('wiring: actions, busy-time consent, screens', () => {
  const s = rd('functions/schedule.js'); for (const a of ['workloadSave', 'demandSave', 'generate', 'apply']) assert.match(s, new RegExp('ACTIONS = \\{[^}]*' + a));
  assert.match(s, /The draft changed after these suggestions were made/); assert.match(s, /only problems these suggestions would add/);
  const i = rd('functions/index.js'); assert.match(i, /prof\.data\(\)\.shareBusyFree !== true\) return out;/, 'busy time only with the teacher\'s yes'); assert.match(i, /R\('leaveRequests'\)\.where\('status', '==', 'approved'\)/);
  assert.match(rd('functions/account-security.js'), /busyShare/); assert.match(rd('public/account.mjs'), /action: 'busyShare'/);
  const u = rd('public/schedule-ui.mjs'); for (const k of ["'Smart assign'", "'Conflicts'", "'Workload'", "'Apply chosen to the draft'", "'Suggest for every teacher'", "'＋ Add approved leave'", "'Room (optional)'"]) assert.ok(u.includes(k), k);
  assert.doesNotMatch(u, /innerHTML/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: workload and weekly needs saved, suggestions generated and applied to the same draft, a stale apply refused, concurrent publishes get separate versions', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const root = db.doc('institutions/ins-mark2'); for (const c of ['schedConfig', 'schedDraft', 'schedWorkload', 'schedDemand', 'schedVersions']) { const q = await root.collection(c).get(); for (const d of q.docs) await d.ref.delete(); }
  const src = { year: null, groups, teachers: T, subjects: SUB, holidays: [], busy: {}, leave: { t2: [{ from: '2027-01-04', to: '2027-01-04', reason: 'approved leave' }] } };
  const api = S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind: 'coaching', root, uid: 'o', canEdit: true }), sourceOf: async () => src, clock: () => Date.parse('2026-12-31T06:00:00Z') });
  const call = (action, data) => api.handle({ data: { action, ...(data || {}) } });
  let g = await call('get'); await call('configSave', { config: { ...g.config, blocks: [], periodCount: 6, duration: 45, shifts: [{ id: 'm', name: 'Main', start: '09:00', end: '15:00' }] }, baseRev: 0 });
  await assert.rejects(call('workloadSave', { teacherId: 't1', values: { maxDaily: 99 } }), /daily periods/);
  const w = await call('workloadSave', { teacherId: 't1', values: { maxDaily: 2, workDays: [1, 2, 3, 4, 5] } }); assert.equal(w.saved, true);
  await call('demandSave', { teacherId: 't1', items: [{ teacherId: 't1', subjectId: 'en', groupId: 'c6', perWeek: 4, priority: 2 }], baseRev: 0 });
  await assert.rejects(call('demandSave', { teacherId: 't1', items: [], baseRev: 0 }), /changed the weekly needs/);
  g = await call('get'); assert.equal(g.demand.length, 1); assert.equal(g.workload.t1.maxDaily, 2); assert.equal(g.workload.t2.leave[0].fromRecords, true, 'approved leave from the leave records joins in');
  const r = await call('generate', { teacherIds: ['t1'] }); assert.equal(r.placed, 4); assert.equal((await root.collection('schedDraft').doc('main').get()).exists, false, 'generating writes nothing');
  const a = await call('apply', { items: r.proposals, draftRev: r.draftRev }); assert.equal(a.applied, 4);
  await assert.rejects(call('apply', { items: r.proposals, draftRev: r.draftRev }), /changed after these suggestions/);
  const v = await call('validate'); assert.equal(v.errors.length, 0); assert.equal(v.utilisation.find((x) => x.teacherId === 't1').periods, 4);
  const [p1, p2] = await Promise.all([call('publish', { draftRev: v.draftRev, allowUnfilled: true }), call('publish', { draftRev: v.draftRev, allowUnfilled: true })]);
  assert.deepEqual([p1.version, p2.version].sort(), [1, 2], 'two publishes at once get versions 1 and 2, never the same number');
});
