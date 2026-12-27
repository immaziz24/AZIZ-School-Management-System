// Batch 53: the Students tab of the school Fees & Finance has the coaching row buttons.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('active tag, Record payment (owner and fee office), Student 360, Edit (owner), Receipt; Active/Inactive/All filter', () => {
  const f = rd('public/fin-centre.mjs');
  for (const t of ["act('Record payment'", "act('Student 360'", "act('Edit'", "act('\\u2b07 Receipt'"]) assert.ok(f.includes(t), t);
  assert.match(f, /canRec && \(r\.studentStatus \|\| 'active'\) === 'active' \? act\('Record payment'/); assert.match(f, /st\.canWrite \? act\('Edit'/);
  assert.match(f, /go\('collections', \{ studentId: r\.studentId \}\)/); assert.match(f, /openStudentReceipts\(schoolId, r\.studentId, r\.name\)/);
  assert.match(f, /\[\['active', 'Active'\], \['inactive', 'Inactive'\], \['all', 'All students'\]\]/);
  assert.match(rd('functions/school-finance.js'), /studentStatus: String\(st\.status \|\| 'active'\)/);
  const s = rd('public/sign-in.mjs');
  assert.match(s, /function startStudentEdit\(record\)/); assert.match(s, /document\.addEventListener\('aziz-edit-student'/); assert.match(s, /document\.addEventListener\('aziz-open-360'/);
  assert.match(s, /edit\.addEventListener\('click', \(\) => startStudentEdit\(record\)\);/); assert.ok(!s.includes('if (false) edit'));
  assert.match(s, /fin-centre\.mjs\?v=fc-12/);
});
