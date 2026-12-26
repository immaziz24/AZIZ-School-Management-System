// Batch 31: holidays and days off on the calendar (one date, a range, every Sunday), and an "All classes" tick box. Coaching and school share this screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/schedule.js'); const E3 = require('../functions/schedule-engine3.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const L = (s, t) => ({ subjectId: s, teacherId: t });
const groups = [{ id: 'c6', name: 'Class 6', className: 'Class 6', subjectIds: [] }, { id: 'c7', name: 'Class 7', className: 'Class 7', subjectIds: [] }];
const known = { groups: new Set(['c6', 'c7']), exams: new Map() };

test('a day off: checked input, one date, a range, every Sunday, some classes only', () => {
  assert.match(E3.cleanOverride({ kind: 'off', date: '2027-01-10', endDate: '2027-01-05' }, known).error, /on or after the first date/);
  assert.match(E3.cleanOverride({ kind: 'off', date: '2027-01-01', endDate: '2027-06-01' }, known).error, /at most 63 days/);
  assert.match(E3.cleanOverride({ kind: 'off', date: '2027-01-01', offType: 'other' }, known).error, /what the day off is for/);
  assert.match(E3.cleanOverride({ kind: 'off', date: '2027-01-01', offType: 'party' }, known).error, /type of day off/);
  const one = E3.cleanOverride({ kind: 'off', date: '2027-01-26', offType: 'holiday', title: 'Republic Day' }, known).value; assert.equal(one.endDate, '2027-01-26');
  const sun = E3.cleanOverride({ kind: 'off', date: '2027-01-01', endDate: '2027-12-31', weekdays: [7], title: 'Sunday holiday' }, known).value; assert.deepEqual(sun.weekdays, [7]);
  assert.ok(E3.offHits(sun, '2027-01-03')); assert.ok(!E3.offHits(sun, '2027-01-04'), 'Monday is not off');
  const c = S.checkConfig({ ...S.DEFAULT_CONFIG('coaching'), blocks: [], workingDays: [1, 2, 3, 4, 5, 6, 7], periodCount: 2 }, new Set(['c6', 'c7'])).clean;
  const cells = { c6: { 7: { P1: L('en', 't1') }, 1: { P1: L('en', 't1') } }, c7: { 7: { P1: L('ma', 't2') }, 1: { P1: L('ma', 't2') } } };
  const plan = (date, ov) => E3.dayPlan({ config: c, cells, groups, date, overrides: ov, holidays: [], exams: [] });
  const p = plan('2027-01-03', [{ ...sun, id: 'o1' }]); assert.equal(p.holiday, 'Sunday holiday'); assert.equal(p.groups.c6[0].status, 'cancelled');
  assert.equal(plan('2027-01-04', [{ ...sun, id: 'o1' }]).groups.c6[0].status, 'lesson');
  const part = E3.cleanOverride({ kind: 'off', date: '2027-01-04', endDate: '2027-01-11', groupIds: ['c7'], offType: 'vacation', title: 'Class 7 trip' }, known).value;
  const q = plan('2027-01-04', [{ ...part, id: 'o2' }]); assert.equal(q.holiday, null); assert.equal(q.groups.c6[0].status, 'lesson'); assert.equal(q.groups.c7[0].status, 'cancelled'); assert.equal(q.events[0].title, 'Class 7 trip');
  const closed = S.checkConfig({ ...S.DEFAULT_CONFIG('coaching'), blocks: [], workingDays: [1, 2, 3, 4, 5, 6] }, new Set()).clean;
  assert.equal(E3.dayPlan({ config: closed, cells: {}, groups, date: '2027-01-03', overrides: [], holidays: [], exams: [] }).closedDay, true, 'a Sunday that is never a working day shows as weekly off');
});

test('screen: five buttons, Holiday or day off form with type, dates, every Sunday, and All classes / All batches', () => {
  const u = rd('public/schedule-ui.mjs');
  for (const k of ["['off', '＋ Holiday or day off']", "'Repeat every week on (optional):'", "'☀️ Every Sunday off'", "'All classes' : 'All batches'", "'Weekly off'", "'Type of day off'"]) assert.ok(u.includes(k), k);
  assert.match(rd('functions/schedule.js'), /where\('kind', '==', 'off'\)/, 'a long break that started earlier is still loaded');
});

const host = process.env.FIRESTORE_EMULATOR_HOST; const run = host ? test : test.skip;
run('on the emulator: a range preview writes nothing, a weekly Sunday off from months ago still shows, removing it brings lessons back', async () => {
  const admin = require('../functions/node_modules/firebase-admin'); const app = admin.apps.length ? admin.app() : admin.initializeApp({ projectId: 'demo-aziz' }); const db = admin.firestore(app);
  class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
  for (const kind of ['school', 'coaching']) {
    const root = db.doc('institutions/ins-b31-' + kind); for (const c of ['schedConfig', 'schedDraft', 'schedVersions', 'schedOverrides', 'schedEvents', 'audit']) { const q = await root.collection(c).get(); for (const d of q.docs) await d.ref.delete(); }
    const src = { year: { id: 'y', name: '2027', startDate: '2027-01-01', endDate: '2027-12-31' }, groups, teachers: [{ id: 't1', name: 'Munna Aziz' }, { id: 't2', name: 'Meera Banerjee' }], subjects: [{ id: 'en', name: 'English' }, { id: 'ma', name: 'Maths' }], holidays: [], busy: {}, leave: {}, exams: [], calEvents: [], placeName: 'ABCD' };
    let now = Date.parse('2027-01-04T03:00:00Z'); let n = 0;
    const api = S.makeScheduleApi({ db, HttpsError, scopeOf: async () => ({ kind, root, uid: 'o', canEdit: true }), sourceOf: async () => src, clock: () => now, newId: (p) => p + '-' + (++n) });
    const call = (action, data) => api.handle({ data: { action, ...(data || {}) } });
    let g = await call('get'); assert.ok(g.offTypes.holiday);
    await call('configSave', { config: { ...g.config, blocks: [], workingDays: [1, 2, 3, 4, 5, 6, 7], periodCount: 2, duration: 45, shifts: [{ id: 'm', name: 'Main', start: '09:00', end: '11:00' }], defaultShift: 'm' }, baseRev: 0 });
    await call('draftSave', { groupId: 'c6', cells: { 1: { P1: L('en', 't1') }, 7: { P1: L('en', 't1') } }, baseRev: 0 });
    g = await call('get'); const v = await call('validate'); await call('publish', { draftRev: v.draftRev, allowUnfilled: true });
    const pv = await call('overrideSave', { override: { kind: 'off', offType: 'vacation', title: 'Winter break', date: '2027-01-04', endDate: '2027-01-17' }, preview: true });
    assert.equal(pv.dates, 14); assert.equal(pv.count, 4, 'two Mondays and two Sundays of Class 6'); assert.equal((await root.collection('schedOverrides').get()).size, 0, 'a preview saves nothing');
    await assert.rejects(call('overrideSave', { override: { kind: 'off', date: '2027-12-20', endDate: '2028-01-05' } }), /after the end of the academic year/);
    await call('overrideSave', { override: { kind: 'off', title: 'Sunday holiday', date: '2027-01-04', endDate: '2027-12-31', weekdays: [7] } });
    now = Date.parse('2027-05-03T03:00:00Z'); const cal = await call('calendar', { from: '2027-05-01', to: '2027-05-31' });
    const may2 = cal.days.find((x) => x.date === '2027-05-02'); assert.equal(may2.holiday, 'Sunday holiday', kind + ': a weekly off saved in January still shows in May'); assert.equal(may2.lessons, 0);
    assert.equal(cal.days.find((x) => x.date === '2027-05-03').lessons, 1, 'Monday keeps its lesson');
    const id = (await root.collection('schedOverrides').get()).docs[0].id; await call('overrideRemove', { id });
    assert.equal((await call('calendar', { from: '2027-05-02', to: '2027-05-02' })).days[0].lessons, 1, 'removed: Sunday lessons come back');
  }
});
