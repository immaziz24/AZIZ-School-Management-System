// AZIZ Academic Scheduling, Mark 01 (ATS001-ATS032): period setup, class-first assignment, subject eligibility. Phase gates from the roadmap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const G = (id, name, className, extra) => ({ id, name, className, subjectIds: [], ...(extra || {}) });
const T = [{ id: 't1', name: 'Munna Aziz', ref: 'TCHQ63' }, { id: 't2', name: 'Munna Aziz', ref: 'TC-4D55' }, { id: 't3', name: 'Meera Banerjee', ref: 'TC-MB' }];
const SUB = [{ id: 'en', name: 'English' }, { id: 'ma', name: 'Mathematics' }, { id: 'sc', name: 'Science' }];

test('Phase 01 gate (ATS001-ATS012): six-period school and four-period coaching templates, KG1 with 3, breaks, custom lengths, day override, effective date', () => {
  const school = S.checkConfig(S.DEFAULT_CONFIG('school'), new Set(['kg1', 'c6'])); assert.ok(school.clean, school.error);
  assert.equal(school.clean.periodCount, 6); assert.equal(S.checkConfig(S.DEFAULT_CONFIG('coaching'), new Set(['b1'])).clean.periodCount, 4);
  const cfg = S.checkConfig({ ...school.clean, groupOverrides: { kg1: { periodCount: 3 } }, durations: [40, null, null, null, null, 30], dayOverrides: { 6: { periodCount: 4, start: '08:00' } }, effectiveFrom: '2027-01-05' }, new Set(['kg1', 'c6']));
  assert.ok(cfg.clean, cfg.error); const c = cfg.clean;
  assert.equal(S.buildSlots(c, 'kg1', 1).slots.filter((s) => s.kind === 'period').length, 3, 'KG1 has its own 3 periods');
  const mon = S.buildSlots(c, 'c6', 1); assert.equal(mon.slots.filter((s) => s.kind === 'period').length, 6, 'everyone else keeps 6');
  assert.equal(mon.slots.find((s) => s.slotId === 'P1').minutes, 40); assert.equal(mon.slots.find((s) => s.slotId === 'P6').minutes, 30, 'unequal period lengths');
  assert.equal(mon.teachingMinutes, 40 + 45 * 4 + 30, 'breaks and assembly are not teaching time');
  assert.ok(mon.slots.some((s) => s.kind === 'assembly') && mon.slots.some((s) => s.kind === 'break'));
  const sat = S.buildSlots(c, 'c6', 6); assert.equal(sat.slots.filter((s) => s.kind === 'period').length, 4); assert.equal(sat.slots[0].start, '08:00', 'short Saturday with its own start');
  assert.equal(c.effectiveFrom, '2027-01-05');
  // the end must stay inside the shift; no working day is refused; out-of-range values are refused
  assert.match(S.checkConfig({ ...c, periodCount: 12, duration: 60 }, new Set(['c6'])).error, /after the Main shift ends/);
  assert.match(S.checkConfig({ ...c, workingDays: [] }).error, /working day/);
  assert.match(S.checkConfig({ ...c, duration: 5 }).error, /10 to 180/);
  // three coaching shifts for one class: each batch starts in its own shift
  const co = S.checkConfig({ ...S.DEFAULT_CONFIG('coaching'), periodCount: 2, duration: 60, groupOverrides: { m: { shift: 'morning' }, a: { shift: 'afternoon' }, e: { shift: 'evening' } } }, new Set(['m', 'a', 'e'])).clean;
  assert.deepEqual(['m', 'a', 'e'].map((g) => S.buildSlots(co, g, 1).slots[0].start), ['07:00', '15:00', '18:00']);
});

test('Phase 02 gate (ATS013-ATS024): Munna Aziz in P1, P3, P5 of Class 6 is allowed (135 minutes); a real-time overlap is refused even with different period numbers; adjacent is fine', () => {
  const c = S.checkConfig({ ...S.DEFAULT_CONFIG('school'), blocks: [] }, new Set(['c6', 'c7'])).clean;
  const groups = [G('c6', 'Class 6 A', 'Class 6'), G('c7', 'Class 7 A', 'Class 7')];
  let v = S.validateDraft({ config: c, cells: { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' }, P3: { subjectId: 'sc', teacherId: 't1' }, P5: { subjectId: 'en', teacherId: 't1' } } } }, groups, teachers: T, subjects: SUB, elig: null });
  assert.equal(v.errors.length, 0, JSON.stringify(v.errors)); const mins = S.buildSlots(c, 'c6', 1).slots.filter((s) => ['P1', 'P3', 'P5'].includes(s.slotId)).reduce((a, s) => a + s.minutes, 0); assert.equal(mins, 135);
  // Class 7 starts 15 minutes later: its P1 (09:15-10:00) overlaps Class 6 P1 (09:00-09:45) for the same teacher
  const c2 = S.checkConfig({ ...c, groupOverrides: { c7: { start: '09:15' } } }, new Set(['c6', 'c7'])).clean;
  v = S.validateDraft({ config: c2, cells: { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } }, c7: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } } }, groups, teachers: T, subjects: SUB, elig: null });
  assert.equal(v.errors.length, 1); assert.match(v.errors[0].text, /09:00-09:45 and Class 7 A 09:15-10:00/);
  // the same teacher right after (Class 7 starts 09:45) is allowed
  const c3 = S.checkConfig({ ...c, groupOverrides: { c7: { start: '09:45' } } }, new Set(['c6', 'c7'])).clean;
  v = S.validateDraft({ config: c3, cells: { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } }, c7: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } } }, groups, teachers: T, subjects: SUB, elig: null });
  assert.equal(v.errors.length, 0);
  // two people with the same name are different teachers (told apart by ID): no clash between t1 and t2
  v = S.validateDraft({ config: c, cells: { c6: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } }, c7: { 1: { P1: { subjectId: 'en', teacherId: 't2' } } } }, groups, teachers: T, subjects: SUB, elig: null });
  assert.equal(v.errors.length, 0); assert.equal(v.summary.filled, 2); assert.ok(v.unfilled.length > 0, 'empty periods are listed, not hidden');
  // an inactive teacher or a removed subject is a problem; cells are cleaned (unknown slots dropped)
  v = S.validateDraft({ config: c, cells: { c6: { 1: { P2: { subjectId: 'zz', teacherId: 'gone' } } } }, groups, teachers: T, subjects: SUB, elig: null }); assert.equal(v.errors.length, 2);
  assert.deepEqual(S.cleanGroupCells({ 1: { P1: { subjectId: 'en', teacherId: 't1' }, X9: { subjectId: 'en' }, P2: {} }, 9: { P1: { subjectId: 'en' } } }), { 1: { P1: { subjectId: 'en', teacherId: 't1', locked: false } } });
});

test('Phase 03 gate (ATS025-ATS032): unsuitable subject and class are refused, an exception with a reason allows it, an unset teacher is only a reminder', () => {
  const c = S.checkConfig({ ...S.DEFAULT_CONFIG('school'), blocks: [] }, new Set(['c6'])).clean; const groups = [G('c6', 'Class 6 A', 'Class 6')];
  const elig = { teachers: { t1: { subjects: ['en'], primary: ['en'], levels: ['Class 7'] }, t3: { subjects: ['ma'], primary: [], levels: [] } }, exceptions: [] };
  const cell = (tid, sid) => ({ c6: { 1: { P1: { subjectId: sid, teacherId: tid } } } });
  assert.match(S.validateDraft({ config: c, cells: cell('t3', 'en'), groups, teachers: T, subjects: SUB, elig }).errors[0].text, /Not set to teach this subject/);
  assert.match(S.validateDraft({ config: c, cells: cell('t1', 'en'), groups, teachers: T, subjects: SUB, elig }).errors[0].text, /Not set to teach Class 6/);
  const withEx = { ...elig, exceptions: [{ teacherId: 't3', subjectId: 'en', groupId: 'c6', reason: 'Covering until March' }] };
  assert.equal(S.validateDraft({ config: c, cells: cell('t3', 'en'), groups, teachers: T, subjects: SUB, elig: withEx }).errors.length, 0);
  const unset = S.validateDraft({ config: c, cells: cell('t2', 'en'), groups, teachers: T, subjects: SUB, elig }); assert.equal(unset.errors.length, 0); assert.match(unset.warnings[0].text, /not set yet/);
  assert.equal(S.eligible(elig, 't1', 'en', { id: 'x', className: 'Class 7' }).why, 'primary');
});

test('wiring: two callables, server-only records, the planner in Assign to classes (coaching) and in Timetable (school), quick access kept', () => {
  const i = rd('functions/index.js'); assert.match(i, /exports\.tuitionSchedule = onCall/); assert.match(i, /exports\.schoolSchedule = onCall/);
  assert.match(i, /\['owner', 'principal'\]\.includes\(m\.data\(\)\.role\)/, 'school: owner or principal only');
  assert.doesNotMatch(rd('firestore.rules'), /sched(Config|Draft|Versions|Eligibility)/, 'no browser rule opens the timetable records');
  const c = rd('public/coaching-ui.mjs'); assert.match(c, /st\.tab === 'classes' \? planner\(t\.items\)/); assert.match(c, /quick: \(hb\) => hb\.append\(/); assert.match(c, /This is separate from the timetable\.'\), assignClasses\(teachersList\)\)/);
  assert.match(rd('public/platform.mjs'), /'schoolSchedule'/); assert.match(rd('.htaccess'), /\|schedule-ui\\\.mjs\|/);
  const u = rd('public/schedule-ui.mjs'); for (const k of ["'Save draft'", "'Validate'", "'Publish'", "'＋ Add period'", "'− Remove period'", "'Period setup'", "'Teacher subjects'", "'Add exception'"]) assert.ok(u.includes(k), k);
  assert.doesNotMatch(u, /innerHTML/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: revisions stop stale saves, publish needs a clean draft and keeps versions, eligibility history, exception needs a reason, a viewer cannot edit', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  await fetch('http://' + host + '/emulator/v1/projects/demo-aziz/databases/(default)/documents', { method: 'DELETE' });
  class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }
  let canEdit = true; const root = db.doc('schools/demo-school');
  const src = { year: { id: 'y', name: '2026-27' }, groups: [G('c6', 'Class 6 A', 'Class 6', { subjectIds: ['en', 'ma'] }), G('c7', 'Class 7 A', 'Class 7')], teachers: T, subjects: SUB };
  const api = S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind: 'school', root, uid: 'owner1', canEdit }), sourceOf: async () => src });
  const call = (action, data) => api.handle({ data: { action, ...(data || {}) } });
  let g = await call('get'); assert.equal(g.configured, false); assert.equal(g.config.periodCount, 6);
  const cfg = { ...g.config, blocks: [], groupOverrides: { c7: { periodCount: 3 } } };
  assert.equal((await call('configSave', { config: cfg, baseRev: 0 })).rev, 1); await assert.rejects(call('configSave', { config: cfg, baseRev: 0 }), /changed the period setup/);
  g = await call('get'); assert.equal(g.grid.c7[1].slots.length, 3); assert.equal(g.year.name, '2026-27');
  await assert.rejects(call('draftSave', { groupId: 'zz', cells: {}, baseRev: 0 }), /Choose one of your classes/);
  await assert.rejects(call('draftSave', { groupId: 'c6', cells: { 1: { P1: { subjectId: 'en', teacherId: 'nobody' } } }, baseRev: 0 }), /not active here/);
  let r = await call('draftSave', { groupId: 'c6', cells: { 1: { P1: { subjectId: 'en', teacherId: 't1' }, P3: { subjectId: 'en', teacherId: 't1' } } }, baseRev: 0 }); assert.equal(r.rev, 1);
  await assert.rejects(call('draftSave', { groupId: 'c7', cells: {}, baseRev: 0 }), /changed by someone else/);
  r = await call('draftSave', { groupId: 'c7', cells: { 1: { P1: { subjectId: 'en', teacherId: 't1' } } }, baseRev: 1 }); assert.equal(r.check.errors.length, 1, 'the clash shows on save');
  await assert.rejects(call('publish', { draftRev: 2, allowUnfilled: true }), /Fix 1 problem/);
  r = await call('draftSave', { groupId: 'c7', cells: { 1: { P1: { subjectId: 'en', teacherId: 't3' } } }, baseRev: 2 });
  await assert.rejects(call('publish', { draftRev: 3 }), /still empty/); await assert.rejects(call('publish', { draftRev: 2, allowUnfilled: true }), /changed while you were checking/);
  assert.equal((await call('publish', { draftRev: 3, allowUnfilled: true })).version, 1); assert.equal((await call('publish', { draftRev: 3, allowUnfilled: true })).version, 2);
  g = await call('get'); assert.equal(g.activeVersion, 2); assert.equal(g.versions.length, 2); assert.ok((await root.collection('schedVersions').doc('v0001').get()).data().cells.c6, 'version 1 is kept unchanged');
  // removing a period previews the affected lesson first
  const pv = await call('configSave', { config: { ...cfg, periodCount: 2 }, baseRev: 1, preview: true }); assert.ok(pv.affected.some((a) => a.slotId === 'P3'));
  // eligibility: saving shows which planned lessons are now affected; history kept; exceptions need a reason
  const e = await call('eligibilitySave', { teacherId: 't1', subjects: ['ma'], primary: ['ma', 'en'], levels: ['Class 6', 'Nope'] }); assert.ok(e.affected.length >= 1);
  g = await call('get'); assert.deepEqual(g.eligibility.teachers.t1.primary, ['ma'], 'a main subject must be one of the ticked subjects'); assert.deepEqual(g.eligibility.teachers.t1.levels, ['Class 6']); assert.equal(g.eligHistory.length, 1);
  await assert.rejects(call('exceptionAdd', { teacherId: 't1', subjectId: 'en', groupId: 'c6', reason: 'no' }), /reason/);
  await call('exceptionAdd', { teacherId: 't1', subjectId: 'en', groupId: 'c6', reason: 'Covering until March' }); assert.equal((await call('validate')).errors.length, 0, 'the exception allows it');
  canEdit = false; await assert.rejects(call('draftSave', { groupId: 'c6', cells: {}, baseRev: 4 }), /Only the owner/); await assert.rejects(call('publish', { draftRev: 4 }), /Only the owner/);
  assert.equal((await root.collection('auditLog').where('action', '==', 'schedule-published').get()).size, 2, 'publishing is audited');
});

test('ATS001 and ATS012 complete: the start date must be inside the academic year; holidays from the calendar and the own list are shown; the planner table keeps its own class name', () => {
  const c = S.checkConfig({ ...S.DEFAULT_CONFIG('coaching'), holidays: [{ date: '2027-01-26', label: 'Republic Day' }, { date: '2027-01-26', label: 'dup' }, { date: '2027-01-24' }] }).clean;
  assert.equal(c.holidays.length, 2, 'one entry per date'); assert.match(S.checkConfig({ ...c, holidays: [{ date: 'soon' }] }).error, /date/);
  const up = S.upcomingHolidays(c, [{ date: '2027-01-14', label: 'Makar Sankranti' }], '2027-01-01');
  assert.deepEqual(up.map((x) => [x.date, x.own, x.working]), [['2027-01-14', false, true], ['2027-01-24', true, false], ['2027-01-26', true, true]], 'Sunday is not a working day here');
  const year = { name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' };
  assert.equal(S.yearCheck({ ...c, effectiveFrom: '2026-06-01' }, year), ''); assert.match(S.yearCheck({ ...c, effectiveFrom: '2027-05-01' }, year), /inside the academic year 2026-27/);
  assert.equal(S.yearCheck({ ...c, effectiveFrom: '' }, year), '', 'empty means from now');
  const u = rd('public/schedule-ui.mjs'); assert.match(u, /class: 'sp-grid'/); assert.doesNotMatch(u, /class: 'grid'/, 'the page already has a .grid card layout'); assert.match(u, /'＋ Add holiday'/); assert.match(u, /This year ended on/);
  assert.match(rd('functions/index.js'), /R\('calendar'\)\.where\('kind', '==', 'holiday'\)/, 'a school uses its own calendar holidays');
});
run('on the emulator: a start date outside the academic year is refused; the preview lists working-day holidays', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  const root = db.doc('institutions/ins-year'); await root.collection('schedConfig').doc('main').delete().catch(() => {});
  const src = { year: { id: 'y', name: '2026-27', startDate: '2026-04-01', endDate: '2027-03-31' }, groups: [G('b1', 'Class 6 Morning', 'Class 6')], teachers: T, subjects: SUB, holidays: [] };
  const api = S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind: 'coaching', root, uid: 'o', canEdit: true }), sourceOf: async () => src, clock: () => Date.parse('2026-12-20T06:00:00Z') });
  const call = (action, data) => api.handle({ data: { action, ...(data || {}) } });
  const base = (await call('get')).config;
  await assert.rejects(call('configSave', { config: { ...base, effectiveFrom: '2027-06-01' }, baseRev: 0 }), /inside the academic year/);
  const p = await call('configSave', { config: { ...base, effectiveFrom: '2027-01-04', holidays: [{ date: '2027-01-26', label: 'Republic Day' }] }, baseRev: 0, preview: true });
  assert.deepEqual(p.holidays.map((x) => x.label), ['Republic Day']);
  await call('configSave', { config: { ...base, effectiveFrom: '2027-01-04', holidays: [{ date: '2027-01-26', label: 'Republic Day' }] }, baseRev: 0 });
  const g = await call('get'); assert.equal(g.holidays[0].date, '2027-01-26'); assert.equal(g.config.effectiveFrom, '2027-01-04');
});
test('Batch 22c: a refresh keeps the Teachers tab and the planner tab, class and day; time on one line; no stray null text', () => {
  const c = rd('public/coaching-ui.mjs'); assert.match(c, /const st = \{ tab: TABS\.includes\(seg\) \? seg : 'list' \}/); assert.match(c, /st\.tab = k; keepTab\(k\); draw\(\);/);
  const u = rd('public/schedule-ui.mjs'); assert.match(u, /sessionStorage\.setItem\(KEY/); assert.match(u, /class: 'sp-clock'/); assert.match(u, /\.sp \.sp-time\{white-space:nowrap\}/); assert.match(u, /'＋ Add holiday'\)\]\.filter\(Boolean\)\)/);
});
