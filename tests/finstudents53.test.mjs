// Batch 53/54: the Students screen of the school Fees & Finance: totals, filters, sortable table, row actions, pages.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r/g, '');
test('totals, filters, sortable columns, progress, status, row actions, ⋮ menu, bulk and export, pages', () => {
  const f = rd('public/fin-centre.mjs');
  for (const t of ["'Total students'", "'Total billed'", "'Total paid'", "'Total balance (due)'", "'Search student'", "'Payment progress'", "sortTh('name', 'Student')", "sortTh('billed', 'Billed', 'r')", "sortTh('balance', 'Balance', 'r')", "'Rows per page'", "'Bulk actions'", "'Export'", "'Fee ledger'", "'Download the ticked students (CSV)'"]) assert.ok(f.includes(t), t);
  assert.match(f, /canRec && live\(r\) \? iconBtn\('pay', 'Record payment for ' \+ r\.name, \(\) => payPopup\(r, d, \(nd\) => \{ d = nd; paint\(\); \}\), 'gold'\)/);
  assert.ok(!f.includes("iconBtn('edit'"), 'no Edit here (Batch 57)'); assert.ok(!/'aziz-open-360'[^\n]*'Student 360'\)/.test(f), 'no Student 360 here (Batch 57)'); assert.match(f, /openStudentReceipts\(schoolId, r\.studentId, r\.name\)/);
  assert.match(f, /\[\['active', 'Active'\], \['inactive', 'Inactive'\], \['all', 'All students'\]\]/); assert.match(f, /\[10, 25, 50, 100\]/);
  assert.match(rd('functions/school-finance.js'), /studentStatus: String\(st\.status \|\| 'active'\)/);
  const s = rd('public/sign-in.mjs');
  assert.match(s, /function startStudentEdit\(record\)/); assert.match(s, /document\.addEventListener\('aziz-edit-student'/); assert.match(s, /document\.addEventListener\('aziz-open-360'/);
  assert.match(s, /fin-centre\.mjs\?v=fc-(1[3-9]|2[0-9])/);
});
