// Batch 77: after a refresh on #m=role-perms the teacher list must always appear. The screen can open before sign-in.mjs listens,
// so the list is drawn by whichever comes last: the screen opening or the owner's school finishing loading. Drawn once only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../public/sign-in.mjs', import.meta.url), 'utf8');
// The real guard code, with the drawing replaced by a counter.
const start = src.indexOf('let rolePermsMounted = false; let rolePermsReady = false;');
const guard = src.slice(start, src.indexOf('const host = document.querySelector(\'#role-perms-box\');', start));
function world() {
  const listeners = {}; const sec = { hidden: false, shown: true, getClientRects() { return this.shown ? [1] : []; }, addEventListener: (n, f) => { listeners[n] = f; } };
  const env = { drawn: 0 };
  const make = new Function('rolePermsSection', 'viewOnly', 'document', 'env', 'listeners', guard + ' env.drawn++; }\n return { open: () => listeners["mod-open"](), ready: () => { rolePermsReady = true; if (rolePermsShown()) mountTeacherPerms(); }, tab: () => mountTeacherPerms() };'); // eslint-disable-line no-new-func
  return { env, sec, api: make(sec, false, { body: { dataset: {} } }, env, listeners) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
test('refresh: the screen opens BEFORE the school loads (the old bug) and the list is still drawn once', async () => {
  const w = world(); w.api.open(); await tick(); assert.equal(w.env.drawn, 0, 'not before the owner is known'); w.api.ready(); await tick(); assert.equal(w.env.drawn, 1);
});
test('menu: the school loads first, then the screen opens: drawn once', async () => {
  const w = world(); w.sec.shown = false; w.api.ready(); await tick(); assert.equal(w.env.drawn, 0, 'not while the screen is closed'); w.sec.shown = true; w.api.open(); await tick(); assert.equal(w.env.drawn, 1);
  w.api.open(); w.api.tab(); await tick(); assert.equal(w.env.drawn, 1, 'never twice');
});
test('the wiring is in place: school load, screen open and the Teacher tab all draw it; sign-out resets it', () => {
  assert.match(src, /rolePermsReady = true; if \(rolePermsShown\(\)\) \{ const t = rolePermsSection\.querySelector\('\.rp-roles \[aria-selected="true"\]'\); mountRoleBox\(t \? t\.dataset\.role : 'teacher'\); \}/);
  assert.match(src, /rolePermsSection\?\.addEventListener\('mod-open', \(\) => mountTeacherPerms\(\)\);/);
  assert.match(src, /tab\.addEventListener\('click', \(\) => \{ chooseRoleTab\(tab\.dataset\.role\); mountRoleBox\(tab\.dataset\.role\); \}\);/); assert.match(src, /if \(role === 'teacher'\) \{ mountTeacherPerms\(\); return; \}/);
  assert.match(src, /rolePermsReady = false; for \(const k of Object\.keys\(roleMounted\)\) roleMounted\[k\] = false; \/\/ Batch 77/);
});
