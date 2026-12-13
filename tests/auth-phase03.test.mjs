import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import nodeCrypto from 'node:crypto'; import { createRequire } from 'node:module';
const require = createRequire(import.meta.url); const { makePasskeys, RP } = require('../functions/passkeys.js'); const { makeEmailCode, sendDecision } = require('../functions/emailcode.js');
let webauthn = null; try { webauthn = createRequire(new URL('../functions/', import.meta.url).pathname + 'x.js')('@simplewebauthn/server'); } catch { /* the library is installed by go-live-auth03.cmd */ }
class HttpsError extends Error { constructor(c, m) { super(m); this.code = c; } }
function fake() { const store = new Map(); const snap = (p) => ({ exists: store.has(p), id: p.split('/').at(-1), data: () => store.get(p), ref: ref(p) }); const ref = (p) => ({ id: p.split('/').at(-1), get: async () => snap(p), set: async (d) => { store.set(p, { ...d }); }, update: async (d) => { Object.assign(store.get(p), d); }, delete: async () => { store.delete(p); } });
  return { store, db: { doc: ref, collection: (c) => ({ where: (a, op, v) => ({ get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(c + '/') && store.get(p)[a] === v).map(snap) }) }) }), runTransaction: async (fn) => { const ops = []; const out = await fn({ get: async (r) => snap(r.path || [...store.keys()].find((k) => k.endsWith('/' + r.id))), delete: (r) => ops.push(['d', r]), update: (r, d) => ops.push(['u', r, d]) }); for (const [t, r, d] of ops) { if (t === 'd') await r.delete(); else await r.update(d); } return out; } } }; }
// doc refs in the fake carry no path, so give runTransaction what it needs
function fake2() { const f = fake(); const orig = f.db.doc; f.db.doc = (p) => { const r = orig(p); r.path = p; return r; }; return f; }
// ---- a tiny software authenticator (ES256, no attestation) ----
const cbor = (v) => { const head = (t, n) => (n < 24 ? Buffer.from([(t << 5) | n]) : n < 256 ? Buffer.from([(t << 5) | 24, n]) : Buffer.from([(t << 5) | 25, n >> 8, n & 255]));
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]); if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); } if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  const e = Object.entries(v); return Buffer.concat([head(5, e.length), ...e.flatMap(([k, x]) => [cbor(/^-?\d+$/.test(k) ? Number(k) : k), cbor(x)])]); };
const sha = (b) => nodeCrypto.createHash('sha256').update(b).digest(); const b64u = (b) => Buffer.from(b).toString('base64url');
function device(origin = 'https://azizschoolmanagementsystem.com', rpId = RP.id) {
  const { publicKey, privateKey } = nodeCrypto.generateKeyPairSync('ec', { namedCurve: 'P-256' }); const jwk = publicKey.export({ format: 'jwk' }); const credId = nodeCrypto.randomBytes(32); let counter = 0;
  const cose = cbor({ 1: 2, 3: -7, '-1': 1, '-2': Buffer.from(jwk.x, 'base64url'), '-3': Buffer.from(jwk.y, 'base64url') });
  const client = (type, challenge, o) => Buffer.from(JSON.stringify({ type, challenge, origin: o || origin, crossOrigin: false }));
  const flags = (n) => Buffer.from([n]); const ctr = () => { const b = Buffer.alloc(4); b.writeUInt32BE(++counter); return b; };
  return { id: b64u(credId),
    create(options, o) { const cd = client('webauthn.create', options.challenge, o); const idLen = Buffer.alloc(2); idLen.writeUInt16BE(credId.length); const auth = Buffer.concat([sha(rpId), flags(0x45), ctr(), Buffer.alloc(16), idLen, credId, cose]);
      return { id: b64u(credId), rawId: b64u(credId), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), attestationObject: b64u(cbor({ fmt: 'none', attStmt: {}, authData: auth })), transports: ['internal'] } }; },
    get(options, { o, uv = true, replayCounter = false } = {}) { const cd = client('webauthn.get', options.challenge, o); if (replayCounter) counter = 0; const auth = Buffer.concat([sha(rpId), flags(uv ? 0x05 : 0x01), ctr()]); const sig = nodeCrypto.sign('sha256', Buffer.concat([auth, sha(cd)]), privateKey);
      return { id: b64u(credId), rawId: b64u(credId), type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: b64u(cd), authenticatorData: b64u(auth), signature: b64u(sig), userHandle: b64u('x') } }; } };
}
const mk = (over = {}) => { const f = fake2(); const api = makePasskeys({ db: f.db, HttpsError, nodeCrypto, webauthn, createToken: async (u) => 'token-for-' + u, blockedReason: async (u) => (u === 'admin1' ? 'Use your password and authenticator app.' : ''), ...over }); return { f, api }; };
const T = webauthn ? test : test.skip;
T('WA010/WA011 passkey: add after sign-in, then sign in with it (no username); the token is for the right account', async () => {
  const { api } = mk(); const dev = device(); const reg = await api.registerOptions({ auth: { uid: 'u1' }, email: 'a@b.com' }); assert.equal(reg.options.authenticatorSelection.userVerification, 'required'); assert.equal(reg.options.authenticatorSelection.residentKey, 'required');
  await api.registerVerify({ auth: { uid: 'u1' }, challengeId: reg.challengeId, response: dev.create(reg.options), label: 'My phone <b>' });
  const list = await api.list({ auth: { uid: 'u1' } }); assert.equal(list.passkeys.length, 1); assert.ok(!/</.test(list.passkeys[0].label)); assert.equal((await api.list({ auth: { uid: 'u2' } })).passkeys.length, 0);
  const lo = await api.loginOptions({}); assert.equal((await api.loginVerify({ challengeId: lo.challengeId, response: dev.get(lo.options) })).token, 'token-for-u1');
});
T('WA010 replay, wrong origin, no user verification, reused challenge, regressed counter are all refused', async () => {
  const { api } = mk(); const dev = device(); const reg = await api.registerOptions({ auth: { uid: 'u1' } }); await api.registerVerify({ auth: { uid: 'u1' }, challengeId: reg.challengeId, response: dev.create(reg.options) });
  const lo = await api.loginOptions({}); const good = dev.get(lo.options); await api.loginVerify({ challengeId: lo.challengeId, response: good });
  await assert.rejects(() => api.loginVerify({ challengeId: lo.challengeId, response: good }), /Passkey sign-in failed/); // replay of the same answer and challenge
  const l2 = await api.loginOptions({}); await assert.rejects(() => api.loginVerify({ challengeId: l2.challengeId, response: dev.get(l2.options, { o: 'https://evil.example' }) }), /failed/);
  const l3 = await api.loginOptions({}); await assert.rejects(() => api.loginVerify({ challengeId: l3.challengeId, response: dev.get(l3.options, { uv: false }) }), /failed/);
  const l4 = await api.loginOptions({}); const l5 = await api.loginOptions({}); await assert.rejects(() => api.loginVerify({ challengeId: l4.challengeId, response: dev.get(l5.options) }), /failed/); // answer made for another challenge
  const l6 = await api.loginOptions({}); await assert.rejects(() => api.loginVerify({ challengeId: l6.challengeId, response: dev.get(l6.options, { replayCounter: true }) }), /failed/);
  const l7 = await api.loginOptions({}); await assert.rejects(() => api.loginVerify({ challengeId: l7.challengeId, response: dev.get(l7.options), now: Date.now() + 10 * 60000 }), /failed/); // too old
});
T('WA010 wrong account: a passkey cannot be added with another person\'s challenge, an unknown passkey fails, the Super Admin is sent to password + authenticator', async () => {
  const { api } = mk(); const dev = device(); const reg = await api.registerOptions({ auth: { uid: 'u1' } });
  await assert.rejects(() => api.registerVerify({ auth: { uid: 'u2' }, challengeId: reg.challengeId, response: dev.create(reg.options) }), /failed/);
  const stranger = device(); const lo = await api.loginOptions({}); await assert.rejects(() => api.loginVerify({ challengeId: lo.challengeId, response: stranger.get(lo.options) }), /failed/);
  const reg2 = await api.registerOptions({ auth: { uid: 'admin1' } }); await api.registerVerify({ auth: { uid: 'admin1' }, challengeId: reg2.challengeId, response: dev.create(reg2.options) }); const l2 = await api.loginOptions({});
  await assert.rejects(() => api.loginVerify({ challengeId: l2.challengeId, response: dev.get(l2.options) }), /authenticator app/);
});
T('WA011 lost device: remove one passkey (only your own); an origin outside the AZIZ domain cannot register one', async () => {
  const { api } = mk(); const dev = device(); const reg = await api.registerOptions({ auth: { uid: 'u1' } }); await api.registerVerify({ auth: { uid: 'u1' }, challengeId: reg.challengeId, response: dev.create(reg.options) });
  const id = (await api.list({ auth: { uid: 'u1' } })).passkeys[0].id; await assert.rejects(() => api.remove({ auth: { uid: 'u2' }, id }), /Not found/); await api.remove({ auth: { uid: 'u1' }, id }); assert.equal((await api.list({ auth: { uid: 'u1' } })).passkeys.length, 0);
  const r2 = await api.registerOptions({ auth: { uid: 'u1' } }); await assert.rejects(() => api.registerVerify({ auth: { uid: 'u1' }, challengeId: r2.challengeId, response: device('https://school.example.org').create(r2.options) }), /could not be added/);
  await assert.rejects(() => api.list({ auth: null }), /Sign in/);
});
function mkMail(over = {}) { const f = fake2(); const sent = []; const people = { 'a@b.com': { uid: 'u1', eligible: true }, 'admin@b.com': { uid: 'admin1', eligible: false } };
  const api = makeEmailCode({ db: f.db, HttpsError, nodeCrypto, sendEmail: async (m) => { sent.push(m); return { ok: true }; }, lookup: async (e) => people[e] || null, createToken: async (u) => 'token-for-' + u, enabled: async () => true, ...over }); return { f, api, sent }; }
test('WA013 email code: same answer for known and unknown addresses; expires; works once; 5 wrong tries lock it; resend is rate-limited; off by default', async () => {
  const { api, sent } = mkMail(); const t = 1e12; const a = await api.send({ email: 'A@B.com', now: t }); const b = await api.send({ email: 'nobody@x.com', now: t }); assert.deepEqual(a, b); assert.equal(sent.length, 1); const code = /(\d{6}) is your/.exec(sent[0].subject)[1];
  assert.equal((await api.send({ email: 'a@b.com', now: t + 5000 })).status, 'sent'); assert.equal(sent.length, 1); // too soon: nothing more is sent
  await assert.rejects(() => api.verify({ email: 'a@b.com', code: '000000', now: t + 1000 }), /not right or has expired/); assert.equal((await api.verify({ email: 'a@b.com', code, now: t + 2000 })).token, 'token-for-u1');
  await assert.rejects(() => api.verify({ email: 'a@b.com', code, now: t + 3000 }), /not right/); // second use
  const m2 = mkMail(); await m2.api.send({ email: 'a@b.com', now: t }); const c2 = /(\d{6}) is your/.exec(m2.sent[0].subject)[1]; await assert.rejects(() => m2.api.verify({ email: 'a@b.com', code: c2, now: t + 11 * 60000 }), /expired/);
  const m3 = mkMail(); await m3.api.send({ email: 'a@b.com', now: t }); const c3 = /(\d{6}) is your/.exec(m3.sent[0].subject)[1]; for (let i = 0; i < 5; i++) await assert.rejects(() => m3.api.verify({ email: 'a@b.com', code: c3 === '111111' ? '222222' : '111111', now: t + 1000 }), /not right/); await assert.rejects(() => m3.api.verify({ email: 'a@b.com', code: c3, now: t + 2000 }), /not right/);
  const off = mkMail({ enabled: async () => false }); assert.equal((await off.api.send({ email: 'a@b.com' })).status, 'off'); assert.equal(off.sent.length, 0); await assert.rejects(() => off.api.verify({ email: 'a@b.com', code: '123456' }), /not right/);
  const adm = mkMail(); await adm.api.send({ email: 'admin@b.com', now: t }); assert.equal(adm.sent.length, 0);
  let s = []; for (let i = 0; i < 5; i++) { const d = sendDecision(s, t + i * 61000); assert.equal(d.ok, true); s = d.sends; } assert.equal(sendDecision(s, t + 5 * 61000).ok, false);
});
test('WA014 no website MPIN and no biometric images anywhere in the pages', () => {
  for (const f of fs.readdirSync('public').filter((x) => /\.mjs$/.test(x))) { const s = fs.readFileSync('public/' + f, 'utf8'); assert.ok(!/\bmpin\b/i.test(s), f + ' mentions an MPIN'); assert.ok(!/getUserMedia\([^)]*\)[^;]{0,200}(finger|biometric)/i.test(s), f); }
  for (const f of ['public/passwordless-ui.mjs', 'public/webauthn-browser.mjs']) if (fs.existsSync(f)) assert.ok(!/innerHTML|alert\(|confirm\(|prompt\(/.test(fs.readFileSync(f, 'utf8')), f);
});
import { b64uToBuf, bufToB64u, creationFromJSON, requestFromJSON, assertedToJSON, hostAllowed, passkeysSupported } from '../public/webauthn-browser.mjs';
test('WA012 passkeys only on the AZIZ domain; browser helpers convert data both ways and send no raw biometric data', () => {
  assert.equal(hostAllowed('azizschoolmanagementsystem.com'), true); assert.equal(hostAllowed('school.example.org'), false); assert.equal(hostAllowed('evil-azizschoolmanagementsystem.com'), false); assert.equal(passkeysSupported({}), false);
  const raw = Uint8Array.from([251, 255, 0, 1, 2, 250]); assert.deepEqual([...new Uint8Array(b64uToBuf(bufToB64u(raw)))], [...raw]);
  const c = creationFromJSON({ challenge: bufToB64u(raw), user: { id: bufToB64u(raw), name: 'a' }, excludeCredentials: [{ id: bufToB64u(raw), type: 'public-key' }] }); assert.equal(c.challenge.byteLength, 6); assert.equal(requestFromJSON({ challenge: bufToB64u(raw) }).allowCredentials.length, 0);
  const j = assertedToJSON({ id: 'x', rawId: raw.buffer, type: 'public-key', response: { clientDataJSON: raw.buffer, authenticatorData: raw.buffer, signature: raw.buffer, userHandle: null } }); assert.equal(j.response.userHandle, undefined); assert.deepEqual(Object.keys(j.response).sort(), ['authenticatorData', 'clientDataJSON', 'signature', 'userHandle']);
});
test('WA010/WA013 wiring: the sign-in pages show the buttons, the functions are registered, and the library is only loaded when a passkey is used', () => {
  if (fs.existsSync('functions/index.js')) { const s = fs.readFileSync('functions/index.js', 'utf8'); for (const k of ['authOptions', 'authPasskeyLoginVerify', 'authPasskeyRegisterVerify', 'authPasskeyList', 'authPasskeyRemove', 'authEmailCodeSend', 'authEmailCodeVerify']) assert.ok(s.includes('exports.' + k + ' ='), k); assert.ok(!/^(const|let|var) [^=]*= require\('@simplewebauthn\/server'\)/m.test(s), 'the library must be loaded lazily'); }
  for (const f of ['public/sign-in.mjs', 'public/institution.mjs']) if (fs.existsSync(f)) assert.ok(fs.readFileSync(f, 'utf8').includes('passwordlessButtons(app, auth'), f);
  if (fs.existsSync('public/session-guard.mjs')) assert.ok(fs.readFileSync('public/session-guard.mjs', 'utf8').includes("go('Passkeys'"));
});
