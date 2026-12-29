// Batch 55: Record payment opens a popup; Student 360 opens the full profile of the student in a popup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('Record payment: a dialog with the same form as Payments (fixed student), closes on save, Escape or outside click', () => {
  const f = rd('public/fin-centre.mjs');
  assert.match(f, /function payPopup\(row, dAll, onDone\)/); assert.match(f, /role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Record payment for ' \+ row\.name/);
  assert.match(f, /payFormCard\(dAll, \{ studentId: row\.studentId \}, \{ fixed: true, onSaved: \(d\) => \{ if \(onDone\) onDone\(d\); close\(\); \} \}\)/);
  assert.match(f, /async function collections\(extra\) \{[\s\S]*?payFormCard\(d, extra\);/); assert.match(f, /call\('recordPayment', \{ studentId: stu\.value/);
  assert.match(f, /\.fc-veil\{position:fixed;inset:0;z-index:75;/);
});
test('Student 360: the full school profile (tabs) of that student in a popup, from Fees & Finance and from the Students list', () => {
  const p = rd('public/people-hub.mjs');
  assert.match(p, /export function openStudentPopup\(\{ app, schoolId, studentId \}\)/); assert.match(p, /onBack: close, backLabel: '\\u2715 Close'/); assert.match(p, /api\.student\(studentId\);/);
  const s = rd('public/sign-in.mjs');
  assert.match(s, /m\.openStudentPopup\(\{ app, schoolId: SCHOOL_ID, studentId: id \}\)/);
  assert.match(s, /btn\('Student 360', 'Student 360 of ' \+ student\.name, \(\) => document\.dispatchEvent\(new CustomEvent\('aziz-open-360'/);
  assert.match(rd('public/platform.mjs'), /people-hub\.mjs\?v=ph(1-[5-9]|2-[0-9])/); assert.match(rd('public/index.html'), /platform\.mjs\?v=batch-140-pd/);
});
