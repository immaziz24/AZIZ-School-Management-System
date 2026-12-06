// Mark 5, batch C4 (SA-196 to SA-200): user behaviour worked out from the daily activity records and device counts. Pure rules first, then checks on the server. Synthetic data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const B = new Function(pure('behaviour rules') + '\nreturn { ubFrequency, ubDuration, ubCohorts, ubReactivation, ubDevices, ubWeekStart, ubDayNo, ubDayOf };')();
const A = new Function(pure('activity rules') + '\nreturn { actNext, ACT_GAP_MS };')();
const DAY = 86400000; const MIN = 60000; const NOW = Date.parse('2026-12-15T05:30:00Z'); const TODAY = B.ubDayNo('2026-12-15');
const day = (ago) => B.ubDayOf(TODAY - ago);
const row = (ago, uid, o = {}) => ({ day: day(ago), uid, tenantId: 'ins-aaaaaaaaaaaaaaaaaaaa', role: 'teacher', type: 'coaching', opens: 2, sessions: 1, ...o });

test('weeks start on Monday', () => { assert.equal(B.ubDayOf(B.ubWeekStart(B.ubDayNo('2026-12-13'))), '2026-12-07'); assert.equal(B.ubDayOf(B.ubWeekStart(B.ubDayNo('2026-12-07'))), '2026-12-07'); assert.equal(B.ubDayOf(B.ubWeekStart(B.ubDayNo('2026-12-14'))), '2026-12-14'); });
test('SA-197: active time grows only by gaps under 30 minutes, and a return after a long break adds none', () => {
  const who = { uid: 'u', tenantId: 'ins-x', role: 'owner', type: 'tuition' };
  const first = A.actNext(null, NOW, who).create; assert.equal(first.activeMs, 0);
  const second = { ...first, ...A.actNext(first, NOW + 12 * MIN, who).update }; assert.equal(second.activeMs, 12 * MIN);
  const third = { ...second, ...A.actNext(second, NOW + 12 * MIN + 30 * MIN, who).update }; assert.equal(third.activeMs, 42 * MIN, 'exactly 30 minutes still counts');
  const fourth = { ...third, ...A.actNext(third, NOW + 12 * MIN + 30 * MIN + 31 * MIN, who).update }; assert.equal(fourth.activeMs, 42 * MIN, '31 quiet minutes is a new visit and adds nothing'); assert.equal(fourth.sessions, 2);
  assert.equal(A.actNext({ ...first, lastMs: NOW }, NOW + 5 * MIN, who), null, 'inside ten minutes: no write');
  assert.equal(A.actNext({ day: first.day, lastMs: NOW, opens: 1, sessions: 1 }, NOW + 15 * MIN, who).update.activeMs, 15 * MIN, 'an older record without the field starts counting from zero');
});
test('SA-197: average, median and spread of time active use only days with a measurement and at least two opens', () => {
  const rows = [row(0, 'a', { activeMs: 4 * MIN }), row(0, 'b', { activeMs: 20 * MIN }), row(1, 'a', { activeMs: 70 * MIN, role: 'owner' }), row(1, 'c', { opens: 1, activeMs: 0 }), row(2, 'd'), row(40, 'e', { activeMs: 99 * MIN })];
  const d = B.ubDuration(rows, NOW); assert.deepEqual([d.userDays, d.measuredDays, d.avgMinutes, d.medianMinutes], [5, 3, 31.3, 20]);
  assert.deepEqual(d.buckets.map((b) => b.days), [1, 0, 1, 0, 1]); assert.deepEqual(d.byRole.map((r) => [r.role, r.days, r.avgMinutes]), [['teacher', 2, 12], ['owner', 1, 70]]); assert.equal(d.sessionsPerDay, 1);
  const none = B.ubDuration([], NOW); assert.deepEqual([none.avgMinutes, none.medianMinutes, none.sessionsPerDay, none.measuredDays], [null, null, null, 0]);
});
test('SA-198: each person is counted once with the number of days they opened the app in the last 30, placed in the right band', () => {
  const rows = [row(0, 'a'), row(1, 'a'), row(2, 'a'), row(0, 'a', { tenantId: 'ins-bbbbbbbbbbbbbbbbbbbb' }), row(0, 'b'), ...Array.from({ length: 20 }, (_, i) => row(i, 'c', { role: 'owner' })), row(30, 'd'), row(5, 'e')];
  const f = B.ubFrequency(rows, NOW); assert.equal(f.users, 4, 'd is 30 days ago, outside the window');
  assert.deepEqual(f.buckets.map((b) => b.users), [2, 1, 0, 0, 1]); assert.equal(f.avgDays, 6.3); assert.deepEqual(f.byRole.map((r) => [r.role, r.users, r.avgDays]), [['teacher', 3, 1.7], ['owner', 1, 20]]);
  assert.deepEqual([B.ubFrequency([], NOW).users, B.ubFrequency([], NOW).avgDays], [0, null]);
});
test('SA-199: people are grouped by the Monday week they first appeared, and retention is the share seen again in each later week; future weeks stay empty', () => {
  const rows = [row(14, 'a'), row(7, 'a'), row(0, 'a'), row(13, 'b'), row(12, 'b'), row(12, 'c'), row(1, 'd'), row(3, 'z'), row(1, 'z')];
  const c = B.ubCohorts(rows, NOW, 120);
  const byStart = Object.fromEntries(c.cohorts.map((x) => [x.weekStart, x])); const w1 = byStart['2026-11-30'];
  assert.deepEqual([w1.size, w1.retained[0], w1.retained[1], w1.retained[2], w1.retained[3]], [3, 100, 33, 33, null]); assert.equal(byStart['2026-12-07'].size, 1);
  assert.deepEqual(c.cohorts.map((x) => x.weekStart), ['2026-11-30', '2026-12-07', '2026-12-14'].filter((s) => byStart[s])); assert.equal(c.olderUsers, 0);
  const old = B.ubCohorts([row(119, 'o'), row(5, 'o')], NOW, 120); assert.equal(old.olderUsers, 1); assert.equal(old.cohorts.length, 0);
});
test('SA-200: a person or account away 14 days or more and back within the last 30 days is reactivated, and accounts are grouped by how long they have been quiet', () => {
  const rows = [row(40, 'a'), row(5, 'a'), row(20, 'b'), row(10, 'b'), row(1, 'c'),
    row(2, 'x', { tenantId: 'ins-b1b1b1b1b1b1b1b1b1b1' }), row(10, 'x', { tenantId: 'ins-c1c1c1c1c1c1c1c1c1c1', type: 'tuition' }), row(20, 'y', { tenantId: 'ins-d1d1d1d1d1d1d1d1d1d1' }), row(50, 'z', { tenantId: 'ins-e1e1e1e1e1e1e1e1e1e1' })];
  const r = B.ubReactivation(rows, NOW); assert.equal(r.reactivatedUsers, 1, 'only a came back after a long gap; b was away 10 days'); assert.equal(r.reactivatedAccounts, 1);
  assert.deepEqual(r.segments, { active: 2, cooling: 1, atRisk: 1, dormant: 1 }, 'a1 is active (last seen 1 day ago), b1 active (2), c1 cooling (10), d1 at risk (20), e1 dormant (50)'.replace('a1', 'the first'));
  assert.deepEqual(r.quiet.map((q) => [q.tenantId.slice(4, 6), q.daysQuiet]), [['d1', 20], ['e1', 50]]); assert.equal(r.accounts, 5);
});
test('SA-196: the last 30 days of devices are ranked with the change against the 30 before, old browsers are counted, and the weekly phone share is worked out', () => {
  const doc = (ago, o) => ({ day: day(ago), total: 10, old: 1, browser: { chrome: 8, safari: 2 }, os: { android: 7, ios: 3 }, device: { mobile: 7, desktop: 3 }, screen: { under600: 7, w1024: 3 }, ...o });
  const d = B.ubDevices([doc(0, {}), doc(10, {}), doc(40, { device: { mobile: 2, desktop: 8 } }), doc(100, {})], NOW);
  assert.deepEqual([d.people, d.previousPeople, d.oldBrowserPct], [20, 10, 10]); assert.deepEqual(d.device.map((x) => [x.name, x.pct, x.changePoints]), [['mobile', 70, 50], ['desktop', 30, -50]]);
  assert.equal(d.browser[0].name, 'chrome'); assert.equal(d.weeks.length, 8); assert.equal(d.weeks.at(-1).mobilePct, 70); assert.equal(d.weeks.at(-1).people, 10); assert.equal(d.weeks.at(-2).people, 10); assert.equal(d.weeks.at(-2).desktopPct, 30);
  const none = B.ubDevices([], NOW); assert.deepEqual([none.people, none.device, none.oldBrowserPct], [0, [], null]);
});
test('records with no person or a bad day are ignored everywhere', () => {
  const bad = [{ uid: '', day: day(0) }, { uid: 'a', day: 'nonsense' }, null, { day: day(0) }];
  assert.equal(B.ubFrequency(bad, NOW).users, 0); assert.equal(B.ubDuration(bad, NOW).userDays, 0); assert.equal(B.ubCohorts(bad, NOW, 120).cohorts.length, 0); assert.equal(B.ubReactivation(bad, NOW).accounts, 0);
});

test('SA-196 to SA-200: the owner function checks the owner, reads only counts and day records (never names or emails), and keeps new code before the invoice block', () => {
  const at = src.indexOf('exports.adminUserBehaviour = onCall'); const end = src.indexOf('// --- feature rules begin'); assert.ok(at > 0 && end > at);
  const code = src.slice(at, end); assert.match(code.slice(0, 200), /requirePlatformAdmin\(request\)/); assert.match(code, /\.select\('day', 'uid', 'tenantId', 'role', 'type', 'opens', 'sessions', 'activeMs'\)/); assert.match(code, /fieldMask: \['name', 'status'\]/);
  assert.doesNotMatch(code, /email|\.set\(|\.update\(|\.delete\(/i, 'read only, and no email addresses');
});
test('SA-197: section opens in the tuition and coaching apps also count as activity, so active time reflects use inside the app', () => {
  const f = src.slice(src.indexOf('exports.recordFeatureUse = onCall')); assert.match(f.slice(0, 1200), /await recordActivity\(\{ uid: ctx\.uid, tenantId: ctx\.tenantId, role: ctx\.role, type: ctx\.inst\.type \}, nowMs\)/);
});
