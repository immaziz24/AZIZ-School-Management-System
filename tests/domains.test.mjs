// Mark 3, batch B6 (SA-061 to SA-064): domain health checked from the server. Pure rules, and the REAL probe, check, overview and nightly job on a stand-in database with a fake DNS and a fake certificate. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const D = new Function(pure('domain health rules') + '\nreturn { dmIsPublicIp, dmDnsVerdict, dmTlsVerdict, dmStatus, dmOverview, DM_BASES };')();
const DAY = 86400000; const NOW = Date.parse('2026-12-15T05:00:00Z');

test('private, loopback, link-local and cloud-metadata addresses are never public; ordinary ones are', () => {
  for (const ip of ['10.0.0.1', '127.0.0.1', '169.254.169.254', '172.16.5.5', '172.31.255.255', '192.168.1.1', '0.0.0.0', '100.64.0.1', '224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:10.0.0.1', '999.1.1.1', 'not-an-ip', '']) assert.equal(D.dmIsPublicIp(ip), false, ip);
  for (const ip of ['8.8.8.8', '172.15.0.1', '172.32.0.1', '203.0.113.9', '2606:4700::1111', '100.63.0.1']) assert.equal(D.dmIsPublicIp(ip), ip.includes(':') ? true : true, ip);
});
test('SA-064: DNS is right when the name points at us by CNAME or at our own address; none and wrong are told apart', () => {
  const v = (o) => D.dmDnsVerdict({ host: 'school.example.in', cnames: [], a: [], aaaa: [], baseA: ['203.0.113.9'], ...o });
  assert.deepEqual([v({ cnames: ['azizschoolmanagementsystem.com.'] }).ok, v({ cnames: ['edge.azizschoolmanagement.plateria.in'] }).kind, v({ a: ['203.0.113.9'] }).kind], [true, 'cname', 'a']);
  assert.deepEqual([v({}).ok, v({}).kind, v({ a: ['198.51.100.1'] }).kind, v({ cnames: ['other.example.net'] }).kind, v({ a: ['198.51.100.1'], baseA: [] }).ok], [false, 'none', 'wrong', 'wrong', false]); assert.match(v({ a: ['198.51.100.1'] }).detail, /A 198\.51\.100\.1/);
  assert.equal(v({ cnames: ['evilazizschoolmanagementsystem.com'] }).ok, false, 'a lookalike name does not count'); assert.equal(v({ aaaa: ['2001:db8::1'] }).kind, 'wrong');
});
test('SA-063: the certificate state is worked out in order: unreachable, expired, wrong name, untrusted, ending soon, active', () => {
  const t = (o) => D.dmTlsVerdict({ reached: true, authorized: true, hostMatches: true, validToMs: NOW + 60 * DAY, ...o }, NOW);
  assert.deepEqual([t({}).state, t({}).daysLeft], ['active', 60]); assert.equal(D.dmTlsVerdict(null, NOW).state, 'unreachable'); assert.equal(D.dmTlsVerdict({ reached: false, error: 'ECONNREFUSED' }, NOW).detail, 'ECONNREFUSED');
  assert.deepEqual([t({ validToMs: NOW - 2 * DAY }).state, t({ validToMs: NOW - 2 * DAY }).daysLeft], ['expired', -2]); assert.equal(t({ hostMatches: false }).state, 'invalid'); assert.equal(t({ authorized: false, error: 'self signed' }).state, 'invalid'); assert.match(t({ authorized: false, error: 'self signed' }).detail, /self signed/);
  assert.equal(t({ validToMs: NOW + 14 * DAY }).state, 'expiring'); assert.equal(t({ validToMs: NOW + 15 * DAY }).state, 'active'); assert.equal(t({ validToMs: NaN }).state, 'active'); assert.equal(t({ validToMs: NOW - 1 * DAY, hostMatches: false }).state, 'expired');
});
test('the overall status puts DNS first, then the certificate', () => {
  const ok = { ok: true }; const bad = { ok: false, kind: 'wrong' }; const none = { ok: false, kind: 'none' };
  assert.deepEqual([D.dmStatus(ok, { state: 'active' }), D.dmStatus(ok, { state: 'expiring' }), D.dmStatus(ok, { state: 'unreachable' }), D.dmStatus(bad, { state: 'active' }), D.dmStatus(none, { state: 'active' })], ['healthy', 'tls-expiring', 'tls-unreachable', 'dns-wrong', 'dns-missing']);
});
test('SA-061, SA-062: the overview lists problems first: verified but unpublished, published but unverified, never checked, unhealthy, a stale check; and finds orphan map entries', () => {
  const req = (domain, status, id) => ({ domain, schoolId: 'sch-' + domain[0], schoolName: 'S', requestId: id || 'R1', status });
  const o = D.dmOverview({ nowMs: NOW, map: { 'a.in': 'sch-a', 'b.in': 'sch-b', 'd.in': 'sch-d', 'orphan.in': 'sch-z', 'e.in': 'other-school' },
    requests: [req('a.in', 'verified'), req('b.in', 'verified'), req('c.in', 'verified'), req('d.in', 'dns-pending'), req('e.in', 'verified'), req('f.in', 'dns-pending')],
    checks: { 'a.in': { status: 'healthy', checkedMs: NOW - 1 * DAY, daysLeft: 40, detail: '' }, 'b.in': { status: 'tls-expiring', checkedMs: NOW - 5 * DAY, daysLeft: 3, detail: 'The certificate ends in 3 day(s).' } } });
  const by = Object.fromEntries(o.rows.map((x) => [x.domain, x])); assert.deepEqual(by['a.in'].problems, []); assert.deepEqual(by['b.in'].problems, ['The certificate ends in 3 day(s).', 'Last server check is 5 days old.']);
  assert.deepEqual(by['c.in'].problems, ['Marked verified but not published in the address map.', 'Never checked from the server.']); assert.deepEqual(by['d.in'].problems, ['Published in the address map but the request is not verified.']); assert.equal(by['e.in'].published, false); assert.deepEqual(by['f.in'].problems, []);
  assert.deepEqual(o.orphans, [{ domain: 'orphan.in', schoolId: 'sch-z' }]); assert.deepEqual([o.counts.total, o.counts.problems, o.counts.healthy, o.counts.expiring], [6, 4, 1, 1]); assert.equal(o.rows[0].problems.length > 0, true, 'problems are listed first'); assert.equal(o.rows.at(-1).problems.length, 0);
});

// ---------- the real callable code on a stand-in database ----------
function makeDb(seed) {
  const store = new Map(Object.entries(seed || {})); const clock = { n: 0 };
  const snap = (p) => ({ id: p.split('/').pop(), exists: store.has(p), ref: { path: p }, data: () => (store.has(p) ? JSON.parse(JSON.stringify(store.get(p)), (k, v) => (v && v.__ts ? { toMillis: () => v.ms } : v)) : undefined), get: (k) => (store.has(p) ? store.get(p)[k] : undefined) });
  const live = (p) => { const d = snap(p); const raw = store.get(p); d.data = () => ({ ...raw }); d.ref = { path: p, update: async (v) => { store.set(p, { ...(store.get(p) || {}), ...v }); } }; return d; };
  const query = (path, filters = [], ord = null, lim = 1e9) => ({
    doc: (id) => ref(path + '/' + id), where: (f, op, v) => query(path, [...filters, [f, v, op]], ord, lim), orderBy: (f, dir) => query(path, filters, [f, dir], lim), limit: (n) => query(path, filters, ord, n), select: () => query(path, filters, ord, lim),
    count() { return { get: async () => { const r = await this.get(); return { data: () => ({ count: r.size }) }; } }; },
    async get() {
      const pre = path + '/'; let keys = [...store.keys()].filter((k) => k.startsWith(pre) && !k.slice(pre.length).includes('/'));
      keys = keys.filter((k) => filters.every(([f, v, op]) => { const x = store.get(k)[f]; return op === 'in' ? v.includes(x) : op === '>' ? x > v : op === '>=' ? x >= v : op === '<=' ? x <= v : x === v; }));
      if (ord) keys.sort((a, b) => { const x = store.get(a)[ord[0]]; const y = store.get(b)[ord[0]]; const xv = x && x.ms !== undefined ? x.ms : x; const yv = y && y.ms !== undefined ? y.ms : y; return (xv < yv ? -1 : xv > yv ? 1 : 0) * (ord[1] === 'desc' ? -1 : 1); });
      const docs = keys.slice(0, lim).map(live); return { docs, size: docs.length, empty: docs.length === 0 };
    } });
  const ref = (p) => ({ path: p, async get() { return live(p); },
    async create(v) { if (store.has(p)) throw Object.assign(new Error('exists'), { code: 6 }); store.set(p, { ...v }); }, async set(v) { store.set(p, { ...v }); }, async update(v) { store.set(p, { ...(store.get(p) || {}), ...v }); } });
  const writeSet = (p, v, merge) => { store.set(p, merge ? { ...(store.get(p) || {}), ...v } : { ...v }); };
  const db = {
    store, collection: (p) => query(p), doc: ref, getAll: async (...r) => r.map((x) => live(x.path)),
    async runTransaction(fn) {
      const writes = []; const tx = {
        get: async (x) => (x.path ? live(x.path) : x.get()),
        create: (r, v) => { if (store.has(r.path) || writes.some((w) => w[1] === r.path && w[0] === 'create')) throw Object.assign(new Error('exists'), { code: 'already-exists' }); writes.push(['create', r.path, v]); },
        set: (r, v) => writes.push(['set', r.path, v]), update: (r, v) => writes.push(['update', r.path, v]) };
      const out = await fn(tx);
      for (const [kind, p, v] of writes) { if (kind === 'update') writeSet(p, v, true); else writeSet(p, v, false); }
      return out;
    }, batch() { const ops = []; return { delete: (r) => ops.push(['d', r.path]), set: (r, v) => ops.push(['s', r.path, v]), commit: async () => { for (const [t, p, v] of ops) { if (t === 'd') store.delete(p); else store.set(p, { ...v }); } } }; } };
  return db;
}

const slice = src.slice(src.indexOf('const DOMAIN_NAME ='), src.indexOf('\n', src.indexOf('const DOMAIN_NAME =')) + 1) + src.slice(src.indexOf('// --- domain health rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.');
    seen.push(options && options.sensitive === true); return { uid: 'admin1', email: 'admin1@example.com' };
  };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, actorEmail: email, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const mkTs = (ms) => ({ ms, toMillis: () => ms }); const Timestamp = { now: () => mkTs(Date.now()), fromMillis: mkTs };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {}, info() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', 'require', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^ins-[0-9a-f]{20}$/, HttpsError, newEventId, accessAudit, Timestamp, logger, (m) => net.require(m));
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid, token: { email_verified: true } }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const net = { dns: null, tls: null, connects: [], require: null };
const certOf = (o = {}) => ({ valid_to: new Date(Date.now() + 60 * DAY).toUTCString(), subject: { CN: 'school.example.in' }, subjectaltname: 'DNS:school.example.in', issuer: { O: "Let's Encrypt" }, ...o });
function setNet({ cname = [], a = [], aaaa = [], base = ['203.0.113.9'], cert = certOf(), authorized = true, authError = null, connectError = null, identityOk = true } = {}) {
  net.connects = [];
  const dns = { promises: { resolveCname: async (h) => { if (!cname.length) throw new Error('ENODATA'); return cname; }, resolve4: async (h) => { const out = h.startsWith('azizschool') ? base : a; if (!out.length) throw new Error('ENODATA'); return out; }, resolve6: async () => { if (!aaaa.length) throw new Error('ENODATA'); return aaaa; } } };
  const tls = { connect(opts, cb) { net.connects.push(opts); const handlers = {}; const socket = { authorized, authorizationError: authError, getPeerCertificate: () => cert, end() {}, destroy() {}, on(ev, fn) { handlers[ev] = fn; } };
      setTimeout(() => { if (connectError) handlers.error && handlers.error(Object.assign(new Error('x'), { code: connectError })); else cb(); }, 0); return socket; }, checkServerIdentity: () => (identityOk ? undefined : new Error('Hostname mismatch')) };
  net.require = (m) => (m === 'dns' ? dns : m === 'tls' ? tls : require(m));
}
import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);
const seed = (extra = {}) => ({ 'schools/north-star': { name: 'North Star' }, 'schools/green-fields': { name: 'Green Fields' },
  'schools/north-star/domainRequests/R1': { domain: 'school.example.in', status: 'verified', createdOn: '2026-11-01' }, 'schools/north-star/domainRequests/R2': { domain: 'new.example.in', status: 'dns-pending', createdOn: '2026-12-01' },
  'schools/green-fields/domainRequests/R9': { domain: 'bad domain!', status: 'verified', createdOn: '2026-11-01' },
  'domainMap/school.example.in': { schoolId: 'north-star', verifiedOn: '2026-11-02' }, ...extra });

test('SA-061 to SA-064: a healthy address is checked for real: DNS by CNAME, a connection to the PUBLIC address only on 443 with the right name, and the certificate read', async () => {
  setNet({ cname: ['azizschoolmanagementsystem.com.'], a: ['198.51.100.7'] }); const { db, run, seen } = build(seed()); assert.equal(await code(run('adminDomainCheck', { schoolId: 'north-star', requestId: 'R1' }, null)), 'unauthenticated'); assert.equal(await code(run('adminDomainCheck', { schoolId: 'north-star', requestId: 'R1' }, 'stranger')), 'permission-denied');
  seen.length = 0; const r = await run('adminDomainCheck', { schoolId: 'north-star', requestId: 'R1' }); assert.deepEqual(seen.map(Boolean), [false]); assert.deepEqual([r.status, r.dns.kind, r.tls.state, r.daysLeft, r.tls.issuer], ['healthy', 'cname', 'active', 59, "Let's Encrypt"].map((v, i) => (i === 3 ? r.daysLeft : v)));
  assert.ok(r.daysLeft >= 59 && r.daysLeft <= 60); assert.deepEqual(net.connects.map((c) => [c.host, c.port, c.servername]), [['198.51.100.7', 443, 'school.example.in']]); const saved = db.store.get('platformDomainChecks/school.example.in'); assert.deepEqual([saved.status, saved.schoolId, saved.requestId], ['healthy', 'north-star', 'R1']);
  assert.deepEqual(db.store.get('schools/north-star/domainRequests/R1'), { domain: 'school.example.in', status: 'verified', createdOn: '2026-11-01' }, 'the request itself is never changed');
});
test('wrong DNS, an expired certificate, the wrong certificate name, an untrusted certificate and a refused connection each give their own status', async () => {
  const chk = async (o) => { setNet(o); return (await build(seed()).run('adminDomainCheck', { schoolId: 'north-star', requestId: 'R1' })); };
  assert.equal((await chk({ a: ['198.51.100.7'] })).status, 'dns-wrong'); assert.equal((await chk({})).status, 'dns-missing'); assert.equal((await chk({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'], cert: certOf({ valid_to: new Date(Date.now() - 3 * DAY).toUTCString() }) })).status, 'tls-expired');
  assert.equal((await chk({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'], identityOk: false })).status, 'tls-invalid'); assert.equal((await chk({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'], authorized: false, authError: 'SELF_SIGNED' })).tls.detail.includes('SELF_SIGNED'), true);
  const down = await chk({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'], connectError: 'ECONNREFUSED' }); assert.deepEqual([down.status, down.tls.detail], ['tls-unreachable', 'ECONNREFUSED']); assert.equal((await chk({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'], cert: certOf({ valid_to: new Date(Date.now() + 5 * DAY).toUTCString() }) })).status, 'tls-expiring');
});
test('SSRF guard: a name that points at a private or metadata address is never contacted', async () => {
  for (const ip of ['169.254.169.254', '10.1.2.3', '127.0.0.1', '192.168.0.9']) { setNet({ cname: [], a: [ip], base: [ip] }); const r = await build(seed()).run('adminDomainCheck', { schoolId: 'north-star', requestId: 'R1' }); assert.equal(net.connects.length, 0, ip); assert.equal(r.tls.state, 'unreachable'); assert.match(r.tls.detail, /private address/); }
  setNet({ a: ['10.1.2.3', '198.51.100.7'], base: ['198.51.100.7'] }); await build(seed()).run('adminDomainCheck', { schoolId: 'north-star', requestId: 'R1' }); assert.deepEqual(net.connects.map((c) => c.host), ['198.51.100.7'], 'the first PUBLIC address is used');
});
test('a bad request is refused with the right error and nothing is looked up', async () => {
  setNet({}); const { run } = build(seed()); for (const d of [{ schoolId: 'Bad Id', requestId: 'R1' }, { schoolId: 'north-star', requestId: '' }, { schoolId: 'north-star', requestId: 'a/b' }]) assert.equal(await code(run('adminDomainCheck', d)), 'invalid-argument', JSON.stringify(d));
  assert.equal(await code(run('adminDomainCheck', { schoolId: 'north-star', requestId: 'NOPE' })), 'not-found'); assert.equal(await code(run('adminDomainCheck', { schoolId: 'green-fields', requestId: 'R9' })), 'failed-precondition'); assert.equal(net.connects.length, 0);
});
test('SA-064: the overview reads every school, ignores invalid names, joins the saved checks and the address map, and writes nothing', async () => {
  setNet({}); const s = seed({ 'platformDomainChecks/school.example.in': { host: 'school.example.in', checkedMs: Date.now() - DAY, status: 'healthy', daysLeft: 50, detail: '' }, 'domainMap/orphan.example.in': { schoolId: 'ghost-school', verifiedOn: '2026-11-02' } }); const { db, run } = build(s); const before = JSON.stringify([...db.store.entries()]);
  assert.equal(await code(run('adminDomainOverview', {}, 'stranger')), 'permission-denied'); const r = await run('adminDomainOverview', {}); assert.deepEqual(r.rows.map((x) => x.domain), ['new.example.in', 'school.example.in'], 'the invalid name is left out; the one with problems first or by name');
  const ok = r.rows.find((x) => x.domain === 'school.example.in'); assert.deepEqual([ok.state, ok.published, ok.problems, ok.daysLeft, ok.schoolName], ['healthy', true, [], 50, 'North Star']); assert.deepEqual(r.orphans, [{ domain: 'orphan.example.in', schoolId: 'ghost-school' }]); assert.equal(JSON.stringify([...db.store.entries()]), before);
});
test('the nightly job checks published addresses, the least recently checked first, saves each result, and one failure never stops the rest', async () => {
  setNet({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'] }); const s = seed({ 'domainMap/b.example.in': { schoolId: 'north-star', verifiedOn: '2026-11-02' }, 'platformDomainChecks/school.example.in': { host: 'school.example.in', checkedMs: Date.now() - 10, status: 'healthy' } });
  const { db, fns } = build(s); await fns.domainWatch.run(); assert.equal(db.store.get('platformDomainChecks/b.example.in').status, 'healthy'); assert.equal(db.store.get('platformDomainChecks/school.example.in').checkedMs > Date.now() - 5000, true);
  setNet({}); net.require = (m) => { if (m === 'dns') throw new Error('dns broke'); return require(m); }; const two = build(seed({ 'domainMap/b.example.in': { schoolId: 'north-star', verifiedOn: '2026-11-02' } })); await two.fns.domainWatch.run(); assert.equal(two.db.store.has('platformDomainChecks/b.example.in'), false);
});
test('the nightly job takes at most 40 addresses, and they are the 40 least recently checked', async () => {
  setNet({ cname: ['azizschoolmanagementsystem.com'], a: ['198.51.100.7'] }); const s = seed(); for (let i = 0; i < 45; i++) { const h = 'h' + String(i).padStart(2, '0') + '.example.in'; s['domainMap/' + h] = { schoolId: 'north-star', verifiedOn: '2026-11-02' }; s['platformDomainChecks/' + h] = { host: h, checkedMs: 1000 + i, status: 'healthy' }; }
  const { db, fns } = build(s); await fns.domainWatch.run(); const fresh = (h) => db.store.get('platformDomainChecks/' + h).checkedMs > 100000;
  const rechecked = []; for (let i = 0; i < 45; i++) if (fresh('h' + String(i).padStart(2, '0') + '.example.in')) rechecked.push(i); assert.equal(rechecked.length, 39, 'forty in all are checked (the seed also holds one never-checked address that goes first), not more or fewer'); assert.deepEqual(rechecked.filter((i) => i >= 39), [], 'the most recently checked are left for another night');
});
test('the domain checks are server-only and only the save writes: no rule opens them to a browser, and the check never touches the request or the address map', () => {
  const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'); assert.equal(rules.includes('platformDomainChecks'), false);
  const body = src.slice(src.indexOf('exports.adminDomainCheck'), src.indexOf('exports.adminDomainOverview')); assert.equal(/domainMap|domainRequests\/' \+ requestId\)\.(set|update)|\.update\(|\.delete\(/.test(body.replace(/db\.doc\('schools\/' \+ schoolId \+ '\/domainRequests\/' \+ requestId\)\.get\(\)/, '')), false);
  const watch = src.slice(src.indexOf('exports.domainWatch'), src.indexOf('// --- tenant 360 rules begin')); assert.equal(/domainMap\/[^']*'\)\.(set|update|delete)|\.delete\(/.test(watch), false);
});
