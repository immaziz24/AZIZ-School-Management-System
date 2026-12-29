// Batch 56: Student profiles in the coaching style: a table with Student 360 and Edit (no fee buttons), and a Student 360 page per student.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r/g, ''); // Windows line endings do not matter
test('list: Student, Class, Guardian (owner/principal/office), Admission no, Status, Student 360 and Edit; no Record payment or Receipt', () => {
  const p = rd('public/people-hub.mjs');
  assert.match(p, /function studentTable\(rows\)/); assert.match(p, /\['Student', 'Class', \.\.\.\(full \? \['Guardian'\] : \[\]\), 'Admission no', 'Status', 'Actions'\]/);
  assert.match(p, /'Student 360 of ' \+ x\.name, onclick: \(\) => student\(x\.id\)/); assert.match(p, /aziz-edit-student/);
  const list = p.slice(p.indexOf('function studentTable'), p.indexOf('function card('));
  assert.ok(!/Record payment|Receipt/.test(list), 'no fee buttons in the list');
  assert.match(rd('functions/school-people.js'), /\.\.\.\(ctx\.full \? \{ guardianName: s\.guardianName \|\| '', guardianPhone: s\.guardianPhone \|\| '' \} : \{\}\)/);
});
test('Student 360 page: back to students, name line, Edit, tabs in the coaching order, four tiles and a Detail / Value table', () => {
  const p = rd('public/people-hub.mjs');
  assert.match(p, /'Student 360'\), *\n? *el\('div', \{ class: 'ph-360name' \}/); assert.match(p, /shell\(head, parts, \{ back: '\\u2190 Back to students' \}\)/);
  let last = -1; for (const t of ["'overview', 'Overview'", "'academics', 'Academics'", "'fees', 'Fees'", "'attendance', 'Attendance'", "'history', 'History'", "'documents', 'Documents'", "'guardian', 'Guardian'", "'reports', 'Reports'"]) { const i = p.indexOf(t, p.indexOf('Batch 56: Student 360')); assert.ok(i > last, t); last = i; }
  for (const t of ["tile('Attendance'", "tile('Exam average'", "tile('Paid so far'", "tile('Outstanding'", "el('th', {}, 'Detail'), el('th', {}, 'Value')"]) assert.ok(p.includes(t), t);
  const page = p.slice(p.indexOf('Batch 56: Student 360'), p.indexOf("shell(head, parts, { back"));
  assert.ok(!/Record payment|recordPayment/.test(page), 'no Record payment on the 360 page');
  assert.match(rd('public/platform.mjs'), /people-hub\.mjs\?v=ph(1-[6-9]|2-[0-9])/); assert.match(rd('public/sign-in.mjs'), /people-hub\.mjs\?v=ph(1-[6-9]|2-[0-9])/);
});
