// Guard for the Firestore rules size. Firebase refuses a ruleset whose compiled size is 256,000 bytes or more (Dec 2026: the compiled size
// measured at about 1.74 times the rules text with comments and extra spaces removed). New collections for AZIZ One (ID registry,
// invitations, teacher profiles) are written and read only through Cloud Functions, so they need NO new rules: the default is deny.
// If this test fails, shorten the rules first; do not raise the limit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rules = readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
const compact = rules.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ');

test('the rules stay under the compiled size budget (estimate: text x 1.74 must stay below 252,000)', () => {
  const estimate = Math.round(compact.length * 1.74);
  assert.ok(estimate < 252000, 'estimated compiled size ' + estimate + ' is over the 252,000 budget (Firebase hard limit 256,000)');
});

test('no rule opens the AZIZ One identity collections to a browser: they are Functions-only', () => {
  for (const name of ['universal_ids', 'universalIds', 'auid', 'invitations_global', 'teacher_profiles']) {
    assert.equal(new RegExp("match /" + name + "/").test(rules), false, name + ' must not have a browser rule');
  }
});
