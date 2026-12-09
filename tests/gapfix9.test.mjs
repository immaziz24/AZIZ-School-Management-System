// Gap-fix batch 9: face check for the check-in selfie (131). Plain rules, no network, no camera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { faceDistance, faceVerdict, faceVerdictText, cleanRefs, compareWith, MATCH_MAX, UNSURE_MAX } from '../public/gapfix9.mjs';

const face = (shift = 0) => Array.from({ length: 128 }, (_, i) => (i % 7) / 10 + shift);

test('131: distance is zero for the same face and grows as faces differ', () => {
  assert.equal(faceDistance(face(), face()), 0);
  const near = faceDistance(face(), face(0.01)); const far = faceDistance(face(), face(0.1));
  assert.ok(near > 0 && far > near);
  assert.ok(Math.abs(near - Math.sqrt(128) * 0.01) < 1e-9);
});

test('131: bad measurements give no distance', () => {
  for (const [a, b] of [[null, face()], [face(), undefined], [[1, 2], [1, 2]], [face(), face().slice(1)], [face(), face().map((v, i) => (i === 3 ? NaN : v))], [face(), face().map((v, i) => (i === 3 ? 'x' : v))]]) assert.equal(faceDistance(a, b), null);
});

test('131: the verdict follows the thresholds and never guesses on bad input', () => {
  assert.equal(faceVerdict(0), 'match'); assert.equal(faceVerdict(MATCH_MAX), 'match');
  assert.equal(faceVerdict(MATCH_MAX + 0.01), 'unsure'); assert.equal(faceVerdict(UNSURE_MAX), 'unsure');
  assert.equal(faceVerdict(UNSURE_MAX + 0.01), 'different');
  for (const bad of [null, undefined, NaN, -1, 'x', Infinity]) assert.equal(faceVerdict(bad), 'unavailable');
});

test('131: every verdict has plain wording and the warning ones say to look closely', () => {
  for (const v of ['match', 'unsure', 'different', 'noface', 'manyfaces', 'unavailable', 'noreference']) assert.ok(faceVerdictText(v).length > 20, v);
  assert.match(faceVerdictText('different'), /Look closely/); assert.match(faceVerdictText('nonsense'), /could not run/);
});

test('131: reference choices keep only well-formed pairs', () => {
  assert.deepEqual(cleanRefs({ t1: '2026-12-08_t1_in', t2: 'bad', '': '2026-12-08_x_in', t3: 5, t4: '2026-12-08_t4_out' }), { t1: '2026-12-08_t1_in', t4: '2026-12-08_t4_out' });
  assert.deepEqual(cleanRefs(null), {}); assert.deepEqual(cleanRefs('x'), {});
});

test('131: comparing two pictures handles a match, a stranger, no face, many faces and a failed loader', async () => {
  const pick = (map) => async (p) => map[p];
  const ok = (shift) => ({ status: 'ok', descriptor: face(shift) });
  assert.equal((await compareWith(pick({ a: ok(0), b: ok(0.005) }), 'a', 'b')).verdict, 'match');
  assert.equal((await compareWith(pick({ a: ok(0), b: ok(0.1) }), 'a', 'b')).verdict, 'different');
  assert.equal((await compareWith(pick({ a: { status: 'none' }, b: ok(0) }), 'a', 'b')).verdict, 'noface');
  assert.equal((await compareWith(pick({ a: ok(0), b: { status: 'many' } }), 'a', 'b')).verdict, 'manyfaces');
  assert.deepEqual(await compareWith(async () => { throw new Error('offline'); }, 'a', 'b'), { verdict: 'unavailable', distance: null });
});

test('wiring: the review screen, the rule and the version tags are in place', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const js = read('../public/sign-in.mjs'); const html = read('../public/index.html'); const rules = read('../firestore.rules'); const lib = read('../public/gapfix9.mjs');
  assert.ok(js.includes("from './gapfix9.mjs?v=gf9-1'") && js.includes('showFaceCheck(tools, found.id, uid, url,'));
  assert.equal((html.match(/sign-in\.mjs\?v=batch-142/g) || []).length, 2);
  assert.ok(rules.includes('match /settings/faceRefs'));
  assert.ok(lib.includes('@vladmandic/face-api@1.7.15') && !lib.includes('setDoc'), 'the checker is a pinned version and the module saves nothing itself');
  assert.ok(js.includes('if (!viewOnly) showFaceCheck'), 'only the owner sees the face check');
});
