// Mark 3 (SA-257 cost forecast calculator, SA-260 cost per student and institution): the calculation is checked on its own, and the screen and the server call are checked by their source.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const src = read('functions/index.js'); const screen = read('public/institutions-admin.mjs');
const blocks = ['institution rules', 'tuition rules', 'coaching rules', 'institution admin rules'].map((n) => { const m = src.match(new RegExp('// --- ' + n + ' begin[\\s\\S]*?// --- ' + n + ' end')); assert.ok(m, n + ' block missing'); return m[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, ''); });
const lib = new Function('HttpsError', 'nodeCrypto', 'FieldValue', blocks.join('\n') + '\n; return { costForecast, estimateRecords, CF_DEFAULTS };')(class extends Error {}, {}, {});
const bodyOf = (name) => { const i = src.indexOf('exports.' + name + ' = '); assert.ok(i > 0, name + ' missing'); const j = src.indexOf('\nexports.', i + 10); return src.slice(i, j > 0 ? j : undefined); };
const r2 = (v) => Math.round(v * 100) / 100;

test('SA-257: the forecast works out records, size, reads, writes and the monthly cost from the number of students and the assumptions', () => {
  const f = lib.costForecast(100); const e = lib.estimateRecords({ activeStudents: 100 }); const a = lib.CF_DEFAULTS;
  assert.equal(f.ok, true); assert.deepEqual([f.students, f.records, f.approxBytes], [100, e.records, e.approxBytes]); assert.deepEqual([f.reads, f.writes], [100 * a.readsPerStudent, 100 * a.writesPerStudent]);
  assert.equal(f.monthlyInr.reads, r2(f.reads / 100000 * a.rupeesPer100kReads)); assert.equal(f.monthlyInr.writes, r2(f.writes / 100000 * a.rupeesPer100kWrites)); assert.equal(f.monthlyInr.storage, r2(f.approxBytes / 1073741824 * a.rupeesPerGbMonth));
  assert.equal(f.monthlyInr.total, r2(f.monthlyInr.reads + f.monthlyInr.writes + f.monthlyInr.storage)); assert.deepEqual(f.assumptions, a);
});
test('SA-257 and SA-260: more students cost more, one student costs the total divided by the students, and nobody costs nothing', () => {
  const a = lib.costForecast(100); const b = lib.costForecast(1000); const c = lib.costForecast(10000); assert.ok(a.monthlyInr.total < b.monthlyInr.total && b.monthlyInr.total < c.monthlyInr.total); assert.ok(a.records < b.records && b.records < c.records);
  assert.equal(b.perStudentInr, r2(b.monthlyInr.total / 1000)); const zero = lib.costForecast(0); assert.deepEqual([zero.ok, zero.records, zero.monthlyInr.total, zero.perStudentInr], [true, 0, 0, 0]);
});
test('SA-257: the assumptions can be changed, blanks keep the default, and anything that is not a sensible number is refused', () => {
  const base = lib.costForecast(500); const dear = lib.costForecast(500, { rupeesPer100kReads: 20 }); assert.ok(dear.monthlyInr.reads > base.monthlyInr.reads); assert.equal(dear.assumptions.rupeesPer100kWrites, lib.CF_DEFAULTS.rupeesPer100kWrites);
  assert.deepEqual(lib.costForecast(500, { readsPerStudent: '', writesPerStudent: null }).assumptions, lib.CF_DEFAULTS); assert.equal(lib.costForecast(500, { readsPerStudent: '0' }).monthlyInr.reads, 0);
  for (const bad of [-1, 1.5, 'x', 1000001, NaN, undefined, null, '']) assert.equal(lib.costForecast(bad).ok, false, String(bad));
  for (const bad of [-1, 'abc', 1000001, Infinity]) assert.equal(lib.costForecast(10, { readsPerStudent: bad }).ok, false, String(bad));
  assert.equal(lib.costForecast(10, 'nonsense').ok, true);
});
test('SA-257 and SA-260: the server calls are for platform administrators only, change nothing, and say the figures are estimates; each account row carries students, monthly cost and cost per student', () => {
  const f = bodyOf('adminInstitutionForecast'); assert.match(f, /await requirePlatformAdmin\(request\)/); assert.doesNotMatch(f, /\.set\(|\.update\(|\.delete\(|\.create\(|batch\(/); assert.match(f, /ESTIMATE, not a bill/); assert.match(f, /invalid-argument/);
  const c = bodyOf('adminInstitutionCost'); assert.match(c, /perStudentInr/); assert.match(c, /monthlyInr/); assert.match(c, /students:/); assert.match(c, /estimate: true/); assert.doesNotMatch(c, /\.set\(|\.update\(|\.delete\(|\.create\(/);
});
test('SA-257 and SA-260: the Database cost estimate tab has the calculator and the cost per student columns, and says the numbers are guesses', () => {
  assert.match(screen, /Cost forecast calculator/); assert.match(screen, /adminInstitutionForecast/); assert.match(screen, /Cost per student \(estimate\)/); assert.match(screen, /Monthly cost \(estimate\)/); assert.match(screen, /Active students/); assert.match(screen, /they are guesses, not Google/);
  assert.match(screen, /Cost per student per month/);
});
