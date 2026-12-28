// Batch 76: Set up your school → Role permissions → Teacher / Principal / Student / Parent (the owner's drawing, 28 Dec 2026).
// Principal access is no longer its own menu item: it is the Principal tab, and old links to it still open it there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('Role permissions has the role tabs in the drawn order (Mark 03 adds Office staff last), and the principal part lives inside it', () => {
  const h = read('public/index.html'); const rp = h.slice(h.indexOf('<section id="role-perms"'), h.indexOf('</section>', h.indexOf('<section id="role-perms"')));
  assert.deepEqual([...rp.matchAll(/data-role="(\w+)"/g)].map((m) => m[1]), ['teacher', 'principal', 'student', 'parent', 'office']);
  for (const id of ['rp-pane-teacher', 'principal-access', 'rp-pane-student', 'rp-pane-parent', 'rp-pane-office', 'role-perms-box', 'rp-box-principal', 'rp-box-student', 'rp-box-parent', 'rp-box-office', 'principal-access-form']) assert.ok(rp.includes('id="' + id + '"'), id);
  assert.equal((h.match(/<section id="principal-access"/g) || []).length, 0, 'no separate Principal access screen');
  assert.match(rp, /aria-controls="principal-access"/);
});
test('the menu no longer lists Principal access; an old #m=principal-access link opens Role permissions on the Principal tab', () => {
  const ui = read('public/ui.mjs');
  assert.ok(!ui.includes("['principal-access', 'Principal access']")); assert.match(ui, /\['role-perms', 'Role permissions'\]/);
  assert.match(ui, /const KEY_ALIAS = \{ 'principal-access': \['role-perms', 'principal'\] \};/);
  const s = read('public/sign-in.mjs');
  assert.match(s, /function chooseRoleTab\(role\)/); assert.match(s, /if \(window\.__rpRole\) \{ chooseRoleTab\(window\.__rpRole\)/);
  assert.match(s, /if \(rolePermsSection\) rolePermsSection\.hidden = ownerOnly;/, 'still owner only');
  assert.doesNotMatch(s, /principalAccessSection\.hidden = /, 'the tabs alone show or hide the Principal part');
});
test('owner-only stays in the registry: principal access and role permissions are owner screens', () => {
  const r = JSON.parse(read('functions/acc-registry.json'));
  for (const id of ['school.owner.principal-access', 'school.owner.role-perms']) assert.equal(r.features.find((f) => f.id === id).ownerOnly, true, id);
});
