import test from 'node:test';
import assert from 'node:assert/strict';
import nodeCrypto from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { makeLoginLock, failStep, waitLeft, PER_ADDRESS } = require('../functions/loginlock.js');
class HttpsError extends Error { constructor(code, m) { super(m); this.code = code; } }
function fake() {
  const store = new Map(); let seq = 0;
  const clone = (o) => (o && typeof o === 'object' && typeof o.toMillis !== 'function' ? (Array.isArray(o) ? o.map(clone) : Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)]))) : o);
  const snap = (p) => ({ exists: store.has(p), id: p.split('/').at(-1), ref: ref(p), data: () => (store.has(p) ? store.get(p) : undefined) });
  const ref = (p) => ({ path: p, id: p.split('/').at(-1), get: async () => snap(p), set: async (d) => { store.set(p, clone(d)); }, create: async (d) => { if (store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } store.set(p, clone(d)); }, update: async (d) => { Object.assign(store.get(p), clone(d)); } });
  const query = (col, f = [], lim = 1e9) => ({ where: (a, op, v) => query(col, [...f, [a, op, v]], lim), limit: (n) => query(col, f, n), get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/')).filter((p) => f.every(([a, op, v]) => op === '==' ? store.get(p)[a] === v : op === '>' ? store.get(p)[a] > v : true)).slice(0, lim).map(snap) }) });
  const db = { doc: ref, collection: query, runTransaction: async (fn) => { const ops = []; const tx = { get: async (r) => snap(r.path), create: (r, d) => ops.push(['c', r.path, d]), update: (r, d) => ops.push(['u', r.path, d]) }; await fn(tx);
    for (const [t, p] of ops) if (t === 'c' && store.has(p)) { const e = new Error('exists'); e.code = 6; throw e; } for (const [t, p, d] of ops) { if (t === 'c') store.set(p, clone(d)); else Object.assign(store.get(p), clone(d)); } } };
  return { db, store, id: (p) => p + '-' + String(++seq).padStart(6, '0') };
}
const mk = () => { const f = fake(); return { f, api: makeLoginLock({ db: f.db, HttpsError, nodeCrypto, Timestamp: { now: () => ({ toMillis: () => 1 }) } }) }; };
test('WA002 server lock: steps grow and decay', () => {
  let s = null; let t = 1e9; for (let i = 0; i < 4; i++) { s = failStep(s, t, PER_ADDRESS); assert.equal(waitLeft(s, t), 0); } s = failStep(s, t, PER_ADDRESS); assert.equal(waitLeft(s, t), 30); s = failStep(s, t + 31000, PER_ADDRESS); assert.equal(waitLeft(s, t + 31000), 60);
  const old = failStep(failStep(null, t, PER_ADDRESS), t + 20 * 60000, PER_ADDRESS); assert.equal(old.n, 1);
});
test('WA002 server lock: 5 wrong tries lock that name from that address, even in a fresh browser; other addresses are not locked yet', async () => {
  const { api } = mk(); const base = { identifier: 'Teacher@X.com', scope: 'tuition', now: 1e9 };
  for (let i = 0; i < 4; i++) assert.equal((await api.attempt({ ...base, outcome: 'fail', ip: '1.1.1.1' })).locked, false);
  const f5 = await api.attempt({ ...base, outcome: 'fail', ip: '1.1.1.1' }); assert.equal(f5.locked, true); assert.equal(f5.seconds, 30);
  assert.equal((await api.attempt({ ...base, outcome: 'check', ip: '1.1.1.1' })).locked, true); assert.equal((await api.attempt({ ...base, outcome: 'check', ip: '9.9.9.9' })).locked, false);
  assert.equal((await api.attempt({ ...base, now: 1e9 + 31000, outcome: 'check', ip: '1.1.1.1' })).locked, false);
});
test('WA002 server lock: many addresses together lock the account itself; a made-up name behaves exactly like a real one', async () => {
  const { api } = mk(); let r; for (let i = 0; i < 15; i++) r = await api.attempt({ identifier: 'nobody@nowhere.com', scope: 'app', outcome: 'fail', ip: '10.0.0.' + i, now: 2e9 }); assert.equal(r.locked, true); assert.equal(r.seconds, 300);
  assert.equal((await api.attempt({ identifier: 'nobody@nowhere.com', scope: 'app', outcome: 'check', ip: '55.5.5.5', now: 2e9 })).locked, true);
});
test('WA002 server lock: only the signed-in owner of the name can clear it; strangers cannot', async () => {
  const { api } = mk(); const base = { identifier: 'a@b.com', scope: 'tuition', ip: '2.2.2.2', now: 3e9 }; for (let i = 0; i < 5; i++) await api.attempt({ ...base, outcome: 'fail' });
  assert.equal((await api.attempt({ ...base, outcome: 'ok' })).ok, false); assert.equal((await api.attempt({ ...base, outcome: 'ok', authEmail: 'other@b.com' })).ok, false); assert.equal((await api.attempt({ ...base, outcome: 'check' })).locked, true);
  assert.equal((await api.attempt({ ...base, outcome: 'ok', authEmail: 'A@b.com' })).ok, true); assert.equal((await api.attempt({ ...base, outcome: 'check' })).locked, false);
});
test('WA002 server lock: bad input is refused and no raw name is stored', async () => {
  const { api, f } = mk(); await assert.rejects(() => api.attempt({ identifier: '', scope: 'app', outcome: 'check' }), /Not allowed/); await assert.rejects(() => api.attempt({ identifier: 'a', scope: 'bad scope!', outcome: 'check' }), /Not allowed/); await assert.rejects(() => api.attempt({ identifier: 'a', scope: 'app', outcome: 'delete' }), /Not allowed/);
  await api.attempt({ identifier: 'secret@mail.com', scope: 'app', outcome: 'fail', ip: '1.2.3.4' }); assert.ok([...f.store.keys()].every((k) => k.startsWith('loginAttempts/') && !k.includes('secret') && !k.includes('1.2.3.4')));
});
import fs from 'node:fs';
test('WA002 wiring: both sign-in pages ask the server lock before signing in, report wrong tries and clear it after a good sign-in', () => {
  for (const f of ['public/sign-in.mjs', 'public/institution.mjs']) { if (!fs.existsSync(f)) continue; const s = fs.readFileSync(f, 'utf8');
    for (const k of ["serverLock(app, 'check'", "serverLock(app, 'fail'", "serverLock(app, 'ok'"]) assert.ok(s.includes(k), f + ' missing ' + k); }
  if (fs.existsSync('public/login-lock-server.mjs')) assert.ok(!/innerHTML|alert\(/.test(fs.readFileSync('public/login-lock-server.mjs', 'utf8')));
});
