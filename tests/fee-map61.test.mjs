import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r/g, '');
test('Fee structures look like Class-subject mapping: class list on the left, fees on the right, copy to classes', () => {
  const s = rd('public/fin-centre.mjs');
  assert.match(s, /class: 'fsx-list', role: 'tablist'/); assert.match(s, /'No fees yet'/); assert.match(s, /classes have fees for/);
  assert.match(s, /'Copy to classes'/); assert.match(s, /note: 'Copied from ' \+ className/); assert.match(s, /studentIds: \[\]/);
  assert.match(s, /You have changes that are not saved/);
  assert.doesNotMatch(s, /h\('label', \{ class: 'f' \}, 'Class', h\('select', \{ onchange: \(e\) => \{ classId = e\.target\.value/);
});
test('Batch 62: each fee is a tidy card with tick chips, Copy fees from, a live total and Save changes', () => {
  const s = rd('public/fin-centre.mjs');
  assert.match(s, /class: 'fsx-fee'/); assert.match(s, /class: 'fsx-flag'/); assert.match(s, /'Copy fees from…'/); assert.match(s, /'Save changes'/);
  assert.match(s, /const refresh = \(\) =>/); assert.match(s, /'\+ Add a fee'/); assert.match(s, /Add at least one fee first/);
});
test('Batch 64: per year, per quarter and per month boxes fill each other; Tuition Fee monthly is the starting row', () => {
  const s = rd('public/fin-centre.mjs');
  assert.match(s, /'Per year \(Rs\)'/); assert.match(s, /'Per quarter \(Rs\)'/); assert.match(s, /'Per month \(Rs\)'/);
  assert.match(s, /yr\.value = y \? String\(Math\.round\(y\)\)/); assert.match(s, /qt\.value = y \? String\(Math\.round\(y \/ 4\)\)/); assert.match(s, /mo\.value = y \? String\(Math\.round\(y \/ 12\)\)/);
  assert.match(s, /name: 'Tuition Fee', category: 'tuition', frequency: 'monthly', amountPaise: 0, dueDay: 10, starter: true/);
  assert.match(s, /Type the amount for /); assert.match(s, /_boxes: _b, starter: _s/);
});
test('Batch 65: the Tuition Fee is locked first, Monthly by default, never removed; two rows so the date stays in its box', () => {
  const s = rd('public/fin-centre.mjs');
  assert.match(s, /tui\.core = true/); assert.match(s, /disabled: !st\.canWrite \|\| hd\.core, 'aria-label': 'Fee name'/); assert.match(s, /st\.canWrite && !hd\.core \? h\('button', \{ class: 'b fsx-rm'/);
  assert.match(s, /\['once', 'annual'\]\.includes\(tui\.frequency \|\| 'once'\)\) \{ const y = /); assert.match(s, /class: 'fsx-row2'/); assert.match(s, /core: _c, \.\.\.x/);
});
