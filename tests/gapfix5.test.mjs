// Gap-fix batch 5 unit tests: selfie movement check (131) and custom domain steps (067).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { frameDifference, motionScore, livenessVerdict, greyFrame, livenessNote, MOTION_THRESHOLD } from '../public/gapfix5.mjs';

const flat = (v) => new Array(1024).fill(v);
// A frame with small steady noise on top of a base brightness. Real cameras always have some.
const noisy = (base, amp, seed) => Array.from({ length: 1024 }, (_, i) => base + ((i * 7 + seed * 13) % (amp * 2 + 1)) - amp);

test('131: identical frames score zero and very different frames score high', () => {
  assert.equal(frameDifference(flat(100), flat(100)), 0);
  assert.ok(frameDifference(flat(0), flat(255)) === 1);
  assert.equal(frameDifference(flat(10), [1, 2]), 0, 'different sizes are not compared');
  assert.equal(frameDifference(null, flat(1)), 0);
  assert.equal(motionScore([flat(100), flat(100), flat(100)]), 0);
  assert.equal(motionScore([flat(100)]), 0);
  assert.equal(motionScore('x'), 0);
});

test('131: a person who moves scores above the line, and a still picture scores under it', () => {
  const still = [noisy(120, 1, 1), noisy(120, 1, 2), noisy(120, 1, 3), noisy(120, 1, 4), noisy(120, 1, 5), noisy(120, 1, 6)];
  const moving = [flat(100), flat(130), flat(105), flat(140), flat(110), flat(135)];
  assert.ok(motionScore(still) < MOTION_THRESHOLD, 'still ' + motionScore(still));
  assert.ok(motionScore(moving) >= MOTION_THRESHOLD, 'moving ' + motionScore(moving));
  assert.equal(livenessVerdict(motionScore(still)), 'still');
  assert.equal(livenessVerdict(motionScore(moving)), 'moved');
  assert.ok(Number.isInteger(motionScore(moving)) && motionScore(moving) <= 100);
  assert.equal(motionScore([flat(0), flat(255), flat(0)]), 100, 'capped at 100');
});

test('131: the verdict and the owner note read plainly, and a missing check is stated, not hidden', () => {
  assert.equal(livenessVerdict(MOTION_THRESHOLD), 'moved');
  assert.equal(livenessVerdict(MOTION_THRESHOLD - 1), 'still');
  assert.equal(livenessVerdict(undefined), 'still');
  assert.match(livenessNote('moved'), /Movement seen/);
  assert.match(livenessNote('still'), /photo of a photo/);
  assert.match(livenessNote(undefined), /No movement check was recorded/);
  assert.deepEqual(greyFrame([255, 255, 255, 255, 0, 0, 0, 255]), [255, 0]);
});

// Pulls the domain code out of the server file and runs it on its own.
const idx = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const bases = idx.match(/const DM_BASES = [^;]+;/)[0];
const publicIp = idx.slice(idx.indexOf('function dmIsPublicIp'), idx.indexOf('const dmTrim'));
const instr = idx.slice(idx.indexOf('const DM_SECOND_LEVEL'), idx.indexOf('exports.getDomainInstructions'));
const { dmInstructions } = new Function(bases + '\n' + publicIp + '\n' + instr + '\nreturn { dmInstructions };')();

test('067: a main address gets A records, and each address is used once', () => {
  const r = dmInstructions('school.in', ['82.29.1.5', '82.29.1.4', '82.29.1.5']);
  assert.equal(r.kind, 'apex');
  assert.deepEqual(r.records, [{ type: 'A', host: '@', value: '82.29.1.4' }, { type: 'A', host: '@', value: '82.29.1.5' }]);
  assert.match(r.steps[1], /A @ -> 82\.29\.1\.4; A @ -> 82\.29\.1\.5/);
  assert.equal(dmInstructions('school.co.in', ['82.29.1.4']).kind, 'apex', 'co.in is still a main address');
});

test('067: a subdomain gets one CNAME to the platform address', () => {
  const r = dmInstructions('portal.school.in', ['82.29.1.4']);
  assert.equal(r.kind, 'subdomain');
  assert.deepEqual(r.records, [{ type: 'CNAME', host: 'portal', value: 'azizschoolmanagementsystem.com' }]);
  assert.match(r.steps[1], /CNAME portal -> azizschoolmanagementsystem\.com/);
  assert.equal(dmInstructions('www.school.co.in', []).records[0].host, 'www');
});

test('067: private or missing addresses are never handed out, and the steps say so when there is none', () => {
  const r = dmInstructions('school.in', ['10.0.0.1', '192.168.1.1', '127.0.0.1']);
  assert.deepEqual(r.records, []);
  assert.match(r.steps[1], /Ask support/);
  assert.equal(dmInstructions('school.in', undefined).records.length, 0);
});

test('067 and 131: wiring - the owner function, the button, the selfie code and the rules are all in place', () => {
  assert.match(idx, /exports\.getDomainInstructions = onCall[\s\S]{0,200}await requireOwner\(request\)/);
  assert.ok(idx.includes("That address belongs to the platform"), 'the platform\'s own addresses are refused');
  const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const id of ['domain-help', 'domain-help-status', 'domain-help-list']) assert.ok(page.includes('id="' + id + '"'), id);
  assert.ok(page.includes('platform.mjs?v=batch-115-activate'));
  assert.ok(!page.includes('platform.mjs?v=batch-95'), 'no old tag left');
  const plat = readFileSync(new URL('../public/platform.mjs', import.meta.url), 'utf8');
  assert.ok(plat.includes("'getDomainInstructions'"));
  assert.ok(!/innerHTML/.test(plat.slice(plat.indexOf('async function showDomainSteps'), plat.indexOf('async function loadData'))), 'server text is shown as plain text');
  const js = readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
  assert.ok(js.includes("from './gapfix5.mjs?v=gf5-1'"));
  assert.ok(js.includes('motion: taken.motion, liveness: taken.liveness'));
  assert.ok(js.includes('livenessNote(photo.data().liveness)'));
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes("keysOnly(['staffUid', 'date', 'kind', 'photo', 'at', 'motion', 'liveness'])"));
  const fc = readFileSync(new URL('../public/firebase-client.mjs', import.meta.url), 'utf8');
  assert.ok(fc.includes("const APP_CHECK_SITE_KEY ="), 'App Check code is ready for the site key');
});
