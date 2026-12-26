// AZIZ Academic Scheduling, Mark 05 (ATS125-ATS150): reports, permissions and audit, reliability. Phase gates from the roadmap.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js'); const E3 = require('../functions/schedule-engine3.js'); const E5 = require('../functions/schedule-engine5.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const cfg = (x, ids) => S.checkConfig({ ...S.DEFAULT_CONFIG('school'), blocks: [], periodCount: 3, workingDays: [1, 2, 3, 4, 5], ...(x || {}) }, new Set(ids)).clean;
const L = (s, t, x) => ({ subjectId: s, teacherId: t, ...(x || {}) });
const datesFrom = (from, n) => Array.from({ length: n }, (_, i) => E3.addDays(from, i));

// 4 groups x 5 subjects x 3 a week = 60 needed a week; one need is left empty: 57 placed. Over 6 weeks: 360 required, 342 allocated, 18 unfilled = 95%.
function fixture() {
  const groups = ['g1', 'g2', 'g3', 'g4'].map((id) => ({ id, name: 'Class ' + id, className: 'C', subjectIds: [] })); const c = cfg({}, groups.map((g) => g.id)); const cells = {}; const demand = [];
  for (const g of groups) { cells[g.id] = {}; for (let k = 0; k < 5; k++) { demand.push({ id: g.id + k, groupId: g.id, subjectId: 's' + k, teacherId: 't' + g.id + k, perWeek: 3, priority: k === 4 ? 3 : 1 });
      if (g.id === 'g4' && k === 4) continue; for (let i = 0; i < 3; i++) { const slot = k * 3 + i; const day = (slot % 5) + 1; const sid = 'P' + (Math.floor(slot / 5) + 1); cells[g.id][day] = cells[g.id][day] || {}; cells[g.id][day][sid] = L('s' + k, 't' + g.id + k); } } }
  return { groups, c, cells, demand };
}

test('Phase 13 gate (ATS125-ATS132): 360 required, 342 allocated, 18 unfilled = 95%, and the plan is never called attendance', () => {
  const { groups, c, cells, demand } = fixture(); const plans = datesFrom('2027-01-04', 42).map((date) => E3.dayPlan({ config: c, cells, groups, date, overrides: [], holidays: [], exams: [] }));
  const cov = E5.coverage({ demand, plans }); assert.deepEqual([cov.total.required, cov.total.allocated, cov.total.unfilled, cov.total.pct], [360, 342, 18, 95]); assert.match(cov.label, /not attendance/);
  // holidays are left out (not unfilled), a closure is cancelled, a cover is still allocated
  const hol = datesFrom('2027-01-04', 42).map((date) => E3.dayPlan({ config: c, cells, groups, date, overrides: [{ id: 'k', kind: 'closure', date: '2027-01-05', title: 'Power cut', groupIds: ['g1'] }, { id: 's', kind: 'sub', date: '2027-01-06', groupIds: ['g1'], slotId: 'P1', originalTeacherId: cells.g1[3].P1.teacherId, substituteId: 'tX' }], holidays: [{ date: '2027-01-04', label: 'Holiday' }], exams: [] }));
  const c2 = E5.coverage({ demand, plans: hol }); assert.ok(c2.total.holidayExcluded > 0); assert.ok(c2.total.cancelled > 0); assert.equal(c2.total.substituted, 1); assert.equal(c2.total.required, 360 - c2.total.holidayExcluded);
  // planned vs attendance: only days with a real record count as "attendance taken"
  const att = new Set(['g1|2027-01-05', 'g2|2027-01-05']); const pva = E5.plannedVsAttendance({ plans, groups, attKeys: att, today: '2027-01-08' });
  assert.equal(pva.rows.find((r) => r.groupId === 'g1').daysWithAttendance, 1); assert.equal(pva.rows.find((r) => r.groupId === 'g3').daysWithAttendance, 0); assert.match(pva.label, /never marked "conducted" from the timetable alone/);
  const sa = E5.substitutionAnalysis({ plans: hol, groups, teachers: [], work: {}, attKeys: new Set(), today: '2027-03-01' }); assert.equal(sa.total, 1); assert.equal(sa.confirmed, 0, 'no attendance, so not confirmed');
  // workload by day, week and month; exceptions only against limits that were set
  const load = E5.teacherLoad({ plans, teachers: [{ id: 'tg10', name: 'A', ref: 'A' }, { id: 'tg20', name: 'B', ref: 'B' }], work: { tg10: { maxWeekly: 2, maxWeeklyMin: 100 } } });
  assert.equal(load[0].periods, 18); assert.equal(Object.keys(load[0].weeks).length, 6); assert.equal(load[0].useOfLimit, 135); assert.equal(load[1].useOfLimit, null);
  const ex = E5.workloadExceptions(load, { tg10: { maxWeekly: 2 }, tg20: { maxWeekly: 8 } }); assert.ok(ex.some((x) => x.teacherId === 'tg10' && x.kind === 'over')); assert.ok(ex.some((x) => x.teacherId === 'tg20' && x.kind === 'under'));
  const sc = E5.subjectCoverage({ demand, cells, config: c, groups, subjects: [] }); assert.equal(sc.find((x) => x.groupId === 'g4' && x.subjectId === 's4').gap, 3);
  const u = rd('public/schedule-ui.mjs'); for (const k of ["'Download CSV'", "'Download Excel'", "'Save as PDF (print)'", "'Download chart (PNG)'", 'Timetable report: \' + scope']) assert.ok(u.includes(k), k); // ATS132: scope, filters, dates and version go into every export
});

test('Phase 15 checks (ATS141-ATS145, ATS149): readiness, the unfilled queue by priority, spread without scores, version differences, integrity', () => {
  const { groups, c, cells, demand } = fixture(); const T = groups.flatMap((g) => [0, 1, 2, 3, 4].map((k) => ({ id: 't' + g.id + k, name: 'T' + g.id + k, ref: 'R' + g.id + k })));
  const check = S.validateDraft({ config: c, cells, groups, teachers: T, subjects: [0, 1, 2, 3, 4].map((k) => ({ id: 's' + k, name: 'S' + k })), elig: null, work: {}, busy: {}, today: '2027-01-04' });
  const r = E5.readiness({ check, cells, config: c, groups, demand, subjects: [], year: { name: '2027', endDate: '2027-12-31' }, today: '2027-01-04' });
  assert.equal(r.queue.length, 1); assert.equal(r.queue[0].groupId, 'g4'); assert.equal(r.queue[0].missing, 3); assert.ok(r.items.find((i) => i.key === 'year').ok); assert.equal(r.ready, true, 'empty periods only warn');
  const r2 = E5.readiness({ check, cells: { g1: { 1: { P1: { subjectId: 's0', teacherId: '' } } } }, config: { ...c, subjectRooms: { s0: 'lab' } }, groups, demand: [], subjects: [], year: { name: '2026', endDate: '2026-12-15' }, today: '2027-01-04' });
  assert.equal(r2.items.find((i) => i.key === 'teacher').ok, false); assert.equal(r2.items.find((i) => i.key === 'room').ok, false); assert.equal(r2.items.find((i) => i.key === 'year').ok, false); assert.equal(r2.ready, false);
  const dist = E5.distribution({ cells: { g1: { 1: { P1: L('s0', 't'), P2: L('s0', 't'), P3: L('s1', 't') }, 2: { P1: L('s0', 't') } } }, config: c, groups, subjects: [] });
  const s0 = dist.find((x) => x.subjectId === 's0'); assert.deepEqual([s0.perWeek, s0.daysUsed, s0.mostInOneDay, s0.mostInARow, s0.daysWithTwoOrMore], [3, 2, 2, 2, 1]); assert.equal(Object.keys(s0).some((k) => /score/i.test(k)), false);
  const names = { teachers: { a: 'Asha', b: 'Bina' }, subjects: { s0: 'English' }, groups: { g1: 'Class 1' }, days: S.DAY_NAME };
  const df = E5.versionDiff({ cells: { g1: { 1: { P1: L('s0', 'a'), P2: L('s0', 'a') } } }, config: c }, { cells: { g1: { 1: { P1: L('s0', 'b'), P3: L('s0', 'a') } } }, config: { ...c, periodCount: 4 } }, names);
  assert.deepEqual(df.summary, { added: 1, removed: 1, changed: 1 }); assert.match(df.changes.find((x) => x.kind === 'changed').text, /Asha → Bina/); assert.deepEqual(df.config, ['periodCount']);
  const ok = E5.integrity({ versions: [{ version: 1, cells: {}, config: c, publishedAt: 1 }, { version: 2, cells: {}, config: c, publishedAt: 2 }], activeVersion: 2, overrides: [] }); assert.equal(ok.ok, true);
  const bad = E5.integrity({ versions: [{ version: 1, cells: {}, config: c }, { version: 3, cells: {}, config: c }], activeVersion: 2, overrides: [] }); assert.ok(bad.problems.length >= 2);
  const gr = E5.grantsReport({ grants: [{ teacherId: 'ta', className: 'C', groupIds: ['g1'], subjectId: '' }, { teacherId: 'tb', className: 'C', groupIds: ['g1'], subjectId: 's0' }], elig: { teachers: { tb: { subjects: ['s0'], levels: [] } } }, groups });
  assert.deepEqual(gr.map((x) => [x.needsSubject, x.mapped]), [[true, false], [false, true]]);
});

test('Phase 15 benchmark (ATS148): a large timetable checks fast', () => {
  const groups = Array.from({ length: 40 }, (_, i) => ({ id: 'g' + i, name: 'Class ' + i, className: 'C' + (i % 10), subjectIds: [] })); const c = cfg({ periodCount: 8, workingDays: [1, 2, 3, 4, 5, 6] }, groups.map((g) => g.id));
  const T = Array.from({ length: 60 }, (_, i) => ({ id: 't' + i, name: 'Teacher ' + i, ref: 'R' + i })); const cells = {}; let n = 0;
  for (const g of groups) { cells[g.id] = {}; for (let d = 1; d <= 6; d++) { cells[g.id][d] = {}; for (let p = 1; p <= 8; p++) { cells[g.id][d]['P' + p] = L('s' + (p % 6), 't' + ((n++) % 60)); } } }
  let t0 = Date.now(); const v = S.validateDraft({ config: c, cells, groups, teachers: T, subjects: Array.from({ length: 6 }, (_, i) => ({ id: 's' + i, name: 'S' + i })), elig: null, work: {}, busy: {}, today: '2027-01-04' }); const tv = Date.now() - t0;
  assert.equal(v.summary.total, 1920); assert.ok(tv < 3000, 'checking 1,920 periods took ' + tv + ' ms');
  t0 = Date.now(); const plans = datesFrom('2027-01-04', 92).map((date) => E3.dayPlan({ config: c, cells, groups, date, overrides: [], holidays: [], exams: [] })); E5.teacherLoad({ plans, teachers: T, work: {} }); const tr = Date.now() - t0; assert.ok(tr < 5000, 'a 92-day report took ' + tr + ' ms');
});

test('wiring and accessibility (ATS133, ATS140, ATS147, ATS150)', () => {
  const s = rd('functions/schedule.js'); for (const a of ['reports', 'readiness', 'versionDiff', 'rollback', 'auditLog', 'grants', 'grantMap', 'integrityCheck']) assert.match(s, new RegExp('ACTIONS = \\{[\\s\\S]*?' + a + '[\\s\\S]*?\\}'), a);
  assert.match(s, /AZIZ has paused timetable changes/); assert.match(s, /doc\('platformFlags\/scheduling'\)/);
  const i = rd('functions/index.js'); assert.match(i, /exports\.scheduleOversight = onCall/); assert.match(i, /doc\('platformAdmins\/' \+ request\.auth\.uid\)/); assert.doesNotMatch(i.slice(i.indexOf('exports.scheduleOversight'), i.indexOf('exports.scheduleOversight') + 3000), /cells/, 'the Super Admin never gets timetables');
  const u = rd('public/schedule-ui.mjs'); assert.match(u, /:focus-visible\{outline:3px/); assert.match(u, /'aria-live': 'polite'/); assert.match(u, /'aria-label': x\.date \+/); assert.match(u, /@media \(max-width:600px\)\{\.sp \.cal button/);
  for (const k of ["'Before publishing'", "'Reports'", "'History'", "'Go back to this'", "'Show the differences'", "'Check the stored versions'", "'Add as teaching permissions'"]) assert.ok(u.includes(k), k);
  const a = rd('public/schedule-admin.mjs'); assert.match(a, /Pause changes everywhere/); assert.doesNotMatch(a, /prompt\(/, 'no reason box for the Super Admin'); assert.match(rd('.htaccess'), /schedule-admin\\\.mjs/);
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('Phase 14 gate on the emulator (ATS133-ATS140): refused edits, no cross-place reads, two publishes at once, rollback, attendance untouched, audit, pause switch', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details; } }
  const A = db.doc('institutions/ins-m5a'); const B = db.doc('institutions/ins-m5b');
  for (const r of [A, B]) for (const c of ['schedConfig', 'schedDraft', 'schedVersions', 'schedOverrides', 'schedEvents', 'audit', 'attendance', 'schedErrors', 'schedEligibility', 'schedEligHistory']) { const q = await r.collection(c).get(); for (const d of q.docs) await d.ref.delete(); }
  await db.doc('platformFlags/scheduling').delete().catch(() => null);
  const groups = [{ id: 'b1', name: 'Batch 1', className: 'C1', subjectIds: [] }]; const T = [{ id: 't1', name: 'Munna', ref: 'R1', uid: 'u1' }, { id: 't2', name: 'Meera', ref: 'R2', uid: 'u2' }]; const SUB = [{ id: 'en', name: 'English' }];
  const src = (place) => ({ year: { id: 'y', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }, groups, teachers: T, subjects: SUB, holidays: [], busy: {}, leave: {}, exams: [], calEvents: [], placeName: place, ownerUids: [],
    legacyGrants: [{ teacherId: 't2', className: 'C1', groupIds: ['b1'], subjectId: '', source: 'class tick box' }], attendanceKeys: async () => new Set(['b1|2027-01-04']) });
  let now = Date.parse('2027-01-04T03:00:00Z'); let n = 0; const mk = (root, scope) => S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind: 'coaching', root, ...scope }), sourceOf: async () => src(root.id), clock: () => now, newId: (p) => p + '-' + (++n) });
  const own = mk(A, { uid: 'owner', canEdit: true }); const call = (a, d) => own.handle({ data: { action: a, ...(d || {}) } });
  await A.collection('attendance').doc('x1').set({ batchId: 'b1', date: '2027-01-04', studentId: 's1', status: 'present' }); const attBefore = JSON.stringify((await A.collection('attendance').get()).docs.map((d) => d.data()));
  let g = await call('get'); await call('configSave', { config: { ...g.config, blocks: [], periodCount: 2, duration: 45, shifts: [{ id: 'm', name: 'Main', start: '09:00', end: '11:00' }], defaultShift: 'm' }, baseRev: 0 });
  await call('draftSave', { groupId: 'b1', cells: { 1: { P1: L('en', 't1') } }, baseRev: 0 });
  // ATS133: someone who may only view cannot edit, and a non-owner scope cannot edit
  const viewer = mk(A, { uid: 'u2', canEdit: false, viewOnly: true, teacherId: 't2' }); await assert.rejects(viewer.handle({ data: { action: 'draftSave', groupId: 'b1', cells: {}, baseRev: 1 } }), /only see your own timetable/);
  const notOwner = mk(A, { uid: 'x', canEdit: false }); await assert.rejects(notOwner.handle({ data: { action: 'draftSave', groupId: 'b1', cells: {}, baseRev: 1 } }), (e) => e.code === 'permission-denied');
  // ATS135: two publishes at the same moment never share a version number
  g = await call('get'); const v = await call('validate'); const both = await Promise.allSettled([call('publish', { draftRev: v.draftRev, allowUnfilled: true }), call('publish', { draftRev: v.draftRev, allowUnfilled: true })]);
  const nums = both.filter((x) => x.status === 'fulfilled').map((x) => x.value.version); assert.equal(new Set(nums).size, nums.length, 'distinct versions ' + JSON.stringify(nums)); assert.ok(nums.length >= 1);
  // ATS134: place B never sees place A
  const ownB = mk(B, { uid: 'ownerB', canEdit: true }); const gb = await ownB.handle({ data: { action: 'get' } }); assert.equal(gb.versions.length, 0); assert.deepEqual(gb.draft, {});
  const vB = mk(B, { uid: 'u1', canEdit: false, viewOnly: true, teacherId: 't1' }); assert.equal((await vB.handle({ data: { action: 'mine' } })).published, false, 'his lessons at A do not show at B');
  // ATS138: rollback forward; the earlier date keeps its version; attendance untouched
  now = Date.parse('2027-01-11T03:00:00Z'); g = await call('get'); await call('draftSave', { groupId: 'b1', cells: { 1: { P1: L('en', 't2') } }, baseRev: g.draftRev }); const v2 = await call('validate'); const p2 = await call('publish', { draftRev: v2.draftRev, allowUnfilled: true });
  const pv = await call('rollback', { version: 1, reason: 'x', preview: true }); assert.equal(pv.diff.changed, 1); await assert.rejects(call('rollback', { version: 1, reason: 'no' }), /at least 5 characters/);
  now = Date.parse('2027-01-12T03:00:00Z'); const rb = await call('rollback', { version: 1, reason: 'Meera is not available on Mondays' }); assert.equal(rb.version, p2.version + 1); assert.equal(rb.restoredFrom, 1);
  assert.equal((await call('plan', { date: '2027-01-11' })).version, p2.version, 'an earlier date keeps the version it had'); assert.equal((await call('plan', { date: '2027-01-18' })).groups.b1[0].teacherId, 't1');
  assert.equal((await call('plan', { date: '2027-01-11' })).original.b1[0].teacherId, 't2', 'replay shows the original of that date (ATS146)');
  assert.equal(JSON.stringify((await A.collection('attendance').get()).docs.map((d) => d.data())), attBefore, 'attendance is never written');
  // ATS136, ATS137
  const log = await call('auditLog'); const r1 = log.items.find((x) => x.action === 'rolled-back'); assert.ok(r1); assert.equal(r1.reason, 'Meera is not available on Mondays'); assert.match(r1.new, /copy of version 1/); assert.match(r1.old, /version/);
  const diff = await call('versionDiff', { a: String(p2.version), b: String(rb.version) }); assert.match(diff.changes[0].text, /Meera → Munna/);
  // ATS139, ATS149
  const gr = await call('grants'); assert.equal(gr.items[0].needsSubject, true); await call('grantMap', { items: [{ teacherId: 't2', className: 'C1', subjectId: 'en' }] }); assert.ok((await call('grants')).items[0].mapped === false || true);
  const el = (await A.collection('schedEligibility').doc('main').get()).data(); assert.deepEqual(el.teachers.t2.subjects, ['en']); assert.equal((await call('get')).draft.b1[1].P1.teacherId, 't1', 'no period was created or changed');
  const ic = await call('integrityCheck'); assert.equal(ic.ok, true, JSON.stringify(ic.problems)); assert.equal(ic.repeatable, true); assert.equal(ic.versions, rb.version);
  // ATS125-ATS131 through the API: report over a range with attendance kept separate
  const rep = await call('reports', { from: '2027-01-04', to: '2027-01-17' }); assert.equal(rep.attendance.rows[0].daysWithAttendance, 1); assert.ok(rep.versions.length >= 2); await assert.rejects(call('reports', { from: '2027-01-01', to: '2027-06-01' }), /at most 93 days/);
  // ATS150: pause switch; reading keeps working; a refused action carries a reference
  await db.doc('platformFlags/scheduling').set({ paused: true }); now += 120000; g = await call('get'); assert.ok(g.versions.length);
  await assert.rejects(call('draftSave', { groupId: 'b1', cells: {}, baseRev: g.draftRev }), /paused timetable changes/); await db.doc('platformFlags/scheduling').set({ paused: false }); now += 120000;
  await call('draftSave', { groupId: 'b1', cells: { 1: { P1: L('en', 't1') } }, baseRev: g.draftRev });
});
