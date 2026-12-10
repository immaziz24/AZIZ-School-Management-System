// AZIZ One Mark 05 Phase 19 (ECO271, ECO273, ECO274): no query needs a composite index, there is an indexes file, and the website opens no live listeners.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const FILES = ['mark4common', 'earnings', 'passport', 'attendance', 'reliability', 'mark5', 'teacherinvite', 'teachersearch', 'employment', 'membership', 'auidapi', 'migrationadapters'];
const ID = /^(docId|__name__|FieldPath\.documentId\(\))$/;

// A query needs a composite index when it mixes a filter on one field with a range or sort on a different field.
function needsComposite(chain) {
  const eq = []; const range = []; const order = [];
  for (const m of chain.matchAll(/\.where\(\s*'([^']+)'\s*,\s*'([^']+)'/g)) (m[2] === '==' || m[2] === 'in' ? eq : range).push(m[1]);
  for (const m of chain.matchAll(/\.orderBy\(\s*([^),]+)/g)) { const f = m[1].trim().replace(/^'|'$/g, ''); if (!ID.test(f)) order.push(f); }
  const others = new Set([...range, ...order]);
  if (others.size > 1) return 'two different range or sort fields';
  const [o] = [...others]; if (o && eq.some((e) => e !== o)) return 'a filter on ' + eq.find((e) => e !== o) + ' with a range or sort on ' + o;
  return '';
}

test('ECO271 the scan itself works: it flags a query that would need a composite index', () => {
  assert.ok(needsComposite("collection('a').where('x', '==', 1).orderBy('y').get()"));
  assert.ok(needsComposite("collection('a').where('x', '==', 1).where('y', '>=', 2).get()"));
  assert.equal(needsComposite("collection('a').where('x', '==', 1).where('z', '==', 2).orderBy(docId).get()"), '');
  assert.equal(needsComposite("collection('a').where('d', '>=', 1).where('d', '<=', 2).limit(5).get()"), '');
});

test('ECO271 no query in the Mark 1 to Mark 5 server files needs a composite index', () => {
  const bad = [];
  for (const f of FILES) {
    let src; try { src = rd('functions/' + f + '.js'); } catch { continue; }
    for (const m of src.matchAll(/collection(?:Group)?\([^)]*\)(?:\s*\.\s*\w+\((?:[^()]|\([^()]*\))*\))*/g)) { const why = needsComposite(m[0]); if (why) bad.push(f + ': ' + why + ' :: ' + m[0].slice(0, 120)); }
  }
  assert.deepEqual(bad, []);
});

test('ECO271 queries the code builds in two steps are checked by hand and stay index-free', () => {
  const m = rd('functions/mark5.js');
  assert.match(m, /where\('type', '==', wantType\)/); assert.match(m, /query\.where\('status', '==', status\)/); assert.match(m, /query\.orderBy\(docId\)/);
});

test('ECO271 the indexes file exists, is wired in firebase.json, and is empty because none is needed', () => {
  const j = JSON.parse(rd('firestore.indexes.json')); assert.deepEqual(j.indexes, []); assert.deepEqual(j.fieldOverrides, []);
  assert.equal(JSON.parse(rd('firebase.json')).firestore.indexes, 'firestore.indexes.json');
});

test('ECO273 the website opens no live listeners: nothing calls onSnapshot, so there is no per-screen listener count to grow', () => {
  const hits = [];
  for (const f of readdirSync(new URL('../public/', import.meta.url))) { if (!/\.(mjs|js|html)$/.test(f)) continue; if (/onSnapshot\s*\(|\.on\(\s*['"]value['"]/.test(rd('public/' + f))) hits.push(f); }
  assert.deepEqual(hits, []);
});

test('ECO274 the largest list any administrator or teacher call can return is capped, so download size per call has a ceiling', () => {
  const m = rd('functions/mark5.js'); assert.match(m, /Math\.min\(Math\.max\(d\.limit, 1\), 50\)|Math\.min\([^)]*50\)/); assert.match(m, /limit\(/);
  for (const f of ['passport', 'earnings']) for (const x of rd('functions/' + f + '.js').matchAll(/\.limit\((\d+)\)/g)) assert.ok(Number(x[1]) <= 2000, f + ' limit ' + x[1]);
});

test('ECO289 and ECO291 the close-out note exists and names the retention numbers and the open owner items', () => {
  const d = rd('docs/aziz-one-phase19-20-closeout.md'); for (const w of ['365', '730', 'support email', 'lawyer', 'enumeration', 'adminSupportView', 'composite']) assert.ok(d.includes(w), w);
});
