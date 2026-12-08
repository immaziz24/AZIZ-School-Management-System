// Every page and module the site loads from its own address must have a rule in .htaccess, or Hostinger answers 404
// and the page that imports it stops working.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const rules = [...read('.htaccess').matchAll(/^RewriteRule (\S+) public\//gm)].map((m) => new RegExp(m[1]));
const served = (name) => rules.some((rule) => rule.test(name));
const LOAD = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+|\bsrc=|<link[^>]*\bhref=)['"](?:\.\/|\/)?([\w.-]+\.(?:mjs|js|css))(?:\?[^'"]*)?['"]/g;

test('every file the pages load is served by .htaccess', () => {
  const missing = new Set();
  for (const file of readdirSync(new URL('public/', root))) {
    if (!/\.(mjs|html)$/.test(file)) continue;
    for (const [, name] of read('public/' + file).matchAll(LOAD)) if (!served(name)) missing.add(name + ' (loaded by ' + file + ')');
  }
  assert.deepEqual([...missing].sort(), []);
});

test('the bus driver page has an address', () => assert.ok(served('track.html')));
