import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import { createRequire } from 'node:module';
import { sessionState, rememberUntil, kindFromClaims, stricter, policyFor } from '../public/session-policy-logic.mjs';
const require = createRequire(import.meta.url); const { makeAuthSessions } = require('../functions/authsessions.js');
class HttpsError extends Error { constructor(c, m) { super(m); this.code = c; } }
const H = 3600000, M = 60000, t0 = 1e12;
test('WA005 remember me: off by default; a remembered sign-in survives a browser restart; privileged roles get a shorter limit; the super admin none', () => {
  assert.equal(sessionState({ now: t0 + H, kind: 'standard', remember: null, live: false, start: t0, lastActive: t0 + H }), 'restart');
  const rem = { until: rememberUntil(t0, 'standard') }; assert.equal(sessionState({ now: t0 + 5 * 86400000, kind: 'standard', remember: rem, live: false, start: t0, lastActive: t0 + 5 * 86400000 }), 'ok');
  assert.equal(sessionState({ now: t0 + 31 * 86400000, kind: 'standard', remember: rem, live: true, start: t0, lastActive: t0 + 31 * 86400000 }), 'expired');
  assert.equal(policyFor('privileged').rememberDays, 7); assert.equal(rememberUntil(t0, 'superadmin'), 0);
  assert.equal(sessionState({ now: t0 + H, kind: 'superadmin', remember: { until: t0 + 1e10 }, live: false, start: t0, lastActive: t0 + H }), 'restart');
});
test('WA007 idle lock is 15 min for privileged and 30 for standard, with a warning; absolute expiry applies', () => {
  const s = (kind, idleMin, over = {}) => sessionState({ now: t0 + 60 * M, kind, remember: null, live: true, start: t0, lastActive: t0 + 60 * M - idleMin * M, ...over });
  assert.equal(s('privileged', 10), 'ok'); assert.equal(s('privileged', 14), 'warn'); assert.equal(s('privileged', 16), 'idle');
  assert.equal(s('standard', 20), 'ok'); assert.equal(s('standard', 29), 'warn'); assert.equal(s('standard', 31), 'idle');
  assert.equal(sessionState({ now: t0 + 13 * H, kind: 'standard', remember: null, live: true, start: t0, lastActive: t0 + 13 * H }), 'expired');
  assert.equal(stricter('standard', 'privileged'), 'privileged'); assert.equal(kindFromClaims({ role: 'owner' }), 'privileged'); assert.equal(kindFromClaims({}), 'standard');
});
function fake() { const store = new Map(); const snap = (p) => ({ exists: store.has(p), data: () => store.get(p), ref: ref(p) }); const ref = (p) => ({ get: async () => snap(p), set: async (d) => { store.set(p, { ...d }); }, update: async (d) => { Object.assign(store.get(p), d); } });
  return { store, db: { doc: ref, collection: (c) => ({ where: (a, op, v) => ({ get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(c + '/') && store.get(p)[a] === v).map(snap) }) }) }) } }; }
test('WA008 device list, revoke one device, sign out everywhere; strangers cannot touch your devices', async () => {
  const f = fake(); let revoked = null; const api = makeAuthSessions({ db: f.db, HttpsError, revokeTokens: async (u) => { revoked = u; } }); const me = { uid: 'u1' }, other = { uid: 'u2' }; const A = 'a'.repeat(20), B = 'b'.repeat(20);
  assert.equal((await api.ping({ auth: me, deviceId: A, label: 'Chrome on Windows', now: 1 })).revoked, false); await api.ping({ auth: me, deviceId: B, label: 'Edge on <script>', now: 2 });
  assert.equal((await api.list({ auth: me })).devices.length, 2); assert.equal((await api.list({ auth: other })).devices.length, 0); assert.ok(!(await api.list({ auth: me })).devices.some((d) => /</.test(d.label)));
  await assert.rejects(() => api.revoke({ auth: other, deviceId: A }), /Not found/); await api.revoke({ auth: me, deviceId: A });
  assert.equal((await api.ping({ auth: me, deviceId: A, now: 99999999 })).revoked, true); assert.equal((await api.ping({ auth: me, deviceId: B, now: 99999999 })).revoked, false);
  await api.everywhere({ auth: me }); assert.equal(revoked, 'u1'); assert.equal((await api.ping({ auth: me, deviceId: B, now: 99999999 })).revoked, true);
  await assert.rejects(() => api.list({ auth: null }), /Sign in/); await assert.rejects(() => api.ping({ auth: me, deviceId: 'x' }), /Not allowed/);
});
test('WA005-WA008 wiring: pages start the policy, show the tick box, and the pages use no pop-up boxes', () => {
  const need = { 'public/session-guard.mjs': ['startSessionPolicy', 'openDevices'], 'public/sign-in.mjs': ['startSessionPolicy', 'rememberBox'], 'public/institution.mjs': ['rememberBox', 'reasonText'] };
  for (const [f, ks] of Object.entries(need)) { if (!fs.existsSync(f)) continue; const s = fs.readFileSync(f, 'utf8'); for (const k of ks) assert.ok(s.includes(k), f + ' missing ' + k); }
  for (const f of ['public/session-policy.mjs', 'public/session-policy-logic.mjs']) assert.ok(!/innerHTML|alert\(|confirm\(|prompt\(/.test(fs.readFileSync(f, 'utf8')), f);
});
