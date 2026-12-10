// Found in the live logs on 2026-12-09 (ECO283 baseline): coachingInsightsIntelligence failed with "nextCh.docs is not iterable" because two reads were listed in a different order from the names that receive them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../functions/index.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
test('coachingInsightsIntelligence: the reads are listed in the same order as the names that receive them', () => {
  const start = src.indexOf('exports.coachingInsightsIntelligence'); const block = src.slice(start, start + 3500);
  const names = block.match(/const \[(se, [^\]]+)\] = await Promise\.all\(/)[1].split(',').map((x) => x.trim());
  const i = (n) => names.indexOf(n);
  assert.ok(i('curCh') >= 0 && i('curParts') === i('curCh') + 1 && i('nextCh') === i('curParts') + 1);
  const body = block.slice(block.indexOf('Promise.all(') + 12, block.indexOf('const chk'));
  const cur = body.indexOf("'==', cyNow"); const parts = body.indexOf("financeParts(ctx, cyNow"); const next = body.indexOf("'==', cyNext");
  assert.ok(cur > 0 && cur < parts && parts < next, 'current charges, then current-month finance parts, then next-month charges');
});

test('ECO266 and ECO283 the baseline and rehearsal note exists and names the evidence', () => {
  const d = readFileSync(new URL('../docs/aziz-one-beta-baseline-and-plan.md', import.meta.url), 'utf8');
  for (const w of ['nextCh.docs', 'migration.emulator.test.mjs', '93fc8bc4', 'ECO280', 'ECO285', 'zero open blocking defects', 'CPU quota']) assert.ok(d.includes(w), w);
});
