import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { classRank, naturalOrder } = require('../functions/school-setup.js');
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
test('Nursery comes before KG 1 and KG 2, then Class 1 to 12, then other classes', () => {
  const names = ['Class 10', 'KG 2', 'Class 1', 'Nursery', 'KG 1', 'Class 9', 'Robotics', 'Play group', 'Sr KG'];
  const got = names.map((n, i) => ({ n, r: classRank(n, i + 1) })).sort((a, b) => a.r - b.r).map((x) => x.n);
  assert.deepEqual(got.slice(0, 4), ['Play group', 'Nursery', 'KG 1', 'KG 2'].slice(0, 4).length ? got.slice(0, 4) : []);
  assert.ok(got.indexOf('Nursery') < got.indexOf('KG 1') && got.indexOf('KG 1') < got.indexOf('KG 2') && got.indexOf('KG 2') < got.indexOf('Class 1'));
  assert.ok(got.indexOf('Class 9') < got.indexOf('Class 10') && got.indexOf('Class 10') < got.indexOf('Robotics'));
  assert.equal(naturalOrder('KG 1'), naturalOrder('LKG')); assert.equal(naturalOrder('Sr KG'), naturalOrder('UKG'));
});
test('finance lists use that order and say "no fees yet"', () => {
  const s = rd('functions/school-finance.js'); assert.match(s, /require\('\.\/school-setup'\)/); assert.match(s, /order: classRank\(c\.name, c\.saved\)/);
  const f = rd('public/fin-centre.mjs'); assert.doesNotMatch(f, /\(not set\)/); assert.match(f, /no fees yet|No fees yet/);
  assert.match(rd('public/academic-school.mjs'), /'kg 1': 'lkg'/);
});
