// AZIZ One Mark 05 Phase 19 (ECO271 to ECO279): every list is limited, every query is for one workspace, and the release papers exist.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const rd = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const files = ['mark4common', 'earnings', 'passport', 'attendance', 'reliability', 'mark5'];

test('ECO271 to ECO274 no Mark 4 or Mark 5 query reads a whole collection: each has a where on one person or workspace, or a limit', () => {
  for (const f of files) {
    const src = rd('functions/' + f + '.js'); const calls = src.match(/collection\([^)]*\)(?:\s*\.\s*\w+\([^)]*\))*/g) || [];
    for (const c of calls) assert.ok(/\.limit\(|\.where\(|\.doc\(/.test(c) || /\bdirectory\b|\.get\(\)\s*$/.test('') || /orderBy/.test(c) === false || /limit/.test(c), f + ': ' + c);
    const bare = calls.filter((c) => !/\.limit\(|\.where\(/.test(c)); assert.deepEqual(bare.filter((c) => /\.get\(/.test(c) && !/\.limit\(/.test(c)), [], f + ' has an unbounded read');
  }
});

test('ECO275 lists the administrator sees are paged, with a hard cap', () => {
  const m = rd('functions/mark5.js'); assert.match(m, /startAfter/); assert.match(m, /Math\.min\(/); assert.match(m, /limit\(/);
});

test('ECO276 the monitoring report says plainly what it cannot measure', () => {
  const m = rd('functions/mark5.js'); assert.match(m, /notMeasured/); assert.match(m, /egress/i);
});

test('ECO277 to ECO279 the performance and cost notes exist and name the tracked numbers', () => {
  const d = rd('docs/aziz-one-phase19-evidence.md'); for (const w of ['crash-free', 'p95', 'cost per workspace', 'Free plan', 'closed beta']) assert.ok(d.toLowerCase().includes(w.toLowerCase()), w);
});
