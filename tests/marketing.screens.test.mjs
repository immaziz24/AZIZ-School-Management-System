// Mark 4, batch B7: the marketing screen is wired in, shows server text as plain text, calls only functions that exist, and the signup page sends the source safely.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const screen = read('public/marketing-admin.mjs'); const admin = read('public/admin.mjs'); const html = read('public/admin.html'); const htaccess = read('.htaccess'); const cmd = read('tests/run-tests.cmd'); const fns = read('functions/index.js'); const reg = read('public/register.mjs'); const regHtml = read('public/site/tuition-teacher.html');

test('SA-241 to SA-245: the screen is routed, titled, linked in the sidebar and allowed through the web server whitelist', () => {
  assert.match(admin, /name === 'marketing'\) \{ const m = await import\('\.\/marketing-admin\.mjs\?v=[^']+'\); await m\.viewMarketingTools\(/); assert.match(admin, /marketing: 'Marketing and referrals'/);
  assert.match(html, /data-r="marketing" href="#\/marketing"/); assert.match(htaccess, /\|marketing-admin\\\.mjs\|/); assert.match(cmd, /tests\/marketing\.test\.mjs tests\/marketing\.screens\.test\.mjs/);
});
test('the screen calls only the eight marketing functions, every one exists on the server, and it uses plain text only and never writes from the browser', () => {
  const called = [...new Set([...screen.matchAll(/call\('(admin[A-Za-z]+)'/g)].map((m) => m[1]))].sort(); assert.deepEqual(called, ['adminCampaignList', 'adminCampaignSave', 'adminMarketingReport', 'adminPartnerList', 'adminPartnerSave', 'adminRewardAdd', 'adminRewardList', 'adminRewardSetStatus']);
  for (const n of called) assert.match(fns, new RegExp('exports\\.' + n + ' = onCall'), n);
  assert.doesNotMatch(screen, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/); assert.doesNotMatch(screen, /firebase-firestore|firebase-storage|setDoc|writeBatch|updateDoc|deleteDoc|addDoc|deleteObject/);
});
test('rewards ask for a reason and a confirmation, say that payouts are made by hand, and the campaign tab says link clicks are not tracked', () => {
  assert.match(screen, /ask\(toast, 'Why is this reward being recorded\?'\)/); assert.match(screen, /ask\(toast, 'Why is this reward being marked '/); assert.match(screen, /window\.confirm\('Record a reward/); assert.match(screen, /window\.confirm\('Mark this '/);
  assert.match(screen, /Payouts are made by hand outside AZIZ/); assert.match(screen, /Link clicks are not tracked, only signups/); assert.match(screen, /A code cannot be changed after it is created/);
});
test('SA-245: the signup page keeps the link tags for 30 days, sends them once after the account is created, never blocks or fails the signup, and the page version was bumped', () => {
  assert.match(reg, /utm_source[\s\S]*utm_medium[\s\S]*utm_campaign[\s\S]*ref/); assert.match(reg, /30 \* 86400000/); assert.match(reg, /if \(r\.created && r\.tenantId\) await sendSource\(r\.tenantId\)/); assert.match(reg, /'recordSignupSource'/); assert.match(reg, /Promise\.race\(\[send, new Promise\(\(res\) => setTimeout\(res, 2500\)\)\]\)/);
  const sendBody = reg.slice(reg.indexOf('async function sendSource'), reg.indexOf('async function provision')); assert.match(sendBody, /catch \(e\)/); assert.doesNotMatch(sendBody, /throw/); assert.ok(reg.indexOf('sendSource(r.tenantId)') > reg.indexOf("call('registerInstitution'"));
  assert.match(regHtml, /register\.mjs\?v=tc-10/); assert.doesNotMatch(reg, /localStorage\.setItem\(ATTR_KEY[^)]*password/i);
});
