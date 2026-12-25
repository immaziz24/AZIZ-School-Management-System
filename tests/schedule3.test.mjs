// AZIZ Academic Scheduling, Mark 03 (ATS070-ATS099): weekly timetable management, rooms and batches, calendar and planning. Phase gates from the roadmap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js'); const E3 = require('../functions/schedule-engine3.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const G = (id, name, className, size) => ({ id, name, className, subjectIds: [], size: size || 0 });
const T = [{ id: 't1', name: 'Munna Aziz', ref: 'TCHQ63' }, { id: 't2', name: 'Meera Banerjee', ref: 'TC-MB' }, { id: 't3', name: 'Rakesh Kumar', ref: 'TC-RK' }];
const SUB = [{ id: 'en', name: 'English' }, { id: 'ma', name: 'Mathematics' }, { id: 'sc', name: 'Science' }];
const groups = [G('c6', 'Class 6 A', 'Class 6', 40), G('c7', 'Class 7 A', 'Class 7', 25), G('c8', 'Class 8 A', 'Class 8', 30)];
const cfg = (x) => { const r = S.checkConfig({ ...S.DEFAULT_CONFIG('school'), blocks: [], ...(x || {}) }, new Set(['c6', 'c7', 'c8', 'b1', 'b2', 'b3'])); assert.ok(r.clean, r.error); return r.clean; };
const L = (sub, t, extra) => ({ subjectId: sub, teacherId: t, ...(extra || {}) });
const check = (config, cells, g, extra) => S.validateDraft({ config, cells, groups: g || groups, teachers: T, subjects: SUB, elig: null, work: {}, busy: {}, today: '2027-01-04', ...(extra || {}) });

test('Phase 07 gate (ATS070-ATS081): a weekly timetable with a Saturday exception, alternate weeks and an exam override; historical dates stay as they were', () => {
  const c = cfg({ workingDays: [1, 2, 3, 4, 5, 6], dayOverrides: { 6: { periodCount: 3 } }, abWeeks: { enabled: true, weekAStart: '2027-01-04' } });
  assert.match(S.checkConfig({ ...c, abWeeks: { enabled: true, weekAStart: '2027-01-05' } }, new Set()).error, /start on a Monday/);
  assert.deepEqual(S.dayKeys(c), [1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 15, 16], 'week B has its own days');
  const cells = { c6: { 1: { P1: L('en', 't1') }, 11: { P1: L('ma', 't2') }, 6: { P1: L('sc', 't3'), P2: L('en', 't1'), P3: L('ma', 't2') } } };
  assert.equal(E3.weekOf(c, '2027-01-04'), 'A'); assert.equal(E3.weekOf(c, '2027-01-11'), 'B'); assert.equal(E3.weekOf(c, '2026-12-28'), 'B', 'weeks before the start alternate too');
  const monA = E3.dayPlan({ config: c, cells, groups, date: '2027-01-04', overrides: [], holidays: [], exams: [] }); const monB = E3.dayPlan({ config: c, cells, groups, date: '2027-01-11', overrides: [], holidays: [], exams: [] });
  assert.equal(monA.groups.c6[0].subjectId, 'en'); assert.equal(monB.groups.c6[0].subjectId, 'ma', 'week B Monday uses its own lessons (ATS075)');
  const sat = E3.dayPlan({ config: c, cells, groups, date: '2027-01-09', overrides: [], holidays: [], exams: [] }); assert.equal(sat.groups.c6.length, 3, 'Saturday has its 3 periods');
  // exam override from an existing exam record, never a copy; a timetable cannot make up an exam
  const exams = [{ id: 'EX1', date: '2027-01-05', groupId: '', name: 'Unit test 1' }];
  const known = { groups: new Set(['c6', 'c7', 'c8']), exams: new Map(exams.map((e) => [e.id, e])) };
  assert.match(E3.cleanOverride({ kind: 'exam', date: '2027-01-05', examRef: 'nope' }, known).error, /existing exams/);
  assert.match(E3.cleanOverride({ kind: 'exam', date: '2027-01-06', examRef: 'EX1' }, known).error, /That exam is on 2027-01-05/);
  const ov = { ...E3.cleanOverride({ kind: 'exam', date: '2027-01-05', examRef: 'EX1', groupIds: ['c6'], from: '09:00', to: '10:00' }, known).value, id: 'o1' };
  const cellsTue = { c6: { 2: { P1: L('en', 't1'), P3: L('ma', 't2') } } };
  const tue = E3.dayPlan({ config: c, cells: cellsTue, groups, date: '2027-01-05', overrides: [ov], holidays: [], exams: [] });
  assert.equal(tue.groups.c6[0].status, 'exam'); assert.equal(tue.groups.c6[1].status, 'lesson', 'only the exam time is taken');
  const recDay = E3.dayPlan({ config: c, cells: cellsTue, groups, date: '2027-01-05', overrides: [], holidays: [], exams });
  assert.ok(recDay.groups.c6.every((x) => x.status === 'exam'), 'an exam day from the records covers that day'); assert.equal(recDay.events.filter((e) => e.kind === 'exam').length, 1, 'shown once');
  // holiday (ATS078) and a special event (ATS076): the weekly template is not touched
  const hol = E3.dayPlan({ config: c, cells, groups, date: '2027-01-04', overrides: [], holidays: [{ date: '2027-01-04', label: 'Local holiday' }], exams: [] }); assert.equal(hol.groups.c6[0].status, 'cancelled');
  assert.equal(cells.c6[1].P1.subjectId, 'en', 'template unchanged');
  // historical dates keep their version
  const vers = [{ version: 1, publishedAt: Date.parse('2026-11-01T04:00:00Z'), effectiveFrom: '', cells: { v: 1 } }, { version: 2, publishedAt: Date.parse('2027-01-04T04:00:00Z'), effectiveFrom: '2026-12-01', cells: { v: 2 } }];
  assert.equal(E3.versionFor(vers, '2026-12-15').version, 1, 'a backdated start never rewrites dates before the day it was published'); assert.equal(E3.versionFor(vers, '2027-01-04').version, 2); assert.equal(E3.versionFor(vers, '2026-10-01'), null);
  // copy a day (ATS072): locked target periods stay; copy a class (ATS073): only allowed subjects and teachers
  const cp = E3.copyDay(c, { c6: { 1: { P1: L('en', 't1'), P2: L('ma', 't2') }, 2: { P2: L('sc', 't3', { locked: true }) } } }, groups, 1, [2, 11], ['c6']);
  assert.equal(cp.cells.c6[2].P2.subjectId, 'sc', 'locked kept'); assert.equal(cp.cells.c6[11].P1.subjectId, 'en'); assert.ok(cp.skipped.some((x) => x.why === 'locked'));
  const elig = { teachers: { t1: { subjects: ['en'], levels: ['Class 6'] } }, exceptions: [] };
  const g2 = [{ ...groups[0] }, { ...groups[1], subjectIds: ['en'] }];
  const cg = E3.copyGroup(c, { c6: { 1: { P1: L('en', 't1'), P2: L('ma', 't2') } } }, g2, elig, 'c6', ['c7']);
  assert.equal(cg.cells.c7[1].P1.teacherId, '', 't1 is not set for Class 7: subject copied, teacher left empty'); assert.equal(cg.cells.c7[1].P2, undefined, 'Class 7 has no Mathematics'); assert.ok(cg.skipped.length >= 2);
});

test('Phase 08 gate (ATS082-ATS089): three coaching batches at different times; one teacher can take successive batches but not overlapping ones; rooms, labs, combined lessons', () => {
  const b = [G('b1', 'Class 10 Morning', 'Class 10', 20), G('b2', 'Class 10 Noon', 'Class 10', 20), G('b3', 'Class 10 Evening', 'Class 10', 35)];
  const c = cfg({ periodCount: 1, duration: 60, shifts: [{ id: 'm', name: 'Morning', start: '08:00', end: '09:00' }, { id: 'n', name: 'Noon', start: '09:00', end: '10:00' }, { id: 'e', name: 'Overlap', start: '09:30', end: '10:30' }], defaultShift: 'm',
    groupOverrides: { b2: { shift: 'n' }, b3: { shift: 'e' } }, rooms: [{ name: 'Room 1', capacity: 30, kind: 'room' }, { name: 'Lab', capacity: 40, kind: 'lab' }], subjectRooms: { sc: 'lab' } });
  const ok = check(c, { b1: { 1: { P1: L('ma', 't1') } }, b2: { 1: { P1: L('ma', 't1') } } }, b); assert.equal(ok.errors.length, 0, '08:00-09:00 then 09:00-10:00 is fine: ' + JSON.stringify(ok.errors));
  const bad = check(c, { b2: { 1: { P1: L('ma', 't1') } }, b3: { 1: { P1: L('ma', 't1') } } }, b); assert.ok(bad.errors.some((e) => e.type === 'teacher'), '09:00-10:00 against 09:30-10:30 is refused');
  // ATS086 capacity (warning, or refused when set), ATS087 lab
  const cap = check(c, { b3: { 1: { P1: L('ma', 't2', { room: 'Room 1' }) } } }, b); assert.ok(cap.warnings.some((w) => /35 students but Room 1 holds 30/.test(w.text)));
  assert.ok(check({ ...c, capacityHard: true }, { b3: { 1: { P1: L('ma', 't2', { room: 'Room 1' }) } } }, b).errors.some((e) => /holds 30/.test(e.text)));
  assert.ok(check(c, { b1: { 1: { P1: L('sc', 't2', { room: 'Room 1' }) } } }, b).errors.some((e) => /needs a lab/.test(e.text))); assert.equal(check(c, { b1: { 1: { P1: L('sc', 't2', { room: 'Lab' }) } } }, b).errors.length, 0);
  // ATS088 combined: two batches at the same time, one teacher, one room, counted once
  const c2 = cfg({ periodCount: 2 }); const comb = { c6: { 1: { P1: L('en', 't1', { combo: 'CX1', room: 'Hall' }) } }, c7: { 1: { P1: L('en', 't1', { combo: 'CX1', room: 'Hall' }) } } };
  const v = check(c2, comb); assert.equal(v.errors.length, 0, JSON.stringify(v.errors)); assert.equal(v.utilisation.find((u) => u.teacherId === 't1').periods, 1, 'one lesson for the teacher');
  assert.ok(check(c2, { c6: { 1: { P1: L('en', 't1') } }, c7: { 1: { P1: L('en', 't1') } } }).errors.some((e) => e.type === 'teacher'), 'without combining it is a clash');
  // ATS096 assistant: checked for clashes and counted (or not) in workload; ATS097 travel time between rooms
  const as = check(c2, { c6: { 1: { P1: L('en', 't1', { assistantId: 't2' }) } }, c7: { 1: { P1: L('ma', 't2') } } }); assert.ok(as.errors.some((e) => e.type === 'teacher' && /Meera/.test(e.text)), 'the assistant cannot be in two places');
  assert.equal(check(c2, { c6: { 1: { P1: L('en', 't1', { assistantId: 't2' }) } } }).utilisation.find((u) => u.teacherId === 't2').periods, 1);
  assert.equal(check({ ...c2, assistantCounts: false }, { c6: { 1: { P1: L('en', 't1', { assistantId: 't2' }) } } }).utilisation.find((u) => u.teacherId === 't2').periods, 0);
  const tr = check({ ...c2, travelBuffer: 10 }, { c6: { 1: { P1: L('en', 't1', { room: 'Block A' }) } }, c7: { 1: { P2: L('en', 't1', { room: 'Block B' }) } } }); assert.ok(tr.errors.some((e) => /needs 10 minutes to move from Block A to Block B/.test(e.text)));
  // ATS095 online link: https only
  assert.equal(S.cleanGroupCells({ 1: { P1: { subjectId: 'en', teacherId: 't1', mode: 'online', link: 'javascript:alert(1)' } } })[1].P1.link, undefined);
  assert.equal(S.cleanGroupCells({ 1: { P1: { subjectId: 'en', teacherId: 't1', mode: 'online', link: 'https://meet.example.com/abc' } } })[1].P1.link, 'https://meet.example.com/abc');
});

test('Phase 09 gate (ATS090-ATS099): compare two drafts, simulate a closure and a reschedule; a make-up is never counted twice; the year copy remaps by ID', () => {
  const c = cfg({ periodCount: 3 }); const cells = { c6: { 1: { P1: L('en', 't1'), P2: L('ma', 't2') }, 2: { P1: L('en', 't1') } } };
  const known = { groups: new Set(['c6', 'c7', 'c8']), exams: new Map() };
  const clo = { ...E3.cleanOverride({ kind: 'closure', date: '2027-01-04', title: 'Power cut', from: '09:30', to: '10:30', groupIds: [] }, known).value, id: 'k1' };
  const p = E3.dayPlan({ config: c, cells, groups, date: '2027-01-04', overrides: [clo], holidays: [], exams: [] });
  assert.ok(p.groups.c6.some((x) => x.status === 'cancelled' && x.reason === 'Power cut'), 'the closure flags the lessons it covers (ATS094)');
  const cut = p.groups.c6.find((x) => x.status === 'cancelled');
  const mk = E3.cleanOverride({ kind: 'makeup', date: '2027-01-04', groupId: 'c6', slotId: cut.slotId, toDate: '2027-01-05', toFrom: '13:00', toTo: '13:45' }, known).value;
  const to = E3.dayPlan({ config: c, cells, groups, date: '2027-01-05', overrides: [clo], holidays: [], exams: [] });
  const okm = E3.checkMakeup(mk, p, to, groups, () => 'Munna'); assert.ok(!okm.error, okm.error); assert.equal(okm.teacherId, cut.teacherId);
  assert.match(E3.checkMakeup({ ...mk, toFrom: '09:00', toTo: '09:30' }, p, to, groups, () => 'Munna').error, /clashes/);
  const notCut = p.groups.c6.find((x) => x.status === 'lesson'); if (notCut) assert.match(E3.checkMakeup({ ...mk, slotId: notCut.slotId }, p, to, groups, () => 'M').error, /not cancelled/);
  // progress counts the cancelled lesson once, through its make-up (ATS093, ATS098)
  const ovs = [clo, { ...mk, id: 'm1', subjectId: okm.subjectId, teacherId: okm.teacherId }];
  const plans = ['2027-01-04', '2027-01-05'].map((dt) => ({ ...E3.dayPlan({ config: c, cells, groups, date: dt, overrides: ovs, holidays: [], exams: [] }), past: true }));
  const need = { teacherId: cut.teacherId, subjectId: cut.subjectId, groupId: 'c6', perWeek: cut.subjectId === 'en' ? 2 : 1 };
  const pr = E3.demandProgress({ config: c, demand: [need], draftCells: cells, liveCells: cells, groups, plans })[0];
  assert.equal(pr.cancelled, 1); assert.equal(pr.makeup, 1); assert.equal(pr.thisWeek, need.perWeek, 'the make-up replaces the cancelled lesson, it is not extra');
  // scenarios: two drafts compared by coverage, workload and soft problems (ATS099)
  const A = check(c, cells); const B = check(c, { ...cells, c7: { 1: { P1: L('en', 't1') } } });
  const sa = E3.scenarioScore(A, A.utilisation, []); const sb = E3.scenarioScore(B, B.utilisation, []); assert.ok(sb.hard > sa.hard, 'the clash in B shows'); assert.ok(sb.filled > sa.filled);
  // year copy with ID remapping, inactive teachers dropped (ATS090)
  const map = E3.suggestMap([{ id: 'old6', name: 'Class 6 A' }, { id: 'oldX', name: 'Gone' }], groups); assert.deepEqual(map, { old6: 'c6', oldX: '' });
  const cl = E3.cloneCells({ old6: { 1: { P1: L('en', 't1'), P2: L('ma', 'tGone') } } }, map, groups, T, SUB); assert.equal(cl.cells.c6[1].P1.teacherId, 't1'); assert.equal(cl.cells.c6[1].P2.teacherId, ''); assert.ok(cl.notes.some((n) => /no longer active/.test(n)));
});

test('wiring: actions, screens, notices', () => {
  const s = rd('functions/schedule.js'); for (const a of ['copyDay', 'copyGroup', 'versionGet', 'versionToDraft', 'combine', 'overrideSave', 'overrideRemove', 'calendar', 'plan', 'progress', 'scenarioSave', 'scenarioCompare', 'scenarioUse', 'scenarioDelete', 'cloneYear']) assert.match(s, new RegExp('ACTIONS = \\{[\\s\\S]*?' + a + '[\\s\\S]*?\\}'), a);
  assert.match(s, /tx\.create\(sc\.root\.collection\('schedEvents'\)/, 'one publish event per version'); assert.match(s, /userNotices\/' \+ t\.uid/);
  assert.match(rd('functions/index.js'), /R\('calendar'\)\.where\('kind', 'in', \['exam', 'event', 'meeting'\]\)/); assert.match(rd('functions/account-security.js'), /timetableNotices/);
  const u = rd('public/schedule-ui.mjs'); for (const k of ["'Weekly view'", "'Calendar'", "'Progress'", "'Scenarios'", "'⧉ Copy this day'", "'Start a new draft from this version'", "'🖨 Print'", "'Preview (nothing saved)'", "'Plan a make-up'", "'Use A/B weeks'", "'Copy the timetable into this year…'", "'Combine'", "'Move or swap with…'"]) assert.ok(u.includes(k), k);
  assert.doesNotMatch(u, /innerHTML/); assert.doesNotMatch(u, /type: 'range'/, 'no slider (it showed as bars)');
  assert.match(rd('public/account.mjs'), /Timetable updates/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: copy with preview, a dated exam and closure (preview writes nothing), a make-up, scenarios compared, the live version unchanged until publishing, one notice per version', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const root = db.doc('institutions/ins-mark3'); for (const c of ['schedConfig', 'schedDraft', 'schedVersions', 'schedOverrides', 'schedScenarios', 'schedEvents']) { const q = await root.collection(c).get(); for (const d of q.docs) await d.ref.delete(); }
  const old = await db.collection('userNotices/u-t1/items').get(); for (const d of old.docs) await d.ref.delete();
  const T2 = [{ ...T[0], uid: 'u-t1' }, T[1], T[2]];
  const src = { year: { id: 'y', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }, groups, teachers: T2, subjects: SUB, holidays: [], busy: {}, leave: {}, exams: [{ id: 'EX1', date: '2027-01-05', groupId: 'c6', name: 'Unit test 1' }], calEvents: [], placeName: 'ABCD Coaching' };
  let now = Date.parse('2027-01-04T03:00:00Z'); let n = 0;
  const api = S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind: 'coaching', root, uid: 'o', canEdit: true }), sourceOf: async () => src, clock: () => now, newId: (p) => p + '-' + (++n) });
  const call = (action, data) => api.handle({ data: { action, ...(data || {}) } });
  let g = await call('get'); await call('configSave', { config: { ...g.config, blocks: [], periodCount: 3, duration: 45, shifts: [{ id: 'm', name: 'Main', start: '09:00', end: '12:00' }], defaultShift: 'm' }, baseRev: 0 });
  await call('draftSave', { groupId: 'c6', cells: { 1: { P1: L('en', 't1'), P2: L('ma', 't2') }, 2: { P1: L('en', 't1') } }, baseRev: 0 });
  g = await call('get'); const pv = await call('copyDay', { fromDay: 1, toDays: [3, 4], groupIds: ['c6'], preview: true }); assert.equal(pv.changes, 4); assert.equal((await call('get')).draftRev, g.draftRev, 'a preview writes nothing');
  await call('copyDay', { fromDay: 1, toDays: [3, 4], groupIds: ['c6'], draftRev: g.draftRev }); await assert.rejects(call('copyDay', { fromDay: 1, toDays: [5], draftRev: g.draftRev }), /changed by someone else/);
  g = await call('get'); const v = await call('validate'); const p1 = await call('publish', { draftRev: v.draftRev, allowUnfilled: true }); assert.equal(p1.version, 1);
  assert.equal((await db.collection('userNotices/u-t1/items').get()).size, 1, 'the teacher gets one notice');
  await assert.rejects(root.collection('schedEvents').doc('pub-v0001').create({ x: 1 }), /ALREADY_EXISTS|already exists/i, 'the publish event exists once');
  // dated changes: exam from the records, a closure with preview, a make-up
  const pe = await call('overrideSave', { override: { kind: 'closure', date: '2027-01-04', title: 'Power cut', from: '09:00', to: '09:45' }, preview: true }); assert.equal(pe.count, 1); assert.equal((await root.collection('schedOverrides').get()).size, 0, 'the simulation saves nothing');
  await call('overrideSave', { override: { kind: 'closure', date: '2027-01-04', title: 'Power cut', from: '09:00', to: '09:45' } });
  const day = await call('plan', { date: '2027-01-04' }); assert.equal(day.groups.c6[0].status, 'cancelled'); assert.equal(day.version, 1);
  assert.equal((await call('plan', { date: '2027-01-05' })).groups.c6[0].status, 'exam', 'the exam from the exam records');
  await assert.rejects(call('overrideSave', { override: { kind: 'makeup', date: '2027-01-04', groupId: 'c6', slotId: 'P2', toDate: '2027-01-06', toFrom: '13:00', toTo: '13:45' } }), /not cancelled/);
  await call('overrideSave', { override: { kind: 'makeup', date: '2027-01-04', groupId: 'c6', slotId: 'P1', toDate: '2027-01-08', toFrom: '13:00', toTo: '13:45' } });
  await assert.rejects(call('overrideSave', { override: { kind: 'makeup', date: '2027-01-04', groupId: 'c6', slotId: 'P1', toDate: '2027-01-08', toFrom: '14:00', toTo: '14:45' } }), /already has a make-up/);
  const cal = await call('calendar', { from: '2027-01-04', to: '2027-01-10' }); assert.equal(cal.days.find((x) => x.date === '2027-01-04').cancelled, 1); assert.equal(cal.days.find((x) => x.date === '2027-01-08').makeups, 1);
  // scenarios and the canonical version
  await call('scenarioSave', { name: 'Plan A' }); g = await call('get'); await call('draftSave', { groupId: 'c7', cells: { 1: { P1: L('en', 't1') } }, baseRev: g.draftRev });
  const cmp = await call('scenarioCompare', { refs: ['draft', g.scenarios[0].id] }); assert.ok(cmp.compared[0].hard > cmp.compared[1].hard, 'the draft with the clash scores worse');
  assert.equal((await call('plan', { date: '2027-01-11' })).groups.c7.length, 0, 'the published version is unchanged until the next publish');
  now = Date.parse('2027-01-11T03:00:00Z'); g = await call('get'); await call('scenarioUse', { id: g.scenarios[0].id, draftRev: g.draftRev });
  const v2 = await call('validate'); assert.equal((await call('publish', { draftRev: v2.draftRev, allowUnfilled: true })).version, 2);
  assert.equal((await call('plan', { date: '2027-01-04' })).version, 1, 'an earlier date keeps version 1'); assert.equal((await call('plan', { date: '2027-01-11' })).version, 2);
  assert.equal((await db.collection('userNotices/u-t1/items').get()).size, 2, 'one notice per version');
  const cy = await call('cloneYear', { preview: true }); assert.equal(cy.map.c6, 'c6'); assert.ok(cy.lessons >= 3);
});
