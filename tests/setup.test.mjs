// Pricing roadmap, Phase 06: setup packages, project steps and support deadlines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const S = require('../functions/setup.js');
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const DAY = '2026-12-09';

const run = (project, steps) => steps.reduce((p, [action, data]) => { const out = S.change(p, action, data, DAY); assert.equal(out.error, undefined, action + ': ' + out.error); return out.project; }, project);
const SCOPE = { records: '300', revisions: '2', goLiveBy: '2027-01-15', agreedWith: 'Principal' };

test('setup: training is 1, 2, 3, 4 sessions and each package includes the one below', () => {
  const ids = ['light', 'starter', 'elite', 'growth'];
  assert.deepEqual(ids.map((i) => S.PACKAGES[i].training), [1, 2, 3, 4]);
  const keys = ids.map((i) => S.PACKAGES[i].deliverables.map(([k]) => k));
  keys.slice(1).forEach((k, i) => assert.ok(keys[i].every((x) => k.includes(x))));
  assert.ok(keys[2].includes('readiness') && !keys[1].includes('readiness')); assert.ok(keys[3].includes('rollout') && !keys[2].includes('rollout'));
});

test('setup: no fee, item or training before the scope is signed off, and steps go in order', () => {
  const p = S.newProject('light', DAY);
  assert.match(S.change(p, 'fee', { amount: 3999 }, DAY).error, /before the setup fee/);
  assert.match(S.change(p, 'deliverable', { key: 'branding', done: true }, DAY).error, /scope/);
  assert.match(S.change(p, 'training', {}, DAY).error, /scope/);
  assert.match(S.change(p, 'scope', SCOPE, DAY).error, /discovery/);
  assert.match(S.change(p, 'stage', { id: 'golive' }, DAY).error, /order/);
  const q = run(p, [['stage', { id: 'discovery' }]]);
  assert.match(S.change(q, 'scope', { ...SCOPE, goLiveBy: '2026-01-01' }, DAY).error, /go-live date/);
  assert.match(S.change(q, 'scope', { ...SCOPE, records: '' }, DAY).error, /records/);
});

test('setup: a school reaches go-live only with every item, every session and a named acceptance', () => {
  let p = run(S.newProject('light', DAY), [['stage', { id: 'discovery' }], ['scope', SCOPE], ['fee', { amount: '3999' }], ['stage', { id: 'configuration' }], ['stage', { id: 'validation' }]]);
  assert.match(S.change(p, 'stage', { id: 'training' }, DAY).error, /training sessions/);
  p = run(p, [['training', { on: DAY }], ['stage', { id: 'training' }]]);
  assert.match(S.change(p, 'training', {}, DAY).error, /All 1/);
  assert.match(S.change(p, 'stage', { id: 'acceptance', note: 'Principal' }, DAY).error, /every item/);
  p = run(p, S.PACKAGES.light.deliverables.map(([key]) => ['deliverable', { key, done: true }]));
  assert.match(S.change(p, 'stage', { id: 'acceptance' }, DAY).error, /who/);
  p = run(p, [['stage', { id: 'acceptance', note: 'Principal' }], ['stage', { id: 'golive' }]]);
  assert.equal(S.nextStage(p), ''); assert.match(S.change(p, 'fee', { amount: 1 }, DAY).error, /already live/);
  assert.equal(run(p, [['reopen']]).stages.golive, undefined);
});

test('setup: the scope is fixed once the fee is recorded', () => {
  const p = run(S.newProject('elite', DAY), [['stage', { id: 'discovery' }], ['scope', SCOPE], ['fee', { amount: '19999' }]]);
  assert.match(S.change(p, 'scope', SCOPE, DAY).error, /fixed/); assert.match(S.change(p, 'reopen', {}, DAY).error, /fixed/);
});

test('support: first reply is due the next business day, and Priority and Premium go first', () => {
  assert.equal(S.nextBusinessDay('2026-12-09'), '2026-12-10');
  assert.equal(S.nextBusinessDay('2026-12-12'), '2026-12-14'); // Saturday to Monday
  assert.deepEqual(['light', 'starter', 'elite', 'growth', 'trial'].map((p) => S.ticketDeadline(p, '2026-12-09', DAY).priority), ['normal', 'normal', 'high', 'high', 'normal']);
  assert.equal(S.ticketDeadline('light', 'bad', DAY).dueOn, '2026-12-10');
});

test('setup: wired up, and only the server can reach the projects', () => {
  const src = read('functions/index.js');
  for (const name of ['adminSetupList', 'adminSetupGet', 'adminSetupSave', 'ticketDeadline']) assert.ok(src.includes('exports.' + name + ' ='), name);
  assert.doesNotMatch(read('firestore.rules'), /setupProjects/);
  assert.match(read('public/admin.mjs'), /setup-admin\.mjs/); assert.match(read('public/admin.html'), /#\/setup/); assert.match(read('.htaccess'), /setup-admin\\\.mjs/);
  assert.doesNotMatch(read('public/setup-admin.mjs'), /innerHTML|insertAdjacentHTML|prompt\(/);
});
