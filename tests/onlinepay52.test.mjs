// Batch 52: the school's own Razorpay set-up is a tab of Fees & Finance named Online Payment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const f = readFileSync(new URL('../public/fin-centre.mjs', import.meta.url), 'utf8');
test('Online Payment tab next to Fee Settings, owner only, switched on and off; the box stays in the page', () => {
  assert.match(f, /\['feesettings', 'Fee Settings'\], \.\.\.\(st\.canWrite \? \[\['onlinepay', 'Online Payment'\]\] : \[\]\)/);
  assert.match(f, /\['feesettings', 'Fee Settings', null\], \['online', 'Online Payment', 'fee-online-settings'\]/);
  assert.match(f, /const hold = h\('div', \{ hidden: true \}\); if \(onlineBox\) hold\.append\(onlineBox\);/);
  assert.match(f, /tabBar, view, msg, hold\);/); assert.match(f, /if \(onlineBox && onlineBox\.parentNode !== hold\) hold\.append\(onlineBox\);/);
  assert.match(readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8'), /fin-centre\.mjs\?v=fc-(1[1-9]|2[0-9])/);
});
