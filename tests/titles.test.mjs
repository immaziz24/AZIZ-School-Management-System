// Super Admin screen titles and the dashboard retry message. Reads the page source only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../public/admin.mjs', import.meta.url), 'utf8');

test('every newer screen sets its own page title before it loads', () => {
  const m = src.match(/const NEW_TITLES = \{([^}]*)\}/);
  assert.ok(m, 'NEW_TITLES map exists');
  for (const k of ['directory', 'explorer', 'privacy', 'alerts', 'tenant', 'compare', 'duplicates']) {
    assert.match(m[1], new RegExp('\\b' + k + ':'), k + ' has a title');
    assert.ok(src.includes("name === '" + k + "'"), k + ' is routed');
  }
  assert.ok(src.indexOf('if (NEW_TITLES[name]) setCrumbs(NEW_TITLES[name]);') < src.indexOf("else if (name === 'directory')"), 'title is set before the screen loads');
});

test('dashboard shows a retry message when the server call fails', () => {
  const start = src.indexOf('async function viewDashboard()');
  const body = src.slice(start, start + 1800);
  assert.match(body, /catch \(e\)/);
  assert.match(body, /Try again/);
  assert.match(body, /viewDashboard\(\)/);
});
