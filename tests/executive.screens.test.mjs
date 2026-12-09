// Mark 5, batch C1: the executive screen is wired in, calls only its own functions, shows server text as plain text and states plainly that suggestions and answers are not an AI model.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/executive-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-291 to SA-300: the screen is routed, titled, linked in the sidebar, allowed through the web server whitelist and listed in the test runner', () => {
  assert.match(admin, /name === 'executive'\) \{ const m = await import\('\.\/executive-admin\.mjs\?v=[^']+'\); await m\.viewExecutive\(/); assert.match(admin, /executive: 'Executive view'/);
  assert.match(html, /data-r="executive" href="#\/executive"/); assert.match(html, /admin\.mjs\?v=batch-1(3[3-9]|40)/); assert.match(htaccess, /\|executive-admin\\\.mjs\|/); assert.match(cmd, /tests\/executive\.test\.mjs tests\/executive\.screens\.test\.mjs/);
});
test('the screen calls only the five owner functions that exist on the server, and never reads or writes the database from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))].sort();
  assert.deepEqual(called, ['adminExecutive', 'adminExecutiveAsk', 'adminExecutiveSet', 'adminExecutiveSimulate']);
  for (const f of called) assert.match(fns, new RegExp('exports\\.' + f + ' = onCall'));
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|addDoc/);
});
test('the screen shows every block, the targets, the layout and the honest wording about rules and keywords', () => {
  for (const t of ['Scorecard', 'This month and last month', 'Schools, tuition and coaching', 'Trend', 'What to look at', 'Growth what-if', 'Ask a question', 'Targets', 'Page layout and saved reports', 'Save a report now', 'They are not an AI model', 'not an AI model', 'not billed here', 'Nothing is emailed'.replace('Nothing is emailed', 'nothing is emailed')]) assert.ok(screen.includes(t), t);
  assert.doesNotMatch(screen, /[Rr]eason/, 'no reason box for the owner');
});
