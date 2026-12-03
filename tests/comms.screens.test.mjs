// Mark 4, batch B6: the templates and scheduling screen is wired in, shows server text as plain text, calls only functions that exist, and asks before it schedules, deletes or cancels.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/comms-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js');

test('SA-281 and SA-284: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'comms'\) \{ const m = await import\('\.\/comms-admin\.mjs\?v=[^']+'\); await m\.viewCommsTools\(/); assert.match(admin, /comms: 'Templates and scheduling'/);
  assert.match(html, /data-r="comms" href="#\/comms"/); assert.match(htaccess, /\|comms-admin\\\.mjs\|/); assert.match(cmd, /tests\/comms\.test\.mjs tests\/comms\.screens\.test\.mjs/);
});
test('the screen calls only the six template and schedule functions, every one exists on the server, and it uses plain text only and never writes from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminScheduleCancel', 'adminScheduleCreate', 'adminScheduleList', 'adminSchedulePreview', 'adminTemplateDelete', 'adminTemplateList', 'adminTemplateSave']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/);
});
test('scheduling asks for a reason and a confirmation, cancelling asks for a reason, deleting a template asks to confirm, the time is read as India time, and the screen says email, SMS and WhatsApp are not connected', () => {
  assert.match(screen, /ask\(toast, 'Why is this message being scheduled\?'\)/); assert.match(screen, /window\.confirm\('Schedule "'/); assert.match(screen, /ask\(toast, 'Why is it being cancelled\?'\)/); assert.match(screen, /window\.confirm\('Delete the template/);
  assert.match(screen, /Date\.parse\(at\.value \+ ':00\+05:30'\)/); assert.match(screen, /Email, SMS and WhatsApp are not connected/); assert.match(screen, /up to 15 minutes after/);
});
