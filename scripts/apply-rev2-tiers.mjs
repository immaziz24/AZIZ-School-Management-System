// Four-plan Phase 05: makes the plan split in functions/plan-features.json match the Rev 2 roadmap (owner approved all 59 differences).
// Reads functions/plan-registry-v2.json. Saves the old split to docs/plan-features-before-rev2.json first, so it can be put back.
// Counts stay 45 / 70 / 136 / 158. Takes effect for schools only after a Functions deploy and a merge to main. Safe to re-run.
import fs from 'node:fs';
const reg = JSON.parse(fs.readFileSync('functions/plan-registry-v2.json', 'utf8'));
const file = 'functions/plan-features.json';
const old = JSON.parse(fs.readFileSync(file, 'utf8'));
if (/Rev 2/.test(old.note || '')) { console.log('already done'); process.exit(0); }
fs.writeFileSync('docs/plan-features-before-rev2.json', JSON.stringify(old));
const by = (t) => reg.features.filter((f) => f.tier === t).map((f) => f.id).sort((a, b) => a - b);
const next = { note: 'Rev 2 split (08 Dec 2026), approved by the owner on 10 Dec 2026. Old split: docs/plan-features-before-rev2.json.', light: by('light'), starter: by('starter'), growth: by('growth') };
const crlf = fs.readFileSync(file, 'utf8').includes('\r\n');
fs.writeFileSync(file, JSON.stringify(next) + (crlf ? '\r\n' : '\n'));
// The Mark 5 test used geofencing (130) as its "Growth-only" example. Rev 2 moves 130 to Elite, so the test uses 131 (selfie liveness) instead.
const tf = 'tests/mark5-verify.test.mjs';
if (fs.existsSync(tf)) { const t = fs.readFileSync(tf, 'utf8'); const a = 'A.planAllows(p, 130)), [false, false, false, true]'; if (t.includes(a)) { fs.writeFileSync(tf, t.replace(a, 'A.planAllows(p, 131)), [false, false, false, true]')); console.log('edited ' + tf); } }
console.log('edited ' + file + ': light ' + next.light.length + ', starter ' + next.starter.length + ', growth ' + next.growth.length + ' named (elite = the rest)');
