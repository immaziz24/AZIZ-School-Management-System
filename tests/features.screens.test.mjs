// Mark 3, batch B5: the feature checks screen is wired in, shows server text as plain text, and calls only functions that exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/features-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-074 to SA-080: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'featurechecks'\) \{ const m = await import\('\.\/features-admin\.mjs\?v=[^']+'\); await m\.viewFeatureChecks\(/); assert.match(admin, /featurechecks: 'Feature checks'/);
  assert.match(html, /data-r="featurechecks" href="#\/featurechecks"/); assert.match(htaccess, /\|features-admin\\\.mjs\|/); assert.match(cmd, /tests\/features\.test\.mjs tests\/features\.screens\.test\.mjs/);
});
test('the screen calls only the five feature functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/(?:call|run)\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminFeatureApply', 'adminFeatureDrift', 'adminFeatureExplain', 'adminFeatureHistory', 'adminFeaturePreview']); for (const n of called) assert.ok(new RegExp('exports\\.' + n + ' = onCall').test(fns), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
});
test('saving the correct settings always asks for a reason, and the role list on the screen is the one the server accepts', () => {
  assert.match(screen, /ask\(toast, schoolId \? 'Why save/); assert.match(screen, /reason, schoolId/);
  const grab = (text, name) => new Function('return ' + text.match(new RegExp('const ' + name + ' = (\\[[^;]*\\]);'))[1])(); assert.deepEqual(grab(screen, 'ROLES'), grab(fns, 'FC_ROLES')); assert.deepEqual(grab(fns, 'FC_ROLES'), grab(admin, 'ROLE_NAMES'));
});
