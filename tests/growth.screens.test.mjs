// Mark 5, batch C2: the growth screen is wired in, calls only its own two functions, shows server text as plain text and says plainly what schools cannot yet do themselves.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/growth-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-246 to SA-250: the screen is routed, titled, linked in the sidebar, allowed through the web server whitelist and listed in the test runner', () => {
  assert.match(admin, /name === 'growth'\) \{ const m = await import\('\.\/growth-admin\.mjs\?v=[^']+'\); await m\.viewGrowth\(/); assert.match(admin, /growth: 'Growth'/);
  assert.match(html, /data-r="growth" href="#\/growth"/); assert.match(html, /admin\.mjs\?v=batch-1(3[4-9]|40)/); assert.match(htaccess, /\|growth-admin\\\.mjs\|/); assert.match(cmd, /tests\/growth\.test\.mjs tests\/growth\.screens\.test\.mjs/);
});
test('the screen calls only the two owner functions that exist on the server, and never reads or writes the database from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('([A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminGrowth', 'adminGrowthSet']);
  const sets = [...screen.matchAll(/save\(\{ kind: '([A-Za-z]+)'/g)].map((m) => m[1]); assert.deepEqual([...new Set(sets)].sort(), ['npsAdd', 'npsVoid', 'settings', 'testimonialSave', 'testimonialStatus']);
  for (const f of ['adminGrowth', 'adminGrowthSet']) assert.match(fns, new RegExp('exports\\.' + f + ' = onCall'));
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|addDoc/);
});
test('the screen shows every block and is honest that scores and testimonials are typed in by the owner, and that expected lifetime is an assumption', () => {
  for (const t of ['Customer acquisition cost', 'Customer lifetime value', 'Geographic growth', 'Satisfaction score (NPS)', 'Testimonials', 'Schools by state', 'Cost to win one', 'Record score', 'Save testimonial', 'They agreed to us using this', 'Schools cannot answer this inside their own app yet', 'Schools cannot send testimonials from their app yet', 'your assumption, not a measurement']) assert.ok(screen.includes(t), t);
  assert.doesNotMatch(screen, /[Rr]eason/, 'no reason box for the owner');
});
