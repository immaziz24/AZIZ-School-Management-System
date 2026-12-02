// Mark 1, batch B2 (SA-151, SA-012, SA-013, SA-169): rules for the directory. Pure code, no database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r/g, '');
const block = src.match(/\/\/ --- directory rules begin[\s\S]*?\/\/ --- directory rules end ---/)[0].replace(/\/\/ --- [a-z ]+ (begin|end)[^\n]*/g, '');
const { dirPageSize, dirSegments, dirCursorEncode, dirCursorDecode, dirSearchVariants, dirRow, dirStatusOk, DIR_FAMILIES } =
  new Function(block + '\nreturn { dirPageSize, dirSegments, dirCursorEncode, dirCursorDecode, dirSearchVariants, dirRow, dirStatusOk, DIR_FAMILIES };')();

test('page size: default 25, never below 1, never above 50, junk falls back', () => {
  assert.equal(dirPageSize(undefined), 25); assert.equal(dirPageSize('abc'), 25); assert.equal(dirPageSize(0), 1); assert.equal(dirPageSize(-5), 1);
  assert.equal(dirPageSize(9999), 50); assert.equal(dirPageSize(10.9), 10); assert.equal(dirPageSize('30'), 30);
});
test('segments: all = schools then institutions; one family = one list; tuition and coaching filter by type', () => {
  assert.deepEqual(dirSegments('all'), [{ coll: 'schools' }, { coll: 'institutions' }]);
  assert.deepEqual(dirSegments('school'), [{ coll: 'schools' }]);
  assert.deepEqual(dirSegments('tuition'), [{ coll: 'institutions', type: 'tuition' }]);
  assert.deepEqual(dirSegments('coaching'), [{ coll: 'institutions', type: 'coaching' }]);
  assert.deepEqual(dirSegments('anything'), dirSegments('all'));
  assert.deepEqual(DIR_FAMILIES, ['all', 'school', 'tuition', 'coaching']);
});
test('cursor round trip, and every tampered cursor is refused', () => {
  const c = { seg: 1, after: 'ins-abc123' };
  assert.deepEqual(dirCursorDecode(dirCursorEncode(c), 2), c);
  assert.deepEqual(dirCursorDecode('', 2), { seg: 0, after: '' }); assert.deepEqual(dirCursorDecode(undefined, 2), { seg: 0, after: '' });
  const bad = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  for (const raw of ['!!!', 'e30', bad({ s: 5, a: 'x' }), bad({ s: -1, a: 'x' }), bad({ s: 0, a: 'a/b' }), bad({ s: 0, a: 'x'.repeat(121) }), bad({ s: '0', a: 'x' }), bad({ s: 0 }), 'x'.repeat(300), 42, {}]) {
    assert.equal(dirCursorDecode(raw, 2), null, 'should refuse ' + String(raw).slice(0, 30));
  }
  assert.equal(dirCursorDecode(dirCursorEncode({ seg: 1, after: 'x' }), 1), null, 'segment outside this family');
});
test('search variants cover typed, lower, upper and capitalised forms, and are capped at 40 characters', () => {
  assert.deepEqual(dirSearchVariants(''), []); assert.deepEqual(dirSearchVariants('   '), []);
  const v = dirSearchVariants('  green  valley ');
  assert.ok(v.includes('green valley') && v.includes('GREEN VALLEY') && v.includes('Green Valley'));
  assert.equal(new Set(v).size, v.length);
  assert.equal(dirSearchVariants('x'.repeat(100))[0].length, 40);
});
test('school row: status comes from billing, archived wins, no billing means no plan', () => {
  const ms = { toMillis: () => 1700000000000 };
  const d = { name: 'Green Valley', contactEmail: 'o@x.test', address: 'Kolkata', createdAt: ms, secret: 'must not appear' };
  assert.deepEqual(dirRow('schools', 's1', d, { status: 'trial', plan: 'basic', monthlyPrice: 999 }), { family: 'school', id: 's1', name: 'Green Valley', ownerEmail: 'o@x.test', city: 'Kolkata', status: 'trial', plan: 'basic', createdMs: 1700000000000 });
  assert.equal(dirRow('schools', 's1', d, null).status, 'no plan');
  assert.equal(dirRow('schools', 's1', { ...d, archived: true }, { status: 'active' }).status, 'archived');
});
test('institution row: type decides the family, only whitelisted fields leave, long text is cut', () => {
  const r = dirRow('institutions', 'ins-1', { type: 'coaching', name: 'N'.repeat(300), ownerEmail: 'a@b.test', status: 'suspended', planId: 'coaching_free', profile: { locality: 'Howrah' }, limits: { a: 1 }, usage: { b: 2 }, ownerUid: 'u' });
  assert.deepEqual(Object.keys(r).sort(), ['city', 'createdMs', 'family', 'id', 'name', 'ownerEmail', 'plan', 'status']);
  assert.equal(r.family, 'coaching'); assert.equal(r.name.length, 120); assert.equal(r.city, 'Howrah'); assert.equal(r.status, 'suspended');
  assert.equal(dirRow('institutions', 'i', { type: 'weird' }).family, 'tuition');
  assert.equal(dirRow('institutions', 'i', {}).status, 'active');
});
test('status filter: empty means everything, otherwise exact', () => {
  assert.equal(dirStatusOk({ status: 'trial' }, ''), true); assert.equal(dirStatusOk({ status: 'trial' }, 'trial'), true); assert.equal(dirStatusOk({ status: 'trial' }, 'active'), false);
});
test('the callable checks the platform administrator first, and the screen is registered everywhere it must be', () => {
  const fnText = src.slice(src.indexOf('exports.adminDirectoryList'), src.indexOf('exports.adminDirectoryList') + 400);
  assert.match(fnText, /onCall\([^)]*\)[^\n]*\n\s*await requirePlatformAdmin\(request\);/);
  assert.match(src, /dirCursorDecode\(d\.cursor, segs\.length\)/);
  const mod = readFileSync(new URL('../public/directory-admin.mjs', import.meta.url), 'utf8');
  assert.match(mod, /adminDirectoryList/); assert.doesNotMatch(mod, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8'), /name === 'directory'[\s\S]{0,200}directory-admin\.mjs/);
  assert.match(readFileSync(new URL('../public/admin.html', import.meta.url), 'utf8'), /data-r="directory"/);
  assert.match(readFileSync(new URL('../.htaccess', import.meta.url), 'utf8'), /directory-admin\\\.mjs|directory-admin\.mjs/);
});
