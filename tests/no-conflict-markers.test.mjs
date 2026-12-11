// A file with leftover git merge markers (<<<<<<<, >>>>>>>) cannot load. This stops one from being committed again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const dirs = [['functions', /\.(js|json)$/], ['public', /\.(mjs|js|html|css)$/], ['public/site', /\.(mjs|js|html|css)$/], ['tests', /\.mjs$/], ['scripts', /\.mjs$/]];
test('no file has leftover merge markers', () => {
  const bad = [];
  for (const [dir, re] of dirs) { if (!existsSync(new URL(dir + '/', root))) continue;
    for (const f of readdirSync(new URL(dir + '/', root))) { if (!re.test(f) || f === 'no-conflict-markers.test.mjs') continue;
      const t = readFileSync(new URL(dir + '/' + f, root), 'utf8'); if (/^(<{7} |>{7} |={7}$)/m.test(t.replace(/\r\n/g, '\n'))) bad.push(dir + '/' + f); } }
  assert.deepEqual(bad, []);
});
