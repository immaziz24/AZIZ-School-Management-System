import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLoginLock, waitText } from '../public/login-throttle.mjs';
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };

test('WA002 throttle: 4 wrong tries are free, the 5th starts a 30 second wait, then it grows', () => {
  let t = 1000000; const lock = createLoginLock({ storage: mem(), now: () => t, scope: 'a' });
  for (let i = 0; i < 4; i++) assert.equal(lock.fail().locked, false); assert.equal(lock.check().locked, false);
  const f5 = lock.fail(); assert.equal(f5.locked, true); assert.equal(f5.seconds, 30); assert.equal(lock.check().locked, true);
  t += 31000; assert.equal(lock.check().locked, false); assert.equal(lock.fail().seconds, 60); t += 61000; assert.equal(lock.fail().seconds, 120);
  for (let i = 0; i < 6; i++) { t += 1000000; lock.fail(); } assert.ok(lock.fail().seconds <= 900);
});
test('WA002 throttle: a good sign-in clears it, quiet time clears it, a different page is separate, broken storage never blocks a real user', () => {
  let t = 5000000; const s = mem(); const lock = createLoginLock({ storage: s, now: () => t, scope: 'a' });
  for (let i = 0; i < 5; i++) lock.fail(); assert.equal(lock.check().locked, true); lock.success(); assert.equal(lock.check().locked, false);
  for (let i = 0; i < 3; i++) lock.fail(); t += 20 * 60000; for (let i = 0; i < 4; i++) assert.equal(lock.fail().locked, false);
  const other = createLoginLock({ storage: s, now: () => t, scope: 'b' }); assert.equal(other.check().locked, false);
  const broken = createLoginLock({ storage: { getItem() { throw new Error('x'); }, setItem() { throw new Error('x'); } }, now: () => t }); for (let i = 0; i < 9; i++) broken.fail(); assert.equal(broken.check().locked, false);
  assert.match(waitText(30), /30 seconds/); assert.match(waitText(120), /2 minutes/); assert.match(waitText(60), /1 minute /);
});
const real = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null);
test('WA001/WA002 audit: both sign-in pages give one generic message and never say which part was wrong', () => {
  for (const f of ['public/sign-in.mjs', 'public/institution.mjs']) { const s = real(f); if (!s) continue;
    assert.ok(!/['"`][^'"`]*(not registered|user not found|account does not exist|wrong password|incorrect password)[^'"`]*['"`]/i.test(s.replace(/\/\/.*$/gm, '')), f + ' must not reveal which part was wrong');
    assert.ok(s.includes('login-throttle.mjs'), f + ' must use the login throttle'); assert.ok(s.includes('loginLock.check()') && s.includes('loginLock.fail()') && s.includes('loginLock.success()'), f + ' must check, count and clear the throttle'); }
});
test('WA003 audit: forgot password gives the same answer whether or not the account exists', () => {
  for (const f of ['public/sign-in.mjs', 'public/institution.mjs']) { const s = real(f); if (!s) continue; const i = s.indexOf('sendPasswordResetEmail(auth, typed)'); assert.ok(i > 0, f); const after = s.slice(i, i + 700);
    assert.ok(/If ' \+ typed \+ ' has an account, a reset link is on its way/.test(after), f + ' must show the same sentence for every address'); assert.ok(!/user-not-found/.test(after), f + ' must not branch on user-not-found'); }
});
test('WA001 audit: a login ID (no @) is tied to the school of the page address, so one school cannot sign in to another', () => {
  const s = real('public/sign-in.mjs'); if (!s) return; assert.ok(s.includes("loginName.toLowerCase() + '@' + SCHOOL_ID.toLowerCase() + '.login.aziz.school'"));
});
