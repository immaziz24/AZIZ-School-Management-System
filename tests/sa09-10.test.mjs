// Access Control PDF 05, SA-M05 (ACC156-ACC165): the resolver, the public policy view, the enforcement modes and the wiring. The server flow,
// the end-to-end scenario and the dry-run are in sa09-10-callables.emulator.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const R = require('../functions/acc-release.js'); const C = require('../functions/acc-catalogue.js');
const r = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const school = (o = {}) => ({ id: 'abcd-school', pp: {}, pa: null, fp: {}, rp: {}, ...o });

test('ACC157 the resolver: a role gets only its own screens; the owner\'s switches and per-teacher overrides are obeyed; Light has no family screens', () => {
  const ctx = (role, o = {}) => ({ type: 'school', institutionId: 'abcd-school', role, uid: 'u1', gate: 'starter', school: school(o.school), nowMs: 0, ...o });
  const live = { policy: undefined, exceptions: [], global: {} };
  const own = R.resolve(ctx('owner'), live); assert.ok(own['school.owner.homework-owner'] && !own['school.owner.pushlog']);
  const tea = R.resolve(ctx('teacher'), live); assert.ok(Object.keys(tea).every((k) => k.startsWith('school.teacher.')));
  const hw = C.lookup('school.teacher.teacher-homework').key;
  assert.ok(!R.resolve(ctx('teacher', { school: { rp: { teacher: { [hw]: false } } } }), live)['school.teacher.teacher-homework'], 'owner switched it off for all teachers');
  assert.ok(R.resolve(ctx('teacher', { school: { rp: { teacher: { [hw]: false }, byTeacher: { u1: { [hw]: true } } } } }), live)['school.teacher.teacher-homework'], 'but on for this one teacher');
  const stuLight = R.resolve(ctx('student', { gate: 'light' }), live); assert.deepEqual(Object.keys(stuLight).filter((k) => !C.lookup(k).mandatory), []);
  const block = R.resolve(ctx('owner'), { ...live, global: { 'school.owner.homework-owner': { state: 'maintenance' } } }); assert.deepEqual(block['school.owner.homework-owner'], ['view', 'print', 'export'].filter((a) => C.lookup('school.owner.homework-owner').actions.includes(a)));
  assert.deepEqual(R.diffOf({ a: ['view'] }, { a: ['view', 'edit'], b: ['view'] }), { gains: ['a:edit', 'b:view'], losses: [] });
});

test('ACC156 the public view: nothing until enforcement is on; then labels and plans only; never drafts, exceptions, schools or people', () => {
  assert.deepEqual(R.publicPolicyView('off', null), { revision: 0, enforced: false }); assert.deepEqual(R.publicPolicyView('shadow', null), { revision: 0, enforced: false });
  const v = R.publicPolicyView('on', { revision: 3, features: { 'school.owner.pushlog': { minPlan: 'starter' } } });
  assert.equal(v.revision, 3); assert.equal(v.screens.find((x) => x.label === C.lookup('school.owner.pushlog').label).minPlan, 'starter');
  for (const x of v.screens) assert.deepEqual(Object.keys(x), ['label', 'minPlan']); assert.ok(!v.screens.some((x) => C.catalogue().entries.find((e) => e.label === x.label && e.protected)), 'no protected screens');
});

test('ACC159/ACC164 modes and clients: off, shadow, on; "on" cannot be set from the Release tab; old clients update', () => {
  assert.deepEqual(R.MODES, ['off', 'shadow', 'on']); assert.deepEqual(R.MIN_CLIENT, { web: 1, android: 1 });
  const src = r('functions/acc-release.js');
  assert.match(src, /if \(m === 'on'\) throw fail\('failed-precondition', 'Switching enforcement on is the release step and needs the owner\\'s approval/);
  assert.match(src, /return MODES\.includes\(v\) \? v : 'off'; \} \/\/ unknown = off/); assert.match(src, /if \(ping && mode0 === 'off' && !Object\.keys\(sec\)\.length\) return \{ mode: 'off', blocks: \[\]/);
  assert.match(src, /serverChecksEveryRequest: true/);
});

test('ACC157/ACC165 wiring: school and coaching apps ask in the background; the Release tab; public plans carry the stamp; docs and tracker', () => {
  assert.match(r('public/sign-in.mjs'), /import\('\.\/acc-client\.mjs\?v=sa09-2'\)\.then\(async \(m\) => \{ await m\.accPing\(academic\.schoolRef && academic\.schoolRef\.id\); m\.accApply\(document\); \}\)/);
  assert.match(r('public/institution.mjs'), /import\('\.\/acc-client\.mjs\?v=sa09-2'\)\.then\(async \(m\) => \{ await m\.accPing\(inst\.tenantId\); if \(m\.accActive\(\)\) \{ ACC = m; render\(\); \} \}\)/, 'coaching too (a mini school)');
  assert.match(r('public/index.html'), /sign-in\.mjs\?v=batch-201-sa09/); assert.match(r('public/institution.html'), /institution\.mjs\?v=tc-123-sa09/);
  const cl = r('public/acc-client.mjs'); assert.match(cl, /catch \{ return null; \} \/\/ never blocks the app/); assert.match(cl, /last\.mode === 'on' \? last\.features : null/);
  const ui = r('public/acc-release-admin.mjs'); assert.doesNotMatch(ui, /innerHTML|'on'\)/); for (const b of ui.match(/h\('button', \{[^}]*\}/g)) assert.match(b, /class: 'btn/, b);
  assert.match(r('public/acc-catalogue-admin.mjs'), /\['release', 'Release'\]\]/);
  const ix = r('functions/index.js'); assert.match(ix, /exports\.accEffective = onCall/); assert.match(ix, /exports\.adminAccRelease = onCall/); assert.match(ix, /policy: require\('\.\/acc-release'\)\.publicPolicyView\(mode/);
  assert.match(r('.htaccess'), /acc-release-admin\\\.mjs\|acc-client\\\.mjs/);
  const tr = r('docs/access-control/tracker.md'); for (let i = 116; i <= 165; i++) assert.match(tr, new RegExp('\\| ACC' + i + ' \\|'), 'ACC' + i);
  assert.doesNotMatch(tr.split('\n').filter((l) => /\| ACC1(1[6-9]|[2-5]\d|6[0-5]) \|/.test(l)).join('\n'), /\| Completed \|/, 'nothing marked Completed before the owner accepts');
  assert.ok(r('docs/access-control/sa09-10.md').includes('Remaining for the owner'));
});
