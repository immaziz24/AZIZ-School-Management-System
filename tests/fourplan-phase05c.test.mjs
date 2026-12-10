import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const C = require('../functions/plancfg.js');
const applied = /feature-compare/.test(read('public/site/pricing.js')) && /feature-compare/.test(read('functions/plancfg.js'));
const skip = applied ? false : 'run scripts/apply-feature-compare.mjs first';
test('server: all 158 features carry a category letter and name, in 20 categories', { skip }, () => {
  const list = C.featureList();
  assert.equal(list.length, 158);
  assert.ok(list.every((f) => /^[A-T]$/.test(f.cat) && f.category.length > 3), 'every feature has a category');
  assert.equal(new Set(list.map((f) => f.cat)).size, 20);
  assert.equal(list.find((f) => f.id === 1).cat, 'A');
});
test('page: features are grouped by category in A to T order, numbers ascending inside a category, counts 45/70/136/158', { skip }, async () => {
  const src = read('public/site/pricing.js');
  assert.match(src, /drawFeatures\(data, plans\)/); assert.match(src, /Search the features/); assert.match(src, /Included in /);
  assert.match(read('public/site/pricing.html'), /pricing\.js\?v=[a-z][0-9]-1/);
  const body = src.slice(src.indexOf('export function groupFeatures'), src.indexOf('const FC_STYLE')).replace(/export /g, '');
  const { groupFeatures, countIn } = new Function("const RANK = ['light','starter','elite','growth'];" + body + '; return { groupFeatures, countIn };')();
  const list = C.featureList(); const shuffled = list.slice().reverse();
  const groups = groupFeatures(shuffled);
  assert.deepEqual(groups.map((g) => g.code), 'ABCDEFGHIJKLMNOPQRST'.split(''));
  assert.equal(groups.reduce((n, g) => n + g.items.length, 0), 158);
  for (const g of groups) assert.deepEqual(g.items.map((f) => f.id), g.items.map((f) => f.id).sort((a, b) => a - b));
  assert.deepEqual(['light', 'starter', 'elite', 'growth'].map((p) => countIn(list, p)), [45, 70, 136, 158]);
  assert.equal(groupFeatures([{ id: 3, name: 'x', from: 'light' }])[0].name, 'Other features');
});
test('page: user text is placed as text, never as markup', { skip }, () => {
  const src = read('public/site/pricing.js'); const block = src.slice(src.indexOf('function drawFeatures'), src.indexOf("const CACHE ="));
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML/.test(block));
});
