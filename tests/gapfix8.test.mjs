// Gap-fix batch 8: fingerprint machine import (126) and bus location (082). Plain rules, no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { parseLine, parsePunches, firstPunches, planImport, buildMap, invertMap, validClock,
  busState, busAgeText, busStateText, mapEmbedUrl, mapLink, driverLink, readDriverLink } from '../public/gapfix8.mjs';
const require = createRequire(import.meta.url);
const bus = require('../functions/bus.js');

test('126: one line from a machine file, in the usual layouts', () => {
  assert.deepEqual(parseLine('1\t2026-12-08 09:12:33\t0\t1\t0\t0'), { id: '1', date: '2026-12-08', time: '09:12' }, 'a typical .dat line');
  assert.deepEqual(parseLine('101,Ramesh,08/12/2026 9:05 PM'), { id: '101', date: '2026-12-08', time: '21:05' }, 'day/month/year with a name and 12-hour time');
  assert.deepEqual(parseLine('T07;2026-12-08T08:59:10'), { id: 'T07', date: '2026-12-08', time: '08:59' });
  assert.deepEqual(parseLine('55 2026/12/08 12:00 AM'), { id: '55', date: '2026-12-08', time: '00:00' });
  assert.deepEqual(parseLine('55 2026/12/08 12:30 PM'), { id: '55', date: '2026-12-08', time: '12:30' });
  assert.deepEqual(parseLine('7,8-12-2026,07:05'), { id: '7', date: '2026-12-08', time: '07:05' });
});

test('126: lines that cannot be read are refused, not guessed', () => {
  for (const bad of ['', '   ', 'Id,Name,Time', '1,2026-13-40,09:00', '1,2026-12-08', '2026-12-08 09:00', '1,2026-12-08 25:00', '1,2026-12-08 13:00 PM', '1,2026-02-30 09:00', null, undefined]) assert.equal(parseLine(bad), null, String(bad));
});

test('126: a file gives its punches and counts the lines it skipped', () => {
  const text = 'Id,Time\r\n101,2026-12-08 09:12\r\n\r\n101,2026-12-08 15:30\n102,2026-12-08 08:50\nnot a line\n';
  const r = parsePunches(text);
  assert.equal(r.rows.length, 3); assert.equal(r.skipped, 2);
  assert.deepEqual(parsePunches(null), { rows: [], skipped: 0 });
});

test('126: only the first punch of the day counts', () => {
  const rows = [{ id: '1', date: '2026-12-08', time: '15:00' }, { id: '1', date: '2026-12-08', time: '08:55' }, { id: '1', date: '2026-12-09', time: '09:30' }, { id: '2', date: '2026-12-08', time: '09:00' }];
  const first = firstPunches(rows);
  assert.equal(first.length, 3);
  assert.equal(first.find((r) => r.id === '1' && r.date === '2026-12-08').time, '08:55');
});

test('126: the plan marks present or late, skips known days and unknown numbers, and never marks absent', () => {
  const punches = parsePunches('101,2026-12-07 09:00\n101,2026-12-08 09:16\n102,2026-12-08 08:30\n999,2026-12-08 08:00\n102,2026-12-07 09:15\n103,2027-06-01 09:00\n').rows;
  const plan = planImport({ punches, map: { 101: 'uid-a', 102: 'uid-b', 103: 'uid-c' }, lateAfter: '09:15', existing: new Set(['2026-12-07_uid-b']), today: '2026-12-08' });
  assert.deepEqual(plan.records.map((r) => r.uid + ' ' + r.date + ' ' + r.status), ['uid-a 2026-12-07 present', 'uid-a 2026-12-08 late', 'uid-b 2026-12-08 present']);
  assert.equal(plan.skipped, 1); assert.deepEqual(plan.unknown, ['999']); assert.equal(plan.future, 1);
  assert.equal(plan.records.some((r) => r.status === 'absent'), false);
  assert.equal(planImport({ punches, map: {}, lateAfter: 'bad', existing: new Set(), today: '2026-12-08' }).late, '09:15', 'a bad late time falls back');
  assert.equal(planImport({ punches: parsePunches('1,2026-12-09 08:00').rows, map: { 1: 'u' }, lateAfter: '09:15', existing: new Set(), today: '2026-12-08' }).records.length, 1, 'tomorrow is allowed, like the rules');
});

test('126: machine numbers are checked before saving', () => {
  assert.deepEqual(buildMap([{ uid: 'a', number: ' 101 ' }, { uid: 'b', number: '' }, { uid: 'c', number: 'T-7' }]), { map: { 101: 'a', 'T-7': 'c' } });
  assert.match(buildMap([{ uid: 'a', number: '5' }, { uid: 'b', number: '5' }]).error, /used twice/);
  assert.ok(buildMap([{ uid: 'a', number: 'a b' }]).error); assert.ok(buildMap([{ uid: 'a', number: 'x'.repeat(21) }]).error);
  assert.deepEqual(invertMap({ 101: 'a' }), { a: '101' }); assert.deepEqual(invertMap(null), {});
  assert.equal(validClock('09:15'), true); assert.equal(validClock('9:15'), false); assert.equal(validClock('24:00'), false);
});

test('082: the server accepts only valid keys and positions', () => {
  const key = bus.newKey();
  assert.ok(key.length >= 30); assert.notEqual(key, bus.newKey());
  const hash = bus.hashKey(key);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.equal(bus.keyMatches(key, hash), true);
  assert.equal(bus.keyMatches(key + 'x', hash), false); assert.equal(bus.keyMatches('short', hash), false);
  assert.equal(bus.keyMatches(key, 'nothex'), false); assert.equal(bus.keyMatches(undefined, hash), false); assert.equal(bus.keyMatches(key, undefined), false);
  assert.equal(bus.keyMatches(hash, hash), false, 'the hash itself is not the key');
  assert.deepEqual(bus.validPing({ lat: 26.727123456, lng: 88.395311111, accuracy: 12.4, speed: 7.26 }), { ok: true, clean: { lat: 26.72712, lng: 88.39531, accuracy: 12, speed: 7.3 } });
  assert.deepEqual(bus.validPing({ lat: '26.7', lng: '88.3' }).clean, { lat: 26.7, lng: 88.3 });
  for (const bad of [null, {}, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: 'x', lng: 1 }, { lat: 0, lng: 0 }, { lat: true, lng: 1 }, { lat: null, lng: 1 }, { lat: '', lng: 1 }]) assert.equal(bus.validPing(bad).ok, false, JSON.stringify(bad));
  assert.equal('accuracy' in bus.validPing({ lat: 1, lng: 1, accuracy: -5 }).clean, false); assert.equal('speed' in bus.validPing({ lat: 1, lng: 1, speed: 500 }).clean, false);
  assert.equal(bus.idOk('north-1'), true); assert.equal(bus.idOk('../x'), false); assert.equal(bus.idOk(5), false); assert.equal(bus.idOk(''), false);
  assert.equal(bus.tooSoon(1000, 2000), true); assert.equal(bus.tooSoon(1000, 5001), false); assert.equal(bus.tooSoon(undefined, 5000), false); assert.equal(bus.tooSoon(9000, 1000), false);
});

test('082: live, recent and off use the time of the last position', () => {
  const now = 1_800_000_000_000; const loc = (ageMs, sharing = true) => ({ lat: 26.7, lng: 88.3, atMs: now - ageMs, sharing });
  assert.equal(busState(loc(30_000), now), 'live'); assert.equal(busState(loc(119_000), now), 'live');
  assert.equal(busState(loc(5 * 60_000), now), 'recent'); assert.equal(busState(loc(16 * 60_000), now), 'off');
  assert.equal(busState(loc(10_000, false), now), 'off', 'a stopped bus is never shown as live');
  assert.equal(busState(null, now), 'off'); assert.equal(busState({ lat: 1, lng: 1 }, now), 'off');
  assert.equal(busAgeText(loc(20_000), now), 'Updated 20 seconds ago.'); assert.equal(busAgeText(loc(60_000), now), 'Updated 1 minute ago.');
  assert.equal(busAgeText(loc(5 * 60_000), now), 'Updated 5 minutes ago.'); assert.equal(busAgeText(loc(3 * 3600_000), now), 'Last seen 3 hours ago.'); assert.equal(busAgeText(null, now), 'No position yet.');
  assert.equal(busStateText('live'), 'On the way (live)'); assert.equal(busStateText('off'), 'Not sharing right now');
});

test('082: map links use OpenStreetMap only, and the driver key stays out of the address sent to the server', () => {
  assert.match(mapEmbedUrl(26.7271, 88.3953), /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=88\.38930,26\.72310,88\.40130,26\.73110&layer=mapnik&marker=26\.7271,88\.3953$/);
  assert.equal(mapLink(26.7271, 88.3953), 'https://www.openstreetmap.org/?mlat=26.7271&mlon=88.3953#map=16/26.7271/88.3953');
  assert.match(mapEmbedUrl('x', 'y'), /^https:\/\/www\.openstreetmap\.org\//, 'a bad number cannot make an odd address');
  const url = driverLink('https://azizschoolmanagementsystem.com', 'abcd-school', 'r1', 'K'.repeat(32));
  assert.equal(url, 'https://azizschoolmanagementsystem.com/track.html?school=abcd-school&route=r1#key=' + 'K'.repeat(32));
  const u = new URL(url); assert.equal(u.search.includes('key'), false); assert.ok(u.hash.includes('key='));
  assert.deepEqual(readDriverLink(u.search, u.hash), { school: 'abcd-school', route: 'r1', key: 'K'.repeat(32) });
  assert.equal(readDriverLink('?school=abcd&route=r1', ''), null); assert.equal(readDriverLink('?school=../x&route=r1', '#key=' + 'K'.repeat(32)), null);
  assert.equal(readDriverLink('', '#key=short'), null);
});

test('wiring: screens, driver page, rules, server and version tags are in place', () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const js = read('../public/sign-in.mjs'); const html = read('../public/index.html'); const rules = read('../firestore.rules'); const fn = read('../functions/index.js'); const track = read('../public/track.mjs'); const trackHtml = read('../public/track.html');
  for (const id of ['biometric-import', 'biometric-map-form', 'biometric-map-body', 'biometric-late', 'biometric-file', 'biometric-preview', 'biometric-apply', 'biometric-status', 'bus-tracking', 'bus-list', 'bus-status', 'portal-bus', 'portal-bus-status', 'portal-bus-view']) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(js.includes("from './gapfix8.mjs?v=gf8-1'") && js.includes('await loadBiometricSetup(request);') && js.includes('loadBusTracking(request);') && js.includes('loadPortalBus(tools, request, studentId);'));
  assert.equal((html.match(/sign-in\.mjs\?v=batch-142/g) || []).length, 2);
  assert.ok(rules.includes('match /busLocations/{routeId}') && rules.includes('match /settings/biometric'));
  assert.equal(/match \/busKeys/.test(rules), false, 'the key hashes have no rule, so nobody can read them');
  for (const name of ['busKeyCreate', 'busPing', 'busStop']) assert.match(fn, new RegExp('exports\\.' + name + ' = '), name);
  const block = fn.slice(fn.indexOf('// ---- Batch 8: bus location'), fn.indexOf('// Mark 1, batch B9 (SA-161'));
  assert.match(block, /keyMatches\(d\.key/); assert.match(block, /requireOwner\(request\)/); assert.equal(/\.key\b[^;]*logger|logger[^;]*\.key\b/.test(block), false, 'the key is never logged');
  assert.equal(/busKeys[^;]*get\(\)[^;]*return \{[^}]*hash/.test(block), false, 'the hash is never returned');
  assert.ok(track.includes("'busPing'") && track.includes("'busStop'") && track.includes('wakeLock') && track.includes('readDriverLink'));
  assert.ok(trackHtml.includes('track.mjs?v=gf8-1') && trackHtml.includes('noindex'));
});
