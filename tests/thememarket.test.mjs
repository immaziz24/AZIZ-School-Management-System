// Mark 3, batch B7 (SA-067 to SA-072): marketplace themes made on the server. The rules are checked on their own (readability, validation, premium access, versions),
// the top-bar colour is checked against the school page's own copy, and the REAL callables run on a stand-in database. Synthetic records only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import nodeCrypto from 'node:crypto';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, ''); const schoolPage = readFileSync(new URL('../public/school.mjs', import.meta.url), 'utf8'); const signIn = readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
const pure = (name) => src.match(new RegExp('\\/\\/ --- ' + name + ' begin[\\s\\S]*?\\/\\/ --- ' + name + ' end ---'))[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const themeKeysLine = src.match(/const THEME_KEYS = \[[^\]]*\];/)[0];
const T = new Function(themeKeysLine + '\n' + pure('theme market rules') + '\nreturn { TM_MAX, tmLum, tmContrast, tmDim, tmClean, tmCheck, tmClash, tmChanges, tmNextVersion, tmPremiumOk, tmUse, tmProblems, tmAssign, THEME_KEYS };')();

test('SA-067: a theme is checked before it is saved: name, three hex colours, premium yes or no; colours are saved in lower case', () => {
  const ok = T.tmClean({ label: '  Royal   Blue ', navy: '#0B1F3A', ivory: '#F6EFDC', gold: '#C9A24B', premium: true });
  assert.deepEqual(ok, { ok: true, theme: { label: 'Royal Blue', navy: '#0b1f3a', ivory: '#f6efdc', gold: '#c9a24b', premium: true } });
  assert.equal(T.tmClean({ label: 'x', navy: '#000000', ivory: '#ffffff', gold: '#ff0000' }).theme.premium, false, 'premium defaults to no');
  const base = { label: 'A', navy: '#000000', ivory: '#ffffff', gold: '#ff0000' };
  for (const bad of [{ label: '' }, { label: '   ' }, { label: 'x'.repeat(41) }, { label: 'a\u0000b' }, { label: 7 }, { navy: '#000' }, { navy: 'red' }, { ivory: '#gggggg' }, { gold: '#ff00001' }, { gold: undefined }, { navy: 5 }, { premium: 'yes' }, { premium: 1 }]) assert.equal(T.tmClean({ ...base, ...bad }).ok, false, JSON.stringify(bad));
  assert.equal(T.tmClean({ ...base, label: 'x'.repeat(40) }).ok, true); assert.equal(T.tmClean(null).ok, false);
  assert.match(T.tmClean({ ...base, navy: 'x' }).error, /main colour/); assert.match(T.tmClean({ ...base, ivory: 'x' }).error, /background colour/); assert.match(T.tmClean({ ...base, gold: 'x' }).error, /accent colour/);
});
test('SA-068: contrast is worked out the standard way, and weak colour pairs are blocked or warned about', () => {
  assert.equal(T.tmContrast('#000000', '#ffffff'), 21); assert.equal(T.tmContrast('#ffffff', '#000000'), 21); assert.equal(T.tmContrast('#777777', '#777777'), 1);
  assert.equal(T.tmContrast('#808080', '#ffffff'), 3.95); assert.ok(T.tmLum('#ffffff') > 0.999 && T.tmLum('#000000') === 0);
  const good = T.tmCheck({ navy: '#0b1f3a', ivory: '#f6efdc', gold: '#8a6a1f' }); assert.deepEqual([good.problems.length, good.warnings.length], [0, 0]); assert.ok(good.ratios.text > 12);
  const hard = T.tmCheck({ navy: '#888888', ivory: '#999999', gold: '#000000' }); assert.equal(hard.problems.length, 1); assert.match(hard.problems[0], /too hard to read/);
  const weak = T.tmCheck({ navy: '#808080', ivory: '#ffffff', gold: '#000000' }); assert.deepEqual([weak.problems.length, weak.warnings.length], [0, 1]); assert.match(weak.warnings[0], /weak/);
  const edge = T.tmCheck({ navy: '#767676', ivory: '#ffffff', gold: '#000000' }); assert.equal(edge.warnings.length, 0, '4.54 is comfortable');
  const accent = T.tmCheck({ navy: '#000000', ivory: '#ffffff', gold: '#ffffe0' }); assert.equal(accent.problems.length, 0); assert.equal(accent.warnings.length, 1); assert.match(accent.warnings[0], /on the background/);
  const onMain = T.tmCheck({ navy: '#000000', ivory: '#ffffff', gold: '#101010' }); assert.ok(onMain.warnings.some((w) => /on the main colour/.test(w)));
  const two = T.tmCheck({ navy: '#a0a0a0', ivory: '#ffffff', gold: '#000000' }); assert.equal(two.ratios.text, 2.61); assert.equal(two.problems.length, 1, 'below 3 is blocked'); const three = T.tmCheck({ navy: '#949494', ivory: '#ffffff', gold: '#000000' }); assert.equal(three.ratios.text, 3.03); assert.deepEqual([three.problems.length, three.warnings.length], [0, 1], 'just above 3 is allowed with a warning');
  assert.equal(T.tmCheck({ navy: 'x', ivory: '#ffffff', gold: '#000000' }).problems.length, 1); assert.equal(T.tmCheck(null).problems.length, 1);
});
test('SA-068: the top-bar colour in the preview is the one the school page really uses', () => {
  const dim = new Function(schoolPage.match(/const dim = \(color\) => [^\n]*;/)[0] + '\nreturn dim;')();
  for (const c of ['#0b1f3a', '#ffffff', '#000000', '#c9a24b', '#123456', '#fedcba', '#808080']) assert.equal(T.tmDim(c), dim(c), c);
});
test('SA-067: two themes cannot share a name, and identical colours are flagged', () => {
  const items = [{ key: 'mk-aaa111', label: 'Royal Blue', navy: '#0b1f3a', ivory: '#f6efdc', gold: '#c9a24b' }, { key: 'mk-bbb222', label: 'Sage', navy: '#222222', ivory: '#eeeeee', gold: '#999999' }];
  const entry = (o) => ({ key: 'mk-ccc333', label: 'New', navy: '#111111', ivory: '#ffffff', gold: '#aaaaaa', ...o });
  assert.deepEqual(T.tmClash(items, entry({})), { problems: [], warnings: [] });
  assert.equal(T.tmClash(items, entry({ label: 'royal blue' })).problems.length, 1, 'names are compared without regard to case');
  assert.equal(T.tmClash(items, entry({ key: 'mk-aaa111', label: 'ROYAL BLUE' })).problems.length, 0, 'a theme may keep its own name');
  assert.equal(T.tmClash(items, entry({ navy: '#222222', ivory: '#eeeeee', gold: '#999999' })).warnings.length, 1);
  assert.equal(T.tmClash(items, entry({ key: 'mk-bbb222', navy: '#222222', ivory: '#eeeeee', gold: '#999999' })).warnings.length, 0, 'its own colours are not a clash');
});
test('SA-071 and SA-072: versions go up from the highest ever used, and a change list says what moved', () => {
  assert.equal(T.tmNextVersion({ version: 2 }, [{ version: 1 }, { version: 5 }, { version: 3 }]), 6); assert.equal(T.tmNextVersion({ version: 9 }, [{ version: 1 }]), 10); assert.equal(T.tmNextVersion({}, []), 1); assert.equal(T.tmNextVersion(null, [{ version: 'x' }]), 1);
  const a = { label: 'A', navy: '#000000', ivory: '#ffffff', gold: '#ff0000', premium: false };
  assert.deepEqual(T.tmChanges(null, a), ['new theme']); assert.deepEqual(T.tmChanges(a, { ...a }), []); assert.deepEqual(T.tmChanges(a, { ...a, navy: '#000001', gold: '#FF0001', premium: true, label: 'B' }), ['label', 'navy', 'gold', 'premium']);
  assert.deepEqual(T.tmChanges(a, { ...a, navy: '#000000'.toUpperCase() }), [], 'letter case alone is not a change'); assert.deepEqual(T.tmChanges({ ...a, premium: undefined }, a), [], 'missing premium means no');
});
test('SA-070: premium access follows the plan rules, and the server reads it the way the school app does', () => {
  assert.equal(T.tmPremiumOk(null), true); assert.equal(T.tmPremiumOk({}), true); assert.equal(T.tmPremiumOk({ off: ['library'] }), true); assert.equal(T.tmPremiumOk({ off: ['x', 'premium-themes'] }), false); assert.equal(T.tmPremiumOk({ off: 'premium-themes' }), true);
  assert.match(signIn, /premiumOk = !\(ent\.exists\(\) && \(ent\.data\(\)\.off \?\? \[\]\)\.includes\('premium-themes'\)\)/);
  const items = [{ key: 'mk-aaa111', label: 'Gold', premium: true }, { key: 'mk-bbb222', label: 'Free', premium: false }];
  const rows = [{ id: 'a', name: 'A', theme: 'mk-aaa111', premiumOk: true }, { id: 'b', name: 'B', theme: 'mk-aaa111', premiumOk: false }, { id: 'c', name: 'C', theme: 'mk-zzz999', premiumOk: true }, { id: 'd', name: 'D', theme: 'royal', premiumOk: false }, { id: 'e', name: 'E', theme: 'mk-bbb222', premiumOk: false }, { id: 'f', name: 'F', theme: '', premiumOk: false }];
  assert.deepEqual(T.tmProblems(rows, items).map((p) => [p.schoolId, p.kind]), [['b', 'premium-off'], ['c', 'removed']]);
  const use = T.tmUse(rows); assert.deepEqual([use['mk-aaa111'].count, use['mk-bbb222'].count, use['mk-zzz999'].count, Object.keys(use).length], [2, 1, 1, 3]); assert.equal(use.royal, undefined, 'built-in themes are not counted');
  assert.equal(T.tmUse(Array.from({ length: 30 }, (_, i) => ({ id: 's' + i, name: 'S' + i, theme: 'mk-aaa111' })))['mk-aaa111'].names.length, 8, 'names are capped');
});
test('SA-069: a theme may be given to a school only when it exists and the plan allows it', () => {
  const items = [{ key: 'mk-aaa111', premium: true }, { key: 'mk-bbb222', premium: false }];
  assert.equal(T.tmAssign('classic', items, false).ok, true); assert.equal(T.tmAssign('aurora', items, false).ok, true); assert.equal(T.tmAssign('mk-bbb222', items, false).ok, true); assert.equal(T.tmAssign('mk-aaa111', items, true).ok, true);
  assert.match(T.tmAssign('mk-aaa111', items, false).error, /premium theme/); assert.match(T.tmAssign('mk-zzz999', items, true).error, /not published/); assert.match(T.tmAssign('neon', items, true).error, /not a known theme/); assert.match(T.tmAssign(7, items, true).error, /Choose a theme/); assert.match(T.tmAssign('', items, true).error, /not a known theme/);
  for (const k of T.THEME_KEYS) assert.equal(T.tmAssign(k, [], false).ok, true, k);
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


const slice = src.slice(src.indexOf('const checkReason ='), src.indexOf('\n', src.indexOf('const checkReason =')) + 1) + themeKeysLine + '\n' + src.slice(src.indexOf('// --- theme market rules begin'), src.indexOf('// --- tenant 360 rules begin'));
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
function build(seed) {
  const db = makeDb(seed); const exportsObj = {}; const seen = []; let counter = 0;
  const requirePlatformAdmin = async (request, options) => {
    if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (request.auth.uid !== 'admin1') throw new HttpsError('permission-denied', 'No.');
    seen.push([Boolean(options && options.sensitive === true)]); return { uid: 'admin1', email: 'admin1@example.com' };
  };
  const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const newEventId = (p) => p + '-' + String(++counter).padStart(6, '0');
  const accessAudit = (tx, uid, email, action, schoolId, reason, detail) => { const id = newEventId('A'); tx.set(db.doc('platformAudit/' + id), { actor: uid, actorEmail: email, action, schoolId, reason, detail: JSON.stringify(detail) }); return id; };
  const mkTs = (ms) => ({ ms, toMillis: () => ms }); const Timestamp = { now: () => mkTs(Date.now()), fromMillis: mkTs };
  const onCall = (o, f) => ({ run: f }); const onSchedule = (o, f) => ({ run: f }); const logger = { warn() {}, error() {}, info() {} };
  new Function('exports', 'onCall', 'onSchedule', 'db', 'requirePlatformAdmin', 'text', 'NEW_SCHOOL_ID', 'TENANT_ID', 'HttpsError', 'newEventId', 'accessAudit', 'Timestamp', 'logger', 'nodeCrypto', slice)(exportsObj, onCall, onSchedule, db, requirePlatformAdmin, text, /^[a-z0-9][a-z0-9-]{2,38}$/, /^ins-[0-9a-f]{20}$/, HttpsError, newEventId, accessAudit, Timestamp, logger, nodeCrypto);
  const run = (name, data, uid = 'admin1') => exportsObj[name].run({ auth: uid === null ? undefined : { uid, token: { email_verified: true } }, data });
  return { db, run, seen, fns: exportsObj };
}
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || String(e.message); } };
const msg = async (p) => { try { await p; return ''; } catch (e) { return String(e.message); } };
const snapshot = (db) => JSON.stringify([...db.store.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)));
const GOLD = { key: 'mk-aaa111', label: 'Royal Gold', navy: '#0b1f3a', ivory: '#f6efdc', gold: '#8a6a1f', premium: true, version: 2 };
const FREE = { key: 'mk-bbb222', label: 'Sage Calm', navy: '#1f2f26', ivory: '#eef3ec', gold: '#7a6a2a', premium: false, version: 1 };
const seed = () => ({
  'schools/north-star': { name: 'North Star' }, 'schools/green-fields': { name: 'Green Fields' }, 'schools/plain-school': { name: 'Plain' }, 'schools/old-one': { name: 'Old', archived: true }, 'schools/gone-theme': { name: 'Gone Theme' },
  'schools/north-star/site/extras': { theme: 'mk-aaa111', tv: 2, f1: 'Hobby|text|0|' }, 'schools/north-star/entitlements/main': { off: ['lab'], beta: [], roles: {} },
  'schools/green-fields/site/extras': { theme: 'mk-aaa111' }, 'schools/green-fields/entitlements/main': { off: ['premium-themes'], beta: [], roles: {} },
  'schools/old-one/site/extras': { theme: 'mk-aaa111' }, 'schools/gone-theme/site/extras': { theme: 'mk-zzz999' }, 'schools/plain-school/site/extras': { theme: 'royal' },
  'platformConfig/marketplace': { items: [{ ...GOLD }, { ...FREE }] },
  'themeHistory/T-SEED01': { themeKey: 'mk-aaa111', label: 'Royal Gold', navy: '#0b1f3a', ivory: '#f6efdc', gold: '#c9a24b', premium: false, version: 1, by: 'admin1', at: { ms: 100, toMillis: () => 100 } },
  'themeHistory/T-SEED02': { themeKey: 'mk-aaa111', label: 'Royal Gold', navy: '#0b1f3a', ivory: '#f6efdc', gold: '#8a6a1f', premium: true, version: 2, by: 'admin1', at: { ms: 200, toMillis: () => 200 } },
  'themeHistory/T-SEED03': { themeKey: 'mk-bbb222', label: 'Sage Calm', navy: '#1f2f26', ivory: '#eef3ec', gold: '#7a6a2a', premium: false, version: 1, by: 'admin1', at: { ms: 150, toMillis: () => 150 } },
});
const bodyOf = (n) => src.slice(src.indexOf('exports.' + n + ' =')).split('\n});\n')[0];
const audits = (db) => [...db.store.entries()].filter(([k]) => k.startsWith('platformAudit/')).map(([, v]) => v);
const marketItems = (db) => db.store.get('platformConfig/marketplace').items;
const histOf = (db, key) => [...db.store.entries()].filter(([k, v]) => k.startsWith('themeHistory/') && v.themeKey === key).map(([, v]) => v).sort((a, b) => a.version - b.version);
const DRAFT = { label: 'Ocean Night', navy: '#0a2540', ivory: '#f4f9ff', gold: '#2a8a9a', premium: false };

test('SA-067 and SA-070: the list shows every theme with its readability and use, and the schools wearing a theme they should not; it writes nothing', async () => {
  const { db, run } = build(seed()); const before = snapshot(db); const r = await run('adminThemeList', {});
  assert.equal(snapshot(db), before); assert.equal(r.limit, 12); assert.equal(r.schools, 4, 'the archived school is left out'); assert.equal(r.truncated, false);
  const gold = r.items.find((i) => i.key === 'mk-aaa111'); assert.deepEqual([gold.schools, gold.premium, gold.version], [2, true, 2]); assert.deepEqual(gold.names.sort(), ['Green Fields', 'North Star']); assert.ok(gold.check.ratios.text > 10); assert.equal(gold.check.problems.length, 0);
  assert.equal(r.items.find((i) => i.key === 'mk-bbb222').schools, 0);
  assert.deepEqual(r.problems.map((p) => [p.schoolId, p.kind]).sort(), [['gone-theme', 'removed'], ['green-fields', 'premium-off']]);
  const empty = await build({}).run('adminThemeList', {}); assert.deepEqual([empty.items.length, empty.problems.length, empty.schools], [0, 0, 0]);
});
test('SA-068: the preview names every problem and who is affected, and writes nothing', async () => {
  const { db, run } = build(seed()); const before = snapshot(db);
  const bad = await run('adminThemePreview', { draft: { ...DRAFT, navy: '#999999', ivory: '#a0a0a0' } }); assert.equal(bad.problems.length, 1); assert.match(bad.problems[0], /too hard to read/);
  const dup = await run('adminThemePreview', { draft: { ...DRAFT, label: 'sage calm' } }); assert.match(dup.problems.join(' '), /already has this name/);
  const fresh = await run('adminThemePreview', { draft: DRAFT }); assert.deepEqual([fresh.problems.length, fresh.isNew, fresh.version, fresh.usedBy, fresh.dim, fresh.changes], [0, true, 1, 0, '#081c30', ['new theme']]);
  const upd = await run('adminThemePreview', { draft: { ...GOLD, gold: '#7a5a10' } }); assert.deepEqual([upd.isNew, upd.version, upd.usedBy, upd.changes, upd.wouldLosePremium], [false, 3, 2, ['gold'], 0]);
  const flip = await run('adminThemePreview', { draft: { ...FREE, premium: true } }); assert.deepEqual([flip.usedBy, flip.wouldLosePremium, flip.changes], [0, 0, ['premium']]);
  await db.doc('schools/plain-school/site/extras').set({ theme: 'mk-bbb222' }); await db.doc('schools/green-fields/site/extras').set({ theme: 'mk-bbb222' });
  const flip2 = await run('adminThemePreview', { draft: { ...FREE, premium: true } }); assert.deepEqual([flip2.usedBy, flip2.wouldLosePremium], [2, 1], 'two schools use it today; only the one without the Premium themes feature would lose it');
  const before2 = snapshot(db); await run('adminThemePreview', { draft: DRAFT }); assert.equal(snapshot(db), before2);
  for (const draft of [{ ...DRAFT, label: '' }, { ...DRAFT, gold: 'x' }, { ...DRAFT, key: 'bad' }]) assert.equal(await code(run('adminThemePreview', { draft })), 'invalid-argument');
  assert.equal(await code(run('adminThemePreview', { draft: { ...DRAFT, key: 'mk-nope99' } })), 'not-found'); assert.equal(await code(run('adminThemePreview', {})), 'invalid-argument'); assert.notEqual(before, '');
});
test('SA-067: a new theme is saved with a key, version 1, a history entry and an audit entry, in one step', async () => {
  const { db, run } = build(seed()); const r = await run('adminThemeSave', { draft: { ...DRAFT, navy: '#0A2540' }, reason: 'Autumn launch' });
  assert.match(r.key, /^mk-[a-f0-9]{6}$/); assert.equal(r.version, 1); assert.deepEqual(r.warnings, []); const items = marketItems(db); assert.equal(items.length, 3);
  const saved = items.find((i) => i.key === r.key); assert.deepEqual(saved, { key: r.key, label: 'Ocean Night', navy: '#0a2540', ivory: '#f4f9ff', gold: '#2a8a9a', premium: false, version: 1 }, 'stored colours are lower case, shape matches what the school pages read');
  const h = histOf(db, r.key); assert.equal(h.length, 1); assert.deepEqual([h[0].version, h[0].by, h[0].premium, h[0].removed], [1, 'admin1', false, undefined]); assert.equal(typeof h[0].at.toMillis(), 'number');
  const a = audits(db); assert.equal(a.length, 1); assert.deepEqual([a[0].action, a[0].reason, a[0].schoolId], ['theme-publish', 'Autumn launch', '']); assert.equal(JSON.parse(a[0].detail).theme, r.key);
  assert.deepEqual(items.slice(0, 2).map((i) => i.key), ['mk-aaa111', 'mk-bbb222'], 'the other themes are untouched');
});
test('SA-067: a bad theme is refused and NOTHING is written; a reason is always needed', async () => {
  const { db, run } = build(seed()); const before = snapshot(db);
  assert.equal(await code(run('adminThemeSave', { draft: DRAFT })), 'invalid-argument'); assert.equal(await code(run('adminThemeSave', { draft: DRAFT, reason: 'no' })), 'invalid-argument');
  assert.match(await msg(run('adminThemeSave', { draft: { ...DRAFT, navy: '#999999', ivory: '#a0a0a0' }, reason: 'Autumn launch' })), /too hard to read/);
  assert.match(await msg(run('adminThemeSave', { draft: { ...DRAFT, label: 'Sage Calm' }, reason: 'Autumn launch' })), /already has this name/);
  assert.equal(await code(run('adminThemeSave', { draft: { ...DRAFT, gold: 'blue' }, reason: 'Autumn launch' })), 'invalid-argument'); assert.equal(await code(run('adminThemeSave', { draft: { ...DRAFT, key: 'mk-nope99' }, reason: 'Autumn launch', expectedVersion: 1 })), 'not-found');
  assert.equal(await code(run('adminThemeSave', { draft: { ...DRAFT, key: 'bad' }, reason: 'Autumn launch', expectedVersion: 1 })), 'invalid-argument'); assert.equal(snapshot(db), before);
});
test('SA-067: only twelve themes fit', async () => {
  const s = seed(); s['platformConfig/marketplace'] = { items: Array.from({ length: 12 }, (_, i) => ({ key: 'mk-t' + String(i).padStart(5, '0'), label: 'T' + i, navy: '#000000', ivory: '#ffffff', gold: '#ff0000', premium: false, version: 1 })) };
  const { db, run } = build(s); const before = snapshot(db); assert.match(await msg(run('adminThemeSave', { draft: DRAFT, reason: 'Autumn launch' })), /Twelve is the limit/); assert.equal(snapshot(db), before);
  const eleven = seed(); eleven['platformConfig/marketplace'] = { items: s['platformConfig/marketplace'].items.slice(0, 11) }; assert.equal(Number((await build(eleven).run('adminThemeSave', { draft: DRAFT, reason: 'Autumn launch' })).version), 1);
  const full = await build(s).run('adminThemePreview', { draft: DRAFT }); assert.match(full.problems.join(' '), /Twelve themes/);
});
test('SA-071: an update becomes the next version, is recorded with what changed, and a stale screen is refused', async () => {
  const { db, run } = build(seed()); const r = await run('adminThemeSave', { draft: { ...GOLD, gold: '#7a5a10', premium: false }, reason: 'Softer gold', expectedVersion: 2 });
  assert.deepEqual([r.key, r.version], ['mk-aaa111', 3]); const now = marketItems(db).find((i) => i.key === 'mk-aaa111'); assert.deepEqual([now.gold, now.premium, now.version], ['#7a5a10', false, 3]);
  assert.deepEqual(histOf(db, 'mk-aaa111').map((x) => x.version), [1, 2, 3]); const a = audits(db)[0]; assert.equal(a.action, 'theme-update'); assert.deepEqual(JSON.parse(a.detail).changes, ['gold', 'premium']);
  const before = snapshot(db); assert.equal(await code(run('adminThemeSave', { draft: { ...GOLD, label: 'Other' }, reason: 'Softer gold', expectedVersion: 2 })), 'aborted', 'another administrator already saved version 3'); assert.equal(snapshot(db), before);
  assert.equal(await code(run('adminThemeSave', { draft: { ...GOLD, label: 'Other' }, reason: 'Softer gold' })), 'invalid-argument', 'an update must say which version it started from'); assert.equal(snapshot(db), before);
  const high = seed(); high['themeHistory/T-SEED09'] = { themeKey: 'mk-aaa111', label: 'x', navy: '#000000', ivory: '#ffffff', gold: '#ff0000', premium: false, version: 7, by: 'a', at: { ms: 1, toMillis: () => 1 } };
  const b = build(high); assert.equal((await b.run('adminThemeSave', { draft: { ...GOLD, label: 'Other' }, reason: 'Softer gold', expectedVersion: 2 })).version, 8, 'never reuses a version number already in the history');
});
test('SA-072: a rollback restores an earlier version as a NEW version and keeps the history whole', async () => {
  const { db, run } = build(seed()); const before = histOf(db, 'mk-aaa111'); const r = await run('adminThemeRollback', { key: 'mk-aaa111', version: 1, reason: 'Gold was too dark' });
  assert.deepEqual([r.version, r.restoredFrom], [3, 1]); const now = marketItems(db).find((i) => i.key === 'mk-aaa111'); assert.deepEqual([now.gold, now.premium, now.version], ['#c9a24b', false, 3]);
  const h = histOf(db, 'mk-aaa111'); assert.deepEqual(h.map((x) => x.version), [1, 2, 3]); assert.deepEqual(h.slice(0, 2), before, 'earlier versions are never rewritten'); assert.equal(h[2].gold, '#c9a24b');
  const a = audits(db)[0]; assert.equal(a.action, 'theme-rollback'); assert.equal(JSON.parse(a.detail).restoredFrom, 1);
  const hi = seed(); hi['themeHistory/T-SEED20'] = { themeKey: 'mk-aaa111', label: 'x', navy: '#000000', ivory: '#ffffff', gold: '#ff0000', premium: false, version: 7, by: 'a', at: { ms: 1, toMillis: () => 1 } };
  const hb = build(hi); assert.equal((await hb.run('adminThemeRollback', { key: 'mk-aaa111', version: 1, reason: 'Gold was too dark' })).version, 8, 'the rollback never reuses a version number from the history');
  const x = build(seed()); const snap = snapshot(x.db);
  assert.equal(await code(x.run('adminThemeRollback', { key: 'mk-aaa111', version: 1.5, reason: 'Gold was too dark' })), 'invalid-argument'); assert.equal(await code(x.run('adminThemeRollback', { key: 'mk-aaa111', reason: 'Gold was too dark' })), 'invalid-argument');
  for (const bad of [{ key: 'mk-aaa111', version: 9 }, { key: 'mk-nope99', version: 1 }, { key: 'mk-aaa111', version: 1.5 }, { key: 'bad', version: 1 }, { key: 'mk-aaa111' }]) assert.notEqual(await code(x.run('adminThemeRollback', { ...bad, reason: 'Gold was too dark' })), 'ok', JSON.stringify(bad));
  assert.equal(await code(x.run('adminThemeRollback', { key: 'mk-aaa111', version: 1 })), 'invalid-argument'); assert.equal(snapshot(x.db), snap);
  const s2 = seed(); s2['themeHistory/T-SEED10'] = { themeKey: 'mk-aaa111', label: 'Royal Gold', navy: '#0b1f3a', ivory: '#f6efdc', gold: '#8a6a1f', premium: true, version: 3, removed: true, by: 'a', at: { ms: 300, toMillis: () => 300 } };
  assert.match(await msg(build(s2).run('adminThemeRollback', { key: 'mk-aaa111', version: 3, reason: 'Gold was too dark' })), /not available/);
  const s3 = seed(); s3['platformConfig/marketplace'] = { items: [{ ...GOLD, label: 'Royal Gold v2' }, { ...FREE, label: 'Royal Gold' }] }; assert.match(await msg(build(s3).run('adminThemeRollback', { key: 'mk-aaa111', version: 1, reason: 'Gold was too dark' })), /already has this name/);
});
test('SA-071: removing a theme records it, and returns the schools that fall back to the default colours', async () => {
  const { db, run } = build(seed()); const r = await run('adminThemeRemove', { key: 'mk-aaa111', reason: 'Retired for good' });
  assert.deepEqual([r.key, r.version, r.affectedCount], ['mk-aaa111', 3, 2]); assert.deepEqual(r.affected.map((x) => x.id).sort(), ['green-fields', 'north-star']); assert.deepEqual(marketItems(db).map((i) => i.key), ['mk-bbb222']);
  const h = histOf(db, 'mk-aaa111'); assert.deepEqual([h[2].version, h[2].removed, h[2].gold], [3, true, '#8a6a1f']); assert.equal(audits(db)[0].action, 'theme-remove');
  assert.equal(db.store.get('schools/north-star/site/extras').theme, 'mk-aaa111', 'removing a theme does not edit any school');
  const x = build(seed()); const snap = snapshot(x.db); assert.equal(await code(x.run('adminThemeRemove', { key: 'mk-nope99', reason: 'Retired for good' })), 'not-found'); assert.equal(await code(x.run('adminThemeRemove', { key: 'mk-aaa111' })), 'invalid-argument'); assert.equal(await code(x.run('adminThemeRemove', { key: 'x', reason: 'Retired for good' })), 'invalid-argument'); assert.equal(snapshot(x.db), snap);
  assert.equal((await run('adminThemeRemove', { key: 'mk-bbb222', reason: 'Retired for good' })).affectedCount, 0); assert.deepEqual(marketItems(db), []);
});
test('SA-069 and SA-070: assigning a theme changes only the theme, refuses a premium theme without the plan feature, and is audited with before and after', async () => {
  const { db, run } = build(seed()); const r = await run('adminThemeAssign', { schoolId: 'plain-school', theme: 'mk-bbb222', reason: 'Owner asked' }); assert.deepEqual(r, { schoolId: 'plain-school', before: 'royal', after: 'mk-bbb222' });
  assert.equal(db.store.get('schools/plain-school/site/extras').theme, 'mk-bbb222'); const a = audits(db)[0]; assert.deepEqual([a.action, a.schoolId, JSON.parse(a.detail)], ['theme-assign', 'plain-school', { before: 'royal', after: 'mk-bbb222' }]);
  await run('adminThemeAssign', { schoolId: 'north-star', theme: 'classic', reason: 'Owner asked' }); assert.deepEqual(db.store.get('schools/north-star/site/extras'), { theme: 'classic', tv: 2, f1: 'Hobby|text|0|' }, 'the school\'s other site settings are kept');
  const ok = await run('adminThemeAssign', { schoolId: 'north-star', theme: 'mk-aaa111', reason: 'Owner asked' }); assert.equal(ok.after, 'mk-aaa111');
  const before = snapshot(db); assert.match(await msg(run('adminThemeAssign', { schoolId: 'green-fields', theme: 'mk-aaa111', reason: 'Owner asked' })), /premium theme/);
  assert.equal(await code(run('adminThemeAssign', { schoolId: 'green-fields', theme: 'mk-zzz999', reason: 'Owner asked' })), 'failed-precondition'); assert.equal(await code(run('adminThemeAssign', { schoolId: 'green-fields', theme: 'neon', reason: 'Owner asked' })), 'failed-precondition');
  assert.equal(await code(run('adminThemeAssign', { schoolId: 'no-such-school', theme: 'classic', reason: 'Owner asked' })), 'not-found'); assert.equal(await code(run('adminThemeAssign', { schoolId: 'x', theme: 'classic', reason: 'Owner asked' })), 'invalid-argument');
  assert.equal(await code(run('adminThemeAssign', { schoolId: 'green-fields', theme: 'classic' })), 'invalid-argument'); assert.equal(snapshot(db), before);
  const fixed = await run('adminThemeAssign', { schoolId: 'green-fields', theme: 'classic', reason: 'Plan has no premium themes' }); assert.equal(fixed.before, 'mk-aaa111'); const list = await run('adminThemeList', {}); assert.deepEqual(list.problems.map((p) => p.schoolId), ['gone-theme']);
  const bare = build({ 'schools/new-school': { name: 'New' } }); assert.deepEqual(await bare.run('adminThemeAssign', { schoolId: 'new-school', theme: 'royal', reason: 'Owner asked' }), { schoolId: 'new-school', before: '', after: 'royal' }); assert.deepEqual(bare.db.store.get('schools/new-school/site/extras'), { theme: 'royal' });
});
test('SA-071 and SA-072: the history lists versions newest first with what changed in each', async () => {
  const { db, run } = build(seed()); const before = snapshot(db); const r = await run('adminThemeHistory', { key: 'mk-aaa111' }); assert.equal(snapshot(db), before);
  assert.deepEqual(r.versions.map((v) => v.version), [2, 1]); assert.deepEqual(r.versions[0].changes, ['gold', 'premium']); assert.deepEqual(r.versions[1].changes, ['first version']); assert.deepEqual([r.versions[0].by, r.versions[0].atMs, r.live.version], ['admin1', 200, 2]);
  assert.deepEqual((await run('adminThemeHistory', { key: 'mk-bbb222' })).versions.map((v) => v.version), [1]); assert.equal(await code(run('adminThemeHistory', { key: 'x' })), 'invalid-argument');
  const none = await run('adminThemeHistory', { key: 'mk-nope99' }); assert.deepEqual([none.versions.length, none.live], [0, null]);
  await run('adminThemeRemove', { key: 'mk-bbb222', reason: 'Retired for good' }); const gone = await run('adminThemeHistory', { key: 'mk-bbb222' }); assert.deepEqual([gone.versions[0].removed, gone.live], [true, null]);
});
test('SA-067 to SA-072: only a platform administrator may call these; the four that change data ask for the recent-MFA check and the three that only read do not', async () => {
  const b = build(seed()); const names = ['adminThemeList', 'adminThemePreview', 'adminThemeSave', 'adminThemeRollback', 'adminThemeRemove', 'adminThemeAssign', 'adminThemeHistory'];
  for (const n of names) { assert.equal(await code(b.run(n, {}, null)), 'unauthenticated', n); assert.equal(await code(b.run(n, {}, 'teacher')), 'permission-denied', n); }
  const calls = [['adminThemeList', {}], ['adminThemePreview', { draft: DRAFT }], ['adminThemeHistory', { key: 'mk-aaa111' }], ['adminThemeSave', { draft: DRAFT, reason: 'Autumn launch' }], ['adminThemeRollback', { key: 'mk-aaa111', version: 1, reason: 'Gold was too dark' }], ['adminThemeRemove', { key: 'mk-bbb222', reason: 'Retired for good' }], ['adminThemeAssign', { schoolId: 'plain-school', theme: 'classic', reason: 'Owner asked' }]];
  const flags = []; for (const [n, d] of calls) { const mark = b.seen.length; await b.run(n, d); flags.push([n, b.seen[mark][0]]); }
  assert.deepEqual(flags, [['adminThemeList', false], ['adminThemePreview', false], ['adminThemeHistory', false], ['adminThemeSave', true], ['adminThemeRollback', true], ['adminThemeRemove', true], ['adminThemeAssign', true]]);
  for (const n of ['adminThemeSave', 'adminThemeRollback', 'adminThemeRemove', 'adminThemeAssign']) assert.match(bodyOf(n), /requirePlatformAdmin\(request, \{ sensitive: true \}\)/, n);
  for (const n of ['adminThemeList', 'adminThemePreview', 'adminThemeHistory']) assert.doesNotMatch(bodyOf(n), /sensitive: true|\.set\(|\.update\(|\.delete\(|\.create\(|batch\(/, n);
});
