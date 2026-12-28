// Access Control Centre, Mark 01 Phase 01 (ACC002, ACC003, ACC004, ACC006): pins today's audited baseline so a later phase
// cannot change a count or a default without this test (and the audit report) changing with it. Read only; changes no behaviour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baseline } from '../scripts/acc-baseline.mjs';

const b = await baseline();

test('ACC002 owner: plan-controlled modules are 29 / 36 / 82 / 113', () => {
  assert.deepEqual(b.owner.registryPerPlan, { light: 29, starter: 36, elite: 82, growth: 113 });
});
test('ACC002 owner: 2 registry entries are print layouts, 6 tiles are open on every plan, so the launcher shows 35 / 42 / 86 / 117', () => {
  assert.deepEqual(b.sections.printOnlyPresent, ['bulk-cards', 'payslip']);
  assert.equal(b.owner.alwaysOpen.length, 6);
  assert.deepEqual(b.owner.tilesPerPlan, { light: 35, starter: 42, elite: 86, growth: 117 });
});
test('ACC003 school teacher: 5 / 10 / 19 / 20, and 19 owner switches (My assignment is always on)', () => {
  assert.deepEqual(b.teacher.registryPerPlan, { light: 5, starter: 10, elite: 19, growth: 20 });
  assert.equal(b.teacher.switchable, 19);
  assert.deepEqual(b.teacher.notSwitchable, ['my assignment']);
});
test('ACC003 family: student 0 / 9 / 15 / 16 and parent 0 / 10 / 20 / 22; Live classes and the bus view are not metered (18 and 24)', () => {
  assert.deepEqual(b.student.perPlan, { light: 0, starter: 9, elite: 15, growth: 16 });
  assert.deepEqual(b.parent.perPlan, { light: 0, starter: 10, elite: 20, growth: 22 });
  assert.deepEqual(b.sections.unmeteredPresent, ['portal-live', 'portal-bus']);
  assert.equal(b.student.withUnmetered, 18);
  assert.equal(b.parent.withUnmetered, 24);
});
test('ACC004 coaching teacher: 7 menus and the switches the owner has today', () => {
  assert.deepEqual(b.coaching.teacherMenu, ['Dashboard', 'Batches', 'Attendance', 'Timetable', 'Examinations', 'Announcements', 'Student 360']);
  assert.deepEqual(b.coaching.teacherSwitches, ['attendance', 'timetable', 'exams', 'announcements', 'viewProfile', 'addNotes']);
});
test('ACC006 legacy snapshot: the screen and the server read "standard", trial and unpaid plans differently (open for a decision)', () => {
  for (const k of ['standard active (ABCD)', 'free trial', 'registered, not paid']) {
    assert.equal(b.planResolvers[k].client, 'no gate (all open)', k);
    assert.equal(b.planResolvers[k].server, 'no-plan', k);
  }
  assert.equal(b.planResolvers['light active'].server, 'not-in-plan');
  assert.equal(b.planResolvers['starter active'].server, 'plan-includes-feature');
});
