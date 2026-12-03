// Mark 3, batch B7: the theme tools screen is wired in, shows server text as plain text, calls only functions that exist, and never writes to the database from the browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/themes-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const schoolPage = read('public/school.mjs');

test('SA-067 to SA-072: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'themetools'\) \{ const m = await import\('\.\/themes-admin\.mjs\?v=[^']+'\); await m\.viewThemeTools\(/); assert.match(admin, /themetools: 'Theme tools'/);
  assert.match(html, /data-r="themetools" href="#\/themetools"/); assert.match(htaccess, /\|themes-admin\\\.mjs\|/); assert.match(cmd, /tests\/thememarket\.test\.mjs tests\/thememarket\.screens\.test\.mjs/);
  assert.match(admin, /name === 'themes'\) await viewThemes\(\)/, 'the old Themes screen is still there');
});
test('the screen calls only the seven theme functions, every one exists on the server, and it uses plain text only', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminThemeAssign', 'adminThemeHistory', 'adminThemeList', 'adminThemePreview', 'adminThemeRemove', 'adminThemeRollback', 'adminThemeSave']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/);
  assert.doesNotMatch(screen, /firebase-firestore|setDoc|writeBatch|updateDoc|deleteDoc|addDoc/, 'every change goes through a server function');
});
test('every change asks for a reason, an update says which version it started from, and colours are checked before they reach a style', () => {
  assert.match(screen, /ask\(toast, d \? 'Why save a new version of/); assert.match(screen, /expectedVersion: d\.version/); assert.match(screen, /ask\(toast, 'Why remove /); assert.match(screen, /ask\(toast, 'Why go back to version/); assert.match(screen, /const reason = ask\(toast, why\)/);
  assert.match(screen, /if \(!checked\) \{ toast\('Press Check first\.'\)/); assert.match(screen, /const hex = \(v\) => \(\/\^#\[0-9a-fA-F\]\{6\}\$\/\.test\(String\(v\)\)/);
  assert.match(screen, /Removing a theme sends the schools that use it back to the default colours/);
});
test('the preview top bar is the colour the school page and the server use', () => {
  const dim = new Function(screen.match(/const hex = [^\n]*\n/)[0] + screen.match(/const dim = [^\n]*\n/)[0] + 'return dim;')(); const page = new Function(schoolPage.match(/const dim = \(color\) => [^\n]*;/)[0] + '\nreturn dim;')();
  const server = new Function(fns.match(/const tmDim = [^\n]*\n/)[0] + 'return tmDim;')();
  for (const c of ['#0b1f3a', '#ffffff', '#000000', '#c9a24b', '#123456', '#fedcba', '#808080']) { assert.equal(dim(c), page(c), c); assert.equal(dim(c), server(c), c); }
  assert.equal(dim('red'), '#000000', 'a bad colour never reaches a style');
});
