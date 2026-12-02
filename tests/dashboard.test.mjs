// Mark 1, batch B3 (SA-001 to SA-010): the dashboard rules. Pure code, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const block = src.match(/\/\/ --- dashboard rules begin[\s\S]*?\/\/ --- dashboard rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const { dashAggregate, dashMonthStart } = new Function(block + '\nreturn { dashAggregate, dashMonthStart };')();
const NOW = Date.UTC(2026, 11, 2, 6, 0, 0); // 2 Dec 2026 11:30 IST
const day = 86400000;
const school = (id, over = {}) => ({ id, name: 'School ' + id, archived: false, billing: null, usage: null, unpaid: [], paid: [], ...over });
const inst = (id, type, over = {}) => ({ id, name: 'Inst ' + id, type, status: 'active', usage: {}, limits: {}, ...over });

test('the month starts on the 1st in Indian time, even just after midnight on the last day in UTC', () => {
  assert.equal(dashMonthStart(NOW), '2026-12-01');
  assert.equal(dashMonthStart(Date.UTC(2026, 11, 31, 19, 0, 0)), '2027-01-01', '00:30 IST on 1 Jan is already January');
  assert.equal(dashMonthStart(Date.UTC(2026, 11, 31, 18, 0, 0)), '2026-12-01');
});
test('school counts: status comes from billing, archived and no plan are separate, nothing is double counted', () => {
  const r = dashAggregate({ nowMs: NOW, institutions: [], schools: [
    school('a', { billing: { status: 'active', monthlyPrice: 1000 } }), school('b', { billing: { status: 'active', monthlyPrice: 500 } }), school('c', { billing: { status: 'trial' } }),
    school('d', { billing: { status: 'suspended' } }), school('e', { billing: { status: 'cancelled' } }), school('f'), school('g', { archived: true, billing: { status: 'active', monthlyPrice: 9999 } })] });
  assert.deepEqual({ ...r.schools }, { total: 7, archived: 1, active: 2, trial: 1, suspended: 1, cancelled: 1, noPlan: 1, students: 0, staff: 0 });
  assert.equal(r.schools.archived + r.schools.active + r.schools.trial + r.schools.suspended + r.schools.cancelled + r.schools.noPlan, r.schools.total);
  assert.equal(r.money.mrr, 1500, 'only active, not archived, schools count toward monthly revenue');
});
test('students and staff add up across schools, tuition and coaching; bad numbers count as zero', () => {
  const r = dashAggregate({ nowMs: NOW, schools: [school('a', { usage: { students: 120, staff: 9 } }), school('b', { usage: { students: 'x', staff: null } })],
    institutions: [inst('t1', 'tuition', { usage: { activeStudents: 30, extraTeachers: 2 } }), inst('c1', 'coaching', { usage: { activeStudents: 70, extraTeachers: 4 } }), inst('c2', 'coaching', { usage: { activeStudents: 5 } })] });
  assert.equal(r.schools.students, 120); assert.equal(r.schools.staff, 9);
  assert.equal(r.institutions.tuition.students, 30); assert.equal(r.institutions.coaching.students, 75); assert.equal(r.institutions.coaching.teachers, 4);
  assert.equal(r.totals.students, 225); assert.equal(r.totals.tenants, 5);
});
test('tuition and coaching are counted apart, by status; an unknown type counts as tuition', () => {
  const r = dashAggregate({ nowMs: NOW, schools: [], institutions: [inst('a', 'tuition'), inst('b', 'tuition', { status: 'suspended' }), inst('c', 'coaching'), inst('d', 'coaching', { status: 'closed' }), inst('e', 'weird')] });
  assert.deepEqual({ ...r.institutions.tuition }, { total: 3, active: 2, suspended: 1, other: 0, students: 0, teachers: 0 });
  assert.deepEqual({ ...r.institutions.coaching }, { total: 2, active: 1, suspended: 0, other: 1, students: 0, teachers: 0 });
});
test('money: outstanding adds due and overdue, overdue is counted, collected adds this month\'s payments', () => {
  const r = dashAggregate({ nowMs: NOW, institutions: [], schools: [
    school('a', { unpaid: [{ amount: 1000, status: 'due' }, { amount: 2500, status: 'overdue' }], paid: [{ amountPaid: 700 }, { amountPaid: 300 }] }),
    school('b', { unpaid: [{ amount: 400, status: 'overdue' }, { amount: 'bad', status: 'due' }], paid: [{ amountPaid: 50 }] })] });
  assert.equal(r.money.outstanding, 3900); assert.equal(r.money.overdueCount, 2); assert.equal(r.money.collectedThisMonth, 1050);
});
test('alerts: overdue, suspended, trial ending, storage and student limits for schools; suspended and near-limit for tuition and coaching', () => {
  const r = dashAggregate({ nowMs: NOW, schools: [
    school('over', { unpaid: [{ amount: 100, status: 'overdue' }] }),
    school('susp', { billing: { status: 'suspended' } }),
    school('trial3', { billing: { status: 'trial', trialEndsMs: NOW + 3 * day } }), school('trial30', { billing: { status: 'trial', trialEndsMs: NOW + 30 * day } }), school('trialOld', { billing: { status: 'trial', trialEndsMs: NOW - 2 * day } }),
    school('store', { billing: { status: 'active', storageMb: 1000 }, usage: { storageMb: 950 } }), school('stud', { billing: { status: 'active', studentLimit: 100 }, usage: { students: 90 } }),
    school('fine', { billing: { status: 'active', storageMb: 1000, studentLimit: 100 }, usage: { storageMb: 100, students: 10 } }), school('arch', { archived: true, billing: { status: 'suspended' } })],
    institutions: [inst('ts', 'tuition', { status: 'suspended' }), inst('cn', 'coaching', { usage: { activeStudents: 230 }, limits: { activeStudents: 250 } }), inst('ok', 'coaching', { usage: { activeStudents: 10 }, limits: { activeStudents: 250 } })] });
  const by = (id) => r.alerts.filter((a) => a.id === id).map((a) => a.level + ':' + a.text);
  assert.deepEqual(by('over'), ['bad:1 overdue invoice(s), ₹100']); assert.deepEqual(by('susp'), ['bad:School is suspended']);
  assert.deepEqual(by('trial3'), ['warn:Trial ends in 3 day(s)']); assert.deepEqual(by('trial30'), []); assert.deepEqual(by('trialOld'), ['warn:Trial ended 2 day(s) ago']);
  assert.deepEqual(by('store'), ['warn:Storage is at 95% of its limit']); assert.deepEqual(by('stud'), ['warn:Students are at 90% of the plan limit']);
  assert.deepEqual(by('fine'), []); assert.deepEqual(by('arch'), [], 'archived schools raise no alert');
  assert.deepEqual(by('ts'), ['bad:Account is suspended']); assert.deepEqual(by('cn'), ['warn:Students are at 92% of the plan limit']); assert.deepEqual(by('ok'), []);
  assert.equal(r.alertCount, r.alerts.length);
  const levels = r.alerts.map((a) => a.level); assert.equal(levels.join(',').indexOf('warn,bad'), -1, 'urgent alerts come first');
  assert.equal(r.alerts.find((a) => a.id === 'ts').family, 'tuition'); assert.equal(r.alerts.find((a) => a.id === 'cn').family, 'coaching');
});
test('the alert list is cut at 100 but the real total is reported', () => {
  const many = Array.from({ length: 130 }, (_, i) => school('s' + i, { billing: { status: 'suspended' } }));
  const r = dashAggregate({ nowMs: NOW, schools: many, institutions: [] });
  assert.equal(r.alerts.length, 100); assert.equal(r.alertCount, 130);
});
test('an empty platform gives zeros, not errors', () => {
  const r = dashAggregate({ nowMs: NOW, schools: [], institutions: [] });
  assert.equal(r.totals.tenants, 0); assert.equal(r.money.mrr, 0); assert.deepEqual(r.alerts, []);
});
test('the callable checks the platform admin first, reads in batches, and the screen no longer loads every school', () => {
  const i = src.indexOf('exports.adminDashboardSummary'); const body = src.slice(i, i + 3500);
  assert.match(body, /onCall\([^)]*\)[^\n]*\n\s*await requirePlatformAdmin\(request\);/);
  assert.match(body, /db\.getAll\(/); assert.match(body, /\.select\('name', 'archived'\)/);
  const adm = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8').replace(/\r/g, '');
  const v = adm.slice(adm.indexOf('async function viewDashboard()'), adm.indexOf('async function viewSchools()'));
  assert.match(v, /adminDashboardSummary/); assert.doesNotMatch(v, /loadSchools/); assert.doesNotMatch(v, /innerHTML/);
});
