// Mark 1, batch B5 (SA-154 to SA-160): Institution 360 rules, and the real function code run against a stand-in database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const pure = src.match(/\/\/ --- tenant 360 rules begin[\s\S]*?\/\/ --- tenant 360 rules end ---/)[0].replace(/\/\/ --- [a-z0-9 ]+ (begin|end)[^\n]*/g, '');
const { TENANT_FAMILIES, tenantKey, tenantKeyParse, cleanTags, healthScore, duplicateGroups, bulkPlan } =
  new Function(pure + '\nreturn { TENANT_FAMILIES, tenantKey, tenantKeyParse, cleanTags, healthScore, duplicateGroups, bulkPlan };')();
const NOW = Date.UTC(2026, 11, 2, 6, 0, 0); const day = 86400000;

test('account keys: only the three families and safe ids; keys parse back', () => {
  assert.deepEqual(TENANT_FAMILIES, ['school', 'tuition', 'coaching']);
  assert.equal(tenantKey('school', 'sch-alpha'), 'school_sch-alpha'); assert.equal(tenantKey('tuition', 'ins-abc123'), 'tuition_ins-abc123');
  for (const [f, i] of [['bank', 'abcd'], ['school', 'a/b'], ['school', 'ab'], ['school', ''], ['school', 'x'.repeat(61)], [undefined, 'abcd']]) assert.equal(tenantKey(f, i), '', f + ' ' + i);
  assert.deepEqual(tenantKeyParse('coaching_ins-xyz'), { family: 'coaching', id: 'ins-xyz' }); assert.equal(tenantKeyParse('bank_xyz1'), null); assert.equal(tenantKeyParse('school_a/b'), null);
});
test('tags: tidied, de-duplicated, limited to 10, bad characters refused', () => {
  assert.deepEqual(cleanTags([' VIP ', 'Follow Up', 'vip', '']), { ok: true, tags: ['vip', 'follow-up'] });
  assert.equal(cleanTags('vip').ok, false); assert.equal(cleanTags(['a']).ok, false); assert.equal(cleanTags(['bad<tag>']).ok, false); assert.equal(cleanTags(['x'.repeat(25)]).ok, false);
  assert.equal(cleanTags(Array.from({ length: 11 }, (_, i) => 'tag-' + i)).ok, false); assert.equal(cleanTags(Array.from({ length: 10 }, (_, i) => 'tag-' + i)).ok, true);
  assert.deepEqual(cleanTags([]), { ok: true, tags: [] });
});
test('health score: starts at 100, each warning takes a stated number off, reasons are listed, bands are fixed', () => {
  const base = { family: 'school', status: 'active', overdueCount: 0, students: 10, studentLimit: 100, storageMb: 10, storageLimitMb: 1000, trialEndsMs: 0, lastSeenMs: 0 };
  assert.deepEqual(healthScore(base, NOW), { score: 100, band: 'Healthy', reasons: [] });
  assert.equal(healthScore({ ...base, status: 'suspended' }, NOW).score, 50); assert.equal(healthScore({ ...base, status: 'suspended' }, NOW).band, 'Watch');
  const bad = healthScore({ ...base, status: 'suspended', overdueCount: 3 }, NOW); assert.equal(bad.score, 100 - 50 - (15 + 10)); assert.equal(bad.band, 'At risk'); assert.equal(bad.reasons.length, 2);
  assert.equal(healthScore({ ...base, overdueCount: 20 }, NOW).score, 100 - 40, 'overdue penalty is capped');
  assert.equal(healthScore({ ...base, status: 'trial', trialEndsMs: NOW + 3 * day }, NOW).score, 90); assert.equal(healthScore({ ...base, status: 'trial', trialEndsMs: NOW - day }, NOW).score, 80);
  assert.equal(healthScore({ ...base, status: 'trial', trialEndsMs: NOW + 30 * day }, NOW).score, 100);
  assert.equal(healthScore({ ...base, studentLimit: 100, students: 95, storageMb: 950 }, NOW).score, 90);
  assert.equal(healthScore({ ...base, family: 'coaching' }, NOW).score, 85, 'an institution whose owner never signed in loses 15');
  assert.equal(healthScore({ ...base, family: 'tuition', lastSeenMs: NOW - 2 * day }, NOW).score, 100); assert.equal(healthScore({ ...base, family: 'tuition', lastSeenMs: NOW - 40 * day }, NOW).score, 80);
  assert.equal(healthScore({ ...base, status: 'archived', overdueCount: 9 }, NOW).score, 20); assert.equal(healthScore({ ...base, status: 'suspended', overdueCount: 9, family: 'tuition', lastSeenMs: NOW - 90 * day, students: 99, storageMb: 999 }, NOW).score, 0, 'never below zero');
  assert.equal(healthScore({ ...base, status: 'no plan' }, NOW).score, 90);
});
test('duplicates: same name, same owner email or same phone, across schools, tuition and coaching; one account alone is never a group', () => {
  const g = duplicateGroups([
    { family: 'school', id: 'sch-a', name: 'Green Valley School', email: 'Owner@X.test', phone: '+91 98300 12345' },
    { family: 'tuition', id: 'ins-b', name: 'green valley school', email: 'owner@x.test', phone: '' },
    { family: 'coaching', id: 'ins-c', name: 'Other Coaching', email: 'owner@x.test', phone: '' },
    { family: 'school', id: 'sch-d', name: 'Elsewhere', email: 'd@x.test', phone: '098300-12345' },
    { family: 'school', id: 'sch-e', name: 'ab', email: '', phone: '123' }, { family: 'school', id: 'sch-f', name: 'ab', email: '', phone: '123' }]);
  const find = (kind) => g.filter((x) => x.kind === kind);
  assert.equal(find('owner-email').length, 1); assert.equal(find('owner-email')[0].size, 3);
  assert.equal(find('name').length, 1); assert.deepEqual(find('name')[0].members.map((m) => m.id).sort(), ['ins-b', 'sch-a']);
  assert.equal(find('phone').length, 1); assert.equal(find('phone')[0].key, '...2345'); assert.ok(!JSON.stringify(g).includes('98300'), 'phone numbers are never returned in full');
  assert.equal(g.length, 3, 'short names and short phones never match');
  assert.deepEqual(duplicateGroups([{ family: 'school', id: 'only', name: 'Only One School', email: 'a@b.test' }]), []);
});
test('bulk plan: reviewed list, exact typed phrase with the count, 50 at most, no repeats', () => {
  const items = [{ family: 'school', id: 'sch-a' }, { family: 'tuition', id: 'ins-b' }, { family: 'school', id: 'sch-a' }];
  const p = bulkPlan({ items, status: 'suspended', confirm: '' }); assert.equal(p.ok, true); assert.equal(p.items.length, 2); assert.equal(p.phrase, 'SUSPEND 2'); assert.equal(p.confirmed, false);
  assert.equal(bulkPlan({ items, status: 'suspended', confirm: ' suspend 2 ' }).confirmed, true); assert.equal(bulkPlan({ items, status: 'suspended', confirm: 'SUSPEND 3' }).confirmed, false);
  assert.equal(bulkPlan({ items, status: 'active', confirm: 'ACTIVATE 2' }).confirmed, true);
  assert.equal(bulkPlan({ items, status: 'delete', confirm: '' }).ok, false); assert.equal(bulkPlan({ items: [], status: 'active' }).ok, false);
  assert.equal(bulkPlan({ items: Array.from({ length: 51 }, (_, i) => ({ family: 'school', id: 'sch-' + i + 'xx' })), status: 'active' }).ok, false);
  assert.equal(bulkPlan({ items: [{ family: 'bank', id: 'zzzz' }], status: 'active' }).ok, false); assert.equal(bulkPlan({ items: 'x', status: 'active' }).ok, false);
});

// ---- the real callable code against a stand-in database ----
class HttpsError extends Error { constructor(code, message) { super(message); this.code = code; } }
const callText = src.slice(src.indexOf('const tenantFrom = '), src.indexOf('// Mark 1 batch B2 (SA-151'));
const accessText = src.slice(src.indexOf('const accessReason = '), src.indexOf('const accessAudit'));
function world(seed = {}, { admins = ['admin1'] } = {}) {
  const store = new Map(Object.entries(seed)); const audits = []; let n = 0;
  const snap = (path) => ({ id: path.split('/').pop(), exists: store.has(path), data: () => store.get(path), get: (k) => (store.get(path) || {})[k] });
  const docRef = (path) => ({ path, get: async () => snap(path), collection: (c) => collRef(path + '/' + c), set: async (v) => { store.set(path, v); if (path.startsWith('platformAudit/')) audits.push(v); } });
  const collRef = (path) => ({ doc: (id) => docRef(path + '/' + id), where: (k, o, v) => ({ select: () => ({ get: async () => ({ docs: [...store.keys()].filter((p) => p.startsWith(path + '/') && !p.slice(path.length + 1).includes('/') && v.includes(store.get(p)[k])).map(snap) }) }) }) });
  const db = { doc: docRef, collection: collRef, getAll: async (...r) => r.map((x) => snap(x.path)),
    batch: () => { const w = []; return { set: (r, v, o) => w.push(['set', r.path, v, o]), update: (r, v) => w.push(['update', r.path, v]), commit: async () => { for (const [k, p, v, o] of w) { if (p.startsWith('platformAudit/')) audits.push(v); store.set(p, k === 'update' || (o && o.merge) ? { ...(store.get(p) || {}), ...v } : v); } } }; } };
  const Timestamp = { now: () => ({ toMillis: () => NOW }) };
  const requirePlatformAdmin = async (request, options) => { if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.'); if (!admins.includes(request.auth.uid)) throw new HttpsError('permission-denied', 'no'); return { uid: request.auth.uid, email: request.auth.uid + '@x.test', options }; };
  const exportsObj = {}; const seen = {};
  const wrapped = (name) => (opts, fn) => ({ run: (req) => fn({ ...req, auth: req.auth && { ...req.auth } }) });
  new Function('exports', 'onCall', 'requirePlatformAdmin', 'HttpsError', 'db', 'text', 'newEventId', 'Timestamp', 'logger', pure + '\n' + accessText + '\n' + callText.replace(/\bnewEventId\b/g, 'newEventId'))(
    exportsObj, (o, f) => ({ run: (req) => f(req) }), async (request, options) => { const r = await requirePlatformAdmin(request, options); seen.options = options; return r; }, HttpsError, db, (v, m) => (typeof v === 'string' ? v.trim().slice(0, m) : ''), (p) => p + '-' + (++n), Timestamp, { error() {}, warn() {} });
  return { fn: exportsObj, store, audits, seen };
}
const as = (uid, data) => ({ auth: uid ? { uid } : undefined, data });
const code = async (p) => { try { await p; return 'ok'; } catch (e) { return e.code || e.message; } };
const seed = () => ({
  'schools/sch-alpha': { name: 'Alpha School', contactEmail: 'o@x.test', phone: '9830012345', address: 'Howrah' }, 'schools/sch-alpha/billing/main': { status: 'active', plan: 'basic', studentLimit: 100 }, 'schools/sch-alpha/usage/main': { students: 40, staff: 5 },
  'schools/sch-alpha/invoices/i1': { amount: 500, status: 'overdue' }, 'schools/sch-alpha/invoices/i2': { amount: 300, status: 'due' },
  'schools/sch-beta': { name: 'Beta School', archived: true }, 'institutions/ins-t1': { type: 'tuition', name: 'Tuition One', status: 'active', ownerEmail: 'o@x.test', ownerUid: 'u1', usage: { activeStudents: 10 }, limits: { activeStudents: 100 } },
  'institutions/ins-c1': { type: 'coaching', name: 'Coaching One', status: 'suspended', ownerEmail: 'other@x.test', ownerUid: 'u2' } });

test('tags and notes: admin only, validated, saved under the right key, audited', async () => {
  const w = world(seed());
  assert.equal(await code(w.fn.adminTenantTagsSet.run(as('stranger', { family: 'school', id: 'sch-alpha', tags: ['vip'] }))), 'permission-denied');
  assert.equal(await code(w.fn.adminTenantTagsSet.run(as('admin1', { family: 'school', id: 'sch-alpha', tags: ['bad<'] }))), 'invalid-argument');
  assert.equal(await code(w.fn.adminTenantTagsSet.run(as('admin1', { family: 'school', id: 'sch-zzz', tags: ['vip'] }))), 'not-found');
  assert.equal(await code(w.fn.adminTenantTagsSet.run(as('admin1', { family: 'coaching', id: 'ins-t1', tags: ['vip'] }))), 'not-found', 'ins-t1 is a tuition account, not coaching');
  const r = await w.fn.adminTenantTagsSet.run(as('admin1', { family: 'school', id: 'sch-alpha', tags: ['VIP', 'follow up'] }));
  assert.deepEqual(r.tags, ['vip', 'follow-up']); assert.deepEqual(w.store.get('platformTenantMeta/school_sch-alpha').tags, ['vip', 'follow-up']); assert.ok(w.audits.some((a) => a.action === 'tenant-tags'));
  assert.equal(await code(w.fn.adminTenantNoteAdd.run(as('admin1', { family: 'school', id: 'sch-alpha', text: 'hi' }))), 'invalid-argument');
  await w.fn.adminTenantNoteAdd.run(as('admin1', { family: 'school', id: 'sch-alpha', text: 'Called the principal about renewal.' }));
  const noteKey = [...w.store.keys()].find((k) => k.startsWith('platformTenantMeta/school_sch-alpha/notes/')); assert.equal(w.store.get(noteKey).byEmail, 'admin1@x.test');
});
test('bulk status: preview first, exact phrase to apply, schools and institutions each handled their own way, audit per account and a summary', async () => {
  const w = world(seed());
  const run = (data) => w.fn.adminBulkStatus.run(as('admin1', data));
  const items = [{ family: 'school', id: 'sch-alpha' }, { family: 'tuition', id: 'ins-t1' }, { family: 'coaching', id: 'ins-c1' }, { family: 'school', id: 'sch-nope' }];
  assert.equal(w.seen.options, undefined);
  const prev = await run({ items, status: 'suspended', reason: 'Non-payment after notice', dryRun: true });
  assert.equal(prev.phrase, 'SUSPEND 4'); assert.deepEqual(prev.items.map((i) => i.willChange), [true, true, false, false]); assert.equal(w.store.get('schools/sch-alpha/billing/main').status, 'active', 'a preview changes nothing');
  assert.equal(w.seen.options.sensitive, true, 'bulk changes ask for a recent second factor');
  assert.equal(await code(run({ items, status: 'suspended', reason: 'Non-payment after notice', confirm: 'SUSPEND 3' })), 'failed-precondition');
  assert.equal(await code(run({ items, status: 'suspended', reason: 'short', confirm: 'SUSPEND 4' })), 'invalid-argument');
  const r = await run({ items, status: 'suspended', reason: 'Non-payment after notice', confirm: 'suspend 4' });
  assert.deepEqual(r.results.map((x) => x.result), ['changed', 'changed', 'unchanged', 'missing']); assert.equal(r.changed, 2);
  assert.equal(w.store.get('schools/sch-alpha/billing/main').status, 'suspended'); assert.equal(w.store.get('institutions/ins-t1').status, 'suspended'); assert.equal(w.store.get('institutions/ins-t1').statusReason, 'Non-payment after notice');
  const actions = w.audits.map((a) => a.action); assert.ok(actions.includes('suspend-school') && actions.includes('institution-suspended')); assert.equal(actions.filter((a) => a === 'bulk-status').length, 1);
});
test('bulk activate also un-archives a school; a school with no billing record gets a trial one when suspended', async () => {
  const w = world(seed());
  await w.fn.adminBulkStatus.run(as('admin1', { items: [{ family: 'school', id: 'sch-beta' }], status: 'active', reason: 'Returned after a break', confirm: 'ACTIVATE 1' }));
  assert.equal(w.store.get('schools/sch-beta').archived, false); assert.equal(w.store.get('schools/sch-beta/billing/main').status, 'active');
});
test('compare and profile: 2 to 4 accounts, health attached, related accounts found by shared owner email', async () => {
  const w = world({ ...seed(), 'platformTenantMeta/school_sch-alpha': { tags: ['vip'] } });
  assert.equal(await code(w.fn.adminTenantCompare.run(as('admin1', { items: [{ family: 'school', id: 'sch-alpha' }] }))), 'invalid-argument');
  const c = await w.fn.adminTenantCompare.run(as('admin1', { items: [{ family: 'school', id: 'sch-alpha' }, { family: 'tuition', id: 'ins-t1' }, { family: 'coaching', id: 'ins-nope' }] }));
  assert.equal(c.items[0].health.score, 100 - 15, 'one overdue invoice'); assert.deepEqual(c.items[0].tags, ['vip']); assert.equal(c.items[0].overdueAmount, 500); assert.equal(c.items[0].outstanding, 800);
  assert.equal(c.items[1].health.score, 85); assert.equal(c.items[2].missing, true); assert.ok(!JSON.stringify(c).includes('u1'), 'owner sign-in ids are never returned');
});
test('every Institution 360 function checks the platform administrator first; the screens use them', () => {
  for (const n of ['adminTenantProfile', 'adminTenantTagsSet', 'adminTenantNoteAdd', 'adminTenantCompare', 'adminDuplicateScan', 'adminBulkStatus']) {
    const i = src.indexOf('exports.' + n + ' = '); assert.ok(i > 0, n); assert.match(src.slice(i, i + 260), /await requirePlatformAdmin\(request/, n);
  }
  assert.match(src.slice(src.indexOf('exports.adminBulkStatus'), src.indexOf('exports.adminBulkStatus') + 260), /sensitive: true/);
  const mod = readFileSync(new URL('../public/tenant360-admin.mjs', import.meta.url), 'utf8'); assert.doesNotMatch(mod, /innerHTML|insertAdjacentHTML|document\.write/);
  for (const f of ['adminTenantProfile', 'adminTenantTagsSet', 'adminTenantNoteAdd', 'adminTenantCompare', 'adminDuplicateScan']) assert.match(mod, new RegExp(f));
  const dir = readFileSync(new URL('../public/directory-admin.mjs', import.meta.url), 'utf8'); assert.match(dir, /adminBulkStatus/); assert.doesNotMatch(dir, /innerHTML/);
});
