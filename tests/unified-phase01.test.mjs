import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { workspaceTarget, decideRedirect, memoryRecord, restoreHash, signOutSeen, idlePlan, cleanPath } from '../public/session-logic.mjs';
const NOW = 1_800_000_000_000; const fresh = (p, h = '') => ({ p, h, at: NOW - 1000 });
test('001/002/003: a signed-in visitor on / or /signin goes to the saved workspace, otherwise /app', () => {
  assert.deepEqual(decideRedirect({ path: '/', signedIn: true, saved: null, now: NOW }), { go: true, to: '/app' });
  assert.deepEqual(decideRedirect({ path: '/signin', signedIn: true, saved: fresh('/admin', '#/gst'), now: NOW }), { go: true, to: '/admin#/gst' });
  assert.deepEqual(decideRedirect({ path: '/', signedIn: true, saved: fresh('/coaching'), now: NOW }), { go: true, to: '/coaching' });
  assert.equal(decideRedirect({ path: '/', signedIn: false, saved: fresh('/admin'), now: NOW }).go, false);
});
test('002: pricing and other public pages are never redirected', () => {
  for (const p of ['/pricing', '/features', '/security', '/about', '/contact', '/register', '/school']) assert.equal(decideRedirect({ path: p, signedIn: true, saved: fresh('/admin'), now: NOW }).go, false, p);
});
test('002: ?public, #public and a link from a dashboard keep the home page open', () => {
  assert.equal(decideRedirect({ path: '/', search: '?public=1', signedIn: true, now: NOW }).go, false);
  assert.equal(decideRedirect({ path: '/', hash: '#public', signedIn: true, now: NOW }).go, false);
  assert.equal(decideRedirect({ path: '/', referrer: 'https://x.com/admin#/dashboard', origin: 'https://x.com', signedIn: true, now: NOW }).go, false);
  assert.equal(decideRedirect({ path: '/', referrer: 'https://google.com/', origin: 'https://x.com', signedIn: true, now: NOW }).go, true);
  assert.equal(decideRedirect({ path: '/', referrer: 'not a url', origin: 'https://x.com', signedIn: true, now: NOW }).go, true);
});
test('009: only known dashboards and safe routes are remembered; old or odd memory falls back to /app', () => {
  assert.equal(memoryRecord('/pricing', ''), null); assert.equal(memoryRecord('/admin/', '#/gst', NOW).p, '/admin');
  assert.equal(memoryRecord('/admin', '#/x"><script>', NOW).h, ''); assert.equal(memoryRecord('/app', '#signup', NOW).h, '');
  assert.equal(workspaceTarget({ p: '/admin', h: '#/gst', at: NOW - 31 * 86400000 }, NOW), '/app');
  assert.equal(workspaceTarget({ p: '/evil', h: '', at: NOW }, NOW), '/app'); assert.equal(workspaceTarget({ p: 'https://evil.com', at: NOW }, NOW), '/app');
  assert.equal(workspaceTarget(null, NOW), '/app'); assert.equal(workspaceTarget('x', NOW), '/app');
});
test('009: a dashboard opened with no page goes back to the last page; an explicit page is never overwritten', () => {
  assert.equal(restoreHash({ path: '/admin', hash: '', saved: fresh('/admin', '#/gst'), now: NOW }), '#/gst');
  assert.equal(restoreHash({ path: '/admin', hash: '#/access', saved: fresh('/admin', '#/gst'), now: NOW }), '');
  assert.equal(restoreHash({ path: '/tuition', hash: '', saved: fresh('/admin', '#/gst'), now: NOW }), '');
  assert.equal(restoreHash({ path: '/app', hash: '', saved: fresh('/app', '#signup'), now: NOW }), '');
});
test('004/005: only a change from signed in to signed out counts', () => {
  assert.equal(signOutSeen(true, false), true); assert.equal(signOutSeen(undefined, false), false); assert.equal(signOutSeen(false, false), false); assert.equal(signOutSeen(true, true), false);
});
test('008: idle plan is off by default and warns two minutes early', () => {
  assert.equal(idlePlan(0, 9e9), 'off'); assert.equal(idlePlan(30, 10 * 60000), 'ok'); assert.equal(idlePlan(30, 28 * 60000), 'warn'); assert.equal(idlePlan(30, 30 * 60000), 'sign-out');
});
test('cleanPath', () => { assert.equal(cleanPath('/admin/?a=1#x'), '/admin'); assert.equal(cleanPath(''), '/'); assert.equal(cleanPath('/'), '/'); });
test('files: the four modules exist, are whitelisted, and the guard is off for idle by default', () => {
  for (const f of ['session-logic', 'session-core', 'auth-bridge', 'session-guard']) { assert.ok(fs.existsSync(new URL('../public/' + f + '.mjs', import.meta.url)), f); }
  const g = fs.readFileSync(new URL('../public/session-guard.mjs', import.meta.url), 'utf8'); assert.match(g, /const IDLE_MINUTES = 0;/);
  const b = fs.readFileSync(new URL('../public/auth-bridge.mjs', import.meta.url), 'utf8'); assert.match(b, /location\.replace\(d\.to\)/); assert.match(b, /pageshow/);
  assert.ok(!/innerHTML/.test(g + b), 'no innerHTML');
  const ht = new URL('../.htaccess', import.meta.url); if (fs.existsSync(ht)) { const t = fs.readFileSync(ht, 'utf8'); for (const f of ['session-logic', 'session-core', 'auth-bridge', 'session-guard']) assert.match(t, new RegExp(f + '\\\\\\.mjs'), f + ' in .htaccess'); }
});
test('007: signed-in visitors do not see Registration or Start free trial in the top bar', () => {
  const b = fs.readFileSync(new URL('../public/auth-bridge.mjs', import.meta.url), 'utf8');
  assert.match(b, /\.links a\[href="\/register"\]/); assert.match(b, /azizHid/);
});
