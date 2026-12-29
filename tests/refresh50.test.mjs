// Batch 50: a refresh stays on the same screen and the same tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const rd = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
test('Set up your school: the address names the open part before the page opens, so a refresh returns to it', () => {
  const u = rd('public/ui.mjs');
  assert.match(u, /history\.pushState\(null, '', '#m=' \+ encodeURIComponent\(key\)\);[^\n]*\n\s*if \(!dash\.querySelector\(':scope > #school-setup\.mod-open'\)\) openModule\(section, true\);/);
  assert.match(u, /setupHub\(dash, launcher, \(section, fromHash\) => open\(section, fromHash\)/);
  assert.match(u, /if \(k\) \{ if \(hashKey\(\) !== k\) history\.replaceState\(null, '', '#m=' \+ encodeURIComponent\(k\)\); select\(k\); \}/);
});
test('school and coaching Fees & Finance keep the tab (and the school its billing month) across a refresh', () => {
  const f = rd('public/fin-centre.mjs');
  assert.match(f, /const KEEP = 'azFin-' \+ schoolId/); assert.match(f, /keep\(\{ on: k \}\)/); assert.match(f, /go\(tabs\.some\(\(t\) => t\[0\] === kept\.on\) \? kept\.on : 'overview'\)/);
  assert.match(f, /keep\(\{ off: k \}\)/); assert.match(f, /let cwMonth = kept\.month \|\| ''/); assert.match(f, /keep\(\{ month: d\.month \}\)/);
  const c = rd('public/fees-ui.mjs'); assert.match(c, /sessionStorage\.getItem\('azFeesTabNow-' \+ tenantId\)/); assert.match(c, /sessionStorage\.setItem\('azFeesTabNow-' \+ S\.tenant, t\)/);
  assert.match(rd('public/sign-in.mjs'), /fin-centre\.mjs\?v=fc-(1[0-9]|2[0-9])/); assert.match(rd('public/institution.mjs'), /fees-ui\.mjs\?v=fx-1[3-9]/); assert.match(rd('public/institution.html'), /institution\.mjs\?v=tc-1[1-9][0-9]-(b(50|6[78]|7[2458]|8[01234])|sa09|ps|pd|ctp|fix|tt|sp)/);
});
